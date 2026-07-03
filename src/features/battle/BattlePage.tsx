import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type SyntheticEvent,
} from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useSiteAudio } from '../../audio/SiteAudioContext'
import {
  applyMoveCooldown,
  buildFixedMoveSetFromPool,
  calculateMoveDamage,
  canUseMove,
  chooseAiMoveIndex,
  decrementCooldownsForSideTurn,
  getTypeEffectiveness,
  withInitialCooldown,
} from '../../services/battleEngine'
import {
  getBattleStatsFromProgress,
  getDefaultPokemonProgress,
} from '../../services/battleProgress'
import {
  getAllPokemonCatalog,
  getMoveDetail,
  getPokemonBattleSeed,
  getPokemonNamesByType,
  getPokemonTypeIcon,
} from '../../services/pokeApi'
import type {
  BattleMove,
  BattleMoveSlot,
  BattleMoveTier,
  BattlePokemonRuntime,
  BattleState,
  DifficultyTier,
  TypeDamageRelations,
} from '../../types/battle'
import type { PokemonCatalogItem } from '../../types/pokemon'

const TURN_LIMIT = 20

const DIFFICULTY_MULTIPLIER: Record<DifficultyTier, number> = {
  facil: 1,
  medio: 2,
  dificil: 3,
}

const HABITAT_ALIASES_BY_TYPE: Record<string, string[]> = {
  normal: ['normal'],
  fire: ['fire', 'fogo'],
  water: ['water', 'agua'],
  grass: ['grass', 'planta'],
  electric: ['electric', 'eletrico'],
  ground: ['ground', 'terra'],
  rock: ['rock', 'pedra'],
  flying: ['flying', 'voador'],
  poison: ['poison', 'veneno'],
  steel: ['steel', 'aco'],
  ghost: ['ghost', 'fantasma'],
  dark: ['dark', 'sombrio'],
  bug: ['bug', 'inseto'],
  ice: ['ice', 'gelo'],
  fighting: ['fighting', 'lutador'],
  psychic: ['psychic', 'psiquico'],
  dragon: ['dragon', 'dragao'],
  fairy: ['fairy', 'fada'],
}

const HABITAT_FALLBACK_GRADIENT_BY_TYPE: Record<string, string> = {
  normal: 'linear-gradient(150deg, #7b8fa8, #44586f 62%, #2d3a4b)',
  fire: 'linear-gradient(150deg, #ffb26a, #ea5034 58%, #8d1623)',
  water: 'linear-gradient(150deg, #9fd8ff, #3f84c5 58%, #174579)',
  grass: 'linear-gradient(150deg, #9ae7a0, #3e9450 58%, #205534)',
  electric: 'linear-gradient(150deg, #fff5a8, #f3d537 58%, #a57c0d)',
  ground: 'linear-gradient(150deg, #efd0a2, #c0844a 58%, #70442a)',
  rock: 'linear-gradient(150deg, #d9cfb4, #9c8d6f 58%, #5f503d)',
  flying: 'linear-gradient(150deg, #b7d5f0, #688db7 58%, #35516e)',
  poison: 'linear-gradient(150deg, #d7b7f0, #874ec1 58%, #4b2a6f)',
  steel: 'linear-gradient(150deg, #dae3ee, #8ba0bb 58%, #47566c)',
  ghost: 'linear-gradient(150deg, #c6bfdb, #705f9b 58%, #3f355e)',
  dark: 'linear-gradient(150deg, #a6a0b5, #534f61 58%, #262532)',
  bug: 'linear-gradient(150deg, #d4f0a3, #80a84b 58%, #4d6a2d)',
  ice: 'linear-gradient(150deg, #c6f5ff, #6bb5cf 58%, #2f6484)',
  fighting: 'linear-gradient(150deg, #ffb2ae, #d04a45 58%, #7c1f20)',
  psychic: 'linear-gradient(150deg, #ffd0de, #d36f98 58%, #7f3250)',
  dragon: 'linear-gradient(150deg, #cdd4ff, #5f78d5 58%, #2e397e)',
  fairy: 'linear-gradient(150deg, #ffd6ef, #d67db6 58%, #8f3f6d)',
}

const COMBATANT_BORDER_BY_TYPE: Record<string, string> = {
  normal: 'rgba(198, 220, 244, 0.84)',
  fire: 'rgba(255, 190, 132, 0.9)',
  water: 'rgba(154, 210, 255, 0.9)',
  grass: 'rgba(162, 233, 172, 0.9)',
  electric: 'rgba(255, 240, 157, 0.9)',
  ground: 'rgba(237, 201, 161, 0.9)',
  rock: 'rgba(228, 212, 176, 0.88)',
  flying: 'rgba(196, 221, 248, 0.88)',
  poison: 'rgba(214, 185, 246, 0.9)',
  steel: 'rgba(213, 223, 236, 0.9)',
  ghost: 'rgba(205, 196, 230, 0.9)',
  dark: 'rgba(196, 191, 209, 0.86)',
  bug: 'rgba(213, 241, 165, 0.9)',
  ice: 'rgba(198, 245, 255, 0.9)',
  fighting: 'rgba(255, 186, 181, 0.9)',
  psychic: 'rgba(255, 203, 226, 0.9)',
  dragon: 'rgba(203, 215, 255, 0.9)',
  fairy: 'rgba(255, 212, 241, 0.9)',
}

const habitatImageUrlCache = new Map<string, Promise<string | null>>()

const DAMAGE_TEXT_BY_EFFECTIVENESS: Array<{
  when: (value: number) => boolean
  text: string
}> = [
  { when: (value) => value === 0, text: 'Nao afetou.' },
  { when: (value) => value >= 2, text: 'Super efetivo!' },
  { when: (value) => value > 0 && value < 1, text: 'Pouco efetivo.' },
]

const REQUIRED_MOVE_TIERS: Record<BattleMoveTier, number> = {
  fraco: 2,
  medio: 1,
  forte: 1,
}

const FALLBACK_MOVES_BY_TIER: Record<BattleMoveTier, string[]> = {
  fraco: ['tackle', 'quick-attack', 'pound'],
  medio: ['slash', 'water-pulse', 'body-slam'],
  forte: ['hyper-beam', 'blizzard', 'thunder'],
}

const TYPE_CHART_HELP_ORDER = [
  'fire',
  'water',
  'grass',
  'electric',
  'ground',
  'rock',
  'flying',
  'poison',
  'steel',
  'ghost',
  'dark',
  'bug',
  'ice',
  'fighting',
  'psychic',
  'dragon',
  'fairy',
] as const

const TYPE_FILTER_ORDER = ['normal', ...TYPE_CHART_HELP_ORDER] as const

const TYPE_LABEL_PTBR: Record<string, string> = {
  normal: 'Normal',
  fire: 'Fogo',
  water: 'Agua',
  grass: 'Planta',
  electric: 'Eletrico',
  ground: 'Terra',
  rock: 'Pedra',
  flying: 'Voador',
  poison: 'Veneno',
  steel: 'Aco',
  ghost: 'Fantasma',
  dark: 'Sombrio',
  bug: 'Inseto',
  ice: 'Gelo',
  fighting: 'Lutador',
  psychic: 'Psiquico',
  dragon: 'Dragao',
  fairy: 'Fada',
}

interface BattleRuntimeState {
  state: BattleState
  typeChart: Record<string, TypeDamageRelations>
  firstTurnStarter: 'player' | 'enemy'
  turnOwner: 'player' | 'enemy'
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms)
  })
}

function shuffle<T>(values: T[]): T[] {
  const cloned = [...values]
  for (let i = cloned.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    const tmp = cloned[i]
    cloned[i] = cloned[j] as T
    cloned[j] = tmp as T
  }
  return cloned
}

function cloneBattleState(state: BattleState): BattleState {
  return {
    ...state,
    player: {
      ...state.player,
      stats: { ...state.player.stats },
      moves: state.player.moves.map((move) => ({ ...move })),
    },
    enemy: {
      ...state.enemy,
      stats: { ...state.enemy.stats },
      moves: state.enemy.moves.map((move) => ({ ...move })),
    },
    log: [...state.log],
  }
}

function formatEffectiveness(effectiveness: number): string {
  const found = DAMAGE_TEXT_BY_EFFECTIVENESS.find((item) =>
    item.when(effectiveness),
  )
  return found?.text ?? ''
}

function normalizeTypeKey(typeName: string): string {
  return typeName.trim().toLowerCase()
}

function slugifyHabitatToken(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function resolveHabitatType(typeName: string): string | null {
  const targetToken = slugifyHabitatToken(typeName)
  if (!targetToken) {
    return null
  }

  for (const [canonicalType, aliases] of Object.entries(HABITAT_ALIASES_BY_TYPE)) {
    const tokens = [canonicalType, ...aliases].map((value) => slugifyHabitatToken(value))
    if (tokens.includes(targetToken)) {
      return canonicalType
    }
  }

  return null
}

async function getHabitatImageUrl(typeName: string): Promise<string | null> {
  const normalizedType = normalizeTypeKey(typeName)
  const cached = habitatImageUrlCache.get(normalizedType)
  if (cached) {
    return cached
  }

  const habitatType = resolveHabitatType(normalizedType)
  const resolver = Promise.resolve(habitatType ? `/habitats/${habitatType}.png` : null)
  habitatImageUrlCache.set(normalizedType, resolver)
  return resolver
}

function getCombatantCardStyle(
  typeName: string,
  habitatImageUrl: string | null | undefined,
): CSSProperties {
  const normalizedType = normalizeTypeKey(typeName)
  const fallbackGradient =
    HABITAT_FALLBACK_GRADIENT_BY_TYPE[normalizedType] ??
    HABITAT_FALLBACK_GRADIENT_BY_TYPE.normal
  const borderColor =
    COMBATANT_BORDER_BY_TYPE[normalizedType] ?? COMBATANT_BORDER_BY_TYPE.normal

  const backgroundImage = habitatImageUrl
    ? `url("${habitatImageUrl}")`
    : fallbackGradient

  return {
    backgroundImage,
    backgroundSize: 'cover',
    backgroundPosition: 'center',
    backgroundRepeat: 'no-repeat',
    borderColor,
    boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.22)',
  }
}

async function buildDamageMovePoolFromSeed(
  moveResources: Array<{ name: string; url: string }>,
): Promise<BattleMove[]> {
  const sampled = shuffle(moveResources).slice(0, 24)
  const details = await Promise.allSettled(
    sampled.map((resource) => getMoveDetail(resource.url)),
  )

  const byName = new Map<string, BattleMove>()
  details.forEach((result) => {
    if (result.status !== 'fulfilled') {
      return
    }
    const move = result.value
    if (move.power <= 0 || !move.type) {
      return
    }
    if (!byName.has(move.name)) {
      byName.set(move.name, move)
    }
  })

  const pool = Array.from(byName.values())
  const countByTier = (tier: BattleMoveTier): number =>
    pool.filter((move) => move.tier === tier).length

  for (const tier of ['fraco', 'medio', 'forte'] as const) {
    const target = REQUIRED_MOVE_TIERS[tier]
    let missing = Math.max(0, target - countByTier(tier))
    if (missing === 0) {
      continue
    }

    for (const fallbackName of FALLBACK_MOVES_BY_TIER[tier]) {
      if (missing <= 0) {
        break
      }
      const fallbackMove = await getMoveDetail(fallbackName)
      if (fallbackMove.power <= 0 || fallbackMove.tier !== tier) {
        continue
      }
      pool.push({
        ...fallbackMove,
        id: fallbackMove.id + pool.length + 500_000,
      })
      missing -= 1
    }
  }

  const tackle = await getMoveDetail('tackle')
  while (pool.length < 4) {
    pool.push({
      ...tackle,
      id: tackle.id + pool.length + 900_000,
    })
  }
  return pool
}

function hpPercentage(current: number, max: number): number {
  if (max <= 0) {
    return 0
  }
  return (current / max) * 100
}

function pickWinnerWithoutDraw(
  player: BattlePokemonRuntime,
  enemy: BattlePokemonRuntime,
): 'player' | 'enemy' {
  const playerRatio = hpPercentage(player.currentHp, player.maxHp)
  const enemyRatio = hpPercentage(enemy.currentHp, enemy.maxHp)
  if (playerRatio !== enemyRatio) {
    return playerRatio > enemyRatio ? 'player' : 'enemy'
  }
  if (player.stats.speed !== enemy.stats.speed) {
    return player.stats.speed > enemy.stats.speed ? 'player' : 'enemy'
  }
  return Math.random() >= 0.5 ? 'player' : 'enemy'
}

function formatTypeChartMultiplier(value: number): string {
  if (value === 2) return '2x'
  if (value === 0.5) return '0.5x'
  if (value === 0) return '0x'
  return ''
}

function getMoveImpactLabel(effectiveness: number): 'Forte' | 'Fraco' | 'Normal' {
  if (effectiveness > 1) return 'Forte'
  if (effectiveness < 1) return 'Fraco'
  return 'Normal'
}

function getMoveImpactTone(effectiveness: number): 'forte' | 'fraco' | 'normal' {
  if (effectiveness > 1) return 'forte'
  if (effectiveness < 1) return 'fraco'
  return 'normal'
}

function getTypeChartCellClass(value: number): string {
  if (value === 2) return 'effect-strong'
  if (value === 0.5) return 'effect-weak'
  if (value === 0) return 'effect-zero'
  return 'effect-neutral'
}

function animatedBackSpriteUrlFromId(id: number): string {
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-v/black-white/animated/back/${id}.gif`
}

function staticBackSpriteUrlFromId(id: number): string {
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/back/${id}.png`
}

function preferredBackSpriteUrlFromId(id: number): string {
  return id <= 649 ? animatedBackSpriteUrlFromId(id) : staticBackSpriteUrlFromId(id)
}

export function BattlePage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const playerParam = searchParams.get('player')
  const preselectedPlayer = playerParam ? Number(playerParam) : Number.NaN

  const [catalog, setCatalog] = useState<PokemonCatalogItem[]>([])
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [catalogError, setCatalogError] = useState<string | null>(null)

  const [playerPokemonId, setPlayerPokemonId] = useState<number | null>(
    Number.isFinite(preselectedPlayer) ? preselectedPlayer : null,
  )
  const [enemyPokemonId, setEnemyPokemonId] = useState<number | null>(null)
  const [playerSearchTerm, setPlayerSearchTerm] = useState('')
  const [enemySearchTerm, setEnemySearchTerm] = useState('')
  const [playerTypeFilters, setPlayerTypeFilters] = useState<string[]>([])
  const [enemyTypeFilters, setEnemyTypeFilters] = useState<string[]>([])
  const [pokemonNamesByType, setPokemonNamesByType] = useState<
    Record<string, Set<string>>
  >({})
  const [difficulty, setDifficulty] = useState<DifficultyTier>('facil')
  const [setupLoading, setSetupLoading] = useState(false)
  const [setupError, setSetupError] = useState<string | null>(null)

  const [runtime, setRuntime] = useState<BattleRuntimeState | null>(null)
  const [turnBusy, setTurnBusy] = useState(false)
  const [coinFlipState, setCoinFlipState] = useState<{
    active: boolean
    result: 'player' | 'enemy' | null
  }>({
    active: false,
    result: null,
  })
  const [animationState, setAnimationState] = useState<{
    side: 'player' | 'enemy'
    phase: 'windup' | 'dash'
  } | null>(null)
  const [flashSide, setFlashSide] = useState<'player' | 'enemy' | null>(null)
  const [damageIndicator, setDamageIndicator] = useState<{
    player: string | null
    enemy: string | null
  }>({
    player: null,
    enemy: null,
  })
  const [resultText, setResultText] = useState<string | null>(null)
  const [typeChartHelpOpen, setTypeChartHelpOpen] = useState(false)
  const [hoveredTypeChartCell, setHoveredTypeChartCell] = useState<{
    row: number
    col: number
  } | null>(null)
  const [typeIconByName, setTypeIconByName] = useState<Record<string, string | null>>(
    {},
  )
  const [previewTypesById, setPreviewTypesById] = useState<Record<number, string[]>>(
    {},
  )
  const [habitatImageByType, setHabitatImageByType] = useState<
    Record<string, string | null>
  >({})
  const [thirdPersonView, setThirdPersonView] = useState(false)

  const damageTimerRef = useRef<number | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const { playAudio } = useSiteAudio()

  const currentState = runtime?.state ?? null
  const player = currentState?.player ?? null
  const enemy = currentState?.enemy ?? null
  const playerBackSpriteUrl = player
    ? preferredBackSpriteUrlFromId(player.id)
    : ''
  const playerPrimaryType = player?.types[0] ?? 'normal'
  const enemyPrimaryType = enemy?.types[0] ?? 'normal'
  const isBattleReady = runtime !== null && currentState !== null
  const isBattleFinished = currentState?.finished === true
  const isPlayerVictory = currentState?.winner === 'player'
  const typeChartMatrix = useMemo(
    () =>
      TYPE_CHART_HELP_ORDER.map((attackerType) =>
        TYPE_CHART_HELP_ORDER.map((defenderType) =>
          getTypeEffectiveness(attackerType, [defenderType], {}),
        ),
      ),
    [],
  )

  useEffect(() => {
    return () => {
      if (damageTimerRef.current !== null) {
        window.clearTimeout(damageTimerRef.current)
      }
      if (audioRef.current) {
        audioRef.current.pause()
      }
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    async function loadTypeIcons(): Promise<void> {
      const entries = await Promise.all(
        TYPE_FILTER_ORDER.map(async (typeName) => {
          try {
            const icon = await getPokemonTypeIcon(typeName)
            return [typeName, icon.iconUrl] as const
          } catch {
            return [typeName, null] as const
          }
        }),
      )

      if (!cancelled) {
        setTypeIconByName(Object.fromEntries(entries))
      }
    }

    void loadTypeIcons()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const idsToLoad = [playerPokemonId, enemyPokemonId].filter(
      (id): id is number => Number.isFinite(id) && id !== null,
    )
    if (idsToLoad.length === 0) {
      return
    }

    idsToLoad.forEach((id) => {
      if (previewTypesById[id]) {
        return
      }
      void getPokemonBattleSeed(id)
        .then((seed) => {
          setPreviewTypesById((previous) => ({
            ...previous,
            [id]: seed.types,
          }))
        })
        .catch(() => {
          setPreviewTypesById((previous) => ({
            ...previous,
            [id]: [],
          }))
        })
    })
  }, [enemyPokemonId, playerPokemonId, previewTypesById])

  useEffect(() => {
    setCatalogLoading(true)
    setCatalogError(null)
    void getAllPokemonCatalog()
      .then((list) => {
        setCatalog(list)
      })
      .catch((error) => {
        const message =
          error instanceof Error
            ? error.message
            : 'Nao foi possivel carregar a lista para batalha.'
        setCatalogError(message)
      })
      .finally(() => {
        setCatalogLoading(false)
      })
  }, [])

  useEffect(() => {
    if (!catalog.length || playerPokemonId !== null) {
      return
    }
    setPlayerPokemonId(catalog[0]?.id ?? null)
  }, [catalog, playerPokemonId])

  useEffect(() => {
    if (Number.isFinite(preselectedPlayer)) {
      setPlayerPokemonId(preselectedPlayer)
    }
  }, [preselectedPlayer])

  useEffect(() => {
    if (!catalog.length || enemyPokemonId !== null) {
      return
    }
    const fallback = catalog.find((item) => item.id !== playerPokemonId)
    setEnemyPokemonId(fallback?.id ?? null)
  }, [catalog, enemyPokemonId, playerPokemonId])

  useEffect(() => {
    if (!catalog.length) {
      return
    }
    if (enemyPokemonId !== null && enemyPokemonId !== playerPokemonId) {
      return
    }
    const fallback = catalog.find((item) => item.id !== playerPokemonId)
    setEnemyPokemonId(fallback?.id ?? null)
  }, [catalog, enemyPokemonId, playerPokemonId])

  const activeTypeFilters = useMemo(
    () => Array.from(new Set([...playerTypeFilters, ...enemyTypeFilters])),
    [enemyTypeFilters, playerTypeFilters],
  )

  useEffect(() => {
    const missing = activeTypeFilters.filter((typeName) => !pokemonNamesByType[typeName])
    if (missing.length === 0) {
      return
    }

    let cancelled = false
    void Promise.allSettled(
      missing.map(async (typeName) => [typeName, await getPokemonNamesByType(typeName)] as const),
    ).then((results) => {
      if (cancelled) {
        return
      }
      setPokemonNamesByType((previous) => {
        const next = { ...previous }
        results.forEach((result) => {
          if (result.status === 'fulfilled') {
            const [typeName, pokemonNames] = result.value
            next[typeName] = pokemonNames
          }
        })
        return next
      })
    })

    return () => {
      cancelled = true
    }
  }, [activeTypeFilters, pokemonNamesByType])

  useEffect(() => {
    const requiredTypes = Array.from(
      new Set([playerPrimaryType, enemyPrimaryType].map((value) => normalizeTypeKey(value))),
    )
    const unresolvedTypes = requiredTypes.filter(
      (typeName) => !(typeName in habitatImageByType),
    )
    if (unresolvedTypes.length === 0) {
      return
    }

    let cancelled = false
    unresolvedTypes.forEach((typeName) => {
      void getHabitatImageUrl(typeName).then((url) => {
        if (cancelled) {
          return
        }
        setHabitatImageByType((previous) => {
          if (typeName in previous) {
            return previous
          }
          return {
            ...previous,
            [typeName]: url,
          }
        })
      })
    })

    return () => {
      cancelled = true
    }
  }, [enemyPrimaryType, habitatImageByType, playerPrimaryType])

  const playerCombatantStyle = useMemo(
    () =>
      getCombatantCardStyle(
        playerPrimaryType,
        habitatImageByType[normalizeTypeKey(playerPrimaryType)],
      ),
    [habitatImageByType, playerPrimaryType],
  )

  const enemyCombatantStyle = useMemo(
    () =>
      getCombatantCardStyle(
        enemyPrimaryType,
        habitatImageByType[normalizeTypeKey(enemyPrimaryType)],
      ),
    [enemyPrimaryType, habitatImageByType],
  )

  const matchesTypeFilters = useCallback(
    (pokemonName: string, selectedTypes: string[]) => {
      if (selectedTypes.length === 0) {
        return true
      }

      let hasLoadedType = false
      for (const typeName of selectedTypes) {
        const typeNames = pokemonNamesByType[typeName]
        if (!typeNames) {
          continue
        }
        hasLoadedType = true
        if (typeNames.has(pokemonName)) {
          return true
        }
      }

      return !hasLoadedType
    },
    [pokemonNamesByType],
  )

  const toggleTypeFilter = useCallback((side: 'player' | 'enemy', typeName: string) => {
    const toggle = (previous: string[]): string[] =>
      previous.includes(typeName)
        ? previous.filter((value) => value !== typeName)
        : [...previous, typeName]

    if (side === 'player') {
      setPlayerTypeFilters(toggle)
      return
    }
    setEnemyTypeFilters(toggle)
  }, [])

  const filteredPlayerOptions = useMemo(() => {
    const normalized = playerSearchTerm.trim().toLowerCase()
    const base = catalog.filter((item) => {
      if (!normalized) return true
      return (
        item.name.includes(normalized) ||
        item.displayName.toLowerCase().includes(normalized) ||
        String(item.id).includes(normalized)
      )
    })
    return base
      .filter((item) => matchesTypeFilters(item.name, playerTypeFilters))
      .slice(0, 180)
  }, [catalog, matchesTypeFilters, playerSearchTerm, playerTypeFilters])

  const filteredEnemyOptions = useMemo(() => {
    const normalized = enemySearchTerm.trim().toLowerCase()
    const base = catalog.filter((item) => {
      if (item.id === playerPokemonId) {
        return false
      }
      if (!normalized) return true
      return (
        item.name.includes(normalized) ||
        item.displayName.toLowerCase().includes(normalized) ||
        String(item.id).includes(normalized)
      )
    })
    return base
      .filter((item) => matchesTypeFilters(item.name, enemyTypeFilters))
      .slice(0, 180)
  }, [catalog, enemySearchTerm, enemyTypeFilters, matchesTypeFilters, playerPokemonId])

  const randomEnemyPool = useMemo(() => {
    const normalized = enemySearchTerm.trim().toLowerCase()
    return catalog.filter((item) => {
      if (item.id === playerPokemonId) {
        return false
      }
      if (!normalized) {
        return true
      }
      return (
        item.name.includes(normalized) ||
        item.displayName.toLowerCase().includes(normalized) ||
        String(item.id).includes(normalized)
      )
    })
      .filter((item) => matchesTypeFilters(item.name, enemyTypeFilters))
  }, [catalog, enemySearchTerm, enemyTypeFilters, matchesTypeFilters, playerPokemonId])

  const playCry = useCallback((url: string) => {
    if (!url) return
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.currentTime = 0
    }
    const cry = playAudio(url, { multiplier: 0.55 })
    if (cry) {
      audioRef.current = cry
    }
  }, [playAudio])

  const showDamage = useCallback((side: 'player' | 'enemy', text: string) => {
    setDamageIndicator((previous) => ({
      ...previous,
      [side]: text,
    }))
    if (damageTimerRef.current !== null) {
      window.clearTimeout(damageTimerRef.current)
    }
    damageTimerRef.current = window.setTimeout(() => {
      setDamageIndicator({ player: null, enemy: null })
    }, 900)
  }, [])

  const buildInitialBattleState = useCallback(async () => {
    if (!playerPokemonId || !enemyPokemonId) {
      throw new Error('Selecione os dois Pokemon antes de iniciar.')
    }
    if (playerPokemonId === enemyPokemonId) {
      throw new Error('Escolha adversarios diferentes para a batalha.')
    }

    const [playerSeed, enemySeed] = await Promise.all([
      getPokemonBattleSeed(playerPokemonId),
      getPokemonBattleSeed(enemyPokemonId),
    ])

    const [playerPool, enemyPool] = await Promise.all([
      buildDamageMovePoolFromSeed(playerSeed.moveResources),
      buildDamageMovePoolFromSeed(enemySeed.moveResources),
    ])

    const playerFixedMoves = withInitialCooldown(
      buildFixedMoveSetFromPool(playerPool),
    )
    const enemyFixedMoves = withInitialCooldown(buildFixedMoveSetFromPool(enemyPool))

    const typeChart: Record<string, TypeDamageRelations> = {}

    const playerProgress = getDefaultPokemonProgress()
    const enemyProgress = getDefaultPokemonProgress()
    const playerStats = getBattleStatsFromProgress(
      playerSeed.baseStats,
      playerProgress,
      1,
    )
    const enemyStats = getBattleStatsFromProgress(
      enemySeed.baseStats,
      enemyProgress,
      DIFFICULTY_MULTIPLIER[difficulty],
    )

    const initialState: BattleState = {
      player: {
        id: playerSeed.id,
        displayName: playerSeed.displayName,
        spriteUrl: playerSeed.spriteUrl,
        cryUrl: playerSeed.cryUrl,
        types: playerSeed.types,
        weightKg: playerSeed.weightKg,
        currentHp: playerStats.hp,
        maxHp: playerStats.hp,
        stats: playerStats,
        moves: playerFixedMoves,
      },
      enemy: {
        id: enemySeed.id,
        displayName: enemySeed.displayName,
        spriteUrl: enemySeed.spriteUrl,
        cryUrl: enemySeed.cryUrl,
        types: enemySeed.types,
        weightKg: enemySeed.weightKg,
        currentHp: enemyStats.hp,
        maxHp: enemyStats.hp,
        stats: enemyStats,
        moves: enemyFixedMoves,
      },
      turn: 1,
      finished: false,
      winner: null,
      log: [
        `Batalha iniciada: ${playerSeed.displayName} vs ${enemySeed.displayName}.`,
        `Dificuldade: ${difficulty.toUpperCase()}. Golpes fixos foram sorteados.`,
      ],
    }

    return {
      state: initialState,
      typeChart,
    }
  }, [difficulty, enemyPokemonId, playerPokemonId])

  const startBattle = useCallback(async () => {
    setSetupError(null)
    setSetupLoading(true)
    setRuntime(null)
    setResultText(null)
    setCoinFlipState({ active: true, result: null })

    try {
      const built = await buildInitialBattleState()
      await delay(1300)
      const starter = Math.random() >= 0.5 ? 'player' : 'enemy'
      setCoinFlipState({ active: true, result: starter })
      await delay(700)
      setRuntime({
        state: built.state,
        typeChart: built.typeChart,
        firstTurnStarter: starter,
        turnOwner: starter,
      })
      playCry(built.state.player.cryUrl)
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Falha ao iniciar batalha com os Pokemon escolhidos.'
      setSetupError(message)
    } finally {
      setCoinFlipState((previous) =>
        previous.active ? { active: false, result: previous.result } : previous,
      )
      setSetupLoading(false)
    }
  }, [buildInitialBattleState, difficulty, playCry, playerPokemonId])

  const applyAttack = useCallback(
    async (
      state: BattleState,
      typeChart: Record<string, TypeDamageRelations>,
      attackerSide: 'player' | 'enemy',
      selectedMoveIndex: number,
    ): Promise<BattleState> => {
      const next = cloneBattleState(state)
      const attacker = attackerSide === 'player' ? next.player : next.enemy
      const defender = attackerSide === 'player' ? next.enemy : next.player

      attacker.moves = decrementCooldownsForSideTurn(attacker.moves)
      let moveIndex = selectedMoveIndex
      if (!canUseMove(attacker.moves[moveIndex] as BattleMoveSlot)) {
        const fallback = attacker.moves.findIndex((move) => canUseMove(move))
        moveIndex = fallback >= 0 ? fallback : 0
      }

      const move = attacker.moves[moveIndex] as BattleMoveSlot
      setAnimationState({ side: attackerSide, phase: 'windup' })
      await delay(2000)
      setAnimationState({ side: attackerSide, phase: 'dash' })
      await delay(220)

      const calculation = calculateMoveDamage({
        move,
        attackerStats: attacker.stats,
        defenderStats: defender.stats,
        attackerTypes: attacker.types,
        defenderTypes: defender.types,
        attackerWeightKg: attacker.weightKg,
        defenderWeightKg: defender.weightKg,
        typeChart,
      })

      attacker.moves[moveIndex] = applyMoveCooldown(move)

      if (calculation.hit) {
        defender.currentHp = Math.max(0, defender.currentHp - calculation.damage)
        playCry(defender.cryUrl)
        setFlashSide(attackerSide === 'player' ? 'enemy' : 'player')
        showDamage(
          attackerSide === 'player' ? 'enemy' : 'player',
          `-${calculation.damage}`,
        )
        await delay(220)
        setFlashSide(null)
      } else {
        showDamage(attackerSide === 'player' ? 'enemy' : 'player', 'Errou')
      }

      setAnimationState(null)

      const efficacyText = formatEffectiveness(calculation.effectiveness)
      next.log.unshift(
        calculation.hit
          ? `${attacker.displayName} usou ${move.displayName} e causou ${calculation.damage} de dano. ${efficacyText}`.trim()
          : `${attacker.displayName} usou ${move.displayName}, mas errou o ataque.`,
      )

      if (defender.currentHp <= 0) {
        next.finished = true
        next.winner = attackerSide
      }

      return next
    },
    [playCry, showDamage],
  )

  const resolveTurnOutcome = useCallback(
    (next: BattleState): BattleState => {
      if (!next.finished && next.turn >= TURN_LIMIT) {
        const winner = pickWinnerWithoutDraw(next.player, next.enemy)
        next.finished = true
        next.winner = winner
        next.log.unshift(
          `Limite de ${TURN_LIMIT} turnos atingido. Vencedor decidido por desempate.`,
        )
      }

      if (next.finished && next.winner) {
        setResultText(
          next.winner === 'player'
            ? 'Vitoria no modo livre. Nenhum XP foi ganho porque esta batalha e sandbox.'
            : 'Derrota no modo livre. Nenhum XP foi perdido porque esta batalha e sandbox.',
        )
        next.log.unshift(
          next.winner === 'player'
            ? 'Batalha encerrada: voce venceu.'
            : 'Batalha encerrada: oponente venceu.',
        )
      }

      return next
    },
    [],
  )

  const handlePlayerMove = useCallback(
    async (moveIndex: number) => {
      if (
        !runtime ||
        runtime.state.finished ||
        turnBusy ||
        runtime.turnOwner !== 'player'
      ) {
        return
      }

      setTurnBusy(true)
      try {
        let next = cloneBattleState(runtime.state)

        next = await applyAttack(next, runtime.typeChart, 'player', moveIndex)
        if (!next.finished) {
          next.turn += 1
        }
        next = resolveTurnOutcome(next)

        setRuntime((previous) =>
          previous
            ? {
                ...previous,
                state: next,
                turnOwner: next.finished ? previous.turnOwner : 'enemy',
              }
            : previous,
        )
      } finally {
        setTurnBusy(false)
      }
    },
    [applyAttack, resolveTurnOutcome, runtime, turnBusy],
  )

  useEffect(() => {
    if (
      !runtime ||
      runtime.state.finished ||
      turnBusy ||
      runtime.turnOwner !== 'enemy'
    ) {
      return
    }

    const runEnemyTurn = async () => {
      setTurnBusy(true)
      try {
        await delay(380)
        let next = cloneBattleState(runtime.state)
        const enemyMoveIndex = chooseAiMoveIndex({
          moves: next.enemy.moves,
          attackerStats: next.enemy.stats,
          defenderStats: next.player.stats,
          attackerTypes: next.enemy.types,
          defenderTypes: next.player.types,
          attackerWeightKg: next.enemy.weightKg,
          defenderWeightKg: next.player.weightKg,
          defenderCurrentHp: next.player.currentHp,
          typeChart: runtime.typeChart,
        })

        next = await applyAttack(next, runtime.typeChart, 'enemy', enemyMoveIndex)
        if (!next.finished) {
          next.turn += 1
        }
        next = resolveTurnOutcome(next)

        setRuntime((previous) =>
          previous
            ? {
                ...previous,
                state: next,
                turnOwner: next.finished ? previous.turnOwner : 'player',
              }
            : previous,
        )
      } finally {
        setTurnBusy(false)
      }
    }

    void runEnemyTurn()
  }, [applyAttack, resolveTurnOutcome, runtime, turnBusy])

  const selectedPlayerCard = catalog.find((item) => item.id === playerPokemonId) ?? null
  const selectedEnemyCard = catalog.find((item) => item.id === enemyPokemonId) ?? null
  const selectedPlayerTypes = selectedPlayerCard
    ? previewTypesById[selectedPlayerCard.id] ?? []
    : []
  const selectedEnemyTypes = selectedEnemyCard
    ? previewTypesById[selectedEnemyCard.id] ?? []
    : []

  const renderTypeIcon = useCallback(
    (typeName: string) => {
      const iconUrl = typeIconByName[typeName]
      const label = TYPE_LABEL_PTBR[typeName] ?? typeName

      return (
        <span
          className="battle-typechart-icon-wrap"
          data-type-label={label}
          title={label}
        >
          {iconUrl ? (
            <img
              src={iconUrl}
              alt={`Icone do tipo ${label}`}
              className="battle-typechart-icon"
              loading="lazy"
            />
          ) : (
            <span className="battle-typechart-fallback" aria-label={label}>
              {label.slice(0, 3).toUpperCase()}
            </span>
          )}
        </span>
      )
    },
    [typeIconByName],
  )

  const handleRandomEnemy = useCallback(() => {
    if (randomEnemyPool.length === 0) {
      return
    }
    const randomIndex = Math.floor(Math.random() * randomEnemyPool.length)
    const picked = randomEnemyPool[randomIndex]
    if (picked) {
      setEnemyPokemonId(picked.id)
    }
  }, [randomEnemyPool])

  const handleToggleThirdPersonView = useCallback(() => {
    setThirdPersonView((previous) => !previous)
  }, [])

  const handlePlayerBackSpriteError = useCallback(
    (event: SyntheticEvent<HTMLImageElement>) => {
      if (!player) {
        return
      }
      const image = event.currentTarget
      const fallbackStep = image.dataset.fallbackStep ?? '0'

      if (fallbackStep === '0') {
        image.dataset.fallbackStep = '1'
        image.src = staticBackSpriteUrlFromId(player.id)
        return
      }

      if (fallbackStep === '1') {
        image.dataset.fallbackStep = '2'
        image.src = player.spriteUrl
      }
    },
    [player],
  )

  return (
    <main className="app-shell pokedex-shell battle-shell">
      <section className="pokedex-console battle-console">
        <div className="pokedex-console-top battle-console-top" aria-hidden="true">
          <span className="pokedex-lens pokedex-lens-main" />
          <span className="pokedex-lens pokedex-lens-alert" />
          <span className="pokedex-lens pokedex-lens-warn" />
          <span className="pokedex-lens pokedex-lens-ok" />
          <div className="pokedex-speaker-grill">
            <span />
            <span />
            <span />
            <span />
          </div>
        </div>

        <div className="pokedex-console-body battle-console-body">
      <section className="hero-banner battle-header">
        <div className="hero-copy">
          <span className="hero-chip">Arena Mode</span>
          <h1>BATALHA 1X1</h1>
          <p>
            Escolha os combatentes, aplique estrategia de golpes fixos e evolua seu
            Pokemon com XP persistido.
          </p>
        </div>
        <div className="battle-header-actions">
          <div
            className="battle-typechart-help"
            onMouseEnter={() => setTypeChartHelpOpen(true)}
            onMouseLeave={() => setTypeChartHelpOpen(false)}
            onFocus={() => setTypeChartHelpOpen(true)}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                setTypeChartHelpOpen(false)
              }
            }}
          >
            <button
              type="button"
              className="battle-info-button"
              aria-label="Mostrar tabela de efetividade de tipos"
              title="Tabela de efetividade de tipos"
            >
              <svg viewBox="0 0 24 24" role="presentation" aria-hidden="true">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="10" x2="12" y2="16" />
                <circle cx="12" cy="7" r="1" />
              </svg>
            </button>

            {typeChartHelpOpen ? (
              <div
                className="battle-typechart-popover"
                role="dialog"
                aria-label="Tabela de efetividade de tipos"
              >
                <div className="battle-typechart-head">
                  <strong>TypeDex Matrix</strong>
                  <span>Linhas: atacante | Colunas: defensor</span>
                </div>
                <div className="battle-typechart-scroll">
                  <table
                    className="battle-typechart-table"
                    onMouseLeave={() => setHoveredTypeChartCell(null)}
                  >
                    <thead>
                      <tr>
                        <th className="axis-cell" aria-label="Atacante x Defensor">
                          x
                        </th>
                        {TYPE_CHART_HELP_ORDER.map((typeName, colIndex) => (
                          <th
                            key={`col-${typeName}`}
                            className={
                              hoveredTypeChartCell?.col === colIndex
                                ? 'highlight-header'
                                : undefined
                            }
                            title={TYPE_LABEL_PTBR[typeName] ?? typeName}
                          >
                            {renderTypeIcon(typeName)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {TYPE_CHART_HELP_ORDER.map((attackerType, rowIndex) => (
                        <tr key={`row-${attackerType}`}>
                          <th
                            className={
                              hoveredTypeChartCell?.row === rowIndex
                                ? 'highlight-header'
                                : undefined
                            }
                            title={TYPE_LABEL_PTBR[attackerType] ?? attackerType}
                          >
                            {renderTypeIcon(attackerType)}
                          </th>
                          {TYPE_CHART_HELP_ORDER.map((defenderType, colIndex) => {
                            const value =
                              typeChartMatrix[rowIndex]?.[colIndex] ?? 1
                            const text = formatTypeChartMultiplier(value)
                            const baseClass = getTypeChartCellClass(value)
                            const hoveredCell = hoveredTypeChartCell
                            const isTarget =
                              hoveredCell !== null &&
                              hoveredCell.row === rowIndex &&
                              hoveredCell.col === colIndex
                            const isPathRow =
                              hoveredCell !== null &&
                              hoveredCell.row === rowIndex &&
                              hoveredCell.col > colIndex
                            const isPathColumn =
                              hoveredCell !== null &&
                              hoveredCell.col === colIndex &&
                              hoveredCell.row > rowIndex
                            const className = [
                              baseClass,
                              isTarget ? 'target-cell' : '',
                              isPathRow || isPathColumn ? 'path-trace' : '',
                            ]
                              .filter(Boolean)
                              .join(' ')
                            return (
                              <td
                                key={`${attackerType}-${defenderType}`}
                                className={className}
                                onMouseEnter={() =>
                                  setHoveredTypeChartCell({
                                    row: rowIndex,
                                    col: colIndex,
                                  })
                                }
                                aria-label={`${TYPE_LABEL_PTBR[attackerType] ?? attackerType} contra ${TYPE_LABEL_PTBR[defenderType] ?? defenderType}: ${text || '1x'}`}
                                title={text || '1x'}
                              >
                                {text}
                              </td>
                            )
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="battle-typechart-legend">
                  <span className="legend-chip strong">2x Super</span>
                  <span className="legend-chip weak">0.5x Fraco</span>
                  <span className="legend-chip zero">0x Imune</span>
                </div>
              </div>
            ) : null}
          </div>

          <button
            type="button"
            className="ghost-button"
            onClick={() => navigate('/')}
          >
            Voltar ao Catalogo
          </button>
        </div>
      </section>

      <section className="battle-setup">
        <h2>Preparar Partida</h2>
        {catalogLoading ? <p>Carregando lista de Pokemon...</p> : null}
        {catalogError ? <p>{catalogError}</p> : null}

        {!catalogLoading && !catalogError ? (
          <div className="battle-setup-grid">
            <section className="battle-picker">
              <header>
                <span>Seu Pokemon</span>
                {selectedPlayerCard ? (
                  <strong>
                    {selectedPlayerCard.displayName} #
                    {String(selectedPlayerCard.id).padStart(4, '0')}
                  </strong>
                ) : (
                  <strong>Nenhum selecionado</strong>
                )}
              </header>
              {selectedPlayerCard ? (
                <div className="battle-picker-preview" aria-live="polite">
                  <img
                    src={selectedPlayerCard.spriteUrl}
                    alt={selectedPlayerCard.displayName}
                    loading="lazy"
                  />
                  <div className="battle-picker-preview-copy">
                    <strong>{selectedPlayerCard.displayName}</strong>
                    <small>
                      #{String(selectedPlayerCard.id).padStart(4, '0')} | G
                      {selectedPlayerCard.generation}
                    </small>
                    <div className="battle-picker-preview-types" aria-label="Tipos do pokemon selecionado">
                      {selectedPlayerTypes.length > 0 ? (
                        selectedPlayerTypes.map((typeName) => (
                          <span
                            key={`player-type-${selectedPlayerCard.id}-${typeName}`}
                            className="battle-picker-preview-type"
                            title={TYPE_LABEL_PTBR[typeName] ?? typeName}
                            aria-label={TYPE_LABEL_PTBR[typeName] ?? typeName}
                          >
                            {renderTypeIcon(typeName)}
                          </span>
                        ))
                      ) : (
                        <span className="battle-picker-preview-type-fallback">Sem tipo</span>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="battle-picker-preview empty">
                  Escolha seu Pokemon para ver a pre-visualizacao.
                </div>
              )}
              <div className="battle-search-inline">
                <input
                  value={playerSearchTerm}
                  onChange={(event) => setPlayerSearchTerm(event.target.value)}
                  placeholder="Buscar por nome ou numero..."
                />
                <div className="battle-search-actions">
                  <div className="battle-type-filter-hover">
                    <button
                      type="button"
                      className={`battle-type-filter-trigger${playerTypeFilters.length ? ' active' : ''}`}
                      aria-label="Filtrar seu Pokemon por tipo"
                      title="Filtrar por elemento"
                    >
                      <svg viewBox="0 0 24 24" role="presentation" aria-hidden="true">
                        <path d="M3 5h18l-7 8v5l-4 2v-7L3 5z" />
                      </svg>
                    </button>
                    <div
                      className="battle-type-filter-popover"
                      role="dialog"
                      aria-label="Filtro por tipo do seu Pokemon"
                    >
                      <div className="battle-type-filter-head">
                        <strong>Filtrar por Elemento</strong>
                        <span>
                          {playerTypeFilters.length > 0
                            ? `${playerTypeFilters.length} selecionado(s)`
                            : 'Sem filtro ativo'}
                        </span>
                      </div>
                      <div className="battle-type-filter-grid">
                        {TYPE_FILTER_ORDER.map((typeName) => {
                          const active = playerTypeFilters.includes(typeName)
                          const label = TYPE_LABEL_PTBR[typeName] ?? typeName
                          return (
                            <button
                              key={`player-filter-${typeName}`}
                              type="button"
                              className={`battle-type-filter-option${active ? ' active' : ''}`}
                              onClick={() => toggleTypeFilter('player', typeName)}
                              aria-pressed={active}
                              title={label}
                            >
                              {renderTypeIcon(typeName)}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <div className="battle-picker-grid" role="listbox" aria-label="Escolha seu pokemon">
                {filteredPlayerOptions.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`battle-pokemon-option${item.id === playerPokemonId ? ' selected' : ''}`}
                    onClick={() => setPlayerPokemonId(item.id)}
                    aria-label={`Selecionar ${item.displayName}`}
                  >
                    <img src={item.spriteUrl} alt={item.displayName} loading="lazy" />
                    <span>{item.displayName}</span>
                    <small>#{String(item.id).padStart(4, '0')}</small>
                  </button>
                ))}
              </div>
            </section>

            <section className="battle-picker">
              <header>
                <span>Adversario</span>
                {selectedEnemyCard ? (
                  <strong>
                    {selectedEnemyCard.displayName} #
                    {String(selectedEnemyCard.id).padStart(4, '0')}
                  </strong>
                ) : (
                  <strong>Nenhum selecionado</strong>
                )}
              </header>
              {selectedEnemyCard ? (
                <div className="battle-picker-preview" aria-live="polite">
                  <img
                    src={selectedEnemyCard.spriteUrl}
                    alt={selectedEnemyCard.displayName}
                    loading="lazy"
                  />
                  <div className="battle-picker-preview-copy">
                    <strong>{selectedEnemyCard.displayName}</strong>
                    <small>
                      #{String(selectedEnemyCard.id).padStart(4, '0')} | G
                      {selectedEnemyCard.generation}
                    </small>
                    <div className="battle-picker-preview-types" aria-label="Tipos do adversario selecionado">
                      {selectedEnemyTypes.length > 0 ? (
                        selectedEnemyTypes.map((typeName) => (
                          <span
                            key={`enemy-type-${selectedEnemyCard.id}-${typeName}`}
                            className="battle-picker-preview-type"
                            title={TYPE_LABEL_PTBR[typeName] ?? typeName}
                            aria-label={TYPE_LABEL_PTBR[typeName] ?? typeName}
                          >
                            {renderTypeIcon(typeName)}
                          </span>
                        ))
                      ) : (
                        <span className="battle-picker-preview-type-fallback">Sem tipo</span>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="battle-picker-preview empty">
                  Escolha um adversario para ver a pre-visualizacao.
                </div>
              )}
              <div className="battle-search-inline">
                <input
                  value={enemySearchTerm}
                  onChange={(event) => setEnemySearchTerm(event.target.value)}
                  placeholder="Buscar por nome ou numero..."
                />
                <div className="battle-search-actions">
                  <div className="battle-type-filter-hover">
                    <button
                      type="button"
                      className={`battle-type-filter-trigger${enemyTypeFilters.length ? ' active' : ''}`}
                      aria-label="Filtrar adversario por tipo"
                      title="Filtrar por elemento"
                    >
                      <svg viewBox="0 0 24 24" role="presentation" aria-hidden="true">
                        <path d="M3 5h18l-7 8v5l-4 2v-7L3 5z" />
                      </svg>
                    </button>
                    <div
                      className="battle-type-filter-popover"
                      role="dialog"
                      aria-label="Filtro por tipo do adversario"
                    >
                      <div className="battle-type-filter-head">
                        <strong>Filtrar por Elemento</strong>
                        <span>
                          {enemyTypeFilters.length > 0
                            ? `${enemyTypeFilters.length} selecionado(s)`
                            : 'Sem filtro ativo'}
                        </span>
                      </div>
                      <div className="battle-type-filter-grid">
                        {TYPE_FILTER_ORDER.map((typeName) => {
                          const active = enemyTypeFilters.includes(typeName)
                          const label = TYPE_LABEL_PTBR[typeName] ?? typeName
                          return (
                            <button
                              key={`enemy-filter-${typeName}`}
                              type="button"
                              className={`battle-type-filter-option${active ? ' active' : ''}`}
                              onClick={() => toggleTypeFilter('enemy', typeName)}
                              aria-pressed={active}
                              title={label}
                            >
                              {renderTypeIcon(typeName)}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="battle-random-icon-button"
                    onClick={handleRandomEnemy}
                    disabled={randomEnemyPool.length === 0}
                    aria-label="Sortear adversario aleatoriamente"
                    title="Sortear adversario aleatoriamente"
                  >
                    <svg viewBox="0 0 24 24" role="presentation" aria-hidden="true">
                      <path d="M16 4h4v4" />
                      <path d="M20 4l-6.5 6.5" />
                      <path d="M4 7h4l9 9" />
                      <path d="M4 17h4" />
                      <path d="M16 20h4v-4" />
                      <path d="M20 20l-6.5-6.5" />
                    </svg>
                  </button>
                </div>
              </div>
              <div className="battle-picker-grid" role="listbox" aria-label="Escolha o adversario">
                {filteredEnemyOptions.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`battle-pokemon-option${item.id === enemyPokemonId ? ' selected' : ''}`}
                    onClick={() => setEnemyPokemonId(item.id)}
                    aria-label={`Selecionar adversario ${item.displayName}`}
                  >
                    <img src={item.spriteUrl} alt={item.displayName} loading="lazy" />
                    <span>{item.displayName}</span>
                    <small>#{String(item.id).padStart(4, '0')}</small>
                  </button>
                ))}
              </div>
            </section>

            <label className="search-box">
              <span>Dificuldade</span>
              <select
                value={difficulty}
                onChange={(event) =>
                  setDifficulty(event.target.value as DifficultyTier)
                }
              >
                <option value="facil">Facil (x1)</option>
                <option value="medio">Medio (x2)</option>
                <option value="dificil">Dificil (x3)</option>
              </select>
            </label>

            <button
              type="button"
              className="inline-button battle-start-button"
              onClick={() => void startBattle()}
              disabled={setupLoading || !playerPokemonId || !enemyPokemonId}
            >
              {setupLoading ? 'Preparando batalha...' : 'Pronto! Iniciar'}
            </button>
          </div>
        ) : null}

        {setupError ? <p className="muted-text">{setupError}</p> : null}
      </section>

      {isBattleReady && player && enemy ? (
        <section className={`battle-arena${isPlayerVictory ? ' victory' : ''}`}>
          {coinFlipState.active ? (
            <div className="coin-flip-overlay" aria-live="polite">
              <div className={`coin-flip-coin${coinFlipState.result ? ' resolved' : ''}`}>
                <span>COIN</span>
              </div>
              <p>
                {coinFlipState.result
                  ? coinFlipState.result === 'player'
                    ? 'A moeda escolheu: VOCE comeca!'
                    : 'A moeda escolheu: OPONENTE comeca!'
                  : 'Girando moeda para decidir quem comeca...'}
              </p>
            </div>
          ) : null}
          <div className={`battle-status-row${thirdPersonView ? ' thirdperson' : ''}`}>
            {thirdPersonView ? (
              <div className="battle-thirdperson-card" style={enemyCombatantStyle}>
                <div className="battle-thirdperson-hud">
                  <div className="battle-thirdperson-hp player">
                    <header>
                      <strong>{player.displayName}</strong>
                      <span>
                        HP {player.currentHp}/{player.maxHp}
                      </span>
                    </header>
                    <div className="battle-hp-bar">
                      <span
                        style={{
                          width: `${hpPercentage(player.currentHp, player.maxHp)}%`,
                        }}
                      />
                    </div>
                  </div>
                  <div className="battle-thirdperson-hp enemy">
                    <header>
                      <strong>{enemy.displayName}</strong>
                      <span>
                        HP {enemy.currentHp}/{enemy.maxHp}
                      </span>
                    </header>
                    <div className="battle-hp-bar">
                      <span
                        style={{
                          width: `${hpPercentage(enemy.currentHp, enemy.maxHp)}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>

                <div className="battle-thirdperson-stage">
                  <div
                    className={`battle-sprite-wrap thirdperson-player${animationState?.side === 'player' ? ` ${animationState.phase}` : ''}${flashSide === 'player' ? ' hit' : ''}`}
                  >
                    <img
                      key={`thirdperson-player-${player.id}`}
                      src={playerBackSpriteUrl}
                      alt={`${player.displayName} de costas`}
                      onError={handlePlayerBackSpriteError}
                    />
                    {damageIndicator.player ? (
                      <span className="damage-indicator">{damageIndicator.player}</span>
                    ) : null}
                  </div>

                  <div
                    className={`battle-sprite-wrap thirdperson-enemy${animationState?.side === 'enemy' ? ` ${animationState.phase}` : ''}${flashSide === 'enemy' ? ' hit' : ''}`}
                  >
                    <img src={enemy.spriteUrl} alt={enemy.displayName} />
                    {damageIndicator.enemy ? (
                      <span className="damage-indicator">{damageIndicator.enemy}</span>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div className="battle-combatant" style={playerCombatantStyle}>
                  <header>
                    <strong>{player.displayName}</strong>
                    <span>
                      HP {player.currentHp}/{player.maxHp}
                    </span>
                  </header>
                  <div className="battle-hp-bar">
                    <span
                      style={{
                        width: `${hpPercentage(player.currentHp, player.maxHp)}%`,
                      }}
                    />
                  </div>
                  <div
                    className={`battle-sprite-wrap left${animationState?.side === 'player' ? ` ${animationState.phase}` : ''}${flashSide === 'player' ? ' hit' : ''}`}
                  >
                    <img src={player.spriteUrl} alt={player.displayName} />
                    {damageIndicator.player ? (
                      <span className="damage-indicator">{damageIndicator.player}</span>
                    ) : null}
                  </div>
                </div>

                <div className="battle-vs">VS</div>

                <div className="battle-combatant" style={enemyCombatantStyle}>
                  <header>
                    <strong>{enemy.displayName}</strong>
                    <span>
                      HP {enemy.currentHp}/{enemy.maxHp}
                    </span>
                  </header>
                  <div className="battle-hp-bar">
                    <span
                      style={{
                        width: `${hpPercentage(enemy.currentHp, enemy.maxHp)}%`,
                      }}
                    />
                  </div>
                  <div
                    className={`battle-sprite-wrap right${animationState?.side === 'enemy' ? ` ${animationState.phase}` : ''}${flashSide === 'enemy' ? ' hit' : ''}`}
                  >
                    <img src={enemy.spriteUrl} alt={enemy.displayName} />
                    {damageIndicator.enemy ? (
                      <span className="damage-indicator">{damageIndicator.enemy}</span>
                    ) : null}
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="battle-moves-panel">
            <div className="battle-panel-head">
              <h3>Turno {currentState?.turn}</h3>
              <button
                type="button"
                className={`inline-button battle-view-toggle${thirdPersonView ? ' active' : ''}`}
                onClick={handleToggleThirdPersonView}
              >
                {thirdPersonView ? 'Visao Lateral' : 'Visao 3a Pessoa'}
              </button>
            </div>
            <p className="battle-turn-info">
              Voce controla <strong>{player.displayName}</strong>.{' '}
              {runtime.turnOwner === 'player'
                ? 'Seu turno: escolha um golpe.'
                : 'Turno do oponente: aguarde o ataque automatico.'}{' '}
              A moeda definiu abertura inicial para{' '}
              <strong>
                {runtime.firstTurnStarter === 'player' ? 'VOCE' : 'OPONENTE'}
              </strong>
              .
            </p>
            <div className="battle-move-grid">
              {player.moves.map((move, index) => {
                const moveEffectiveness = getTypeEffectiveness(
                  move.type,
                  enemy.types,
                  runtime.typeChart,
                )
                const impactLabel = getMoveImpactLabel(moveEffectiveness)
                const impactTone = getMoveImpactTone(moveEffectiveness)

                return (
                  <button
                    key={`${move.name}-${index}`}
                    type="button"
                    className={`battle-move-button tier-${move.tier}`}
                    onClick={() => void handlePlayerMove(index)}
                    disabled={
                      turnBusy ||
                      currentState?.finished ||
                      runtime.turnOwner !== 'player' ||
                      move.cooldownTurns > 0
                    }
                  >
                    <div className="battle-move-main-row">
                      <span className="battle-move-main-left">
                        <span
                          className="battle-move-type-icon"
                          title={TYPE_LABEL_PTBR[move.type] ?? move.type}
                          aria-label={TYPE_LABEL_PTBR[move.type] ?? move.type}
                        >
                          {renderTypeIcon(move.type)}
                        </span>
                        <strong>{move.displayName}</strong>
                      </span>
                      <span className="battle-move-divider">|</span>
                      <span className="battle-move-main-meta">
                        PWR {move.power} | ACC {move.accuracy} |{' '}
                        <span className={`battle-move-impact ${impactTone}`}>
                          {impactLabel}
                        </span>
                      </span>
                    </div>
                    <span>
                      {move.tier.toUpperCase()}
                      {move.cooldownTurns > 0 ? ` | CD ${move.cooldownTurns}` : ''}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          <section className="battle-log-panel">
            <h3>Log da Batalha</h3>
            <ul>
              {(isBattleFinished
                ? currentState?.log
                : currentState?.log.slice(0, 8)
              )?.map((line, index) => (
                <li key={`${index}-${line}`}>{line}</li>
              ))}
            </ul>
          </section>

          {resultText ? (
            <section
              className={`battle-result${isPlayerVictory ? ' victory' : ' defeat'}`}
            >
              <p>{resultText}</p>
              <div className="battle-result-actions">
                <button
                  type="button"
                  className="inline-button"
                  onClick={() => void startBattle()}
                  disabled={setupLoading}
                >
                  Repetir Batalha
                </button>
                <button
                  type="button"
                  className="inline-button"
                  onClick={() => navigate('/')}
                >
                  Voltar ao Catalogo
                </button>
              </div>
            </section>
          ) : null}
        </section>
      ) : null}
        </div>

      </section>
    </main>
  )
}

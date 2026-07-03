import {
  applyMoveCooldown,
  buildFixedMoveSetFromPool,
  calculateMoveDamage,
  canUseMove,
  chooseAiMoveIndex,
  classifyMoveTier,
  decrementCooldownsForSideTurn,
  withInitialCooldown,
} from './battleEngine'
import { getBattleStatsFromProgress, getDefaultPokemonProgress } from './battleProgress'
import { getMoveDetail } from './pokeApi'
import type {
  BattleMove,
  BattleMoveSlot,
  BattlePokemonSeed,
  BattleMoveTier,
  TypeDamageRelations,
} from '../types/battle'
import type {
  CampaignBattleState,
  CampaignRoundInput,
  CampaignRuntimePokemon,
  CampaignSide,
  CampaignTurnOutcome,
  StatusEffectState,
  StatusEffectType,
} from '../types/campaign'
import type { PokemonProgress } from '../types/pokemon'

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

const STATUS_CHANCE_BY_MOVE_TYPE: Partial<
  Record<string, { effect: StatusEffectType; chance: number }>
> = {
  fire: { effect: 'burn', chance: 0.24 },
  poison: { effect: 'poison', chance: 0.28 },
  electric: { effect: 'paralyze', chance: 0.24 },
  ice: { effect: 'sleep', chance: 0.12 },
  psychic: { effect: 'sleep', chance: 0.16 },
  ghost: { effect: 'poison', chance: 0.14 },
  grass: { effect: 'poison', chance: 0.1 },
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

function getOppositeSide(side: CampaignSide): CampaignSide {
  return side === 'player' ? 'enemy' : 'player'
}

function getSideLabel(side: CampaignSide): string {
  return side === 'player' ? 'Seu Pokemon' : 'Oponente'
}

function getStatusLabel(status: StatusEffectType): string {
  if (status === 'burn') return 'QUEIMADO'
  if (status === 'poison') return 'ENVENENADO'
  if (status === 'paralyze') return 'PARALISADO'
  if (status === 'sleep') return 'DORMINDO'
  return 'NORMAL'
}

function clonePokemon(source: CampaignRuntimePokemon): CampaignRuntimePokemon {
  return {
    ...source,
    status: { ...source.status },
    moves: source.moves.map((move) => ({ ...move })),
  }
}

function cloneBattleState(source: CampaignBattleState): CampaignBattleState {
  return {
    ...source,
    playerTeam: source.playerTeam.map(clonePokemon),
    enemyTeam: source.enemyTeam.map(clonePokemon),
    log: [...source.log],
  }
}

function findNextAliveIndex(team: CampaignRuntimePokemon[]): number {
  return team.findIndex((pokemon) => pokemon.currentHp > 0)
}

function getActiveTeam(state: CampaignBattleState, side: CampaignSide): CampaignRuntimePokemon[] {
  return side === 'player' ? state.playerTeam : state.enemyTeam
}

function getActiveIndex(state: CampaignBattleState, side: CampaignSide): number {
  return side === 'player' ? state.activePlayerIndex : state.activeEnemyIndex
}

function setActiveIndex(state: CampaignBattleState, side: CampaignSide, nextIndex: number): void {
  if (side === 'player') {
    state.activePlayerIndex = nextIndex
    return
  }
  state.activeEnemyIndex = nextIndex
}

function getCurrentPokemon(
  state: CampaignBattleState,
  side: CampaignSide,
): CampaignRuntimePokemon | null {
  const team = getActiveTeam(state, side)
  const index = getActiveIndex(state, side)
  return team[index] ?? null
}

function ensureActiveAlive(state: CampaignBattleState, side: CampaignSide): void {
  if (state.finished) {
    return
  }
  const team = getActiveTeam(state, side)
  const activeIndex = getActiveIndex(state, side)
  const active = team[activeIndex]
  if (active && active.currentHp > 0) {
    return
  }

  const nextIndex = findNextAliveIndex(team)
  if (nextIndex === -1) {
    state.finished = true
    state.winner = getOppositeSide(side)
    state.log.push(`${side === 'player' ? 'Seu time' : 'Time oponente'} sem Pokemon restantes.`)
    return
  }

  setActiveIndex(state, side, nextIndex)
  const nextPokemon = team[nextIndex]
  if (nextPokemon) {
    state.log.push(`${getSideLabel(side)} enviou ${nextPokemon.displayName}!`)
  }
}

function chooseAvailableMoveIndex(moves: BattleMoveSlot[], requestedIndex: number): number {
  const fallbackAvailable = moves.findIndex((move) => canUseMove(move))
  if (fallbackAvailable === -1) {
    return 0
  }
  const requested = moves[requestedIndex]
  if (requested && canUseMove(requested)) {
    return requestedIndex
  }
  return fallbackAvailable
}

function maybeApplyStatusFromMove(
  defender: CampaignRuntimePokemon,
  moveType: string,
  rng: () => number,
): StatusEffectType | null {
  if (defender.currentHp <= 0 || defender.status.type !== 'none') {
    return null
  }

  const rule = STATUS_CHANCE_BY_MOVE_TYPE[moveType.toLowerCase()]
  if (!rule) {
    return null
  }
  if (rng() > rule.chance) {
    return null
  }

  if (rule.effect === 'sleep') {
    defender.status = {
      type: 'sleep',
      turnsRemaining: rng() >= 0.5 ? 2 : 1,
    }
    return 'sleep'
  }

  defender.status = {
    type: rule.effect,
    turnsRemaining: 0,
  }
  return rule.effect
}

function applyEndTurnStatusDamage(
  pokemon: CampaignRuntimePokemon,
): number {
  if (pokemon.currentHp <= 0) {
    return 0
  }
  if (pokemon.status.type !== 'burn' && pokemon.status.type !== 'poison') {
    return 0
  }

  const damage = Math.max(1, Math.round(pokemon.maxHp * 0.08))
  pokemon.currentHp = Math.max(0, pokemon.currentHp - damage)
  return damage
}

function runSideAction(
  state: CampaignBattleState,
  side: CampaignSide,
  requestedMoveIndex: number,
  typeChart: Record<string, TypeDamageRelations>,
  rng: () => number,
): number {
  if (state.finished) {
    return 0
  }

  ensureActiveAlive(state, side)
  if (state.finished) {
    return 0
  }

  const attacker = getCurrentPokemon(state, side)
  const defenderSide = getOppositeSide(side)
  const defender = getCurrentPokemon(state, defenderSide)
  if (!attacker || !defender || attacker.currentHp <= 0 || defender.currentHp <= 0) {
    return 0
  }

  attacker.participated = true
  attacker.moves = decrementCooldownsForSideTurn(attacker.moves)

  if (attacker.status.type === 'sleep' && attacker.status.turnsRemaining > 0) {
    attacker.status.turnsRemaining -= 1
    state.log.push(`${attacker.displayName} esta dormindo e nao conseguiu agir.`)
    if (attacker.status.turnsRemaining <= 0) {
      attacker.status = { type: 'none', turnsRemaining: 0 }
      state.log.push(`${attacker.displayName} acordou!`)
    }
    return 0
  }

  if (attacker.status.type === 'paralyze' && rng() <= 0.25) {
    state.log.push(`${attacker.displayName} esta paralisado e travou no turno.`)
    return 0
  }

  const moveIndex = chooseAvailableMoveIndex(attacker.moves, requestedMoveIndex)
  const selectedMove = attacker.moves[moveIndex]
  if (!selectedMove) {
    return 0
  }

  const damageResult = calculateMoveDamage({
    move: selectedMove,
    attackerStats: attacker.stats,
    defenderStats: defender.stats,
    attackerTypes: attacker.types,
    defenderTypes: defender.types,
    attackerWeightKg: attacker.weightKg,
    defenderWeightKg: defender.weightKg,
    typeChart,
    rng,
  })

  attacker.moves[moveIndex] = applyMoveCooldown(selectedMove)

  if (!damageResult.hit) {
    state.log.push(`${attacker.displayName} usou ${selectedMove.displayName}, mas errou.`)
    return 0
  }

  const damage = Math.max(1, damageResult.damage)
  defender.currentHp = Math.max(0, defender.currentHp - damage)
  state.log.push(`${attacker.displayName} usou ${selectedMove.displayName} e causou ${damage} de dano.`)

  if (defender.currentHp > 0) {
    const inflictedStatus = maybeApplyStatusFromMove(defender, selectedMove.type, rng)
    if (inflictedStatus && inflictedStatus !== 'none') {
      state.log.push(`${defender.displayName} ficou ${getStatusLabel(inflictedStatus)}.`)
    }
  }

  if (defender.currentHp <= 0) {
    attacker.knockouts += 1
    state.log.push(`${defender.displayName} foi derrotado.`)
    ensureActiveAlive(state, defenderSide)
  }

  return damage
}

function applyEndTurnPhase(state: CampaignBattleState): { playerDamage: number; enemyDamage: number } {
  if (state.finished) {
    return { playerDamage: 0, enemyDamage: 0 }
  }

  const player = getCurrentPokemon(state, 'player')
  const enemy = getCurrentPokemon(state, 'enemy')
  let playerDamage = 0
  let enemyDamage = 0

  if (player) {
    const damage = applyEndTurnStatusDamage(player)
    if (damage > 0) {
      enemyDamage += damage
      state.log.push(`${player.displayName} sofreu ${damage} de dano de status.`)
    }
  }

  if (enemy) {
    const damage = applyEndTurnStatusDamage(enemy)
    if (damage > 0) {
      playerDamage += damage
      state.log.push(`${enemy.displayName} sofreu ${damage} de dano de status.`)
    }
  }

  ensureActiveAlive(state, 'player')
  ensureActiveAlive(state, 'enemy')

  return { playerDamage, enemyDamage }
}

function getEffectiveSpeed(pokemon: CampaignRuntimePokemon): number {
  const base = pokemon.stats.speed
  if (pokemon.status.type === 'paralyze') {
    return Math.max(1, Math.floor(base * 0.75))
  }
  return base
}

export function buildStatusState(effect: StatusEffectType = 'none'): StatusEffectState {
  return {
    type: effect,
    turnsRemaining: 0,
  }
}

export async function buildDamageMovePoolFromSeed(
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
      byName.set(move.name, {
        ...move,
        tier: classifyMoveTier(move.power),
      })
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

export async function buildCampaignMoveSet(
  moveResources: Array<{ name: string; url: string }>,
): Promise<BattleMoveSlot[]> {
  const pool = await buildDamageMovePoolFromSeed(moveResources)
  return withInitialCooldown(buildFixedMoveSetFromPool(pool))
}

export function createCampaignRuntimePokemon(
  seed: BattlePokemonSeed,
  progress: PokemonProgress | null | undefined,
  moves: BattleMoveSlot[],
  externalMultiplier = 1,
  instanceId?: string,
): CampaignRuntimePokemon {
  const safeProgress = progress ?? getDefaultPokemonProgress()
  const stats = getBattleStatsFromProgress(seed.baseStats, safeProgress, externalMultiplier)
  const maxHp = Math.max(1, stats.hp)

  return {
    instanceId,
    id: seed.id,
    displayName: seed.displayName,
    spriteUrl: seed.spriteUrl,
    cryUrl: seed.cryUrl,
    types: seed.types,
    weightKg: seed.weightKg,
    currentHp: maxHp,
    maxHp,
    stats,
    moves,
    status: buildStatusState('none'),
    knockouts: 0,
    participated: false,
  }
}

export function createCampaignBattleState(
  playerTeam: CampaignRuntimePokemon[],
  enemyTeam: CampaignRuntimePokemon[],
): CampaignBattleState {
  const safePlayerIndex = Math.max(0, findNextAliveIndex(playerTeam))
  const safeEnemyIndex = Math.max(0, findNextAliveIndex(enemyTeam))

  const battleState: CampaignBattleState = {
    playerTeam: playerTeam.map(clonePokemon),
    enemyTeam: enemyTeam.map(clonePokemon),
    activePlayerIndex: safePlayerIndex,
    activeEnemyIndex: safeEnemyIndex,
    turn: 1,
    finished: false,
    winner: null,
    log: ['Batalha de ginasio iniciada.'],
  }

  ensureActiveAlive(battleState, 'player')
  ensureActiveAlive(battleState, 'enemy')
  return battleState
}

export function chooseEnemyMoveForRound(
  state: CampaignBattleState,
  typeChart: Record<string, TypeDamageRelations>,
  rng: () => number = Math.random,
): number {
  const enemy = getCurrentPokemon(state, 'enemy')
  const player = getCurrentPokemon(state, 'player')
  if (!enemy || !player) {
    return 0
  }

  return chooseAiMoveIndex({
    moves: enemy.moves,
    attackerStats: enemy.stats,
    defenderStats: player.stats,
    attackerTypes: enemy.types,
    defenderTypes: player.types,
    attackerWeightKg: enemy.weightKg,
    defenderWeightKg: player.weightKg,
    defenderCurrentHp: player.currentHp,
    typeChart,
    rng,
  })
}

export function resolveCampaignPlayerAction(
  state: CampaignBattleState,
  playerMoveIndex: number,
  typeChart: Record<string, TypeDamageRelations>,
  rng: () => number = Math.random,
): { state: CampaignBattleState; damage: number } {
  const next = cloneBattleState(state)
  if (next.finished) {
    return { state: next, damage: 0 }
  }

  ensureActiveAlive(next, 'player')
  ensureActiveAlive(next, 'enemy')
  if (next.finished) {
    return { state: next, damage: 0 }
  }

  const damage = runSideAction(next, 'player', playerMoveIndex, typeChart, rng)
  return {
    state: next,
    damage,
  }
}

export function resolveCampaignEnemyAction(
  state: CampaignBattleState,
  typeChart: Record<string, TypeDamageRelations>,
  rng: () => number = Math.random,
): CampaignTurnOutcome {
  const next = cloneBattleState(state)
  if (next.finished) {
    return {
      state: next,
      playerDamage: 0,
      enemyDamage: 0,
    }
  }

  ensureActiveAlive(next, 'player')
  ensureActiveAlive(next, 'enemy')
  if (next.finished) {
    return {
      state: next,
      playerDamage: 0,
      enemyDamage: 0,
    }
  }

  const enemyMoveIndex = chooseEnemyMoveForRound(next, typeChart, rng)
  let enemyDamage = runSideAction(next, 'enemy', enemyMoveIndex, typeChart, rng)

  const residual = applyEndTurnPhase(next)
  const playerDamage = residual.playerDamage
  enemyDamage += residual.enemyDamage

  if (!next.finished) {
    next.turn += 1
  }

  return {
    state: next,
    playerDamage,
    enemyDamage,
  }
}

export function switchActivePlayerPokemon(
  state: CampaignBattleState,
  pokemonIdOrInstanceId: number | string,
): CampaignBattleState {
  const next = cloneBattleState(state)
  if (next.finished) {
    return next
  }

  const current = getCurrentPokemon(next, 'player')
  const isSameActive =
    typeof pokemonIdOrInstanceId === 'string'
      ? current?.instanceId === pokemonIdOrInstanceId
      : current?.id === pokemonIdOrInstanceId
  if (isSameActive) {
    return next
  }

  const team = next.playerTeam
  const nextIndex = team.findIndex(
    (pokemon) =>
      (typeof pokemonIdOrInstanceId === 'string'
        ? pokemon.instanceId === pokemonIdOrInstanceId
        : pokemon.id === pokemonIdOrInstanceId) && pokemon.currentHp > 0,
  )
  if (nextIndex === -1) {
    return next
  }

  next.activePlayerIndex = nextIndex
  const selected = team[nextIndex]
  if (selected) {
    selected.participated = true
    next.log.push(`Voce trocou para ${selected.displayName} e perdeu a vez.`)
  }
  return next
}

export function resolveCampaignRound({
  state,
  playerMoveIndex,
  typeChart,
  rng = Math.random,
}: CampaignRoundInput): CampaignTurnOutcome {
  const next = cloneBattleState(state)
  if (next.finished) {
    return {
      state: next,
      playerDamage: 0,
      enemyDamage: 0,
    }
  }

  ensureActiveAlive(next, 'player')
  ensureActiveAlive(next, 'enemy')
  if (next.finished) {
    return {
      state: next,
      playerDamage: 0,
      enemyDamage: 0,
    }
  }

  const player = getCurrentPokemon(next, 'player')
  const enemy = getCurrentPokemon(next, 'enemy')
  if (!player || !enemy) {
    return {
      state: next,
      playerDamage: 0,
      enemyDamage: 0,
    }
  }

  const playerSpeed = getEffectiveSpeed(player)
  const enemySpeed = getEffectiveSpeed(enemy)
  const firstSide: CampaignSide =
    playerSpeed === enemySpeed
      ? (rng() >= 0.5 ? 'player' : 'enemy')
      : playerSpeed > enemySpeed
        ? 'player'
        : 'enemy'

  const secondSide: CampaignSide = getOppositeSide(firstSide)

  let playerDamage = 0
  let enemyDamage = 0
  const enemyMoveIndex = chooseEnemyMoveForRound(next, typeChart, rng)

  const firstMoveIndex = firstSide === 'player' ? playerMoveIndex : enemyMoveIndex
  const firstDamage = runSideAction(next, firstSide, firstMoveIndex, typeChart, rng)
  if (firstSide === 'player') {
    playerDamage += firstDamage
  } else {
    enemyDamage += firstDamage
  }

  if (!next.finished) {
    const secondMoveIndex = secondSide === 'player' ? playerMoveIndex : enemyMoveIndex
    const secondDamage = runSideAction(next, secondSide, secondMoveIndex, typeChart, rng)
    if (secondSide === 'player') {
      playerDamage += secondDamage
    } else {
      enemyDamage += secondDamage
    }
  }

  const residual = applyEndTurnPhase(next)
  playerDamage += residual.playerDamage
  enemyDamage += residual.enemyDamage

  if (!next.finished) {
    next.turn += 1
  }

  return {
    state: next,
    playerDamage,
    enemyDamage,
  }
}

export function reviveFaintedPokemon(
  state: CampaignBattleState,
  side: CampaignSide,
  pokemonIdOrInstanceId: number | string,
): CampaignBattleState {
  const next = cloneBattleState(state)
  if (next.finished) {
    return next
  }

  const team = getActiveTeam(next, side)
  const target = team.find((pokemon) =>
    typeof pokemonIdOrInstanceId === 'string'
      ? pokemon.instanceId === pokemonIdOrInstanceId
      : pokemon.id === pokemonIdOrInstanceId,
  )
  if (!target || target.currentHp > 0) {
    return next
  }

  target.currentHp = Math.max(1, Math.floor(target.maxHp * 0.5))
  target.status = { type: 'none', turnsRemaining: 0 }
  next.log.push(`${target.displayName} foi revivido com 50% do HP.`)

  ensureActiveAlive(next, side)
  if (next.finished) {
    next.finished = false
    next.winner = null
  }
  return next
}

export function getFaintedPokemonIds(
  state: CampaignBattleState,
  side: CampaignSide,
): number[] {
  return getActiveTeam(state, side)
    .filter((pokemon) => pokemon.currentHp <= 0)
    .map((pokemon) => pokemon.id)
}

export function getStatusLabelPtBr(status: StatusEffectType): string {
  return getStatusLabel(status)
}

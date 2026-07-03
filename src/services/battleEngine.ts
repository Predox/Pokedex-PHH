import type {
  BattleMove,
  BattleMoveSlot,
  BattleMoveTier,
  TypeDamageRelations,
} from '../types/battle'
import type { PokemonBaseStats } from '../types/pokemon'

const VARIANCE_MIN = 0.92
const VARIANCE_MAX = 1.08

// Matriz fixa de efetividade (baseada na tabela oficial de tipos moderna, incluindo Fairy).
const OFFICIAL_TYPE_RELATIONS: Record<string, TypeDamageRelations> = {
  normal: {
    doubleDamageTo: [],
    halfDamageTo: ['rock', 'steel'],
    noDamageTo: ['ghost'],
  },
  fire: {
    doubleDamageTo: ['grass', 'ice', 'bug', 'steel'],
    halfDamageTo: ['fire', 'water', 'rock', 'dragon'],
    noDamageTo: [],
  },
  water: {
    doubleDamageTo: ['fire', 'ground', 'rock'],
    halfDamageTo: ['water', 'grass', 'dragon'],
    noDamageTo: [],
  },
  electric: {
    doubleDamageTo: ['water', 'flying'],
    halfDamageTo: ['electric', 'grass', 'dragon'],
    noDamageTo: ['ground'],
  },
  grass: {
    doubleDamageTo: ['water', 'ground', 'rock'],
    halfDamageTo: ['fire', 'grass', 'poison', 'flying', 'bug', 'dragon', 'steel'],
    noDamageTo: [],
  },
  ice: {
    doubleDamageTo: ['grass', 'ground', 'flying', 'dragon'],
    halfDamageTo: ['fire', 'water', 'ice', 'steel'],
    noDamageTo: [],
  },
  fighting: {
    doubleDamageTo: ['normal', 'ice', 'rock', 'dark', 'steel'],
    halfDamageTo: ['poison', 'flying', 'psychic', 'bug', 'fairy'],
    noDamageTo: ['ghost'],
  },
  poison: {
    doubleDamageTo: ['grass', 'fairy'],
    halfDamageTo: ['poison', 'ground', 'rock', 'ghost'],
    noDamageTo: ['steel'],
  },
  ground: {
    doubleDamageTo: ['fire', 'electric', 'poison', 'rock', 'steel'],
    halfDamageTo: ['grass', 'bug'],
    noDamageTo: ['flying'],
  },
  flying: {
    doubleDamageTo: ['grass', 'fighting', 'bug'],
    halfDamageTo: ['electric', 'rock', 'steel'],
    noDamageTo: [],
  },
  psychic: {
    doubleDamageTo: ['fighting', 'poison'],
    halfDamageTo: ['psychic', 'steel'],
    noDamageTo: ['dark'],
  },
  bug: {
    doubleDamageTo: ['grass', 'psychic', 'dark'],
    halfDamageTo: ['fire', 'fighting', 'poison', 'flying', 'ghost', 'steel', 'fairy'],
    noDamageTo: [],
  },
  rock: {
    doubleDamageTo: ['fire', 'ice', 'flying', 'bug'],
    halfDamageTo: ['fighting', 'ground', 'steel'],
    noDamageTo: [],
  },
  ghost: {
    doubleDamageTo: ['psychic', 'ghost'],
    halfDamageTo: ['dark'],
    noDamageTo: ['normal'],
  },
  dragon: {
    doubleDamageTo: ['dragon'],
    halfDamageTo: ['steel'],
    noDamageTo: ['fairy'],
  },
  dark: {
    doubleDamageTo: ['psychic', 'ghost'],
    halfDamageTo: ['fighting', 'dark', 'fairy'],
    noDamageTo: [],
  },
  steel: {
    doubleDamageTo: ['ice', 'rock', 'fairy'],
    halfDamageTo: ['fire', 'water', 'electric', 'steel'],
    noDamageTo: [],
  },
  fairy: {
    doubleDamageTo: ['fighting', 'dragon', 'dark'],
    halfDamageTo: ['fire', 'poison', 'steel'],
    noDamageTo: [],
  },
}

export function classifyMoveTier(power: number): BattleMoveTier {
  if (power >= 90) return 'forte'
  if (power >= 55) return 'medio'
  return 'fraco'
}

export function getMoveTierMultiplier(tier: BattleMoveTier): number {
  if (tier === 'forte') return 1.15
  if (tier === 'fraco') return 0.9
  return 1
}

export function withInitialCooldown(moves: BattleMove[]): BattleMoveSlot[] {
  return moves.map((move) => ({
    ...move,
    cooldownTurns: 0,
  }))
}

export function buildFixedMoveSetFromPool(
  pool: BattleMove[],
  rng: () => number = Math.random,
): BattleMove[] {
  if (pool.length === 0) {
    return []
  }

  const byTier: Record<BattleMoveTier, BattleMove[]> = {
    fraco: [],
    medio: [],
    forte: [],
  }
  pool.forEach((move) => {
    byTier[move.tier].push(move)
  })

  const pickRandom = (source: BattleMove[]): BattleMove | undefined => {
    if (source.length === 0) {
      return undefined
    }
    const index = Math.floor(rng() * source.length)
    const [picked] = source.splice(index, 1)
    return picked
  }

  const selected: BattleMove[] = []
  const tierTargets: Array<{ tier: BattleMoveTier; count: number }> = [
    { tier: 'fraco', count: 2 },
    { tier: 'medio', count: 1 },
    { tier: 'forte', count: 1 },
  ]

  tierTargets.forEach(({ tier, count }) => {
    for (let i = 0; i < count; i += 1) {
      const picked = pickRandom(byTier[tier])
      if (picked) {
        selected.push(picked)
      }
    }
  })

  const remaining = [...byTier.fraco, ...byTier.medio, ...byTier.forte]
  while (selected.length < 4 && remaining.length > 0) {
    const picked = pickRandom(remaining)
    if (picked) {
      selected.push(picked)
    }
  }

  while (selected.length < 4) {
    const fallback = pool[Math.floor(rng() * pool.length)]
    if (!fallback) {
      break
    }
    selected.push(fallback)
  }

  return selected.slice(0, 4)
}

export function decrementCooldownsForSideTurn(moves: BattleMoveSlot[]): BattleMoveSlot[] {
  return moves.map((move) => ({
    ...move,
    cooldownTurns: Math.max(0, move.cooldownTurns - 1),
  }))
}

export function canUseMove(move: BattleMoveSlot): boolean {
  return move.cooldownTurns === 0
}

export function applyMoveCooldown(move: BattleMoveSlot): BattleMoveSlot {
  if (move.tier !== 'forte') {
    return move
  }
  return {
    ...move,
    cooldownTurns: 2,
  }
}

export function getTypeEffectiveness(
  moveType: string,
  defenderTypes: string[],
  typeChart: Record<string, TypeDamageRelations>,
): number {
  const normalizedMoveType = moveType.toLowerCase()
  const relations =
    OFFICIAL_TYPE_RELATIONS[normalizedMoveType] ??
    typeChart[normalizedMoveType] ??
    typeChart[moveType]
  if (!relations) {
    return 1
  }

  let multiplier = 1
  defenderTypes.forEach((defenderType) => {
    const normalizedDefenderType = defenderType.toLowerCase()
    if (relations.noDamageTo.includes(normalizedDefenderType)) {
      multiplier *= 0
      return
    }
    if (relations.doubleDamageTo.includes(normalizedDefenderType)) {
      multiplier *= 2
    }
    if (relations.halfDamageTo.includes(normalizedDefenderType)) {
      multiplier *= 0.5
    }
  })

  return multiplier
}

interface DamageCalculationInput {
  move: BattleMove
  attackerStats: PokemonBaseStats
  defenderStats: PokemonBaseStats
  attackerTypes: string[]
  defenderTypes: string[]
  attackerWeightKg: number
  defenderWeightKg: number
  typeChart: Record<string, TypeDamageRelations>
  rng?: () => number
}

interface DamageCalculationResult {
  hit: boolean
  damage: number
  effectiveness: number
}

export function calculateMoveDamage({
  move,
  attackerStats,
  defenderStats,
  attackerTypes,
  defenderTypes,
  attackerWeightKg,
  defenderWeightKg,
  typeChart,
  rng = Math.random,
}: DamageCalculationInput): DamageCalculationResult {
  const hitChance = Math.max(0, Math.min(100, move.accuracy))
  const roll = rng() * 100
  if (roll > hitChance) {
    return {
      hit: false,
      damage: 0,
      effectiveness: 1,
    }
  }

  const attack = Math.max(1, attackerStats.attack)
  const defense = Math.max(1, defenderStats.defense)
  const base = move.power * (attack / defense) * 0.42
  const stab = attackerTypes.includes(move.type) ? 1.2 : 1
  const effectiveness = getTypeEffectiveness(move.type, defenderTypes, typeChart)
  const tierMultiplier = getMoveTierMultiplier(move.tier)
  const weightRatio = Math.max(
    0.7,
    Math.min(1.3, attackerWeightKg / Math.max(0.1, defenderWeightKg)),
  )
  const variance = VARIANCE_MIN + (VARIANCE_MAX - VARIANCE_MIN) * rng()
  const rawDamage =
    base * stab * effectiveness * tierMultiplier * weightRatio * variance

  return {
    hit: true,
    effectiveness,
    damage: Math.max(1, Math.round(rawDamage)),
  }
}

interface AiPickInput {
  moves: BattleMoveSlot[]
  attackerStats: PokemonBaseStats
  defenderStats: PokemonBaseStats
  attackerTypes: string[]
  defenderTypes: string[]
  attackerWeightKg: number
  defenderWeightKg: number
  defenderCurrentHp: number
  typeChart: Record<string, TypeDamageRelations>
  rng?: () => number
}

export function chooseAiMoveIndex({
  moves,
  attackerStats,
  defenderStats,
  attackerTypes,
  defenderTypes,
  attackerWeightKg,
  defenderWeightKg,
  defenderCurrentHp,
  typeChart,
  rng = Math.random,
}: AiPickInput): number {
  const available = moves
    .map((move, index) => ({ move, index }))
    .filter(({ move }) => canUseMove(move))

  if (available.length === 0) {
    return 0
  }

  let bestIndex = available[0]?.index ?? 0
  let bestScore = Number.NEGATIVE_INFINITY

  available.forEach(({ move, index }) => {
    const preview = calculateMoveDamage({
      move,
      attackerStats,
      defenderStats,
      attackerTypes,
      defenderTypes,
      attackerWeightKg,
      defenderWeightKg,
      typeChart,
      rng: () => 0.5,
    })

    const hitRate = Math.max(0, Math.min(1, move.accuracy / 100))
    const finishingBonus = preview.damage >= defenderCurrentHp ? 40 : 0
    const randomJitter = 0.92 + 0.16 * rng()
    const score = (preview.damage * hitRate + finishingBonus) * randomJitter

    if (score > bestScore) {
      bestScore = score
      bestIndex = index
    }
  })

  return bestIndex
}

export function chooseFirstAttacker(
  playerSpeed: number,
  enemySpeed: number,
  rng: () => number = Math.random,
): 'player' | 'enemy' {
  if (playerSpeed === enemySpeed) {
    return rng() >= 0.5 ? 'player' : 'enemy'
  }
  return playerSpeed > enemySpeed ? 'player' : 'enemy'
}

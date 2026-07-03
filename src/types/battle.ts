import type { PokemonBaseStats } from './pokemon'

export type DifficultyTier = 'facil' | 'medio' | 'dificil'
export type BattleResult = 'win' | 'loss'
export type BattleMoveTier = 'forte' | 'medio' | 'fraco'

export interface BattleMoveResource {
  name: string
  url: string
}

export interface BattleMove {
  id: number
  name: string
  displayName: string
  type: string
  power: number
  accuracy: number
  pp: number
  tier: BattleMoveTier
}

export interface BattleMoveSlot extends BattleMove {
  cooldownTurns: number
}

export interface TypeDamageRelations {
  doubleDamageTo: string[]
  halfDamageTo: string[]
  noDamageTo: string[]
}

export interface BattlePokemonSeed {
  id: number
  name: string
  displayName: string
  spriteUrl: string
  cryUrl: string
  types: string[]
  weightKg: number
  baseStats: PokemonBaseStats
  moveResources: BattleMoveResource[]
}

export interface BattlePokemonRuntime {
  id: number
  displayName: string
  spriteUrl: string
  cryUrl: string
  types: string[]
  weightKg: number
  currentHp: number
  maxHp: number
  stats: PokemonBaseStats
  moves: BattleMoveSlot[]
}

export interface BattleTurnResult {
  attackerSide: 'player' | 'enemy'
  defenderSide: 'player' | 'enemy'
  moveName: string
  hit: boolean
  damage: number
  effectiveness: number
  defenderHpAfter: number
}

export interface BattleState {
  player: BattlePokemonRuntime
  enemy: BattlePokemonRuntime
  turn: number
  finished: boolean
  winner: 'player' | 'enemy' | null
  log: string[]
}

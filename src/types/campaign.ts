import type { BattleMoveSlot, TypeDamageRelations } from './battle'
import type { PokemonBaseStats } from './pokemon'

export type CampaignSide = 'player' | 'enemy'

export type StatusEffectType =
  | 'none'
  | 'burn'
  | 'poison'
  | 'paralyze'
  | 'sleep'

export interface StatusEffectState {
  type: StatusEffectType
  turnsRemaining: number
}

export interface CampaignRuntimePokemon {
  instanceId?: string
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
  status: StatusEffectState
  knockouts: number
  participated: boolean
}

export interface CampaignBattleState {
  playerTeam: CampaignRuntimePokemon[]
  enemyTeam: CampaignRuntimePokemon[]
  activePlayerIndex: number
  activeEnemyIndex: number
  turn: number
  finished: boolean
  winner: CampaignSide | null
  log: string[]
}

export interface CampaignTurnOutcome {
  state: CampaignBattleState
  playerDamage: number
  enemyDamage: number
}

export interface CampaignRoundInput {
  state: CampaignBattleState
  playerMoveIndex: number
  typeChart: Record<string, TypeDamageRelations>
  rng?: () => number
}

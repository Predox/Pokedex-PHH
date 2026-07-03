import type { BattleMove } from './battle'

export const TEAM_LIMIT = 6
export const BOX_LIMIT = 300
export const DAILY_ENCOUNTER_LIMIT = 100

export const BALL_ITEM_IDS = [
  'master-ball',
  'ultra-ball',
  'great-ball',
  'poke-ball',
  'safari-ball',
  'park-ball',
  'sport-ball',
  'lastrange-ball',
  'lapoke-ball',
  'lagreat-ball',
  'laultra-ball',
  'laheavy-ball',
  'laleaden-ball',
  'lagigaton-ball',
  'lafeather-ball',
  'lawing-ball',
  'lajet-ball',
  'laorigin-ball',
  'net-ball',
  'dive-ball',
  'nest-ball',
  'repeat-ball',
  'timer-ball',
  'luxury-ball',
  'premier-ball',
  'dusk-ball',
  'heal-ball',
  'quick-ball',
  'cherish-ball',
  'dream-ball',
  'beast-ball',
  'lure-ball',
  'level-ball',
  'moon-ball',
  'heavy-ball',
  'fast-ball',
  'friend-ball',
  'love-ball',
] as const

export const BERRY_ITEM_IDS = ['razz-berry', 'nanab-berry', 'pinap-berry'] as const
export const SUPPORT_ITEM_IDS = ['potion', 'super-potion', 'revive', 'rare-candy'] as const

export const INVENTORY_ITEM_IDS = [
  ...BALL_ITEM_IDS,
  ...BERRY_ITEM_IDS,
  ...SUPPORT_ITEM_IDS,
] as const

export type BallItemId = (typeof BALL_ITEM_IDS)[number]
export type BerryItemId = (typeof BERRY_ITEM_IDS)[number]
export type SupportItemId = (typeof SUPPORT_ITEM_IDS)[number]
export type InventoryItemId = (typeof INVENTORY_ITEM_IDS)[number]

export type InventoryState = Record<InventoryItemId, number>

export interface CampaignProgressState {
  currentGymIndex: number
  badges: number
  clearedGymIds: number[]
  totalBattles: number
  totalWins: number
  totalTrainingBattles: number
  totalGymBattles: number
}

export interface SpeciesDexEntry {
  speciesId: number
  seen: boolean
  caught: boolean
  caughtCount: number
  bestInstanceId: string | null
}

export interface PendingMoveOffer {
  move: BattleMove
  learnedAtLevel: number
  sourceSpeciesId: number
}

export interface CampaignPokemonInstance {
  instanceId: string
  speciesId: number
  displayName: string
  level: number
  xp: number
  battles: number
  wins: number
  losses: number
  draws: number
  currentHp: number
  ballUsed: BallItemId
  friendship: number
  isStarter: boolean
  capturedAt: string
  currentMoveSet: BattleMove[]
  blockedMoveIds: number[]
  pendingMoveOffers: PendingMoveOffer[]
  megaEvolutionCount: number
  activeMegaForm: ActiveMegaForm | null
}

export interface ActiveMegaForm {
  id: number
  name: string
  displayName: string
  spriteUrl: string
}

export interface DailyEncounterState {
  dateKey: string
  openedCount: number
}

export interface AbsoluteSaveData {
  version: 2
  updatedAt: string
  pokemonBox: Record<string, CampaignPokemonInstance>
  speciesDex: Record<string, SpeciesDexEntry>
  partyInstanceIds: string[]
  inventory: InventoryState
  campaign: CampaignProgressState
  dailyEncounterState: DailyEncounterState
  megaEnergyBySpecies: Record<string, number>
}

export interface SpeciesCollectionSummary {
  speciesId: number
  count: number
  bestInstanceId: string | null
}

export interface EncounterContext {
  timeOfDay: 'day' | 'night'
  biome: string
  methodTags: string[]
  isAirborne: boolean
  isUnaware: boolean
  throwCount: number
  alreadyCaughtSpecies: boolean
  isUltraBeast: boolean
  moonStoneFamily: boolean
  targetWeightKg: number
  targetBaseSpeed: number
  targetLevel: number
}

export interface EncounterRewardItem {
  itemId: InventoryItemId
  amount: number
}

export interface ItemCatalogEntry {
  id: InventoryItemId
  displayName: string
  spriteUrl: string | null
  category: string
  shortEffect: string | null
  flavorText: string | null
}

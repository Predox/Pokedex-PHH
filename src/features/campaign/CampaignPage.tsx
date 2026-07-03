import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type DragEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import {
  addMegaEnergyForSpecies,
  addInventoryItem,
  addPartyInstance,
  addPokemonInstance,
  clearAbsoluteSave,
  consumeDailyEncounter,
  consumeInventoryItem,
  createPokemonInstanceId,
  exportAbsoluteSaveJson,
  getBoxInstances,
  getPartyInstances,
  getTodayDateKey,
  hasChosenStarter,
  importAbsoluteSaveJson,
  loadAbsoluteSave,
  releasePokemonInstance,
  removePartyInstance,
  replacePokemonInstance,
  setPartyInstanceIds,
  updateAbsoluteSave,
  updateCampaignProgress,
} from '../../services/absoluteSave'
import { getTypeEffectiveness, withInitialCooldown } from '../../services/battleEngine'
import {
  createCampaignBattleState,
  buildCampaignMoveSet,
  createCampaignRuntimePokemon,
  resolveCampaignEnemyAction,
  resolveCampaignPlayerAction,
  reviveFaintedPokemon,
  switchActivePlayerPokemon,
} from '../../services/campaignEngine'
import {
  applyBattleOutcomeToInstance,
  applyMoveOfferDecision,
  applyXpToPokemonInstance,
  compareBattleMoves,
  createCampaignPokemonInstance,
  getInstanceBattleStats,
  restorePokemonInstanceHp,
  toPokemonProgress,
} from '../../services/campaignPokemon'
import {
  STARTER_SPECIES_IDS,
  buildEncounterContext,
  computeCaptureChance,
  getBattleBackSpriteUrl,
  getBerryXpBonus,
  getCaptureSceneSpriteUrl,
  shouldPokemonFlee,
} from '../../services/captureEngine'
import {
  getAllPokemonCatalog,
  getItemCatalogEntry,
  getMegaPokemonCandidatesByType,
  getPokemonBattleSeed,
  getPokemonDetail,
  getPokemonMegaTransformOptions,
  getPokemonNamesByType,
  getTypeDamageRelations,
} from '../../services/pokeApi'
import { getDefaultPokemonProgress, getXpToNextLevel } from '../../services/battleProgress'
import {
  BALL_ITEM_IDS,
  BERRY_ITEM_IDS,
  BOX_LIMIT,
  DAILY_ENCOUNTER_LIMIT,
  TEAM_LIMIT,
  type AbsoluteSaveData,
  type BallItemId,
  type BerryItemId,
  type CampaignPokemonInstance,
  type EncounterRewardItem,
  type InventoryItemId,
  type ItemCatalogEntry,
} from '../../types/game'
import type { CampaignBattleState, CampaignRuntimePokemon } from '../../types/campaign'
import type { TypeDamageRelations } from '../../types/battle'
import type { PokemonCatalogItem, PokemonDetail, PokemonTransformOption } from '../../types/pokemon'

const STARTER_SET = new Set<number>(STARTER_SPECIES_IDS)

const GYM_CONFIG = [
  { name: 'Pewter', leader: 'Brock', type: 'rock', enemyCount: 3, levelOffset: 2, xpReward: 88 },
  { name: 'Cerulean', leader: 'Misty', type: 'water', enemyCount: 3, levelOffset: 4, xpReward: 105 },
  { name: 'Vermilion', leader: 'Lt. Surge', type: 'electric', enemyCount: 3, levelOffset: 5, xpReward: 124 },
  { name: 'Celadon', leader: 'Erika', type: 'grass', enemyCount: 4, levelOffset: 7, xpReward: 144 },
  { name: 'Fuchsia', leader: 'Koga', type: 'poison', enemyCount: 4, levelOffset: 9, xpReward: 168 },
  { name: 'Saffron', leader: 'Sabrina', type: 'psychic', enemyCount: 4, levelOffset: 11, xpReward: 194 },
  { name: 'Cinnabar', leader: 'Blaine', type: 'fire', enemyCount: 5, levelOffset: 13, xpReward: 226 },
  { name: 'Viridian', leader: 'Giovanni', type: 'ground', enemyCount: 6, levelOffset: 15, xpReward: 270 },
] as const

const MEGA_INITIAL_COST = 200
const MEGA_REPEAT_COSTS = [60, 45, 30] as const
const MEGA_GYM_REWARD_BASE = 110
const MEGA_GYM_REWARD_STEP = 20

const TRAINING_REWARD_TABLE: RewardRoll[] = [
  { itemId: 'poke-ball', amount: 2, weight: 60 },
  { itemId: 'razz-berry', amount: 1, weight: 20 },
  { itemId: 'potion', amount: 1, weight: 12 },
  { itemId: 'great-ball', amount: 1, weight: 8 },
]

const EARLY_GYM_REWARD_TABLE: RewardRoll[] = [
  { itemId: 'poke-ball', amount: 3, weight: 35 },
  { itemId: 'great-ball', amount: 2, weight: 25 },
  { itemId: 'razz-berry', amount: 2, weight: 18 },
  { itemId: 'potion', amount: 2, weight: 10 },
  { itemId: 'revive', amount: 1, weight: 8 },
  { itemId: 'rare-candy', amount: 1, weight: 4 },
]

const MID_GYM_REWARD_TABLE: RewardRoll[] = [
  { itemId: 'great-ball', amount: 2, weight: 25 },
  { itemId: 'ultra-ball', amount: 1, weight: 20 },
  { itemId: 'razz-berry', amount: 2, weight: 18 },
  { itemId: 'nanab-berry', amount: 2, weight: 12 },
  { itemId: 'potion', amount: 2, weight: 10 },
  { itemId: 'revive', amount: 1, weight: 10 },
  { itemId: 'rare-candy', amount: 1, weight: 5 },
]

const LATE_GYM_REWARD_TABLE: RewardRoll[] = [
  { itemId: 'ultra-ball', amount: 2, weight: 30 },
  { itemId: 'great-ball', amount: 2, weight: 18 },
  { itemId: 'razz-berry', amount: 3, weight: 14 },
  { itemId: 'nanab-berry', amount: 2, weight: 12 },
  { itemId: 'super-potion', amount: 2, weight: 10 },
  { itemId: 'revive', amount: 1, weight: 10 },
  { itemId: 'rare-candy', amount: 1, weight: 6 },
]

const ITEM_HEAL_VALUES: Partial<Record<InventoryItemId, number>> = {
  potion: 20,
  'super-potion': 50,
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

const BATTLE_STAGE_GRADIENT_BY_TYPE: Record<string, string> = {
  normal: 'linear-gradient(180deg, #8cc5e3 0%, #dff7ff 46%, #7fbc71 47%, #5c944d 100%)',
  fire: 'linear-gradient(180deg, #ffce87 0%, #ffe8bf 42%, #d7733f 43%, #8b4027 100%)',
  water: 'linear-gradient(180deg, #86d7ff 0%, #daf4ff 44%, #53a6dc 45%, #1f5d8a 100%)',
  grass: 'linear-gradient(180deg, #8fe1a3 0%, #e8ffd8 42%, #65b86d 43%, #2f6d39 100%)',
  electric: 'linear-gradient(180deg, #ffe685 0%, #fff7cb 44%, #d9b73b 45%, #8d6f17 100%)',
  ground: 'linear-gradient(180deg, #e7ca9e 0%, #f5ead8 44%, #ba8650 45%, #70452a 100%)',
  rock: 'linear-gradient(180deg, #d6d0bb 0%, #f0ecdd 42%, #97896b 43%, #5d513f 100%)',
  poison: 'linear-gradient(180deg, #d6bbff 0%, #f1e8ff 42%, #9a67c8 43%, #53316f 100%)',
  flying: 'linear-gradient(180deg, #b8d7ff 0%, #f3faff 40%, #8fb9d9 41%, #527da3 100%)',
  bug: 'linear-gradient(180deg, #d7f39e 0%, #f7ffe0 42%, #9eb95f 43%, #57702f 100%)',
  psychic: 'linear-gradient(180deg, #ffc7e5 0%, #fff0f8 42%, #d97cab 43%, #7b3958 100%)',
  ice: 'linear-gradient(180deg, #bdf1ff 0%, #effcff 42%, #8cc8da 43%, #497488 100%)',
  dragon: 'linear-gradient(180deg, #cfd6ff 0%, #f4f5ff 42%, #7c8ae2 43%, #414c8f 100%)',
  ghost: 'linear-gradient(180deg, #cbc3e7 0%, #f1edff 42%, #7d71a6 43%, #44395f 100%)',
  dark: 'linear-gradient(180deg, #b8b1c1 0%, #ece9f0 42%, #6a6174 43%, #322f39 100%)',
  steel: 'linear-gradient(180deg, #d8e3ec 0%, #f7fbff 42%, #99adbd 43%, #556575 100%)',
  fighting: 'linear-gradient(180deg, #ffb7a8 0%, #fff0ec 42%, #d96f61 43%, #7b2d27 100%)',
  fairy: 'linear-gradient(180deg, #ffd8ee 0%, #fff2fa 42%, #d58ab2 43%, #81496b 100%)',
}

const TYPE_THEME_BY_KEY: Record<
  string,
  { surface: string; border: string; ink: string; soft: string }
> = {
  normal: { surface: '#edf2f5', border: '#8c9ca6', ink: '#455660', soft: '#f7fafc' },
  fire: { surface: '#ffe3cc', border: '#da7a40', ink: '#7a3817', soft: '#fff4ea' },
  water: { surface: '#d7efff', border: '#4f97d0', ink: '#17496c', soft: '#eff9ff' },
  grass: { surface: '#dff6d8', border: '#58a86d', ink: '#1f5a31', soft: '#f1fff0' },
  electric: { surface: '#fff2b9', border: '#d2a92b', ink: '#715000', soft: '#fff9dd' },
  ground: { surface: '#efd8bd', border: '#b5844c', ink: '#684222', soft: '#faf0e2' },
  rock: { surface: '#e6dfcf', border: '#988568', ink: '#584a35', soft: '#f3eee6' },
  poison: { surface: '#ecd8ff', border: '#9b69c2', ink: '#5a2c78', soft: '#f6eeff' },
  flying: { surface: '#dbe9ff', border: '#7ea5cf', ink: '#365676', soft: '#eef5ff' },
  bug: { surface: '#e5f5cb', border: '#92ad43', ink: '#455c14', soft: '#f5fde9' },
  psychic: { surface: '#ffddee', border: '#cf7ca9', ink: '#743255', soft: '#fff0f7' },
  ice: { surface: '#dff8ff', border: '#7cb7c8', ink: '#245b6b', soft: '#f1fdff' },
  dragon: { surface: '#e0e4ff', border: '#7787d5', ink: '#39468a', soft: '#f1f3ff' },
  ghost: { surface: '#e3ddf2', border: '#7a6b9f', ink: '#46386a', soft: '#f1edfa' },
  dark: { surface: '#ddd9e3', border: '#6a6174', ink: '#312c39', soft: '#edeaf2' },
  steel: { surface: '#e3ebf2', border: '#8ea3b3', ink: '#415361', soft: '#f3f8fc' },
  fighting: { surface: '#ffd9d1', border: '#cc6b62', ink: '#742d28', soft: '#fff0ed' },
  fairy: { surface: '#ffe3f2', border: '#cf83a7', ink: '#7c3c60', soft: '#fff1f8' },
}

const BOX_LEVEL_OPTIONS = [
  { value: 'all', label: 'Todos os niveis' },
  { value: '1-10', label: 'Nivel 1-10' },
  { value: '11-20', label: 'Nivel 11-20' },
  { value: '21-30', label: 'Nivel 21-30' },
  { value: '31-40', label: 'Nivel 31-40' },
  { value: '41-50', label: 'Nivel 41-50' },
] as const

const BOX_RARITY_OPTIONS = [
  { value: 'all', label: 'Todas as raridades' },
  { value: 'common', label: 'Comum' },
  { value: 'rare', label: 'Raro' },
  { value: 'legendary', label: 'Lendario' },
  { value: 'mythical', label: 'Mitico' },
] as const

const BOX_SORT_OPTIONS = [
  { value: 'level-desc', label: 'Nivel mais alto' },
  { value: 'name-asc', label: 'Nome A-Z' },
  { value: 'captured-desc', label: 'Captura mais recente' },
  { value: 'species-asc', label: 'Numero da especie' },
] as const

type BattleKind = 'training' | 'gym'
type CampaignSection = 'hub' | 'box' | 'bag'
type BoxRosterFilter = 'all' | 'party' | 'box'
type BoxLevelFilter = (typeof BOX_LEVEL_OPTIONS)[number]['value']
type BoxRarityFilter = (typeof BOX_RARITY_OPTIONS)[number]['value']
type BoxSortKey = (typeof BOX_SORT_OPTIONS)[number]['value']
type BattleAnimationSpeed = 1 | 2 | 3
type RetroIconName =
  | 'dex'
  | 'battle'
  | 'bag'
  | 'hub'
  | 'box'
  | 'loot'
  | 'up'
  | 'down'
  | 'party'
  | 'release'
  | 'candy'
  | 'export'
  | 'import'
  | 'reset'
  | 'close'
  | 'view'
  | 'gift'
  | 'throw'

interface RewardRoll {
  itemId: InventoryItemId
  amount: number
  weight: number
}

interface ActiveEncounter {
  detail: PokemonDetail
  selectedBallId: BallItemId | null
  selectedBerryId: BerryItemId | null
  throwCount: number
  status: 'active' | 'caught' | 'fled' | 'dismissed'
  message: string | null
}

interface CampaignBattleSession {
  kind: BattleKind
  gymIndex: number | null
  state: CampaignBattleState
  typeChart: Record<string, TypeDamageRelations>
  xpReward: number
  resultApplied: boolean
  resultText: string | null
  rewardItems: EncounterRewardItem[]
  megaEnergyReward: MegaEnergyReward | null
}

interface MegaEnergyReward {
  speciesId: number
  speciesDisplayName: string
  amount: number
}

interface CampaignEnemyTeamResult {
  team: CampaignRuntimePokemon[]
  megaEnergyReward: MegaEnergyReward | null
}

interface RewardModalState {
  title: string
  items: EncounterRewardItem[]
}

type BattleUsableItemId = 'potion' | 'super-potion' | 'revive'

const BATTLE_ANIMATION_SPEEDS = [1, 2, 3] as const
const habitatImageUrlCache = new Map<string, Promise<string | null>>()

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

function hpPercent(currentHp: number, maxHp: number): number {
  if (maxHp <= 0) {
    return 0
  }
  return clamp((currentHp / maxHp) * 100, 0, 100)
}

function getMegaEvolutionCost(megaEvolutionCount: number): number {
  if (megaEvolutionCount <= 0) {
    return MEGA_INITIAL_COST
  }
  return MEGA_REPEAT_COSTS[Math.min(megaEvolutionCount - 1, MEGA_REPEAT_COSTS.length - 1)] ?? 30
}

function getGymMegaEnergyReward(gymIndex: number): number {
  return MEGA_GYM_REWARD_BASE + Math.max(0, Math.floor(gymIndex)) * MEGA_GYM_REWARD_STEP
}

function shuffle<T>(values: T[]): T[] {
  const cloned = [...values]
  for (let index = cloned.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1))
    const current = cloned[index]
    cloned[index] = cloned[swapIndex] as T
    cloned[swapIndex] = current as T
  }
  return cloned
}

function slugToTitle(value: string): string {
  return value
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms)
  })
}

function normalizeTypeKey(typeName: string): string {
  return typeName.trim().toLowerCase()
}

function getTypeTheme(typeName: string) {
  return TYPE_THEME_BY_KEY[normalizeTypeKey(typeName)] ?? TYPE_THEME_BY_KEY.normal
}

function getTypeSurfaceStyle(typeName: string): CSSProperties {
  const theme = getTypeTheme(typeName)
  return {
    background: `linear-gradient(180deg, ${theme.soft}, ${theme.surface})`,
    borderColor: theme.border,
    color: theme.ink,
  }
}

function getBoxRarityKey(detail: PokemonDetail | null | undefined): Exclude<BoxRarityFilter, 'all'> {
  if (detail?.isMythical) {
    return 'mythical'
  }
  if (detail?.isLegendary) {
    return 'legendary'
  }
  if ((detail?.captureRate ?? 255) <= 45) {
    return 'rare'
  }
  return 'common'
}

function getBoxRarityLabel(rarity: Exclude<BoxRarityFilter, 'all'>): string {
  if (rarity === 'mythical') {
    return 'Mitico'
  }
  if (rarity === 'legendary') {
    return 'Lendario'
  }
  if (rarity === 'rare') {
    return 'Raro'
  }
  return 'Comum'
}

function matchesBoxLevelFilter(level: number, filter: BoxLevelFilter): boolean {
  if (filter === 'all') {
    return true
  }
  const [minValue, maxValue] = filter.split('-').map((value) => Number(value))
  return level >= minValue && level <= maxValue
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

function preloadImage(url: string | null | undefined): Promise<void> {
  if (!url) {
    return Promise.resolve()
  }

  return new Promise((resolve) => {
    const image = new Image()
    image.onload = () => resolve()
    image.onerror = () => resolve()
    image.src = url
  })
}

function formatItemName(
  itemId: InventoryItemId,
  itemCatalogById: Record<string, ItemCatalogEntry>,
): string {
  return itemCatalogById[itemId]?.displayName ?? slugToTitle(itemId)
}

function formatRewards(
  items: EncounterRewardItem[],
  itemCatalogById: Record<string, ItemCatalogEntry>,
): string {
  if (items.length === 0) {
    return 'Sem itens extras.'
  }
  return items
    .map((item) => `${item.amount}x ${formatItemName(item.itemId, itemCatalogById)}`)
    .join(', ')
}

function findPendingMoveOfferInstanceId(save: AbsoluteSaveData): string | null {
  return (
    Object.values(save.pokemonBox).find((instance) => instance.pendingMoveOffers.length > 0)
      ?.instanceId ?? null
  )
}

function buildLevelProgress(level: number) {
  return {
    ...getDefaultPokemonProgress(),
    level,
  }
}

function pickWeightedReward(table: RewardRoll[]): EncounterRewardItem {
  const totalWeight = table.reduce((sum, entry) => sum + entry.weight, 0)
  let roll = Math.random() * totalWeight
  for (const entry of table) {
    roll -= entry.weight
    if (roll <= 0) {
      return { itemId: entry.itemId, amount: entry.amount }
    }
  }
  const fallback = table[table.length - 1] ?? table[0]
  return { itemId: fallback.itemId, amount: fallback.amount }
}

function rollRewards(kind: BattleKind, gymIndex: number | null): EncounterRewardItem[] {
  if (kind === 'training') {
    return [pickWeightedReward(TRAINING_REWARD_TABLE)]
  }

  const index = gymIndex ?? 0
  const table =
    index <= 1
      ? EARLY_GYM_REWARD_TABLE
      : index <= 4
        ? MID_GYM_REWARD_TABLE
        : LATE_GYM_REWARD_TABLE
  const rolls = index <= 1 ? 2 : index <= 4 ? 3 : 4
  const merged = new Map<InventoryItemId, number>()

  for (let turn = 0; turn < rolls; turn += 1) {
    const reward = pickWeightedReward(table)
    merged.set(reward.itemId, (merged.get(reward.itemId) ?? 0) + reward.amount)
  }

  return Array.from(merged.entries()).map(([itemId, amount]) => ({ itemId, amount }))
}

function getInitialBallId(save: AbsoluteSaveData): BallItemId | null {
  return BALL_ITEM_IDS.find((itemId) => (save.inventory[itemId] ?? 0) > 0) ?? null
}

function getEncounterRollGate(detail: PokemonDetail): number {
  const rarityFactor = detail.isMythical ? 0.08 : detail.isLegendary ? 0.18 : 1
  const captureFactor = clamp(((detail.captureRate ?? 45) + 25) / 255, 0.18, 1)
  return rarityFactor * captureFactor
}

function getBattleStageStyle(
  detail: PokemonDetail | null,
  habitatImageUrl: string | null = null,
): CSSProperties {
  const primaryType = detail?.types[0]?.type ?? 'normal'
  const gradient =
    BATTLE_STAGE_GRADIENT_BY_TYPE[primaryType] ?? BATTLE_STAGE_GRADIENT_BY_TYPE.normal

  if (!habitatImageUrl) {
    return {
      backgroundImage: gradient,
    }
  }

  return {
    backgroundImage: `linear-gradient(180deg, rgba(255, 255, 255, 0.12), rgba(8, 20, 36, 0.2)), url("${habitatImageUrl}")`,
    backgroundSize: 'cover, cover',
    backgroundPosition: 'center, center',
    backgroundRepeat: 'no-repeat, no-repeat',
  }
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

function getBattleThumbnailSpriteUrl(
  detail: PokemonDetail | null,
  fallbackSpriteUrl: string,
): string {
  return (
    detail?.assetPack?.showdownFrontSpriteUrl ??
    detail?.assetPack?.animatedFrontSpriteUrl ??
    detail?.assetPack?.defaultFrontSpriteUrl ??
    detail?.spriteUrl ??
    fallbackSpriteUrl
  )
}

function reorderPartyIds(ids: string[], draggedId: string, targetId: string): string[] {
  const draggedIndex = ids.indexOf(draggedId)
  const targetIndex = ids.indexOf(targetId)
  if (draggedIndex === -1 || targetIndex === -1 || draggedIndex === targetIndex) {
    return ids
  }

  const next = [...ids]
  const [dragged] = next.splice(draggedIndex, 1)
  const adjustedTargetIndex = draggedIndex < targetIndex ? targetIndex - 1 : targetIndex
  const insertAt = draggedIndex < targetIndex ? adjustedTargetIndex + 1 : adjustedTargetIndex
  next.splice(insertAt, 0, dragged as string)
  return next
}

function canApplyBattleItemToPokemon(
  itemId: BattleUsableItemId,
  pokemon: CampaignRuntimePokemon | null | undefined,
): boolean {
  if (!pokemon) {
    return false
  }
  if (itemId === 'revive') {
    return pokemon.currentHp <= 0
  }
  return pokemon.currentHp > 0 && pokemon.currentHp < pokemon.maxHp
}

function getEffectiveSpeed(pokemon: CampaignRuntimePokemon): number {
  const baseSpeed = pokemon.stats.speed
  if (pokemon.status.type === 'paralyze') {
    return Math.max(1, Math.floor(baseSpeed * 0.75))
  }
  return baseSpeed
}

function RetroIcon({ name }: { name: RetroIconName }) {
  if (name === 'dex') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 4h16v16H4zM8 8h8M8 12h8M8 16h5" />
      </svg>
    )
  }
  if (name === 'battle') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="m7 4 4 8-5 8M17 4l-4 8 5 8" />
      </svg>
    )
  }
  if (name === 'bag') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M7 9V7a5 5 0 0 1 10 0v2M5 9h14l-1 10H6z" />
      </svg>
    )
  }
  if (name === 'hub') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 11 12 4l8 7M6 10v10h12V10" />
      </svg>
    )
  }
  if (name === 'box') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 8h16v11H4zM4 8l3-4h10l3 4M12 8v11" />
      </svg>
    )
  }
  if (name === 'loot') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 7h14v12H5zM5 11h14M12 7v12M8 4h8" />
      </svg>
    )
  }
  if (name === 'up' || name === 'down') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={name === 'up' ? 'm6 14 6-6 6 6' : 'm6 10 6 6 6-6'} />
      </svg>
    )
  }
  if (name === 'party') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M7 8a3 3 0 1 0 0 .01ZM17 8a3 3 0 1 0 0 .01ZM4 20a4 4 0 0 1 6-3.46M20 20a4 4 0 0 0-6-3.46M12 13a3 3 0 1 0 0 .01ZM8 20a4 4 0 0 1 8 0" />
      </svg>
    )
  }
  if (name === 'release') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M6 18 18 6M6 6l12 12" />
      </svg>
    )
  }
  if (name === 'candy') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M8 8a3 3 0 1 1 4-4l4 4a3 3 0 1 1-4 4l-4-4ZM8 8l8 8M8 16a3 3 0 1 0 4 4l4-4a3 3 0 1 0-4-4l-4 4Z" />
      </svg>
    )
  }
  if (name === 'export' || name === 'import') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 4v12M7 9l5-5 5 5M5 20h14" transform={name === 'import' ? 'rotate(180 12 12)' : undefined} />
      </svg>
    )
  }
  if (name === 'reset') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 12a8 8 0 1 0 2.34-5.66M4 4v6h6" />
      </svg>
    )
  }
  if (name === 'close') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M6 6 18 18M18 6 6 18" />
      </svg>
    )
  }
  if (name === 'view') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M3 12s3.5-5 9-5 9 5 9 5-3.5 5-9 5-9-5-9-5ZM12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z" />
      </svg>
    )
  }
  if (name === 'gift') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 8h16v12H4zM4 11h16M12 8v12M9 8c-1.66 0-3-1.34-3-3 0-.8.32-1.56.88-2.12C7.44 2.32 8.2 2 9 2c2.2 0 3 2 3 4 0-2 .8-4 3-4 .8 0 1.56.32 2.12.88A3 3 0 0 1 15 8" />
      </svg>
    )
  }
  if (name === 'throw') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18ZM3 12h18M12 3a4 4 0 0 1 4 4H8a4 4 0 0 1 4-4Z" />
      </svg>
    )
  }

  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 4v16M4 12h16" />
    </svg>
  )
}

function ButtonLabel({ icon, label }: { icon: RetroIconName; label: string }) {
  return (
    <span className="campaign-button-content">
      <RetroIcon name={icon} />
      <span>{label}</span>
    </span>
  )
}

interface CampaignPokemonCardSelectProps {
  label: string
  placeholder: string
  options: CampaignPokemonInstance[]
  selectedId: string | null
  onChange: (instanceId: string) => void
  detailsBySpeciesId: Record<number, PokemonDetail>
  disabled?: boolean
}

function getCampaignPickerSpriteUrl(
  instance: CampaignPokemonInstance,
  detailsBySpeciesId: Record<number, PokemonDetail>,
): string {
  const detail = detailsBySpeciesId[instance.speciesId] ?? null
  const fallbackSpriteUrl = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${instance.speciesId}.png`
  return getBattleThumbnailSpriteUrl(detail, fallbackSpriteUrl)
}

function CampaignPokemonCardSelect({
  label,
  placeholder,
  options,
  selectedId,
  onChange,
  detailsBySpeciesId,
  disabled = false,
}: CampaignPokemonCardSelectProps) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const [open, setOpen] = useState(false)

  const selectedOption = useMemo(
    () => options.find((instance) => instance.instanceId === selectedId) ?? null,
    [options, selectedId],
  )

  useEffect(() => {
    if (!open) {
      return
    }

    const handlePointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
      }
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  useEffect(() => {
    if (disabled && open) {
      setOpen(false)
    }
  }, [disabled, open])

  useEffect(() => {
    setOpen(false)
  }, [selectedId])

  return (
    <div className="search-box campaign-card-select" ref={rootRef}>
      <span>{label}</span>
      <button
        type="button"
        className={`campaign-card-select-trigger${open ? ' active' : ''}`}
        onClick={() => {
          if (!disabled) {
            setOpen((current) => !current)
          }
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        disabled={disabled}
      >
        {selectedOption ? (
          <span className="campaign-card-select-card preview">
            <img
              src={getCampaignPickerSpriteUrl(selectedOption, detailsBySpeciesId)}
              alt=""
              loading="lazy"
              aria-hidden="true"
            />
            <strong>{selectedOption.displayName}</strong>
            <small>Lv {selectedOption.level}</small>
          </span>
        ) : (
          <span className="campaign-card-select-placeholder">{placeholder}</span>
        )}
        <span className="campaign-card-select-chevron" aria-hidden="true">
          <RetroIcon name={open ? 'up' : 'down'} />
        </span>
      </button>

      {open ? (
        <div className="campaign-card-select-popover" role="listbox" aria-label={label}>
          <div className="campaign-card-select-grid">
            {options.map((instance) => {
              const active = instance.instanceId === selectedId

              return (
                <button
                  key={instance.instanceId}
                  type="button"
                  className={`campaign-card-select-card option${active ? ' selected' : ''}`}
                  onClick={() => onChange(instance.instanceId)}
                  role="option"
                  aria-selected={active}
                >
                  <img
                    src={getCampaignPickerSpriteUrl(instance, detailsBySpeciesId)}
                    alt=""
                    loading="lazy"
                    aria-hidden="true"
                  />
                  <strong>{instance.displayName}</strong>
                  <small>Lv {instance.level}</small>
                </button>
              )
            })}
          </div>
        </div>
      ) : null}
    </div>
  )
}

export function CampaignPage() {
  const navigate = useNavigate()
  const detailCacheRef = useRef<Record<number, PokemonDetail>>({})
  const damageTimerRef = useRef<number | null>(null)
  const queuedEncounterPromiseRef = useRef<Promise<PokemonDetail> | null>(null)
  const importSaveInputRef = useRef<HTMLInputElement | null>(null)
  const partyDragCommittedRef = useRef(false)

  const [saveData, setSaveData] = useState(() => loadAbsoluteSave())
  const [catalog, setCatalog] = useState<PokemonCatalogItem[]>([])
  const [loadingCatalog, setLoadingCatalog] = useState(true)
  const [catalogError, setCatalogError] = useState<string | null>(null)
  const [section, setSection] = useState<CampaignSection>('hub')
  const [boxSearchTerm, setBoxSearchTerm] = useState('')
  const [boxRosterFilter, setBoxRosterFilter] = useState<BoxRosterFilter>('all')
  const [boxLevelFilter, setBoxLevelFilter] = useState<BoxLevelFilter>('all')
  const [boxTypeFilter, setBoxTypeFilter] = useState<string>('all')
  const [boxRarityFilter, setBoxRarityFilter] = useState<BoxRarityFilter>('all')
  const [boxSortKey, setBoxSortKey] = useState<BoxSortKey>('level-desc')
  const [activeEncounter, setActiveEncounter] = useState<ActiveEncounter | null>(null)
  const [queuedEncounterDetail, setQueuedEncounterDetail] = useState<PokemonDetail | null>(null)
  const [encounterModalOpen, setEncounterModalOpen] = useState(false)
  const [encounterLoading, setEncounterLoading] = useState(false)
  const [battleSession, setBattleSession] = useState<CampaignBattleSession | null>(null)
  const [itemCatalogById, setItemCatalogById] = useState<Record<string, ItemCatalogEntry>>({})
  const [message, setMessage] = useState<string | null>(null)
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [selectedUtilityInstanceId, setSelectedUtilityInstanceId] = useState<string | null>(null)
  const [moveOfferInstanceId, setMoveOfferInstanceId] = useState<string | null>(null)
  const [thirdPersonBattleView, setThirdPersonBattleView] = useState(true)
  const [battleAnimationSpeed, setBattleAnimationSpeed] = useState<BattleAnimationSpeed>(1)
  const [battleTurnBusy, setBattleTurnBusy] = useState(false)
  const [draggedBattleItemId, setDraggedBattleItemId] = useState<BattleUsableItemId | null>(null)
  const [battleItemDropTargetId, setBattleItemDropTargetId] = useState<string | null>(null)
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
  const [battleHabitatByType, setBattleHabitatByType] = useState<Record<string, string | null>>({})
  const [megaOptionsBySpecies, setMegaOptionsBySpecies] = useState<Record<number, PokemonTransformOption[]>>({})
  const [rewardModal, setRewardModal] = useState<RewardModalState | null>(null)
  const [partyDragInstanceId, setPartyDragInstanceId] = useState<string | null>(null)
  const [partyPreviewOrder, setPartyPreviewOrder] = useState<string[] | null>(null)
  const [partyDropTargetId, setPartyDropTargetId] = useState<string | null>(null)
  const [detailVersion, setDetailVersion] = useState(0)

  const partyInstances = useMemo(() => getPartyInstances(saveData), [saveData])
  const boxInstances = useMemo(() => getBoxInstances(saveData), [saveData])
  const starterCatalog = useMemo(
    () => catalog.filter((pokemon) => STARTER_SET.has(pokemon.id)),
    [catalog],
  )
  const currentGym =
    GYM_CONFIG[Math.min(saveData.campaign.currentGymIndex, GYM_CONFIG.length - 1)] ?? null
  const hasStarter = hasChosenStarter(saveData)
  const capturedSpeciesCount = Object.keys(saveData.speciesDex).length
  const moveOfferInstance = moveOfferInstanceId
    ? saveData.pokemonBox[moveOfferInstanceId] ?? null
    : null
  const activeMoveOffer = moveOfferInstance?.pendingMoveOffers[0] ?? null
  const activeMoveOfferDetail = moveOfferInstance
    ? detailCacheRef.current[moveOfferInstance.speciesId] ?? null
    : null
  const battleAnimationStyle = useMemo(
    () =>
      ({
        '--battle-windup-duration': `${110 / battleAnimationSpeed}ms`,
        '--battle-dash-duration': `${170 / battleAnimationSpeed}ms`,
      }) as CSSProperties,
    [battleAnimationSpeed],
  )

  useEffect(() => {
    const missingSpeciesIds = Array.from(new Set(boxInstances.map((instance) => instance.speciesId)))
      .filter((speciesId) => !megaOptionsBySpecies[speciesId])
      .slice(0, 8)

    if (missingSpeciesIds.length === 0) {
      return
    }

    let cancelled = false
    void Promise.all(
      missingSpeciesIds.map(async (speciesId) => [
        speciesId,
        await getPokemonMegaTransformOptions(speciesId),
      ] as const),
    ).then((entries) => {
      if (cancelled) {
        return
      }
      setMegaOptionsBySpecies((current) => {
        const next = { ...current }
        entries.forEach(([speciesId, options]) => {
          next[speciesId] = options
        })
        return next
      })
    })

    return () => {
      cancelled = true
    }
  }, [boxInstances, megaOptionsBySpecies])
  const lootboxActionLabel = activeEncounter
    ? activeEncounter.status === 'active'
      ? 'Retomar encontro'
      : 'Ver encontro'
    : busyAction === 'encounter'
      ? 'Abrindo lootbox'
      : 'Abrir lootbox'
  const encounterDismissLabel =
    activeEncounter?.status === 'active' ? 'Deixar ir embora' : 'Encerrar encontro'
  const battleActivePlayer =
    battleSession?.state.playerTeam[battleSession.state.activePlayerIndex] ?? null
  const battleActiveEnemy =
    battleSession?.state.enemyTeam[battleSession.state.activeEnemyIndex] ?? null
  const battlePlayerDetail = battleActivePlayer
    ? detailCacheRef.current[battleActivePlayer.id] ?? null
    : null
  const battleEnemyDetail = battleActiveEnemy
    ? detailCacheRef.current[battleActiveEnemy.id] ?? null
    : null
  const battlePlayerHabitatUrl = battlePlayerDetail
    ? battleHabitatByType[normalizeTypeKey(battlePlayerDetail.types[0]?.type ?? 'normal')] ?? null
    : null
  const battleEnemyHabitatUrl = battleEnemyDetail
    ? battleHabitatByType[normalizeTypeKey(battleEnemyDetail.types[0]?.type ?? 'normal')] ?? null
    : null
  const isTrainingBattle = battleSession?.kind === 'training'
  const battleStageSourceDetail = isTrainingBattle ? battleEnemyDetail ?? battlePlayerDetail : null
  const battleStageSourceHabitatUrl = isTrainingBattle
    ? battleEnemyHabitatUrl ?? battlePlayerHabitatUrl
    : null
  const battlePlayerStageStyle = getBattleStageStyle(
    battleStageSourceDetail ?? battlePlayerDetail,
    battleStageSourceHabitatUrl ?? battlePlayerHabitatUrl,
  )
  const battleEnemyStageStyle = getBattleStageStyle(
    battleStageSourceDetail ?? battleEnemyDetail,
    battleStageSourceHabitatUrl ?? battleEnemyHabitatUrl,
  )
  const battleArenaStageStyle = getBattleStageStyle(
    battleStageSourceDetail ?? battleEnemyDetail ?? battlePlayerDetail,
    battleStageSourceHabitatUrl ?? battleEnemyHabitatUrl ?? battlePlayerHabitatUrl,
  )
  const battlePlayerFrontSpriteUrl = getBattleThumbnailSpriteUrl(
    battlePlayerDetail,
    battleActivePlayer?.spriteUrl ?? '',
  )
  const battlePlayerBackSpriteUrl = battlePlayerDetail
    ? getBattleBackSpriteUrl(battlePlayerDetail)
    : battleActivePlayer?.spriteUrl ?? ''
  const battleEnemyFrontSpriteUrl = getBattleThumbnailSpriteUrl(
    battleEnemyDetail,
    battleActiveEnemy?.spriteUrl ?? '',
  )
  const displayedPartyInstances = useMemo(() => {
    const orderedIds = partyPreviewOrder ?? saveData.partyInstanceIds
    return orderedIds
      .map((instanceId) => saveData.pokemonBox[instanceId])
      .filter((instance): instance is CampaignPokemonInstance => Boolean(instance))
  }, [partyPreviewOrder, saveData.partyInstanceIds, saveData.pokemonBox])
  const availableBoxTypes = useMemo(() => {
    const typeSet = new Set<string>()
    boxInstances.forEach((instance) => {
      const detail = detailCacheRef.current[instance.speciesId]
      detail?.types.forEach((entry) => {
        typeSet.add(normalizeTypeKey(entry.type))
      })
    })
    return Array.from(typeSet).sort((left, right) => left.localeCompare(right))
  }, [boxInstances, detailVersion])
  const filteredBoxInstances = useMemo(() => {
    const normalizedSearch = boxSearchTerm.trim().toLowerCase()
    const filtered = boxInstances.filter((instance) => {
      const detail = detailCacheRef.current[instance.speciesId] ?? null
      const inParty = saveData.partyInstanceIds.includes(instance.instanceId)
      const rarityKey = getBoxRarityKey(detail)
      const matchesSearch =
        normalizedSearch.length === 0 ||
        instance.displayName.toLowerCase().includes(normalizedSearch) ||
        String(instance.speciesId).includes(normalizedSearch)
      const matchesRoster =
        boxRosterFilter === 'all' ||
        (boxRosterFilter === 'party' ? inParty : !inParty)
      const matchesLevel = matchesBoxLevelFilter(instance.level, boxLevelFilter)
      const matchesType =
        boxTypeFilter === 'all' ||
        detail?.types.some((entry) => normalizeTypeKey(entry.type) === boxTypeFilter) === true
      const matchesRarity =
        boxRarityFilter === 'all' || (detail ? rarityKey === boxRarityFilter : false)

      return (
        matchesSearch &&
        matchesRoster &&
        matchesLevel &&
        matchesType &&
        matchesRarity
      )
    })

    return filtered.sort((left, right) => {
      if (boxSortKey === 'name-asc') {
        const byName = left.displayName.localeCompare(right.displayName)
        return byName !== 0 ? byName : right.level - left.level
      }
      if (boxSortKey === 'captured-desc') {
        const byCapture = right.capturedAt.localeCompare(left.capturedAt)
        return byCapture !== 0 ? byCapture : right.level - left.level
      }
      if (boxSortKey === 'species-asc') {
        const bySpecies = left.speciesId - right.speciesId
        return bySpecies !== 0 ? bySpecies : right.level - left.level
      }

      const byLevel = right.level - left.level
      if (byLevel !== 0) {
        return byLevel
      }
      return left.displayName.localeCompare(right.displayName)
    })
  }, [
    boxInstances,
    boxLevelFilter,
    boxRarityFilter,
    boxRosterFilter,
    boxSearchTerm,
    boxSortKey,
    boxTypeFilter,
    detailVersion,
    saveData.partyInstanceIds,
  ])
  const battleUsableItems = useMemo(
    () =>
      (['potion', 'super-potion', 'revive'] as const)
        .map((itemId) => ({
          itemId,
          quantity: saveData.inventory[itemId] ?? 0,
          catalogEntry: itemCatalogById[itemId] ?? null,
        }))
        .filter((item) => item.quantity > 0),
    [itemCatalogById, saveData.inventory],
  )

  const refreshSave = useCallback(() => {
    const nextSave = loadAbsoluteSave()
    setSaveData(nextSave)
    return nextSave
  }, [])

  const ensurePokemonDetail = useCallback(async (speciesId: number | string): Promise<PokemonDetail> => {
    if (typeof speciesId === 'number') {
      const cached = detailCacheRef.current[speciesId]
      if (cached) {
        return cached
      }
    }

    const detail = await getPokemonDetail(speciesId)
    const cached = detailCacheRef.current[detail.id]
    if (cached) {
      return cached
    }
    detailCacheRef.current = {
      ...detailCacheRef.current,
      [detail.id]: detail,
    }
    setDetailVersion((value) => value + 1)
    return detail
  }, [])

  const showDamage = useCallback((side: 'player' | 'enemy', text: string) => {
    setDamageIndicator((current) => ({
      ...current,
      [side]: text,
    }))
    if (damageTimerRef.current !== null) {
      window.clearTimeout(damageTimerRef.current)
    }
    damageTimerRef.current = window.setTimeout(() => {
      setDamageIndicator({ player: null, enemy: null })
    }, 820)
  }, [])

  const ensureBattleHabitat = useCallback(async (typeName: string) => {
    const normalizedType = normalizeTypeKey(typeName)
    if (battleHabitatByType[normalizedType] !== undefined) {
      return battleHabitatByType[normalizedType]
    }
    const habitatUrl = await getHabitatImageUrl(normalizedType)
    setBattleHabitatByType((current) => {
      if (current[normalizedType] !== undefined) {
        return current
      }
      return {
        ...current,
        [normalizedType]: habitatUrl,
      }
    })
    return habitatUrl
  }, [battleHabitatByType])

  const warmBattleVisuals = useCallback(
    async (detail: PokemonDetail | null | undefined) => {
      if (!detail) {
        return
      }
      const primaryType = detail.types[0]?.type ?? 'normal'
      await Promise.allSettled([
        ensureBattleHabitat(primaryType),
        preloadImage(detail.assetPack?.showdownFrontSpriteUrl),
        preloadImage(detail.assetPack?.animatedFrontSpriteUrl),
        preloadImage(detail.assetPack?.defaultFrontSpriteUrl),
        preloadImage(detail.assetPack?.showdownBackSpriteUrl),
        preloadImage(detail.assetPack?.animatedBackSpriteUrl),
        preloadImage(detail.assetPack?.defaultBackSpriteUrl),
        preloadImage(getCaptureSceneSpriteUrl(detail)),
        preloadImage(getBattleBackSpriteUrl(detail)),
      ])
    },
    [ensureBattleHabitat],
  )

  useEffect(() => {
    setLoadingCatalog(true)
    setCatalogError(null)

    void getAllPokemonCatalog()
      .then((list) => {
        setCatalog(list)
      })
      .catch((error: unknown) => {
        const nextMessage =
          error instanceof Error ? error.message : 'Falha ao carregar o catalogo da campanha.'
        setCatalogError(nextMessage)
      })
      .finally(() => {
        setLoadingCatalog(false)
      })
  }, [])

  useEffect(() => {
    return () => {
      if (damageTimerRef.current !== null) {
        window.clearTimeout(damageTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    if (boxInstances.length === 0) {
      setSelectedUtilityInstanceId(null)
      return
    }
    if (
      selectedUtilityInstanceId &&
      boxInstances.some((instance) => instance.instanceId === selectedUtilityInstanceId)
    ) {
      return
    }
    setSelectedUtilityInstanceId(boxInstances[0]?.instanceId ?? null)
  }, [boxInstances, selectedUtilityInstanceId])

  useEffect(() => {
    const pendingId = findPendingMoveOfferInstanceId(saveData)
    if (!pendingId) {
      if (moveOfferInstanceId) {
        setMoveOfferInstanceId(null)
      }
      return
    }
    if (moveOfferInstanceId !== pendingId) {
      setMoveOfferInstanceId(pendingId)
    }
  }, [moveOfferInstanceId, saveData])

  useEffect(() => {
    if (!moveOfferInstance) {
      return
    }
    void ensurePokemonDetail(moveOfferInstance.speciesId).then((detail) => warmBattleVisuals(detail))
  }, [ensurePokemonDetail, moveOfferInstance, warmBattleVisuals])

  useEffect(() => {
    if (!battleActivePlayer && !battleActiveEnemy) {
      return
    }
    if (battleActivePlayer) {
      void ensurePokemonDetail(battleActivePlayer.id).then((detail) => warmBattleVisuals(detail))
    }
    if (battleActiveEnemy) {
      void ensurePokemonDetail(battleActiveEnemy.id).then((detail) => warmBattleVisuals(detail))
    }
  }, [battleActiveEnemy, battleActivePlayer, ensurePokemonDetail, warmBattleVisuals])

  useEffect(() => {
    const speciesToWarm = Array.from(
      new Set([
        ...partyInstances.map((instance) => instance.speciesId),
        ...STARTER_SPECIES_IDS.slice(0, 9),
      ]),
    )

    if (speciesToWarm.length === 0) {
      return
    }

    void Promise.allSettled(
      speciesToWarm.map(async (speciesId) => {
        const detail = await ensurePokemonDetail(speciesId)
        await warmBattleVisuals(detail)
      }),
    )
  }, [ensurePokemonDetail, partyInstances, warmBattleVisuals])

  useEffect(() => {
    if (section !== 'box') {
      return
    }

    const speciesToWarm = Array.from(
      new Set(boxInstances.map((instance) => instance.speciesId)),
    ).filter((speciesId) => !detailCacheRef.current[speciesId])

    if (speciesToWarm.length === 0) {
      return
    }

    let cancelled = false
    async function run(): Promise<void> {
      for (let index = 0; index < speciesToWarm.length; index += 10) {
        if (cancelled) {
          return
        }
        const batch = speciesToWarm.slice(index, index + 10)
        await Promise.allSettled(batch.map((speciesId) => ensurePokemonDetail(speciesId)))
      }
    }

    void run()
    return () => {
      cancelled = true
    }
  }, [boxInstances, ensurePokemonDetail, section])

  const visibleInventoryIds = useMemo(() => {
    const ids = new Set<InventoryItemId>()
    BALL_ITEM_IDS.forEach((itemId) => {
      if ((saveData.inventory[itemId] ?? 0) > 0) {
        ids.add(itemId)
      }
    })
    BERRY_ITEM_IDS.forEach((itemId) => {
      if ((saveData.inventory[itemId] ?? 0) > 0) {
        ids.add(itemId)
      }
    })
    ;(['potion', 'super-potion', 'revive', 'rare-candy'] as const).forEach((itemId) => {
      if ((saveData.inventory[itemId] ?? 0) > 0) {
        ids.add(itemId)
      }
    })
    if (activeEncounter?.selectedBallId) {
      ids.add(activeEncounter.selectedBallId)
    }
    if (activeEncounter?.selectedBerryId) {
      ids.add(activeEncounter.selectedBerryId)
    }
    return Array.from(ids)
  }, [activeEncounter, saveData.inventory])

  useEffect(() => {
    if (visibleInventoryIds.length === 0) {
      return
    }

    const missingIds = visibleInventoryIds.filter((itemId) => !itemCatalogById[itemId])
    if (missingIds.length === 0) {
      return
    }

    void Promise.all(missingIds.map((itemId) => getItemCatalogEntry(itemId)))
      .then((entries) => {
        setItemCatalogById((current) => {
          const next = { ...current }
          entries.forEach((entry) => {
            next[entry.id] = entry
          })
          return next
        })
      })
      .catch(() => {
        // Fallback local continua suficiente para o item.
      })
  }, [itemCatalogById, visibleInventoryIds])

  const encounterChance = useMemo(() => {
    if (!activeEncounter?.selectedBallId) {
      return null
    }
    const leader = partyInstances[0] ?? null
    const context = buildEncounterContext({
      detail: activeEncounter.detail,
      throwCount: activeEncounter.throwCount + 1,
      alreadyCaughtSpecies: Boolean(saveData.speciesDex[String(activeEncounter.detail.id)]?.caught),
      leader,
    })
    return computeCaptureChance({
      captureRate: activeEncounter.detail.captureRate,
      ballId: activeEncounter.selectedBallId,
      berryId: activeEncounter.selectedBerryId,
      context,
      targetTypes: activeEncounter.detail.types.map((type) => type.type),
      targetSpeciesId: activeEncounter.detail.id,
      leader,
    })
  }, [activeEncounter, partyInstances, saveData.speciesDex])

  const loadEncounterTarget = useCallback(async (): Promise<PokemonDetail> => {
    if (catalog.length === 0) {
      throw new Error('Catalogo ainda nao disponivel para sortear encontros.')
    }

    const sampledCandidates = Array.from({ length: 10 }, () =>
      catalog[Math.floor(Math.random() * catalog.length)],
    ).filter((candidate): candidate is PokemonCatalogItem => Boolean(candidate))

    const uniqueCandidates = Array.from(
      new Map(sampledCandidates.map((candidate) => [candidate.id, candidate])).values(),
    )

    const details = await Promise.all(
      uniqueCandidates.map(async (candidate) => {
        const detail = await ensurePokemonDetail(candidate.id)
        void warmBattleVisuals(detail)
        return detail
      }),
    )

    const rolledMatch = shuffle(details).find((detail) => Math.random() <= getEncounterRollGate(detail))
    if (rolledMatch) {
      return rolledMatch
    }

    return details[0] ?? ensurePokemonDetail(catalog[0]?.id ?? 1)
  }, [catalog, ensurePokemonDetail, warmBattleVisuals])

  const primeEncounterTarget = useCallback(
    (force = false): Promise<PokemonDetail> => {
      if (catalog.length === 0) {
        return Promise.reject(new Error('Catalogo ainda nao disponivel para sortear encontros.'))
      }

      if (!force) {
        if (queuedEncounterDetail) {
          return Promise.resolve(queuedEncounterDetail)
        }
        if (queuedEncounterPromiseRef.current) {
          return queuedEncounterPromiseRef.current
        }
      }

      const nextPromise = loadEncounterTarget()
        .then((detail) => {
          setQueuedEncounterDetail(detail)
          return detail
        })
        .finally(() => {
          if (queuedEncounterPromiseRef.current === nextPromise) {
            queuedEncounterPromiseRef.current = null
          }
        })

      queuedEncounterPromiseRef.current = nextPromise
      return nextPromise
    },
    [catalog.length, loadEncounterTarget, queuedEncounterDetail],
  )

  useEffect(() => {
    if (
      !hasStarter ||
      loadingCatalog ||
      catalog.length === 0 ||
      activeEncounter ||
      queuedEncounterDetail
    ) {
      return
    }

    void primeEncounterTarget().catch(() => {
      // Se falhar, a lootbox ainda consegue carregar sob demanda.
    })
  }, [
    activeEncounter,
    catalog.length,
    hasStarter,
    loadingCatalog,
    primeEncounterTarget,
    queuedEncounterDetail,
  ])

  const buildTypeChart = useCallback(async (runtimeTeams: CampaignRuntimePokemon[]) => {
    const uniqueTypes = Array.from(
      new Set(runtimeTeams.flatMap((pokemon) => pokemon.types.map((type) => type.toLowerCase()))),
    )
    const relations = await Promise.all(
      uniqueTypes.map(async (typeName) => [typeName, await getTypeDamageRelations(typeName)] as const),
    )
    return Object.fromEntries(relations)
  }, [])

  const buildPlayerRuntimeTeam = useCallback(
    async (instances: CampaignPokemonInstance[]) => {
      return Promise.all(
        instances.map(async (instance) => {
          const battleSpecies = instance.activeMegaForm?.name ?? instance.speciesId
          const [seed, detail] = await Promise.all([
            getPokemonBattleSeed(battleSpecies),
            ensurePokemonDetail(battleSpecies),
          ])
          void warmBattleVisuals(detail)
          const runtime = createCampaignRuntimePokemon(
            {
              ...seed,
              spriteUrl: getBattleBackSpriteUrl(detail),
            },
            toPokemonProgress(instance),
            withInitialCooldown(instance.currentMoveSet),
            instance.activeMegaForm ? 1.03 : 1,
            instance.instanceId,
          )
          runtime.currentHp = runtime.maxHp
          return runtime
        }),
      )
    },
    [ensurePokemonDetail],
  )

  const buildEnemyRuntimeTeam = useCallback(
    async (input: {
      kind: BattleKind
      referenceLevel: number
      gymIndex?: number
      enemyCount?: number
      type?: string
    }): Promise<CampaignEnemyTeamResult> => {
      if (input.kind === 'training') {
        const source = catalog[Math.floor(Math.random() * catalog.length)] ?? catalog[0]
        if (!source) {
          throw new Error('Sem catalogo para gerar o oponente de treino.')
        }
        const enemyLevel = clamp(input.referenceLevel + Math.floor(Math.random() * 5) - 2, 1, 50)
        const enemyInstance = await createCampaignPokemonInstance({
          instanceId: `enemy-${source.id}`,
          speciesId: source.id,
          level: enemyLevel,
          ballUsed: 'poke-ball',
        })
        const [seed, detail] = await Promise.all([
          getPokemonBattleSeed(source.id),
          ensurePokemonDetail(source.id),
        ])
        void warmBattleVisuals(detail)
        const runtime = createCampaignRuntimePokemon(
          seed,
          buildLevelProgress(enemyLevel),
          withInitialCooldown(enemyInstance.currentMoveSet),
          1,
        )
        runtime.currentHp = runtime.maxHp
        return { team: [runtime], megaEnergyReward: null }
      }

      const typeName = input.type ?? 'normal'
      const pokemonNames = Array.from(await getPokemonNamesByType(typeName))
        .filter((name) => !name.includes('-mega') && !name.includes('-gmax'))
      const megaCandidates = await getMegaPokemonCandidatesByType(typeName)
      const chosenMega = shuffle(megaCandidates)[0] ?? null
      const regularEnemyCount = Math.max(1, (input.enemyCount ?? 3) - (chosenMega ? 1 : 0))
      const chosenNames = shuffle(pokemonNames).slice(0, regularEnemyCount)
      const enemyLevel = clamp(input.referenceLevel + (input.gymIndex ?? 0) + 2, 3, 50)

      const regularTeam = await Promise.all(
        chosenNames.map(async (name) => {
          const [seed, detail] = await Promise.all([
            getPokemonBattleSeed(name),
            ensurePokemonDetail(name),
          ])
          const enemyInstance = await createCampaignPokemonInstance({
            instanceId: `enemy-${seed.id}-${name}`,
            speciesId: seed.id,
            level: enemyLevel,
            ballUsed: 'poke-ball',
          })
          void warmBattleVisuals(detail)
          const runtime = createCampaignRuntimePokemon(
            seed,
            buildLevelProgress(enemyLevel),
            withInitialCooldown(enemyInstance.currentMoveSet),
            1 + (input.gymIndex ?? 0) * 0.05,
          )
          runtime.currentHp = runtime.maxHp
          return runtime
        }),
      )

      if (!chosenMega) {
        return { team: regularTeam, megaEnergyReward: null }
      }

      const [megaSeed, megaDetail] = await Promise.all([
        getPokemonBattleSeed(chosenMega.name),
        ensurePokemonDetail(chosenMega.name),
      ])
      void warmBattleVisuals(megaDetail)
      const megaMoves = await buildCampaignMoveSet(megaSeed.moveResources)
      const megaRuntime = createCampaignRuntimePokemon(
        megaSeed,
        buildLevelProgress(clamp(enemyLevel + 2, 3, 50)),
        megaMoves,
        1.08 + (input.gymIndex ?? 0) * 0.04,
      )
      megaRuntime.currentHp = megaRuntime.maxHp

      return {
        team: [...regularTeam, megaRuntime],
        megaEnergyReward: {
          speciesId: chosenMega.speciesId,
          speciesDisplayName: chosenMega.speciesDisplayName,
          amount: getGymMegaEnergyReward(input.gymIndex ?? 0),
        },
      }
    },
    [catalog, ensurePokemonDetail, warmBattleVisuals],
  )

  const finalizeBattle = useCallback(
    async (session: CampaignBattleSession) => {
      if (session.resultApplied) {
        return
      }

      const won = session.state.winner === 'player'
      const outcome = won ? 'win' : session.state.winner === 'enemy' ? 'loss' : 'draw'
      const rewardItems = won ? rollRewards(session.kind, session.gymIndex) : []
      const latestSave = loadAbsoluteSave()

      for (const runtimePokemon of session.state.playerTeam) {
        if (!runtimePokemon.instanceId) {
          continue
        }
        const storedInstance = latestSave.pokemonBox[runtimePokemon.instanceId]
        if (!storedInstance) {
          continue
        }

        const outcomeApplied = applyBattleOutcomeToInstance(
          storedInstance,
          outcome === 'draw' ? 'draw' : outcome,
        )
        const baseXp = session.kind === 'training' ? 54 : session.xpReward
        const xpGain = runtimePokemon.participated
          ? Math.max(
              8,
              Math.round(baseXp / Math.max(1, session.state.playerTeam.length)) +
                runtimePokemon.knockouts * 16 +
                (won ? 22 : 6),
            )
          : 0
        const leveled = await applyXpToPokemonInstance(outcomeApplied, xpGain)
        const restored = await restorePokemonInstanceHp(leveled.instance)
        replacePokemonInstance(restored)
      }

      rewardItems.forEach((item) => {
        addInventoryItem(item.itemId, item.amount)
      })
      if (won && session.megaEnergyReward) {
        addMegaEnergyForSpecies(session.megaEnergyReward.speciesId, session.megaEnergyReward.amount)
      }
      updateCampaignProgress({
        won,
        battleType: session.kind,
        gymIndex: session.gymIndex ?? undefined,
      })

      if (rewardItems.length > 0) {
        const rewardEntries = await Promise.all(
          rewardItems.map((item) => getItemCatalogEntry(item.itemId)),
        )
        setItemCatalogById((current) => {
          const next = { ...current }
          rewardEntries.forEach((entry) => {
            next[entry.id] = entry
          })
          return next
        })
        setRewardModal({
          title: session.kind === 'training' ? 'Itens recebidos no treino' : 'Itens recebidos no ginasio',
          items: rewardItems,
        })
      }

      const refreshedSave = refreshSave()
      const megaRewardText =
        won && session.megaEnergyReward
          ? ` + ${session.megaEnergyReward.amount} Energia Mega de ${session.megaEnergyReward.speciesDisplayName}`
          : ''
      const resultText = won
        ? `${
            session.kind === 'training' ? 'Treino vencido' : 'Ginasio vencido'
          }! ${formatRewards(rewardItems, itemCatalogById)}${megaRewardText}`
        : session.state.winner === 'enemy'
          ? `${
              session.kind === 'training' ? 'Treino perdido' : 'Desafio perdido'
            }. Voce ainda recebeu XP reduzido.`
          : 'A batalha terminou sem vencedor definido.'

      setBattleSession({
        ...session,
        resultApplied: true,
        rewardItems,
        megaEnergyReward: session.megaEnergyReward,
        resultText,
      })
      setSaveData(refreshedSave)
      setMessage(resultText)
    },
    [itemCatalogById, refreshSave],
  )

  const handleChooseStarter = async (speciesId: number) => {
    if (busyAction) {
      return
    }
    try {
      setBusyAction(`starter-${speciesId}`)
      const starter = await createCampaignPokemonInstance({
        instanceId: createPokemonInstanceId(speciesId),
        speciesId,
        level: 5,
        ballUsed: 'poke-ball',
        isStarter: true,
      })
      starter.currentHp = (await restorePokemonInstanceHp(starter)).currentHp
      addPokemonInstance(starter, { addToParty: true })
      const nextSave = refreshSave()
      setSaveData(nextSave)
      setMessage(`${starter.displayName} agora e o seu parceiro inicial.`)
      void primeEncounterTarget(true).catch(() => {
        // Se falhar, a lootbox ainda pode carregar sob demanda.
      })
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Nao foi possivel escolher o starter agora.',
      )
    } finally {
      setBusyAction(null)
    }
  }

  const handleOpenEncounter = async () => {
    if (activeEncounter) {
      setEncounterModalOpen(true)
      return
    }
    if (busyAction) {
      return
    }
    try {
      setEncounterModalOpen(true)
      setEncounterLoading(true)
      setBusyAction('encounter')
      const consumed = consumeDailyEncounter()
      if (!consumed.ok) {
        setSaveData(consumed.save)
        setEncounterModalOpen(false)
        setMessage('Voce ja abriu os 20 encontros de hoje.')
        return
      }
      const detail = queuedEncounterDetail ?? (await primeEncounterTarget())
      setQueuedEncounterDetail(null)
      void primeEncounterTarget(true).catch(() => {
        // O proximo encontro pode ser aquecido em segundo plano.
      })
      setSaveData(consumed.save)
      setActiveEncounter({
        detail,
        selectedBallId: getInitialBallId(consumed.save),
        selectedBerryId: null,
        throwCount: 0,
        status: 'active',
        message: `${detail.displayName} saiu da lootbox. Tente capturar antes que ele fuja.`,
      })
      setMessage(null)
    } catch (error) {
      refreshSave()
      setEncounterModalOpen(false)
      setMessage(
        error instanceof Error
          ? error.message
          : 'Nao foi possivel abrir a lootbox agora.',
      )
    } finally {
      setEncounterLoading(false)
      setBusyAction(null)
    }
  }

  const handleThrowBall = async (ballId: BallItemId) => {
    if (!activeEncounter || activeEncounter.status !== 'active') {
      return
    }
    if (Object.keys(saveData.pokemonBox).length >= BOX_LIMIT) {
      setMessage(
        'Seu box ja atingiu o limite de 300 Pokemon. Libere alguem antes de capturar outro.',
      )
      return
    }

    const ballUse = consumeInventoryItem(ballId, 1)
    if (!ballUse.ok) {
      setSaveData(ballUse.save)
      setMessage('Voce nao possui essa Pokebola no inventario.')
      return
    }

    let nextSave = ballUse.save
    let berryId = activeEncounter.selectedBerryId
    if (berryId) {
      const berryUse = consumeInventoryItem(berryId, 1)
      if (!berryUse.ok) {
        berryId = null
      } else {
        nextSave = berryUse.save
      }
    }

    const leader = getPartyInstances(nextSave)[0] ?? null
    const throwCount = activeEncounter.throwCount + 1
    const context = buildEncounterContext({
      detail: activeEncounter.detail,
      throwCount,
      alreadyCaughtSpecies: Boolean(nextSave.speciesDex[String(activeEncounter.detail.id)]?.caught),
      leader,
    })
    const chance = computeCaptureChance({
      captureRate: activeEncounter.detail.captureRate,
      ballId,
      berryId,
      context,
      targetTypes: activeEncounter.detail.types.map((type) => type.type),
      targetSpeciesId: activeEncounter.detail.id,
      leader,
    })

    const captured = Math.random() <= chance
    if (captured) {
      try {
        let instance = await createCampaignPokemonInstance({
          instanceId: createPokemonInstanceId(activeEncounter.detail.id),
          speciesId: activeEncounter.detail.id,
          level: context.targetLevel,
          ballUsed: ballId,
        })
        const bonusXp = getBerryXpBonus(berryId)
        if (bonusXp > 0) {
          instance = (await applyXpToPokemonInstance(instance, bonusXp)).instance
        }
        instance = await restorePokemonInstanceHp(instance)
        addPokemonInstance(instance, { addToParty: partyInstances.length === 0 })
        const refreshedSave = refreshSave()
        setActiveEncounter((current) =>
          current
            ? {
                ...current,
                throwCount,
                selectedBerryId: null,
                status: 'caught',
                message: `${instance.displayName} foi capturado com ${formatItemName(ballId, itemCatalogById)}.`,
              }
            : current,
        )
        setSaveData(refreshedSave)
        return
      } catch (error) {
        refreshSave()
        setMessage(
          error instanceof Error ? error.message : 'Falha ao criar o Pokemon capturado.',
        )
        return
      }
    }

    const fled = shouldPokemonFlee({ failedCapture: true, berryId })
    setSaveData(nextSave)
    setActiveEncounter((current) =>
      current
        ? {
            ...current,
            throwCount,
            selectedBerryId: null,
            status: fled ? 'fled' : 'active',
            message: fled
              ? `${current.detail.displayName} escapou depois do arremesso.`
              : `Quase. A chance desta jogada era ${Math.round(chance * 100)}%.`,
          }
        : current,
    )
  }

  const handleEncounterDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    const itemId = event.dataTransfer.getData('text/plain') as BallItemId
    if (!BALL_ITEM_IDS.includes(itemId)) {
      return
    }
    void handleThrowBall(itemId)
  }

  const handleCloseEncounterModal = () => {
    setEncounterModalOpen(false)
  }

  const handleDismissEncounter = () => {
    if (activeEncounter?.status === 'active') {
      setMessage(`${activeEncounter.detail.displayName} foi embora da lootbox.`)
    }
    setActiveEncounter(null)
    setEncounterModalOpen(false)
  }

  const handleStartTrainingBattle = async (instanceId?: string) => {
    const leader =
      partyInstances.find((instance) => instance.instanceId === instanceId) ??
      partyInstances[0]
    if (!leader) {
      setMessage('Escolha pelo menos um Pokemon na party para iniciar o treino.')
      return
    }

    try {
      setBusyAction('training-battle')
      const [playerTeam, enemyResult] = await Promise.all([
        buildPlayerRuntimeTeam([leader]),
        buildEnemyRuntimeTeam({ kind: 'training', referenceLevel: leader.level }),
      ])
      const enemyTeam = enemyResult.team
      const typeChart = await buildTypeChart([...playerTeam, ...enemyTeam])
      setThirdPersonBattleView(true)
      setBattleSession({
        kind: 'training',
        gymIndex: null,
        state: createCampaignBattleState(playerTeam, enemyTeam),
        typeChart,
        xpReward: 60,
        resultApplied: false,
        resultText: null,
        rewardItems: [],
        megaEnergyReward: null,
      })
      setMessage(null)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Falha ao iniciar o treino.')
    } finally {
      setBusyAction(null)
    }
  }

  const handleStartGymBattle = async (gymIndex: number) => {
    if (partyInstances.length === 0) {
      setMessage('Monte uma party antes de desafiar um ginasio.')
      return
    }
    if (gymIndex > saveData.campaign.currentGymIndex) {
      setMessage('Esse ginasio ainda esta bloqueado.')
      return
    }

    const gym = GYM_CONFIG[gymIndex]
    if (!gym) {
      return
    }

    try {
      setBusyAction(`gym-${gymIndex}`)
      const averageLevel = Math.max(
        1,
        Math.round(
          partyInstances.reduce((sum, instance) => sum + instance.level, 0) /
            Math.max(1, partyInstances.length),
        ),
      )
      const [playerTeam, enemyResult] = await Promise.all([
        buildPlayerRuntimeTeam(partyInstances),
        buildEnemyRuntimeTeam({
          kind: 'gym',
          referenceLevel: averageLevel,
          gymIndex,
          enemyCount: gym.enemyCount,
          type: gym.type,
        }),
      ])
      const enemyTeam = enemyResult.team
      const typeChart = await buildTypeChart([...playerTeam, ...enemyTeam])
      setThirdPersonBattleView(true)
      setBattleSession({
        kind: 'gym',
        gymIndex,
        state: createCampaignBattleState(playerTeam, enemyTeam),
        typeChart,
        xpReward: gym.xpReward,
        resultApplied: false,
        resultText: null,
        rewardItems: [],
        megaEnergyReward: enemyResult.megaEnergyReward,
      })
      setMessage(`Desafio iniciado contra ${gym.leader}.`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Falha ao iniciar o ginasio.')
    } finally {
      setBusyAction(null)
    }
  }

  const animateBattleAction = useCallback(
    async (input: {
      previousState: CampaignBattleState
      nextState: CampaignBattleState
      attackerSide: 'player' | 'enemy'
      explicitDamage?: number
    }) => {
      const defenderSide = input.attackerSide === 'player' ? 'enemy' : 'player'
      const previousDefender =
        defenderSide === 'player'
          ? input.previousState.playerTeam[input.previousState.activePlayerIndex]
          : input.previousState.enemyTeam[input.previousState.activeEnemyIndex]
      const battleDelay = (ms: number) => delay(ms / battleAnimationSpeed)

      setAnimationState({ side: input.attackerSide, phase: 'windup' })
      await battleDelay(100)
      setAnimationState({ side: input.attackerSide, phase: 'dash' })
      await battleDelay(120)

      const defenderTeam =
        defenderSide === 'player' ? input.nextState.playerTeam : input.nextState.enemyTeam
      const matchedDefender = previousDefender
        ? defenderTeam.find((pokemon) =>
            previousDefender.instanceId
              ? pokemon.instanceId === previousDefender.instanceId
              : pokemon.id === previousDefender.id,
          ) ?? null
        : null

      const hpBefore = previousDefender?.currentHp ?? 0
      const hpAfter = matchedDefender?.currentHp ?? hpBefore
      const damage = input.explicitDamage ?? Math.max(0, hpBefore - hpAfter)
      const newLogEntries = input.nextState.log.slice(input.previousState.log.length)
      const missedTurn = newLogEntries.some((entry) => entry.toLowerCase().includes('mas errou'))

      if (damage > 0) {
        setFlashSide(defenderSide)
        showDamage(defenderSide, `-${damage}`)
        await battleDelay(120)
        setFlashSide(null)
      } else if (missedTurn) {
        showDamage(defenderSide, 'Errou')
        await battleDelay(100)
      }

      setAnimationState(null)
    },
    [battleAnimationSpeed, showDamage],
  )

  const handleBattleMove = async (moveIndex: number) => {
    if (!battleSession || battleSession.state.finished || battleTurnBusy) {
      return
    }
    setBattleTurnBusy(true)
    try {
      const player = battleSession.state.playerTeam[battleSession.state.activePlayerIndex]
      const enemy = battleSession.state.enemyTeam[battleSession.state.activeEnemyIndex]
      if (!player || !enemy) {
        return
      }

      const playerSpeed = getEffectiveSpeed(player)
      const enemySpeed = getEffectiveSpeed(enemy)
      const firstSide =
        playerSpeed === enemySpeed
          ? (Math.random() >= 0.5 ? 'player' : 'enemy')
          : playerSpeed > enemySpeed
            ? 'player'
            : 'enemy'

      let nextState = battleSession.state

      if (firstSide === 'player') {
        const playerAction = resolveCampaignPlayerAction(
          nextState,
          moveIndex,
          battleSession.typeChart,
        )
        await animateBattleAction({
          previousState: nextState,
          nextState: playerAction.state,
          attackerSide: 'player',
          explicitDamage: playerAction.damage,
        })
        const playerState = playerAction.state
        nextState = playerState
        setBattleSession((current) =>
          current
            ? {
                ...current,
                state: playerState,
              }
            : current,
        )

        if (!nextState.finished) {
          const enemyAction = resolveCampaignEnemyAction(nextState, battleSession.typeChart, () =>
            Math.random(),
          )
          await animateBattleAction({
            previousState: nextState,
            nextState: enemyAction.state,
            attackerSide: 'enemy',
            explicitDamage: enemyAction.playerDamage,
          })
          const enemyState = enemyAction.state
          nextState = enemyState
          setBattleSession((current) =>
            current
              ? {
                  ...current,
                  state: enemyState,
                }
              : current,
          )
        }
      } else {
        const enemyAction = resolveCampaignEnemyAction(nextState, battleSession.typeChart, () =>
          Math.random(),
        )
        await animateBattleAction({
          previousState: nextState,
          nextState: enemyAction.state,
          attackerSide: 'enemy',
          explicitDamage: enemyAction.playerDamage,
        })
        const enemyState = enemyAction.state
        nextState = enemyState
        setBattleSession((current) =>
          current
            ? {
                ...current,
                state: enemyState,
              }
            : current,
        )

        if (!nextState.finished) {
          const playerAction = resolveCampaignPlayerAction(
            nextState,
            moveIndex,
            battleSession.typeChart,
          )
          await animateBattleAction({
            previousState: nextState,
            nextState: playerAction.state,
            attackerSide: 'player',
            explicitDamage: playerAction.damage,
          })
          const playerState = playerAction.state
          nextState = playerState
          setBattleSession((current) =>
            current
              ? {
                  ...current,
                  state: playerState,
                }
              : current,
          )
        }
      }

      const nextSession = {
        ...battleSession,
        state: nextState,
      }
      setBattleSession(nextSession)
      if (nextState.finished) {
        await finalizeBattle(nextSession)
      }
    } finally {
      setBattleTurnBusy(false)
    }
  }

  const handleSwitchPokemon = async (instanceId: string) => {
    if (!battleSession || battleSession.state.finished || battleTurnBusy) {
      return
    }
    setBattleTurnBusy(true)
    try {
      const switched = switchActivePlayerPokemon(battleSession.state, instanceId)
      const outcome = resolveCampaignEnemyAction(switched, battleSession.typeChart, () => 0)
      await animateBattleAction({
        previousState: switched,
        nextState: outcome.state,
        attackerSide: 'enemy',
        explicitDamage: outcome.playerDamage,
      })
      const nextSession = {
        ...battleSession,
        state: outcome.state,
      }
      setBattleSession(nextSession)
      if (outcome.state.finished) {
        await finalizeBattle(nextSession)
      }
    } finally {
      setBattleTurnBusy(false)
    }
  }

  const handleUseBattleItem = async (
    itemId: BattleUsableItemId,
    targetInstanceId?: string,
  ) => {
    if (!battleSession || battleSession.state.finished || battleTurnBusy) {
      return
    }
    setBattleTurnBusy(true)
    try {
      const targetId =
        targetInstanceId ?? battleSession.state.playerTeam[battleSession.state.activePlayerIndex]?.instanceId

      if (!targetId) {
        setMessage('Selecione um Pokemon para usar esse item.')
        return
      }

      const targetIndex = battleSession.state.playerTeam.findIndex(
        (pokemon) => pokemon.instanceId === targetId,
      )
      const targetPokemon =
        targetIndex >= 0 ? battleSession.state.playerTeam[targetIndex] ?? null : null

      if (!canApplyBattleItemToPokemon(itemId, targetPokemon)) {
        setMessage(
          itemId === 'revive'
            ? 'Esse Pokemon precisa estar abatido para receber Revive.'
            : 'Esse Pokemon precisa estar ferido para receber cura.',
        )
        return
      }

      let nextState = battleSession.state
      if (itemId === 'revive') {
        nextState = reviveFaintedPokemon(nextState, 'player', targetId)
      } else {
        const healAmount = ITEM_HEAL_VALUES[itemId] ?? 0
        const currentTarget = nextState.playerTeam[targetIndex]
        if (!currentTarget) {
          setMessage('Pokemon alvo nao encontrado.')
          return
        }
        const healedTarget = {
          ...currentTarget,
          currentHp: clamp(currentTarget.currentHp + healAmount, 0, currentTarget.maxHp),
        }
        nextState = {
          ...nextState,
          playerTeam: nextState.playerTeam.map((pokemon, index) =>
            index === targetIndex ? healedTarget : pokemon,
          ),
          log: [...nextState.log, `${healedTarget.displayName} recuperou ${healAmount} HP.`],
        }
      }

      const consumed = consumeInventoryItem(itemId, 1)
      if (!consumed.ok) {
        setSaveData(consumed.save)
        setMessage(`Voce nao possui ${formatItemName(itemId, itemCatalogById)}.`)
        return
      }

      setSaveData(consumed.save)
      const outcome = resolveCampaignEnemyAction(nextState, battleSession.typeChart, () => 0)
      await animateBattleAction({
        previousState: nextState,
        nextState: outcome.state,
        attackerSide: 'enemy',
        explicitDamage: outcome.playerDamage,
      })
      const nextSession = {
        ...battleSession,
        state: outcome.state,
      }
      setBattleSession(nextSession)
      if (outcome.state.finished) {
        await finalizeBattle(nextSession)
      }
    } finally {
      setBattleTurnBusy(false)
    }
  }

  const handleBattleItemDragStart = (event: DragEvent<HTMLElement>, itemId: BattleUsableItemId) => {
    event.dataTransfer.setData('text/plain', itemId)
    event.dataTransfer.effectAllowed = 'move'
    setDraggedBattleItemId(itemId)
  }

  const handleBattleItemDragEnd = () => {
    setDraggedBattleItemId(null)
    setBattleItemDropTargetId(null)
  }

  const handleBattleItemDragOver = (
    event: DragEvent<HTMLElement>,
    targetInstanceId: string,
    itemId: BattleUsableItemId | null,
  ) => {
    if (!battleSession || !itemId) {
      return
    }
    const targetPokemon =
      battleSession.state.playerTeam.find((pokemon) => pokemon.instanceId === targetInstanceId) ?? null
    if (!canApplyBattleItemToPokemon(itemId, targetPokemon)) {
      return
    }
    event.preventDefault()
    if (battleItemDropTargetId !== targetInstanceId) {
      setBattleItemDropTargetId(targetInstanceId)
    }
  }

  const handleBattleItemDrop = async (
    event: DragEvent<HTMLElement>,
    targetInstanceId: string,
  ) => {
    event.preventDefault()
    const itemId = (event.dataTransfer.getData('text/plain') || draggedBattleItemId) as
      | BattleUsableItemId
      | ''

    setBattleItemDropTargetId(null)
    setDraggedBattleItemId(null)

    if (itemId !== 'potion' && itemId !== 'super-potion' && itemId !== 'revive') {
      return
    }

    await handleUseBattleItem(itemId, targetInstanceId)
  }

  const handleToggleParty = (instanceId: string) => {
    if (saveData.partyInstanceIds.includes(instanceId)) {
      removePartyInstance(instanceId)
      clearPartyDragState()
      setSaveData(loadAbsoluteSave())
      return
    }
    if (saveData.partyInstanceIds.length >= TEAM_LIMIT) {
      setMessage('Sua party ja esta cheia com 6 Pokemon.')
      return
    }
    addPartyInstance(instanceId)
    clearPartyDragState()
    setSaveData(loadAbsoluteSave())
  }

  const handleShiftParty = (instanceId: string, direction: -1 | 1) => {
    const currentIds = [...saveData.partyInstanceIds]
    const index = currentIds.indexOf(instanceId)
    if (index === -1) {
      return
    }
    const nextIndex = index + direction
    if (nextIndex < 0 || nextIndex >= currentIds.length) {
      return
    }
    const [removed] = currentIds.splice(index, 1)
    currentIds.splice(nextIndex, 0, removed as string)
    setPartyInstanceIds(currentIds)
    clearPartyDragState()
    setSaveData(loadAbsoluteSave())
  }

  const clearPartyDragState = useCallback(() => {
    setPartyDragInstanceId(null)
    setPartyPreviewOrder(null)
    setPartyDropTargetId(null)
  }, [])

  const commitPartyPreviewOrder = useCallback(
    (nextOrder: string[] | null) => {
      if (!nextOrder || nextOrder.length === 0) {
        clearPartyDragState()
        return
      }

      const currentOrder = saveData.partyInstanceIds
      const changed =
        nextOrder.length !== currentOrder.length ||
        nextOrder.some((instanceId, index) => instanceId !== currentOrder[index])

      if (changed) {
        setPartyInstanceIds(nextOrder)
        setSaveData(loadAbsoluteSave())
      }

      clearPartyDragState()
    },
    [clearPartyDragState, saveData.partyInstanceIds],
  )

  const handlePartyDragStart = useCallback(
    (event: DragEvent<HTMLElement>, instanceId: string) => {
      if (saveData.partyInstanceIds.length <= 1) {
        event.preventDefault()
        return
      }

      partyDragCommittedRef.current = false
      setPartyDragInstanceId(instanceId)
      setPartyPreviewOrder(saveData.partyInstanceIds)
      setPartyDropTargetId(instanceId)
      event.dataTransfer.effectAllowed = 'move'
      event.dataTransfer.setData('text/plain', instanceId)
    },
    [saveData.partyInstanceIds],
  )

  const handlePartyDragOver = useCallback(
    (event: DragEvent<HTMLElement>, targetInstanceId: string) => {
      if (!partyDragInstanceId) {
        return
      }

      event.preventDefault()
      event.dataTransfer.dropEffect = 'move'
      setPartyDropTargetId(targetInstanceId)
      if (partyDragInstanceId === targetInstanceId) {
        return
      }

      setPartyPreviewOrder((current) =>
        reorderPartyIds(current ?? saveData.partyInstanceIds, partyDragInstanceId, targetInstanceId),
      )
    },
    [partyDragInstanceId, saveData.partyInstanceIds],
  )

  const handlePartyDrop = useCallback(
    (event: DragEvent<HTMLElement>) => {
      event.preventDefault()
      partyDragCommittedRef.current = true
      commitPartyPreviewOrder(partyPreviewOrder)
    },
    [commitPartyPreviewOrder, partyPreviewOrder],
  )

  const handlePartyDragEnd = useCallback(() => {
    if (partyDragCommittedRef.current) {
      partyDragCommittedRef.current = false
      return
    }

    clearPartyDragState()
  }, [clearPartyDragState])

  const handleReleasePokemon = (instanceId: string) => {
    const result = releasePokemonInstance(instanceId)
    clearPartyDragState()
    setSaveData(result.save)
    if (!result.ok) {
      setMessage('Nao e possivel liberar seu ultimo Pokemon.')
      return
    }
    setMessage('Pokemon liberado do box.')
  }

  const handleUseRareCandy = async () => {
    if (!selectedUtilityInstanceId) {
      setMessage('Selecione um Pokemon do box para usar Rare Candy.')
      return
    }
    const target = saveData.pokemonBox[selectedUtilityInstanceId]
    if (!target) {
      setMessage('Pokemon selecionado nao encontrado.')
      return
    }
    if (target.level >= 50) {
      setMessage('Esse Pokemon ja esta no nivel maximo.')
      return
    }

    const consumed = consumeInventoryItem('rare-candy', 1)
    if (!consumed.ok) {
      setSaveData(consumed.save)
      setMessage('Voce nao possui Rare Candy.')
      return
    }

    const requiredXp = Math.max(1, getXpToNextLevel(target.level) - target.xp)
    const leveled = await applyXpToPokemonInstance(target, requiredXp)
    const restored = await restorePokemonInstanceHp(leveled.instance)
    replacePokemonInstance(restored)
    const refreshedSave = refreshSave()
    setSaveData(refreshedSave)
    setMessage(`${restored.displayName} recebeu uma Rare Candy.`)
  }

  const handleMoveOfferDecision = (mode: 'discard' | 'replace', slotIndex?: number) => {
    if (!moveOfferInstance) {
      return
    }
    const nextInstance = applyMoveOfferDecision(moveOfferInstance, mode, slotIndex)
    replacePokemonInstance(nextInstance)
    const refreshedSave = refreshSave()
    setSaveData(refreshedSave)
    if (nextInstance.pendingMoveOffers.length === 0) {
      setMoveOfferInstanceId(findPendingMoveOfferInstanceId(refreshedSave))
    }
  }

  const resetTransientUi = useCallback(() => {
    setActiveEncounter(null)
    setQueuedEncounterDetail(null)
    queuedEncounterPromiseRef.current = null
    setEncounterModalOpen(false)
    setEncounterLoading(false)
    setBattleSession(null)
    setRewardModal(null)
    setBattleTurnBusy(false)
    setDraggedBattleItemId(null)
    setBattleItemDropTargetId(null)
    setAnimationState(null)
    setFlashSide(null)
    setDamageIndicator({
      player: null,
      enemy: null,
    })
  }, [])

  const handleExportSave = () => {
    const payload = exportAbsoluteSaveJson()
    const blob = new Blob([payload], { type: 'application/json' })
    const url = window.URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `pokedex-phh-save-${getTodayDateKey()}.json`
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.URL.revokeObjectURL(url)
    setMessage('Save da campanha baixado em arquivo JSON.')
  }

  const handleImportSave = () => {
    if (importSaveInputRef.current) {
      importSaveInputRef.current.value = ''
      importSaveInputRef.current.click()
    }
  }

  const handleImportSaveFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget
    const file = input.files?.[0]
    input.value = ''

    if (!file) {
      return
    }

    try {
      const payload = await file.text()
      const imported = importAbsoluteSaveJson(payload)
      resetTransientUi()
      setSaveData(imported)
      setMessage(`Save importado com sucesso de ${file.name}.`)
    } catch {
      setMessage('Falha ao importar o save. Verifique se o arquivo JSON e valido.')
    }
  }

  const handleResetSave = () => {
    clearAbsoluteSave()
    const reset = refreshSave()
    resetTransientUi()
    setSaveData(reset)
    setMessage('Save resetado para o modelo v2 da campanha.')
  }

  const handleMegaEvolve = (
    instance: CampaignPokemonInstance,
    option: PokemonTransformOption,
  ) => {
    const cost = getMegaEvolutionCost(instance.megaEvolutionCount)
    const energy = saveData.megaEnergyBySpecies[String(instance.speciesId)] ?? 0
    if (energy < cost) {
      setMessage(
        `Energia Mega insuficiente para ${instance.displayName}. Precisa de ${cost}, voce tem ${energy}.`,
      )
      return
    }

    const nextSave = updateAbsoluteSave((current) => {
      const currentInstance = current.pokemonBox[instance.instanceId]
      if (!currentInstance) {
        return current
      }
      const key = String(currentInstance.speciesId)
      const currentEnergy = current.megaEnergyBySpecies[key] ?? 0
      if (currentEnergy < cost) {
        return current
      }

      return {
        ...current,
        megaEnergyBySpecies: {
          ...current.megaEnergyBySpecies,
          [key]: currentEnergy - cost,
        },
        pokemonBox: {
          ...current.pokemonBox,
          [instance.instanceId]: {
            ...currentInstance,
            megaEvolutionCount: currentInstance.megaEvolutionCount + 1,
            activeMegaForm: {
              id: option.id,
              name: option.name,
              displayName: option.displayName,
              spriteUrl: option.spriteUrl,
            },
          },
        },
      }
    })

    setSaveData(nextSave)
    setMessage(
      `${instance.displayName} mega evoluiu para ${option.displayName}. Proximo custo: ${getMegaEvolutionCost(
        instance.megaEvolutionCount + 1,
      )}.`,
    )
  }

  const handleRevertMegaEvolution = (instance: CampaignPokemonInstance) => {
    const nextSave = updateAbsoluteSave((current) => {
      const currentInstance = current.pokemonBox[instance.instanceId]
      if (!currentInstance) {
        return current
      }

      return {
        ...current,
        pokemonBox: {
          ...current.pokemonBox,
          [instance.instanceId]: {
            ...currentInstance,
            activeMegaForm: null,
          },
        },
      }
    })

    setSaveData(nextSave)
    setMessage(`${instance.displayName} voltou a forma normal. Mega evoluir de novo ficara mais barato.`)
  }

  

  const renderPartyCard = (instance: CampaignPokemonInstance) => {
    const detail = detailCacheRef.current[instance.speciesId]
    const fallbackSpriteUrl = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${instance.speciesId}.png`
    const partyIndex = saveData.partyInstanceIds.indexOf(instance.instanceId)
    const canMoveUp = partyIndex > 0
    const canMoveDown = partyIndex >= 0 && partyIndex < saveData.partyInstanceIds.length - 1
    const isDragging = partyDragInstanceId === instance.instanceId
    const isDropTarget = partyDropTargetId === instance.instanceId && partyDragInstanceId !== instance.instanceId
    const partySpriteUrl =
      instance.activeMegaForm?.spriteUrl || getBattleThumbnailSpriteUrl(detail, fallbackSpriteUrl)

    return (
      <article
        key={instance.instanceId}
        className={`campaign-team-card campaign-box-card campaign-party-card${
          isDragging ? ' dragging' : ''
        }${isDropTarget ? ' drop-target' : ''}`}
        draggable={saveData.partyInstanceIds.length > 1}
        onDragStart={(event) => handlePartyDragStart(event, instance.instanceId)}
        onDragOver={(event) => handlePartyDragOver(event, instance.instanceId)}
        onDrop={handlePartyDrop}
        onDragEnd={handlePartyDragEnd}
      >
        <div className="campaign-party-drag-handle" aria-hidden="true">
          {Array.from({ length: 6 }, (_, index) => (
            <span key={`${instance.instanceId}-drag-dot-${index}`} />
          ))}
        </div>

        <div className="campaign-first-content-card">
          <img
            src={partySpriteUrl}
            alt={instance.activeMegaForm?.displayName ?? instance.displayName}
            loading="lazy"
          />
          <strong>{instance.activeMegaForm?.displayName ?? instance.displayName}</strong>
          <small>Lv {instance.level} | HP {instance.currentHp}</small>
          {instance.activeMegaForm ? <small>Mega ativa</small> : null}
          <small>{formatItemName(instance.ballUsed, itemCatalogById)}</small>
          <div className="campaign-mini-moves">
            {instance.currentMoveSet.map((move) => (
              <span key={`${instance.instanceId}-${move.id}`}>{move.displayName}</span>
            ))}
          </div>
        </div>

        <div className="campaign-card-actions-container">
          <div className="campaign-card-actions">
            <button
              type="button"
              className="ghost-button campaign-retro-button"
              title="Mover para cima"
              aria-label={`Mover ${instance.displayName} para cima`}
              onClick={() => handleShiftParty(instance.instanceId, -1)}
              disabled={!canMoveUp}
            >
              <RetroIcon name="up" />
            </button>
            <button
              type="button"
              className="ghost-button campaign-retro-button"
              title="Mover para baixo"
              aria-label={`Mover ${instance.displayName} para baixo`}
              onClick={() => handleShiftParty(instance.instanceId, 1)}
              disabled={!canMoveDown}
            >
              <RetroIcon name="down" />
            </button>
            <button
              type="button"
              className="inline-button campaign-retro-button campaign-party-train-button"
              title="Iniciar treino com este Pokemon"
              aria-label={`Treinar ${instance.displayName}`}
              onClick={() => void handleStartTrainingBattle(instance.instanceId)}
              disabled={busyAction !== null}
            >
              <svg viewBox="0 0 510.393 510.393" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M473.929,443.781l-61.006-61.006c20.193-23.994,34.821-50.539,36.986-72.686c1.146-11.726-7.431-22.161-19.157-23.308
                  s-22.161,7.431-23.308,19.157c-0.274,2.806-0.97,5.822-2.02,8.99l-59.715-59.711l128.212-128.231
                  c2.34-2.341,4.104-5.194,5.151-8.333l30.187-90.496c5.563-16.678-10.303-32.548-26.982-26.99L391.76,31.333
                  c-3.142,1.047-5.998,2.812-8.34,5.154L255.197,164.711L126.972,36.495c-2.341-2.341-5.195-4.105-8.335-5.152L28.119,1.156
                  C11.44-4.406-4.43,11.464,1.133,28.143l30.187,90.517c1.047,3.141,2.811,5.994,5.152,8.335L164.687,255.22l-59.981,59.981
                  c-0.947-3.009-1.532-5.854-1.692-8.477c-0.713-11.76-10.826-20.716-22.586-20.002c-11.76,0.714-20.716,10.826-20.002,22.586
                  c0.968,15.948,8.92,34.408,21.056,52.607c0.126,0.2,0.237,0.407,0.371,0.604c0.458,0.677,0.942,1.352,1.411,2.027
                  c0.003,0.004,0.006,0.008,0.008,0.012c0.812,1.17,1.633,2.338,2.478,3.504c0.74,1.026,1.492,2.05,2.256,3.072
                  c0.21,0.281,0.42,0.561,0.633,0.841c2.77,3.67,5.691,7.306,8.741,10.888L36.465,443.78c-8.331-8.33-21.838-8.33-30.169,0.001
                  c-8.331,8.331-8.331,21.839,0,30.17l14.936,14.936c0.049,0.05,0.091,0.106,0.141,0.156s0.105,0.091,0.156,0.141l14.934,14.934
                  c8.331,8.331,21.839,8.331,30.17,0c8.33-8.33,8.331-21.835,0.003-30.166l61.006-61.006c23.995,20.193,50.54,34.822,72.687,36.987
                  c11.726,1.146,22.161-7.431,23.308-19.157c1.146-11.726-7.431-22.161-19.157-23.308c-2.808-0.274-5.826-0.971-8.997-2.022
                  l59.705-59.719l59.984,59.988c-3.005,0.945-5.847,1.529-8.467,1.688c-11.76,0.713-20.716,10.826-20.002,22.586
                  c0.714,11.76,10.826,20.716,22.586,20.002c15.989-0.97,34.502-8.962,52.746-21.15c0.143-0.092,0.292-0.17,0.434-0.266
                  c0.53-0.358,1.058-0.738,1.587-1.103c0.534-0.366,1.068-0.739,1.601-1.113c0.565-0.397,1.13-0.785,1.694-1.19
                  c1.3-0.929,2.595-1.884,3.889-2.852c0.209-0.157,0.417-0.313,0.626-0.471c3.701-2.79,7.369-5.735,10.981-8.811l60.916,60.916
                  c-8.331,8.331-8.331,21.839,0,30.17c8.331,8.331,21.839,8.331,30.17,0l14.958-14.958c0.043-0.042,0.09-0.077,0.133-0.12
                  s0.078-0.09,0.12-0.133l14.954-14.954c8.331-8.331,8.331-21.839,0-30.17C495.765,435.456,482.261,435.454,473.929,443.781z
                  M410.029,70.219l45.253-15.081l-15.091,45.24L315.539,225.049l-30.171-30.169L410.029,70.219z M55.111,55.135l45.252,15.091
                  l139.565,139.555c0.062,0.064,0.114,0.133,0.177,0.196l60.352,60.331c0.006,0.006,0.012,0.011,0.018,0.016l82.127,82.121
                  c-4.599,5.682-9.599,11.241-14.867,16.509c-4.933,4.933-10.019,9.548-15.186,13.8l-82.221-82.227
                  c-0.02-0.02-0.036-0.042-0.056-0.062l-60.331-60.331c-0.006-0.006-0.012-0.01-0.017-0.016L70.202,100.387L55.111,55.135z
                  M157.964,382.623c-4.219-3.415-8.383-7.063-12.42-10.884c-0.021-0.02-0.042-0.04-0.063-0.061
                  c-1.138-1.078-2.261-2.176-3.377-3.281c-0.34-0.336-0.678-0.673-1.015-1.011c-4.825-4.872-9.294-9.801-13.419-14.809
                  l67.186-67.186l30.161,30.164L157.964,382.623z"
                />
              </svg>
            </button>
            <button
              type="button"
              className="ghost-button campaign-retro-button"
              title="Remover da party"
              aria-label={`Remover ${instance.displayName} da party`}
              onClick={() => handleToggleParty(instance.instanceId)}
            >
              <RetroIcon name="release" />
            </button>
          </div>
        </div>
      </article>
    )
  }

  const renderBoxCard = (instance: CampaignPokemonInstance) => {
    const detail = detailCacheRef.current[instance.speciesId] ?? null
    const inParty = saveData.partyInstanceIds.includes(instance.instanceId)
    const partyIndex = saveData.partyInstanceIds.indexOf(instance.instanceId)
    const togglePartyLabel = inParty ? 'Tirar da party' : 'Adicionar a party'
    const fallbackSpriteUrl = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${instance.speciesId}.png`
    const megaOptions = megaOptionsBySpecies[instance.speciesId] ?? []
    const megaEnergy = saveData.megaEnergyBySpecies[String(instance.speciesId)] ?? 0
    const megaCost = getMegaEvolutionCost(instance.megaEvolutionCount)
    const activeMegaOption = instance.activeMegaForm
      ? megaOptions.find((option) => option.id === instance.activeMegaForm?.id) ?? null
      : null
    const displayedBaseStats = activeMegaOption?.baseStats ?? detail?.baseStats ?? null
    const battleStats = displayedBaseStats
      ? getInstanceBattleStats(displayedBaseStats, instance, instance.activeMegaForm ? 1.03 : 1)
      : null
    const maxHp = battleStats?.hp ?? Math.max(instance.currentHp, 1)
    const hpRatio = hpPercent(instance.currentHp, maxHp)
    const xpToNextLevel = instance.level >= 50 ? 0 : getXpToNextLevel(instance.level)
    const xpRatio = xpToNextLevel <= 0 ? 100 : clamp((instance.xp / xpToNextLevel) * 100, 0, 100)
    const winRate = instance.battles > 0 ? Math.round((instance.wins / instance.battles) * 100) : 0
    const rarityKey = getBoxRarityKey(detail)
    const rarityLabel = detail ? getBoxRarityLabel(rarityKey) : 'Analisando'
    const typeEntries = activeMegaOption?.types ?? detail?.types ?? []
    const statEntries = battleStats
      ? [
          { label: 'HP', value: battleStats.hp },
          { label: 'ATK', value: battleStats.attack },
          { label: 'DEF', value: battleStats.defense },
          { label: 'SpA', value: battleStats.specialAttack },
          { label: 'SpD', value: battleStats.specialDefense },
          { label: 'SPD', value: battleStats.speed },
        ]
      : []

    return (
      <article
        key={instance.instanceId}
        className={`campaign-team-card campaign-box-card campaign-rich-box-card ${
          inParty ? 'in-party' : 'in-box'
        }`}
      >
        <div className="campaign-box-column campaign-box-stats-column">
          <div className="campaign-box-health">
            <span>HP atual</span>
            <strong>
              {instance.currentHp}/{maxHp}
            </strong>
            <div className="campaign-box-healthbar" aria-hidden="true">
              <span style={{ width: `${hpRatio}%` }} />
            </div>
          </div>

          <div className="campaign-box-stat-grid">
            {statEntries.length > 0
              ? statEntries.map((entry) => (
                  <div key={`${instance.instanceId}-${entry.label}`} className="campaign-box-stat">
                    <span>{entry.label}</span>
                    <strong>{entry.value}</strong>
                  </div>
                ))
              : (
                <div className="campaign-box-stat campaign-box-stat-loading">
                  <span>Stats</span>
                  <strong>...</strong>
                </div>
                )}
          </div>

          <div className="campaign-box-progress">
            <div className="campaign-box-progress-head">
              <span>XP para o proximo nivel</span>
              <strong>{xpToNextLevel <= 0 ? 'MAX' : `${instance.xp}/${xpToNextLevel}`}</strong>
            </div>
            <div className="campaign-box-xpbar" aria-hidden="true">
              <span style={{ width: `${xpRatio}%` }} />
            </div>
          </div>
          <div className="campaign-box-meta-grid">
            <div className="campaign-box-meta-item">
              <span>Captura</span>
              <strong>{detail?.captureDifficulty ?? '...'}</strong>
            </div>
            <div className="campaign-box-meta-item">
              <span>Amizade</span>
              <strong>{instance.friendship}</strong>
            </div>
            <div className="campaign-box-meta-item">
              <span>Batalhas</span>
              <strong>{instance.battles}</strong>
            </div>
            <div className="campaign-box-meta-item">
              <span>Win rate</span>
              <strong>{instance.battles > 0 ? `${winRate}%` : '--'}</strong>
            </div>
          </div>
        </div>

        <div className="campaign-box-column campaign-box-main-column">
          <div className="campaign-box-status-row">
            <span className={`campaign-box-status-chip ${inParty ? 'party' : 'box'}`}>
              {inParty ? `Na party • Slot ${partyIndex + 1}` : 'No box'}
            </span>
            <span className={`campaign-box-status-chip rarity ${detail ? rarityKey : 'common'}`}>
              {rarityLabel}
            </span>
            {instance.activeMegaForm ? (
              <span className="campaign-box-status-chip mega">Mega ativa</span>
            ) : null}
            {instance.isStarter ? (
              <span className="campaign-box-status-chip starter">Starter</span>
            ) : null}
          </div>

          <div className="campaign-box-identity">
            <img
              src={instance.activeMegaForm?.spriteUrl || detail?.spriteUrl || fallbackSpriteUrl}
              alt={instance.activeMegaForm?.displayName ?? instance.displayName}
              loading="lazy"
            />
            <div className="campaign-box-copy">
              <strong>{instance.activeMegaForm?.displayName ?? instance.displayName}</strong>
              <small>
                #{String(instance.speciesId).padStart(3, '0')} • Lv {instance.level} •{' '}
                {formatItemName(instance.ballUsed, itemCatalogById)}
              </small>
              <div className="campaign-box-type-row">
                {typeEntries.length > 0
                  ? typeEntries.map((entry) => (
                      <span
                        key={`${instance.instanceId}-${entry.type}`}
                        className="campaign-box-type-chip"
                        style={getTypeSurfaceStyle(entry.type)}
                      >
                        {slugToTitle(entry.type)}
                      </span>
                    ))
                  : <span className="campaign-box-type-chip">Carregando tipos</span>}
              </div>
            </div>
          </div>

          

          <div className="campaign-box-move-grid">
            {instance.currentMoveSet.map((move) => (
              <span
                key={`${instance.instanceId}-${move.id}`}
                className="campaign-box-move-chip"
                style={getTypeSurfaceStyle(move.type)}
                title={`${slugToTitle(move.type)} | PWR ${move.power > 0 ? move.power : '--'} | ACC ${move.accuracy ?? '--'}`}
              >
                <strong>{move.displayName}</strong>
              </span>
            ))}
          </div>
          {megaOptions.length > 0 ? (
            <div className="campaign-mega-panel">
              <div className="campaign-box-progress-head">
                <span>Energia Mega</span>
                <strong>{megaEnergy}</strong>
              </div>
              <small>
                {instance.activeMegaForm
                  ? `Forma ativa: ${activeMegaOption?.displayName ?? instance.activeMegaForm.displayName}`
                  : `Custo para Mega Evoluir: ${megaCost}`}
              </small>
              <div className="campaign-mega-actions">
                {instance.activeMegaForm ? (
                  <button
                    type="button"
                    className="ghost-button campaign-retro-button campaign-mega-button"
                    onClick={() => handleRevertMegaEvolution(instance)}
                  >
                    Reverter
                  </button>
                ) : (
                  megaOptions.map((option) => (
                    <button
                      key={`${instance.instanceId}-${option.id}`}
                      type="button"
                      className="inline-button campaign-retro-button campaign-mega-button"
                      disabled={megaEnergy < megaCost}
                      onClick={() => handleMegaEvolve(instance, option)}
                    >
                      Mega {option.label}
                    </button>
                  ))
                )}
              </div>
            </div>
          ) : null}
        </div>

        <div className="campaign-box-column campaign-box-actions-column">
          <button
            type="button"
            className="inline-button campaign-retro-button campaign-box-action-button icon-only"
            title={togglePartyLabel}
            data-tooltip={togglePartyLabel}
            aria-label={`${togglePartyLabel}: ${instance.displayName}`}
            onClick={() => handleToggleParty(instance.instanceId)}
          >
            <RetroIcon name="party" />
          </button>
          <button
            type="button"
            className="ghost-button campaign-retro-button campaign-box-action-button icon-only danger"
            title="Liberar"
            data-tooltip="Liberar"
            aria-label={`Liberar ${instance.displayName}`}
            onClick={() => handleReleasePokemon(instance.instanceId)}
          >
            <RetroIcon name="release" />
          </button>
        </div>
      </article>
    )
  }

  return (
    <main className="app-shell pokedex-shell campaign-shell">
      <section className="pokedex-console battle-console">
        <div className="pokedex-console-top battle-console-top" aria-hidden="true">
          <span className="pokedex-lens pokedex-lens-main" />
          <span className="pokedex-lens pokedex-lens-alert" />
          <span className="pokedex-lens pokedex-lens-warn" />
          <span className="pokedex-lens pokedex-lens-ok" />
          <div className="campaign-pokedex-back">
          </div>
          <button
                    type="button"
                    role="menuitem"
                    className="pokedex-hero-action"
                    onClick={() => navigate('/')}
                    aria-label="Abrir campanha de ginasio"
                  >
                    <span className="pokedex-hero-action-label">Voltar a Pokedex</span>
                    <span className="pokedex-hero-action-icon">
                      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
                        <path
                          d="M9.71069 18.2929C10.1012 18.6834 10.7344 18.6834 11.1249 18.2929L16.0123 13.4006C16.7927 12.6195 16.7924 11.3537 16.0117 10.5729L11.1213 5.68254C10.7308 5.29202 10.0976 5.29202 9.70708 5.68254C9.31655 6.07307 9.31655 6.70623 9.70708 7.09676L13.8927 11.2824C14.2833 11.6729 14.2833 12.3061 13.8927 12.6966L9.71069 16.8787C9.32016 17.2692 9.32016 17.9023 9.71069 18.2929Z"
                          fill="currentColor"
                        />
                      </svg>
                    </span>
            </button>
            <div className="pokedex-top-brand">
                <h1>Jornada Pokemon</h1>
                <span className="hero-chip">Campaign Mode</span>
            </div>
        </div>
        

        <div className="pokedex-console-body battle-console-body">

          {catalogError ? (
            <section className="battle-setup campaign-setup">
              <p>{catalogError}</p>
            </section>
          ) : null}

          {!hasStarter ? (
            <section className="battle-setup campaign-setup campaign-starter-setup">
              <h2>Escolha seu Pokemon inicial</h2>
              <p className="muted-text">
                Seu primeiro parceiro entra no nivel 5 e inicia a jornada no modo campanha.
              </p>
              <div className="campaign-starter-grid">
                {starterCatalog.map((pokemon) => (
                  <button
                    key={pokemon.id}
                    type="button"
                    className="battle-pokemon-option campaign-starter-option"
                    disabled={busyAction !== null || loadingCatalog}
                    onClick={() => void handleChooseStarter(pokemon.id)}
                  >
                    <img src={pokemon.spriteUrl} alt={pokemon.displayName} loading="lazy" />
                    <strong>{pokemon.displayName}</strong>
                    <small>Gen {pokemon.generation}</small>
                  </button>
                ))}
              </div>
            </section>
          ) : (
            <>
              <section className="battle-setup campaign-setup">
                <div className="campaign-summary-grid">
                  <article className="campaign-summary-card">
                    <strong>Party ativa</strong>
                    <span>
                      {saveData.partyInstanceIds.length}/{TEAM_LIMIT}
                    </span>
                    <small>Escolha quem lidera, treina e desafia ginasios.</small>
                  </article>
                  <article className="campaign-summary-card">
                    <strong>Box</strong>
                    <span>
                      {boxInstances.length}/{BOX_LIMIT}
                    </span>
                    <small>Duplicados sao permitidos e contam na sua colecao.</small>
                  </article>
                  <article className="campaign-summary-card">
                    <strong>Lootbox diaria</strong>
                    <span>
                      {saveData.dailyEncounterState.openedCount}/{DAILY_ENCOUNTER_LIMIT}
                    </span>
                    <small>Abra ate 20 encontros por dia e tente capturar o alvo sorteado.</small>
                  </article>
                  <article className="campaign-summary-card">
                    <strong>Insignias</strong>
                    <span>{saveData.campaign.badges}/8</span>
                    <small>{currentGym ? `Proximo ginasio: ${currentGym.name}` : 'Liga completa.'}</small>
                  </article>
                </div>
              </section>
              <section className="campaign-nav-row" aria-label="Navegacao da campanha">
                <div className="campaign-quick-nav">
                  <button
                    type="button"
                    className={`inline-button campaign-retro-button campaign-nav-button${
                      section === 'hub' ? ' active' : ''
                    }`}
                    aria-current={section === 'hub' ? 'page' : undefined}
                    onClick={() => setSection('hub')}
                  >
                    <ButtonLabel icon="hub" label="Hub" />
                  </button>
                  <button
                    type="button"
                    className={`inline-button campaign-retro-button campaign-nav-button${
                      section === 'box' ? ' active' : ''
                    }`}
                    aria-current={section === 'box' ? 'page' : undefined}
                    onClick={() => setSection('box')}
                  >
                    <ButtonLabel icon="box" label="Box e party" />
                  </button>
                  <button
                    type="button"
                    className={`inline-button campaign-retro-button campaign-nav-button${
                      section === 'bag' ? ' active' : ''
                    }`}
                    aria-current={section === 'bag' ? 'page' : undefined}
                    onClick={() => setSection('bag')}
                  >
                    <ButtonLabel icon="bag" label="Bolsa e save" />
                  </button>
                  <button
                    type="button"
                    className={`inline-button campaign-retro-button campaign-nav-button campaign-nav-loot${
                      activeEncounter || busyAction === 'encounter' ? ' active' : ''
                    }`}
                    onClick={() => void handleOpenEncounter()}
                    disabled={busyAction !== null}
                  >
                    <ButtonLabel icon="loot" label={lootboxActionLabel} />
                  </button>
                </div>
              </section>

              {battleSession ? createPortal(
                <div className="drawer-overlay campaign-battle-modal-overlay" style={battleAnimationStyle}>
                  <section
                    className="drawer-panel campaign-battle-modal"
                    role="dialog"
                    aria-modal="true"
                    aria-label="Batalha da campanha"
                  >
                    <header className="drawer-header campaign-battle-modal-header">
                      <div>
                        <p className="drawer-kicker">
                          {battleSession.kind === 'training' ? 'Treino 1x1' : 'Desafio de Ginasio'}
                        </p>
                        <h2>
                          {battleSession.kind === 'training'
                            ? 'Batalha de treino'
                            : `Ginasio ${GYM_CONFIG[battleSession.gymIndex ?? 0]?.name ?? ''}`}
                        </h2>
                      </div>
                      <div className="campaign-battle-modal-actions">
                        <div className="battle-speed-control" aria-label="Velocidade da animacao">
                          {BATTLE_ANIMATION_SPEEDS.map((speed) => (
                            <button
                              key={speed}
                              type="button"
                              className={`battle-speed-button${battleAnimationSpeed === speed ? ' active' : ''}`}
                              onClick={() => setBattleAnimationSpeed(speed)}
                              aria-pressed={battleAnimationSpeed === speed}
                            >
                              {speed}x
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          className={`inline-button battle-view-toggle campaign-retro-button${
                            thirdPersonBattleView ? ' active' : ''
                          }`}
                          onClick={() => setThirdPersonBattleView((current) => !current)}
                        >
                          <ButtonLabel
                            icon="view"
                            label={thirdPersonBattleView ? 'Visao lateral' : 'Visao 3a pessoa'}
                          />
                        </button>
                        {battleSession.resultText ? (
                          <button
                            type="button"
                            className="inline-button campaign-retro-button"
                            onClick={() => setBattleSession(null)}
                          >
                            <ButtonLabel icon="close" label="Fechar batalha" />
                          </button>
                        ) : null}
                      </div>
                    </header>

                    <section className="drawer-body campaign-battle-modal-body">
                      <section className={`battle-arena${battleSession.state.winner === 'player' ? ' victory' : ''}`}>
                        <div
                          className={`battle-status-row${thirdPersonBattleView ? ' thirdperson' : ' campaign-sideview-row'}`}
                        >
                          {thirdPersonBattleView ? (
                            <div className="battle-thirdperson-card campaign-thirdperson-card">
                              <div
                                className="battle-thirdperson-stage campaign-battle-stage"
                                style={battleArenaStageStyle}
                              >
                                <div className="battle-thirdperson-hud battle-thirdperson-hud-overlay">
                                  <div className="battle-thirdperson-hp player">
                                    <header>
                                      <strong>{battleActivePlayer?.displayName}</strong>
                                      <span>
                                        HP {battleActivePlayer?.currentHp}/{battleActivePlayer?.maxHp}
                                      </span>
                                    </header>
                                    <div className="battle-hp-bar">
                                      <span
                                        style={{
                                          width: `${hpPercent(
                                            battleActivePlayer?.currentHp ?? 0,
                                            battleActivePlayer?.maxHp ?? 1,
                                          )}%`,
                                        }}
                                      />
                                    </div>
                                  </div>
                                  <div className="battle-thirdperson-hp enemy">
                                    <header>
                                      <strong>{battleActiveEnemy?.displayName}</strong>
                                      <span>
                                        HP {battleActiveEnemy?.currentHp}/{battleActiveEnemy?.maxHp}
                                      </span>
                                    </header>
                                    <div className="battle-hp-bar">
                                      <span
                                        style={{
                                          width: `${hpPercent(
                                            battleActiveEnemy?.currentHp ?? 0,
                                            battleActiveEnemy?.maxHp ?? 1,
                                          )}%`,
                                        }}
                                      />
                                    </div>
                                  </div>
                                </div>
                                <div
                                  className={`battle-sprite-wrap thirdperson-player${
                                    animationState?.side === 'player'
                                      ? ` ${animationState.phase}`
                                      : ''
                                  }${flashSide === 'player' ? ' hit' : ''}`}
                                >
                                  <img
                                    src={battlePlayerBackSpriteUrl}
                                    alt={`${battleActivePlayer?.displayName ?? 'Pokemon'} de costas`}
                                  />
                                  {damageIndicator.player ? (
                                    <span className="damage-indicator">{damageIndicator.player}</span>
                                  ) : null}
                                </div>
                                <div
                                  className={`battle-sprite-wrap thirdperson-enemy${
                                    animationState?.side === 'enemy'
                                      ? ` ${animationState.phase}`
                                      : ''
                                  }${flashSide === 'enemy' ? ' hit' : ''}`}
                                >
                                  <img src={battleEnemyFrontSpriteUrl} alt={battleActiveEnemy?.displayName} />
                                  {damageIndicator.enemy ? (
                                    <span className="damage-indicator">{damageIndicator.enemy}</span>
                                  ) : null}
                                </div>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div
                                className="battle-combatant campaign-battle-combatant player"
                                style={battlePlayerStageStyle}
                              >
                                <header>
                                  <strong>{battleActivePlayer?.displayName}</strong>
                                  <span>
                                    HP {battleActivePlayer?.currentHp}/{battleActivePlayer?.maxHp}
                                  </span>
                                </header>
                                <div className="battle-hp-bar">
                                  <span
                                    style={{
                                      width: `${hpPercent(
                                        battleActivePlayer?.currentHp ?? 0,
                                        battleActivePlayer?.maxHp ?? 1,
                                      )}%`,
                                    }}
                                  />
                                </div>
                                <div
                                  className={`battle-sprite-wrap left${
                                    animationState?.side === 'player'
                                      ? ` ${animationState.phase}`
                                      : ''
                                  }${flashSide === 'player' ? ' hit' : ''}`}
                                >
                                  <img src={battlePlayerFrontSpriteUrl} alt={battleActivePlayer?.displayName} />
                                  {damageIndicator.player ? (
                                    <span className="damage-indicator">{damageIndicator.player}</span>
                                  ) : null}
                                </div>
                              </div>

                              <div className="battle-vs">VS</div>

                              <div
                                className="battle-combatant campaign-battle-combatant enemy"
                                style={battleEnemyStageStyle}
                              >
                                <header>
                                  <strong>{battleActiveEnemy?.displayName}</strong>
                                  <span>
                                    HP {battleActiveEnemy?.currentHp}/{battleActiveEnemy?.maxHp}
                                  </span>
                                </header>
                                <div className="battle-hp-bar">
                                  <span
                                    style={{
                                      width: `${hpPercent(
                                        battleActiveEnemy?.currentHp ?? 0,
                                        battleActiveEnemy?.maxHp ?? 1,
                                      )}%`,
                                    }}
                                  />
                                </div>
                                <div
                                  className={`battle-sprite-wrap right${
                                    animationState?.side === 'enemy'
                                      ? ` ${animationState.phase}`
                                      : ''
                                  }${flashSide === 'enemy' ? ' hit' : ''}`}
                                >
                                  <img src={battleEnemyFrontSpriteUrl} alt={battleActiveEnemy?.displayName} />
                                  {damageIndicator.enemy ? (
                                    <span className="damage-indicator">{damageIndicator.enemy}</span>
                                  ) : null}
                                </div>
                              </div>
                            </>
                          )}
                        </div>

                        <div className="campaign-battle-layout">
                          <section className="battle-moves-panel campaign-battle-command-panel">
                            <div className="battle-panel-head">
                              <h3>Turno {battleSession.state.turn}</h3>
                            </div>
                            <p className="battle-turn-info">
                              Escolha um golpe, troque de Pokemon ou use um item. O turno do oponente roda logo depois da sua acao.
                            </p>
                            <div className="battle-move-grid">
                              {(battleActivePlayer?.moves ?? []).map((move, index) => {
                                const moveEffectiveness = getTypeEffectiveness(
                                  move.type,
                                  battleActiveEnemy?.types ?? [],
                                  battleSession.typeChart,
                                )
                                const impactLabel = getMoveImpactLabel(moveEffectiveness)
                                const impactTone = getMoveImpactTone(moveEffectiveness)

                                return (
                                  <button
                                    key={`${move.id}-${index}`}
                                    type="button"
                                    className={`battle-move-button tier-${move.tier}`}
                                    disabled={
                                      battleSession.state.finished ||
                                      battleTurnBusy ||
                                      move.cooldownTurns > 0 ||
                                      (battleActivePlayer?.currentHp ?? 0) <= 0
                                    }
                                    onClick={() => void handleBattleMove(index)}
                                  >
                                    <div className="battle-move-main-row">
                                      <span className="battle-move-main-left">
                                        <strong>{move.displayName}</strong>
                                      </span>
                                      <span className="battle-move-divider">|</span>
                                      <span className="battle-move-main-meta">
                                        PWR {move.power} | ACC {move.accuracy}
                                      </span>
                                    </div>
                                    <span>
                                      {slugToTitle(move.type)}
                                      {move.cooldownTurns > 0 ? ` | CD ${move.cooldownTurns}` : ''}
                                    </span>
                                    <span className={`battle-move-impact ${impactTone}`}>
                                      {impactLabel} contra {battleActiveEnemy?.displayName ?? 'o alvo'}
                                    </span>
                                  </button>
                                )
                              })}
                            </div>
                              <div className="campaign-battle-support">
                              <div className="battle-panel-head">
                                <h3>Troca e itens</h3>
                              </div>
                              <div className="campaign-switch-grid">
                                {battleSession.state.playerTeam.map((pokemon) => {
                                  const detail = detailCacheRef.current[pokemon.id] ?? null
                                  const spriteUrl = getBattleThumbnailSpriteUrl(detail, pokemon.spriteUrl)
                                  const isActive = pokemon.instanceId === battleActivePlayer?.instanceId
                                  const canSwitchTo = !isActive && pokemon.currentHp > 0
                                  const canDropItem =
                                    !!draggedBattleItemId &&
                                    !!pokemon.instanceId &&
                                    canApplyBattleItemToPokemon(draggedBattleItemId, pokemon)

                                  return (
                                    <button
                                      key={pokemon.instanceId ?? `${pokemon.id}-${pokemon.displayName}`}
                                      type="button"
                                      className={`campaign-battle-party-card${
                                        isActive ? ' active' : ''
                                      }${pokemon.currentHp <= 0 ? ' fainted' : ''}${
                                        canDropItem && battleItemDropTargetId === pokemon.instanceId
                                          ? ' drop-target'
                                          : ''
                                      }`}
                                      aria-disabled={
                                        battleSession.state.finished ||
                                        battleTurnBusy ||
                                        !canSwitchTo
                                      }
                                      onClick={() =>
                                        !battleSession.state.finished &&
                                        !battleTurnBusy &&
                                        pokemon.instanceId &&
                                        canSwitchTo
                                          ? void handleSwitchPokemon(pokemon.instanceId)
                                          : undefined
                                      }
                                      onDragOver={(event) =>
                                        pokemon.instanceId
                                          ? handleBattleItemDragOver(
                                              event,
                                              pokemon.instanceId,
                                              draggedBattleItemId,
                                            )
                                          : undefined
                                      }
                                      onDragLeave={() => {
                                        if (battleItemDropTargetId === pokemon.instanceId) {
                                          setBattleItemDropTargetId(null)
                                        }
                                      }}
                                      onDrop={(event) =>
                                        pokemon.instanceId
                                          ? void handleBattleItemDrop(event, pokemon.instanceId)
                                          : undefined
                                      }
                                    >
                                      <img src={spriteUrl} alt={pokemon.displayName} loading="lazy" />
                                      <div className="campaign-battle-party-copy">
                                        <strong>{pokemon.displayName}</strong>
                                        <span>
                                          HP {pokemon.currentHp}/{pokemon.maxHp}
                                        </span>
                                        <div className="campaign-battle-party-hp">
                                          <span
                                            style={{
                                              width: `${hpPercent(
                                                pokemon.currentHp,
                                                pokemon.maxHp,
                                              )}%`,
                                            }}
                                          />
                                        </div>
                                      </div>
                                    </button>
                                  )
                                })}
                              </div>
                              <div className="campaign-item-grid">
                                {battleUsableItems.map((item) => (
                                  <div
                                    key={item.itemId}
                                    className={`campaign-battle-item-card${
                                      draggedBattleItemId === item.itemId ? ' dragging' : ''
                                    }`}
                                    draggable={!battleSession.state.finished && !battleTurnBusy}
                                    onDragStart={(event) =>
                                      handleBattleItemDragStart(event, item.itemId)
                                    }
                                    onDragEnd={handleBattleItemDragEnd}
                                  >
                                    {item.catalogEntry?.spriteUrl ? (
                                      <img
                                        src={item.catalogEntry.spriteUrl}
                                        alt={formatItemName(item.itemId, itemCatalogById)}
                                        loading="lazy"
                                      />
                                    ) : null}
                                    <div className="campaign-battle-item-copy">
                                      <strong>{formatItemName(item.itemId, itemCatalogById)}</strong>
                                      <span>x{item.quantity}</span>
                                      <small>Arraste na miniatura do Pokemon</small>
                                    </div>
                                  </div>
                                ))}
                              </div>
                              {battleUsableItems.length === 0 ? (
                                <p className="muted-text">
                                  Nenhum item de batalha disponivel no momento.
                                </p>
                              ) : null}
                            </div>
                          </section>

                          <section className="battle-log-panel campaign-battle-log-panel">
                            <h3>Log da batalha</h3>
                            <div className="battle-log-scroll">
                              {battleSession.state.log.slice(-12).map((entry, index) => (
                                <p key={`${entry}-${index}`}>{entry}</p>
                              ))}
                            </div>
                            {battleSession.resultText ? (
                              <div className="battle-result">
                                <p>{battleSession.resultText}</p>
                              </div>
                            ) : null}
                          </section>
                        </div>
                      </section>
                    </section>
                  </section>
                </div>,
                document.body,
              ) : null}

              {section === 'hub' ? (
                <section className="battle-setup campaign-setup campaign-hub-setup">
                  <div className="campaign-hub-layout">
                    <section className="campaign-panel campaign-party-panel">
                      <header className="campaign-panel-head">
                        <h2>Party ativa</h2>
                        <small>{partyInstances.length}/{TEAM_LIMIT} em campo</small>
                      </header>
                      <div className="campaign-team-grid">
                        {displayedPartyInstances.map(renderPartyCard)}
                        {Array.from(
                          { length: Math.max(0, TEAM_LIMIT - displayedPartyInstances.length) },
                          (_, index) => (
                            <article key={`empty-slot-${index}`} className="campaign-team-card empty">
                              <strong>Slot vazio</strong>
                              <small>Adicione um Pokemon do box.</small>
                            </article>
                          ),
                        )}
                      </div>
                    </section>

                    <div className="campaign-hub-sidebar">
                      <section className="campaign-panel campaign-gym-panel">
                        <header className="campaign-panel-head">
                          <h2>Ginasios</h2>
                          <small>{saveData.campaign.badges}/8 concluidos</small>
                        </header>
                        <div className="campaign-gym-grid">
                          {GYM_CONFIG.map((gym, index) => {
                            const cleared = saveData.campaign.clearedGymIds.includes(index)
                            const locked = index > saveData.campaign.currentGymIndex
                            return (
                              <button
                                key={gym.name}
                                type="button"
                                className={`battle-pokemon-option campaign-gym-option${
                                  cleared ? ' cleared' : ''
                                }`}
                                disabled={busyAction !== null || locked}
                                onClick={() => void handleStartGymBattle(index)}
                              >
                                <strong>{gym.name}</strong>
                                <small>
                                  {gym.leader} | {slugToTitle(gym.type)}
                                </small>
                                <small>{locked ? 'Bloqueado' : cleared ? 'Concluido' : 'Disponivel'}</small>
                              </button>
                            )
                          })}
                        </div>
                      </section>
                    </div>
                  </div>
                </section>
              ) : null}

              {section === 'box' ? (
                <section className="battle-setup campaign-setup">
                  <h2>Box pessoal</h2>
                  <p className="muted-text">
                    {capturedSpeciesCount} especies capturadas, {boxInstances.length} exemplares guardados.
                  </p>
                  <div className="campaign-box-toolbar">
                    <label className="search-box">
                      <span>Buscar Pokemon</span>
                      <input
                        type="search"
                        value={boxSearchTerm}
                        onChange={(event) => setBoxSearchTerm(event.target.value)}
                        placeholder="Nome ou numero da especie"
                      />
                    </label>
                    <label className="search-box">
                      <span>Estado</span>
                      <select
                        value={boxRosterFilter}
                        onChange={(event) =>
                          setBoxRosterFilter(event.target.value as BoxRosterFilter)
                        }
                      >
                        <option value="all">Party e box</option>
                        <option value="party">So na party</option>
                        <option value="box">So no box</option>
                      </select>
                    </label>
                    <label className="search-box">
                      <span>Nivel</span>
                      <select
                        value={boxLevelFilter}
                        onChange={(event) =>
                          setBoxLevelFilter(event.target.value as BoxLevelFilter)
                        }
                      >
                        {BOX_LEVEL_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="search-box">
                      <span>Tipo</span>
                      <select
                        value={boxTypeFilter}
                        onChange={(event) => setBoxTypeFilter(event.target.value)}
                      >
                        <option value="all">Todos os tipos</option>
                        {availableBoxTypes.map((typeName) => (
                          <option key={typeName} value={typeName}>
                            {slugToTitle(typeName)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="search-box">
                      <span>Raridade</span>
                      <select
                        value={boxRarityFilter}
                        onChange={(event) =>
                          setBoxRarityFilter(event.target.value as BoxRarityFilter)
                        }
                      >
                        {BOX_RARITY_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="search-box">
                      <span>Ordenar</span>
                      <select
                        value={boxSortKey}
                        onChange={(event) => setBoxSortKey(event.target.value as BoxSortKey)}
                      >
                        {BOX_SORT_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="campaign-box-toolbar-foot">
                    <small>
                      Exibindo {filteredBoxInstances.length} de {boxInstances.length} Pokemon.
                    </small>
                    <button
                      type="button"
                      className="ghost-button campaign-retro-button"
                      onClick={() => {
                        setBoxSearchTerm('')
                        setBoxRosterFilter('all')
                        setBoxLevelFilter('all')
                        setBoxTypeFilter('all')
                        setBoxRarityFilter('all')
                        setBoxSortKey('level-desc')
                      }}
                    >
                      <ButtonLabel icon="reset" label="Limpar filtros" />
                    </button>
                  </div>
                  <div className="campaign-catalog-grid campaign-box-grid">
                    {filteredBoxInstances.length > 0 ? (
                      filteredBoxInstances.map(renderBoxCard)
                    ) : (
                      <article className="campaign-team-card campaign-box-card campaign-box-empty-state">
                        <strong>Nenhum Pokemon encontrado</strong>
                        <small>Tente outro nome, tipo, nivel ou raridade.</small>
                      </article>
                    )}
                  </div>
                </section>
              ) : null}

              {section === 'bag' ? (
                <section className="battle-setup campaign-setup">
                  <div className="campaign-bag-layout">
                    <section className="campaign-panel campaign-bag-main">
                      <header className="campaign-panel-head">
                        <h2>Bolsa</h2>
                        <small>{visibleInventoryIds.length} tipos de item</small>
                      </header>
                      <div className="inventory-item-grid campaign-inventory-grid">
                        {visibleInventoryIds.map((itemId) => (
                          <article key={itemId} className="campaign-team-card campaign-item-card">
                            {itemCatalogById[itemId]?.spriteUrl ? (
                              <img
                                src={itemCatalogById[itemId]?.spriteUrl ?? ''}
                                alt={formatItemName(itemId, itemCatalogById)}
                                loading="lazy"
                              />
                            ) : null}
                            <strong>{formatItemName(itemId, itemCatalogById)}</strong>
                            <small>x{saveData.inventory[itemId] ?? 0}</small>
                            <small>{itemCatalogById[itemId]?.shortEffect ?? 'Sem descricao curta na API.'}</small>
                          </article>
                        ))}
                      </div>
                    </section>

                    <div className="campaign-bag-sidebar">
                      <section className="campaign-panel campaign-utility-panel">
                        <header className="campaign-panel-head">
                          <h2>Rare Candy</h2>
                          <small>{saveData.inventory['rare-candy'] ?? 0} disponiveis</small>
                        </header>
                        <CampaignPokemonCardSelect
                          label="Pokemon alvo"
                          placeholder="Selecione um Pokemon do box"
                          options={boxInstances}
                          selectedId={selectedUtilityInstanceId}
                          onChange={setSelectedUtilityInstanceId}
                          detailsBySpeciesId={detailCacheRef.current}
                          disabled={boxInstances.length === 0}
                        />
                        <button
                          type="button"
                          className="inline-button campaign-retro-button"
                          disabled={
                            (saveData.inventory['rare-candy'] ?? 0) <= 0 || !selectedUtilityInstanceId
                          }
                          onClick={() => void handleUseRareCandy()}
                        >
                          <img src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/rare-candy.png" alt="" />
                          <h2>Usar Rare Candy</h2>
                        </button>
                      </section>

                      <section className="campaign-panel campaign-save-panel">
                        <header className="campaign-panel-head">
                          <h2>Save da campanha</h2>
                          <small>Exporte, importe ou reinicie</small>
                        </header>
                        <input
                          ref={importSaveInputRef}
                          className="sr-only-input"
                          type="file"
                          accept=".json,application/json"
                          onChange={(event) => void handleImportSaveFile(event)}
                        />
                        <div className="battle-result-actions">
                          <button
                            type="button"
                            className="inline-button campaign-retro-button"
                            onClick={handleExportSave}
                          >
                            <ButtonLabel icon="export" label="Exportar save" />
                          </button>
                          <button
                            type="button"
                            className="inline-button campaign-retro-button"
                            onClick={handleImportSave}
                          >
                            <ButtonLabel icon="import" label="Importar save" />
                          </button>
                          <button
                            type="button"
                            className="inline-button campaign-retro-button"
                            onClick={handleResetSave}
                          >
                            <ButtonLabel icon="reset" label="Resetar save" />
                          </button>
                        </div>
                      </section>
                    </div>
                  </div>
                </section>
              ) : null}
            </>
          )}

          {message ? (
            <section className="battle-setup campaign-setup">
              <p>{message}</p>
            </section>
          ) : null}
        </div>
      </section>

      {moveOfferInstance && activeMoveOffer ? (
        <div className="drawer-overlay">
          <aside
            className="drawer-panel campaign-moveoffer-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Escolha de golpe novo"
          >
            <header className="drawer-header">
              <div>
                <p className="drawer-kicker">Novo golpe</p>
                <h2>{moveOfferInstance.displayName} quer aprender {activeMoveOffer.move.displayName}</h2>
              </div>
            </header>
            <section className="drawer-body">
              <div className="campaign-moveoffer-lead">
                <article className="campaign-moveoffer-card incoming">
                  <strong>{activeMoveOffer.move.displayName}</strong>
                  <span>
                    {slugToTitle(activeMoveOffer.move.type)}{' '}
                    {activeMoveOfferDetail?.types.some(
                      (type) => type.type === activeMoveOffer.move.type,
                    )
                      ? '| STAB'
                      : ''}
                  </span>
                  <small>
                    Power {activeMoveOffer.move.power} | ACC {activeMoveOffer.move.accuracy}% | PP{' '}
                    {activeMoveOffer.move.pp}
                  </small>
                  <small>Aprendido no nivel {activeMoveOffer.learnedAtLevel}</small>
                </article>
              </div>
              <div className="campaign-moveoffer-grid">
                {moveOfferInstance.currentMoveSet.map((move, index) => {
                  const comparison = compareBattleMoves(activeMoveOffer.move, move)
                  return (
                    <button
                      key={`${moveOfferInstance.instanceId}-${move.id}-${index}`}
                      type="button"
                      className={`campaign-moveoffer-card comparison${
                        comparison.label === 'Mais forte'
                          ? ' better'
                          : comparison.label === 'Mais fraco'
                            ? ' weaker'
                            : ' equal'
                      }`}
                      onClick={() => handleMoveOfferDecision('replace', index)}
                    >
                      <strong>Trocar {move.displayName}</strong>
                      <span>{comparison.label}</span>
                      <small>
                        {slugToTitle(move.type)} | Power {move.power} | ACC {move.accuracy}% | PP{' '}
                        {move.pp}
                      </small>
                      {comparison.coverageHint ? <small>{comparison.coverageHint}</small> : null}
                    </button>
                  )
                })}
              </div>
              <div className="battle-result-actions">
                <button
                  type="button"
                  className="ghost-button campaign-retro-button"
                  onClick={() => handleMoveOfferDecision('discard')}
                >
                  <ButtonLabel icon="close" label="Descartar golpe novo" />
                </button>
              </div>
            </section>
          </aside>
        </div>
      ) : null}

      {encounterModalOpen ? (
        <div className="drawer-overlay campaign-capture-modal-overlay">
          <aside
            className="drawer-panel campaign-capture-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Captura de Pokemon"
          >
            <header className="drawer-header campaign-capture-modal-header">
              <div>
                <p className="drawer-kicker">Lootbox</p>
                <h2>
                  {activeEncounter
                    ? activeEncounter.status === 'active'
                      ? 'Encontro selvagem'
                      : 'Resultado do encontro'
                    : 'Abrindo encontro'}
                </h2>
              </div>
              <div className="campaign-capture-modal-actions">
                <button
                  type="button"
                  className="ghost-button campaign-retro-button"
                  onClick={handleCloseEncounterModal}
                >
                  <ButtonLabel icon="close" label="Fechar" />
                </button>
              </div>
            </header>
            <section className="drawer-body campaign-capture-modal-body">
              {encounterLoading && !activeEncounter ? (
                <div className="campaign-capture-loading">
                  <span className="campaign-capture-loading-core" aria-hidden="true" />
                  <div className="campaign-capture-loading-copy">
                    <strong>Revelando o Pokemon da lootbox...</strong>
                    <p>Preparando o encontro e aquecendo os sprites para a captura.</p>
                  </div>
                </div>
              ) : activeEncounter ? (
                <section className="campaign-capture-panel">
                  <div className="campaign-capture-scene">
                    <div className="campaign-capture-copy">
                      <h2>{activeEncounter.detail.displayName}</h2>
                      <p>{activeEncounter.message}</p>
                      <small>
                        Arremessos: {activeEncounter.throwCount}{' '}
                        {encounterChance !== null
                          ? `| Chance atual ${Math.round(encounterChance * 100)}%`
                          : ''}
                      </small>
                    </div>
                    <div
                      className="campaign-capture-target"
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={handleEncounterDrop}
                    >
                      <img
                        src={getCaptureSceneSpriteUrl(activeEncounter.detail)}
                        alt={activeEncounter.detail.displayName}
                        className="campaign-capture-sprite"
                      />
                    </div>
                    <div className="campaign-capture-actions">
                      <label className="search-box">
                        <span>Pokebola equipada</span>
                        <select
                          value={activeEncounter.selectedBallId ?? ''}
                          onChange={(event) => {
                            const nextBall = event.target.value as BallItemId
                            setActiveEncounter((current) =>
                              current
                                ? {
                                    ...current,
                                    selectedBallId: BALL_ITEM_IDS.includes(nextBall)
                                      ? nextBall
                                      : null,
                                  }
                                : current,
                            )
                          }}
                          disabled={activeEncounter.status !== 'active'}
                        >
                          {BALL_ITEM_IDS.filter((itemId) => (saveData.inventory[itemId] ?? 0) > 0).map(
                            (itemId) => (
                              <option key={itemId} value={itemId}>
                                {formatItemName(itemId, itemCatalogById)} x{saveData.inventory[itemId]}
                              </option>
                            ),
                          )}
                        </select>
                      </label>
                      <label className="search-box">
                        <span>Berry da tentativa</span>
                        <select
                          value={activeEncounter.selectedBerryId ?? ''}
                          onChange={(event) => {
                            const nextBerry = event.target.value as BerryItemId
                            setActiveEncounter((current) =>
                              current
                                ? {
                                    ...current,
                                    selectedBerryId: BERRY_ITEM_IDS.includes(nextBerry)
                                      ? nextBerry
                                      : null,
                                  }
                                : current,
                            )
                          }}
                          disabled={activeEncounter.status !== 'active'}
                        >
                          <option value="">Sem berry</option>
                          {BERRY_ITEM_IDS.filter((itemId) => (saveData.inventory[itemId] ?? 0) > 0).map(
                            (itemId) => (
                              <option key={itemId} value={itemId}>
                                {formatItemName(itemId, itemCatalogById)} x{saveData.inventory[itemId]}
                              </option>
                            ),
                          )}
                        </select>
                      </label>
                      <div className="campaign-capture-balltray">
                        {activeEncounter.selectedBallId ? (
                          <button
                            type="button"
                            className="campaign-ball-button campaign-retro-button"
                            draggable={activeEncounter.status === 'active'}
                            onDragStart={(event) => {
                              event.dataTransfer.setData(
                                'text/plain',
                                activeEncounter.selectedBallId ?? '',
                              )
                            }}
                            onClick={() => {
                              if (activeEncounter.selectedBallId) {
                                void handleThrowBall(activeEncounter.selectedBallId)
                              }
                            }}
                            disabled={activeEncounter.status !== 'active'}
                          >
                            {itemCatalogById[activeEncounter.selectedBallId]?.spriteUrl ? (
                              <img
                                src={
                                  itemCatalogById[activeEncounter.selectedBallId]?.spriteUrl ?? ''
                                }
                                alt={formatItemName(activeEncounter.selectedBallId, itemCatalogById)}
                              />
                            ) : null}
                            <ButtonLabel
                              icon="throw"
                              label={
                                activeEncounter.status === 'active'
                                  ? 'Arremessar'
                                  : 'Tentativa encerrada'
                              }
                            />
                          </button>
                        ) : (
                          <p className="muted-text">Sem Pokebola disponivel.</p>
                        )}
                      </div>
                      <div className="battle-result-actions">
                        <button
                          type="button"
                          className="ghost-button campaign-retro-button"
                          onClick={handleDismissEncounter}
                        >
                          <ButtonLabel icon="release" label={encounterDismissLabel} />
                        </button>
                      </div>
                    </div>
                  </div>
                </section>
              ) : (
                <div className="campaign-capture-loading">
                  <div className="campaign-capture-loading-copy">
                    <strong>Nenhum encontro aberto.</strong>
                    <p>Abra uma lootbox para revelar um novo Pokemon e tentar capturá-lo.</p>
                  </div>
                </div>
              )}
            </section>
          </aside>
        </div>
      ) : null}

      {rewardModal ? (
        <div className="drawer-overlay">
          <aside
            className="drawer-panel campaign-reward-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Recompensas da batalha"
          >
            <header className="drawer-header">
              <div>
                <p className="drawer-kicker">Recompensas</p>
                <h2>{rewardModal.title}</h2>
              </div>
              <button
                type="button"
                className="ghost-button campaign-retro-button"
                onClick={() => setRewardModal(null)}
              >
                <ButtonLabel icon="close" label="Fechar" />
              </button>
            </header>
            <section className="drawer-body">
              <div className="campaign-reward-grid">
                {rewardModal.items.map((item) => (
                  <article
                    key={`${item.itemId}-${item.amount}`}
                    className="campaign-team-card campaign-reward-card"
                  >
                    {itemCatalogById[item.itemId]?.spriteUrl ? (
                      <img
                        src={itemCatalogById[item.itemId]?.spriteUrl ?? ''}
                        alt={formatItemName(item.itemId, itemCatalogById)}
                        loading="lazy"
                      />
                    ) : null}
                    <strong>{formatItemName(item.itemId, itemCatalogById)}</strong>
                    <small>x{item.amount}</small>
                  </article>
                ))}
              </div>
            </section>
          </aside>
        </div>
      ) : null}
    </main>
  )
}

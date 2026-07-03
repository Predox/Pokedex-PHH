import type { CampaignPokemonInstance, EncounterContext } from '../types/game'
import type { BallItemId, BerryItemId } from '../types/game'
import type { PokemonDetail, PokemonPreview } from '../types/pokemon'

const ULTRA_BEAST_IDS = new Set([
  793, 794, 795, 796, 797, 798, 799, 800, 803, 804, 805, 806,
])

export const STARTER_SPECIES_IDS = [
  1, 4, 7,
  152, 155, 158,
  252, 255, 258,
  387, 390, 393,
  495, 498, 501,
  650, 653, 656,
  722, 725, 728,
  810, 813, 816,
  906, 909, 912,
] as const

export function isNightTime(date = new Date()): boolean {
  const hour = date.getHours()
  return hour >= 18 || hour < 6
}

function normalizeTags(methods: string[]): string[] {
  return Array.from(
    new Set(
      methods
        .flatMap((method) => method.toLowerCase().split(/[^a-z0-9]+/g))
        .filter(Boolean),
    ),
  )
}

function inferBiome(detail: PokemonDetail): string {
  if (detail.habitat) {
    return detail.habitat.toLowerCase()
  }
  return detail.types[0]?.type ?? 'normal'
}

function hasMoonStoneEvolution(detail: PokemonDetail): boolean {
  return detail.evolutionLine.some((node) => node.requirement?.itemName === 'moon-stone')
}

export function buildEncounterContext(input: {
  detail: PokemonDetail
  preview?: PokemonPreview | null
  throwCount: number
  alreadyCaughtSpecies: boolean
  leader: CampaignPokemonInstance | null
  rng?: () => number
}): EncounterContext {
  const rng = input.rng ?? Math.random
  const methodTags = normalizeTags(
    input.detail.encounterLocations.flatMap((location) => location.methods),
  )
  const biome = inferBiome(input.detail)
  const isAirborne = input.detail.types.some((type) => type.type === 'flying')
  const isUnaware = rng() >= 0.45
  const targetLevel = Math.max(1, input.leader ? input.leader.level + Math.floor(rng() * 5) - 2 : 5)

  return {
    timeOfDay: isNightTime() ? 'night' : 'day',
    biome,
    methodTags,
    isAirborne,
    isUnaware,
    throwCount: Math.max(1, input.throwCount),
    alreadyCaughtSpecies: input.alreadyCaughtSpecies,
    isUltraBeast: ULTRA_BEAST_IDS.has(input.detail.id),
    moonStoneFamily: hasMoonStoneEvolution(input.detail),
    targetWeightKg: input.detail.weightKg,
    targetBaseSpeed: input.detail.baseStats.speed,
    targetLevel,
  }
}

function hasTag(context: EncounterContext, tag: string): boolean {
  return context.methodTags.includes(tag)
}

export function getBallCatchMultiplier(
  ballId: BallItemId,
  context: EncounterContext,
  targetTypes: string[],
  leader: CampaignPokemonInstance | null,
  targetSpeciesId: number,
): number {
  if (ballId === 'master-ball' || ballId === 'park-ball' || ballId === 'laorigin-ball') {
    return 99
  }
  if (ballId === 'great-ball') return 1.5
  if (ballId === 'ultra-ball') return 2
  if (ballId === 'safari-ball') return 1.5
  if (ballId === 'poke-ball' || ballId === 'premier-ball' || ballId === 'cherish-ball') return 1
  if (ballId === 'net-ball') return targetTypes.includes('water') || targetTypes.includes('bug') ? 3 : 1
  if (ballId === 'dive-ball') return hasTag(context, 'fishing') || hasTag(context, 'surfing') || hasTag(context, 'underwater') ? 3.5 : 1
  if (ballId === 'nest-ball') return Math.max(1, Math.min(3.9, 4 - (context.targetLevel - 1) * 0.1))
  if (ballId === 'repeat-ball') return context.alreadyCaughtSpecies ? 3 : 1
  if (ballId === 'timer-ball') return Math.min(4, 1 + (context.throwCount - 1) * 0.3)
  if (ballId === 'luxury-ball' || ballId === 'heal-ball' || ballId === 'friend-ball') return 1
  if (ballId === 'dusk-ball') return context.timeOfDay === 'night' || context.biome.includes('cave') ? 3.5 : 1
  if (ballId === 'quick-ball') return context.throwCount === 1 ? 4 : 1
  if (ballId === 'dream-ball') return context.biome.includes('dream') ? 4 : 1
  if (ballId === 'beast-ball') return context.isUltraBeast ? 5 : 0.1
  if (ballId === 'lure-ball') return hasTag(context, 'fishing') ? 3 : 1
  if (ballId === 'level-ball') {
    const leaderLevel = leader?.level ?? 1
    if (leaderLevel >= context.targetLevel * 4) return 8
    if (leaderLevel >= context.targetLevel * 2) return 4
    if (leaderLevel > context.targetLevel) return 2
    return 1
  }
  if (ballId === 'moon-ball') return context.moonStoneFamily ? 4 : 1
  if (ballId === 'heavy-ball') {
    if (context.targetWeightKg >= 300) return 2.2
    if (context.targetWeightKg >= 200) return 1.8
    if (context.targetWeightKg >= 100) return 1.3
    return 0.85
  }
  if (ballId === 'fast-ball') return context.targetBaseSpeed >= 100 ? 4 : 1
  if (ballId === 'love-ball') return leader?.speciesId === targetSpeciesId ? 4 : 1
  if (ballId === 'sport-ball') return targetTypes.includes('bug') || hasTag(context, 'contest') ? 1.5 : 1
  if (ballId === 'lastrange-ball') return context.biome.includes('distortion') ? 2.5 : 1
  if (ballId === 'lapoke-ball') return 1
  if (ballId === 'lagreat-ball') return 1.5
  if (ballId === 'laultra-ball') return 2
  if (ballId === 'laheavy-ball') return context.isUnaware ? 2.25 : 0.8
  if (ballId === 'laleaden-ball') return context.isUnaware ? 2.75 : 0.75
  if (ballId === 'lagigaton-ball') return context.isUnaware ? 3.25 : 0.7
  if (ballId === 'lafeather-ball') return context.isAirborne ? 2 : 1
  if (ballId === 'lawing-ball') return context.isAirborne ? 2.5 : 1
  if (ballId === 'lajet-ball') return context.isAirborne ? 3.25 : 1

  return 1
}

export function getBerryCaptureBonus(berryId: BerryItemId | null): number {
  if (berryId === 'razz-berry') {
    return 0.12
  }
  return 0
}

export function computeCaptureChance(input: {
  captureRate: number | null
  ballId: BallItemId
  berryId: BerryItemId | null
  context: EncounterContext
  targetTypes: string[]
  targetSpeciesId: number
  leader: CampaignPokemonInstance | null
}): number {
  const baseChance = Math.max(0.08, Math.min(0.75, (input.captureRate ?? 45) / 255))
  const multiplier = getBallCatchMultiplier(
    input.ballId,
    input.context,
    input.targetTypes,
    input.leader,
    input.targetSpeciesId,
  )
  const berryBonus = getBerryCaptureBonus(input.berryId)

  if (multiplier >= 99) {
    return 0.999
  }

  return Math.max(0.03, Math.min(0.95, baseChance * multiplier + berryBonus))
}

export function shouldPokemonFlee(input: {
  failedCapture: boolean
  berryId: BerryItemId | null
  rng?: () => number
}): boolean {
  if (!input.failedCapture || input.berryId === 'nanab-berry') {
    return false
  }
  const rng = input.rng ?? Math.random
  return rng() < 0.05
}

export function getStarterSpeciesSet(): Set<number> {
  return new Set(STARTER_SPECIES_IDS)
}

export function getCaptureSceneSpriteUrl(detail: PokemonDetail): string {
  return (
    detail.assetPack?.showdownFrontSpriteUrl ??
    detail.assetPack?.animatedFrontSpriteUrl ??
    detail.assetPack?.defaultFrontSpriteUrl ??
    detail.spriteUrl
  )
}

export function getBattleBackSpriteUrl(detail: PokemonDetail): string {
  return (
    detail.assetPack?.showdownBackSpriteUrl ??
    detail.assetPack?.animatedBackSpriteUrl ??
    detail.assetPack?.defaultBackSpriteUrl ??
    detail.spriteUrl
  )
}

export function getBerryXpBonus(berryId: BerryItemId | null): number {
  return berryId === 'pinap-berry' ? 40 : 0
}

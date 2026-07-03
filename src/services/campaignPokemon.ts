import { buildFixedMoveSetFromPool, getMoveTierMultiplier } from './battleEngine'
import { getBattleStatsFromProgress, getDefaultPokemonProgress, getXpToNextLevel } from './battleProgress'
import { getMoveDetail, getPokemonDetail, getPokemonLevelUpLearnset } from './pokeApi'
import type { BattleMove } from '../types/battle'
import type { BallItemId, CampaignPokemonInstance, PendingMoveOffer } from '../types/game'
import type { PokemonBaseStats, PokemonProgress } from '../types/pokemon'

const FALLBACK_MOVE_NAMES = ['tackle', 'quick-attack', 'pound', 'slash', 'water-pulse', 'body-slam'] as const

export function toPokemonProgress(instance: CampaignPokemonInstance): PokemonProgress {
  return {
    level: instance.level,
    xp: instance.xp,
    battles: instance.battles,
    wins: instance.wins,
    losses: instance.losses,
    draws: instance.draws,
  }
}

export function getInstanceBattleStats(
  baseStats: PokemonBaseStats,
  instance: CampaignPokemonInstance,
  externalMultiplier = 1,
): PokemonBaseStats {
  return getBattleStatsFromProgress(baseStats, toPokemonProgress(instance), externalMultiplier)
}

async function ensureFallbackMoves(): Promise<BattleMove[]> {
  const fallbackMoves = await Promise.all(
    FALLBACK_MOVE_NAMES.map((moveName) => getMoveDetail(moveName)),
  )
  return fallbackMoves.filter((move) => move.power > 0)
}

export async function buildRandomMoveSetForLevel(
  speciesId: number,
  level: number,
): Promise<BattleMove[]> {
  const learnset = await getPokemonLevelUpLearnset(speciesId)
  const eligibleMoves = await Promise.all(
    learnset
      .filter((move) => move.level <= level)
      .map((move) => getMoveDetail(move.url)),
  )

  const uniquePool = new Map<number, BattleMove>()
  eligibleMoves.forEach((move) => {
    if (move.power <= 0 || uniquePool.has(move.id)) {
      return
    }
    uniquePool.set(move.id, move)
  })

  const pool = Array.from(uniquePool.values())
  const selected = buildFixedMoveSetFromPool(pool)
  if (selected.length >= 4) {
    return selected.slice(0, 4)
  }

  const fallbackMoves = await ensureFallbackMoves()
  const fallbackPool = Array.from(
    new Map([...selected, ...fallbackMoves].map((move) => [move.id, move])).values(),
  )
  return buildFixedMoveSetFromPool(fallbackPool).slice(0, 4)
}

export async function createStarterMoveSet(speciesId: number): Promise<BattleMove[]> {
  return buildRandomMoveSetForLevel(speciesId, 5)
}

export async function createCampaignPokemonInstance(input: {
  instanceId: string
  speciesId: number
  level: number
  ballUsed: BallItemId
  displayName?: string
  isStarter?: boolean
  friendship?: number
}): Promise<CampaignPokemonInstance> {
  const detail = await getPokemonDetail(input.speciesId)
  const currentMoveSet = await buildRandomMoveSetForLevel(input.speciesId, input.level)
  const progress: PokemonProgress = {
    level: input.level,
    xp: 0,
    battles: 0,
    wins: 0,
    losses: 0,
    draws: 0,
  }
  const stats = getBattleStatsFromProgress(detail.baseStats, progress)

  return {
    instanceId: input.instanceId,
    speciesId: input.speciesId,
    displayName: input.displayName ?? detail.displayName,
    level: input.level,
    xp: 0,
    battles: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    currentHp: stats.hp,
    ballUsed: input.ballUsed,
    friendship: input.friendship ?? (input.ballUsed === 'friend-ball' ? 200 : 70),
    isStarter: Boolean(input.isStarter),
    capturedAt: new Date().toISOString(),
    currentMoveSet,
    blockedMoveIds: [],
    pendingMoveOffers: [],
    megaEvolutionCount: 0,
    activeMegaForm: null,
  }
}

function dedupeMoves(moves: BattleMove[]): BattleMove[] {
  return Array.from(new Map(moves.map((move) => [move.id, move])).values())
}

function toPendingOffer(move: BattleMove, sourceSpeciesId: number, learnedAtLevel: number): PendingMoveOffer {
  return {
    move,
    sourceSpeciesId,
    learnedAtLevel,
  }
}

async function collectLearnsetOffers(
  speciesId: number,
  fromLevelExclusive: number,
  toLevelInclusive: number,
  currentMoveSet: BattleMove[],
  blockedMoveIds: number[],
): Promise<PendingMoveOffer[]> {
  if (toLevelInclusive <= fromLevelExclusive) {
    return []
  }

  const learnset = await getPokemonLevelUpLearnset(speciesId)
  const eligible = learnset.filter(
    (move) =>
      move.level > fromLevelExclusive &&
      move.level <= toLevelInclusive &&
      !blockedMoveIds.includes(move.id) &&
      !currentMoveSet.some((entry) => entry.id === move.id),
  )

  const offers = await Promise.all(
    eligible.map(async (move) => toPendingOffer(await getMoveDetail(move.url), speciesId, move.level)),
  )
  return offers.filter((offer) => offer.move.power > 0)
}

async function collectEvolutionCatchUpOffers(
  speciesId: number,
  level: number,
  currentMoveSet: BattleMove[],
  blockedMoveIds: number[],
  alreadyQueued: PendingMoveOffer[],
): Promise<PendingMoveOffer[]> {
  const learnset = await getPokemonLevelUpLearnset(speciesId)
  const eligible = learnset.filter(
    (move) =>
      move.level <= level &&
      !blockedMoveIds.includes(move.id) &&
      !currentMoveSet.some((entry) => entry.id === move.id) &&
      !alreadyQueued.some((offer) => offer.move.id === move.id),
  )

  const offers = await Promise.all(
    eligible.map(async (move) => toPendingOffer(await getMoveDetail(move.url), speciesId, move.level)),
  )
  return offers.filter((offer) => offer.move.power > 0)
}

async function findAutoEvolution(speciesId: number, level: number): Promise<{ speciesId: number; displayName: string } | null> {
  const detail = await getPokemonDetail(speciesId)
  const currentIndex = detail.evolutionLine.findIndex((node) => node.id === speciesId)
  if (currentIndex === -1) {
    return null
  }

  for (const node of detail.evolutionLine.slice(currentIndex + 1)) {
    const requirement = node.requirement
    if (!requirement) {
      continue
    }
    if (requirement.trigger !== 'level-up' || requirement.requiresSpecialCondition) {
      continue
    }
    if (requirement.minLevel !== null && requirement.minLevel <= level) {
      return {
        speciesId: node.id,
        displayName: node.displayName,
      }
    }
  }

  return null
}

export async function applyXpToPokemonInstance(
  instance: CampaignPokemonInstance,
  deltaXp: number,
): Promise<{
  instance: CampaignPokemonInstance
  levelBefore: number
  levelAfter: number
  evolvedFromSpeciesId: number | null
}> {
  const next: CampaignPokemonInstance = {
    ...instance,
    xp: instance.xp + Math.floor(deltaXp),
    currentMoveSet: [...instance.currentMoveSet],
    blockedMoveIds: [...instance.blockedMoveIds],
    pendingMoveOffers: [...instance.pendingMoveOffers],
  }

  const levelBefore = next.level
  while (next.level < 50) {
    const needed = getXpToNextLevel(next.level)
    if (next.xp < needed) {
      break
    }
    next.xp -= needed
    next.level += 1
  }

  if (next.level >= 50) {
    next.level = 50
    next.xp = 0
  }

  const levelAfter = next.level
  const learnedOffers = await collectLearnsetOffers(
    next.speciesId,
    levelBefore,
    levelAfter,
    next.currentMoveSet,
    next.blockedMoveIds,
  )

  learnedOffers.forEach((offer) => {
    if (next.currentMoveSet.length < 4) {
      next.currentMoveSet = dedupeMoves([...next.currentMoveSet, offer.move]).slice(0, 4)
      return
    }
    next.pendingMoveOffers.push(offer)
  })

  let evolvedFromSpeciesId: number | null = null
  const evolution = await findAutoEvolution(next.speciesId, next.level)
  if (evolution) {
    evolvedFromSpeciesId = next.speciesId
    next.speciesId = evolution.speciesId
    next.displayName = evolution.displayName

    const catchUpOffers = await collectEvolutionCatchUpOffers(
      next.speciesId,
      next.level,
      next.currentMoveSet,
      next.blockedMoveIds,
      next.pendingMoveOffers,
    )

    catchUpOffers.forEach((offer) => {
      if (next.currentMoveSet.length < 4) {
        next.currentMoveSet = dedupeMoves([...next.currentMoveSet, offer.move]).slice(0, 4)
        return
      }
      next.pendingMoveOffers.push(offer)
    })
  }

  return {
    instance: next,
    levelBefore,
    levelAfter,
    evolvedFromSpeciesId,
  }
}

export function applyBattleOutcomeToInstance(
  instance: CampaignPokemonInstance,
  outcome: 'win' | 'loss' | 'draw',
): CampaignPokemonInstance {
  return {
    ...instance,
    battles: instance.battles + 1,
    wins: instance.wins + (outcome === 'win' ? 1 : 0),
    losses: instance.losses + (outcome === 'loss' ? 1 : 0),
    draws: instance.draws + (outcome === 'draw' ? 1 : 0),
  }
}

export function applyMoveOfferDecision(
  instance: CampaignPokemonInstance,
  mode: 'discard' | 'replace',
  slotIndex = 0,
): CampaignPokemonInstance {
  const [offer, ...remainingOffers] = instance.pendingMoveOffers
  if (!offer) {
    return instance
  }

  if (mode === 'discard') {
    return {
      ...instance,
      blockedMoveIds: Array.from(new Set([...instance.blockedMoveIds, offer.move.id])),
      pendingMoveOffers: remainingOffers,
    }
  }

  const replaced = instance.currentMoveSet[slotIndex]
  const currentMoveSet = [...instance.currentMoveSet]
  currentMoveSet[slotIndex] = offer.move

  return {
    ...instance,
    currentMoveSet,
    blockedMoveIds: replaced
      ? Array.from(new Set([...instance.blockedMoveIds, replaced.id]))
      : instance.blockedMoveIds,
    pendingMoveOffers: remainingOffers,
  }
}

export function getMoveScore(move: BattleMove): number {
  return move.power * (move.accuracy / 100) * getMoveTierMultiplier(move.tier)
}

export function compareBattleMoves(
  incoming: BattleMove,
  current: BattleMove,
): { label: 'Mais forte' | 'Parecido' | 'Mais fraco'; coverageHint: string | null; delta: number } {
  const incomingScore = getMoveScore(incoming)
  const currentScore = getMoveScore(current)
  const delta = incomingScore - currentScore

  if (Math.abs(delta) <= 8) {
    return {
      label: 'Parecido',
      coverageHint: incoming.type !== current.type ? 'Cobertura diferente' : null,
      delta,
    }
  }

  return {
    label: delta > 0 ? 'Mais forte' : 'Mais fraco',
    coverageHint: incoming.type !== current.type ? 'Cobertura diferente' : null,
    delta,
  }
}

export function buildStarterLikeProgress(level: number): PokemonProgress {
  return {
    ...getDefaultPokemonProgress(),
    level,
    xp: 0,
  }
}

export async function restorePokemonInstanceHp(
  instance: CampaignPokemonInstance,
): Promise<CampaignPokemonInstance> {
  const detail = await getPokemonDetail(instance.activeMegaForm?.name ?? instance.speciesId)
  const stats = getInstanceBattleStats(detail.baseStats, instance, instance.activeMegaForm ? 1.03 : 1)
  return {
    ...instance,
    currentHp: stats.hp,
  }
}

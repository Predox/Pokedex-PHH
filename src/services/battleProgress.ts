import type { BattleResult, DifficultyTier } from '../types/battle'
import type { PokemonBaseStats, PokemonProgress } from '../types/pokemon'

const STORAGE_KEY = 'pokedex-phh:battle-progress:v1'
const MIN_LEVEL = 1
const MAX_LEVEL = 50

const XP_GAIN_BY_DIFFICULTY: Record<DifficultyTier, number> = {
  facil: 45,
  medio: 70,
  dificil: 105,
}

const XP_LOSS_BY_DIFFICULTY: Record<DifficultyTier, number> = {
  facil: 12,
  medio: 16,
  dificil: 22,
}

interface BattleProgressStorage {
  version: 1
  byPokemonId: Record<string, PokemonProgress>
}

export type BattleOutcomeRecord = BattleResult | 'draw'

export function getDefaultPokemonProgress(): PokemonProgress {
  return {
    level: MIN_LEVEL,
    xp: 0,
    battles: 0,
    wins: 0,
    losses: 0,
    draws: 0,
  }
}

export function getXpToNextLevel(level: number): number {
  if (level >= MAX_LEVEL) {
    return 0
  }
  return Math.floor(30 + level * 12 + level * level * 1.5)
}

export function getXpRemainingForNextLevel(progress: PokemonProgress): number {
  if (progress.level >= MAX_LEVEL) {
    return 0
  }
  return Math.max(0, getXpToNextLevel(progress.level) - progress.xp)
}

export function getAccumulatedXp(progress: PokemonProgress): number {
  let total = 0
  const cappedLevel = clamp(progress.level, MIN_LEVEL, MAX_LEVEL)
  for (let level = MIN_LEVEL; level < cappedLevel; level += 1) {
    total += getXpToNextLevel(level)
  }
  return total + Math.max(0, Math.floor(progress.xp))
}

function sanitizeProgress(raw: Partial<PokemonProgress> | null | undefined): PokemonProgress {
  if (!raw) {
    return getDefaultPokemonProgress()
  }

  return {
    level: clamp(Math.floor(raw.level ?? MIN_LEVEL), MIN_LEVEL, MAX_LEVEL),
    xp: Math.max(0, Math.floor(raw.xp ?? 0)),
    battles: Math.max(0, Math.floor(raw.battles ?? 0)),
    wins: Math.max(0, Math.floor(raw.wins ?? 0)),
    losses: Math.max(0, Math.floor(raw.losses ?? 0)),
    draws: Math.max(0, Math.floor(raw.draws ?? 0)),
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

function canUseStorage(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
}

function readStorage(): BattleProgressStorage {
  if (!canUseStorage()) {
    return { version: 1, byPokemonId: {} }
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return { version: 1, byPokemonId: {} }
    }

    const parsed = JSON.parse(raw) as Partial<BattleProgressStorage>
    const byPokemonId = parsed.byPokemonId ?? {}
    const sanitized: Record<string, PokemonProgress> = {}
    Object.entries(byPokemonId).forEach(([id, progress]) => {
      sanitized[id] = sanitizeProgress(progress)
    })

    return {
      version: 1,
      byPokemonId: sanitized,
    }
  } catch {
    return { version: 1, byPokemonId: {} }
  }
}

function writeStorage(storage: BattleProgressStorage): void {
  if (!canUseStorage()) {
    return
  }
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(storage))
}

export function loadBattleProgressMap(): Record<number, PokemonProgress> {
  const storage = readStorage()
  const result: Record<number, PokemonProgress> = {}
  Object.entries(storage.byPokemonId).forEach(([id, progress]) => {
    result[Number(id)] = sanitizeProgress(progress)
  })
  return result
}

export function getPokemonProgress(pokemonId: number): PokemonProgress {
  const storage = readStorage()
  return sanitizeProgress(storage.byPokemonId[String(pokemonId)])
}

export function savePokemonProgress(
  pokemonId: number,
  progress: PokemonProgress,
): PokemonProgress {
  const storage = readStorage()
  const sanitized = sanitizeProgress(progress)
  storage.byPokemonId[String(pokemonId)] = sanitized
  writeStorage(storage)
  return sanitized
}

export function applyBattleResultToProgress(
  pokemonId: number,
  result: BattleResult,
  difficulty: DifficultyTier,
): PokemonProgress {
  const current = getPokemonProgress(pokemonId)
  const next: PokemonProgress = {
    ...current,
    battles: current.battles + 1,
    wins: current.wins + (result === 'win' ? 1 : 0),
    losses: current.losses + (result === 'loss' ? 1 : 0),
    draws: current.draws,
    xp: current.xp,
    level: current.level,
  }

  if (result === 'win') {
    next.xp += XP_GAIN_BY_DIFFICULTY[difficulty]
  } else {
    next.xp = Math.max(0, next.xp - XP_LOSS_BY_DIFFICULTY[difficulty])
  }

  // Level up progression with increasing XP requirements.
  while (next.level < MAX_LEVEL) {
    const needed = getXpToNextLevel(next.level)
    if (next.xp < needed) {
      break
    }
    next.xp -= needed
    next.level += 1
  }

  if (next.level >= MAX_LEVEL) {
    next.level = MAX_LEVEL
    next.xp = 0
  }

  return savePokemonProgress(pokemonId, next)
}

export function applyBattleOutcomeToProgress(
  pokemonId: number,
  outcome: BattleOutcomeRecord,
): PokemonProgress {
  const current = getPokemonProgress(pokemonId)
  const next: PokemonProgress = {
    ...current,
    battles: current.battles + 1,
    wins: current.wins + (outcome === 'win' ? 1 : 0),
    losses: current.losses + (outcome === 'loss' ? 1 : 0),
    draws: current.draws + (outcome === 'draw' ? 1 : 0),
  }
  return savePokemonProgress(pokemonId, next)
}

export function applyXpDeltaToProgress(
  pokemonId: number,
  deltaXp: number,
): PokemonProgress {
  const current = getPokemonProgress(pokemonId)
  const next: PokemonProgress = {
    ...current,
    xp: current.xp + Math.floor(deltaXp),
  }

  while (next.level < MAX_LEVEL) {
    const needed = getXpToNextLevel(next.level)
    if (next.xp < needed) {
      break
    }
    next.xp -= needed
    next.level += 1
  }

  while (next.xp < 0 && next.level > MIN_LEVEL) {
    next.level -= 1
    next.xp += getXpToNextLevel(next.level)
  }

  if (next.level <= MIN_LEVEL && next.xp < 0) {
    next.xp = 0
  }

  if (next.level >= MAX_LEVEL) {
    next.level = MAX_LEVEL
    next.xp = 0
  }

  return savePokemonProgress(pokemonId, next)
}

export function getBattleStatsFromProgress(
  baseStats: PokemonBaseStats,
  progress: PokemonProgress,
  externalMultiplier = 1,
): PokemonBaseStats {
  const safeMultiplier = Number.isFinite(externalMultiplier)
    ? Math.max(1, externalMultiplier)
    : 1
  const levelMultiplier = 1 + (progress.level - 1) * 0.015
  const totalMultiplier = levelMultiplier * safeMultiplier

  return {
    hp: Math.max(1, Math.floor(baseStats.hp * totalMultiplier)),
    attack: Math.max(1, Math.floor(baseStats.attack * totalMultiplier)),
    defense: Math.max(1, Math.floor(baseStats.defense * totalMultiplier)),
    specialAttack: Math.max(1, Math.floor(baseStats.specialAttack * totalMultiplier)),
    specialDefense: Math.max(1, Math.floor(baseStats.specialDefense * totalMultiplier)),
    speed: Math.max(1, Math.floor(baseStats.speed * totalMultiplier)),
  }
}

export function clearBattleProgressStorage(): void {
  if (!canUseStorage()) {
    return
  }
  window.localStorage.removeItem(STORAGE_KEY)
}

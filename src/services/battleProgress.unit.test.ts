import { beforeEach, describe, expect, it } from 'vitest'
import {
  applyBattleOutcomeToProgress,
  applyBattleResultToProgress,
  applyXpDeltaToProgress,
  clearBattleProgressStorage,
  getBattleStatsFromProgress,
  getDefaultPokemonProgress,
  getPokemonProgress,
  getXpRemainingForNextLevel,
  getXpToNextLevel,
} from './battleProgress'

describe('battleProgress', () => {
  beforeEach(() => {
    clearBattleProgressStorage()
  })

  it('progresses xp and level on wins', () => {
    const pokemonId = 25
    let progress = getPokemonProgress(pokemonId)
    expect(progress.level).toBe(1)

    for (let i = 0; i < 8; i += 1) {
      progress = applyBattleResultToProgress(pokemonId, 'win', 'medio')
    }

    expect(progress.level).toBeGreaterThan(1)
    expect(progress.wins).toBe(8)
    expect(progress.battles).toBe(8)
  })

  it('applies loss xp without going negative', () => {
    const pokemonId = 1
    const progress = applyBattleResultToProgress(pokemonId, 'loss', 'dificil')
    expect(progress.xp).toBeGreaterThanOrEqual(0)
    expect(progress.losses).toBe(1)
  })

  it('computes remaining xp and battle stats from progress', () => {
    const base = {
      hp: 50,
      attack: 60,
      defense: 40,
      specialAttack: 55,
      specialDefense: 45,
      speed: 50,
    }
    const progress = getDefaultPokemonProgress()
    const nextLevelNeed = getXpToNextLevel(progress.level)
    expect(getXpRemainingForNextLevel(progress)).toBe(nextLevelNeed)

    const boosted = getBattleStatsFromProgress(
      base,
      { ...progress, level: 10 },
      2,
    )
    expect(boosted.hp).toBeGreaterThan(base.hp)
    expect(boosted.attack).toBeGreaterThan(base.attack)
  })

  it('applies xp delta with level up and clamp', () => {
    const pokemonId = 133
    const base = getPokemonProgress(pokemonId)
    const leveled = applyXpDeltaToProgress(pokemonId, getXpToNextLevel(base.level) + 10)
    expect(leveled.level).toBe(base.level + 1)
    expect(leveled.xp).toBe(10)

    const clamped = applyXpDeltaToProgress(pokemonId, -999_999)
    expect(clamped.level).toBeGreaterThanOrEqual(1)
    expect(clamped.xp).toBeGreaterThanOrEqual(0)
  })

  it('records battle outcomes without xp mutation', () => {
    const pokemonId = 7
    const start = getPokemonProgress(pokemonId)
    const win = applyBattleOutcomeToProgress(pokemonId, 'win')
    expect(win.battles).toBe(start.battles + 1)
    expect(win.wins).toBe(start.wins + 1)

    const draw = applyBattleOutcomeToProgress(pokemonId, 'draw')
    expect(draw.draws).toBe(win.draws + 1)
  })
})

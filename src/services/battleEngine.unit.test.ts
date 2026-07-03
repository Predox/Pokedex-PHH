import { describe, expect, it } from 'vitest'
import {
  applyMoveCooldown,
  buildFixedMoveSetFromPool,
  calculateMoveDamage,
  canUseMove,
  chooseAiMoveIndex,
  classifyMoveTier,
  decrementCooldownsForSideTurn,
  getTypeEffectiveness,
  withInitialCooldown,
} from './battleEngine'

const baseMove = {
  id: 1,
  name: 'tackle',
  displayName: 'Tackle',
  type: 'normal',
  power: 40,
  accuracy: 100,
  pp: 35,
  tier: 'fraco' as const,
}

describe('battleEngine helpers', () => {
  it('classifies move tiers by power', () => {
    expect(classifyMoveTier(100)).toBe('forte')
    expect(classifyMoveTier(70)).toBe('medio')
    expect(classifyMoveTier(45)).toBe('fraco')
  })

  it('applies cooldown only for strong moves', () => {
    const slots = withInitialCooldown([
      { ...baseMove, tier: 'forte' as const, power: 100 },
      { ...baseMove, id: 2, tier: 'medio' as const, power: 70 },
    ])
    const strong = applyMoveCooldown(slots[0]!)
    const medium = applyMoveCooldown(slots[1]!)
    expect(strong.cooldownTurns).toBe(2)
    expect(medium.cooldownTurns).toBe(0)
  })

  it('decrements cooldown and checks availability', () => {
    const slots = withInitialCooldown([{ ...baseMove, tier: 'forte' as const, power: 95 }])
    const used = applyMoveCooldown(slots[0]!)
    expect(canUseMove(used)).toBe(false)
    const afterTick = decrementCooldownsForSideTurn([used])[0]!
    expect(afterTick.cooldownTurns).toBe(1)
  })

  it('builds fixed move sets with tier distribution 2/1/1', () => {
    const pool = [
      { ...baseMove, id: 1, name: 'w-1', displayName: 'Weak 1', tier: 'fraco' as const, power: 40 },
      { ...baseMove, id: 2, name: 'w-2', displayName: 'Weak 2', tier: 'fraco' as const, power: 50 },
      { ...baseMove, id: 3, name: 'w-3', displayName: 'Weak 3', tier: 'fraco' as const, power: 35 },
      { ...baseMove, id: 4, name: 'm-1', displayName: 'Medium 1', tier: 'medio' as const, power: 70 },
      { ...baseMove, id: 5, name: 'm-2', displayName: 'Medium 2', tier: 'medio' as const, power: 80 },
      { ...baseMove, id: 6, name: 's-1', displayName: 'Strong 1', tier: 'forte' as const, power: 100 },
    ]
    const fixed = buildFixedMoveSetFromPool(pool, () => 0.4)
    expect(fixed).toHaveLength(4)
    expect(fixed.filter((move) => move.tier === 'fraco')).toHaveLength(2)
    expect(fixed.filter((move) => move.tier === 'medio')).toHaveLength(1)
    expect(fixed.filter((move) => move.tier === 'forte')).toHaveLength(1)
  })

  it('calculates damage and ai chooses usable move', () => {
    const typeChart = {
      fire: {
        doubleDamageTo: ['grass'],
        halfDamageTo: ['water'],
        noDamageTo: [],
      },
    }
    const move = {
      ...baseMove,
      id: 99,
      name: 'flamethrower',
      displayName: 'Flamethrower',
      type: 'fire',
      tier: 'forte' as const,
      power: 90,
    }
    const damage = calculateMoveDamage({
      move,
      attackerStats: {
        hp: 100,
        attack: 90,
        defense: 60,
        specialAttack: 90,
        specialDefense: 60,
        speed: 80,
      },
      defenderStats: {
        hp: 100,
        attack: 60,
        defense: 70,
        specialAttack: 60,
        specialDefense: 70,
        speed: 70,
      },
      attackerTypes: ['fire'],
      defenderTypes: ['grass'],
      attackerWeightKg: 80,
      defenderWeightKg: 50,
      typeChart,
      rng: () => 0.5,
    })
    expect(damage.hit).toBe(true)
    expect(damage.damage).toBeGreaterThan(0)
    expect(damage.effectiveness).toBeGreaterThan(1)

    const aiIndex = chooseAiMoveIndex({
      moves: withInitialCooldown([move]),
      attackerStats: {
        hp: 100,
        attack: 90,
        defense: 60,
        specialAttack: 90,
        specialDefense: 60,
        speed: 80,
      },
      defenderStats: {
        hp: 100,
        attack: 60,
        defense: 70,
        specialAttack: 60,
        specialDefense: 70,
        speed: 70,
      },
      attackerTypes: ['fire'],
      defenderTypes: ['grass'],
      attackerWeightKg: 80,
      defenderWeightKg: 50,
      defenderCurrentHp: 80,
      typeChart,
      rng: () => 0.5,
    })

    expect(aiIndex).toBe(0)
  })

  it('uses official matrix multipliers (image rules)', () => {
    const emptyChart = {}
    expect(getTypeEffectiveness('fire', ['grass'], emptyChart)).toBe(2)
    expect(getTypeEffectiveness('fire', ['water'], emptyChart)).toBe(0.5)
    expect(getTypeEffectiveness('electric', ['ground'], emptyChart)).toBe(0)
    expect(getTypeEffectiveness('ground', ['flying'], emptyChart)).toBe(0)
    expect(getTypeEffectiveness('fairy', ['dragon'], emptyChart)).toBe(2)
  })
})

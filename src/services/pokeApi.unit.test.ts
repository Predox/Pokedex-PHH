import { describe, expect, it } from 'vitest'
import {
  classifyLoreSections,
  getCaptureDifficulty,
  normalizeEncounterName,
  parseEvolutionChain,
  parseIdFromResourceUrl,
} from './pokeApi'

describe('pokeApi helpers', () => {
  it('extracts resource id from url', () => {
    expect(parseIdFromResourceUrl('https://pokeapi.co/api/v2/pokemon/25/')).toBe(25)
  })

  it('maps capture rate to difficulty labels', () => {
    expect(getCaptureDifficulty(255)).toBe('Muito Facil')
    expect(getCaptureDifficulty(150)).toBe('Facil')
    expect(getCaptureDifficulty(100)).toBe('Medio')
    expect(getCaptureDifficulty(50)).toBe('Dificil')
    expect(getCaptureDifficulty(3)).toBe('Muito Dificil')
    expect(getCaptureDifficulty(null)).toBe('Desconhecida')
  })

  it('normalizes encounter area names', () => {
    expect(normalizeEncounterName('kanto-route-2-south-towards-viridian-city')).toBe(
      'Kanto Route 2 South Towards Viridian City',
    )
  })

  it('classifies lore by deterministic heuristics', () => {
    const sections = classifyLoreSections([
      {
        flavor_text: 'Diz a lenda que este Pokemon aparece em noites de lua cheia.',
        language: { name: 'pt-br', url: '' },
      },
      {
        flavor_text: 'Defende seu territorio com ataques rapidos.',
        language: { name: 'pt-br', url: '' },
      },
      {
        flavor_text: 'Vive em florestas densas e se esconde em arvores.',
        language: { name: 'pt-br', url: '' },
      },
    ])

    expect(sections.language).toBe('pt-br')
    expect(sections.legends.length).toBeGreaterThan(0)
    expect(sections.behaviors.length).toBeGreaterThan(0)
    expect(sections.habits.length).toBeGreaterThan(0)
  })

  it('parses evolution chain into ordered nodes', () => {
    const line = parseEvolutionChain({
      species: { name: 'pichu', url: 'https://pokeapi.co/api/v2/pokemon-species/172/' },
      evolves_to: [
        {
          species: {
            name: 'pikachu',
            url: 'https://pokeapi.co/api/v2/pokemon-species/25/',
          },
          evolves_to: [
            {
              species: {
                name: 'raichu',
                url: 'https://pokeapi.co/api/v2/pokemon-species/26/',
              },
              evolves_to: [],
            },
          ],
        },
      ],
    })

    expect(line.map((node) => node.id)).toEqual([172, 25, 26])
    expect(line[1]?.displayName).toBe('Pikachu')
  })
})

import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { PokedexPage } from '../PokedexPage'
import { clearPokemonApiCaches } from '../../../services/pokeApi'
import { server } from '../../../test/mswServer'

interface PokemonFixture {
  id: number
  name: string
  generation: number
  types: string[]
  abilities: string[]
  moves: string[]
  habitat: string | null
  captureRate: number
  lorePt: string[]
  loreEn: string[]
  evolutionChainId: number
  evolutionLineIds: number[]
  encounters: Array<{
    area: string
    methods: string[]
  }>
}

function pokemonSpeciesUrl(id: number): string {
  return `https://pokeapi.co/api/v2/pokemon-species/${id}/`
}

function createFixture(
  id: number,
  name: string,
  generation: number,
): PokemonFixture {
  return {
    id,
    name,
    generation,
    types: ['grass'],
    abilities: ['overgrow'],
    moves: ['tackle', 'growl', 'vine-whip'],
    habitat: 'forest',
    captureRate: 45,
    lorePt: [
      `${name} vive em florestas fechadas.`,
      `${name} defende seu territorio com ataques rapidos.`,
      `Diz a lenda que ${name} protege a natureza antiga.`,
    ],
    loreEn: [
      `${name} can be found in dense forests.`,
      `${name} is territorial and aggressive.`,
      `${name} is rumored to protect sacred woods.`,
    ],
    evolutionChainId: id,
    evolutionLineIds: [id],
    encounters: [
      {
        area: 'kanto-route-2-south-towards-viridian-city',
        methods: ['walk'],
      },
    ],
  }
}

function buildHandlers(fixtures: PokemonFixture[]) {
  const byId = new Map<number, PokemonFixture>()
  const byName = new Map<string, PokemonFixture>()
  const byGeneration = new Map<number, PokemonFixture[]>()

  fixtures.forEach((fixture) => {
    byId.set(fixture.id, fixture)
    byName.set(fixture.name, fixture)
    byGeneration.set(fixture.generation, [
      ...(byGeneration.get(fixture.generation) ?? []),
      fixture,
    ])
  })

  return [
    http.get('https://pokeapi.co/api/v2/generation/:generationId', ({ params }) => {
      const generationId = Number(params.generationId)
      const species = (byGeneration.get(generationId) ?? []).map((fixture) => ({
        name: fixture.name,
        url: pokemonSpeciesUrl(fixture.id),
      }))

      return HttpResponse.json({ pokemon_species: species })
    }),

    http.get(
      'https://pokeapi.co/api/v2/pokemon/:pokemonId/encounters',
      ({ params }) => {
        const fixture = byId.get(Number(params.pokemonId))
        if (!fixture) {
          return HttpResponse.json({ message: 'not-found' }, { status: 404 })
        }

        return HttpResponse.json(
          fixture.encounters.map((encounter) => ({
            location_area: { name: encounter.area, url: '' },
            version_details: [
              {
                encounter_details: encounter.methods.map((method) => ({
                  method: { name: method, url: '' },
                })),
              },
            ],
          })),
        )
      },
    ),

    http.get(
      'https://pokeapi.co/api/v2/pokemon/:pokemonIdOrName',
      ({ params }) => {
        const identifier = String(params.pokemonIdOrName)
        const fixture = Number.isNaN(Number(identifier))
          ? byName.get(identifier)
          : byId.get(Number(identifier))

        if (!fixture) {
          return HttpResponse.json({ message: 'not-found' }, { status: 404 })
        }

        return HttpResponse.json({
          id: fixture.id,
          name: fixture.name,
          height: 8,
          weight: 69,
          species: { name: fixture.name, url: pokemonSpeciesUrl(fixture.id) },
          types: fixture.types.map((typeName) => ({
            type: { name: typeName, url: `https://pokeapi.co/api/v2/type/${typeName}/` },
          })),
          abilities: fixture.abilities.map((abilityName) => ({
            ability: { name: abilityName, url: '' },
          })),
          moves: fixture.moves.map((moveName) => ({
            move: { name: moveName, url: '' },
          })),
          location_area_encounters: `https://pokeapi.co/api/v2/pokemon/${fixture.id}/encounters`,
          sprites: {
            other: {
              'official-artwork': {
                front_default: `https://img.local/${fixture.id}.png`,
              },
            },
          },
        })
      },
    ),

    http.get(
      'https://pokeapi.co/api/v2/pokemon-species/:pokemonIdOrName',
      ({ params }) => {
        const identifier = String(params.pokemonIdOrName)
        const fixture = Number.isNaN(Number(identifier))
          ? byName.get(identifier)
          : byId.get(Number(identifier))

        if (!fixture) {
          return HttpResponse.json({ message: 'not-found' }, { status: 404 })
        }

        return HttpResponse.json({
          habitat: fixture.habitat ? { name: fixture.habitat, url: '' } : null,
          capture_rate: fixture.captureRate,
          is_legendary: false,
          is_mythical: false,
          evolution_chain: {
            url: `https://pokeapi.co/api/v2/evolution-chain/${fixture.evolutionChainId}/`,
          },
          flavor_text_entries: [
            ...fixture.lorePt.map((value) => ({
              flavor_text: value,
              language: { name: 'pt-br', url: '' },
            })),
            ...fixture.loreEn.map((value) => ({
              flavor_text: value,
              language: { name: 'en', url: '' },
            })),
          ],
        })
      },
    ),

    http.get('https://pokeapi.co/api/v2/evolution-chain/:chainId', ({ params }) => {
      const fixture = byId.get(Number(params.chainId))
      if (!fixture) {
        return HttpResponse.json({ message: 'not-found' }, { status: 404 })
      }

      const [firstId, secondId, thirdId] = fixture.evolutionLineIds
      const first = firstId ? byId.get(firstId) : undefined
      const second = secondId ? byId.get(secondId) : undefined
      const third = thirdId ? byId.get(thirdId) : undefined

      if (!first) {
        return HttpResponse.json({ message: 'invalid-chain' }, { status: 400 })
      }

      return HttpResponse.json({
        chain: {
          species: { name: first.name, url: pokemonSpeciesUrl(first.id) },
          evolves_to: second
            ? [
                {
                  species: { name: second.name, url: pokemonSpeciesUrl(second.id) },
                  evolves_to: third
                    ? [
                        {
                          species: {
                            name: third.name,
                            url: pokemonSpeciesUrl(third.id),
                          },
                          evolves_to: [],
                        },
                      ]
                    : [],
                },
              ]
            : [],
        },
      })
    }),

    http.get('https://pokeapi.co/api/v2/type/:typeName', ({ params }) => {
      const typeName = String(params.typeName)
      return HttpResponse.json({
        name: typeName,
        sprites: {
          'generation-ix': {
            'scarlet-violet': {
              symbol_icon: `https://img.local/type/${typeName}.png`,
              name_icon: null,
            },
          },
        },
      })
    }),
  ]
}

describe('PokedexPage integration', () => {
  beforeEach(() => {
    clearPokemonApiCaches()

    const bulbasaur = createFixture(1, 'bulbasaur', 1)
    const pikachu = createFixture(25, 'pikachu', 1)
    const chikorita = createFixture(152, 'chikorita', 2)
    bulbasaur.evolutionLineIds = [1, 2]
    chikorita.habitat = null
    chikorita.encounters = []
    chikorita.lorePt = []

    const ivysaur = createFixture(2, 'ivysaur', 1)
    ivysaur.evolutionLineIds = [1, 2]
    ivysaur.evolutionChainId = 1

    server.use(...buildHandlers([bulbasaur, pikachu, chikorita, ivysaur]))
  })

  it('loads catalog and allows search + generation filter', async () => {
    render(
      <MemoryRouter>
        <PokedexPage />
      </MemoryRouter>,
    )

    await screen.findByTestId('pokemon-card-1')

    const searchInput = screen.getByPlaceholderText('Buscar por nome ou numero')
    await userEvent.type(searchInput, 'pika')
    expect(await screen.findByTestId('pokemon-card-25')).toBeVisible()
    expect(screen.queryByTestId('pokemon-card-1')).not.toBeInTheDocument()

    await userEvent.clear(searchInput)
    const generationSelect = screen.getByRole('combobox', { name: /geracao/i })
    await userEvent.selectOptions(generationSelect, '2')

    expect(await screen.findByTestId('pokemon-card-152')).toBeVisible()
    expect(screen.queryByTestId('pokemon-card-25')).not.toBeInTheDocument()
  })

  it('loads more cards when sentinel intersects (infinite scroll)', async () => {
    const fixtures = Array.from({ length: 90 }, (_, index) =>
      createFixture(index + 1, `pokemon-${index + 1}`, 1),
    )
    server.use(...buildHandlers(fixtures))

    render(
      <MemoryRouter>
        <PokedexPage />
      </MemoryRouter>,
    )

    await screen.findByTestId('pokemon-card-1')
    expect(screen.queryByTestId('pokemon-card-70')).not.toBeInTheDocument()

    act(() => {
      window.__triggerInfiniteIntersection(true)
      window.__triggerInfiniteIntersection(true)
      window.__triggerInfiniteIntersection(true)
    })

    await waitFor(() => {
      expect(screen.getByTestId('pokemon-card-70')).toBeVisible()
    })
  })

  it('shows hover preview and opens drawer with fallback sections', async () => {
    const chikorita = createFixture(152, 'chikorita', 2)
    chikorita.habitat = null
    chikorita.encounters = []
    chikorita.lorePt = []
    chikorita.loreEn = [
      'Chikorita can be found in grassy fields.',
      'Chikorita is calm and friendly.',
      'Legend says Chikorita senses weather changes.',
    ]
    server.use(...buildHandlers([chikorita]))

    render(
      <MemoryRouter>
        <PokedexPage />
      </MemoryRouter>,
    )

    const card = await screen.findByTestId('pokemon-card-152')
    await userEvent.hover(card)

    const popup = await screen.findByTestId('hover-popup')
    expect(popup).toHaveTextContent('Chikorita')

    await userEvent.click(card)
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toBeVisible()
    expect(dialog).toHaveTextContent('Habitat nao disponivel.')
    expect(dialog).toHaveTextContent('Sem registros de encontro.')
  })

  it('shows catalog error and recovers with retry', async () => {
    let shouldFail = true
    const baseHandlers = buildHandlers([createFixture(1, 'bulbasaur', 1)])

    server.use(
      http.get('https://pokeapi.co/api/v2/generation/:generationId', () => {
        if (shouldFail) {
          return HttpResponse.json({ message: 'fail' }, { status: 500 })
        }
        return HttpResponse.json({
          pokemon_species: [{ name: 'bulbasaur', url: pokemonSpeciesUrl(1) }],
        })
      }),
      ...baseHandlers.slice(1),
    )

    render(
      <MemoryRouter>
        <PokedexPage />
      </MemoryRouter>,
    )

    expect(await screen.findByText(/Falha ao buscar/i)).toBeVisible()
    shouldFail = false
    await userEvent.click(screen.getByRole('button', { name: /Tentar novamente/i }))

    expect(await screen.findByTestId('pokemon-card-1')).toBeVisible()
  })
})

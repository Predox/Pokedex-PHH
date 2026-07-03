import type {
  BattleMove,
  BattlePokemonSeed,
  TypeDamageRelations,
} from '../types/battle'
import { classifyMoveTier } from './battleEngine'
import type { InventoryItemId, ItemCatalogEntry } from '../types/game'
import type {
  CaptureDifficulty,
  EncounterLocation,
  EvolutionChainNode,
  EvolutionRequirement,
  LearnableLevelMove,
  PokemonCatalogItem,
  PokemonClass,
  PokemonBaseStats,
  PokemonDetail,
  PokemonAssetPack,
  PokemonMegaCandidate,
  PokemonTransformOption,
  PokemonLoreSections,
  PokemonPreview,
  PokemonTypeIcon,
  PokemonStrength,
  PokemonWeakness,
} from '../types/pokemon'

const POKE_API_BASE = 'https://pokeapi.co/api/v2'
const REQUEST_TIMEOUT_MS = 12_000
const REQUEST_RETRY_COUNT = 1
const GENERATION_IDS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const

const inFlightCache = new Map<string, Promise<unknown>>()
const valueCache = new Map<string, unknown>()
const pokemonDetailCache = new Map<number, PokemonDetail>()
const pokemonPreviewCache = new Map<number, PokemonPreview>()
const pokemonPrimaryTypeCache = new Map<number, string>()
const pokemonClassCache = new Map<number, PokemonClass>()
const pokemonBattleSeedCache = new Map<number, BattlePokemonSeed>()
const pokemonAssetPackCache = new Map<number, PokemonAssetPack>()
const pokemonMegaOptionsCache = new Map<number, PokemonTransformOption[]>()
const pokemonLearnsetCache = new Map<number, LearnableLevelMove[]>()
const moveDetailCache = new Map<string, BattleMove>()
const typeDamageRelationsCache = new Map<string, TypeDamageRelations>()
const typePokemonNamesCache = new Map<string, Set<string>>()
const itemCatalogEntryCache = new Map<string, ItemCatalogEntry>()
const pokeballCatalogCache = new Map<string, ItemCatalogEntry[]>()
const textTranslationCache = new Map<string, string>()
const isTestEnvironment = import.meta.env.MODE === 'test'
const LEARNSET_VERSION_GROUP_PRIORITY = ['scarlet-violet', 'sword-shield'] as const
const POKEBALL_CATEGORY_URLS = [
  '/item-category/34',
  '/item-category/33',
  '/item-category/39',
] as const

interface NamedApiResource {
  name: string
  url: string
}

interface GenerationResponse {
  pokemon_species: NamedApiResource[]
}

interface PokemonResponse {
  id: number
  name: string
  height: number
  weight: number
  species: NamedApiResource
  types: Array<{ type: NamedApiResource }>
  abilities: Array<{ ability: NamedApiResource }>
  moves: Array<{
    move: NamedApiResource
    version_group_details: Array<{
      level_learned_at: number
      move_learn_method: NamedApiResource
      order: number | null
      version_group: NamedApiResource
    }>
  }>
  location_area_encounters: string
  cries?: {
    latest: string | null
    legacy: string | null
  }
  stats?: Array<{
    base_stat: number
    stat: NamedApiResource
  }>
  sprites: {
    back_default?: string | null
    front_default?: string | null
    front_shiny?: string | null
    back_shiny?: string | null
    versions?: {
      'generation-v'?: {
        'black-white'?: {
          animated?: {
            back_default?: string | null
            front_default?: string | null
          }
          back_default?: string | null
          front_default?: string | null
        }
      }
    }
    other?: {
      showdown?: {
        front_default?: string | null
        back_default?: string | null
        front_shiny?: string | null
        back_shiny?: string | null
      }
      home?: {
        front_default?: string | null
      }
      dream_world?: {
        front_default?: string | null
      }
      'official-artwork'?: {
        front_default: string | null
        front_shiny?: string | null
      }
    }
  }
}

interface FlavorTextEntry {
  flavor_text: string
  language: NamedApiResource
}

interface PokemonSpeciesResponse {
  habitat: NamedApiResource | null
  capture_rate: number
  is_legendary: boolean
  is_mythical: boolean
  evolution_chain: { url: string }
  varieties: Array<{
    is_default: boolean
    pokemon: NamedApiResource
  }>
  flavor_text_entries: FlavorTextEntry[]
}

interface EvolutionChainResponse {
  chain: EvolutionChainLink
}

interface EvolutionChainLink {
  species: NamedApiResource
  evolution_details?: EvolutionDetailResponse[]
  evolves_to: EvolutionChainLink[]
}

interface EvolutionDetailResponse {
  gender: number | null
  held_item: NamedApiResource | null
  item: NamedApiResource | null
  known_move: NamedApiResource | null
  known_move_type: NamedApiResource | null
  location: NamedApiResource | null
  min_affection: number | null
  min_beauty: number | null
  min_happiness: number | null
  min_level: number | null
  needs_overworld_rain: boolean
  party_species: NamedApiResource | null
  party_type: NamedApiResource | null
  time_of_day: string
  trade_species: NamedApiResource | null
  trigger: NamedApiResource | null
  turn_upside_down: boolean
}

interface EncounterResponse {
  location_area: NamedApiResource
  version_details: Array<{
    encounter_details: Array<{
      method: NamedApiResource
    }>
  }>
}

interface TypeResponse {
  name: string
  pokemon?: Array<{
    pokemon: NamedApiResource
  }>
  damage_relations?: {
    double_damage_from?: NamedApiResource[]
    half_damage_from?: NamedApiResource[]
    no_damage_from?: NamedApiResource[]
    double_damage_to?: NamedApiResource[]
    half_damage_to?: NamedApiResource[]
    no_damage_to?: NamedApiResource[]
  }
  sprites?: {
    'generation-ix'?: {
      'scarlet-violet'?: {
        symbol_icon: string | null
        name_icon: string | null
      }
    }
    'generation-viii'?: {
      'sword-shield'?: {
        symbol_icon: string | null
        name_icon: string | null
      }
    }
    'generation-vii'?: {
      'lets-go-pikachu-lets-go-eevee'?: {
        symbol_icon: string | null
        name_icon: string | null
      }
    }
  }
}

interface MoveResponse {
  id: number
  name: string
  power: number | null
  accuracy: number | null
  pp: number | null
  type: NamedApiResource
  damage_class: NamedApiResource | null
}

interface ItemResponse {
  id: number
  name: string
  category: NamedApiResource
  names: Array<{
    language: NamedApiResource
    name: string
  }>
  sprites: {
    default: string | null
  }
  effect_entries: Array<{
    effect: string
    short_effect: string
    language: NamedApiResource
  }>
  flavor_text_entries: Array<{
    text: string
    language: NamedApiResource
    version_group: NamedApiResource
  }>
}

interface ItemCategoryResponse {
  items: NamedApiResource[]
}

class PokeApiError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PokeApiError'
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

function toApiUrl(pathOrUrl: string): string {
  if (pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://')) {
    return pathOrUrl
  }

  if (pathOrUrl.startsWith('/')) {
    return `${POKE_API_BASE}${pathOrUrl}`
  }

  return `${POKE_API_BASE}/${pathOrUrl}`
}

async function cachedRequest<T>(
  cacheKey: string,
  loader: () => Promise<T>,
): Promise<T> {
  if (valueCache.has(cacheKey)) {
    return valueCache.get(cacheKey) as T
  }

  const pending = inFlightCache.get(cacheKey)
  if (pending) {
    return pending as Promise<T>
  }

  const createdPromise = loader()
    .then((value) => {
      valueCache.set(cacheKey, value)
      inFlightCache.delete(cacheKey)
      return value
    })
    .catch((error: unknown) => {
      inFlightCache.delete(cacheKey)
      throw error
    })

  inFlightCache.set(cacheKey, createdPromise as Promise<unknown>)

  return createdPromise
}

async function fetchJson<T>(pathOrUrl: string): Promise<T> {
  const url = toApiUrl(pathOrUrl)
  return cachedRequest(url, async () => {
    let lastError: unknown = null

    for (let attempt = 0; attempt <= REQUEST_RETRY_COUNT; attempt += 1) {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

      try {
        const response = await fetch(url, { signal: controller.signal })
        if (!response.ok) {
          throw new PokeApiError(
            `Falha ao buscar ${url}. HTTP ${response.status}.`,
          )
        }

        return (await response.json()) as T
      } catch (error) {
        lastError = error
        if (attempt < REQUEST_RETRY_COUNT) {
          await wait(250 * (attempt + 1))
        }
      } finally {
        clearTimeout(timeout)
      }
    }

    throw new PokeApiError(
      lastError instanceof Error
        ? `Erro ao buscar dados da PokeAPI: ${lastError.message}`
        : 'Erro desconhecido ao buscar dados da PokeAPI.',
    )
  })
}

export function parseIdFromResourceUrl(url: string): number {
  const matched = url.match(/\/(\d+)\/?$/)
  if (!matched) {
    throw new PokeApiError(`Nao foi possivel extrair id da url: ${url}`)
  }

  return Number(matched[1])
}

export function toDisplayName(rawName: string): string {
  return rawName
    .replace(/-/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

function getLocalizedItemName(dto: ItemResponse): string {
  return (
    dto.names.find((entry) => entry.language.name === 'en')?.name ??
    toDisplayName(dto.name)
  )
}

function getEnglishShortEffect(dto: ItemResponse): string | null {
  return (
    dto.effect_entries.find((entry) => entry.language.name === 'en')?.short_effect ??
    null
  )
}

function getEnglishFlavorText(dto: ItemResponse): string | null {
  const found = dto.flavor_text_entries.find((entry) => entry.language.name === 'en')
  if (!found?.text) {
    return null
  }
  return sanitizeFlavorText(found.text)
}

function staticSpriteUrlFromId(id: number): string {
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id}.png`
}

function animatedSpriteUrlFromId(id: number): string {
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-v/black-white/animated/${id}.gif`
}

function preferredCatalogSpriteUrlFromId(id: number): string {
  return id <= 649 ? animatedSpriteUrlFromId(id) : staticSpriteUrlFromId(id)
}

function cryUrlFromId(id: number): string {
  return `https://raw.githubusercontent.com/PokeAPI/cries/main/cries/pokemon/latest/${id}.ogg`
}

function fallbackSpriteFromPokemon(dto: PokemonResponse): string {
  const official = dto.sprites.other?.['official-artwork']?.front_default
  return official ?? staticSpriteUrlFromId(dto.id)
}

function previewSpriteFromPokemon(dto: PokemonResponse): string {
  const animatedSprite =
    dto.sprites.versions?.['generation-v']?.['black-white']?.animated?.front_default
  if (animatedSprite) {
    return animatedSprite
  }
  const defaultSprite = dto.sprites.front_default
  if (defaultSprite) {
    return defaultSprite
  }
  return fallbackSpriteFromPokemon(dto)
}

function mapPokemonToAssetPack(dto: PokemonResponse): PokemonAssetPack {
  return {
    officialArtworkUrl: dto.sprites.other?.['official-artwork']?.front_default ?? null,
    shinyOfficialArtworkUrl:
      dto.sprites.other?.['official-artwork']?.front_shiny ?? null,
    homeSpriteUrl: dto.sprites.other?.home?.front_default ?? null,
    dreamWorldUrl: dto.sprites.other?.dream_world?.front_default ?? null,
    defaultFrontSpriteUrl: dto.sprites.front_default ?? null,
    defaultBackSpriteUrl: dto.sprites.back_default ?? null,
    animatedFrontSpriteUrl:
      dto.sprites.versions?.['generation-v']?.['black-white']?.animated?.front_default ??
      null,
    animatedBackSpriteUrl:
      dto.sprites.versions?.['generation-v']?.['black-white']?.animated?.back_default ??
      null,
    showdownFrontSpriteUrl: dto.sprites.other?.showdown?.front_default ?? null,
    showdownBackSpriteUrl: dto.sprites.other?.showdown?.back_default ?? null,
    showdownFrontShinySpriteUrl: dto.sprites.other?.showdown?.front_shiny ?? null,
    defaultFrontShinySpriteUrl: dto.sprites.front_shiny ?? null,
  }
}

function getMegaTransformLabel(name: string, totalOptions: number): string {
  if (totalOptions <= 1) {
    return 'E'
  }

  if (name.endsWith('-x')) {
    return 'X'
  }
  if (name.endsWith('-y')) {
    return 'Y'
  }

  const suffix = name.split('-').at(-1) ?? 'e'
  return suffix.charAt(0).toUpperCase()
}

function sanitizeFlavorText(text: string): string {
  return text.replace(/[\f\n\r]+/g, ' ').replace(/\s+/g, ' ').trim()
}

function uniqueStrings(values: string[]): string[] {
  return Array.from(new Set(values))
}

async function translateTextToPtBr(text: string): Promise<string> {
  const normalizedText = text.trim()
  if (!normalizedText) {
    return normalizedText
  }

  if (isTestEnvironment) {
    return normalizedText
  }

  if (textTranslationCache.has(normalizedText)) {
    return textTranslationCache.get(normalizedText) as string
  }

  try {
    const translationUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=pt&dt=t&q=${encodeURIComponent(normalizedText)}`
    const response = await fetch(translationUrl)
    if (!response.ok) {
      textTranslationCache.set(normalizedText, normalizedText)
      return normalizedText
    }

    const data = (await response.json()) as unknown
    if (Array.isArray(data) && Array.isArray(data[0])) {
      const translated = (data[0] as unknown[])
        .map((segment) =>
          Array.isArray(segment) && typeof segment[0] === 'string'
            ? segment[0]
            : '',
        )
        .join('')
        .trim()
      const finalText = translated || normalizedText
      textTranslationCache.set(normalizedText, finalText)
      return finalText
    }
  } catch {
    // Fallback para texto original quando serviço externo falha.
  }

  textTranslationCache.set(normalizedText, normalizedText)
  return normalizedText
}

async function translateListToPtBr(values: string[]): Promise<string[]> {
  return Promise.all(values.map((value) => translateTextToPtBr(value)))
}

function classifyTextKind(text: string): 'habits' | 'behaviors' | 'legends' {
  const lowered = text.toLowerCase()

  const legendKeywords = [
    'lenda',
    'mito',
    'rumor',
    'lendario',
    'myth',
    'legend',
    'rumored',
    'ancient',
  ]
  if (legendKeywords.some((keyword) => lowered.includes(keyword))) {
    return 'legends'
  }

  const behaviorKeywords = [
    'agress',
    'temper',
    'defend',
    'social',
    'comport',
    'ataque',
    'attack',
    'friendly',
    'hostile',
    'pack',
    'group',
  ]
  if (behaviorKeywords.some((keyword) => lowered.includes(keyword))) {
    return 'behaviors'
  }

  return 'habits'
}

export function classifyLoreSections(
  entries: FlavorTextEntry[],
): PokemonLoreSections {
  const ptEntries = entries
    .filter((entry) => entry.language.name === 'pt-br')
    .map((entry) => sanitizeFlavorText(entry.flavor_text))
  const enEntries = entries
    .filter((entry) => entry.language.name === 'en')
    .map((entry) => sanitizeFlavorText(entry.flavor_text))

  const chosenLanguage: 'pt-br' | 'en' = ptEntries.length > 0 ? 'pt-br' : 'en'
  const selected = uniqueStrings(
    (chosenLanguage === 'pt-br' ? ptEntries : enEntries).filter(Boolean),
  )

  const sections: PokemonLoreSections = {
    language: chosenLanguage,
    habits: [],
    behaviors: [],
    legends: [],
  }

  const remaining: string[] = []
  for (const text of selected) {
    const kind = classifyTextKind(text)
    if (sections[kind].length < 3) {
      sections[kind].push(text)
    } else {
      remaining.push(text)
    }
  }

  const targets: Array<keyof Pick<PokemonLoreSections, 'habits' | 'behaviors' | 'legends'>> = [
    'habits',
    'behaviors',
    'legends',
  ]

  for (const target of targets) {
    if (sections[target].length === 0 && remaining.length > 0) {
      const next = remaining.shift()
      if (next) {
        sections[target].push(next)
      }
    }
  }

  return sections
}

export function getCaptureDifficulty(captureRate: number | null): CaptureDifficulty {
  if (captureRate === null || Number.isNaN(captureRate)) {
    return 'Desconhecida'
  }
  if (captureRate >= 200) return 'Muito Facil'
  if (captureRate >= 140) return 'Facil'
  if (captureRate >= 80) return 'Medio'
  if (captureRate >= 40) return 'Dificil'
  return 'Muito Dificil'
}

export function normalizeEncounterName(raw: string): string {
  return raw
    .replace(/-/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

function normalizeEncounterMethod(raw: string): string {
  return raw
    .replace(/-/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

const slugDictionaryPtBr: Record<string, string> = {
  attack: 'Ataque',
  blast: 'Explosao',
  beam: 'Raio',
  bite: 'Mordida',
  bullet: 'Bala',
  claw: 'Garra',
  dance: 'Danca',
  defense: 'Defesa',
  dragon: 'Dragao',
  electric: 'Eletrico',
  fang: 'Presa',
  fire: 'Fogo',
  growl: 'Rosnado',
  guard: 'Guarda',
  kick: 'Chute',
  light: 'Luz',
  mind: 'Mente',
  powder: 'Po',
  punch: 'Soco',
  quick: 'Rapido',
  sand: 'Areia',
  shadow: 'Sombra',
  shock: 'Choque',
  slash: 'Corte',
  sleep: 'Sono',
  steel: 'Aco',
  storm: 'Tempestade',
  strike: 'Golpe',
  tail: 'Cauda',
  thunder: 'Trovao',
  water: 'Agua',
  wind: 'Vento',
}

function localizeSlugToPtBr(slug: string): string {
  return slug
    .split('-')
    .map((token) => {
      const known = slugDictionaryPtBr[token]
      if (known) {
        return known
      }
      return token.charAt(0).toUpperCase() + token.slice(1)
    })
    .join(' ')
}

function pickTypeIconUrl(typeResponse: TypeResponse): string | null {
  const fromGen9 = typeResponse.sprites?.['generation-ix']?.['scarlet-violet']
  if (fromGen9?.symbol_icon) return fromGen9.symbol_icon
  if (fromGen9?.name_icon) return fromGen9.name_icon

  const fromGen8 = typeResponse.sprites?.['generation-viii']?.['sword-shield']
  if (fromGen8?.symbol_icon) return fromGen8.symbol_icon
  if (fromGen8?.name_icon) return fromGen8.name_icon

  const fromGen7 =
    typeResponse.sprites?.['generation-vii']?.['lets-go-pikachu-lets-go-eevee']
  if (fromGen7?.symbol_icon) return fromGen7.symbol_icon
  if (fromGen7?.name_icon) return fromGen7.name_icon

  return null
}

async function fetchTypeIcon(typeName: string): Promise<PokemonTypeIcon> {
  const response = await fetchJson<TypeResponse>(`/type/${typeName}`)
  return {
    type: typeName,
    iconUrl: pickTypeIconUrl(response),
  }
}

export async function getPokemonTypeIcon(typeName: string): Promise<PokemonTypeIcon> {
  return fetchTypeIcon(typeName)
}

function mapTypeDamageRelations(response: TypeResponse): TypeDamageRelations {
  const relations = response.damage_relations
  return {
    doubleDamageTo: (relations?.double_damage_to ?? []).map((item) => item.name),
    halfDamageTo: (relations?.half_damage_to ?? []).map((item) => item.name),
    noDamageTo: (relations?.no_damage_to ?? []).map((item) => item.name),
  }
}

export async function getTypeDamageRelations(
  typeName: string,
): Promise<TypeDamageRelations> {
  const cacheKey = typeName.toLowerCase()
  const cached = typeDamageRelationsCache.get(cacheKey)
  if (cached) {
    return cached
  }

  const response = await fetchJson<TypeResponse>(`/type/${typeName}`)
  const mapped = mapTypeDamageRelations(response)
  typeDamageRelationsCache.set(cacheKey, mapped)
  return mapped
}

export async function getPokemonNamesByType(typeName: string): Promise<Set<string>> {
  const cacheKey = typeName.toLowerCase()
  const cached = typePokemonNamesCache.get(cacheKey)
  if (cached) {
    return cached
  }

  const response = await fetchJson<TypeResponse>(`/type/${cacheKey}`)
  const mapped = new Set(
    (response.pokemon ?? [])
      .map((entry) => entry.pokemon?.name?.toLowerCase() ?? '')
      .filter(Boolean),
  )
  typePokemonNamesCache.set(cacheKey, mapped)
  return mapped
}

function mapMoveResponseToBattleMove(response: MoveResponse): BattleMove {
  const normalizedPower = response.power ?? 0
  return {
    id: response.id,
    name: response.name,
    displayName: toDisplayName(response.name),
    type: response.type.name,
    power: normalizedPower,
    accuracy: response.accuracy ?? 100,
    pp: response.pp ?? 10,
    tier: classifyMoveTier(normalizedPower),
  }
}

export async function getMoveDetail(
  resourceUrlOrName: string,
): Promise<BattleMove> {
  const cacheKey = resourceUrlOrName.toLowerCase()
  const cached = moveDetailCache.get(cacheKey)
  if (cached) {
    return cached
  }

  const response = await fetchJson<MoveResponse>(
    resourceUrlOrName.startsWith('http')
      ? resourceUrlOrName
      : `/move/${resourceUrlOrName}`,
  )
  const mapped = mapMoveResponseToBattleMove(response)
  moveDetailCache.set(cacheKey, mapped)
  moveDetailCache.set(mapped.name, mapped)
  return mapped
}

function buildWeaknessMultiplierMap(typeResponses: TypeResponse[]): Map<string, number> {
  const multiplierByType = new Map<string, number>()

  for (const response of typeResponses) {
    const relations = response.damage_relations
    if (!relations) {
      continue
    }

    for (const attackType of relations.double_damage_from ?? []) {
      const current = multiplierByType.get(attackType.name) ?? 1
      multiplierByType.set(attackType.name, current * 2)
    }

    for (const attackType of relations.half_damage_from ?? []) {
      const current = multiplierByType.get(attackType.name) ?? 1
      multiplierByType.set(attackType.name, current * 0.5)
    }

    for (const attackType of relations.no_damage_from ?? []) {
      multiplierByType.set(attackType.name, 0)
    }
  }

  return multiplierByType
}

async function computePokemonWeaknesses(
  pokemonTypeNames: string[],
): Promise<PokemonWeakness[]> {
  if (pokemonTypeNames.length === 0) {
    return []
  }

  const typeResponses = await Promise.all(
    pokemonTypeNames.map((typeName) => fetchJson<TypeResponse>(`/type/${typeName}`)),
  )

  const multiplierByType = buildWeaknessMultiplierMap(typeResponses)
  const weaknessEntries = Array.from(multiplierByType.entries()).filter(
    ([, multiplier]) => multiplier > 1,
  )

  const weaknessIcons = await Promise.all(
    weaknessEntries.map(async ([type]) => {
      const icon = await fetchTypeIcon(type)
      return { type, iconUrl: icon.iconUrl }
    }),
  )

  const iconByType = new Map(weaknessIcons.map((item) => [item.type, item.iconUrl]))

  return weaknessEntries
    .map(([type, multiplier]) => ({
      type,
      iconUrl: iconByType.get(type) ?? null,
      multiplier,
    }))
    .sort((left, right) => {
      if (right.multiplier !== left.multiplier) {
        return right.multiplier - left.multiplier
      }
      return left.type.localeCompare(right.type)
    })
}

async function computePokemonStrengths(
  pokemonTypeNames: string[],
): Promise<PokemonStrength[]> {
  if (pokemonTypeNames.length === 0) {
    return []
  }

  const typeResponses = await Promise.all(
    pokemonTypeNames.map((typeName) => fetchJson<TypeResponse>(`/type/${typeName}`)),
  )

  const bestMultiplierByTargetType = new Map<string, number>()

  for (const response of typeResponses) {
    const relations = response.damage_relations
    if (!relations) {
      continue
    }

    const localMultiplierByTarget = new Map<string, number>()
    for (const targetType of relations.double_damage_to ?? []) {
      localMultiplierByTarget.set(targetType.name, 2)
    }
    for (const targetType of relations.half_damage_to ?? []) {
      localMultiplierByTarget.set(targetType.name, 0.5)
    }
    for (const targetType of relations.no_damage_to ?? []) {
      localMultiplierByTarget.set(targetType.name, 0)
    }

    localMultiplierByTarget.forEach((multiplier, targetType) => {
      const previousBest = bestMultiplierByTargetType.get(targetType) ?? 1
      bestMultiplierByTargetType.set(targetType, Math.max(previousBest, multiplier))
    })
  }

  const strengthEntries = Array.from(bestMultiplierByTargetType.entries()).filter(
    ([, multiplier]) => multiplier > 1,
  )

  const strengthIcons = await Promise.all(
    strengthEntries.map(async ([type]) => {
      const icon = await fetchTypeIcon(type)
      return { type, iconUrl: icon.iconUrl }
    }),
  )
  const iconByType = new Map(strengthIcons.map((item) => [item.type, item.iconUrl]))

  return strengthEntries
    .map(([type, multiplier]) => ({
      type,
      iconUrl: iconByType.get(type) ?? null,
      multiplier,
    }))
    .sort((left, right) => left.type.localeCompare(right.type))
}

export function parseEvolutionChain(chain: EvolutionChainLink): EvolutionChainNode[] {
  const seen = new Set<number>()
  const ordered: EvolutionChainNode[] = []

  function mapRequirement(
    details: EvolutionDetailResponse | undefined,
  ): EvolutionRequirement | undefined {
    if (!details) {
      return undefined
    }

    const requirement: EvolutionRequirement = {
      trigger: details.trigger?.name ?? null,
      minLevel: details.min_level ?? null,
      itemName: details.item?.name ?? null,
      heldItemName: details.held_item?.name ?? null,
      knownMoveName: details.known_move?.name ?? null,
      knownMoveType: details.known_move_type?.name ?? null,
      locationName: details.location?.name ?? null,
      minHappiness: details.min_happiness ?? null,
      minBeauty: details.min_beauty ?? null,
      minAffection: details.min_affection ?? null,
      gender: details.gender ?? null,
      timeOfDay: details.time_of_day || null,
      needsOverworldRain: Boolean(details.needs_overworld_rain),
      turnUpsideDown: Boolean(details.turn_upside_down),
      partySpeciesId: details.party_species
        ? parseIdFromResourceUrl(details.party_species.url)
        : null,
      partyType: details.party_type?.name ?? null,
      tradeSpeciesId: details.trade_species
        ? parseIdFromResourceUrl(details.trade_species.url)
        : null,
      requiresSpecialCondition: false,
    }

    requirement.requiresSpecialCondition = Boolean(
      (requirement.trigger && requirement.trigger !== 'level-up') ||
        requirement.itemName ||
        requirement.heldItemName ||
        requirement.knownMoveName ||
        requirement.knownMoveType ||
        requirement.locationName ||
        requirement.minHappiness ||
        requirement.minBeauty ||
        requirement.minAffection ||
        requirement.gender !== null ||
        requirement.timeOfDay ||
        requirement.needsOverworldRain ||
        requirement.turnUpsideDown ||
        requirement.partySpeciesId ||
        requirement.partyType ||
        requirement.tradeSpeciesId,
    )

    return requirement
  }

  function walk(node: EvolutionChainLink): void {
    const id = parseIdFromResourceUrl(node.species.url)
    if (!seen.has(id)) {
      seen.add(id)
      ordered.push({
        id,
        name: node.species.name,
        displayName: toDisplayName(node.species.name),
        spriteUrl: preferredCatalogSpriteUrlFromId(id),
        requirement: mapRequirement(node.evolution_details?.[0]),
      })
    }
    node.evolves_to.forEach(walk)
  }

  walk(chain)
  return ordered
}

function getPreferredLevelUpVersionDetail(
  versionDetails: PokemonResponse['moves'][number]['version_group_details'],
):
  | PokemonResponse['moves'][number]['version_group_details'][number]
  | null {
  for (const versionGroup of LEARNSET_VERSION_GROUP_PRIORITY) {
    const candidates = versionDetails.filter(
      (detail) =>
        detail.move_learn_method.name === 'level-up' &&
        detail.version_group.name === versionGroup,
    )
    if (candidates.length === 0) {
      continue
    }

    return candidates.reduce((best, current) => {
      if (!best) {
        return current
      }
      if (current.level_learned_at !== best.level_learned_at) {
        return current.level_learned_at < best.level_learned_at ? current : best
      }
      const bestOrder = best.order ?? Number.MAX_SAFE_INTEGER
      const currentOrder = current.order ?? Number.MAX_SAFE_INTEGER
      return currentOrder < bestOrder ? current : best
    }, candidates[0] ?? null)
  }

  return null
}

function normalizeEncounterLocations(
  encounters: EncounterResponse[],
): EncounterLocation[] {
  return encounters.map((encounter) => {
    const methods = uniqueStrings(
      encounter.version_details.flatMap((versionDetail) =>
        versionDetail.encounter_details.map((detail) =>
          normalizeEncounterMethod(detail.method.name),
        ),
      ),
    )

    return {
      area: normalizeEncounterName(encounter.location_area.name),
      methods: methods.length > 0 ? methods : ['Metodo nao informado'],
    }
  })
}

function toSortedDisplayNames(values: string[]): string[] {
  return uniqueStrings(values.map(toDisplayName)).sort((left, right) =>
    left.localeCompare(right),
  )
}

export async function getAllPokemonCatalog(): Promise<PokemonCatalogItem[]> {
  const generationPayloads = await Promise.all(
    GENERATION_IDS.map((generationId) =>
      fetchJson<GenerationResponse>(`/generation/${generationId}`),
    ),
  )

  const byId = new Map<number, PokemonCatalogItem>()
  generationPayloads.forEach((payload, index) => {
    const generation = index + 1
    payload.pokemon_species.forEach((species) => {
      const id = parseIdFromResourceUrl(species.url)
      if (!byId.has(id)) {
        byId.set(id, {
          id,
          name: species.name,
          displayName: toDisplayName(species.name),
          generation,
          spriteUrl: preferredCatalogSpriteUrlFromId(id),
          cryUrl: cryUrlFromId(id),
        })
      }
    })
  })

  return Array.from(byId.values()).sort((a, b) => a.id - b.id)
}

function mapPokemonToPreview(
  pokemon: PokemonResponse,
  typeIcons: PokemonTypeIcon[],
): PokemonPreview {
  return {
    id: pokemon.id,
    name: pokemon.name,
    displayName: toDisplayName(pokemon.name),
    spriteUrl: previewSpriteFromPokemon(pokemon),
    heightM: Number((pokemon.height / 10).toFixed(1)),
    weightKg: Number((pokemon.weight / 10).toFixed(1)),
    baseStats: extractBaseStats(pokemon.stats),
    types: typeIcons,
  }
}

function extractBaseStats(
  stats: PokemonResponse['stats'] | undefined,
): PokemonBaseStats {
  const statMap = new Map(
    (stats ?? []).map((entry) => [entry.stat.name, entry.base_stat]),
  )
  return {
    hp: statMap.get('hp') ?? 0,
    attack: statMap.get('attack') ?? 0,
    defense: statMap.get('defense') ?? 0,
    specialAttack: statMap.get('special-attack') ?? 0,
    specialDefense: statMap.get('special-defense') ?? 0,
    speed: statMap.get('speed') ?? 0,
  }
}

export async function getPokemonPreview(
  idOrName: number | string,
): Promise<PokemonPreview> {
  if (typeof idOrName === 'number') {
    const cachedById = pokemonPreviewCache.get(idOrName)
    if (cachedById) {
      return cachedById
    }
  }

  const pokemon = await fetchJson<PokemonResponse>(`/pokemon/${idOrName}`)
  const cached = pokemonPreviewCache.get(pokemon.id)
  if (cached) {
    return cached
  }

  const typeIcons = await Promise.all(
    pokemon.types.map(({ type }) => fetchTypeIcon(type.name)),
  )
  const preview = mapPokemonToPreview(pokemon, typeIcons)
  pokemonPreviewCache.set(preview.id, preview)
  return preview
}

export async function getPokemonPrimaryType(
  idOrName: number | string,
): Promise<string> {
  const pokemon = await fetchJson<PokemonResponse>(`/pokemon/${idOrName}`)
  const cached = pokemonPrimaryTypeCache.get(pokemon.id)
  if (cached) {
    return cached
  }

  const primaryType = pokemon.types[0]?.type.name ?? 'normal'
  pokemonPrimaryTypeCache.set(pokemon.id, primaryType)
  return primaryType
}

export async function getPokemonClass(
  idOrName: number | string,
): Promise<PokemonClass> {
  const pokemon = await fetchJson<PokemonResponse>(`/pokemon/${idOrName}`)
  const cached = pokemonClassCache.get(pokemon.id)
  if (cached) {
    return cached
  }

  const species = await fetchJson<PokemonSpeciesResponse>(pokemon.species.url)
  const pokemonClass: PokemonClass = species.is_mythical
    ? 'Mitico'
    : species.is_legendary
      ? 'Lendario'
      : 'Comum'

  pokemonClassCache.set(pokemon.id, pokemonClass)
  return pokemonClass
}

export async function getPokemonMegaTransformOptions(
  speciesId: number,
): Promise<PokemonTransformOption[]> {
  const cached = pokemonMegaOptionsCache.get(speciesId)
  if (cached) {
    return cached
  }

  const species = await fetchJson<PokemonSpeciesResponse>(`/pokemon-species/${speciesId}`)
  const megaVarieties = species.varieties.filter(
    (entry) => !entry.is_default && entry.pokemon.name.includes('-mega'),
  )

  if (megaVarieties.length === 0) {
    pokemonMegaOptionsCache.set(speciesId, [])
    return []
  }

  const options = await Promise.all(
    megaVarieties.map(async (entry) => {
      const pokemon = await fetchJson<PokemonResponse>(entry.pokemon.url)
      const typeIcons = await Promise.all(
        pokemon.types.map(({ type }) => fetchTypeIcon(type.name)),
      )
      const assetPack = mapPokemonToAssetPack(pokemon)

      return {
        id: pokemon.id,
        name: pokemon.name,
        displayName: toDisplayName(pokemon.name),
        label: getMegaTransformLabel(pokemon.name, megaVarieties.length),
        spriteUrl:
          assetPack.showdownFrontSpriteUrl ??
          assetPack.animatedFrontSpriteUrl ??
          assetPack.defaultFrontSpriteUrl ??
          assetPack.officialArtworkUrl ??
          fallbackSpriteFromPokemon(pokemon),
        fallbackSpriteUrl:
          assetPack.defaultFrontSpriteUrl ??
          assetPack.officialArtworkUrl ??
          fallbackSpriteFromPokemon(pokemon),
        shinySpriteUrl:
          assetPack.showdownFrontShinySpriteUrl ??
          assetPack.defaultFrontShinySpriteUrl ??
          assetPack.shinyOfficialArtworkUrl,
        shinyFallbackSpriteUrl:
          assetPack.defaultFrontShinySpriteUrl ??
          assetPack.shinyOfficialArtworkUrl ??
          assetPack.defaultFrontSpriteUrl ??
          assetPack.officialArtworkUrl ??
          fallbackSpriteFromPokemon(pokemon),
        types: typeIcons,
        baseStats: extractBaseStats(pokemon.stats),
      } satisfies PokemonTransformOption
    }),
  )

  pokemonMegaOptionsCache.set(speciesId, options)
  return options
}

export async function getMegaPokemonCandidatesByType(
  typeName: string,
): Promise<PokemonMegaCandidate[]> {
  const pokemonNames = Array.from(await getPokemonNamesByType(typeName))
  const megaNames = pokemonNames.filter((name) => name.includes('-mega'))

  const candidates = await Promise.all(
    megaNames.map(async (name) => {
      const pokemon = await fetchJson<PokemonResponse>(`/pokemon/${name}`)
      const speciesId = parseIdFromResourceUrl(pokemon.species.url)
      const assetPack = mapPokemonToAssetPack(pokemon)

      return {
        id: pokemon.id,
        name: pokemon.name,
        displayName: toDisplayName(pokemon.name),
        speciesId,
        speciesName: pokemon.species.name,
        speciesDisplayName: toDisplayName(pokemon.species.name),
        spriteUrl:
          assetPack.showdownFrontSpriteUrl ??
          assetPack.animatedFrontSpriteUrl ??
          assetPack.defaultFrontSpriteUrl ??
          assetPack.officialArtworkUrl ??
          fallbackSpriteFromPokemon(pokemon),
      } satisfies PokemonMegaCandidate
    }),
  )

  return candidates.sort((left, right) => left.displayName.localeCompare(right.displayName))
}

export async function getPokemonAssetPack(
  idOrName: number | string,
): Promise<PokemonAssetPack> {
  if (typeof idOrName === 'number') {
    const cachedById = pokemonAssetPackCache.get(idOrName)
    if (cachedById) {
      return cachedById
    }
  }

  const pokemon = await fetchJson<PokemonResponse>(`/pokemon/${idOrName}`)
  const cached = pokemonAssetPackCache.get(pokemon.id)
  if (cached) {
    return cached
  }

  const assetPack = mapPokemonToAssetPack(pokemon)
  pokemonAssetPackCache.set(pokemon.id, assetPack)
  return assetPack
}

export async function getPokemonLevelUpLearnset(
  idOrName: number | string,
): Promise<LearnableLevelMove[]> {
  const pokemon = await fetchJson<PokemonResponse>(`/pokemon/${idOrName}`)
  const cached = pokemonLearnsetCache.get(pokemon.id)
  if (cached) {
    return cached
  }

  const levelMoves = await Promise.all(
    pokemon.moves.map(async (entry) => {
      const chosenVersion = getPreferredLevelUpVersionDetail(entry.version_group_details)
      if (!chosenVersion) {
        return null
      }

      const move = await getMoveDetail(entry.move.url)
      if (move.power <= 0) {
        return null
      }

      return {
        id: move.id,
        name: move.name,
        displayName: move.displayName,
        url: entry.move.url,
        level: Math.max(1, chosenVersion.level_learned_at),
        versionGroup: chosenVersion.version_group.name,
      } satisfies LearnableLevelMove
    }),
  )

  const deduped = new Map<number, LearnableLevelMove>()
  levelMoves.forEach((move) => {
    if (!move) {
      return
    }
    const current = deduped.get(move.id)
    if (!current || move.level < current.level) {
      deduped.set(move.id, move)
    }
  })

  const learnset = Array.from(deduped.values()).sort((left, right) => {
    if (left.level !== right.level) {
      return left.level - right.level
    }
    return left.displayName.localeCompare(right.displayName)
  })
  pokemonLearnsetCache.set(pokemon.id, learnset)
  return learnset
}

async function getItemCatalogEntryFromResource(resource: NamedApiResource): Promise<ItemCatalogEntry> {
  const cached = itemCatalogEntryCache.get(resource.name)
  if (cached) {
    return cached
  }

  const response = await fetchJson<ItemResponse>(resource.url)
  const mapped: ItemCatalogEntry = {
    id: response.name as InventoryItemId,
    displayName: getLocalizedItemName(response),
    spriteUrl: response.sprites.default ?? null,
    category: response.category.name,
    shortEffect: getEnglishShortEffect(response),
    flavorText: getEnglishFlavorText(response),
  }

  itemCatalogEntryCache.set(resource.name, mapped)
  return mapped
}

export async function getItemCatalogEntry(
  itemId: InventoryItemId | string,
): Promise<ItemCatalogEntry> {
  const cached = itemCatalogEntryCache.get(itemId)
  if (cached) {
    return cached
  }
  return getItemCatalogEntryFromResource({
    name: itemId,
    url: `/item/${itemId}`,
  })
}

export async function getPokeballCatalog(): Promise<ItemCatalogEntry[]> {
  const cacheKey = 'pokeball-catalog'
  const cached = pokeballCatalogCache.get(cacheKey)
  if (cached) {
    return cached
  }

  const categoryPayloads = await Promise.all(
    POKEBALL_CATEGORY_URLS.map((url) => fetchJson<ItemCategoryResponse>(url)),
  )

  const resources = categoryPayloads.flatMap((payload) => payload.items)
  const items = await Promise.all(
    resources.map((resource) => getItemCatalogEntryFromResource(resource)),
  )
  pokeballCatalogCache.set(cacheKey, items)
  return pokeballCatalogCache.get(cacheKey) ?? []
}

export async function getPokemonBattleSeed(
  idOrName: number | string,
): Promise<BattlePokemonSeed> {
  const pokemon = await fetchJson<PokemonResponse>(`/pokemon/${idOrName}`)
  const cached = pokemonBattleSeedCache.get(pokemon.id)
  if (cached) {
    return cached
  }

  const seed: BattlePokemonSeed = {
    id: pokemon.id,
    name: pokemon.name,
    displayName: toDisplayName(pokemon.name),
    spriteUrl: previewSpriteFromPokemon(pokemon),
    cryUrl: pokemon.cries?.latest ?? pokemon.cries?.legacy ?? cryUrlFromId(pokemon.id),
    types: pokemon.types.map((entry) => entry.type.name),
    weightKg: Number((pokemon.weight / 10).toFixed(1)),
    baseStats: extractBaseStats(pokemon.stats),
    moveResources: pokemon.moves.map((entry) => ({
      name: entry.move.name,
      url: entry.move.url,
    })),
  }

  pokemonBattleSeedCache.set(seed.id, seed)
  return seed
}

export async function getPokemonDetail(
  idOrName: number | string,
): Promise<PokemonDetail> {
  if (typeof idOrName === 'number') {
    const cachedById = pokemonDetailCache.get(idOrName)
    if (cachedById) {
      return cachedById
    }
  }

  const pokemon = await fetchJson<PokemonResponse>(`/pokemon/${idOrName}`)
  const cached = pokemonDetailCache.get(pokemon.id)
  if (cached) {
    return cached
  }

  const previewPromise = getPokemonPreview(pokemon.id)
  const assetPackPromise = getPokemonAssetPack(pokemon.id)
  const typeNames = pokemon.types.map((entry) => entry.type.name)
  const typeMatchupsPromise = Promise.all([
    computePokemonWeaknesses(typeNames),
    computePokemonStrengths(typeNames),
  ] as const)

  const speciesPromise = fetchJson<PokemonSpeciesResponse>(pokemon.species.url)
  const encountersPromise = fetchJson<EncounterResponse[]>(
    pokemon.location_area_encounters,
  ).catch(() => [])

  const species = await speciesPromise
  const evolutionPromise = fetchJson<EvolutionChainResponse>(
    species.evolution_chain.url,
  )

  const lorePromise = (async (): Promise<PokemonLoreSections> => {
    let lore = classifyLoreSections(species.flavor_text_entries)
    if (lore.language === 'en') {
      const [habits, behaviors, legends] = await Promise.all([
        translateListToPtBr(lore.habits),
        translateListToPtBr(lore.behaviors),
        translateListToPtBr(lore.legends),
      ])
      lore = {
        language: 'pt-br',
        habits,
        behaviors,
        legends,
      }
    }
    return lore
  })()

  const localizedEncountersPromise = encountersPromise.then((encounters) =>
    Promise.all(
      normalizeEncounterLocations(encounters).map(async (location) => ({
        area: await translateTextToPtBr(location.area),
        methods: await translateListToPtBr(location.methods),
      })),
    ),
  )

  const habitatLabelPromise = species.habitat
    ? translateTextToPtBr(toDisplayName(species.habitat.name))
    : Promise.resolve(null)

  const [
    evolution,
    preview,
    assetPack,
    [weaknesses, strengths],
    lore,
    localizedEncounters,
    habitatLabel,
  ] = await Promise.all([
    evolutionPromise,
    previewPromise,
    assetPackPromise,
    typeMatchupsPromise,
    lorePromise,
    localizedEncountersPromise,
    habitatLabelPromise,
  ] as const)

  const detail: PokemonDetail = {
    id: pokemon.id,
    name: pokemon.name,
    displayName: toDisplayName(pokemon.name),
    heightM: preview.heightM,
    weightKg: preview.weightKg,
    spriteUrl: preview.spriteUrl,
    baseStats: preview.baseStats,
    types: preview.types,
    weaknesses,
    strengths,
    abilities: toSortedDisplayNames(
      pokemon.abilities.map((it) => localizeSlugToPtBr(it.ability.name)),
    ),
    moves: toSortedDisplayNames(
      pokemon.moves.map((it) => localizeSlugToPtBr(it.move.name)),
    ),
    habitat: habitatLabel,
    lore,
    evolutionLine: parseEvolutionChain(evolution.chain),
    captureRate: Number.isFinite(species.capture_rate)
      ? species.capture_rate
      : null,
    captureDifficulty: getCaptureDifficulty(species.capture_rate ?? null),
    encounterLocations: localizedEncounters,
    isLegendary: species.is_legendary,
    isMythical: species.is_mythical,
    assetPack,
  }

  pokemonDetailCache.set(detail.id, detail)
  return detail
}

export async function prefetchPokemonDetails(
  catalogItems: PokemonCatalogItem[],
  batchSize = 6,
): Promise<void> {
  const firstBatch = catalogItems.slice(0, batchSize)
  await Promise.allSettled(firstBatch.map((item) => getPokemonDetail(item.id)))
}

export function clearPokemonApiCaches(): void {
  inFlightCache.clear()
  valueCache.clear()
  pokemonDetailCache.clear()
  pokemonPreviewCache.clear()
  pokemonPrimaryTypeCache.clear()
  pokemonClassCache.clear()
  pokemonBattleSeedCache.clear()
  pokemonAssetPackCache.clear()
  pokemonLearnsetCache.clear()
  moveDetailCache.clear()
  typeDamageRelationsCache.clear()
  typePokemonNamesCache.clear()
  itemCatalogEntryCache.clear()
  pokeballCatalogCache.clear()
  textTranslationCache.clear()
}

export interface PokemonCatalogItem {
  id: number
  name: string
  displayName: string
  generation: number
  spriteUrl: string
  cryUrl: string
}

export interface PokemonTypeIcon {
  type: string
  iconUrl: string | null
}

export interface PokemonBaseStats {
  hp: number
  attack: number
  defense: number
  specialAttack: number
  specialDefense: number
  speed: number
}

export interface PokemonProgress {
  level: number
  xp: number
  battles: number
  wins: number
  losses: number
  draws: number
}

export interface PokemonWeakness {
  type: string
  iconUrl: string | null
  multiplier: number
}

export interface PokemonStrength {
  type: string
  iconUrl: string | null
  multiplier: number
}

export interface PokemonPreview {
  id: number
  name: string
  displayName: string
  spriteUrl: string
  heightM: number
  weightKg: number
  baseStats: PokemonBaseStats
  types: PokemonTypeIcon[]
}

export interface PokemonLoreSections {
  language: 'pt-br' | 'en'
  habits: string[]
  behaviors: string[]
  legends: string[]
}

export interface EvolutionRequirement {
  trigger: string | null
  minLevel: number | null
  itemName: string | null
  heldItemName: string | null
  knownMoveName: string | null
  knownMoveType: string | null
  locationName: string | null
  minHappiness: number | null
  minBeauty: number | null
  minAffection: number | null
  gender: number | null
  timeOfDay: string | null
  needsOverworldRain: boolean
  turnUpsideDown: boolean
  partySpeciesId: number | null
  partyType: string | null
  tradeSpeciesId: number | null
  requiresSpecialCondition: boolean
}

export interface EvolutionChainNode {
  id: number
  name: string
  displayName: string
  spriteUrl: string
  requirement?: EvolutionRequirement
}

export interface EncounterLocation {
  area: string
  methods: string[]
}

export type CaptureDifficulty =
  | 'Muito Facil'
  | 'Facil'
  | 'Medio'
  | 'Dificil'
  | 'Muito Dificil'
  | 'Desconhecida'

export type PokemonClass = 'Comum' | 'Lendario' | 'Mitico'

export interface PokemonAssetPack {
  officialArtworkUrl: string | null
  homeSpriteUrl: string | null
  dreamWorldUrl: string | null
  defaultFrontSpriteUrl: string | null
  defaultBackSpriteUrl: string | null
  animatedFrontSpriteUrl: string | null
  animatedBackSpriteUrl: string | null
  showdownFrontSpriteUrl: string | null
  showdownBackSpriteUrl: string | null
  showdownFrontShinySpriteUrl: string | null
  defaultFrontShinySpriteUrl: string | null
  shinyOfficialArtworkUrl: string | null
}

export interface PokemonTransformOption {
  id: number
  name: string
  displayName: string
  label: string
  spriteUrl: string
  fallbackSpriteUrl: string
  shinySpriteUrl: string | null
  shinyFallbackSpriteUrl: string | null
  types: PokemonTypeIcon[]
  baseStats: PokemonBaseStats
}

export interface PokemonMegaCandidate {
  id: number
  name: string
  displayName: string
  speciesId: number
  speciesName: string
  speciesDisplayName: string
  spriteUrl: string
}

export interface LearnableLevelMove {
  id: number
  name: string
  displayName: string
  url: string
  level: number
  versionGroup: string
}

export interface PokemonDetail {
  id: number
  name: string
  displayName: string
  heightM: number
  weightKg: number
  spriteUrl: string
  baseStats: PokemonBaseStats
  types: PokemonTypeIcon[]
  weaknesses: PokemonWeakness[]
  strengths: PokemonStrength[]
  abilities: string[]
  moves: string[]
  habitat: string | null
  lore: PokemonLoreSections
  evolutionLine: EvolutionChainNode[]
  captureRate: number | null
  captureDifficulty: CaptureDifficulty
  encounterLocations: EncounterLocation[]
  isLegendary: boolean
  isMythical: boolean
  assetPack?: PokemonAssetPack
}

import { getAccumulatedXp } from './battleProgress'
import type { BattleMove } from '../types/battle'
import {
  BALL_ITEM_IDS,
  BERRY_ITEM_IDS,
  BOX_LIMIT,
  DAILY_ENCOUNTER_LIMIT,
  INVENTORY_ITEM_IDS,
  SUPPORT_ITEM_IDS,
  TEAM_LIMIT,
  type AbsoluteSaveData,
  type ActiveMegaForm,
  type CampaignPokemonInstance,
  type CampaignProgressState,
  type DailyEncounterState,
  type InventoryItemId,
  type InventoryState,
  type SpeciesDexEntry,
} from '../types/game'

const STORAGE_KEY = 'pokedex-phh:absolute-save:v2'

function canUseStorage(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
}

export function getTodayDateKey(date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

function sanitizeMove(raw: Partial<BattleMove> | null | undefined): BattleMove | null {
  if (!raw || !Number.isFinite(raw.id)) {
    return null
  }

  return {
    id: Math.max(1, Math.floor(raw.id ?? 1)),
    name: String(raw.name ?? ''),
    displayName: String(raw.displayName ?? raw.name ?? ''),
    type: String(raw.type ?? 'normal'),
    power: Math.max(0, Math.floor(raw.power ?? 0)),
    accuracy: clamp(Math.floor(raw.accuracy ?? 100), 1, 100),
    pp: Math.max(1, Math.floor(raw.pp ?? 1)),
    tier:
      raw.tier === 'forte' || raw.tier === 'medio' || raw.tier === 'fraco'
        ? raw.tier
        : 'fraco',
  }
}

function sanitizeMoveSet(raw: unknown): BattleMove[] {
  if (!Array.isArray(raw)) {
    return []
  }
  const deduped = new Map<number, BattleMove>()
  raw.forEach((entry) => {
    const move = sanitizeMove(entry as Partial<BattleMove>)
    if (!move) {
      return
    }
    if (!deduped.has(move.id)) {
      deduped.set(move.id, move)
    }
  })
  return Array.from(deduped.values()).slice(0, 4)
}

function sanitizeBlockedMoveIds(raw: unknown): number[] {
  if (!Array.isArray(raw)) {
    return []
  }
  return Array.from(
    new Set(
      raw
        .map((value) => Number(value))
        .filter((value) => Number.isFinite(value) && value > 0)
        .map((value) => Math.floor(value)),
    ),
  )
}

function sanitizeMegaEnergy(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object') {
    return {}
  }

  const energy: Record<string, number> = {}
  Object.entries(raw as Record<string, unknown>).forEach(([key, value]) => {
    const speciesId = Math.max(1, Math.floor(Number(key)))
    const amount = Math.max(0, Math.floor(Number(value)))
    if (Number.isFinite(speciesId) && Number.isFinite(amount) && amount > 0) {
      energy[String(speciesId)] = amount
    }
  })
  return energy
}

function sanitizeActiveMegaForm(raw: unknown): ActiveMegaForm | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }

  const entry = raw as Partial<ActiveMegaForm>
  const id = Math.max(1, Math.floor(Number(entry.id)))
  if (!Number.isFinite(id) || typeof entry.name !== 'string' || !entry.name) {
    return null
  }

  return {
    id,
    name: entry.name,
    displayName: String(entry.displayName ?? entry.name),
    spriteUrl: String(entry.spriteUrl ?? ''),
  }
}

function buildDefaultInventory(): InventoryState {
  const inventory = Object.fromEntries(
    INVENTORY_ITEM_IDS.map((itemId) => [itemId, 0]),
  ) as InventoryState

  inventory['poke-ball'] = 10
  inventory['great-ball'] = 7
  inventory['ultra-ball'] = 5
  inventory['razz-berry'] = 3
  inventory['nanab-berry'] = 3
  inventory['pinap-berry'] = 2

  return inventory
}

function sanitizeInventory(raw: Partial<Record<InventoryItemId, number>> | null | undefined): InventoryState {
  const fallback = buildDefaultInventory()
  const next = { ...fallback }
  if (!raw) {
    return next
  }

  INVENTORY_ITEM_IDS.forEach((itemId) => {
    next[itemId] = Math.max(0, Math.floor(raw[itemId] ?? next[itemId] ?? 0))
  })

  return next
}

function getDefaultCampaignProgress(): CampaignProgressState {
  return {
    currentGymIndex: 0,
    badges: 0,
    clearedGymIds: [],
    totalBattles: 0,
    totalWins: 0,
    totalTrainingBattles: 0,
    totalGymBattles: 0,
  }
}

function sanitizeCampaignProgress(raw: Partial<CampaignProgressState> | null | undefined): CampaignProgressState {
  const fallback = getDefaultCampaignProgress()
  if (!raw) {
    return fallback
  }

  return {
    currentGymIndex: Math.max(0, Math.floor(raw.currentGymIndex ?? fallback.currentGymIndex)),
    badges: Math.max(0, Math.floor(raw.badges ?? fallback.badges)),
    clearedGymIds: Array.from(
      new Set(
        (Array.isArray(raw.clearedGymIds) ? raw.clearedGymIds : [])
          .map((value) => Number(value))
          .filter((value) => Number.isFinite(value) && value >= 0)
          .map((value) => Math.floor(value)),
      ),
    ).sort((left, right) => left - right),
    totalBattles: Math.max(0, Math.floor(raw.totalBattles ?? fallback.totalBattles)),
    totalWins: Math.max(0, Math.floor(raw.totalWins ?? fallback.totalWins)),
    totalTrainingBattles: Math.max(0, Math.floor(raw.totalTrainingBattles ?? fallback.totalTrainingBattles)),
    totalGymBattles: Math.max(0, Math.floor(raw.totalGymBattles ?? fallback.totalGymBattles)),
  }
}

function getDefaultEncounterState(dateKey: string): DailyEncounterState {
  return {
    dateKey,
    openedCount: 0,
  }
}

function sanitizeEncounterState(raw: Partial<DailyEncounterState> | null | undefined, dateKey: string): DailyEncounterState {
  const fallback = getDefaultEncounterState(dateKey)
  if (!raw) {
    return fallback
  }

  return {
    dateKey: typeof raw.dateKey === 'string' && raw.dateKey ? raw.dateKey : fallback.dateKey,
    openedCount: clamp(Math.floor(raw.openedCount ?? 0), 0, DAILY_ENCOUNTER_LIMIT),
  }
}

function sanitizeInstance(raw: Partial<CampaignPokemonInstance> | null | undefined): CampaignPokemonInstance | null {
  if (!raw || typeof raw.instanceId !== 'string' || raw.instanceId.trim().length === 0) {
    return null
  }
  const currentMoveSet = sanitizeMoveSet(raw.currentMoveSet)

  return {
    instanceId: raw.instanceId,
    speciesId: Math.max(1, Math.floor(raw.speciesId ?? 1)),
    displayName: String(raw.displayName ?? ''),
    level: clamp(Math.floor(raw.level ?? 1), 1, 50),
    xp: Math.max(0, Math.floor(raw.xp ?? 0)),
    battles: Math.max(0, Math.floor(raw.battles ?? 0)),
    wins: Math.max(0, Math.floor(raw.wins ?? 0)),
    losses: Math.max(0, Math.floor(raw.losses ?? 0)),
    draws: Math.max(0, Math.floor(raw.draws ?? 0)),
    currentHp: Math.max(0, Math.floor(raw.currentHp ?? 0)),
    ballUsed: BALL_ITEM_IDS.includes((raw.ballUsed ?? 'poke-ball') as (typeof BALL_ITEM_IDS)[number])
      ? (raw.ballUsed as (typeof BALL_ITEM_IDS)[number])
      : 'poke-ball',
    friendship: Math.max(0, Math.floor(raw.friendship ?? 0)),
    isStarter: Boolean(raw.isStarter),
    capturedAt: typeof raw.capturedAt === 'string' && raw.capturedAt ? raw.capturedAt : new Date().toISOString(),
    currentMoveSet,
    blockedMoveIds: sanitizeBlockedMoveIds(raw.blockedMoveIds),
    pendingMoveOffers: Array.isArray(raw.pendingMoveOffers)
      ? raw.pendingMoveOffers
          .map((entry) => {
            const move = sanitizeMove((entry as { move?: Partial<BattleMove> }).move)
            if (!move) {
              return null
            }
            return {
              move,
              learnedAtLevel: Math.max(1, Math.floor((entry as { learnedAtLevel?: number }).learnedAtLevel ?? 1)),
              sourceSpeciesId: Math.max(1, Math.floor((entry as { sourceSpeciesId?: number }).sourceSpeciesId ?? raw.speciesId ?? 1)),
            }
          })
          .filter((entry): entry is CampaignPokemonInstance['pendingMoveOffers'][number] => Boolean(entry))
      : [],
    megaEvolutionCount: Math.max(0, Math.floor(raw.megaEvolutionCount ?? 0)),
    activeMegaForm: sanitizeActiveMegaForm(raw.activeMegaForm),
  }
}

function normalizeBox(raw: unknown): Record<string, CampaignPokemonInstance> {
  if (!raw || typeof raw !== 'object') {
    return {}
  }

  const box: Record<string, CampaignPokemonInstance> = {}
  Object.values(raw as Record<string, Partial<CampaignPokemonInstance>>).forEach((entry) => {
    const instance = sanitizeInstance(entry)
    if (!instance) {
      return
    }
    if (Object.keys(box).length >= BOX_LIMIT) {
      return
    }
    box[instance.instanceId] = instance
  })
  return box
}

function scoreInstance(instance: CampaignPokemonInstance): number {
  return instance.battles * 1_000_000 + getAccumulatedXp(instance)
}

function buildSpeciesDex(box: Record<string, CampaignPokemonInstance>): Record<string, SpeciesDexEntry> {
  const bySpecies = new Map<number, CampaignPokemonInstance[]>()
  Object.values(box).forEach((instance) => {
    const current = bySpecies.get(instance.speciesId) ?? []
    current.push(instance)
    bySpecies.set(instance.speciesId, current)
  })

  const dex: Record<string, SpeciesDexEntry> = {}
  bySpecies.forEach((instances, speciesId) => {
    const best = [...instances].sort((left, right) => scoreInstance(right) - scoreInstance(left))[0] ?? null
    dex[String(speciesId)] = {
      speciesId,
      seen: true,
      caught: true,
      caughtCount: instances.length,
      bestInstanceId: best?.instanceId ?? null,
    }
  })
  return dex
}

function sanitizeParty(raw: unknown, box: Record<string, CampaignPokemonInstance>): string[] {
  if (!Array.isArray(raw)) {
    return []
  }

  const result: string[] = []
  for (const entry of raw) {
    if (typeof entry !== 'string' || !box[entry]) {
      continue
    }
    if (result.includes(entry)) {
      continue
    }
    result.push(entry)
    if (result.length >= TEAM_LIMIT) {
      break
    }
  }
  return result
}

function getDefaultSaveData(dateKey: string): AbsoluteSaveData {
  return {
    version: 2,
    updatedAt: new Date().toISOString(),
    pokemonBox: {},
    speciesDex: {},
    partyInstanceIds: [],
    inventory: buildDefaultInventory(),
    campaign: getDefaultCampaignProgress(),
    dailyEncounterState: getDefaultEncounterState(dateKey),
    megaEnergyBySpecies: {},
  }
}

function sanitizeSave(raw: unknown, dateKey: string): AbsoluteSaveData {
  if (!raw || typeof raw !== 'object') {
    return getDefaultSaveData(dateKey)
  }

  const parsed = raw as Partial<AbsoluteSaveData> & { version?: number }
  if (parsed.version !== 2) {
    return getDefaultSaveData(dateKey)
  }

  const pokemonBox = normalizeBox(parsed.pokemonBox)
  const speciesDex = buildSpeciesDex(pokemonBox)
  const partyInstanceIds = sanitizeParty(parsed.partyInstanceIds, pokemonBox)

  return {
    version: 2,
    updatedAt: typeof parsed.updatedAt === 'string' && parsed.updatedAt ? parsed.updatedAt : new Date().toISOString(),
    pokemonBox,
    speciesDex,
    partyInstanceIds,
    inventory: sanitizeInventory(parsed.inventory),
    campaign: sanitizeCampaignProgress(parsed.campaign),
    dailyEncounterState: sanitizeEncounterState(parsed.dailyEncounterState, dateKey),
    megaEnergyBySpecies: sanitizeMegaEnergy(parsed.megaEnergyBySpecies),
  }
}

function refreshDailyEncounterIfNeeded(save: AbsoluteSaveData, dateKey: string): AbsoluteSaveData {
  if (save.dailyEncounterState.dateKey === dateKey) {
    return save
  }
  return {
    ...save,
    dailyEncounterState: getDefaultEncounterState(dateKey),
  }
}

function withDerivedCollections(save: AbsoluteSaveData): AbsoluteSaveData {
  const speciesDex = buildSpeciesDex(save.pokemonBox)
  const partyInstanceIds = sanitizeParty(save.partyInstanceIds, save.pokemonBox)
  return {
    ...save,
    speciesDex,
    partyInstanceIds,
  }
}

function readStorage(dateKey: string): AbsoluteSaveData {
  if (!canUseStorage()) {
    return getDefaultSaveData(dateKey)
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return getDefaultSaveData(dateKey)
    }
    return sanitizeSave(JSON.parse(raw), dateKey)
  } catch {
    return getDefaultSaveData(dateKey)
  }
}

function writeStorage(save: AbsoluteSaveData): void {
  if (!canUseStorage()) {
    return
  }
  const payload: AbsoluteSaveData = {
    ...save,
    updatedAt: new Date().toISOString(),
  }
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
}

export function loadAbsoluteSave(): AbsoluteSaveData {
  const todayDateKey = getTodayDateKey()
  const save = withDerivedCollections(refreshDailyEncounterIfNeeded(readStorage(todayDateKey), todayDateKey))
  writeStorage(save)
  return save
}

export function saveAbsoluteSave(next: AbsoluteSaveData): AbsoluteSaveData {
  const todayDateKey = getTodayDateKey()
  const save = withDerivedCollections(refreshDailyEncounterIfNeeded(sanitizeSave(next, todayDateKey), todayDateKey))
  writeStorage(save)
  return save
}

export function updateAbsoluteSave(updater: (current: AbsoluteSaveData) => AbsoluteSaveData): AbsoluteSaveData {
  const current = loadAbsoluteSave()
  return saveAbsoluteSave(updater(current))
}

export function clearAbsoluteSave(): void {
  if (!canUseStorage()) {
    return
  }
  window.localStorage.removeItem(STORAGE_KEY)
}

export function exportAbsoluteSaveJson(): string {
  return JSON.stringify(loadAbsoluteSave(), null, 2)
}

export function importAbsoluteSaveJson(payload: string): AbsoluteSaveData {
  const parsed = JSON.parse(payload)
  return saveAbsoluteSave(sanitizeSave(parsed, getTodayDateKey()))
}

export function createPokemonInstanceId(speciesId: number): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10)

  return `${speciesId}-${Date.now()}-${randomPart}`
}

export function getBoxInstances(save = loadAbsoluteSave()): CampaignPokemonInstance[] {
  return Object.values(save.pokemonBox).sort((left, right) => {
    if (right.level !== left.level) {
      return right.level - left.level
    }
    if (right.speciesId !== left.speciesId) {
      return right.speciesId - left.speciesId
    }
    return left.capturedAt.localeCompare(right.capturedAt)
  })
}

export function getPartyInstances(save = loadAbsoluteSave()): CampaignPokemonInstance[] {
  return save.partyInstanceIds
    .map((instanceId) => save.pokemonBox[instanceId])
    .filter((instance): instance is CampaignPokemonInstance => Boolean(instance))
}

export function getOwnedInstancesBySpecies(speciesId: number, save = loadAbsoluteSave()): CampaignPokemonInstance[] {
  return getBoxInstances(save).filter((instance) => instance.speciesId === speciesId)
}

export function getBestInstanceForSpecies(speciesId: number, save = loadAbsoluteSave()): CampaignPokemonInstance | null {
  const dexEntry = save.speciesDex[String(speciesId)]
  if (!dexEntry?.bestInstanceId) {
    return null
  }
  return save.pokemonBox[dexEntry.bestInstanceId] ?? null
}

export function hasChosenStarter(save = loadAbsoluteSave()): boolean {
  return Object.values(save.pokemonBox).some((instance) => instance.isStarter)
}

export function addPokemonInstance(instance: CampaignPokemonInstance, options?: { addToParty?: boolean }): AbsoluteSaveData {
  return updateAbsoluteSave((current) => {
    if (Object.keys(current.pokemonBox).length >= BOX_LIMIT) {
      return current
    }

    const pokemonBox = {
      ...current.pokemonBox,
      [instance.instanceId]: instance,
    }

    const nextParty = [...current.partyInstanceIds]
    if (options?.addToParty && !nextParty.includes(instance.instanceId) && nextParty.length < TEAM_LIMIT) {
      nextParty.push(instance.instanceId)
    }

    return {
      ...current,
      pokemonBox,
      partyInstanceIds: nextParty,
    }
  })
}

export function updatePokemonInstance(instanceId: string, updater: (current: CampaignPokemonInstance) => CampaignPokemonInstance): AbsoluteSaveData {
  return updateAbsoluteSave((current) => {
    const instance = current.pokemonBox[instanceId]
    if (!instance) {
      return current
    }

    return {
      ...current,
      pokemonBox: {
        ...current.pokemonBox,
        [instanceId]: updater(instance),
      },
    }
  })
}

export function replacePokemonInstance(nextInstance: CampaignPokemonInstance): AbsoluteSaveData {
  return updateAbsoluteSave((current) => {
    if (!current.pokemonBox[nextInstance.instanceId]) {
      return current
    }
    return {
      ...current,
      pokemonBox: {
        ...current.pokemonBox,
        [nextInstance.instanceId]: nextInstance,
      },
    }
  })
}

export function releasePokemonInstance(instanceId: string): { ok: boolean; save: AbsoluteSaveData } {
  const current = loadAbsoluteSave()
  if (!current.pokemonBox[instanceId]) {
    return { ok: false, save: current }
  }
  if (Object.keys(current.pokemonBox).length <= 1) {
    return { ok: false, save: current }
  }

  const rest = { ...current.pokemonBox }
  delete rest[instanceId]
  const save = saveAbsoluteSave({
    ...current,
    pokemonBox: rest,
    partyInstanceIds: current.partyInstanceIds.filter((entry) => entry !== instanceId),
  })
  return { ok: true, save }
}

export function setPartyInstanceIds(instanceIds: string[]): AbsoluteSaveData {
  return updateAbsoluteSave((current) => ({
    ...current,
    partyInstanceIds: instanceIds.filter((instanceId, index, source) => source.indexOf(instanceId) === index).slice(0, TEAM_LIMIT),
  }))
}

export function addPartyInstance(instanceId: string): AbsoluteSaveData {
  return updateAbsoluteSave((current) => {
    if (!current.pokemonBox[instanceId] || current.partyInstanceIds.includes(instanceId) || current.partyInstanceIds.length >= TEAM_LIMIT) {
      return current
    }
    return {
      ...current,
      partyInstanceIds: [...current.partyInstanceIds, instanceId],
    }
  })
}

export function removePartyInstance(instanceId: string): AbsoluteSaveData {
  return updateAbsoluteSave((current) => ({
    ...current,
    partyInstanceIds: current.partyInstanceIds.filter((entry) => entry !== instanceId),
  }))
}

export function addInventoryItem(itemId: InventoryItemId, amount: number): AbsoluteSaveData {
  const safeAmount = Math.max(0, Math.floor(amount))
  if (safeAmount <= 0) {
    return loadAbsoluteSave()
  }
  return updateAbsoluteSave((current) => ({
    ...current,
    inventory: {
      ...current.inventory,
      [itemId]: current.inventory[itemId] + safeAmount,
    },
  }))
}

export function addMegaEnergyForSpecies(speciesId: number, amount: number): AbsoluteSaveData {
  const safeSpeciesId = Math.max(1, Math.floor(speciesId))
  const safeAmount = Math.max(0, Math.floor(amount))
  if (safeAmount <= 0) {
    return loadAbsoluteSave()
  }

  return updateAbsoluteSave((current) => {
    const key = String(safeSpeciesId)
    return {
      ...current,
      megaEnergyBySpecies: {
        ...current.megaEnergyBySpecies,
        [key]: (current.megaEnergyBySpecies[key] ?? 0) + safeAmount,
      },
    }
  })
}

export function consumeInventoryItem(itemId: InventoryItemId, amount = 1): { ok: boolean; save: AbsoluteSaveData } {
  const safeAmount = Math.max(1, Math.floor(amount))
  const current = loadAbsoluteSave()
  if ((current.inventory[itemId] ?? 0) < safeAmount) {
    return { ok: false, save: current }
  }

  const save = saveAbsoluteSave({
    ...current,
    inventory: {
      ...current.inventory,
      [itemId]: current.inventory[itemId] - safeAmount,
    },
  })
  return { ok: true, save }
}

export function consumeDailyEncounter(): { ok: boolean; save: AbsoluteSaveData } {
  const current = loadAbsoluteSave()
  if (current.dailyEncounterState.openedCount >= DAILY_ENCOUNTER_LIMIT) {
    return { ok: false, save: current }
  }

  const save = saveAbsoluteSave({
    ...current,
    dailyEncounterState: {
      ...current.dailyEncounterState,
      openedCount: current.dailyEncounterState.openedCount + 1,
    },
  })
  return { ok: true, save }
}

export function updateCampaignProgress(input: { gymIndex?: number; won: boolean; battleType: 'training' | 'gym' }): AbsoluteSaveData {
  return updateAbsoluteSave((current) => {
    const campaign = { ...current.campaign }
    campaign.totalBattles += 1
    if (input.won) {
      campaign.totalWins += 1
    }
    if (input.battleType === 'training') {
      campaign.totalTrainingBattles += 1
    } else {
      campaign.totalGymBattles += 1
      if (input.won && Number.isFinite(input.gymIndex)) {
        const gymIndex = Math.max(0, Math.floor(input.gymIndex ?? 0))
        const cleared = new Set(campaign.clearedGymIds)
        cleared.add(gymIndex)
        campaign.clearedGymIds = Array.from(cleared).sort((left, right) => left - right)
        campaign.badges = Math.max(campaign.badges, campaign.clearedGymIds.length)
        campaign.currentGymIndex = Math.max(campaign.currentGymIndex, gymIndex + 1)
      }
    }

    return {
      ...current,
      campaign,
    }
  })
}

export function getInventoryGroups(save = loadAbsoluteSave()): {
  balls: Array<{ id: InventoryItemId; amount: number }>
  berries: Array<{ id: InventoryItemId; amount: number }>
  support: Array<{ id: InventoryItemId; amount: number }>
} {
  return {
    balls: BALL_ITEM_IDS.map((id) => ({ id, amount: save.inventory[id] ?? 0 })),
    berries: BERRY_ITEM_IDS.map((id) => ({ id, amount: save.inventory[id] ?? 0 })),
    support: SUPPORT_ITEM_IDS.map((id) => ({ id, amount: save.inventory[id] ?? 0 })),
  }
}

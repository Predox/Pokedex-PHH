import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useInfiniteScroll } from '../../hooks/useInfiniteScroll'
import { loadAbsoluteSave } from '../../services/absoluteSave'
import {
  getAllPokemonCatalog,
  getPokemonClass,
  getPokemonDetail,
  getPokemonPrimaryType,
  getPokemonPreview,
} from '../../services/pokeApi'
import type {
  PokemonCatalogItem,
  PokemonClass,
  PokemonDetail,
  PokemonPreview,
} from '../../types/pokemon'
import { PokemonCard } from './components/PokemonCard'
import { PokemonDrawer } from './components/PokemonDrawer'
import { PokemonHoverPopup } from './components/PokemonHoverPopup'

const INITIAL_VISIBLE = 24
const PAGE_STEP = 24
const DRAWER_TRANSITION_MS = 320
const HOVER_PREVIEW_DELAY_MS = 140
const TOP_MENU_CLOSE_DELAY_MS = 750
type SortKey =
  | 'id'
  | 'hp'
  | 'atk'
  | 'def'
  | 'weight'
  | 'height'
  | 'element'
  | 'class'
type SortDirection = 'asc' | 'desc'
interface SortConfig {
  key: SortKey
  direction: SortDirection
}
const CLASS_RANK: Record<PokemonClass, number> = {
  Mitico: 3,
  Lendario: 2,
  Comum: 1,
}
const SORT_OPTIONS: Array<{ key: SortKey; label: string }> = [
  { key: 'id', label: 'Numero de identificacao' },
  { key: 'hp', label: 'HP' },
  { key: 'atk', label: 'ATK' },
  { key: 'def', label: 'DEF' },
  { key: 'weight', label: 'Peso' },
  { key: 'height', label: 'Altura' },
  { key: 'element', label: 'Elemento' },
  { key: 'class', label: 'Classe' },
]

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

function PokedexHeroActionIcon({ icon }: { icon: 'pin' | 'flag' | 'backpack' }) {
  if (icon === 'pin') {
    return (
      <svg className="pokedex-hero-action-pin" viewBox="0 0 297 297" aria-hidden="true">
        <path d="M198.513 155.404c-15.102 20.271-31.847 35.883-33.548 37.381-4.553 4.01-10.4 6.217-16.466 6.217s-11.913-2.207-16.466-6.217c-1.701-1.498-18.446-17.109-33.548-37.381H40.752c-4.451 0-8.362 2.951-9.584 7.23L.382 270.531c-.857 3.006-.255 6.24 1.628 8.736s4.828 3.963 7.955 3.963h277.068c3.127 0 6.072-1.467 7.955-3.963 1.884-2.496 2.486-5.73 1.629-8.736L265.83 162.635c-1.222-4.279-5.133-7.23-9.583-7.23h-57.734zM71.918 233.18c-1.485 1.484-3.539 2.332-5.642 2.332-2.093 0-4.146-.848-5.631-2.332s-2.342-3.539-2.342-5.641c0-2.104.856-4.156 2.342-5.641 1.485-1.484 3.538-2.332 5.631-2.332 2.103 0 4.156.848 5.642 2.332 1.483 1.484 2.332 3.547 2.332 5.641.001 2.094-.848 4.156-2.332 5.641zm16.404-9.438c-.867.299-1.755.449-2.622.449-3.298-.01-6.387-2.074-7.523-5.363-1.445-4.164.747-8.709 4.914-10.145 4.155-1.445 8.699.748 10.145 4.914 1.444 4.155-.758 8.7-4.914 10.145zm19.613-2.791h-.349c-4.396-.189-7.814-3.916-7.614-8.311.189-4.396 3.906-7.805 8.312-7.615 4.395.19 7.803 3.906 7.614 8.313-.189 4.285-3.718 7.623-7.963 7.623zm29.419-.328c-1.226 3.158-4.235 5.102-7.435 5.102-.957 0-1.933-.178-2.87-.537-4.116-1.594-6.158-6.209-4.564-10.314 1.584-4.107 6.199-6.148 10.315-4.564 4.107 1.592 6.149 6.206 4.554 10.313zm19.185 12.029c-1.524 2.402-4.105 3.707-6.747 3.707-1.454 0-2.93-.398-4.256-1.236-3.727-2.361-4.823-7.285-2.471-11.002 2.362-3.727 7.285-4.824 11.003-2.473 3.717 2.364 4.823 7.286 2.471 11.004zm22.045 5.121c-.618 3.928-4.016 6.729-7.863 6.729-.418 0-.837-.041-1.266-.109-4.345-.69-7.305-4.774-6.617-9.119.698-4.355 4.783-7.316 9.129-6.629 4.345.699 7.315 4.785 6.617 9.128zm16.624 5.043c-.708.201-1.415.289-2.113.289-3.508 0-6.717-2.32-7.684-5.859-1.177-4.246 1.325-8.631 5.571-9.797h-.01c4.245-1.176 8.64 1.316 9.806 5.563 1.176 4.244-1.325 8.64-5.57 9.804zm22.672-10.474c-1.347.879-2.86 1.297-4.355 1.297-2.602 0-5.152-1.266-6.678-3.607-2.411-3.688-1.385-8.631 2.302-11.033h.011c3.677-2.412 8.62-1.385 11.032 2.303 2.411 3.686 1.375 8.628-2.312 11.04zm18.477-15.606c-1.485 1.484-3.539 2.332-5.641 2.332-2.094 0-4.146-.848-5.632-2.332-1.484-1.494-2.341-3.549-2.341-5.641 0-2.094.857-4.156 2.341-5.641 1.476-1.477 3.538-2.332 5.632-2.332 2.102 0 4.155.855 5.641 2.332 1.484 1.484 2.332 3.547 2.332 5.641 0 2.093-.848 4.147-2.332 5.641z" />
        <path d="M142.572 180.818c1.694 1.492 3.811 2.238 5.928 2.238s4.233-.746 5.928-2.238c2.371-2.088 58.054-51.717 58.054-103.045 0-35.293-28.701-64.004-63.981-64.004S84.518 42.481 84.518 77.773c0 51.329 55.683 100.958 58.054 103.045zm-17.895-103.045c0-13.213 10.687-23.961 23.822-23.961s23.822 10.748 23.822 23.961-10.687 23.961-23.822 23.961-23.822-10.748-23.822-23.961z" />
      </svg>
    )
  }

  if (icon === 'flag') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 20V14M5 14V4H19L15 9L19 14H5Z" />
      </svg>
    )
  }

  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <polyline points="18.68 7.23 18.68 22.5 5.32 22.5 5.32 7.23" />
      <path d="M18.68 15.82H22.5v3.82a2.86 2.86 0 0 1-2.86 2.86h-.96V15.82Z" />
      <path d="M5.32 15.82H1.5v6.68h3.82v-3.82a2.86 2.86 0 0 0-2.86-2.86h-.96" />
      <path d="M7.23 1.5h9.55a2.86 2.86 0 0 1 2.86 2.86 4.77 4.77 0 0 1-4.77 4.78H9.14a4.77 4.77 0 0 1-4.78-4.78A2.86 2.86 0 0 1 7.23 1.5Z" />
      <line x1="9.14" y1="12" x2="9.14" y2="9.14" />
      <line x1="14.86" y1="12" x2="14.86" y2="9.14" />
      <rect x="5.32" y="14.86" width="13.36" height="7.64" />
      <line x1="8.18" y1="18.68" x2="15.82" y2="18.68" />
    </svg>
  )
}

export function PokedexPage() {
  const navigate = useNavigate()
  const [catalog, setCatalog] = useState<PokemonCatalogItem[]>([])
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [catalogError, setCatalogError] = useState<string | null>(null)

  const [searchTerm, setSearchTerm] = useState('')
  const [generationFilters, setGenerationFilters] = useState<number[]>([])
  const [sortConfig, setSortConfig] = useState<SortConfig | null>(null)
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE)

  const [hoveredId, setHoveredId] = useState<number | null>(null)
  const [hoverPosition, setHoverPosition] = useState({ top: 0, left: 0 })
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [drawerRendered, setDrawerRendered] = useState(false)
  const [topMenuOpen, setTopMenuOpen] = useState(false)
  const [shinyById, setShinyById] = useState<Record<number, boolean>>({})
  const hoverDelayRef = useRef<number | null>(null)
  const topMenuCloseTimerRef = useRef<number | null>(null)
  const drawerCloseTimerRef = useRef<number | null>(null)
  const detailRequestByIdRef = useRef(new Map<number, Promise<PokemonDetail>>())
  const [scrollRoot, setScrollRoot] = useState<HTMLElement | null>(null)

  const [detailsById, setDetailsById] = useState<Record<number, PokemonDetail>>({})
  const [previewsById, setPreviewsById] = useState<Record<number, PokemonPreview>>({})
  const [primaryTypeById, setPrimaryTypeById] = useState<Record<number, string>>({})
  const [detailLoadingById, setDetailLoadingById] = useState<
    Record<number, boolean>
  >({})
  const [detailErrorById, setDetailErrorById] = useState<Record<number, string | null>>(
    {},
  )
  const [previewLoadingById, setPreviewLoadingById] = useState<
    Record<number, boolean>
  >({})
  const [previewErrorById, setPreviewErrorById] = useState<Record<number, string | null>>(
    {},
  )
  const [classById, setClassById] = useState<Record<number, PokemonClass>>({})
  const [classLoadingById, setClassLoadingById] = useState<Record<number, boolean>>(
    {},
  )
  const [campaignSave, setCampaignSave] = useState(() => loadAbsoluteSave())

  const ownedSummary = useMemo(() => {
    const captureCountMap: Record<number, number> = {}
    const currentMovesMap: Record<number, { displayName: string }[]> = {}

    Object.values(campaignSave.speciesDex).forEach((entry) => {
      captureCountMap[entry.speciesId] = entry.caughtCount
      if (!entry.bestInstanceId) {
        return
      }
      const bestInstance = campaignSave.pokemonBox[entry.bestInstanceId]
      if (!bestInstance) {
        return
      }
      currentMovesMap[entry.speciesId] = bestInstance.currentMoveSet
    })

    return {
      captureCountById: captureCountMap,
      currentMovesById: currentMovesMap,
    }
  }, [campaignSave])

  const captureCountById = ownedSummary.captureCountById
  const currentMovesById = ownedSummary.currentMovesById

  const selectedDetail = selectedId ? detailsById[selectedId] ?? null : null
  const selectedLoading = selectedId ? detailLoadingById[selectedId] ?? false : false
  const selectedError = selectedId ? detailErrorById[selectedId] ?? null : null

  const hoveredDetail = hoveredId ? previewsById[hoveredId] ?? null : null
  const hoveredLoading = hoveredId ? previewLoadingById[hoveredId] ?? false : false
  const hoveredError = hoveredId ? previewErrorById[hoveredId] ?? null : null

  const loadPreview = useCallback(
    async (pokemonId: number, force = false) => {
      if (!force && previewsById[pokemonId]) {
        return
      }
      if (!force && previewLoadingById[pokemonId]) {
        return
      }

      setPreviewLoadingById((previous) => ({ ...previous, [pokemonId]: true }))
      setPreviewErrorById((previous) => ({ ...previous, [pokemonId]: null }))

      try {
        const preview = await getPokemonPreview(pokemonId)
        setPreviewsById((previous) => ({ ...previous, [pokemonId]: preview }))
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'Falha ao carregar o preview do Pokemon.'
        setPreviewErrorById((previous) => ({ ...previous, [pokemonId]: message }))
      } finally {
        setPreviewLoadingById((previous) => ({ ...previous, [pokemonId]: false }))
      }
    },
    [previewLoadingById, previewsById],
  )

  const requestDetail = useCallback((pokemonId: number) => {
    const pendingRequest = detailRequestByIdRef.current.get(pokemonId)
    if (pendingRequest) {
      return pendingRequest
    }

    const detailRequest = getPokemonDetail(pokemonId).finally(() => {
      detailRequestByIdRef.current.delete(pokemonId)
    })
    detailRequestByIdRef.current.set(pokemonId, detailRequest)
    return detailRequest
  }, [])

  const loadDetail = useCallback(
    async (pokemonId: number, force = false) => {
      if (!force && detailsById[pokemonId]) {
        return
      }
      if (!force && detailLoadingById[pokemonId]) {
        return
      }

      setDetailLoadingById((previous) => ({ ...previous, [pokemonId]: true }))
      setDetailErrorById((previous) => ({ ...previous, [pokemonId]: null }))

      try {
        const detail = await requestDetail(pokemonId)
        setDetailsById((previous) => ({ ...previous, [pokemonId]: detail }))
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'Falha ao carregar os detalhes do Pokemon.'
        setDetailErrorById((previous) => ({ ...previous, [pokemonId]: message }))
      } finally {
        setDetailLoadingById((previous) => ({ ...previous, [pokemonId]: false }))
      }
    },
    [detailLoadingById, detailsById, requestDetail],
  )

  const loadClass = useCallback(
    async (pokemonId: number, force = false) => {
      if (!force && classById[pokemonId]) {
        return
      }
      if (!force && classLoadingById[pokemonId]) {
        return
      }

      setClassLoadingById((previous) => ({ ...previous, [pokemonId]: true }))
      try {
        const pokemonClass = await getPokemonClass(pokemonId)
        setClassById((previous) => ({ ...previous, [pokemonId]: pokemonClass }))
      } catch {
        // Ordenacao segue com fallback quando classe nao estiver disponivel.
      } finally {
        setClassLoadingById((previous) => ({ ...previous, [pokemonId]: false }))
      }
    },
    [classById, classLoadingById],
  )

  const loadCatalog = useCallback(async () => {
    setCatalogLoading(true)
    setCatalogError(null)
    try {
      const list = await getAllPokemonCatalog()
      setCatalog(list)
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Nao foi possivel carregar o catalogo de Pokemons.'
      setCatalogError(message)
    } finally {
      setCatalogLoading(false)
    }
  }, [])

  const refreshCampaignProgress = useCallback(() => {
    setCampaignSave(loadAbsoluteSave())
  }, [])

  useEffect(() => {
    void loadCatalog()
  }, [loadCatalog])

  useEffect(() => {
    refreshCampaignProgress()

    function handleWindowFocus(): void {
      refreshCampaignProgress()
    }

    function handleVisibilityChange(): void {
      if (document.visibilityState === 'visible') {
        refreshCampaignProgress()
      }
    }

    window.addEventListener('focus', handleWindowFocus)
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      window.removeEventListener('focus', handleWindowFocus)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [refreshCampaignProgress])

  useEffect(() => {
    document.body.classList.add('pokedex-layout-lock')
    return () => {
      document.body.classList.remove('pokedex-layout-lock')
    }
  }, [])

  const filteredCatalog = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase()
    return catalog.filter((item) => {
      const matchesSearch =
        normalizedSearch.length === 0 ||
        item.name.includes(normalizedSearch) ||
        String(item.id).includes(normalizedSearch)
      const matchesGeneration =
        generationFilters.length === 0 ||
        generationFilters.includes(item.generation)
      return matchesSearch && matchesGeneration
    })
  }, [catalog, generationFilters, searchTerm])

  useEffect(() => {
    setVisibleCount(INITIAL_VISIBLE)
  }, [generationFilters, searchTerm, sortConfig])

  const selectedGenerationLabel = useMemo(() => {
    if (generationFilters.length === 0) {
      return 'Todas as geracoes'
    }
    return generationFilters
      .slice()
      .sort((left, right) => left - right)
      .map((generation) => `G${generation}`)
      .join(', ')
  }, [generationFilters])

  const selectedSortLabel = useMemo(() => {
    if (!sortConfig) {
      return 'Sem ordenacao'
    }
    const option = SORT_OPTIONS.find((item) => item.key === sortConfig.key)
    const directionLabel = sortConfig.direction === 'asc' ? 'Crescente' : 'Decrescente'
    return `${option?.label ?? sortConfig.key} (${directionLabel})`
  }, [sortConfig])

  const sortedCatalog = useMemo(() => {
    if (!sortConfig) {
      return filteredCatalog
    }

    const { key, direction } = sortConfig
    const items = [...filteredCatalog]
    if (key === 'id') {
      return items.sort((left, right) => {
        const byId = left.id - right.id
        return direction === 'asc' ? byId : -byId
      })
    }
    function getSortValue(pokemonId: number): number | string | null {
      const preview = previewsById[pokemonId]
      if (key === 'hp') return preview?.baseStats.hp ?? null
      if (key === 'atk') return preview?.baseStats.attack ?? null
      if (key === 'def') return preview?.baseStats.defense ?? null
      if (key === 'weight') return preview?.weightKg ?? null
      if (key === 'height') return preview?.heightM ?? null
      if (key === 'element') {
        return preview?.types[0]?.type ?? primaryTypeById[pokemonId] ?? null
      }
      if (key === 'class') {
        const pokemonClass = classById[pokemonId]
        return pokemonClass ? CLASS_RANK[pokemonClass] : null
      }
      return null
    }

    return items.sort((left, right) => {
      const leftValue = getSortValue(left.id)
      const rightValue = getSortValue(right.id)

      if (leftValue === null && rightValue === null) {
        return left.id - right.id
      }
      if (leftValue === null) return 1
      if (rightValue === null) return -1

      if (key === 'element') {
        const byType = String(leftValue).localeCompare(String(rightValue))
        if (byType !== 0) {
          return direction === 'asc' ? byType : -byType
        }
        return left.id - right.id
      }

      const byMetric = Number(leftValue) - Number(rightValue)
      if (byMetric !== 0) {
        return direction === 'asc' ? byMetric : -byMetric
      }
      return left.id - right.id
    })
  }, [classById, filteredCatalog, previewsById, primaryTypeById, sortConfig])

  const visibleItems = useMemo(
    () => sortedCatalog.slice(0, visibleCount),
    [sortedCatalog, visibleCount],
  )

  useEffect(() => {
    const missing = visibleItems
      .map((item) => item.id)
      .filter((id) => !primaryTypeById[id])
    if (missing.length === 0) {
      return
    }

    void Promise.all(
      missing.map(async (id) => {
        const primaryType = await getPokemonPrimaryType(id)
        return { id, primaryType }
      }),
    )
      .then((results) => {
        setPrimaryTypeById((previous) => {
          const next = { ...previous }
          results.forEach(({ id, primaryType }) => {
            next[id] = primaryType
          })
          return next
        })
      })
      .catch(() => {
        // Fallback visual permanece neutro quando falha de rede.
      })
  }, [primaryTypeById, visibleItems])

  useEffect(() => {
    if (!sortConfig || sortConfig.key === 'id') {
      return
    }

    const sortKey = sortConfig.key
    let cancelled = false
    const ids = filteredCatalog.map((item) => item.id)

    async function run(): Promise<void> {
      if (sortKey === 'class') {
        const missing = ids.filter((id) => !classById[id] && !classLoadingById[id])
        for (let index = 0; index < missing.length; index += 12) {
          if (cancelled) return
          const batch = missing.slice(index, index + 12)
          await Promise.all(batch.map((id) => loadClass(id)))
        }
        return
      }

      const missingPreviews = ids.filter(
        (id) => !previewsById[id] && !previewLoadingById[id],
      )
      for (let index = 0; index < missingPreviews.length; index += 12) {
        if (cancelled) return
        const batch = missingPreviews.slice(index, index + 12)
        await Promise.all(batch.map((id) => loadPreview(id)))
      }
    }

    void run()
    return () => {
      cancelled = true
    }
  }, [
    classById,
    classLoadingById,
    filteredCatalog,
    loadClass,
    loadPreview,
    previewsById,
    previewLoadingById,
    sortConfig,
  ])

  const handleSortToggle = useCallback((key: SortKey) => {
    setSortConfig((previous) => {
      if (!previous || previous.key !== key) {
        return { key, direction: 'asc' }
      }
      if (previous.direction === 'asc') {
        return { key, direction: 'desc' }
      }
      return null
    })
  }, [])

  const handleOpenWorldMap = useCallback(() => {
    const docWithTransition = document as Document & {
      startViewTransition?: (callback: () => void) => void
    }
    if (typeof docWithTransition.startViewTransition === 'function') {
      docWithTransition.startViewTransition(() => {
        navigate('/world-map')
      })
      return
    }
    navigate('/world-map')
  }, [navigate])

  useEffect(() => {
    const pendingPreviewIds = visibleItems
      .map((item) => item.id)
      .filter((id) => !previewsById[id] && !previewLoadingById[id])
      .slice(0, 8)

    if (pendingPreviewIds.length === 0) {
      return
    }

    const timers = pendingPreviewIds.map((id, index) =>
      window.setTimeout(() => {
        void loadPreview(id)
      }, index * 80),
    )

    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId))
    }
  }, [loadPreview, previewLoadingById, previewsById, visibleItems])

  const hasMore = visibleCount < sortedCatalog.length
  const sentinelRef = useInfiniteScroll({
    hasMore,
    onLoadMore: () => {
      setVisibleCount((previous) =>
        Math.min(previous + PAGE_STEP, sortedCatalog.length),
      )
    },
    root: scrollRoot,
  })

  const openDetail = useCallback(
    (pokemonId: number) => {
      if (drawerCloseTimerRef.current !== null) {
        window.clearTimeout(drawerCloseTimerRef.current)
        drawerCloseTimerRef.current = null
      }
      setSelectedId(pokemonId)
      setDrawerRendered(true)
      setDrawerOpen(true)
      setHoveredId(null)
      void loadDetail(pokemonId)
    },
    [loadDetail],
  )

  const handleCloseDrawer = useCallback(() => {
    setDrawerOpen(false)
    if (drawerCloseTimerRef.current !== null) {
      window.clearTimeout(drawerCloseTimerRef.current)
    }
    drawerCloseTimerRef.current = window.setTimeout(() => {
      setDrawerRendered(false)
      drawerCloseTimerRef.current = null
    }, DRAWER_TRANSITION_MS)
  }, [])

  const handleHoverStart = useCallback(
    (pokemonId: number, cardRect: DOMRect) => {
      const width = 320
      const height = 220
      const top = clamp(cardRect.top, 16, window.innerHeight - height - 16)
      const left = clamp(cardRect.right + 12, 16, window.innerWidth - width - 16)

      setHoverPosition({ top, left })
      if (hoverDelayRef.current !== null) {
        window.clearTimeout(hoverDelayRef.current)
      }
      hoverDelayRef.current = window.setTimeout(() => {
        setHoveredId(pokemonId)
        void loadPreview(pokemonId)
      }, HOVER_PREVIEW_DELAY_MS)
    },
    [loadPreview],
  )

  const handleHoverEnd = useCallback(() => {
    if (hoverDelayRef.current !== null) {
      window.clearTimeout(hoverDelayRef.current)
      hoverDelayRef.current = null
    }
    setHoveredId(null)
  }, [])

  const handleTopMenuEnter = useCallback(() => {
    if (topMenuCloseTimerRef.current !== null) {
      window.clearTimeout(topMenuCloseTimerRef.current)
      topMenuCloseTimerRef.current = null
    }
    setTopMenuOpen(true)
  }, [])

  const handleTopMenuLeave = useCallback(() => {
    if (topMenuCloseTimerRef.current !== null) {
      window.clearTimeout(topMenuCloseTimerRef.current)
    }
    topMenuCloseTimerRef.current = window.setTimeout(() => {
      setTopMenuOpen(false)
      topMenuCloseTimerRef.current = null
    }, TOP_MENU_CLOSE_DELAY_MS)
  }, [])

  const handleToggleShiny = useCallback((pokemonId: number) => {
    setShinyById((previous) => ({
      ...previous,
      [pokemonId]: !previous[pokemonId],
    }))
  }, [])

  useEffect(() => {
    return () => {
      if (hoverDelayRef.current !== null) {
        window.clearTimeout(hoverDelayRef.current)
      }
      if (drawerCloseTimerRef.current !== null) {
        window.clearTimeout(drawerCloseTimerRef.current)
      }
      if (topMenuCloseTimerRef.current !== null) {
        window.clearTimeout(topMenuCloseTimerRef.current)
      }
      detailRequestByIdRef.current.clear()
    }
  }, [])

  return (
    <main className="app-shell pokedex-shell">
      <div
        className={`pokedex-stage${drawerRendered ? ' drawer-rendered' : ''}${
          drawerOpen ? ' drawer-open' : ''
        }`}
      >
          <section className={`pokedex-console${drawerOpen ? ' drawer-open' : ''}`}>
            <div className="pokedex-console-top">
              <div className="pokedex-console-lights" aria-hidden="true">
                <span className="pokedex-lens pokedex-lens-main" />
                <span className="pokedex-lens pokedex-lens-alert" />
                <span className="pokedex-lens pokedex-lens-warn" />
                <span className="pokedex-lens pokedex-lens-ok" />
              </div>

              <div className="pokedex-top-brand">
                <span className="hero-chip">Pokedex OS v9</span>
                <h1>POKEDEX</h1>
              </div>

              <div
                className={`pokedex-console-menu${topMenuOpen ? ' is-open' : ''}`}
                onMouseEnter={handleTopMenuEnter}
                onMouseLeave={handleTopMenuLeave}
              >
                <button
                  type="button"
                  className="pokedex-speaker-grill pokedex-menu-trigger"
                  aria-label="Abrir atalhos da Pokedex"
                  aria-haspopup="menu"
                >
                  <span />
                  <span />
                  <span />
                  <span />
                </button>

                <div className="pokedex-hero-actions pokedex-console-dropdown" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    className="pokedex-hero-action worldmap-launch-button"
                    onClick={handleOpenWorldMap}
                    aria-label="Abrir mapa do mundo"
                  >
                    <span className="pokedex-hero-action-label">Mapa do Mundo</span>
                    <span className="pokedex-hero-action-icon">
                      <PokedexHeroActionIcon icon="pin" />
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="pokedex-hero-action"
                    onClick={() => navigate('/campaign')}
                    aria-label="Abrir campanha de ginasio"
                  >
                    <span className="pokedex-hero-action-label">Campanha de Ginasio</span>
                    <span className="pokedex-hero-action-icon">
                      <PokedexHeroActionIcon icon="flag" />
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="pokedex-hero-action"
                    onClick={() => navigate('/inventory')}
                    aria-label="Abrir bolsa"
                  >
                    <span className="pokedex-hero-action-label">Bolsa</span>
                    <span className="pokedex-hero-action-icon">
                      <PokedexHeroActionIcon icon="backpack" />
                    </span>
                  </button>
                </div>
              </div>
            </div>

            <div className="pokedex-console-body">

            <section className="toolbar pokedex-toolbar">
              <label className="search-box toolbar-slot">
                <span>Busca</span>
                <input
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                  placeholder="Buscar por nome ou numero"
                />
              </label>

              <label className="search-box toolbar-slot">
                <span>Geracao</span>
                <select
                  className="sr-only-input"
                  aria-label="Geracao"
                  value={
                    generationFilters.length === 0
                      ? 'all'
                      : generationFilters.length === 1
                        ? String(generationFilters[0])
                        : 'multi'
                  }
                  onChange={(event) => {
                    const next = event.target.value
                    if (next === 'all') {
                      setGenerationFilters([])
                      return
                    }
                    if (next === 'multi') {
                      return
                    }
                    setGenerationFilters([Number(next)])
                  }}
                >
                  <option value="all">Todas</option>
                  <option value="1">1</option>
                  <option value="2">2</option>
                  <option value="3">3</option>
                  <option value="4">4</option>
                  <option value="5">5</option>
                  <option value="6">6</option>
                  <option value="7">7</option>
                  <option value="8">8</option>
                  <option value="9">9</option>
                  <option value="multi">Multiplas</option>
                </select>
                <div className="generation-toggle-filter">
                  <button
                    type="button"
                    className="generation-toggle-trigger"
                    aria-label="Filtrar por geracao"
                    title={`Geracoes: ${selectedGenerationLabel}`}
                  >
                    {selectedGenerationLabel}
                  </button>
                  <div className="generation-toggle-popover" role="group" aria-label="Escolha a geracao">
                    <div className="generation-toggle-head">
                      <strong>Geracoes</strong>
                      <span>
                        {generationFilters.length === 0
                          ? 'Mostrando todas'
                          : `Filtros ativos: ${selectedGenerationLabel}`}
                      </span>
                    </div>
                    <div className="generation-toggle-grid">
                      {Array.from({ length: 9 }, (_, index) => {
                        const generation = index + 1
                        const active = generationFilters.includes(generation)
                        return (
                          <button
                            key={`generation-toggle-${generation}`}
                            type="button"
                            className={`generation-toggle-option${active ? ' active' : ''}`}
                            aria-pressed={active}
                            onClick={() =>
                              setGenerationFilters((previous) =>
                                previous.includes(generation)
                                  ? previous.filter((value) => value !== generation)
                                  : [...previous, generation].sort((a, b) => a - b),
                              )
                            }
                            title={`Geracao ${generation}`}
                          >
                            G{generation}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </div>
              </label>

              <label className="search-box toolbar-slot">
                <span>Ordenar</span>
                <div className="generation-toggle-filter sort-toggle-filter">
                  <button
                    type="button"
                    className="generation-toggle-trigger sort-toggle-trigger"
                    aria-label="Ordenar catalogo"
                    title={`Ordenacao: ${selectedSortLabel}`}
                  >
                    {selectedSortLabel}
                  </button>
                  <div
                    className="generation-toggle-popover sort-toggle-popover"
                    role="group"
                    aria-label="Escolha a ordenacao"
                  >
                    <div className="generation-toggle-head">
                      <strong>Ordenacao</strong>
                      <span>
                        {sortConfig
                          ? `Ativo: ${selectedSortLabel}`
                          : 'Clique: crescente, depois decrescente, depois remove'}
                      </span>
                    </div>
                    <div className="generation-toggle-grid sort-toggle-grid">
                      {SORT_OPTIONS.map((option) => {
                        const active = sortConfig?.key === option.key
                        const direction = active ? sortConfig.direction : null
                        const suffix = direction === 'asc' ? ' (ASC)' : direction === 'desc' ? ' (DESC)' : ''
                        return (
                          <button
                            key={`sort-toggle-${option.key}`}
                            type="button"
                            className={`generation-toggle-option sort-toggle-option${active ? ' active' : ''}${direction ? ` ${direction}` : ''}`}
                            aria-pressed={active}
                            onClick={() => handleSortToggle(option.key)}
                            title={`${option.label}${suffix}`}
                          >
                            {option.label}
                            {suffix}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </div>
              </label>

              <div className="search-box toolbar-slot toolbar-slot-static">
                <span>Total</span>
                <div className="results-counter toolbar-counter">
                  <strong>{sortedCatalog.length}</strong>
                  <span>resultados</span>
                </div>
              </div>
            </section>

            {catalogLoading ? (
              <section className="grid-wrapper pokedex-screen-panel">
                <div className="pokemon-grid">
                  {Array.from({ length: 18 }).map((_, index) => (
                    <article key={index} className="pokemon-card skeleton-card">
                      <div className="skeleton-line short" />
                      <div className="skeleton-thumb" />
                      <div className="skeleton-line long" />
                    </article>
                  ))}
                </div>
              </section>
            ) : null}

            {!catalogLoading && catalogError ? (
              <section className="error-box pokedex-screen-panel">
                <p>{catalogError}</p>
                <button type="button" onClick={() => void loadCatalog()}>
                  Tentar novamente
                </button>
              </section>
            ) : null}

            {!catalogLoading && !catalogError ? (
              <section
                className="grid-wrapper pokedex-screen-panel"
                ref={setScrollRoot}
              >
                <div className="pokemon-grid">
                  {visibleItems.map((item) => (
                    <PokemonCard
                      key={item.id}
                      item={item}
                      preview={previewsById[item.id]}
                      captureCount={captureCountById[item.id] ?? 0}
                      primaryType={primaryTypeById[item.id]}
                      shiny={shinyById[item.id] ?? false}
                      onHoverStart={handleHoverStart}
                      onHoverEnd={handleHoverEnd}
                      onSelect={openDetail}
                      onBattle={(pokemonId) => navigate(`/battle?player=${pokemonId}`)}
                      onToggleShiny={handleToggleShiny}
                    />
                  ))}
                </div>
                {filteredCatalog.length === 0 ? (
                  <p className="muted-text">Nenhum Pokemon encontrado com esse filtro.</p>
                ) : null}
                {hasMore ? <div ref={sentinelRef} className="scroll-sentinel" /> : null}
              </section>
            ) : null}
          </div>

        </section>

        {drawerRendered ? (
          <PokemonDrawer
            isOpen={drawerOpen}
            embedded
            detail={selectedDetail}
            loading={selectedLoading}
            error={selectedError}
            captureCount={selectedId ? captureCountById[selectedId] ?? 0 : 0}
            currentMoves={selectedId ? currentMovesById[selectedId] ?? [] : []}
            onClose={handleCloseDrawer}
            onRetry={() => {
              if (selectedId !== null) {
                void loadDetail(selectedId, true)
              }
            }}
            onSelectEvolutionNode={(pokemonId) => {
              setSelectedId(pokemonId)
              void loadDetail(pokemonId)
            }}
          />
        ) : null}
      </div>

      <PokemonHoverPopup
        isOpen={hoveredId !== null}
        detail={hoveredDetail}
        loading={hoveredLoading}
        error={hoveredError}
        position={hoverPosition}
        captureCount={hoveredId ? captureCountById[hoveredId] ?? 0 : 0}
      />

    </main>
  )
}

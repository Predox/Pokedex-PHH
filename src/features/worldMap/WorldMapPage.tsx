import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

const TILE_SOURCE_URL = '/worldmap/fullmap.dzi'
const RAW_MAP_URL = '/fullmap.png'

type TileSourceStatus = 'checking' | 'ready' | 'missing' | 'error'

interface ViewerLike {
  destroy: () => void
  addHandler: (eventName: string, handler: () => void) => void
  removeHandler: (eventName: string, handler: () => void) => void
  world: {
    getItemCount: () => number
    getItemAt: (index: number) => {
      getBoundsNoRotate: (current?: boolean) => ViewportRect
    }
  }
  viewport: {
    getZoom: (current?: boolean) => number
    getBoundsNoRotate: (current?: boolean) => ViewportRect
    zoomBy: (factor: number) => void
    zoomTo: (factor: number, refPoint?: unknown, immediately?: boolean) => void
    fitHorizontally: (immediately?: boolean) => void
    fitVertically: (immediately?: boolean) => void
    panTo: (center: ViewportPoint, immediately?: boolean) => void
    applyConstraints: () => void
  }
}

type ViewerFactory = (options: Record<string, unknown>) => ViewerLike

interface ViewportPoint {
  x: number
  y: number
}

interface ViewportRect {
  x: number
  y: number
  width: number
  height: number
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

function hasDefaultExport(value: unknown): value is { default: ViewerFactory } {
  return typeof value === 'object' && value !== null && 'default' in value
}

export function WorldMapPage() {
  const navigate = useNavigate()
  const viewerHostRef = useRef<HTMLDivElement | null>(null)
  const viewerRef = useRef<ViewerLike | null>(null)
  const baseCoverZoomRef = useRef(1)
  const maxZoomRef = useRef(9)
  const constrainingPanRef = useRef(false)
  const [status, setStatus] = useState<TileSourceStatus>('checking')
  const [viewerReady, setViewerReady] = useState(false)
  const [zoomPercent, setZoomPercent] = useState(100)
  const [enterAnimation, setEnterAnimation] = useState(true)

  useEffect(() => {
    document.body.classList.add('worldmap-mode')
    const timerId = window.setTimeout(() => {
      setEnterAnimation(false)
    }, 560)
    return () => {
      window.clearTimeout(timerId)
      document.body.classList.remove('worldmap-mode')
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    async function checkTiles(): Promise<void> {
      try {
        const response = await fetch(TILE_SOURCE_URL, {
          method: 'GET',
          cache: 'no-store',
        })
        if (cancelled) {
          return
        }
        setStatus(response.ok ? 'ready' : 'missing')
      } catch {
        if (!cancelled) {
          setStatus('error')
        }
      }
    }

    void checkTiles()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (status !== 'ready' || !viewerHostRef.current) {
      return
    }

    let cancelled = false
    let viewer: ViewerLike | null = null
    let handleZoom: (() => void) | null = null
    let handlePanLimit: (() => void) | null = null
    let handleOpen: (() => void) | null = null

    function constrainViewportToMap(target: ViewerLike, immediately = true): void {
      if (constrainingPanRef.current || target.world.getItemCount() === 0) {
        return
      }

      const mapBounds = target.world.getItemAt(0).getBoundsNoRotate(true)
      const viewportBounds = target.viewport.getBoundsNoRotate(true)
      const currentCenter = {
        x: viewportBounds.x + viewportBounds.width / 2,
        y: viewportBounds.y + viewportBounds.height / 2,
      }
      const nextCenter = { ...currentCenter }

      if (viewportBounds.width >= mapBounds.width) {
        nextCenter.x = mapBounds.x + mapBounds.width / 2
      } else {
        nextCenter.x = clamp(
          currentCenter.x,
          mapBounds.x + viewportBounds.width / 2,
          mapBounds.x + mapBounds.width - viewportBounds.width / 2,
        )
      }

      if (viewportBounds.height >= mapBounds.height) {
        nextCenter.y = mapBounds.y + mapBounds.height / 2
      } else {
        nextCenter.y = clamp(
          currentCenter.y,
          mapBounds.y + viewportBounds.height / 2,
          mapBounds.y + mapBounds.height - viewportBounds.height / 2,
        )
      }

      if (
        Math.abs(nextCenter.x - currentCenter.x) < 0.00001 &&
        Math.abs(nextCenter.y - currentCenter.y) < 0.00001
      ) {
        return
      }

      constrainingPanRef.current = true
      target.viewport.panTo(nextCenter, immediately)
      constrainingPanRef.current = false
    }

    function applyCoverZoom(target: ViewerLike): void {
      target.viewport.fitHorizontally(true)
      const zoomHorizontal = target.viewport.getZoom(true)
      target.viewport.fitVertically(true)
      const zoomVertical = target.viewport.getZoom(true)
      const coverZoom = Math.max(zoomHorizontal, zoomVertical)
      baseCoverZoomRef.current = coverZoom
      maxZoomRef.current = coverZoom * 9
      target.viewport.zoomTo(coverZoom, undefined, true)
      target.viewport.applyConstraints()
      constrainViewportToMap(target, true)
      setZoomPercent(100)
    }

    async function setupViewer(): Promise<void> {
      const moduleValue = await import('openseadragon')
      if (cancelled || !viewerHostRef.current) {
        return
      }

      const factory = hasDefaultExport(moduleValue)
        ? moduleValue.default
        : (moduleValue as unknown as ViewerFactory)

      viewer = factory({
        element: viewerHostRef.current,
        tileSources: TILE_SOURCE_URL,
        showNavigator: true,
        showNavigationControl: false,
        showZoomControl: false,
        showHomeControl: false,
        showFullPageControl: false,
        visibilityRatio: 1,
        constrainDuringPan: true,
        navigatorAutoFade: false,
        minZoomImageRatio: 1,
        maxZoomPixelRatio: 9,
        blendTime: 0.05,
      })

      viewerRef.current = viewer

      handleZoom = () => {
        if (!viewer) {
          return
        }
        let currentZoom = viewer.viewport.getZoom(true)
        const minZoom = baseCoverZoomRef.current
        const maxZoom = maxZoomRef.current

        if (currentZoom < minZoom) {
          currentZoom = minZoom
          viewer.viewport.zoomTo(minZoom, undefined, true)
        } else if (currentZoom > maxZoom) {
          currentZoom = maxZoom
          viewer.viewport.zoomTo(maxZoom, undefined, true)
        }

        viewer.viewport.applyConstraints()
        constrainViewportToMap(viewer, true)
        const percent = Math.round((currentZoom / minZoom) * 100)
        setZoomPercent(clamp(percent, 100, 900))
      }

      handlePanLimit = () => {
        if (!viewer) {
          return
        }
        constrainViewportToMap(viewer, true)
      }

      handleOpen = () => {
        if (!viewer) {
          return
        }
        applyCoverZoom(viewer)
        handleZoom?.()
        setViewerReady(true)
      }

      viewer.addHandler('zoom', handleZoom)
      viewer.addHandler('pan', handlePanLimit)
      viewer.addHandler('resize', handlePanLimit)
      viewer.addHandler('animation', handlePanLimit)
      viewer.addHandler('open', handleOpen)
    }

    setViewerReady(false)
    setZoomPercent(100)
    void setupViewer()

    return () => {
      cancelled = true
      if (viewer && handleZoom) {
        viewer.removeHandler('zoom', handleZoom)
      }
      if (viewer && handlePanLimit) {
        viewer.removeHandler('pan', handlePanLimit)
        viewer.removeHandler('resize', handlePanLimit)
        viewer.removeHandler('animation', handlePanLimit)
      }
      if (viewer && handleOpen) {
        viewer.removeHandler('open', handleOpen)
      }
      if (viewer) {
        viewer.destroy()
      }
      viewerRef.current = null
    }
  }, [status])

  const handleZoomIn = () => {
    const viewer = viewerRef.current
    if (!viewer) {
      return
    }
    viewer.viewport.zoomBy(1.2)
    viewer.viewport.applyConstraints()
  }

  const handleZoomOut = () => {
    const viewer = viewerRef.current
    if (!viewer) {
      return
    }
    viewer.viewport.zoomBy(1 / 1.2)
    viewer.viewport.applyConstraints()
  }

  const handleReset = () => {
    const viewer = viewerRef.current
    if (!viewer) {
      return
    }
    const baseZoom = baseCoverZoomRef.current
    viewer.viewport.zoomTo(baseZoom, undefined, true)
    viewer.viewport.applyConstraints()
    setZoomPercent(100)
  }

  return (
    <main className="worldmap-fullscreen">
      <section
        className={`worldmap-stage${enterAnimation ? ' entering' : ''}`}
        aria-label="Mapa do mundo Pokemon"
      >
        <button
          type="button"
          className="inline-button worldmap-exit-button"
          onClick={() => navigate('/')}
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="17px" height="17px" viewBox="0 0 1024 1024"><path fill="#fff" d="M195.2 195.2a64 64 0 0 1 90.496 0L512 421.504 738.304 195.2a64 64 0 0 1 90.496 90.496L602.496 512 828.8 738.304a64 64 0 0 1-90.496 90.496L512 602.496 285.696 828.8a64 64 0 0 1-90.496-90.496L421.504 512 195.2 285.696a64 64 0 0 1 0-90.496z"/></svg>

        </button>

        <header className="worldmap-toolbar">
          <p>
            Zoom: <strong>{zoomPercent}%</strong> (maximo 900%)
          </p>
          <div className="worldmap-toolbar-actions">
            <button
              type="button"
              className="inline-button worldmap-action"
              onClick={handleZoomOut}
            >
              -
            </button>
            <button
              type="button"
              className="inline-button worldmap-action"
              onClick={handleZoomIn}
            >
              +
            </button>
            <button
              type="button"
              className="inline-button worldmap-action"
              onClick={handleReset}
            >
              100%
            </button>
          </div>
        </header>

        {status === 'ready' ? (
          <div className={`worldmap-viewport${viewerReady ? ' ready' : ''}`} ref={viewerHostRef}>
            {!viewerReady ? <p className="worldmap-loading">Carregando mapa...</p> : null}
          </div>
        ) : (
          <article className="worldmap-fallback">
            <h2>Tiles do mapa ainda nao foram gerados</h2>
            <p>
              Para nao carregar 120MB de uma vez, gere os tiles Deep Zoom no seu
              ambiente:
            </p>
            <code>npm run map:tiles</code>
            <p>
              Isso cria <strong>/public/worldmap/fullmap.dzi</strong> e os tiles em
              <strong> /public/worldmap/fullmap_files</strong>.
            </p>
            <button
              type="button"
              className="inline-button"
              onClick={() => window.open(RAW_MAP_URL, '_blank', 'noopener,noreferrer')}
            >
              Abrir fullmap.png direto (pesado)
            </button>
            {status === 'error' ? (
              <p className="muted-text">
                Falha ao verificar os tiles. Confira se o arquivo foi gerado.
              </p>
            ) : null}
          </article>
        )}
      </section>
    </main>
  )
}

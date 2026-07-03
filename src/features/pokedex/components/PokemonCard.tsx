import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import { useSiteAudio } from '../../../audio/SiteAudioContext'
import { getPokemonMegaTransformOptions } from '../../../services/pokeApi'
import type {
  PokemonCatalogItem,
  PokemonPreview,
  PokemonTransformOption,
} from '../../../types/pokemon'

interface PokemonCardProps {
  item: PokemonCatalogItem
  preview?: PokemonPreview
  captureCount?: number
  primaryType?: string
  shiny?: boolean
  onHoverStart: (id: number, cardRect: DOMRect) => void
  onHoverEnd: () => void
  onSelect: (id: number) => void
  onBattle: (id: number) => void
  onToggleShiny: (id: number) => void
}

const typePalette: Record<string, { start: string; end: string; ink: string }> = {
  normal: { start: '#e5e6ec', end: '#d5d7df', ink: '#282c33' },
  fire: { start: '#ffb084', end: '#ff885c', ink: '#5a2515' },
  water: { start: '#9bd5ff', end: '#71b8ef', ink: '#163a50' },
  electric: { start: '#ffe27c', end: '#f7c843', ink: '#4d3e05' },
  grass: { start: '#a9e6a8', end: '#81d386', ink: '#173e22' },
  ice: { start: '#b9ebf1', end: '#94dce7', ink: '#184249' },
  fighting: { start: '#e9a58e', end: '#d6836d', ink: '#512116' },
  poison: { start: '#d0b3ff', end: '#b28cea', ink: '#37215b' },
  ground: { start: '#e8c49a', end: '#d8ad7f', ink: '#493117' },
  flying: { start: '#c7d5ff', end: '#aabcf5', ink: '#24315d' },
  psychic: { start: '#ffbdd7', end: '#f294bc', ink: '#5d213f' },
  bug: { start: '#cde48f', end: '#b1d46d', ink: '#314511' },
  rock: { start: '#d9d0b0', end: '#c2b189', ink: '#45391d' },
  ghost: { start: '#bcb9ea', end: '#9a94d5', ink: '#2f2a58' },
  dragon: { start: '#a7b3ff', end: '#8390eb', ink: '#242c67' },
  dark: { start: '#bbb7b4', end: '#9d9692', ink: '#262321' },
  steel: { start: '#cfd8e3', end: '#b3bfce', ink: '#273241' },
  fairy: { start: '#ffd0e8', end: '#f4adce', ink: '#5d2143' },
}

const typeLabelPtBr: Record<string, string> = {
  normal: 'Normal',
  fire: 'Fogo',
  water: 'Agua',
  electric: 'Eletrico',
  grass: 'Planta',
  ice: 'Gelo',
  fighting: 'Lutador',
  poison: 'Veneno',
  ground: 'Terra',
  flying: 'Voador',
  psychic: 'Psiquico',
  bug: 'Inseto',
  rock: 'Pedra',
  ghost: 'Fantasma',
  dragon: 'Dragao',
  dark: 'Sombrio',
  steel: 'Aco',
  fairy: 'Fada',
}

let activeCryAudio: HTMLAudioElement | null = null
const SHINY_TRANSFORM_BURST_MS = 1480
const SHINY_TRANSFORM_TOTAL_MS = 1900
const MEGA_TRANSFORM_BURST_MS = 1040
const MEGA_TRANSFORM_TOTAL_MS = 1450
const SHINY_BURST_PARTICLES = [
  { x: -92, y: -58, size: 8, delay: 0 },
  { x: -62, y: -88, size: 7, delay: 30 },
  { x: -18, y: -102, size: 6, delay: 55 },
  { x: 26, y: -94, size: 7, delay: 24 },
  { x: 72, y: -68, size: 8, delay: 48 },
  { x: 96, y: -14, size: 7, delay: 12 },
  { x: 84, y: 44, size: 8, delay: 68 },
  { x: 42, y: 92, size: 7, delay: 36 },
  { x: -6, y: 102, size: 6, delay: 82 },
  { x: -58, y: 88, size: 8, delay: 18 },
  { x: -94, y: 34, size: 7, delay: 60 },
  { x: -108, y: -8, size: 6, delay: 42 },
] as const
const MEGA_BURST_PARTICLES = [
  { x: -108, y: -20, size: 8, delay: 0, color: '#bffbff' },
  { x: -82, y: -74, size: 7, delay: 30, color: '#76f0ff' },
  { x: -22, y: -106, size: 6, delay: 56, color: '#fff4ac' },
  { x: 28, y: -94, size: 8, delay: 18, color: '#ffffff' },
  { x: 84, y: -62, size: 7, delay: 64, color: '#73d4ff' },
  { x: 104, y: -6, size: 8, delay: 38, color: '#e8ffff' },
  { x: 88, y: 58, size: 7, delay: 78, color: '#ffdca8' },
  { x: 22, y: 102, size: 8, delay: 42, color: '#ffffff' },
  { x: -40, y: 92, size: 7, delay: 86, color: '#8ef2ff' },
  { x: -92, y: 46, size: 8, delay: 22, color: '#fff7d9' },
  { x: -56, y: 2, size: 6, delay: 72, color: '#9efcff' },
  { x: 56, y: 14, size: 6, delay: 12, color: '#fff3b8' },
] as const

export function PokemonCard({
  item,
  preview,
  captureCount = 0,
  primaryType,
  shiny = false,
  onHoverStart,
  onHoverEnd,
  onSelect,
  onBattle,
  onToggleShiny,
}: PokemonCardProps) {
  const { playAudio } = useSiteAudio()
  const [transformOptions, setTransformOptions] = useState<PokemonTransformOption[]>([])
  const [activeTransformId, setActiveTransformId] = useState<number | null>(null)
  const [pendingTransformId, setPendingTransformId] = useState<number | null>(null)
  const [shinyTransformPhase, setShinyTransformPhase] = useState<'idle' | 'charging' | 'burst'>(
    'idle',
  )
  const [megaTransformPhase, setMegaTransformPhase] = useState<'idle' | 'charging' | 'burst'>(
    'idle',
  )
  const burstTimerRef = useRef<number | null>(null)
  const finishTimerRef = useRef<number | null>(null)
  const megaBurstTimerRef = useRef<number | null>(null)
  const megaFinishTimerRef = useRef<number | null>(null)
  const activeTransform =
    transformOptions.find((option) => option.id === activeTransformId) ?? null
  const displayBaseStats = activeTransform?.baseStats ?? preview?.baseStats
  const displayTypes =
    activeTransform?.types.length ? activeTransform.types : (preview?.types ?? [])
  const displayName = activeTransform?.displayName ?? item.displayName

  const tone = typePalette[primaryType ?? 'normal'] ?? typePalette.normal
  const spriteFallback = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${item.id}.png`
  const shinyAnimatedSpriteUrl = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-v/black-white/animated/shiny/${item.id}.gif`
  const shinyStaticSpriteUrl = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/shiny/${item.id}.png`
  const shinyArtworkSpriteUrl = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/shiny/${item.id}.png`
  const displayedSpriteUrl = activeTransform
    ? shiny
      ? activeTransform.shinySpriteUrl ??
        activeTransform.shinyFallbackSpriteUrl ??
        activeTransform.spriteUrl
      : activeTransform.spriteUrl
    : shiny
      ? shinyAnimatedSpriteUrl
      : item.spriteUrl
  const isShinyTransforming = shinyTransformPhase !== 'idle'
  const isMegaTransforming = megaTransformPhase !== 'idle'
  const isTransforming = isShinyTransforming || isMegaTransforming
  const cardStyle = {
    '--card-start': tone.start,
    '--card-end': tone.end,
    '--card-ink': tone.ink,
  } as CSSProperties

  const clearShinyTransformTimers = () => {
    if (burstTimerRef.current !== null) {
      window.clearTimeout(burstTimerRef.current)
      burstTimerRef.current = null
    }
    if (finishTimerRef.current !== null) {
      window.clearTimeout(finishTimerRef.current)
      finishTimerRef.current = null
    }
  }

  const clearMegaTransformTimers = () => {
    if (megaBurstTimerRef.current !== null) {
      window.clearTimeout(megaBurstTimerRef.current)
      megaBurstTimerRef.current = null
    }
    if (megaFinishTimerRef.current !== null) {
      window.clearTimeout(megaFinishTimerRef.current)
      megaFinishTimerRef.current = null
    }
  }

  useEffect(() => {
    return () => {
      clearShinyTransformTimers()
      clearMegaTransformTimers()
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    clearShinyTransformTimers()
    clearMegaTransformTimers()
    setShinyTransformPhase('idle')
    setMegaTransformPhase('idle')
    setActiveTransformId(null)
    setPendingTransformId(null)
    setTransformOptions([])

    void getPokemonMegaTransformOptions(item.id)
      .then((options) => {
        if (!cancelled) {
          setTransformOptions(options)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setTransformOptions([])
        }
      })

    return () => {
      cancelled = true
      clearShinyTransformTimers()
      clearMegaTransformTimers()
    }
  }, [item.id])

  const handlePlayCry = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    if (!item.cryUrl) {
      return
    }

    if (activeCryAudio) {
      activeCryAudio.pause()
      activeCryAudio.currentTime = 0
      activeCryAudio = null
    }

    const cryAudio = playAudio(item.cryUrl, { multiplier: 0.75 })
    if (!cryAudio) {
      return
    }
    activeCryAudio = cryAudio
    cryAudio.addEventListener('ended', () => {
      if (activeCryAudio === cryAudio) {
        activeCryAudio = null
      }
    })
  }

  const handleBattleClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    onBattle(item.id)
  }

  const handleTransformClick = (
    event: MouseEvent<HTMLButtonElement>,
    transformId: number,
  ) => {
    event.stopPropagation()
    if (isTransforming) {
      return
    }

    const nextTransformId = activeTransformId === transformId ? null : transformId
    const nextTransform =
      transformOptions.find((option) => option.id === nextTransformId) ?? null

    if (nextTransform) {
      const urlsToPreload = shiny
        ? [
            nextTransform.shinySpriteUrl,
            nextTransform.shinyFallbackSpriteUrl,
            nextTransform.spriteUrl,
            nextTransform.fallbackSpriteUrl,
          ]
        : [nextTransform.spriteUrl, nextTransform.fallbackSpriteUrl]

      urlsToPreload.filter(Boolean).forEach((url) => {
        const preload = new Image()
        preload.decoding = 'async'
        preload.src = url as string
      })
    }

    clearMegaTransformTimers()
    setPendingTransformId(nextTransformId)
    setMegaTransformPhase('charging')

    megaBurstTimerRef.current = window.setTimeout(() => {
      setMegaTransformPhase('burst')
      setActiveTransformId(nextTransformId)
      megaBurstTimerRef.current = null
    }, MEGA_TRANSFORM_BURST_MS)

    megaFinishTimerRef.current = window.setTimeout(() => {
      setMegaTransformPhase('idle')
      setPendingTransformId(null)
      megaFinishTimerRef.current = null
    }, MEGA_TRANSFORM_TOTAL_MS)
  }

  const handleShinyClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    if (isTransforming) {
      return
    }

    if (!shiny) {
      const shinyPreloadTargets = activeTransform
        ? [
            activeTransform.shinySpriteUrl,
            activeTransform.shinyFallbackSpriteUrl,
            activeTransform.spriteUrl,
            activeTransform.fallbackSpriteUrl,
          ]
        : [shinyAnimatedSpriteUrl, shinyStaticSpriteUrl, shinyArtworkSpriteUrl]

      shinyPreloadTargets.filter(Boolean).forEach((url) => {
        const preload = new Image()
        preload.decoding = 'async'
        preload.src = url as string
      })
    }

    clearShinyTransformTimers()
    setShinyTransformPhase('charging')

    burstTimerRef.current = window.setTimeout(() => {
      setShinyTransformPhase('burst')
      onToggleShiny(item.id)
      burstTimerRef.current = null
    }, SHINY_TRANSFORM_BURST_MS)

    finishTimerRef.current = window.setTimeout(() => {
      setShinyTransformPhase('idle')
      finishTimerRef.current = null
    }, SHINY_TRANSFORM_TOTAL_MS)
  }

  return (
    <article
      className="pokemon-card"
      style={cardStyle}
      onMouseEnter={(event) =>
        onHoverStart(item.id, event.currentTarget.getBoundingClientRect())
      }
      onMouseLeave={onHoverEnd}
      onFocus={(event) =>
        onHoverStart(item.id, event.currentTarget.getBoundingClientRect())
      }
      onBlur={onHoverEnd}
      onClick={() => onSelect(item.id)}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onSelect(item.id)
        }
      }}
      aria-label={`Abrir detalhes de ${displayName}`}
      data-testid={`pokemon-card-${item.id}`}
    >
      <div className="pokemon-card-topline">
        <div className="card-id-block">
          <span className="dex-number">#{String(item.id).padStart(4, '0')}</span>
          {captureCount > 0 ? (
            <span className="pokemon-captured-badge">x{captureCount}</span>
          ) : null}
        </div>
        <span className="generation-tag">G{item.generation}</span>
      </div>

      <h4 className="pokemon-card-title">{displayName}</h4>

      <div className="card-type-mini-stack card-type-rail" aria-label="Tipos do pokemon">
        {displayTypes.length ? (
          displayTypes.map((typeIcon) => {
            const typeLabel = typeLabelPtBr[typeIcon.type] ?? typeIcon.type
            return (
              <span
                key={`${item.id}-${activeTransform?.id ?? 'base'}-${typeIcon.type}`}
                className="card-type-mini"
                title={typeLabel}
                aria-label={typeLabel}
              >
                {typeIcon.iconUrl ? (
                  <img
                    src={typeIcon.iconUrl}
                    alt={`Icone do tipo ${typeLabel}`}
                    loading="lazy"
                  />
                ) : (
                  <span className="card-type-mini-fallback" aria-hidden="true">
                    {typeLabel.slice(0, 1).toUpperCase()}
                  </span>
                )}
              </span>
            )
          })
        ) : primaryType ? (
          <span
            className="card-type-mini placeholder"
            title={typeLabelPtBr[primaryType] ?? primaryType}
            aria-label={typeLabelPtBr[primaryType] ?? primaryType}
          >
            <span className="card-type-mini-fallback" aria-hidden="true">
              {(typeLabelPtBr[primaryType] ?? primaryType).slice(0, 1).toUpperCase()}
            </span>
          </span>
        ) : null}
      </div>

      <div className="card-showcase" aria-label="Status base">
        <div className="card-stat-anchor card-stat-anchor-left-top">
          <span className="card-stat-label">HP</span>
          <strong className="card-stat-value">
            {displayBaseStats ? displayBaseStats.hp : '--'}
          </strong>
        </div>
        <div className="card-stat-anchor card-stat-anchor-left-middle">
          <span className="card-stat-label">ATK</span>
          <strong className="card-stat-value">
            {displayBaseStats ? displayBaseStats.attack : '--'}
          </strong>
        </div>
        <div className="card-stat-anchor card-stat-anchor-left-bottom">
          <span className="card-stat-label">DEF</span>
          <strong className="card-stat-value">
            {displayBaseStats ? displayBaseStats.defense : '--'}
          </strong>
        </div>
        <div
          className={`card-sprite-stage${
            shinyTransformPhase === 'charging'
              ? ' shiny-transform-charge'
              : shinyTransformPhase === 'burst'
                ? ' shiny-transform-burst'
                : ''
          }${
            megaTransformPhase === 'charging'
              ? ' mega-transform-charge'
              : megaTransformPhase === 'burst'
                ? ' mega-transform-burst'
                : ''
          }`}
        >
          {isShinyTransforming ? <span className="card-shiny-aura" aria-hidden="true" /> : null}
          {isMegaTransforming ? <span className="card-mega-aura" aria-hidden="true" /> : null}
          <img
            key={displayedSpriteUrl}
            src={displayedSpriteUrl}
            alt={shiny ? `${displayName} shiny` : displayName}
            className="pokemon-thumb"
            loading="lazy"
            decoding="async"
            width={160}
            height={160}
            onError={(event) => {
              const img = event.currentTarget
              if (activeTransform) {
                const fallbackStep = Number(img.dataset.fallbackStep ?? '0')
                if (shiny && fallbackStep === 0) {
                  img.dataset.fallbackStep = '1'
                  img.src =
                    activeTransform.shinyFallbackSpriteUrl ??
                    activeTransform.fallbackSpriteUrl
                  return
                }
                if (fallbackStep <= 1) {
                  img.dataset.fallbackStep = '2'
                  img.src = activeTransform.fallbackSpriteUrl
                }
                return
              }

              if (shiny) {
                const fallbackStep = Number(img.dataset.fallbackStep ?? '0')
                if (fallbackStep === 0) {
                  img.dataset.fallbackStep = '1'
                  img.src = shinyStaticSpriteUrl
                  return
                }
                if (fallbackStep === 1) {
                  img.dataset.fallbackStep = '2'
                  img.src = shinyArtworkSpriteUrl
                  return
                }
                if (fallbackStep === 2) {
                  img.dataset.fallbackStep = '3'
                  img.src = spriteFallback
                  return
                }
                return
              }

              if (img.dataset.fallbackApplied === '1') {
                return
              }
              img.dataset.fallbackApplied = '1'
              img.src = spriteFallback
            }}
          />
          {transformOptions.length > 0 ? (
            <div className="card-transform-rail" aria-label="Transformacoes mega">
              {transformOptions.map((option) => {
                const isActive = activeTransformId === option.id
                const isPending = pendingTransformId === option.id && isMegaTransforming
                const buttonTitle = isActive
                  ? `Voltar de ${option.displayName}`
                  : `Transformar em ${option.displayName}`

                return (
                  <button
                    key={option.id}
                    type="button"
                    className={`card-transform-button${isActive ? ' active' : ''}${
                      isPending ? ' pending' : ''
                    }`}
                    onClick={(event) => handleTransformClick(event, option.id)}
                    onKeyDown={(event) => event.stopPropagation()}
                    aria-label={buttonTitle}
                    aria-pressed={isActive}
                    disabled={isTransforming}
                    title={buttonTitle}
                  >
                    <span>{option.label}</span>
                  </button>
                )
              })}
            </div>
          ) : null}
          {shinyTransformPhase === 'burst' ? (
            <>
              <span className="card-shiny-burst-flash" aria-hidden="true" />
              <div className="card-shiny-particles" aria-hidden="true">
                {SHINY_BURST_PARTICLES.map((particle, index) => (
                  <span
                    key={`${item.id}-shiny-particle-${index}`}
                    className="card-shiny-particle"
                    style={
                      {
                        '--spark-x': `${particle.x}px`,
                        '--spark-y': `${particle.y}px`,
                        '--spark-size': `${particle.size}px`,
                        '--spark-delay': `${particle.delay}ms`,
                      } as CSSProperties
                    }
                  />
                ))}
              </div>
            </>
          ) : null}
          {megaTransformPhase === 'burst' ? (
            <>
              <span className="card-mega-burst-flash" aria-hidden="true" />
              <div className="card-mega-particles" aria-hidden="true">
                {MEGA_BURST_PARTICLES.map((particle, index) => (
                  <span
                    key={`${item.id}-mega-particle-${index}`}
                    className="card-mega-particle"
                    style={
                      {
                        '--mega-spark-x': `${particle.x}px`,
                        '--mega-spark-y': `${particle.y}px`,
                        '--mega-spark-size': `${particle.size}px`,
                        '--mega-spark-delay': `${particle.delay}ms`,
                        '--mega-spark-color': particle.color,
                      } as CSSProperties
                    }
                  />
                ))}
              </div>
            </>
          ) : null}
        </div>
      </div>

      <div className="card-actions">
        <button
          type="button"
          className="card-cry-button"
          onClick={handlePlayCry}
          onKeyDown={(event) => event.stopPropagation()}
          aria-label={`Tocar som de ${displayName}`}
          title={`Tocar som de ${displayName}`}
        >
          <svg viewBox="0 0 24 24" role="presentation" aria-hidden="true">
            <path d="M3 10v4h4l5 4V6L7 10H3z" />
            <path d="M16 9a4 4 0 0 1 0 6" />
            <path d="M18.5 6.5a7.5 7.5 0 0 1 0 11" />
          </svg>
        </button>

        <button
          type="button"
          className="card-battle-button"
          onClick={handleBattleClick}
          onKeyDown={(event) => event.stopPropagation()}
          aria-label={`Abrir batalha com ${displayName}`}
          title={`Batalhar com ${displayName}`}
        >
          <svg viewBox="0 0 24 24" role="presentation" aria-hidden="true">
            <path d="M14.5 5.5 18.5 9.5M5.5 18.5l4-4M7.5 4.5l12 12M16.5 4.5l3 3-12 12-3-3z" />
          </svg>
          <span>Batalha</span>
        </button>

        <button
          type="button"
          className={`card-shiny-button${shiny ? ' active' : ''}`}
          onClick={handleShinyClick}
          onKeyDown={(event) => event.stopPropagation()}
          aria-label={`${shiny ? 'Desativar' : 'Ativar'} shiny de ${displayName}`}
          aria-pressed={shiny}
          aria-busy={isTransforming}
          disabled={isTransforming}
          title={`${shiny ? 'Voltar para normal' : 'Ver shiny'} de ${displayName}`}
        >
          <svg viewBox="0 0 24 24" role="presentation" aria-hidden="true">
            <path d="M10 4C10 7.31371 7.31371 10 4 10C7.31371 10 10 12.6863 10 16C10 12.6863 12.6863 10 16 10C12.6863 10 10 7.31371 10 4Z" />
            <path d="M17.5 15C17.5 16.3807 16.3807 17.5 15 17.5C16.3807 17.5 17.5 18.6193 17.5 20C17.5 18.6193 18.6193 17.5 20 17.5C18.6193 17.5 17.5 16.3807 17.5 15Z" />
          </svg>
        </button>
      </div>
    </article>
  )
}

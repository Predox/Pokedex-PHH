import { useEffect, useMemo, useState, type ReactNode, type Ref } from 'react'
import type { PokemonDetail } from '../../../types/pokemon'
import { TypePill } from './TypePill'

const POKE_BALL_SPRITE_URL =
  'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/poke-ball.png'
const GREAT_BALL_SPRITE_URL =
  'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/great-ball.png'
const ULTRA_BALL_SPRITE_URL =
  'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/ultra-ball.png'

interface PokemonDrawerProps {
  isOpen: boolean
  detail: PokemonDetail | null
  loading: boolean
  error: string | null
  captureCount?: number
  currentMoves?: Array<{ displayName: string }>
  embedded?: boolean
  embeddedRef?: Ref<HTMLElement>
  onClose: () => void
  onRetry: () => void
  onSelectEvolutionNode: (pokemonId: number) => void
}

interface StatInfoCardProps {
  label: string
  value: string
  icon: ReactNode
}

function DetailList({ values }: { values: string[] }) {
  if (values.length === 0) {
    return <p className="muted-text">Sem dados disponiveis.</p>
  }

  return (
    <ul className="pill-list">
      {values.map((value) => (
        <li key={value}>{value}</li>
      ))}
    </ul>
  )
}

function StatInfoCard({ label, value, icon }: StatInfoCardProps) {
  return (
    <article className="stat-card">
      <span className="stat-icon" aria-hidden="true">
        {icon}
      </span>
      <div className="stat-copy">
        <span className="stat-label">{label}</span>
        <strong className="stat-value">{value}</strong>
      </div>
    </article>
  )
}

function formatEvolutionHint(detail: PokemonDetail, node: PokemonDetail['evolutionLine'][number]): string {
  if (detail.id === node.id) {
    return 'Forma atual'
  }

  const requirement = node.requirement
  if (!requirement) {
    return 'Forma base'
  }

  if (requirement.minLevel !== null) {
    return `Nv. ${requirement.minLevel}`
  }

  if (requirement.itemName) {
    return `Item: ${requirement.itemName.replace(/-/g, ' ')}`
  }

  if (requirement.trigger === 'trade') {
    return 'Troca'
  }

  if (requirement.timeOfDay) {
    return `Horario: ${requirement.timeOfDay}`
  }

  if (requirement.trigger) {
    return requirement.trigger.replace(/-/g, ' ')
  }

  return 'Evolucao especial'
}

export function PokemonDrawer({
  isOpen,
  detail,
  loading,
  error,
  captureCount = 0,
  currentMoves = [],
  embedded = false,
  embeddedRef,
  onClose,
  onRetry,
  onSelectEvolutionNode,
}: PokemonDrawerProps) {
  const [showAllMoves, setShowAllMoves] = useState(false)

  useEffect(() => {
    setShowAllMoves(false)
  }, [detail?.id])

  const visibleMoves = useMemo(() => {
    if (!detail) return []
    return showAllMoves ? detail.moves : detail.moves.slice(0, 12)
  }, [detail, showAllMoves])

  const drawerContent = (
    <>
      <header className="drawer-header">
        <div>
          <p className="drawer-kicker">Ficha do Treinador</p>
          <h2>
            {detail ? `${detail.displayName} #${String(detail.id).padStart(4, '0')}` : 'Detalhes'}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="ghost-button drawer-close-button"
          aria-label="Fechar detalhes"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="20px" height="20px" viewBox="0 0 1024 1024"><path fill="#fff" d="M195.2 195.2a64 64 0 0 1 90.496 0L512 421.504 738.304 195.2a64 64 0 0 1 90.496 90.496L602.496 512 828.8 738.304a64 64 0 0 1-90.496 90.496L512 602.496 285.696 828.8a64 64 0 0 1-90.496-90.496L421.504 512 195.2 285.696a64 64 0 0 1 0-90.496z"/></svg>
        </button>
      </header>

      {loading ? (
        <section className="drawer-body drawer-loading-body" aria-label="Carregando detalhes completos">
          <div className="drawer-loading-stack">
            <div className="drawer-pokeball-loader" aria-hidden="true">
              <img src={POKE_BALL_SPRITE_URL} alt="" />
              <img src={GREAT_BALL_SPRITE_URL} alt="" />
              <img src={ULTRA_BALL_SPRITE_URL} alt="" />
            </div>
            <p className="drawer-loading-title">Carregando...</p>
          </div>
        </section>
      ) : null}

      {!loading && error ? (
        <section className="drawer-body">
          <p>{error}</p>
          <button type="button" onClick={onRetry}>
            Tentar novamente
          </button>
        </section>
      ) : null}

      {!loading && !error && detail ? (
        <section className="drawer-body">
          <div className="drawer-top-card">
            <div className="drawer-identity">
              <img
                src={detail.spriteUrl}
                alt={detail.displayName}
                className="drawer-sprite"
                loading="eager"
                decoding="async"
                width={128}
                height={128}
              />
              <div className="drawer-nameplate">
                <h3>{detail.displayName}</h3>
                <p>Registro #{String(detail.id).padStart(4, '0')}</p>
                {captureCount > 0 ? <p>Capturado x{captureCount}</p> : null}
              </div>
              <div className="type-stack">
                {detail.types.map((typeIcon) => (
                  <TypePill key={typeIcon.type} typeIcon={typeIcon} />
                ))}
              </div>
            </div>
            <div className="drawer-meta">
              <div className="stats-grid">
                <StatInfoCard
                  label="Altura"
                  value={`${detail.heightM} m`}
                  icon={
                    <svg viewBox="0 0 24 24" role="presentation">
                      <path d="M12 4v16M8 8l4-4 4 4M8 16l4 4 4-4" />
                    </svg>
                  }
                />
                <StatInfoCard
                  label="Peso"
                  value={`${detail.weightKg} kg`}
                  icon={
                    <svg viewBox="0 0 24 24" role="presentation">
                      <path d="M7 10h10l1 8H6l1-8zm3-3a2 2 0 1 1 4 0" />
                    </svg>
                  }
                />
                <StatInfoCard
                  label="Habitat"
                  value={detail.habitat ?? 'Habitat nao disponivel.'}
                  icon={
                    <svg viewBox="0 0 24 24" role="presentation">
                      <path d="M3 18h18M5 18V9l5 4 4-6 5 11" />
                    </svg>
                  }
                />
                <StatInfoCard
                  label="Captura"
                  value={
                    detail.captureRate !== null
                      ? `${detail.captureDifficulty} (${detail.captureRate})`
                      : `${detail.captureDifficulty} (sem taxa)`
                  }
                  icon={
                    <svg viewBox="0 0 24 24" role="presentation">
                      <path d="M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18Zm0 0v18M3 12h18" />
                    </svg>
                  }
                />
                <StatInfoCard
                  label="Classe"
                  value={detail.isLegendary ? 'Lendario' : detail.isMythical ? 'Mitico' : 'Comum'}
                  icon={
                    <svg viewBox="0 0 24 24" role="presentation">
                      <path d="m12 4 2.3 4.7L19 9.4l-3.5 3.4.8 4.8L12 15l-4.3 2.6.8-4.8L5 9.4l4.7-.7L12 4z" />
                    </svg>
                  }
                />
                <StatInfoCard
                  label="Tipos"
                  value={`${detail.types.length} tipo(s)`}
                  icon={
                    <svg viewBox="0 0 24 24" role="presentation">
                      <path d="M6 5h6l7 7-6 6-7-7V5zM9 9h.01" />
                    </svg>
                  }
                />
              </div>
            </div>
          </div>

          <section className="info-section">
            <h3>Fraquezas do Pokemon</h3>
            {detail.weaknesses.length === 0 ? (
              <p className="muted-text">Sem fraquezas relevantes conhecidas.</p>
            ) : (
              <div className="weakness-list">
                {detail.weaknesses.map((weakness) => (
                  <div key={weakness.type} className="weakness-pill">
                    <TypePill typeIcon={{ type: weakness.type, iconUrl: weakness.iconUrl }} />
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="info-section">
            <h3>Forte Contra Elementos</h3>
            {detail.strengths.length === 0 ? (
              <p className="muted-text">Sem vantagens de elemento registradas.</p>
            ) : (
              <div className="weakness-list">
                {detail.strengths.map((strength) => (
                  <div key={strength.type} className="weakness-pill">
                    <TypePill typeIcon={{ type: strength.type, iconUrl: strength.iconUrl }} />
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="info-section">
            <h3>Habitos Naturais</h3>
            <DetailList values={detail.lore.habits} />
          </section>

          <section className="info-section">
            <h3>Comportamento</h3>
            <DetailList values={detail.lore.behaviors} />
          </section>

          <section className="info-section">
            <h3>Lendas e Curiosidades</h3>
            <DetailList values={detail.lore.legends} />
          </section>

          <section className="info-section">
            <h3>Linha evolutiva</h3>
            <div className="evolution-line">
              {detail.evolutionLine.map((node) => (
                <button
                  key={node.id}
                  type="button"
                  className={`evolution-node${detail.id === node.id ? ' active' : ''}`}
                  onClick={() => onSelectEvolutionNode(node.id)}
                >
                  <img src={node.spriteUrl} alt={node.displayName} loading="lazy" />
                  <strong>{node.displayName}</strong>
                  <span>{formatEvolutionHint(detail, node)}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="info-section">
            <h3>Locais de encontro</h3>
            {detail.encounterLocations.length === 0 ? (
              <p className="muted-text">Sem registros de encontro.</p>
            ) : (
              <ul className="locations-list">
                {detail.encounterLocations.map((location) => (
                  <li key={location.area}>
                    <strong>{location.area}</strong>
                    <span>{location.methods.join(', ')}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="info-section">
            <h3>Golpes conhecidos na especie</h3>
            <DetailList values={visibleMoves} />
            {detail.moves.length > 12 ? (
              <button
                type="button"
                className="inline-button"
                onClick={() => setShowAllMoves((previous) => !previous)}
              >
                {showAllMoves ? 'Mostrar menos' : 'Mostrar todos'}
              </button>
            ) : null}
          </section>

          {currentMoves.length > 0 ? (
            <section className="info-section">
              <h3>Golpes vistos em exemplares capturados</h3>
              <DetailList values={currentMoves.map((move) => move.displayName)} />
            </section>
          ) : null}
        </section>
      ) : null}
    </>
  )

  if (embedded) {
    return (
      <aside
        className={`pokedex-side-drawer${isOpen ? ' is-open' : ' is-closing'}`}
        role="dialog"
        aria-modal="false"
        aria-hidden={!isOpen}
        aria-label="Detalhes do Pokemon"
        ref={embeddedRef}
      >
        <div className="pokedex-console-top pokedex-side-drawer-top" aria-hidden="true">
          <span className="pokedex-lens pokedex-lens-main" />
          <span className="pokedex-lens pokedex-lens-alert" />
          <span className="pokedex-lens pokedex-lens-warn" />
          <span className="pokedex-lens pokedex-lens-ok" />
          <div className="pokedex-speaker-grill">
            <span />
            <span />
            <span />
            <span />
          </div>
        </div>
        <div className="pokedex-console-body pokedex-side-drawer-body">
          <section className="drawer-panel drawer-panel-embedded">{drawerContent}</section>
        </div>
      </aside>
    )
  }

  return (
    <div
      className={`drawer-overlay${isOpen ? ' is-open' : ' is-closing'}`}
      aria-hidden={!isOpen}
      onClick={onClose}
    >
      <aside
        className={`drawer-panel${isOpen ? ' is-open' : ' is-closing'}`}
        role="dialog"
        aria-modal="true"
        aria-label="Detalhes do Pokemon"
        onClick={(event) => event.stopPropagation()}
      >
        {drawerContent}
      </aside>
    </div>
  )
}

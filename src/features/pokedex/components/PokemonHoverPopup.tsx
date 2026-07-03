import type { PokemonPreview } from '../../../types/pokemon'
import { TypePill } from './TypePill'

interface PopupPosition {
  top: number
  left: number
}

interface PokemonHoverPopupProps {
  isOpen: boolean
  loading: boolean
  error: string | null
  detail: PokemonPreview | null
  position: PopupPosition
  captureCount?: number
}

export function PokemonHoverPopup({
  isOpen,
  loading,
  error,
  detail,
  position,
  captureCount = 0,
}: PokemonHoverPopupProps) {
  if (!isOpen) {
    return null
  }

  const spriteFallback =
    detail !== null
      ? `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${detail.id}.png`
      : ''

  return (
    <aside
      className="hover-popup"
      style={{ top: position.top, left: position.left }}
      aria-live="polite"
      data-testid="hover-popup"
    >
      {loading ? (
        <p>Carregando preview...</p>
      ) : null}

      {!loading && error ? <p>{error}</p> : null}

      {!loading && !error && detail ? (
        <>
          <div className="popup-main">
            <img
              src={detail.spriteUrl}
              alt={detail.displayName}
              className="popup-sprite"
              loading="lazy"
              decoding="async"
              width={72}
              height={72}
              onError={(event) => {
                const img = event.currentTarget
                if (img.dataset.fallbackApplied === '1') {
                  return
                }
                img.dataset.fallbackApplied = '1'
                img.src = spriteFallback
              }}
            />
            <header className="popup-headline">
              <strong>{detail.displayName}</strong>
              <span>#{String(detail.id).padStart(4, '0')}</span>
            </header>
          </div>
          {captureCount > 0 ? (
            <p className="popup-capture-chip">Capturado x{captureCount}</p>
          ) : null}
          <div className="popup-types">
            {detail.types.map((typeIcon) => (
              <TypePill key={typeIcon.type} typeIcon={typeIcon} />
            ))}
          </div>
          <div className="popup-stats">
            <span>Altura: {detail.heightM} m</span>
            <span>Peso: {detail.weightKg} kg</span>
          </div>
          <div className="popup-base-stats">
            <span>
              HP <strong>{detail.baseStats.hp}</strong>
            </span>
            <span>
              ATK <strong>{detail.baseStats.attack}</strong>
            </span>
            <span>
              DEF <strong>{detail.baseStats.defense}</strong>
            </span>
            <span>
              SP.ATK <strong>{detail.baseStats.specialAttack}</strong>
            </span>
            <span>
              SP.DEF <strong>{detail.baseStats.specialDefense}</strong>
            </span>
            <span>
              SPEED <strong>{detail.baseStats.speed}</strong>
            </span>
          </div>
        </>
      ) : null}
    </aside>
  )
}

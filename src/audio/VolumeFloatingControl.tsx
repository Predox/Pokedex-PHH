import { useSiteAudio } from './SiteAudioContext'

export function VolumeFloatingControl() {
  const { volume, muted, effectiveVolume, setVolume, toggleMute } = useSiteAudio()
  const percent = Math.round(effectiveVolume * 100)

  return (
    <div className="volume-fab-wrap">
      <div className="volume-fab-panel" role="group" aria-label="Controle de volume">
        <span>Volume do site</span>
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={Math.round(volume * 100)}
          onChange={(event) => setVolume(Number(event.target.value) / 100)}
          aria-label="Ajustar volume do site"
        />
        <small>{muted ? 'Mudo' : `${percent}%`}</small>
      </div>

      <button
        type="button"
        className={`volume-fab-button${muted ? ' muted' : ''}`}
        onClick={toggleMute}
        aria-label={muted ? 'Ativar som do site' : 'Mutar som do site'}
        title={muted ? 'Ativar som' : 'Mutar som'}
      >
        <svg viewBox="0 0 24 24" role="presentation" aria-hidden="true">
          <path d="M3 10v4h4l5 4V6L7 10H3z" />
          <path d="M16 9a4 4 0 0 1 0 6" />
          <path d="M18.5 6.5a7.5 7.5 0 0 1 0 11" />
          {muted ? <line x1="4" y1="4" x2="20" y2="20" /> : null}
        </svg>
      </button>
    </div>
  )
}

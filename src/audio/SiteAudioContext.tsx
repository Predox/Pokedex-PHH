import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react'

const STORAGE_KEY = 'pokedex-phh:site-audio:v1'

interface SiteAudioContextValue {
  volume: number
  muted: boolean
  effectiveVolume: number
  setVolume: (volume: number) => void
  toggleMute: () => void
  playAudio: (
    url: string,
    options?: {
      multiplier?: number
    },
  ) => HTMLAudioElement | null
}

const SiteAudioContext = createContext<SiteAudioContextValue | null>(null)

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

function canUseStorage(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
}

function readStoredAudioSettings(): { volume: number; muted: boolean } {
  if (!canUseStorage()) {
    return { volume: 0.75, muted: false }
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return { volume: 0.75, muted: false }
    }
    const parsed = JSON.parse(raw) as { volume?: number; muted?: boolean }
    return {
      volume: clamp(Number(parsed.volume ?? 0.75), 0, 1),
      muted: Boolean(parsed.muted),
    }
  } catch {
    return { volume: 0.75, muted: false }
  }
}

function writeStoredAudioSettings(volume: number, muted: boolean): void {
  if (!canUseStorage()) {
    return
  }
  window.localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      volume: clamp(volume, 0, 1),
      muted,
    }),
  )
}

export function SiteAudioProvider({ children }: PropsWithChildren) {
  const initial = useMemo(() => readStoredAudioSettings(), [])
  const [volume, setVolumeState] = useState(initial.volume)
  const [muted, setMuted] = useState(initial.muted)
  const activeAudiosRef = useRef(new Map<HTMLAudioElement, number>())
  const effectiveVolume = muted ? 0 : volume

  useEffect(() => {
    writeStoredAudioSettings(volume, muted)
  }, [muted, volume])

  useEffect(() => {
    activeAudiosRef.current.forEach((multiplier, audio) => {
      audio.volume = clamp(effectiveVolume * multiplier, 0, 1)
    })
  }, [effectiveVolume])

  const setVolume = useCallback((nextVolume: number) => {
    const normalized = clamp(nextVolume, 0, 1)
    setVolumeState(normalized)
    if (normalized > 0) {
      setMuted(false)
    }
  }, [])

  const toggleMute = useCallback(() => {
    setMuted((previous) => !previous)
  }, [])

  const playAudio = useCallback(
    (
      url: string,
      options?: {
        multiplier?: number
      },
    ): HTMLAudioElement | null => {
      if (!url) {
        return null
      }

      const multiplier = clamp(options?.multiplier ?? 1, 0, 1)
      const audio = new Audio(url)
      const activeAudios = activeAudiosRef.current
      const cleanup = () => {
        activeAudios.delete(audio)
      }

      activeAudios.set(audio, multiplier)
      audio.volume = clamp(effectiveVolume * multiplier, 0, 1)
      audio.addEventListener('ended', cleanup, { once: true })
      audio.addEventListener('error', cleanup, { once: true })
      void audio.play().catch(() => {
        cleanup()
      })
      return audio
    },
    [effectiveVolume],
  )

  const value = useMemo<SiteAudioContextValue>(
    () => ({
      volume,
      muted,
      effectiveVolume,
      setVolume,
      toggleMute,
      playAudio,
    }),
    [effectiveVolume, muted, playAudio, setVolume, toggleMute, volume],
  )

  return <SiteAudioContext.Provider value={value}>{children}</SiteAudioContext.Provider>
}

export function useSiteAudio(): SiteAudioContextValue {
  const value = useContext(SiteAudioContext)
  if (!value) {
    return {
      volume: 0.75,
      muted: false,
      effectiveVolume: 0.75,
      setVolume: () => {
        // no-op fallback outside provider
      },
      toggleMute: () => {
        // no-op fallback outside provider
      },
      playAudio: () => null,
    }
  }
  return value
}

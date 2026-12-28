import { useEffect, useMemo, useState } from 'react'
import { DEVICE, isNative } from '../lib/nativeFetch'
import { askPermission } from '../lib/notify'
import { onMobileData } from '../lib/offline'
import { onePerEpisode, seasonOf, voiceChoices, voices, type Voice } from '../lib/shows'
import { getSettings, toggleMyList, useMyList, type ListItem } from '../lib/storage'
import { decode } from '../lib/format'
import { toast } from '../lib/toast'
import { cancelVideos, pauseVideos, queueVideos, resumeVideos, roughSize, useDownloaded, useVideoQueue } from '../lib/videoQueue'
import type { Video } from '../lib/youtube'
import { Icon } from './Icon'
import { Sheet } from './Sheet'

/** Cœur : garde un film, une série ou un animé dans « Ma liste ». */
export function HeartButton({ item, wide }: { item: ListItem; wide?: boolean }) {
  const on = useMyList().some((x) => x.id === item.id)
  const press = () => {
    toggleMyList({ ...item, at: Date.now() })
    toast(on ? 'Retiré de Ma liste' : 'Ajouté à Ma liste')
    const s = getSettings()
    if (!on && item.kind !== 'film_yt' && s.notificationsOn && s.notifyShows !== false) void askPermission()
  }
  return (
    <button className={wide ? `pill ${on ? 'on' : ''}` : `heart ${on ? 'on' : ''}`} aria-pressed={on} aria-label={on ? `Retirer ${item.name} de Ma liste` : `Ajouter ${item.name} à Ma liste`} onClick={press}>
      <Icon name="heart" size={18} fill={on} /> {wide && 'Ma liste'}
    </button>
  )
}

export const sizeText = (go: number) => (go >= 1 ? `${go.toFixed(1).replace('.', ',')} Go` : `${Math.max(10, Math.round(go * 100) * 10)} Mo`)

/** Vidéos en cours de téléchargement : avancement, pause, arrêt. */
export function VideoDownloads() {
  const q = useVideoQueue()
  if (!q) return null
  const n = q.total - q.list.length + 1
  return (
    <div className="imp-status" role="status">
      <div>
        <strong>
          {q.total > 1 ? `Vidéo ${n} / ${q.total} : ` : ''}
          {q.list[0] && q.list[0].title}
        </strong>
        <small>{q.why || `${q.step} · ${q.p} % · garde l’appli ouverte`}</small>
        <i>
          <b style={{ width: `${q.p}%` }} />
        </i>
      </div>
      <button className="btn small" onClick={() => (q.why ? void resumeVideos() : pauseVideos())}>
        {q.why ? 'Reprendre' : 'Pause'}
      </button>
      <button className="icon-btn small" onClick={() => confirm(`Arrêter ? ${q.list.length} vidéo(s) ne seront pas téléchargées.`) && cancelVideos()} aria-label="Arrêter les téléchargements">
        <Icon name="close" size={16} />
      </button>
    </div>
  )
}

const HEIGHTS = [1080, 720, 480, 360]
/** Télécharger une saison ou toute la série : saison, version, qualité, taille estimée. */
export function SeasonDownload({ videos, voice, open, onClose }: { videos: Video[]; voice: '' | Voice; open: boolean; onClose: () => void }) {
  const at = (v: Video) => seasonOf(v) || 1
  const seasons = useMemo(() => [...new Set(videos.map(at))].sort((a, b) => a - b), [videos])
  const [season, setSeason] = useState(0)
  const [ver, setVer] = useState<'' | Voice>(voice)
  const [height, setHeight] = useState(720)
  const have = useDownloaded()
  useEffect(() => void (open && (setVer(voice), setSeason(seasons.length > 1 ? seasons[0] : 0))), [open])
  const all = onePerEpisode(videos.filter((v) => (!season || at(v) === season) && (!ver || voices(v).includes(ver))))
  const left = all.filter((v) => !have[v.id])
  // Tout est déjà là : on peut quand même recommencer (fichiers effacés).
  const list = left.length ? left : all
  const size = list.reduce((a, v) => a + roughSize(v.durationSec, height), 0)
  const chips = <T extends string | number>(label: string, items: [T, string][], value: T, set: (v: T) => void) => (
    <div className="filter-row">
      <label>{label}</label>
      <div className="filter-opts">
        {items.map(([v, l]) => (
          <button key={v} className={`chip ${value === v ? 'on' : ''}`} aria-pressed={value === v} onClick={() => set(v)}>
            {l}
          </button>
        ))}
      </div>
    </div>
  )
  const both = voiceChoices(videos)
  return (
    <Sheet open={open} onClose={onClose} title="Télécharger les épisodes">
      {!isNative() ? (
        <p className="muted">Disponible dans l’application Android ou Mac.</p>
      ) : (
        <div className="filters">
          {seasons.length > 1 && chips('Saison', [...seasons.map((s): [number, string] => [s, `Saison ${s}`]), [0, 'Toutes']], season, setSeason)}
          {both.length > 0 && chips<'' | Voice>('Version', [['', 'Peu importe'], ...both], ver, setVer)}
          {chips('Qualité', HEIGHTS.map((h): [number, string] => [h, `${h}p`]), height, setHeight)}
          <p className="muted">
            {list.length} épisode{list.length > 1 ? 's' : ''} · environ {sizeText(size)}
            {left.length > 0 && left.length < all.length && ` · ${all.length - left.length} déjà téléchargé(s)`}
          </p>
          {onMobileData() && <p className="notice">Tu es sur ton forfait mobile : mieux vaut attendre le Wi-Fi.</p>}
          <p className="muted small-hint">Un épisode à la fois, dans le dossier Téléchargements du {DEVICE}. Garde l’appli ouverte ; fermée, elle reprendra à l’épisode en cours.</p>
          <div className="filter-actions">
            <button className="btn ghost" onClick={onClose}>
              Annuler
            </button>
            <button className="btn" disabled={!list.length} onClick={() => (queueVideos(list.map((v) => ({ id: v.id, title: decode(v.title) })), height), onClose())}>
              Télécharger
            </button>
          </div>
        </div>
      )}
    </Sheet>
  )
}

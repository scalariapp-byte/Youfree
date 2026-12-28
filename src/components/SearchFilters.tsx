import { useEffect, useState } from 'react'
import { Sheet } from './Sheet'
import { Icon } from './Icon'
import { airedKinds } from '../lib/aired'
import { genresOf } from '../lib/genres'
import { EPISODES } from '../lib/episodes'
import { VOICES } from '../lib/shows'
import { getSettings } from '../lib/storage'
import { activeCount, type SearchOpts } from '../lib/searchPlus'

type Opt<T> = [T, string][]
const KIND: Opt<SearchOpts['kind']> = [
  ['videos', 'Vidéos'],
  ['shorts', 'Shorts'],
  ['all', 'Tout'],
]
const DATE: Opt<SearchOpts['date']> = [
  ['all', 'Toutes'],
  ['today', 'Aujourd’hui'],
  ['week', 'Cette semaine'],
  ['month', 'Ce mois'],
  ['year', 'Cette année'],
]
const SORT: Opt<SearchOpts['sort']> = [
  ['relevance', 'Pertinence'],
  ['popularity', 'Les plus vues'],
  ['recent', 'Les plus récentes'],
]
const DURATION: Opt<SearchOpts['duration']> = [
  ['all', 'Toutes'],
  ['under_three_mins', 'Moins de 3 min'],
  ['three_to_twenty_mins', '3 à 20 min'],
  ['over_twenty_mins', 'Plus de 20 min'],
]
const VIEWS: Opt<number> = [
  [0, 'Peu importe'],
  [1000, '1 k+'],
  [10000, '10 k+'],
  [100000, '100 k+'],
  [1000000, '1 M+'],
]
const AUDIENCE: Opt<SearchOpts['audience']> = [
  ['all', 'Tout public'],
  ['adult', 'Adultes (sans contenu enfant)'],
  ['family', 'Famille (sans contenu choquant)'],
]
const FEATURES: Opt<SearchOpts['features'][number]> = [
  ['hd', 'HD'],
  ['4k', '4K'],
  ['hdr', 'HDR'],
  ['subtitles', 'Sous-titres'],
  ['live', 'En direct'],
  ['creative_commons', 'Libre de droits'],
]

function Row<T extends string | number>({ label, items, value, set }: { label: string; items: Opt<T>; value: T; set: (v: T) => void }) {
  return (
    <div className="filter-row">
      <label>{label}</label>
      <div className="filter-opts">
        {items.map(([v, l]) => (
          <button key={String(v)} className={`chip ${value === v ? 'on' : ''}`} onClick={() => set(v)}>
            {l}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Bouton « Filtres » avec le nombre de filtres actifs. */
export function FilterButton({ value, base, onClick, dark }: { value: SearchOpts; base: SearchOpts; onClick: () => void; dark?: boolean }) {
  const n = activeCount(value, base)
  return (
    <button className={`chip filter-btn ${n ? 'on' : ''} ${dark ? 'dark' : ''}`} onClick={onClick}>
      <Icon name="sliders" size={16} /> Filtres{n ? ` · ${n}` : ''}
    </button>
  )
}

/** Icône fixe à gauche des raccourcis : ouvre tous les filtres. */
export function FilterIcon({ value, base, onClick }: { value: SearchOpts; base: SearchOpts; onClick: () => void }) {
  const n = activeCount(value, base)
  return (
    <button className="filter-icon" onClick={onClick} aria-label={n ? `Filtres, ${n} actif${n > 1 ? 's' : ''}` : 'Filtres'}>
      <Icon name="sliders" size={22} />
      {n > 0 && <span>{n}</span>}
    </button>
  )
}

/** Fenêtre des filtres de recherche (vidéos et Shorts). Appliqués à la fermeture : une seule recherche. */
export function FiltersSheet({ open, onClose, value: applied, onChange, base }: { open: boolean; onClose: () => void; value: SearchOpts; onChange: (o: SearchOpts) => void; base: SearchOpts }) {
  const [value, setValue] = useState(applied)
  useEffect(() => void (open && setValue(applied)), [open, applied])
  const set = <K extends keyof SearchOpts>(k: K, v: SearchOpts[K]) => setValue({ ...value, [k]: v })
  const close = () => {
    if (JSON.stringify(value) !== JSON.stringify(applied)) onChange(value)
    onClose()
  }
  const shorts = value.kind === 'shorts'
  return (
    <Sheet open={open} onClose={close} title="Filtres">
      <div className="filters">
        {!shorts && (
          <Row label="Catégorie" items={[['', 'Toutes les vidéos'], ...airedKinds(getSettings().lang)]} value={value.aired} set={(v) => setValue({ ...value, aired: v, genre: '', ...(v !== 'serie_yt' && v !== 'anime_yt' && { voice: '' as const, episodes: '' as const }), ...(!v && value.sort === 'az' && { sort: 'relevance' as const }), ...(v && { kind: 'videos' as const, duration: 'all' as const }) })} />
        )}
        {!shorts && genresOf(value.aired).length > 0 && <Row label="Thème" items={[['', 'Tous les thèmes'], ...genresOf(value.aired).map(([k, l]): [string, string] => [k, l])]} value={value.genre} set={(v) => set('genre', v)} />}
        {(value.aired === 'serie_yt' || value.aired === 'anime_yt') && <Row label="Version" items={[['', 'Toutes'], ...VOICES] as Opt<SearchOpts['voice']>} value={value.voice} set={(v) => set('voice', v)} />}
        {(value.aired === 'serie_yt' || value.aired === 'anime_yt') && <Row label="Nombre d’épisodes" items={[['', 'Peu importe'], ...EPISODES] as Opt<SearchOpts['episodes']>} value={value.episodes} set={(v) => set('episodes', v)} />}
        <Row label="Trier par" items={value.aired ? [...SORT, ['az', 'De A à Z']] : SORT} value={value.sort} set={(v) => set('sort', v)} />
        {base.kind !== 'shorts' && <Row label="Type" items={KIND} value={value.kind} set={(v) => setValue({ ...value, kind: v, ...(v !== 'videos' && value.aired && { aired: '' as const, genre: '', voice: '' as const, episodes: '' as const, sort: value.sort === 'az' ? ('relevance' as const) : value.sort }) })} />}
        <Row label="Date de mise en ligne" items={DATE} value={value.date} set={(v) => set('date', v)} />
        {!shorts && <Row label="Durée" items={DURATION} value={value.duration} set={(v) => set('duration', v)} />}
        <Row label="Vues minimum" items={VIEWS} value={value.minViews} set={(v) => set('minViews', v)} />
        <Row label="Public" items={AUDIENCE} value={value.audience} set={(v) => set('audience', v)} />
        {!shorts && (
          <div className="filter-row">
            <label>Qualité et options</label>
            <div className="filter-opts">
              {FEATURES.map(([f, l]) => (
                <button key={f} className={`chip ${value.features.includes(f) ? 'on' : ''}`} onClick={() => set('features', value.features.includes(f) ? value.features.filter((x) => x !== f) : [...value.features, f])}>
                  {l}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="filter-row">
          <label>Affinage</label>
          <div className="filter-opts">
            <button className={`chip ${value.exact ? 'on' : ''}`} onClick={() => set('exact', !value.exact)}>
              Tous les mots présents
            </button>
            <button className={`chip ${value.myLang ? 'on' : ''}`} onClick={() => set('myLang', !value.myLang)}>
              Seulement dans ma langue
            </button>
            <button className={`chip ${value.hideSeen ? 'on' : ''}`} onClick={() => set('hideSeen', !value.hideSeen)}>
              Masquer les déjà vus
            </button>
          </div>
        </div>
        <div className="filter-actions">
          <button className="btn ghost" onClick={() => setValue({ ...base, aired: value.aired })}>
            Réinitialiser
          </button>
          <button className="btn" onClick={close}>
            Voir les résultats
          </button>
        </div>
      </div>
    </Sheet>
  )
}

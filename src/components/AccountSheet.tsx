import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Sheet } from './Sheet'
import { Icon } from './Icon'
import { addProfile, COLORS, editProfile, photoOf, removeProfile, squarePhoto, switchProfile, useProfiles, type Profile } from '../lib/profiles'
import { useAccount } from '../lib/google'
import { useSettings } from '../lib/storage'
import { useTikTok } from '../lib/tiktok'
import { toast } from '../lib/toast'

/** Pastille d'un compte : photo choisie, sinon celle de la chaîne reliée, sinon initiale sur sa couleur. */
export function Face({ p, size = 32 }: { p: Profile; size?: number }) {
  const [bad, setBad] = useState('')
  const src = photoOf(p)
  return (
    <span className="face" style={{ width: size, height: size, background: p.color, fontSize: size * 0.44 }}>
      {src && bad !== src ? <img src={src} alt="" referrerPolicy="no-referrer" onError={() => setBad(src)} /> : ([...p.name.trim()][0] ?? '?').toUpperCase()}
    </span>
  )
}

/** Bouton du haut : le compte actif. Ouvre les comptes, « Mon YouTube » et les réglages. */
export function AccountButton() {
  const [open, setOpen] = useState(false)
  const { cur, list } = useProfiles()
  const p = list.find((x) => x.id === cur)!
  return (
    <>
      <button className="avatar-btn" onClick={() => setOpen(true)} aria-label={`Compte ${p.name} et réglages`}>
        <Face p={p} size={34} />
      </button>
      {open && <AccountSheet onClose={() => setOpen(false)} />}
    </>
  )
}

function AccountSheet({ onClose }: { onClose: () => void }) {
  const { cur, list } = useProfiles()
  const acc = useAccount()
  const tk = useTikTok()
  const { discreet } = useSettings()
  const nav = useNavigate()
  const [edit, setEdit] = useState<Profile | 'new' | null>(null)
  const [name, setName] = useState('')
  const [color, setColor] = useState(COLORS[0])
  const [photo, setPhoto] = useState<string | undefined>()
  const [sure, setSure] = useState(false)
  const [busy, setBusy] = useState(false)
  const go = (to: string) => (onClose(), nav(to))
  const run = async (f: () => Promise<void>) => {
    setBusy(true)
    try {
      await f()
    } catch (e) {
      toast(`Changement de compte impossible : ${(e as Error).message}`)
    }
    setBusy(false)
  }
  const start = (p: Profile | 'new') => {
    setEdit(p)
    setSure(false)
    setPhoto(p === 'new' ? undefined : p.photo)
    setName(p === 'new' ? '' : p.name)
    setColor(p === 'new' ? (COLORS.find((c) => !list.some((x) => x.color === c)) ?? COLORS[0]) : p.color)
  }
  if (edit)
    return (
      <Sheet open onClose={() => setEdit(null)} title={edit === 'new' ? 'Nouveau compte' : 'Modifier le compte'}>
        <form
          className="acc-form"
          onSubmit={(e) => {
            e.preventDefault()
            const n = name.trim().slice(0, 30)
            if (!n || busy) return
            if (edit === 'new') void run(() => addProfile(n, color, photo))
            else (editProfile(edit.id, { name: n, color, photo }), setEdit(null))
          }}
        >
          <Face p={{ id: '', name: name || '?', color, photo, yt: edit === 'new' ? undefined : edit.yt, tk: edit === 'new' ? undefined : edit.tk }} size={72} />
          <input autoFocus value={name} maxLength={30} onChange={(e) => setName(e.target.value)} placeholder="Prénom ou thème (Anime, Travail…)" aria-label="Nom du compte" />
          <div className="filter-opts" aria-label="Photo">
            <label className="chip">
              <Icon name="plus" size={16} /> Choisir une photo
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  e.target.value = ''
                  if (f) squarePhoto(f).then(setPhoto, () => toast('Cette image ne peut pas être lue.'))
                }}
              />
            </label>
            {edit !== 'new' && edit.yt?.avatar && (
              <button type="button" className={`chip ${photo === 'yt' ? 'on' : ''}`} onClick={() => setPhoto('yt')}>
                Photo YouTube
              </button>
            )}
            {edit !== 'new' && edit.tk?.avatar && discreet?.net !== 'tiktok' && (
              <button type="button" className={`chip ${photo === 'tk' ? 'on' : ''}`} onClick={() => setPhoto('tk')}>
                Photo TikTok
              </button>
            )}
            <button type="button" className={`chip ${photo === 'letter' ? 'on' : ''}`} onClick={() => setPhoto('letter')}>
              Initiale
            </button>
          </div>
          <div className="swatches">
            {COLORS.map((c) => (
              <button type="button" key={c} className={color === c ? 'on' : ''} style={{ background: c }} onClick={() => setColor(c)} aria-label={`Couleur ${c}`} />
            ))}
          </div>
          {edit === 'new' && <p className="muted">Goûts, playlists, historique, abonnements et connexion YouTube à part. L’apparence et les artistes exclus sont repris.</p>}
          <button className="btn big" disabled={!name.trim() || busy}>
            {edit === 'new' ? 'Créer et ouvrir' : 'Enregistrer'}
          </button>
          {edit !== 'new' && edit.id !== 'main' && edit.id !== cur && (
            <button type="button" className="link danger" onClick={() => (sure ? void run(async () => (await removeProfile(edit.id), setEdit(null))) : setSure(true))}>
              {sure ? 'Confirmer : tout effacer de ce compte' : 'Supprimer ce compte'}
            </button>
          )}
        </form>
      </Sheet>
    )
  return (
    <Sheet open onClose={onClose} title="Comptes">
      <div className="acc-list">
        {list.map((p) => (
          <div key={p.id} className={`acc-row ${p.id === cur ? 'on' : ''}`}>
            <button className="acc-main" disabled={busy} onClick={() => (p.id === cur ? onClose() : void run(() => switchProfile(p.id)))}>
              <Face p={p} size={44} />
              <span>
                <strong>{p.name}</strong>
                <small>{[p.yt?.name ?? (p.id === cur ? acc?.name : ''), p.tk && `TikTok ${p.tk.name}`].filter(Boolean).join(' · ') || 'Aucune chaîne reliée'}</small>
              </span>
              {p.id === cur && <Icon name="check" size={20} />}
            </button>
            <button className="icon-btn" onClick={() => start(p)} aria-label={`Modifier ${p.name}`}>
              <Icon name="dots" size={18} />
            </button>
          </div>
        ))}
        <button className="acc-main add" onClick={() => start('new')} disabled={busy}>
          <span className="face plus">
            <Icon name="plus" size={20} />
          </span>
          <span>
            <strong>Ajouter un compte</strong>
            <small>D’autres goûts, une autre chaîne YouTube</small>
          </span>
        </button>
      </div>
      <div className="acc-links">
        {acc?.mode === 'web' && (
          <button onClick={() => go('/library?tab=yt')}>
            <Icon name="play" size={20} /> Mon YouTube
            <small>Ma chaîne, recommandations, historique</small>
          </button>
        )}
        {tk && discreet?.net !== 'tiktok' && (
          <button onClick={() => go('/library?tab=tk')}>
            <Icon name="music" size={20} /> Mon TikTok
            <small>{tk.name}</small>
          </button>
        )}
        <button onClick={() => go('/settings?pane=google')}>
          <Icon name="user" size={20} /> Comptes et réseaux
          <small>YouTube, réseaux, Spotify</small>
        </button>
        <button onClick={() => go('/settings?pane=interests')}>
          <Icon name="like" size={20} /> Mes goûts
        </button>
        <button onClick={() => go('/settings')}>
          <Icon name="settings" size={20} /> Réglages
        </button>
      </div>
    </Sheet>
  )
}

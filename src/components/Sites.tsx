import { useState } from 'react'
import { addSite, isVideoLink, nameOf, readLink, removeSite, siteColor, siteNet, sitePath, SUGGESTED } from '../lib/sites'
import { isNative } from '../lib/nativeFetch'
import { Social } from '../lib/social'
import { useSettings, type MySite } from '../lib/storage'
import { toast } from '../lib/toast'

/** Le site quitte la liste, et sa page est fermée. */
export function dropSite(s: MySite) {
  removeSite(s.id)
  if (isNative() && !isVideoLink(s.url)) void Social.logout({ net: siteNet(s) }).catch(() => {})
  toast(`${s.name} : retiré`)
}

/** Réglages › Comptes et réseaux › Mes sites : on colle un lien, il devient un onglet. */
export function SitesPane({ open }: { open: (to: string) => void }) {
  const sites = useSettings().sites ?? []
  const [link, setLink] = useState('')
  const [name, setName] = useState('')
  const [sure, setSure] = useState('')
  const url = readLink(link)
  const video = !!url && isVideoLink(url)
  const add = (u: string, n: string) => {
    try {
      const s = addSite(u, n)
      setLink('')
      setName('')
      if (isVideoLink(s.url)) open(sitePath(s))
      else toast(`${s.name} est ajouté en haut de l’accueil`)
    } catch (e) {
      toast((e as Error).message)
    }
  }
  const left = SUGGESTED.filter(([, u]) => !sites.some((s) => s.url === u))
  return (
    <section>
      <h3>Mes sites</h3>
      <form className="site-form" onSubmit={(e) => (e.preventDefault(), url ? add(url, name) : toast('Ce lien n’est pas valable'))}>
        <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Colle le lien d’un site ou d’une vidéo" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-label="Lien du site ou de la vidéo" />
        {url && <input value={name} onChange={(e) => setName(e.target.value)} placeholder={nameOf(url)} maxLength={30} aria-label="Nom à afficher" />}
        <button className="btn" disabled={!link.trim()}>
          {video ? 'Ajouter et regarder' : 'Ajouter'}
        </button>
      </form>
      {left.length > 0 && (
        <div className="chips">
          {left.map(([n, u]) => (
            <button key={u} className="chip" onClick={() => add(u, n)}>
              + {n}
            </button>
          ))}
        </div>
      )}
      {sites.map((s) => (
        <div key={s.id} className="conn">
          <span className="conn-ico" style={{ background: siteColor(s), color: '#fff' }}>
            <b className="net-letter" aria-hidden>
              {s.name[0]}
            </b>
          </span>
          <span className="sm-text">
            <strong>{s.name}</strong>
            <small>{isVideoLink(s.url) ? 'Vidéo' : new URL(s.url).hostname.replace(/^www\./, '')}</small>
          </span>
          <button className="link" onClick={() => (sure === s.id ? dropSite(s) : setSure(s.id))}>
            {sure === s.id ? 'Confirmer' : 'Retirer'}
          </button>
          <button className="btn small" onClick={() => open(sitePath(s))}>
            Ouvrir
          </button>
        </div>
      ))}
      <p className="muted small-hint">Le site s’ouvre tel quel, avec ses propres pubs et son propre compte. Les fenêtres qu’il ouvre vers d’autres sites sont bloquées.</p>
    </section>
  )
}

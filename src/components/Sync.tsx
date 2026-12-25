import { useState } from 'react'
import { Sheet } from './Sheet'
import { Icon } from './Icon'
import { ago } from '../lib/format'
import { toast } from '../lib/toast'
import { useAccount } from '../lib/google'
import { useLiked, useLocalSubs, usePlaylists } from '../lib/storage'
import { knownOnYouTube, onlyHere, restore, resync, run, sendAll, stopJob, sync, useSync, wipe, type Kind } from '../lib/sync'

const WHAT: Record<Kind, { one: string; many: string; all: string }> = {
  subs: { one: 'abonnement', many: 'abonnements', all: 'tous les abonnements' },
  likes: { one: 'J’aime', many: 'J’aime', all: 'tous les J’aime' },
  lists: { one: 'playlist', many: 'playlists', all: 'toutes les playlists' },
}
const n = (k: Kind, c: number) => `${c} ${c > 1 ? WHAT[k].many : WHAT[k].one}`

/** Avancement d'une opération longue sur YouTube (suppression, envoi). */
export function SyncJob() {
  const { job, paused } = useSync()
  if (!job) return null
  const total = job.done + job.failed + job.ids.length
  return (
    <div className="sync-job" role="status">
      <span className="sm-text">
        <strong>
          {job.act === 'wipe' ? 'Suppression sur YouTube' : 'Envoi à YouTube'} : {job.done + job.failed}
          {total ? ` / ${total}` : ''} {WHAT[job.kind].many}
        </strong>
        <small>{paused ? `En pause : ${paused}` : 'Environ un par seconde. Tu peux continuer à utiliser l’appli ; fermée, ça reprend à la prochaine ouverture.'}</small>
      </span>
      <i>
        <b style={{ width: `${total ? ((job.done + job.failed) / total) * 100 : 0}%` }} />
      </i>
      <div className="row-btns">
        {paused && (
          <button className="btn small" onClick={() => void run()}>
            Reprendre
          </button>
        )}
        <button className="btn ghost small" onClick={stopJob}>
          Arrêter
        </button>
      </div>
    </div>
  )
}

/** État de la synchronisation, et de quoi la relancer. */
export function SyncLine() {
  const s = useSync()
  useLocalSubs()
  useLiked()
  usePlaylists()
  const [more, setMore] = useState(false)
  const here = more ? onlyHere() : null
  const left = here ? here.subs.length + here.likes.length + here.lists.length : 0
  const go = async (f: typeof sync) => {
    try {
      const r = await f()
      toast(`YouTube : ${n('subs', r.subs)}, ${n('likes', r.likes)}, ${n('lists', r.lists)}`)
    } catch (e) {
      toast(`Synchronisation : ${(e as Error).message}`)
    }
  }
  return (
    <>
      <SyncJob />
      <div className="sync-line">
        <small className="muted">{s.busy ? 'Synchronisation…' : s.at ? `Synchronisé ${ago(s.at)}` : 'Pas encore synchronisé en entier'}</small>
        <button className="btn ghost small" disabled={s.busy || !!s.job} onClick={() => void go(sync)}>
          <Icon name="refresh" size={14} /> Synchroniser
        </button>
        <button className="btn ghost small" onClick={() => setMore(true)}>
          Détails
        </button>
      </div>
      <Sheet open={more} onClose={() => setMore(false)} title="Synchronisation">
        <div className="confirm-box">
          <p>
            Abonnements, J’aime, « Plus tard » et playlists de ta chaîne arrivent tout seuls dans l’appli, à la connexion, puis quand tu ouvres l’appli (au plus toutes les 3 heures). Ce que tu retires sur YouTube part aussi d’ici.
          </p>
          {left > 0 ? (
            <>
              <p>
                Dans l’appli mais pas sur YouTube : {n('subs', here!.subs.length)}, {n('likes', here!.likes.length)}, {n('lists', here!.lists.length)}.
              </p>
              <button className="btn" disabled={s.busy || !!s.job} onClick={() => (sendAll(), setMore(false))}>
                Les envoyer sur ma chaîne
              </button>
              <small className="muted">Les playlists envoyées sont privées.</small>
            </>
          ) : (
            s.at > 0 && <p className="muted">Tout ce qui est dans l’appli est aussi sur YouTube.</p>
          )}
          <button className="btn ghost" disabled={s.busy || !!s.job} onClick={() => (setMore(false), void go(resync))}>
            Tout reprendre de YouTube
          </button>
          <small className="muted">Fait revenir aussi ce que tu avais retiré seulement dans l’appli.</small>
        </div>
      </Sheet>
    </>
  )
}

/** « Tout supprimer » : abonnements, J’aime ou playlists. */
export function Wipe({ kind }: { kind: Kind }) {
  const s = useSync()
  const acc = useAccount()
  const count = { subs: useLocalSubs().length, likes: useLiked().length, lists: usePlaylists().length }[kind]
  const [open, setOpen] = useState(false)
  const [sure, setSure] = useState(false)
  const web = acc?.mode === 'web' && !acc.expired
  const there = web ? knownOnYouTube(kind) : 0
  const old = s.undo[kind]?.length ?? 0
  const close = () => (setOpen(false), setSure(false))
  const go = (yt: boolean) => {
    wipe(kind, yt)
    close()
    if (!yt) toast('Supprimé dans l’appli')
  }
  if (!count && !web && !old) return null
  return (
    <>
      <div className="wipe">
        {(count > 0 || web) && (
          <button className="btn ghost small" disabled={s.job?.kind === kind && s.job.act === 'wipe'} onClick={() => setOpen(true)}>
            <Icon name="trash" size={16} /> Tout supprimer
          </button>
        )}
        {old > 0 && (
          <button className="btn ghost small" onClick={() => restore(kind)}>
            Remettre {n(kind, old)}
          </button>
        )}
      </div>
      <Sheet open={open} onClose={close} title={`Supprimer ${WHAT[kind].all} ?`}>
        <div className="confirm-box">
          <p>
            Dans l’appli : {n(kind, count)}.{web && ` Sur YouTube : ${there ? n(kind, there) : 'nombre pas encore lu'}.`}
          </p>
          {!web && acc && <p className="muted">Session YouTube indisponible : seule la liste de l’appli sera vidée.</p>}
          {web && (
            <>
              <button className="btn danger-fill" onClick={() => (sure ? go(true) : setSure(true))}>
                {sure ? 'Confirmer : supprimer aussi sur YouTube' : 'Dans l’appli et sur YouTube'}
              </button>
              <small className={sure ? 'warn' : 'muted'}>
                {kind === 'lists'
                  ? 'Définitif sur YouTube : tes playlists y sont effacées, celles des autres sont retirées de ta liste.'
                  : kind === 'subs'
                    ? 'Tu seras désabonné de toutes ces chaînes. YouTube ne sait pas les remettre d’un coup.'
                    : 'Tes J’aime seront retirés un par un sur ta chaîne.'}{' '}
                « Remettre » ne redonnera que la liste de l’appli.
              </small>
            </>
          )}
          <button className={web ? 'btn ghost' : 'btn danger-fill'} disabled={!count} onClick={() => go(false)}>
            {web ? 'Seulement dans l’appli' : 'Tout supprimer'}
          </button>
          <button className="btn ghost" onClick={close}>
            Annuler
          </button>
        </div>
      </Sheet>
    </>
  )
}

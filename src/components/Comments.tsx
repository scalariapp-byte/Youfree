import { getSettings } from '../lib/storage'
import { useEffect, useRef, useState } from 'react'
import { getCommentPage, getReplies, type Comment } from '../lib/youtube'
import { useSettings } from '../lib/storage'
import { translateAll } from '../lib/translate'
import { ago, compact } from '../lib/format'
import { Avatar } from './Layout'
import { Icon } from './Icon'
import { Infinite } from './Infinite'

/** Réponses d'un commentaire, chargées au toucher. */
function Replies({ c }: { c: Comment }) {
  const [open, setOpen] = useState(false)
  const [list, setList] = useState<Comment[]>([])
  const [more, setMore] = useState(true)
  const [busy, setBusy] = useState(false)
  if (!c.replies) return null
  const load = async () => {
    setBusy(true)
    try {
      const r = await getReplies(c.id)
      setList((l) => [...l, ...r.list.filter((x) => !l.some((y) => y.id === x.id))])
      setMore(r.more)
    } catch {
      setMore(false)
    }
    setBusy(false)
  }
  return (
    <div className="replies">
      <button
        className="link small"
        onClick={() => {
          if (!open && !list.length) load()
          setOpen(!open)
        }}
      >
        {open ? '▴ Masquer les réponses' : `▾ ${c.replies > 1 ? `${compact(c.replies)} réponses` : 'Voir les réponses'}`}
      </button>
      {open && (
        <>
          <Comments list={list} nested />
          {busy && <span className="spinner small" />}
          {!busy && more && list.length > 0 && (
            <button className="link small" onClick={load}>
              Plus de réponses
            </button>
          )}
        </>
      )}
    </div>
  )
}

/** Commentaires traduits automatiquement dans la langue choisie, avec accès à l'original. */
export function Comments({ list, nested }: { list: Comment[]; nested?: boolean }) {
  const { lang } = useSettings()
  const [tr, setTr] = useState<string[] | null>(null)
  const [original, setOriginal] = useState(false)
  useEffect(() => {
    let ok = true
    setTr(null)
    translateAll(
      list.map((c) => c.text),
      lang,
    ).then((t) => ok && setTr(t))
    return () => {
      ok = false
    }
  }, [list, lang])
  if (!list.length) return nested ? null : <p className="muted">Commentaires désactivés ou absents.</p>
  return (
    <div className={`comments-list ${nested ? 'nested' : ''}`}>
      {!nested && (
        <button className="link small" onClick={() => setOriginal(!original)}>
          {original ? 'Afficher la traduction' : tr ? 'Traduit automatiquement · voir l’original' : 'Traduction…'}
        </button>
      )}
      {list.map((c, i) => (
        <div key={c.id} className="comment">
          <Avatar src={c.authorAvatar} name={c.author.replace(/^@/, '')} size={nested ? 26 : 34} />
          <div>
            <small>
              {c.pinned && <span className="pin">📌 Épinglé · </span>}
              <strong className={c.owner ? 'owner' : ''}>{c.author}</strong>
              {c.publishedAt && <span className="muted"> · {ago(c.publishedAt)}</span>}
            </small>
            <p>{!original && tr ? tr[i] : c.text}</p>
            <small className="muted likes">
              {c.likes > 0 && (
                <>
                  <Icon name="like" size={14} /> {compact(c.likes)}
                </>
              )}
              {c.hearted && <span title="Aimé par le créateur"> ❤️</span>}
            </small>
            {!nested && <Replies c={c} />}
          </div>
        </div>
      ))}
    </div>
  )
}

/** Fil complet : tri (meilleurs / plus récents), pages suivantes sans fin, réponses. */
/** Les commentaires sont masqués en profil enfant. */
export function CommentsSection({ videoId }: { videoId: string }) {
  return getSettings().kidMode ? null : <CommentsList videoId={videoId} />
}

function CommentsList({ videoId }: { videoId: string }) {
  const [sort, setSort] = useState<'TOP_COMMENTS' | 'NEWEST_FIRST'>('TOP_COMMENTS')
  const [pages, setPages] = useState<Comment[][]>([])
  const [next, setNext] = useState<string | undefined>(undefined)
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading')
  const gen = useRef(0)
  useEffect(() => {
    const g = ++gen.current
    setPages([])
    setNext(undefined)
    setState('loading')
    getCommentPage(videoId, sort).then(
      (r) => g === gen.current && (setPages([r.list]), setNext(r.next), setState('ok')),
      () => g === gen.current && setState('error'),
    )
  }, [videoId, sort])
  const more = async () => {
    const g = gen.current
    const r = await getCommentPage(videoId, sort, next)
    if (g !== gen.current) return
    setPages((p) => [...p, r.list])
    setNext(r.next)
  }
  return (
    <div className="comments-section">
      <div className="chips">
        <button className={`chip ${sort === 'TOP_COMMENTS' ? 'on' : ''}`} onClick={() => setSort('TOP_COMMENTS')}>
          Les meilleurs
        </button>
        <button className={`chip ${sort === 'NEWEST_FIRST' ? 'on' : ''}`} onClick={() => setSort('NEWEST_FIRST')}>
          Les plus récents
        </button>
      </div>
      {state === 'loading' && <span className="spinner" />}
      {state === 'error' && <p className="muted">Commentaires indisponibles.</p>}
      {state === 'ok' && pages.length === 1 && !pages[0].length && <p className="muted">Commentaires désactivés ou absents.</p>}
      {pages.map((p, i) => (p.length ? <Comments key={i} list={p} /> : null))}
      {state === 'ok' && <Infinite hasMore={!!next} onMore={more} />}
    </div>
  )
}

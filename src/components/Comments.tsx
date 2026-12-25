import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { getCommentPage, getReplies, type Comment } from '../lib/youtube'
import { useSettings } from '../lib/storage'
import { translateAll } from '../lib/translate'
import { ago, compact } from '../lib/format'
import { Avatar } from './Layout'
import { Icon } from './Icon'
import { Infinite } from './Infinite'
import { EmojiButton } from './EmojiPicker'
import { useAccount, replyComment, type Account } from '../lib/google'
import { addMyComment, useMyComments } from '../lib/myComments'

/** Mon commentaire (ou ma réponse) affiché tout de suite, avant que YouTube ne le renvoie. */
const asComment = (acc: Account | null, text: string, at: number): Comment => ({
  id: `mine-${at}`,
  author: acc?.handle || acc?.name || 'Moi',
  authorAvatar: acc?.avatar ?? '',
  text,
  likes: 0,
  publishedAt: new Date(at).toISOString(),
})
const norm = (t: string) => t.replace(/\s+/g, ' ').trim().toLowerCase()
/** Le commentaire est-il de moi ? (même nom / @pseudo que le compte connecté) */
const isMe = (acc: Account | null, c: Comment) => !!acc && [acc.handle, acc.name].filter(Boolean).some((n) => norm(c.author.replace(/^@/, '')) === norm(n!.replace(/^@/, '')))

/** J'aime d'un commentaire : nombre visible, et touchable avec son compte. */
function LikeBtn({ c, can }: { c: Comment; can: boolean }) {
  const [liked, setLiked] = useState(!!c.liked)
  const [busy, setBusy] = useState(false)
  const n = c.likes + (liked && !c.liked ? 1 : !liked && c.liked ? -1 : 0)
  return (
    <button
      className={`c-likes ${liked ? 'on' : ''}`}
      disabled={busy}
      aria-label={`${n} J’aime`}
      onClick={async () => {
        if (!can) return void window.dispatchEvent(new CustomEvent('youfree:toast', { detail: 'Pour aimer un commentaire, connecte ton compte : Réglages › Compte Google.' }))
        const next = !liked
        setLiked(next)
        setBusy(true)
        try {
          await (await import('../lib/innertube')).likeComment(c.id, next)
        } catch (e) {
          setLiked(!next)
          window.dispatchEvent(new CustomEvent('youfree:toast', { detail: (e as Error).message }))
        } finally {
          setBusy(false)
        }
      }}
    >
      <Icon name="like" size={15} fill={liked} /> {n > 0 ? compact(n) : ''}
    </button>
  )
}

/** Petit formulaire « Répondre » sous un commentaire. */
function ReplyBox({ c, videoId, onDone }: { c: Comment; videoId: string; onDone: () => void }) {
  const acc = useAccount()
  const [text, setText] = useState('')
  const [state, setState] = useState('')
  return (
    <form
      className="comment-box reply-box"
      onSubmit={async (e) => {
        e.preventDefault()
        const t = text.trim()
        if (!t) return
        setState('send')
        try {
          await replyComment(c.id, t)
          addMyComment(videoId, { text: t, at: Date.now(), parent: c.id })
          setText('')
          onDone()
        } catch (er) {
          setState((er as Error).message)
        }
      }}
    >
      <Avatar src={acc?.avatar ?? ''} name={acc?.name ?? ''} size={26} />
      <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={`Répondre à ${c.author}…`} enterKeyHint="send" />
      <EmojiButton onPick={(e) => setText((t) => t + e)} />
      <button className="icon-btn small on" disabled={!text.trim() || state === 'send'} aria-label="Envoyer la réponse">
        <Icon name="fwd" size={16} />
      </button>
      {state && state !== 'send' && <small className="cloud-err">{state}</small>}
    </form>
  )
}

/** Réponses d'un commentaire, chargées au toucher. */
function Replies({ c, videoId }: { c: Comment; videoId: string }) {
  const acc = useAccount()
  const mine = useMyComments(videoId).filter((m) => m.parent === c.id)
  const [open, setOpen] = useState(false)
  const [list, setList] = useState<Comment[]>([])
  const [more, setMore] = useState(true)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  // Mes réponses : toujours visibles en premier, même si YouTube ne les renvoie pas encore.
  const myList = mine.map((m) => list.find((x) => isMe(acc, x) && norm(x.text) === norm(m.text)) ?? asComment(acc, m.text, m.at))
  const others = list.filter((x) => !myList.some((y) => y.id === x.id))
  if (!c.replies && !mine.length) return null
  const load = async () => {
    setBusy(true)
    setFailed(false)
    try {
      const r = await getReplies(c.id)
      setList((l) => [...l, ...r.list.filter((x) => !l.some((y) => y.id === x.id))])
      setMore(r.more)
    } catch {
      setFailed(true)
    }
    setBusy(false)
  }
  return (
    <div className="replies">
      {myList.length > 0 && <Comments list={myList} nested videoId={videoId} mine />}
      {c.replies ? <button
        className="link small"
        onClick={() => {
          if (!open && !list.length) load()
          setOpen(!open)
        }}
      >
        {open ? '▴ Masquer les réponses' : `▾ ${c.replies > 1 ? `${compact(c.replies)} réponses` : 'Voir les réponses'}`}
      </button> : null}
      {open && (
        <>
          <Comments list={others} nested videoId={videoId} />
          {busy && <span className="spinner small" />}
          {!busy && more && (failed || list.length > 0) && (
            <button className="link small" onClick={load}>
              {failed ? 'Réponses non chargées · réessayer' : 'Plus de réponses'}
            </button>
          )}
        </>
      )}
    </div>
  )
}

/** Commentaires traduits automatiquement dans la langue choisie, avec accès à l'original. */
export function Comments({ list, nested, videoId, mine }: { list: Comment[]; nested?: boolean; videoId: string; mine?: boolean }) {
  const { lang } = useSettings()
  const acc = useAccount()
  const [replying, setReplying] = useState('')
  const [done, setDone] = useState<{ of: string; t: string[] } | null>(null)
  const [original, setOriginal] = useState(false)
  // Traductions rattachées à leur liste : jamais la traduction d'un autre commentaire.
  const of = lang + list.map((c) => c.id).join('|')
  const tr = done?.of === of ? done.t : null
  useEffect(() => {
    let ok = true
    translateAll(
      list.map((c) => c.text),
      lang,
    ).then((t) => ok && setDone({ of, t }), () => {})
    return () => {
      ok = false
    }
    // Liste recalculée à chaque affichage : on ne retraduit que si son contenu change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [of])
  if (!list.length) return nested ? null : <p className="muted">Commentaires désactivés ou absents.</p>
  return (
    <div className={`comments-list ${nested ? 'nested' : ''}`}>
      {!nested && !mine && (
        <button className="link small" onClick={() => setOriginal(!original)}>
          {original ? 'Afficher la traduction' : tr ? 'Traduit automatiquement · voir l’original' : 'Traduction…'}
        </button>
      )}
      {list.map((c, i) => (
        <div key={c.id} className={`comment ${mine || isMe(acc, c) ? 'mine' : ''}`}>
          {c.authorId ? (
            <Link to={`/channel/${c.authorId}`} aria-label={`Chaîne de ${c.author}`}>
              <Avatar src={c.authorAvatar} name={c.author.replace(/^@/, '')} size={nested ? 26 : 34} />
            </Link>
          ) : (
            <Avatar src={c.authorAvatar} name={c.author.replace(/^@/, '')} size={nested ? 26 : 34} />
          )}
          <div>
            <small>
              {c.pinned && <span className="pin">📌 Épinglé · </span>}
              {c.authorId ? (
                <Link to={`/channel/${c.authorId}`} className={`c-author ${c.owner ? 'owner' : ''}`}>
                  <strong>{c.author}</strong>
                </Link>
              ) : (
                <strong className={c.owner ? 'owner' : ''}>{c.author}</strong>
              )}
              {c.publishedAt && <span className="muted"> · {ago(c.publishedAt)}</span>}
            </small>
            <p>{!original && tr && !mine ? tr[i] : c.text}</p>
            <div className="comment-acts">
              <LikeBtn c={c} can={acc?.mode === 'web' && !acc.expired && !c.id.startsWith('mine-')} />
              {c.hearted && <span title="Aimé par le créateur">❤️</span>}
              {acc && !c.id.startsWith('mine-') && (
                <button className="link small" onClick={() => setReplying(replying === c.id ? '' : c.id)}>
                  Répondre
                </button>
              )}
            </div>
            {replying === c.id && <ReplyBox c={c} videoId={videoId} onDone={() => setReplying('')} />}
            {!nested && <Replies c={c} videoId={videoId} />}
          </div>
        </div>
      ))}
    </div>
  )
}

/** Fil complet : tri (meilleurs / plus récents), pages suivantes sans fin, réponses. */
export function CommentsSection({ videoId }: { videoId: string }) {
  const [sort, setSort] = useState<'TOP_COMMENTS' | 'NEWEST_FIRST'>('TOP_COMMENTS')
  const [pages, setPages] = useState<Comment[][]>([])
  const [next, setNext] = useState<string | undefined>(undefined)
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading')
  const gen = useRef(0)
  const acc = useAccount()
  const myTop = useMyComments(videoId).filter((m) => !m.parent)
  const fetched = pages.flat()
  // Mes commentaires en haut : la version renvoyée par YouTube (avec ses J'aime) si on la trouve.
  const pinned: Comment[] = [
    ...myTop.map((m) => fetched.find((x) => isMe(acc, x) && norm(x.text) === norm(m.text)) ?? asComment(acc, m.text, m.at)),
    ...fetched.filter((x) => isMe(acc, x) && !myTop.some((m) => norm(m.text) === norm(x.text))),
  ]
  const pinnedIds = new Set(pinned.map((x) => x.id))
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
      {state === 'ok' && pages.length === 1 && !pages[0].length && !pinned.length && <p className="muted">Commentaires désactivés ou absents.</p>}
      {pinned.length > 0 && (
        <div className="my-comments">
          <small className="muted">Mes commentaires</small>
          <Comments list={pinned} videoId={videoId} mine />
        </div>
      )}
      {pages.map((p, i) => {
        const l = p.filter((x) => !pinnedIds.has(x.id))
        return l.length ? <Comments key={i} list={l} videoId={videoId} /> : null
      })}
      {state === 'ok' && <Infinite hasMore={!!next} onMore={more} />}
    </div>
  )
}

import { useMemo, useState } from 'react'
import { Sheet } from './Sheet'
import { Icon } from './Icon'
import { INTERESTS } from '../lib/interests'
import { blockChannel, toggleBlock, useBlocked, type StoredVideo } from '../lib/storage'
import { detectTopics, excludeTopic, isTopic, norm, resetTopicHits, titleWords, topicId } from '../lib/topics'

/** « Ne plus voir ce type de vidéos » : thèmes reconnus + mots du titre + la chaîne elle-même. */
export function TopicSheet({ video, open, onClose }: { video: StoredVideo; open: boolean; onClose: () => void }) {
  const topics = useMemo(() => (open ? detectTopics(`${video.title} ${video.channelTitle}`) : []), [open, video.title, video.channelTitle])
  const words = useMemo(() => (open ? titleWords(video.title) : []), [open, video.title])
  const [pick, setPick] = useState<Set<string>>(new Set())
  const [chan, setChan] = useState(true)
  const flip = (k: string) => setPick((s) => (s.has(k) ? new Set([...s].filter((x) => x !== k)) : new Set([...s, k])))
  // Shorts : la chaîne n'est pas toujours connue ; le nom seul suffit à la masquer.
  const hide = chan && !!(video.channelId || video.channelTitle)
  const go = () => {
    topics.filter((t) => pick.has('t:' + t.key)).forEach((t) => excludeTopic(t.label, t.key, true))
    words.filter((w) => pick.has('w:' + w)).forEach((w) => excludeTopic(w, w, false))
    if (hide) blockChannel({ id: video.channelId, title: video.channelTitle, thumbnail: '' })
    setPick(new Set())
    onClose()
  }
  const n = pick.size + (hide ? 1 : 0)
  return (
    <Sheet open={open} onClose={onClose} title="Ne plus voir ce type de vidéos">
      <p className="muted small-text">Les vidéos de ces sujets disparaissent partout, et les chaînes qui en publient régulièrement aussi.</p>
      {topics.length > 0 && (
        <>
          <label className="sheet-label">Sujets reconnus</label>
          <div className="interest-grid left topic-chips">
            {topics.map((t) => (
              <button key={t.key} className={`interest ${pick.has('t:' + t.key) ? 'on' : ''}`} onClick={() => flip('t:' + t.key)}>
                {pick.has('t:' + t.key) && <Icon name="check" size={15} />}
                {t.label}
              </button>
            ))}
          </div>
        </>
      )}
      {words.length > 0 && (
        <>
          <label className="sheet-label">Mots du titre</label>
          <div className="interest-grid left topic-chips">
            {words.map((w) => (
              <button key={w} className={`interest ${pick.has('w:' + w) ? 'on' : ''}`} onClick={() => flip('w:' + w)}>
                {pick.has('w:' + w) && <Icon name="check" size={15} />}
                {w}
              </button>
            ))}
          </div>
        </>
      )}
      {video.channelTitle && (
        <button className={`pref topic-chan ${chan ? 'on' : ''}`} onClick={() => setChan(!chan)}>
          <span>
            <strong>Masquer aussi « {video.channelTitle} »</strong>
          </span>
          <span className={`switch ${chan ? 'on' : ''}`} />
        </button>
      )}
      <button className="btn export-btn" disabled={!n} onClick={go}>
        <Icon name="block" size={18} /> Exclure {n ? `(${n})` : ''}
      </button>
    </Sheet>
  )
}

/** Réglages : liste des sujets exclus, ajout d'un thème ou d'un mot. */
export function TopicsSection() {
  const blocked = useBlocked()
  const topics = blocked.filter(isTopic)
  const [q, setQ] = useState('')
  const n = norm(q)
  const sugg = n ? INTERESTS.filter((i) => norm(i.label).includes(n) && !blocked.some((b) => b.id === topicId(i.key, true))).slice(0, 8) : []
  const remove = (c: (typeof topics)[number]) => (toggleBlock(c), resetTopicHits())
  return (
    <section className="plain">
      <h2>Sujets exclus</h2>
      <p className="muted small-text">Tape un thème ou un mot (ex. « football », « politique », « Minecraft ») : ces vidéos et les chaînes qui en font n’apparaîtront plus.</p>
      <form
        className="music-search"
        onSubmit={(e) => {
          e.preventDefault()
          if (!q.trim()) return
          if (sugg[0] && norm(sugg[0].label) === n) excludeTopic(sugg[0].label, sugg[0].key, true)
          else excludeTopic(q.trim(), q.trim(), false)
          setQ('')
        }}
      >
        <Icon name="block" size={18} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Exclure un sujet ou un mot" enterKeyHint="done" />
        {q && (
          <button className="link" type="submit">
            Ajouter
          </button>
        )}
      </form>
      {sugg.length > 0 && (
        <div className="interest-grid left topic-chips">
          {sugg.map((i) => (
            <button key={i.key} className="interest" onClick={() => (excludeTopic(i.label, i.key, true), setQ(''))}>
              <Icon name="plus" size={15} /> {i.label}
            </button>
          ))}
        </div>
      )}
      {topics.length === 0 ? (
        <p className="muted">Aucun sujet exclu.</p>
      ) : (
        <div className="interest-grid left topic-chips">
          {topics.map((t) => (
            <button key={t.id} className="interest on" onClick={() => remove(t)} aria-label={`Réautoriser ${t.title}`}>
              {t.title} <Icon name="close" size={14} />
            </button>
          ))}
        </div>
      )}
    </section>
  )
}

// Surveille le temps d'écran : compte le temps passé, rappelle de faire une pause,
// bloque quand une limite est atteinte (en profil enfant, seul le code permet de continuer).
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { addBonus, addUsage, checkPin, fmtDur, overLimit, today } from '../lib/wellbeing'
import { getSettings, useSettings } from '../lib/storage'

const TICK = 15

export function Wellbeing() {
  const { pathname } = useLocation()
  const nav = useNavigate()
  const s = useSettings()
  const [block, setBlock] = useState<ReturnType<typeof overLimit>>(null)
  const onShorts = pathname.startsWith('/shorts')
  const path = useRef(pathname)
  path.current = pathname
  const sinceBreak = useRef(0)

  useEffect(() => {
    const check = () => setBlock(overLimit(path.current.startsWith('/shorts')))
    check()
    const t = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return
      const sh = path.current.startsWith('/shorts')
      addUsage(TICK, sh)
      sinceBreak.current += TICK
      const every = getSettings().breakEvery
      if (every && sinceBreak.current >= every * 60) {
        sinceBreak.current = 0
        window.dispatchEvent(new CustomEvent('youfree:toast', { detail: `Ça fait ${every} min : pense à faire une pause 👀` }))
      }
      check()
    }, TICK * 1000)
    // Longue absence = la pause est faite.
    let hidden = 0
    const vis = () => {
      if (document.visibilityState === 'hidden') hidden = Date.now()
      else if (hidden && Date.now() - hidden > 5 * 60e3) sinceBreak.current = 0
    }
    document.addEventListener('visibilitychange', vis)
    return () => (clearInterval(t), document.removeEventListener('visibilitychange', vis))
  }, [])
  useEffect(() => setBlock(overLimit(onShorts)), [onShorts, s.dailyLimit, s.shortsLimit, s.bedtime])

  // Met en pause tout ce qui joue.
  useEffect(() => {
    if (!block) return
    document.querySelectorAll('video, audio').forEach((m) => (m as HTMLMediaElement).pause())
    document.querySelectorAll('iframe').forEach((f) => f.contentWindow?.postMessage('{"event":"command","func":"pauseVideo","args":[]}', '*'))
  }, [block, pathname])

  if (!block) return null
  const kid = s.kidMode && !!s.kidPin
  const t = today()
  const title = block === 'bedtime' ? 'C’est l’heure de dormir 🌙' : block === 'shorts' ? 'Assez de Shorts pour aujourd’hui' : 'Temps d’écran écoulé'
  const text =
    block === 'bedtime'
      ? `Heure du coucher : ${s.bedtime}.`
      : block === 'shorts'
        ? `${fmtDur(t.shorts)} de Shorts aujourd’hui (limite ${s.shortsLimit} min).`
        : `${fmtDur(t.total)} aujourd’hui (limite ${s.dailyLimit} min).`
  const more = () => (addBonus(block === 'shorts' ? 'shorts' : 'daily', 10), setBlock(null))
  return (
    <div className="wb-lock" role="dialog" aria-modal="true">
      <div className="wb-card">
        <div className="wb-ico">{block === 'bedtime' ? '🌙' : '⏳'}</div>
        <h2>{title}</h2>
        <p className="muted">{text}</p>
        {block === 'shorts' && (
          <button className="btn" onClick={() => nav('/')}>
            Retour à l’accueil
          </button>
        )}
        {kid ? <PinPrompt label="Encore 10 min (code parent)" onOk={more} /> : (
          <button className="btn ghost" onClick={more}>
            Encore 10 minutes
          </button>
        )}
      </div>
    </div>
  )
}

/** Saisie du code parent. */
export function PinPrompt({ label, onOk }: { label: string; onOk: () => void }) {
  const [pin, setPin] = useState('')
  const [err, setErr] = useState(false)
  return (
    <form
      className="pin-form"
      onSubmit={async (e) => {
        e.preventDefault()
        if (await checkPin(pin)) onOk()
        else (setErr(true), setPin(''))
      }}
    >
      <input type="password" inputMode="numeric" pattern="[0-9]*" maxLength={8} value={pin} onChange={(e) => (setPin(e.target.value.replace(/\D/g, '')), setErr(false))} placeholder="Code parent" aria-label="Code parent" />
      <button className="btn" disabled={pin.length < 4}>
        {label}
      </button>
      {err && <small className="err">Code incorrect</small>}
    </form>
  )
}

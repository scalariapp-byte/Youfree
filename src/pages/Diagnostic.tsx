// Diagnostic du mode sans clé : exécute chaque étape et affiche ce qui se passe,
// pour comprendre une page vide sur un téléphone sans outils de débogage.
import { copyText } from '../lib/toast'
import { useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { DEVICE, localFetch, canUseLocal, isNative } from '../lib/nativeFetch'
import { getHistory, getSettings } from '../lib/storage'
import { netCap } from '../lib/net'
import { getLog } from '../lib/log'
import { useNavigate } from 'react-router-dom'
import { NETS, isAdapted } from '../lib/social'
import { startTapDiag, stopTapDiag, tapDiagOn, tapEntries, tapVerdict } from '../lib/tapdiag'

interface Step {
  name: string
  status: 'ok' | 'ko' | 'run'
  detail: string
  ms?: number
}

const errText = (e: unknown) => {
  const err = e as Error
  return `${err?.name ?? 'Erreur'}: ${err?.message ?? String(e)}${err?.stack ? '\n' + err.stack.split('\n').slice(0, 4).join('\n') : ''}`
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const typesOf = (nodes: any[] = []) => {
  const counts: Record<string, number> = {}
  nodes.forEach((n) => {
    const t = n?.type ?? n?.constructor?.type ?? '?'
    counts[t] = (counts[t] ?? 0) + 1
  })
  return Object.entries(counts)
    .map(([t, c]) => `${t}×${c}`)
    .join(', ')
}

/** Un diagnostic par réseau : ses pages défilent à l'écran, puis le résultat s'affiche. */
function NetTests() {
  const nav = useNavigate()
  return (
    <section className="diag ok">
      <strong>Réseaux</strong>
      <p className="muted">Ouvre les pages une par une (30 à 60 secondes) et liste ce qui est coupé, caché, vide ou lent. Le rapport ne contient ni nom, ni message, ni publication.</p>
      <div className="row-btns">
        {Object.keys(NETS).filter(isAdapted).map((n) => (
          <button key={n} className="btn" onClick={() => nav(`/social/${n}?diag=1`)}>
            {NETS[n].name}
          </button>
        ))}
      </div>
    </section>
  )
}

export function Diagnostic() {
  const [steps, setSteps] = useState<Step[]>([])
  const [running, setRunning] = useState(false)
  const [vid, setVid] = useState('')

  const run = async () => {
    const testId = vid.match(/(?:youtu\.be\/|v=|shorts\/|embed\/|live\/)([\w-]{11})/)?.[1] ?? (/^[\w-]{11}$/.test(vid.trim()) ? vid.trim() : getHistory()[0]?.id ?? 'aqz-KE-bpKQ')
    setRunning(true)
    const list: Step[] = []
    const push = (s: Step) => {
      list.push(s)
      setSteps([...list])
    }
    const step = async (name: string, fn: () => Promise<string>) => {
      const s: Step = { name, status: 'run', detail: '' }
      push(s)
      const t0 = performance.now()
      try {
        s.detail = await fn()
        s.status = 'ok'
      } catch (e) {
        s.detail = errText(e)
        s.status = 'ko'
      }
      s.ms = Math.round(performance.now() - t0)
      setSteps([...list])
      return s.status === 'ok'
    }

    const st = getSettings()
    push({
      name: 'Environnement',
      status: 'ok',
      detail: [
        `plateforme=${Capacitor.getPlatform()} natif=${isNative()} sansCléPossible=${canUseLocal()}`,
        `région=${st.region} lecteur=${st.player}`,
        `shorts=${st.showShorts}`,
        `navigateur=${navigator.userAgent}`,
      ].join('\n'),
    })

    await step('Requête HTTP brute vers youtube.com', async () => {
      const r = await localFetch('https://www.youtube.com/youtubei/v1/config?prettyPrint=false', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: '2.20251101.00.00', hl: 'en', gl: st.region } } }),
      })
      const text = await r.text()
      return `HTTP ${r.status}, ${text.length} caractères\n${text.slice(0, 200)}`
    })

    let yt: any
    const okSession = await step('Création de la session youtubei.js', async () => {
      const { Innertube } = await import('youtubei.js/web')
      yt = await Innertube.create({ lang: 'en', location: st.region, retrieve_player: false, generate_session_locally: true, fetch: localFetch })
      return `client=${yt.session.context?.client?.clientName} version=${yt.session.context?.client?.clientVersion}`
    })

    if (okSession) {
      await step('Recherche « musique »', async () => {
        const r = await yt.search('musique', { type: 'video' })
        const local = await import('../lib/innertube')
        const vids = await local.search('musique')
        return `nœuds bruts: ${typesOf(r.results)}\nvidéos lues par la librairie: ${r.videos?.length ?? 0} (${typesOf(r.videos)})\nvidéos affichables: ${vids.videos.length}\n${vids.videos
          .slice(0, 3)
          .map((v) => `- ${v.title} | ${v.channelTitle} | ${v.durationSec}s | ${v.views} vues`)
          .join('\n')}`
      })
      await step('Page vidéo (/next)', async () => {
        const local = await import('../lib/innertube')
        const v = await local.video('jNQXAC9IVRw')
        return `${v.title} | ${v.channelTitle} | ${v.views} vues`
      })
      await step('Chaîne et ses vidéos', async () => {
        const local = await import('../lib/innertube')
        const c = await local.channel('UC4QobU6STFB0P71PMvOGN5A')
        const v = await local.playlistVideos('UU4QobU6STFB0P71PMvOGN5A')
        return `${c.title} | ${c.subscribers} abonnés | ${v.videos.length} vidéos`
      })
      await step('Je ne suis pas un robot (jeton YouTube)', async () => {
        const { verifyHuman, botState, potStreams } = await import('../lib/potoken')
        const ok = await verifyHuman(true)
        if (!ok) throw new Error(botState().message)
        const r = await potStreams('jNQXAC9IVRw')
        const st = await import('../lib/stream').then((m) => m.getStreamsOther('jNQXAC9IVRw', 'aucun'))
        const aud = st.formats.find((f) => f.audio && !f.video)
        let big = 'pas de piste audio'
        if (aud) {
          const { range } = await import('../lib/blobAudio')
          big = await range(aud.url, 0, (1 << 20) - 1).then((x) => `1 Mo de son reçu (HTTP ${x.status}, ${x.bytes.length} octets)`, (e) => `son refusé : ${(e as Error).message}`)
        }
        return `vérification ok · ${r?.client ?? '?'} : ${r?.formats.length ?? 0} formats · flux utilisé : ${st.client}, qualités ${st.qualities.map((q) => q.height).join(',')}\n${big}`
      })
      await step('Musique (lecture directe)', async () => {
        const l = await import('../lib/innertube')
        const t = (await l.musicSearch('stromae'))[0]
        if (!t) throw new Error('recherche musique vide')
        const { getStreams } = await import('../lib/stream')
        const st = await getStreams(t.id)
        const auds = st.formats.filter((f) => f.audio && !f.video)
        const lines = [`titre=${t.title} (${t.id}) client=${st.client} pistes audio=${auds.length}`]
        for (const f of auds.slice(0, 3)) {
          const r = await localFetch(f.url, { headers: { Range: 'bytes=0-1023' } })
          const el = new Audio()
          const res = await new Promise<string>((ok) => {
            el.oncanplay = () => ok('lisible')
            el.onerror = () => ok(`refusée par le lecteur (code ${el.error?.code} ${el.error?.message ?? ''})`)
            setTimeout(() => ok('délai dépassé'), 8000)
            el.src = f.url
            el.load()
          })
          lines.push(`${f.mime.split(';')[0]} ${Math.round(f.bitrate / 1000)} kb/s : serveur HTTP ${r.status}, ${res}`)
        }
        if (st.hlsRaw) {
          try {
            const { hlsMaster, hlsAudioUri } = await import('../lib/hls')
            const m = await hlsMaster(st.hlsRaw)
            const u = await hlsAudioUri(st.hlsRaw, 'fr', false)
            const el = new Audio()
            const res = await new Promise<string>((ok) => {
              el.oncanplay = () => ok('lisible')
              el.onerror = () => ok(`refusée (code ${el.error?.code})`)
              setTimeout(() => ok('délai dépassé'), 8000)
              el.src = u
              el.load()
            })
            lines.push(`HLS : ${m.audios.length} piste(s) audio, ${m.variants.length} variante(s) ; piste audio seule : ${res}`)
          } catch (e) {
            lines.push(`HLS : ${(e as Error).message}`)
          }
        } else lines.push('HLS : absent')
        return lines.join('\n')
      })
      await step('Téléchargement musique (hors ligne)', async () => {
        const l = await import('../lib/innertube')
        const t = (await l.musicSearch('stromae papaoutai'))[0]
        if (!t) throw new Error('recherche musique vide')
        const off = await import('../lib/offline')
        const had = off.isOffline(t.id)
        const t0 = performance.now()
        await off.saveOffline(t)
        const size = off.offlineSize()
        if (!had) await off.removeOffline(t.id)
        return `titre=${t.title} enregistré et lisible en ${Math.round(performance.now() - t0)} ms (total hors ligne ${Math.round(size / 1e6)} Mo)`
      })
      await qualityDiag(step, testId)
      await step('Flux vidéo (lecture sans pub, téléchargement)', async () => {
        const { getStreams, downloadOptions } = await import('../lib/stream')
        const st = await getStreams('jNQXAC9IVRw')
        const r = await localFetch(st.video, { headers: { Range: 'bytes=0-1023' } })
        return `client=${st.client} qualités=${st.qualities.map((q) => q.height).join(',')} téléchargement=${downloadOptions(st).map((o) => o.height).join(',')}\naccès au flux : HTTP ${r.status}`
      })
    }
    setRunning(false)
  }

  const report = steps.map((s) => `[${s.status.toUpperCase()}] ${s.name}${s.ms != null ? ` (${s.ms} ms)` : ''}\n${s.detail}`).join('\n\n')

  return (
    <div className="page settings diagnostics">
      <h1 className="page-title">Diagnostic</h1>
      <p className="muted">Teste chaque étape du mode sans clé. Si quelque chose échoue, copie le rapport et envoie-le.</p>
      <label className="diag-id">
        Vidéo à tester (lien ou identifiant, sinon la dernière regardée)
        <input value={vid} onChange={(e) => setVid(e.target.value)} placeholder="https://youtu.be/…" />
      </label>
      <div className="row-btns">
        <button className="btn" onClick={run} disabled={running}>
          {running ? 'Test en cours…' : 'Lancer le diagnostic'}
        </button>
        {steps.length > 0 && !running && (
          <button className="btn ghost" onClick={() => copyText(report, 'Rapport copié')}>
            Copier le rapport
          </button>
        )}
      </div>
      {isNative() && <NetTests />}
      <TapTest />
      {steps.map((s, i) => (
        <section key={i} className={`diag ${s.status}`}>
          <strong>
            {s.status === 'ok' ? '✅' : s.status === 'ko' ? '❌' : '⏳'} {s.name}
            {s.ms != null && <small className="muted"> · {s.ms} ms</small>}
          </strong>
          {s.detail && <pre>{s.detail}</pre>}
        </section>
      ))}
    </div>
  )
}

type StepFn = (name: string, fn: () => Promise<string>) => Promise<boolean>

/** Qualité vidéo : connexion, flux disponibles, qualité choisie, débit réel, décodeurs, journal du lecteur. */
async function qualityDiag(step: StepFn, id: string) {
  const conn = (navigator as any).connection ?? {}
  const st = getSettings()
  const cap = netCap()
  await step('Qualité vidéo : connexion et réglages', async () =>
    [
      `réseau : type=${conn.type ?? '?'} estimation=${conn.effectiveType ?? '?'} débit estimé=${conn.downlink ?? '?'} Mbit/s économie=${st.dataSaver ? 'OUI (360p max)' : 'non'}${conn.saveData ? ' (économie de données Android active)' : ''}`,
      `plafond selon la connexion : ${cap >= 4320 ? 'aucun' : cap + 'p'}`,
      `qualité préférée (vidéos) : ${st.quality}p · Shorts : 1080p`,
      `écran : ${screen.width}×${screen.height} ×${devicePixelRatio}`,
      cap < 720 ? '⚠ la connexion fait baisser la qualité de départ' : '✓ pas de bridage par la connexion',
    ].join('\n'),
  )
  await step(`Qualité vidéo : décodeurs du ${DEVICE}`, async () => {
    const codecs: [string, string][] = [
      ['H.264 1080p', 'video/mp4; codecs="avc1.640028"'],
      ['VP9', 'video/webm; codecs="vp9"'],
      ['AV1', 'video/mp4; codecs="av01.0.08M.08"'],
      ['HLS natif', 'application/vnd.apple.mpegurl'],
    ]
    const v = document.createElement('video')
    return codecs.map(([n, t]) => `${n} : ${(window as any).MediaSource?.isTypeSupported?.(t) || v.canPlayType(t) ? 'oui' : 'non'}`).join(' · ')
  })
  let streams: any
  await step(`Qualité vidéo : flux disponibles (${id})`, async () => {
    const { getVideoStreams } = await import('../lib/stream')
    streams = await getVideoStreams(id)
    const direct = streams.qualities.map((q: any) => q.height)
    const lines = [`client=${streams.client}`, `flux directs : ${direct.join(', ') || 'aucun'}p`]
    if (streams.hls) {
      const { hlsMaster } = await import('../lib/hls')
      const m = await hlsMaster(streams.hls)
      const vs = [...new Map(m.variants.map((x: any) => [x.height, x])).values()].sort((a: any, b: any) => b.height - a.height)
      lines.push(`HLS : ${vs.map((x: any) => `${x.height}p (${(x.bandwidth / 1e6).toFixed(1)} Mbit/s)`).join(', ')}`)
      lines.push(`pistes audio HLS : ${m.audios.length}`)
    } else lines.push('HLS : aucun')
    const best = Math.max(0, ...direct)
    const useHls = streams.hls && (!direct.length || direct[0] < 480)
    const want = Math.min(st.quality, cap)
    lines.push(`→ lecture vidéo : ${useHls ? 'HLS' : 'flux direct'} ${useHls ? '' : `${streams.qualities.find((q: any) => q.height <= want)?.height ?? best}p`}`)
    if (!useHls && best < 720) lines.push('⚠ YouTube ne donne que de la basse qualité à ce client : fais « Je ne suis pas un robot » (Réglages › Musique) pour débloquer le 1080p')
    return lines.join('\n')
  })
  if (streams)
    await step('Qualité vidéo : débit réel vers YouTube', async () => {
      let url = streams.qualities[0]?.url as string | undefined
      if (!url && streams.hls) {
        const { hlsMaster } = await import('../lib/hls')
        const m = await hlsMaster(streams.hls)
        const top = [...m.variants].sort((a: any, b: any) => b.height - a.height)[0]
        const pl = await localFetch(top.uri)
        const seg = (await pl.text()).split(/\r?\n/).find((l) => l && !l.startsWith('#'))
        url = seg ? new URL(seg, top.uri).toString() : undefined
      }
      if (!url) throw new Error('aucune URL à tester')
      const t0 = performance.now()
      const r = await localFetch(url, { headers: { Range: 'bytes=0-2097151' } })
      const n = (await r.arrayBuffer()).byteLength
      const sec = (performance.now() - t0) / 1000
      const mbit = (n * 8) / 1e6 / sec
      const ok = mbit >= 6 ? '1080p' : mbit >= 3 ? '720p' : mbit >= 1.5 ? '480p' : mbit >= 0.8 ? '360p' : '240p'
      return `HTTP ${r.status} · ${(n / 1e6).toFixed(2)} Mo en ${sec.toFixed(1)} s = ${mbit.toFixed(1)} Mbit/s\n→ suffisant jusqu’à ${ok} sans blocage${mbit < 3 ? '\n⚠ débit faible : la qualité baissera pour éviter les coupures' : ''}`
    })
  await step('Qualité vidéo : journal du lecteur (dernières lectures)', async () => {
    const lines = getLog().filter((l) => /\[(vidéo|short)\]/.test(l) && /flux ok|HLS|blocage|qualité|refus|repli|tout-en-un|image ok/.test(l)).slice(-15)
    return lines.join('\n') || 'Aucune lecture récente : regarde une vidéo ou un Short puis relance le diagnostic.'
  })
}

/** Test de la pause des Shorts : ce qui arrive vraiment quand on touche la vidéo. */
function TapTest() {
  const nav = useNavigate()
  const [, force] = useState(0)
  const lines = tapEntries()
  const on = tapDiagOn()
  const report = ['Test de la pause des Shorts', ...tapVerdict(lines), '', ...lines].join('\n')
  return (
    <section className="diag ok tap-test">
      <strong>⏯ Pause des Shorts (test du toucher)</strong>
      <p className="muted">Lance le test, touche la vidéo 3 ou 4 fois pour la mettre en pause, puis reviens ici et copie le rapport.</p>
      <div className="row-btns">
        <button className="btn" onClick={() => (startTapDiag(), nav('/shorts'))}>
          {on ? 'Recommencer le test' : 'Lancer le test'}
        </button>
        {lines.length > 0 && (
          <button className="btn ghost" onClick={() => copyText(report, 'Rapport copié')}>
            Copier le rapport
          </button>
        )}
        {on && (
          <button className="btn ghost" onClick={() => (stopTapDiag(), force((n) => n + 1))}>
            Arrêter
          </button>
        )}
      </div>
      {lines.length > 0 && (
        <>
          <ul className="tap-verdict">
            {tapVerdict(lines).map((v, i) => (
              <li key={i}>{v}</li>
            ))}
          </ul>
          <pre>{lines.slice(-40).join('\n')}</pre>
        </>
      )}
    </section>
  )
}

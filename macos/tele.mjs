// Vidéo et son sur la télé : Chromecast, Google TV et appareils « Cast » du même réseau.
// La télé lit elle-même la vidéo, que le Mac lui sert. Même fonctionnement que Tele.java sur Android.
import dgram from 'node:dgram'
import { randomBytes } from 'node:crypto'
import http from 'node:http'
import os from 'node:os'
import tls from 'node:tls'
import { HIDDEN, sleep } from './commun.mjs'
import { anon } from './http.mjs'

// ---------- Recherche (mDNS) : une question sur le réseau local, chaque appareil répond
const SERVICE = '_googlecast._tcp.local'
const dnsName = (n) => Buffer.concat([...n.split('.').map((p) => Buffer.concat([Buffer.from([p.length]), Buffer.from(p)])), Buffer.from([0])])
// 0x80 : réponse demandée directement à ce programme.
const QUESTION = Buffer.concat([Buffer.from([0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0]), dnsName(SERVICE), Buffer.from([0, 12, 0x80, 1])])

function readName(b, at) {
  const parts = []
  let end = -1
  for (let i = 0; i < 60; i++) {
    const n = b[at]
    if (n === undefined) throw new Error('réponse coupée')
    if (n >= 0xc0) {
      if (end < 0) end = at + 2
      at = b.readUInt16BE(at) & 0x3fff
      continue
    }
    if (!n) return { name: parts.join('.'), end: end < 0 ? at + 1 : end }
    parts.push(b.toString('utf8', at + 1, at + 1 + n))
    at += n + 1
  }
  throw new Error('nom sans fin')
}
/** Appareil décrit par une réponse : nom affiché, modèle, port. */
export function readAnswer(b, from) {
  let at = 12
  for (let i = b.readUInt16BE(4); i > 0; i--) at = readName(b, at).end + 4
  const total = b.readUInt16BE(6) + b.readUInt16BE(8) + b.readUInt16BE(10)
  const d = { id: '', name: '', model: '', host: from, port: 0 }
  for (let i = 0; i < total; i++) {
    const r = readName(b, at)
    const type = b.readUInt16BE(r.end)
    const size = b.readUInt16BE(r.end + 8)
    const data = r.end + 10
    at = data + size
    if (at > b.length) throw new Error('réponse coupée')
    if (!r.name.endsWith(SERVICE)) continue
    if (type === 33) d.port = b.readUInt16BE(data + 4)
    if (type === 16)
      for (let p = data; p < at; p += b[p] + 1) {
        const [, k, v] = b.toString('utf8', p + 1, p + 1 + b[p]).match(/^(\w+)=(.*)$/s) ?? []
        if (k === 'id') d.id = v
        if (k === 'fn') d.name = v
        if (k === 'md') d.model = v
      }
  }
  return d.port && d.name ? { ...d, id: d.id || `${from}:${d.port}` } : null
}

const known = new Map()
async function devices() {
  const test = HIDDEN && (process.env.ECRIN_TELE ?? '').match(/^127\.0\.0\.1:(\d+)$/)
  if (test) known.set('essai', { id: 'essai', name: 'Télé d’essai', model: '', host: '127.0.0.1', port: Number(test[1]) })
  else {
    const found = new Map()
    const socks = []
    for (const { address } of Object.values(os.networkInterfaces()).flat().filter((a) => a.family === 'IPv4' && !a.internal)) {
      const s = dgram.createSocket('udp4')
      socks.push(s)
      s.on('error', () => {})
      s.on('message', (b, r) => {
        try {
          const d = readAnswer(b, r.address)
          if (d) found.set(d.id, d)
        } catch {
          /* réponse d'un autre appareil */
        }
      })
      s.bind(0, address, () => {
        const ask = () => {
          try {
            s.setMulticastInterface(address)
            s.send(QUESTION, 5353, '224.0.0.251', () => {})
          } catch {
            /* carte réseau sans diffusion, ou recherche finie */
          }
        }
        ask()
        setTimeout(ask, 700)
      })
    }
    await sleep(2200)
    for (const s of socks)
      try {
        s.close()
      } catch {
        /* jamais ouvert */
      }
    for (const [id, d] of found) known.set(id, d)
    return { devices: [...found.values()].map(({ id, name, model }) => ({ id, name, model })) }
  }
  return { devices: [...known.values()].map(({ id, name, model }) => ({ id, name, model })) }
}

// ---------- Messages Cast v2 : longueur sur 4 octets, puis un petit message protobuf
const NS = { link: 'urn:x-cast:com.google.cast.tp.connection', beat: 'urn:x-cast:com.google.cast.tp.heartbeat', tv: 'urn:x-cast:com.google.cast.receiver', media: 'urn:x-cast:com.google.cast.media' }
const PLAYER = 'CC1AD845'
const varint = (n) => {
  const out = []
  do {
    out.push((n & 0x7f) | (n > 0x7f ? 0x80 : 0))
    n >>>= 7
  } while (n)
  return Buffer.from(out)
}
const field = (k, text) => {
  const b = Buffer.from(text)
  return Buffer.concat([Buffer.from([(k << 3) | 2]), varint(b.length), b])
}
export function encode(to, ns, json, from = 'sender-ecrin') {
  const b = Buffer.concat([Buffer.from([8, 0]), field(2, from), field(3, to), field(4, ns), Buffer.from([0x28, 0]), field(6, JSON.stringify(json))])
  const size = Buffer.alloc(4)
  size.writeUInt32BE(b.length)
  return Buffer.concat([size, b])
}
export function decode(b) {
  const f = {}
  let at = 0
  const num = () => {
    let r = 0
    for (let shift = 0; at < b.length; shift += 7) {
      const x = b[at++]
      r += (x & 0x7f) * 2 ** shift
      if (!(x & 0x80)) break
    }
    return r
  }
  while (at < b.length) {
    const tag = num()
    if ((tag & 7) === 0) num()
    else if ((tag & 7) === 2) {
      const n = num()
      f[tag >>> 3] = b.toString('utf8', at, at + n)
      at += n
    } else return null
  }
  try {
    return { from: f[2] ?? '', to: f[3] ?? '', ns: f[4] ?? '', json: JSON.parse(f[6]) }
  } catch {
    return null
  }
}
/** Découpe le flux reçu en messages. */
export function reader(got) {
  let left = Buffer.alloc(0)
  return (part) => {
    left = Buffer.concat([left, part])
    while (left.length >= 4) {
      const n = left.readUInt32BE(0)
      if (n > 1_000_000) throw new Error('message trop long')
      if (left.length < n + 4) return
      const m = decode(left.subarray(4, n + 4))
      left = left.subarray(n + 4)
      if (m) got(m)
    }
  }
}

// ---------- La piste, servie à la télé
const CHUNK = 1 << 20
const youtube = (url) => {
  try {
    const u = new URL(url)
    if (HIDDEN && process.env.ECRIN_TELE && u.hostname === '127.0.0.1') return true
    return u.protocol === 'https:' && u.hostname.endsWith('.googlevideo.com')
  } catch {
    return false
  }
}
async function part(item, from, to) {
  if (item.bytes) return item.bytes.subarray(from, to + 1)
  const r = await anon().fetch(item.url, { headers: { Range: `bytes=${from}-${to}` }, credentials: 'omit' })
  if (r.status !== 206) throw new Error(`HTTP ${r.status}`)
  item.size ??= Number((r.headers.get('content-range') ?? '').split('/')[1]) || 0
  return Buffer.from(await r.arrayBuffer())
}
/** Demande simple, avec deux nouveaux essais. */
async function get(url) {
  for (let i = 0; ; i++) {
    try {
      const r = await anon().fetch(url, { credentials: 'omit' })
      if (r.status !== 200) throw new Error(`HTTP ${r.status}`)
      return r
    } catch (e) {
      if (i === 2) throw e
      await sleep(400 * (i + 1))
    }
  }
}
/** Vidéo en morceaux : la télé demande chaque liste et chaque morceau au Mac. */
async function pieces(item, route, kind, n, req, res) {
  const head = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }
  const send = (type, b) => res.writeHead(200, { ...head, 'Content-Type': type, 'Content-Length': b.length }).end(req.method === 'HEAD' ? undefined : b)
  const local = (base, u) => {
    const url = new URL(u, base).href
    if (!item.index.has(url)) item.index.set(url, item.segs.push(url) - 1)
    return `${route}/s/${item.index.get(url)}`
  }
  const url = kind === 'l' ? item.lists[n] : item.segs[n]
  if (kind && (!url || !youtube(url))) return res.writeHead(404).end()
  if (kind === 's') {
    const r = await get(url)
    return send(r.headers.get('content-type') || 'video/mp2t', Buffer.from(await r.arrayBuffer()))
  }
  let text = item.master
  if (kind) {
    const lines = (await (await get(url)).text()).split(/\r?\n/).filter(Boolean)
    text = lines.map((l) => (l.startsWith('#') ? l.replace(/URI="([^"]*)"/, (_, u) => `URI="${local(url, u)}"`) : local(url, l))).join('\n') + '\n'
  }
  send('application/vnd.apple.mpegurl', Buffer.from(text))
}
async function serve(items, req, res) {
  const [, route, kind, n] = /^(\/[0-9a-f]{32})(?:\/([ls])\/(\d{1,7}))?$/.exec(req.url) ?? []
  const item = items.get(route)
  if (item?.master && /^(GET|HEAD)$/.test(req.method)) return pieces(item, route, kind, Number(n), req, res)
  if (!item || !/^(GET|HEAD|OPTIONS)$/.test(req.method)) return res.writeHead(404).end()
  const head = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'Content-Type': item.mime }
  if (req.method === 'OPTIONS') return res.writeHead(204, head).end()
  const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '')
  const from = m ? Number(m[1]) : 0
  let ready = null
  if (!item.size) {
    // Taille inconnue : le premier morceau la donne.
    ready = await part(item, from, from + CHUNK - 1)
    if (!item.size) throw new Error('taille inconnue')
  }
  if (from >= item.size) return res.writeHead(416, { ...head, 'Content-Range': `bytes */${item.size}` }).end()
  const end = Math.min(m?.[2] ? Number(m[2]) : Infinity, item.size - 1)
  res.writeHead(m ? 206 : 200, { ...head, 'Content-Length': end - from + 1, ...(m && { 'Content-Range': `bytes ${from}-${end}/${item.size}` }) })
  if (req.method === 'HEAD') return res.end()
  for (let at = from; at <= end && !res.destroyed; ) {
    let b = ready ?? (await part(item, at, Math.min(at + CHUNK - 1, end)))
    ready = null
    if (!b.length) throw new Error('morceau vide')
    if (b.length > end - at + 1) b = b.subarray(0, end - at + 1)
    at += b.length
    if (!res.write(b) && !res.destroyed) await new Promise((r) => (res.once('drain', r), res.once('close', r)))
  }
  res.end()
}

// ---------- Une télé connectée
let live = null

async function open(d, emit) {
  const sock = tls.connect({ host: d.host, port: d.port, rejectUnauthorized: false })
  // Certificat propre à chaque appareil, comme pour toutes les applis Cast : on reste sur le réseau local.
  await new Promise((ok, ko) => {
    const t = setTimeout(() => ko(new Error(`${d.name} ne répond pas`)), 6000)
    sock.once('secureConnect', () => (clearTimeout(t), ok()))
    sock.once('error', () => (clearTimeout(t), ko(new Error(`${d.name} ne répond pas`))))
  }).catch((e) => (sock.destroy(), Promise.reject(e)))
  sock.on('error', () => {})
  sock.setNoDelay(true)

  const items = new Map()
  const server = http.createServer((q, r) => void serve(items, q, r).catch(() => (r.headersSent ? r.destroy() : r.writeHead(502).end())))
  const me = sock.localAddress.replace(/^::ffff:/, '')
  await new Promise((ok, ko) => (server.once('error', ko), server.listen(0, me, ok))).catch((e) => (sock.destroy(), Promise.reject(e)))
  const base = `http://${me}:${server.address().port}`

  let ids = 0
  let app = null
  let cur = null
  let over = false
  let heard = Date.now()
  let volume = 1
  let ready
  const launched = new Promise((r) => (ready = r))
  const send = (to, ns, json) => sock.writable && sock.write(encode(to, ns, json))
  const ask = (to, ns, json) => {
    const requestId = ++ids
    send(to, ns, { ...json, requestId })
    return requestId
  }
  const media = (json) => app && cur?.session != null && ask(app.transportId, NS.media, { ...json, mediaSessionId: cur.session })

  const close = (why = '') => {
    if (over) return
    over = true
    clearInterval(beat)
    clearInterval(poll)
    if (live === self) live = null
    server.close()
    server.closeAllConnections()
    // Laisse partir « STOP » avant de raccrocher.
    sock.end()
    setTimeout(() => sock.destroy(), 1000)
    ready(false)
    emit({ connected: false, why })
  }
  const say = (more = {}) => cur && emit({ connected: true, key: cur.key, state: cur.state, idle: cur.idle, time: cur.time, volume, ...more })

  function tvStatus(s) {
    if (typeof s?.volume?.level === 'number') {
      volume = s.volume.level
      emit({ connected: true, volume })
    }
    const a = s?.applications?.[0]
    if (app) {
      if (a?.sessionId !== app.sessionId) close(a && !a.isIdleScreen ? 'Une autre appli utilise la télé' : 'Diffusion arrêtée sur la télé')
    } else if (a?.appId === PLAYER && a.transportId) {
      app = { sessionId: a.sessionId, transportId: a.transportId }
      send(app.transportId, NS.link, { type: 'CONNECT' })
      ready(true)
    }
  }
  function mediaStatus(list) {
    for (const s of list ?? []) {
      if (!cur) return
      if (cur.session == null && s.media?.contentId === cur.url) {
        cur.session = s.mediaSessionId
        // Ordres donnés pendant que la télé préparait la piste.
        if (cur.wantTime != null) media({ type: 'SEEK', currentTime: cur.wantTime })
        if (!cur.wantPlay) media({ type: 'PAUSE' })
        if (cur.rate !== 1) media({ type: 'SET_PLAYBACK_RATE', playbackRate: cur.rate })
      }
      if (s.mediaSessionId !== cur.session) continue
      if (s.playerState) cur.state = s.playerState
      cur.idle = s.playerState === 'IDLE' ? (s.idleReason ?? '') : ''
      if (typeof s.currentTime === 'number') cur.time = s.currentTime
      if (cur.idle === 'ERROR') say({ error: 'La télé n’arrive pas à lire cette vidéo' })
      else say()
    }
  }
  sock.on(
    'data',
    (() => {
      const read = reader(({ from, ns, json }) => {
        heard = Date.now()
        if (ns === NS.beat && json.type === 'PING') send(from, NS.beat, { type: 'PONG' })
        else if (json.type === 'RECEIVER_STATUS') tvStatus(json.status)
        else if (json.type === 'MEDIA_STATUS') mediaStatus(json.status)
        else if (json.type === 'LOAD_FAILED' && json.requestId === cur?.load) say({ error: 'La télé refuse cette vidéo' })
        else if (json.type === 'LAUNCH_ERROR') close('Le lecteur de la télé n’a pas démarré')
        else if (ns === NS.link && json.type === 'CLOSE' && from === app?.transportId) close('Diffusion arrêtée sur la télé')
      })
      return (b) => {
        try {
          read(b)
        } catch {
          close('Réponse illisible de la télé')
        }
      }
    })(),
  )
  sock.on('close', () => close('Connexion à la télé perdue'))
  const beat = setInterval(() => {
    if (Date.now() - heard > 20000) close('Connexion à la télé perdue')
    else send('receiver-0', NS.beat, { type: 'PING' })
  }, 5000)
  // La télé n'annonce que les changements : sa position exacte est redemandée régulièrement.
  const poll = setInterval(() => cur?.state === 'PLAYING' && media({ type: 'GET_STATUS' }), 4000)

  const self = {
    close,
    launched,
    load(o) {
      if (o.hls ? !o.hls.lists.every(youtube) : !o.bytes && !youtube(o.url)) throw new Error('Adresse refusée')
      if (!/^(audio|video|application)\/[\w.+-]+$/.test(o.mime ?? '')) throw new Error('Format refusé')
      const route = `/${randomBytes(16).toString('hex')}`
      const bytes = o.bytes ? Buffer.from(o.bytes) : null
      // La piste précédente reste un instant : la télé peut encore la lire.
      while (items.size > 1) items.delete(items.keys().next().value)
      items.set(route, { url: o.url, bytes, size: bytes?.length, mime: o.mime, ...(o.hls && { master: String(o.hls.master).replaceAll('{base}', route), lists: o.hls.lists, segs: [], index: new Map() }) })
      const time = Math.max(0, Number(o.time) || 0)
      cur = { key: o.key, url: base + route, session: null, state: 'BUFFERING', idle: '', time, wantPlay: !!o.playing, wantTime: null, rate: Number(o.rate) || 1, load: 0 }
      const image = !!o.hls || o.mime.startsWith('video/')
      const art = /^https:\/\//.test(o.art ?? '') ? [{ url: o.art }] : []
      cur.load = ask(app.transportId, NS.media, {
        type: 'LOAD',
        sessionId: app.sessionId,
        autoplay: cur.wantPlay,
        ...(!o.live && { currentTime: time }),
        media: {
          contentId: cur.url,
          contentType: o.mime,
          streamType: o.live ? 'LIVE' : 'BUFFERED',
          ...(o.hls && { hlsSegmentFormat: o.fmp4 ? 'fmp4' : 'ts_aac', hlsVideoSegmentFormat: o.fmp4 ? 'fmp4' : 'mpeg2_ts' }),
          metadata: { metadataType: image ? 0 : 3, title: String(o.title ?? ''), [image ? 'subtitle' : 'artist']: String(o.artist ?? ''), images: art },
        },
      })
    },
    play: () => cur && ((cur.wantPlay = true), media({ type: 'PLAY' })),
    pause: () => cur && ((cur.wantPlay = false), media({ type: 'PAUSE' })),
    seek(time) {
      if (!cur || !(time >= 0)) return
      if (cur.session == null) cur.wantTime = time
      else media({ type: 'SEEK', currentTime: time })
    },
    rate(r) {
      if (!cur || !(r > 0)) return
      cur.rate = r
      media({ type: 'SET_PLAYBACK_RATE', playbackRate: r })
    },
    volume(level) {
      if (level >= 0 && level <= 1) ask('receiver-0', NS.tv, { type: 'SET_VOLUME', volume: { level } })
    },
    stop() {
      if (app) ask('receiver-0', NS.tv, { type: 'STOP', sessionId: app.sessionId })
      app = null
      close()
    },
  }
  send('receiver-0', NS.link, { type: 'CONNECT' })
  ask('receiver-0', NS.tv, { type: 'GET_STATUS' })
  ask('receiver-0', NS.tv, { type: 'LAUNCH', appId: PLAYER })
  return self
}

export const stop = () => live?.stop()
/** `quiet(true)` coupe le son du Mac pendant que la télé joue. */
export const plugin = (emit, quiet) => ({
  devices,
  async connect({ id }) {
    const d = known.get(id)
    if (!d) throw new Error('Télé introuvable : relance la recherche')
    stop()
    const tv = await open(d, (s) => {
      if (!s.connected) quiet(false)
      emit(s)
    })
    live = tv
    if (!(await Promise.race([tv.launched, sleep(15000).then(() => false)]))) {
      tv.close()
      throw new Error(`${d.name} n’a pas démarré la lecture`)
    }
    return { name: d.name }
  },
  load(o) {
    if (!live) throw new Error('Aucune télé connectée')
    live.load(o)
    quiet(true)
  },
  /** Rien à envoyer (ou piste impossible à envoyer) : le Mac retrouve son son. */
  local() {
    live?.pause()
    quiet(false)
  },
  play: () => void live?.play(),
  pause: () => void live?.pause(),
  seek: ({ time }) => live?.seek(time),
  rate: ({ rate }) => live?.rate(rate),
  volume: ({ level }) => live?.volume(level),
  stop,
})

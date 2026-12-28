// Flux HLS de YouTube : seul format que le client IOS sert sans jeton anti-robot.
// Sert à trois choses : pistes audio par langue (doublages), musique, et téléchargement hors ligne.
import { CapacitorHttp } from '@capacitor/core'

export interface HlsAudio {
  uri: string
  lang: string
  name: string
  group: string
  isDefault: boolean
  original: boolean
  aiDub: boolean
}
export interface HlsMaster {
  audios: HlsAudio[]
  variants: { uri: string; bandwidth: number; height: number; audioGroup?: string; codecs?: string; size?: string; fps?: number }[]
}

const attrs = (line: string) => {
  const o: Record<string, string> = {}
  for (const m of line.matchAll(/([A-Z0-9-]+)=("[^"]*"|[^,]*)/g)) o[m[1]] = m[2].replace(/^"|"$/g, '')
  return o
}
const resolve = (base: string, u: string) => {
  try {
    return new URL(u, base).toString()
  } catch {
    return u
  }
}

async function getText(url: string) {
  const r = await CapacitorHttp.request({ url, method: 'GET', responseType: 'text' })
  if (r.status >= 400) throw new Error(`HTTP ${r.status}`)
  return typeof r.data === 'string' ? r.data : String(r.data ?? '')
}
async function getBytes(url: string) {
  let err: unknown
  for (let i = 0; i < 3; i++) {
    try {
      const r = await CapacitorHttp.request({ url, method: 'GET', responseType: 'arraybuffer' })
      if (r.status >= 400) throw new Error(`HTTP ${r.status}`)
      const bin = atob(typeof r.data === 'string' ? r.data : '')
      const out = new Uint8Array(bin.length)
      for (let j = 0; j < bin.length; j++) out[j] = bin.charCodeAt(j)
      return out
    } catch (e) {
      err = e
      await new Promise((ok) => setTimeout(ok, 500 * (i + 1)))
    }
  }
  throw err
}

const masters = new Map<string, Promise<HlsMaster>>()
/** Lit la liste principale : pistes audio (langues) et variantes vidéo. */
export function hlsMaster(url: string): Promise<HlsMaster> {
  if (!masters.has(url)) {
    const p = getText(url).then((txt) => {
      const lines = txt.split(/\r?\n/)
      const audios: HlsAudio[] = []
      const variants: HlsMaster['variants'] = []
      lines.forEach((l, i) => {
        if (l.startsWith('#EXT-X-MEDIA:') && /TYPE=AUDIO/.test(l)) {
          const a = attrs(l.slice(13))
          if (!a.URI) return
          const name = a.NAME ?? ''
          const id = a['YT-EXT-AUDIO-CONTENT-ID'] ?? ''
          audios.push({
            uri: resolve(url, a.URI),
            lang: (a.LANGUAGE ?? id.split('.')[0] ?? '').split(/[-_]/)[0].toLowerCase(),
            name,
            group: a['GROUP-ID'] ?? '',
            isDefault: a.DEFAULT === 'YES',
            original: /original/i.test(name) || /\.4$/.test(id),
            aiDub: /auto|automati|\bai\b|\bia\b/i.test(name),
          })
        } else if (l.startsWith('#EXT-X-STREAM-INF:')) {
          const a = attrs(l.slice(18))
          const uri = lines.slice(i + 1).find((x) => x && !x.startsWith('#'))
          if (uri) variants.push({ uri: resolve(url, uri), bandwidth: Number(a.BANDWIDTH) || 0, height: Math.min(...(a.RESOLUTION ?? '0x0').split('x').map((n) => Number(n) || 0)) || 0, audioGroup: a.AUDIO, codecs: a.CODECS, size: a.RESOLUTION, fps: Number(a['FRAME-RATE']) || undefined })
        }
      })
      return { audios, variants }
    })
    masters.set(url, p)
    p.catch(() => masters.delete(url))
  }
  return masters.get(url)!
}

/** Meilleure piste audio d'une langue (groupe au meilleur débit : 234 > 233). */
export function bestAudios(m: HlsMaster) {
  const byKey = new Map<string, HlsAudio>()
  for (const a of m.audios) {
    const k = `${a.lang}|${a.name}`
    const cur = byKey.get(k)
    if (!cur || Number(a.group) > Number(cur.group)) byKey.set(k, a)
  }
  return [...byKey.values()]
}

/** Piste audio choisie : ta langue (humaine, ou IA si autorisé), sinon l'originale. */
export function pickHlsAudio(m: HlsMaster, lang: string, allowAI: boolean) {
  const list = bestAudios(m)
  const mine = list.filter((a) => a.lang === lang && !a.aiDub)
  const ai = allowAI ? list.filter((a) => a.lang === lang && a.aiDub) : []
  const orig = list.filter((a) => a.original || a.isDefault)
  return mine[0] ?? ai[0] ?? orig[0] ?? list[0]
}

/** Extrait le son AAC (format ADTS, lisible tel quel) d'un flux MPEG-TS. */
export function tsToAdts(data: Uint8Array): Uint8Array {
  let pmtPid = -1
  let audioPid = -1
  const out: Uint8Array[] = []
  let cur: Uint8Array[] | null = null
  const flush = () => {
    if (!cur) return
    const pes = concat(cur)
    cur = null
    if (pes.length > 9 && pes[0] === 0 && pes[1] === 0 && pes[2] === 1) out.push(pes.subarray(9 + pes[8]))
  }
  let i = data.indexOf(0x47)
  while (i >= 0 && i + 188 <= data.length) {
    if (data[i] !== 0x47) {
      i = data.indexOf(0x47, i + 1)
      continue
    }
    const pusi = (data[i + 1] & 0x40) !== 0
    const pid = ((data[i + 1] & 0x1f) << 8) | data[i + 2]
    const afc = (data[i + 3] >> 4) & 3
    let p = i + 4
    if (afc === 3) p += 1 + data[p]
    if (afc !== 2 && p < i + 188) {
      if (pid === 0 || pid === pmtPid) {
        if (pusi) p += 1 + data[p]
        const secLen = ((data[p + 1] & 0x0f) << 8) | data[p + 2]
        const end = Math.min(p + 3 + secLen - 4, i + 188)
        if (pid === 0) {
          for (let j = p + 8; j + 4 <= end; j += 4) {
            if (((data[j] << 8) | data[j + 1]) !== 0) {
              pmtPid = ((data[j + 2] & 0x1f) << 8) | data[j + 3]
              break
            }
          }
        } else {
          const piLen = ((data[p + 10] & 0x0f) << 8) | data[p + 11]
          for (let j = p + 12 + piLen; j + 5 <= end; ) {
            const st = data[j]
            const epid = ((data[j + 1] & 0x1f) << 8) | data[j + 2]
            if ((st === 0x0f || st === 0x11) && audioPid < 0) audioPid = epid
            j += 5 + (((data[j + 3] & 0x0f) << 8) | data[j + 4])
          }
        }
      } else if (pid === audioPid) {
        if (pusi) {
          flush()
          cur = []
        }
        cur?.push(data.subarray(p, i + 188))
      }
    }
    i += 188
  }
  flush()
  return concat(out)
}

function concat(parts: Uint8Array[]) {
  const n = parts.reduce((a, b) => a + b.length, 0)
  const out = new Uint8Array(n)
  let o = 0
  for (const p of parts) (out.set(p, o), (o += p.length))
  return out
}

/** URL de la piste audio seule (ou, à défaut, de la plus petite variante vidéo). */
export async function hlsAudioUri(master: string, lang: string, allowAI: boolean) {
  const m = await hlsMaster(master)
  const a = pickHlsAudio(m, lang, allowAI)
  if (a) return a.uri
  const v = [...m.variants].sort((x, y) => x.bandwidth - y.bandwidth)[0]
  if (!v) throw new Error('liste HLS vide')
  return v.uri
}

/** Adresses des morceaux d'une liste HLS (`init` : en-tête des morceaux MP4). */
export async function hlsParts(uri: string): Promise<string[]> {
  const lines = (await getText(uri)).split(/\r?\n/)
  const map = lines.find((l) => l.startsWith('#EXT-X-MAP:'))
  const segs = lines.filter((l) => l && !l.startsWith('#')).map((l) => resolve(uri, l))
  if (!segs.length) throw new Error('aucun segment HLS')
  return map ? [resolve(uri, attrs(map.slice(11)).URI), ...segs] : segs
}

/** Meilleure variante H.264 par hauteur : la seule qui se range telle quelle dans un MP4. */
export function hlsHeights(m: HlsMaster) {
  const best = new Map<number, HlsMaster['variants'][number]>()
  for (const v of m.variants) {
    if (!v.height || (v.codecs && !/avc1/.test(v.codecs))) continue
    const cur = best.get(v.height)
    if (!cur || v.bandwidth > cur.bandwidth) best.set(v.height, v)
  }
  return best
}

/**
 * Vidéo en morceaux pour la télé : liste principale réécrite (H.264, son de la bonne langue) et adresses des
 * sous-listes. `{base}` est remplacé par l'adresse que l'appli sert à la télé.
 */
export async function hlsForTv(url: string, max: number, lang: string, allowAI: boolean) {
  const m = await hlsMaster(url)
  const ok = m.variants.filter((v) => {
    const [w, h] = (v.size ?? '0x0').split('x').map(Number)
    // Vidéo verticale : 720p au plus, sa hauteur dépasse sinon ce que beaucoup de télés décodent.
    return v.height && (!v.codecs || /avc1/.test(v.codecs)) && v.height <= (h > w ? Math.min(max, 720) : max) && (max > 720 || (v.fps ?? 30) <= 31)
  })
  const best = new Map<number, HlsMaster['variants'][number]>()
  for (const v of ok) if (!best.has(v.height) || v.bandwidth > best.get(v.height)!.bandwidth) best.set(v.height, v)
  const vars = [...best.values()].sort((a, b) => a.height - b.height)
  if (!vars.length) return null
  const snd = pickHlsAudio(m, lang, allowAI)
  const lists: string[] = []
  const add = (u: string) => `{base}/l/${lists.push(u) - 1}`
  const out = ['#EXTM3U', '#EXT-X-VERSION:6']
  if (snd && vars.some((v) => v.audioGroup)) out.push(`#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="son",NAME="Son",DEFAULT=YES,AUTOSELECT=YES,URI="${add(snd.uri)}"`)
  for (const v of vars)
    out.push(
      `#EXT-X-STREAM-INF:BANDWIDTH=${v.bandwidth || 1000000}${v.codecs ? `,CODECS="${v.codecs}"` : ''}${v.size ? `,RESOLUTION=${v.size}` : ''}${v.fps ? `,FRAME-RATE=${v.fps}` : ''}${snd && v.audioGroup ? ',AUDIO="son"' : ''}`,
      add(v.uri),
    )
  const fmp4 = /#EXT-X-MAP:/.test(await getText(vars[0].uri))
  return { hls: { master: out.join('\n') + '\n', lists }, fmp4 }
}

/** Télécharge une piste audio HLS entière et la rend lisible hors ligne (AAC ou MP4). */
export async function downloadHlsAudio(master: string, lang: string, allowAI: boolean, onPct: (p: number) => void): Promise<Blob> {
  const uri = await hlsAudioUri(master, lang, allowAI)
  const txt = await getText(uri)
  const lines = txt.split(/\r?\n/)
  const map = lines.find((l) => l.startsWith('#EXT-X-MAP:'))
  const segs = lines.filter((l) => l && !l.startsWith('#')).map((l) => resolve(uri, l))
  if (!segs.length) throw new Error('aucun segment HLS')
  const parts: Uint8Array[] = new Array(segs.length)
  let done = 0
  let next = 0
  const worker = async () => {
    while (next < segs.length) {
      const k = next++
      parts[k] = await getBytes(segs[k])
      onPct(Math.round((++done / segs.length) * 100))
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()])
  if (map) {
    // Segments MP4 fragmentés : en-tête + morceaux bout à bout.
    const init = await getBytes(resolve(uri, attrs(map.slice(11)).URI))
    return new Blob([init, ...parts] as BlobPart[], { type: 'audio/mp4' })
  }
  const aac = tsToAdts(concat(parts))
  if (!aac.length) throw new Error('aucun son dans le flux HLS')
  return new Blob([aac] as BlobPart[], { type: 'audio/aac' })
}

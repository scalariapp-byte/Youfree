// Téléchargement : la partie native enregistre vidéo + audio puis les assemble, sans réencoder,
// dans le dossier Téléchargements. YouTube coupe souvent les adresses directes : on a trois chemins,
// essayés l'un après l'autre jusqu'à obtenir un fichier.
import { registerPlugin } from '@capacitor/core'
import { downloadOptions, getStreams, getStreamsHls, type Streams } from './stream'
import { hlsHeights, hlsMaster, hlsParts, pickHlsAudio } from './hls'
import { getSettings } from './storage'
import { log } from './log'

interface DownloaderPlugin {
  download(o: { video: string; audio: string; videoParts?: string[]; audioParts?: string[]; title: string; ext: string; job: string; folder?: string }): Promise<{ path: string }>
  cancel(o: { job: string }): Promise<void>
  addListener(e: 'progress', f: (p: { job?: string; percent: number; step: string }) => void): Promise<{ remove: () => void }>
}
const Downloader = registerPlugin<DownloaderPlugin>('YoutmusicDownloader')

type Source = { ext: string; get: () => Promise<{ video: string; audio: string; videoParts?: string[]; audioParts?: string[] }>; how: string }
export interface Quality {
  height: number
  ext: string
  sources: Source[]
}

/** Piste sonore déjà réunie à l'image (360p en général) : enregistrée telle quelle. */
const whole = (s: Streams) => s.formats.filter((f) => f.audio && f.video && /mp4/.test(f.mime)).sort((a, b) => b.height - a.height)[0]

export async function listQualities(id: string): Promise<Quality[]> {
  const by = new Map<number, Quality>()
  const add = (height: number, s: Source) => {
    const q = by.get(height)
    if (q) q.sources.push(s)
    else by.set(height, { height, ext: s.ext, sources: [s] })
  }
  const errors: string[] = []
  const fail = (e: unknown) => (errors.push((e as Error).message), null)
  const [main, ios] = await Promise.all([getStreams(id).catch(fail), getStreamsHls(id).catch(fail)])
  for (const o of main ? downloadOptions(main) : []) add(o.height, { ext: o.ext, how: 'direct', get: async () => ({ video: o.video.url, audio: o.audio!.url }) })
  const lists = [...new Set([ios?.hlsRaw, main?.hlsRaw].filter((x): x is string => !!x))]
  for (const url of lists) {
    const m = await hlsMaster(url).catch(fail)
    if (!m) continue
    const { lang, autoDubAI } = getSettings()
    const sound = pickHlsAudio(m, lang, !!autoDubAI)
    // Sans piste sonore à part, l'image et le son sont dans les mêmes morceaux.
    for (const [h, v] of hlsHeights(m))
      add(h, { ext: 'mp4', how: 'morceaux', get: async () => ({ video: '', audio: '', videoParts: await hlsParts(v.uri), audioParts: sound ? await hlsParts(sound.uri) : [] }) })
    break
  }
  for (const s of [main, ios]) {
    const one = s && whole(s)
    if (one) add(one.height, { ext: 'mp4', how: 'tout-en-un', get: async () => ({ video: one.url, audio: '' }) })
  }
  const list = [...by.values()].sort((a, b) => b.height - a.height)
  if (!list.length) throw new Error(errors[0] ? `YouTube refuse de donner cette vidéo : ${errors[0]}` : 'YouTube ne donne aucun fichier à télécharger pour cette vidéo.')
  return list
}

let current: { job: string; stop: boolean } | null = null
/** Arrête le téléchargement en cours : la promesse échoue avec « Arrêté ». */
export function stopDownload() {
  if (!current) return
  current.stop = true
  if (current.job) void Downloader.cancel({ job: current.job }).catch(() => {})
  current = null
}

export async function download(id: string, title: string, q: Quality, onProgress: (p: number, step: string) => void) {
  let last: unknown
  const me = (current = { job: '', stop: false })
  for (const [n, s] of q.sources.entries()) {
    const job = (me.job = `${id}-${Date.now()}-${n}`)
    const sub = await Downloader.addListener('progress', (p) => p.job === job && onProgress(p.percent, n ? `${p.step} (autre serveur)` : p.step))
    try {
      const urls = await s.get()
      if (me.stop) break
      return await Downloader.download({ ...urls, title: `${title} (${q.height}p)`, ext: s.ext, job, folder: getSettings().folderUri || undefined })
    } catch (e) {
      last = e
      if (me.stop) break
      log('téléchargement', `${id} ${q.height}p ${s.how} : ${(e as Error).message}`)
      // Plus de place ou dossier fermé : un autre serveur n'y changera rien.
      if (/ENOSPC|No space|dossier/i.test((e as Error).message)) break
    } finally {
      sub.remove()
    }
  }
  if (me.stop) throw new Error('Arrêté')
  throw last instanceof Error ? last : new Error('Téléchargement impossible')
}

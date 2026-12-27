// Téléchargement : le plugin natif télécharge vidéo + audio puis les assemble (MediaMuxer)
// dans le dossier Téléchargements du téléphone.
import { registerPlugin } from '@capacitor/core'
import { downloadOptions, getStreams } from './stream'
import { getSettings } from './storage'
import { isMac } from './nativeFetch'

interface DownloaderPlugin {
  download(o: { video: string; audio: string; title: string; ext: string; job: string; folder?: string }): Promise<{ path: string }>
  addListener(e: 'progress', f: (p: { job?: string; percent: number; step: string }) => void): Promise<{ remove: () => void }>
}
const Downloader = registerPlugin<DownloaderPlugin>('YoutmusicDownloader')

export async function listQualities(id: string) {
  const s = await getStreams(id)
  const list = downloadOptions(s)
  if (list.length || !isMac) return list
  // Mac : YouTube ne donne parfois qu'un fichier tout-en-un (360p), enregistré tel quel.
  const one = s.formats.filter((f) => f.audio && f.video && /mp4/.test(f.mime)).sort((a, b) => b.height - a.height)[0]
  return one ? [{ height: one.height, video: one, audio: undefined, ext: 'mp4' }] : []
}

export async function download(id: string, title: string, height: number, onProgress: (p: number, step: string) => void) {
  const opt = (await listQualities(id)).find((o) => o.height === height)
  if (!opt) throw new Error('Qualité indisponible')
  const job = `${id}-${Date.now()}`
  const sub = await Downloader.addListener('progress', (p) => p.job === job && onProgress(p.percent, p.step))
  try {
    return await Downloader.download({ video: opt.video.url, audio: opt.audio?.url ?? '', title: `${title} (${height}p)`, ext: opt.ext, job, folder: getSettings().folderUri || undefined })
  } finally {
    sub.remove()
  }
}

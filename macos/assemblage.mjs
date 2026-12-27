// Réunit l'image et le son dans un seul fichier, sans rien réencoder (à part, pour ne pas figer l'appli).
import { parentPort, workerData } from 'node:worker_threads'
import { ALL_FORMATS, EncodedAudioPacketSource, EncodedPacketSink, EncodedVideoPacketSource, FilePathSource, FilePathTarget, Input, Mp4OutputFormat, OggOutputFormat, Output, WebMOutputFormat } from 'mediabunny'

const open = (file) => new Input({ formats: ALL_FORMATS, source: new FilePathSource(file) })

async function copy(track, source) {
  const decoderConfig = await track.getDecoderConfig()
  let meta = { decoderConfig }
  for await (const p of new EncodedPacketSink(track).packets()) {
    await source.add(p, meta)
    meta = undefined
  }
  source.close()
}

async function run({ video, audio, out, ext, tags }) {
  const sound = await open(audio).getPrimaryAudioTrack()
  if (!sound) throw new Error('aucun son')
  const codec = await sound.getCodec()
  // Musique seule : AAC dans un M4A, Opus dans un OGG.
  const end = ext ?? (codec === 'aac' ? 'm4a' : codec === 'opus' ? 'ogg' : '')
  const format = end === 'webm' ? new WebMOutputFormat() : end === 'ogg' ? new OggOutputFormat() : end ? new Mp4OutputFormat({ fastStart: false }) : null
  if (!format) throw new Error('format inconnu')
  const o = new Output({ format, target: new FilePathTarget(out) })
  const jobs = []
  if (video) {
    const image = await open(video).getPrimaryVideoTrack()
    if (!image) throw new Error('aucune image')
    const src = new EncodedVideoPacketSource(await image.getCodec())
    o.addVideoTrack(src)
    jobs.push(() => copy(image, src))
  }
  const src = new EncodedAudioPacketSource(codec)
  o.addAudioTrack(src)
  jobs.push(() => copy(sound, src))
  if (tags) o.setMetadataTags(tags)
  await o.start()
  await Promise.all(jobs.map((f) => f()))
  await o.finalize()
  return end
}

run(workerData).then(
  (ext) => parentPort.postMessage({ ext }),
  (e) => parentPort.postMessage({ error: e?.message || String(e) }),
)

// Vidéos, musiques et sauvegardes enregistrées sur le Mac.
import { app, dialog, shell } from 'electron'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { Worker } from 'node:worker_threads'
import { conf, HERE, save } from './commun.mjs'
import { anon } from './http.mjs'

const downloads = () => path.join(app.getPath('downloads'), 'Youfree')
const music = () => path.join(app.getPath('music'), 'Youfree')
/** Dossier des versions qui s'appelaient Écrin : ses musiques restent reconnues. */
const musicBefore = () => path.join(app.getPath('music'), 'Ecrin')
const temp = (name) => path.join(os.tmpdir(), `ecrin-${name}`)
const inside = (dir, f) => path.resolve(f).startsWith(path.resolve(dir) + path.sep)

/** Nom accepté par macOS (255 octets au plus) : la fin, « (1080p) », est gardée. */
export function cleanName(s, none = 'video') {
  const n = [...String(s ?? '').replace(/[\\/:*?"<>|\p{Cc}]/gu, '_').trim().replace(/^\.+/, '')]
  const cut = n.length > 80 ? [...n.slice(0, 69), '…', ...n.slice(-8)] : n
  return cut.join('').trim() || none
}
/** Range le fichier sans jamais en remplacer un autre : « titre (2).mp4 ». */
async function put(src, dir, name, ext) {
  await fsp.mkdir(dir, { recursive: true })
  for (let i = 1; ; i++) {
    const dest = path.join(dir, `${name}${i > 1 ? ` (${i})` : ''}.${ext}`)
    try {
      await fsp.copyFile(src, dest, fs.constants.COPYFILE_EXCL)
    } catch (e) {
      if (e.code === 'EEXIST') continue
      // Disque plein : pas de fichier incomplet.
      await fsp.rm(dest, { force: true })
      throw e
    }
    conf.files.push(dest)
    save()
    return dest
  }
}
/** Dossier choisi dans la fenêtre du Mac, sinon Téléchargements/Youfree (réglage venu d'un téléphone, dossier disparu…). */
const target = (folder) => (folder && conf.folders.includes(folder) && fs.existsSync(folder) ? folder : downloads())
const label = (f) => f.replace(app.getPath('downloads'), 'Téléchargements').replace(os.homedir(), '~').replaceAll('\\', '/')

function assemble(job) {
  return new Promise((ok, ko) => {
    const w = new Worker(path.join(HERE, 'assemblage.mjs'), { workerData: job })
    w.once('message', (m) => (m.error ? ko(new Error(m.error)) : ok(m.ext)))
    w.once('error', ko)
    w.once('exit', (c) => ko(new Error(`assemblage arrêté (${c})`)))
  })
}

/** Par morceaux de 8 Mo : les serveurs vidéo limitent les requêtes trop longues. */
async function fetchTo(url, dest, step) {
  if (!/^https:\/\//.test(url ?? '')) throw new Error('adresse refusée')
  const out = await fsp.open(dest, 'w')
  try {
    for (let done = 0, total = Infinity; done < total; ) {
      const r = await anon().fetch(url, { headers: { Range: `bytes=${done}-${done + (8 << 20) - 1}` }, credentials: 'omit', signal: AbortSignal.timeout(120_000) })
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      const b = Buffer.from(await r.arrayBuffer())
      if (!b.length) throw new Error('réponse vide du serveur')
      await out.write(b)
      done += b.length
      // Serveur sans prise en charge des plages : tout est reçu.
      total = r.status === 200 ? done : Number(r.headers.get('content-range')?.split('/')[1]) || done
      step(done / total)
    }
  } finally {
    await out.close()
  }
}

/** Morceaux d'une liste HLS, quatre à la fois, écrits dans l'ordre. */
async function fetchParts(urls, dest, step) {
  if (!urls.every((u) => /^https:\/\//.test(u))) throw new Error('adresse refusée')
  const one = async (u, left = 2) => {
    try {
      const r = await anon().fetch(u, { credentials: 'omit', signal: AbortSignal.timeout(60_000) })
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      return Buffer.from(await r.arrayBuffer())
    } catch (e) {
      if (!left) throw e
      return one(u, left - 1)
    }
  }
  const out = await fsp.open(dest, 'w')
  try {
    for (let i = 0; i < urls.length; i += 4) {
      for (const b of await Promise.all(urls.slice(i, i + 4).map((u) => one(u)))) await out.writeFile(b)
      step(Math.min(1, (i + 4) / urls.length))
    }
  } finally {
    await out.close()
  }
}

const stopped = new Set()
export const cancel = ({ job }) => (stopped.add(job), {})
export async function download({ video, audio, videoParts = [], audioParts = [], title, ext, job, folder }, tell) {
  const e = ext === 'webm' ? 'webm' : 'mp4'
  const id = randomUUID()
  const [v, a, out] = ['v', 'a', 'o'].map((x) => temp(id + x))
  const say = (percent, step) => {
    if (percent < 100 && stopped.delete(job)) throw new Error('arrêté')
    tell({ job, percent: Math.round(percent), step })
  }
  try {
    const cut = videoParts.length > 0
    const image = (p) => say(p * 80, 'Téléchargement')
    await (cut ? fetchParts(videoParts, v, image) : fetchTo(video, v, image))
    // Sans piste à part, l'image et le son sont déjà dans le même fichier.
    const apart = audioParts.length > 0 || !!audio
    if (apart || cut) {
      const sound = (p) => say(80 + p * 15, 'Téléchargement')
      if (apart) await (audioParts.length ? fetchParts(audioParts, a, sound) : fetchTo(audio, a, sound))
      say(96, 'Assemblage')
      await assemble({ video: v, audio: apart ? a : v, out, ext: e })
    }
    const f = await put(apart || cut ? out : v, target(folder), cleanName(title), e)
    say(100, 'Terminé')
    return { path: label(f) }
  } catch (err) {
    throw new Error(`Téléchargement impossible : ${err.message}`)
  } finally {
    await Promise.all([v, a, out].map((f) => fsp.rm(f, { force: true })))
  }
}

export async function saveText({ name, text, folder }) {
  const tmp = temp(randomUUID())
  try {
    await fsp.writeFile(tmp, String(text ?? ''))
    return { path: label(await put(tmp, target(folder), cleanName(String(name ?? 'youfree').replace(/\.json$/, '')), 'json')) }
  } catch (e) {
    throw new Error(`Export impossible : ${e.message}`)
  } finally {
    await fsp.rm(tmp, { force: true })
  }
}
export async function saveTextAs({ name, text }, win) {
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), cleanName(name, 'youfree.json')), filters: [{ name: 'JSON', extensions: ['json'] }] })
  if (r.canceled || !r.filePath) throw new Error('Annulé')
  await fsp.writeFile(r.filePath, String(text ?? ''))
  return { path: path.basename(r.filePath) }
}
export async function pickFolder(win) {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], buttonLabel: 'Choisir' })
  if (r.canceled || !r.filePaths[0]) throw new Error('Annulé')
  const uri = r.filePaths[0]
  if (!conf.folders.includes(uri)) {
    conf.folders.push(uri)
    save()
  }
  return { uri, label: label(uri) }
}

// ---------- Musique/Youfree/Artiste/Titre
let line = Promise.resolve()
/** Une copie à la fois, dans l'ordre d'arrivée des morceaux. */
const inOrder = (f) => {
  const p = line.then(f)
  line = p.catch(() => {})
  return p
}
export const saveAudio = ({ job, data, first, last, mime = 'audio/mp4', title, artist }) =>
  inOrder(async () => {
    const tmp = temp(`mus-${String(job).replace(/\W/g, '')}`)
    const clean = tmp + '-propre'
    let end = !!last
    try {
      await fsp.writeFile(tmp, Buffer.from(data ?? '', 'base64'), { flag: first ? 'w' : 'a' })
      if (!last) return {}
      let src = tmp
      let ext = /webm/.test(mime) ? 'webm' : /aac/.test(mime) ? 'aac' : 'm4a'
      try {
        // Fichier ordinaire, avec titre et artiste : les flux de YouTube sont découpés en fragments.
        ext = await assemble({ audio: tmp, out: clean, tags: { title: String(title ?? ''), artist: String(artist ?? '') } })
        src = clean
      } catch {
        /* gardé tel quel */
      }
      const dir = path.join(music(), cleanName(artist, 'Artiste inconnu').replace(/[. ]+$/, '') || 'Artiste inconnu')
      return { uri: await put(src, dir, cleanName(title, 'Titre'), ext) }
    } catch (e) {
      end = true
      throw new Error(`Copie impossible : ${e.message}`)
    } finally {
      if (end) await Promise.all([tmp, clean].map((f) => fsp.rm(f, { force: true })))
    }
  })
const there = (f) => typeof f === 'string' && (inside(music(), f) || inside(musicBefore(), f)) && fs.existsSync(f)
export const missingAudio = ({ uris = [] }) => inOrder(() => ({ missing: uris.filter((u) => !there(u)) }))
export const deleteAudio = ({ uri }) =>
  inOrder(async () => {
    if (!there(uri)) return
    await shell.trashItem(path.resolve(uri))
    forgetGone()
  })

// ---------- Tout ce que l'appli a enregistré (les suppressions passent par la corbeille)
function forgetGone() {
  conf.files = conf.files.filter((f) => fs.existsSync(f))
  save()
}
export function info() {
  forgetGone()
  return { count: conf.files.length, bytes: conf.files.reduce((n, f) => n + fs.statSync(f).size, 0) }
}
export async function deleteAll() {
  forgetGone()
  const all = [...conf.files]
  for (const f of all) await shell.trashItem(f).catch(() => {})
  forgetGone()
  return { deleted: all.length - conf.files.length, failed: conf.files.length }
}

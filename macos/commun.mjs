// Emplacements des fichiers et petits réglages gardés par la partie native.
import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const HERE = path.dirname(fileURLToPath(import.meta.url))
const first = (...list) => list.find((p) => fs.existsSync(p)) ?? list[0]
/** Interface compilée : à côté dans l'appli installée, un dossier au-dessus pendant le développement. */
export const WEB = first(path.join(HERE, 'dist-web'), path.join(HERE, '..', 'dist'))
/** Scripts ajoutés aux sites : les mêmes que sur Android, une seule copie dans le dépôt. */
const RAW = first(path.join(HERE, 'raw'), path.join(HERE, '..', 'android', 'app', 'src', 'main', 'res', 'raw'))
export const raw = (name) => fs.readFileSync(path.join(RAW, name), 'utf8')

const file = () => path.join(app.getPath('userData'), 'ecrin-mac.json')
export const conf = { profile: '', files: [], folders: [], window: null }
export function start() {
  try {
    const c = JSON.parse(fs.readFileSync(file(), 'utf8'))
    if (typeof c.profile === 'string') conf.profile = c.profile
    if (c.window && ['x', 'y', 'width', 'height'].every((k) => Number.isInteger(c.window[k]))) conf.window = c.window
    for (const k of ['files', 'folders']) if (Array.isArray(c[k])) conf[k] = c[k].filter((x) => typeof x === 'string')
  } catch {
    /* premier lancement */
  }
}
export function save() {
  fs.mkdirSync(path.dirname(file()), { recursive: true })
  // Écrit à côté puis renommé : une coupure ne laisse pas un fichier à moitié écrit.
  fs.writeFileSync(file() + '.tmp', JSON.stringify(conf))
  fs.renameSync(file() + '.tmp', file())
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
/** Essais automatiques : aucune fenêtre n'est montrée. */
export const HIDDEN = process.env.ECRIN_CACHE === '1'

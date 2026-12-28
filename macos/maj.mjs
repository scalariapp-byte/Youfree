// Mise à jour en un clic : télécharge le .dmg publié, le vérifie, remplace l'appli puis la relance.
import { app } from 'electron'
import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import { HIDDEN } from './commun.mjs'
import { anon } from './http.mjs'

const run = promisify(execFile)
// Les essais automatiques servent leurs propres fichiers, uniquement depuis cette machine.
const local = HIDDEN && /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.ECRIN_MAJ ?? '') ? process.env.ECRIN_MAJ : ''
const FILES = local || 'https://github.com/scalariapp-byte/Youfree/releases/download/macos-latest'
const ID = 'app.youfree.mac'

const plist = async (bundle, key) => (await run('/usr/libexec/PlistBuddy', ['-c', `Print :${key}`, path.join(bundle, 'Contents/Info.plist')])).stdout.trim()
const remove = (p) => fs.promises.rm(p, { recursive: true, force: true })

/** L'appli installée, si elle peut être remplacée. */
function installed() {
  if (!app.isPackaged || process.platform !== 'darwin') throw new Error('Mise à jour possible seulement dans l’appli installée')
  const bundle = path.resolve(app.getPath('exe'), '../../..')
  // Lancée depuis le .dmg, ou déplacée par macOS dans un dossier provisoire en lecture seule.
  if (bundle.startsWith('/Volumes/') || bundle.includes('/AppTranslocation/')) throw new Error('Glisse d’abord Youfree dans Applications, puis relance-la')
  try {
    fs.accessSync(path.dirname(bundle), fs.constants.W_OK)
    fs.accessSync(bundle, fs.constants.W_OK)
  } catch {
    throw new Error('Ce compte Mac n’a pas le droit de remplacer l’appli')
  }
  return bundle
}

async function download(file, info, progress) {
  const r = await anon().fetch(`${FILES}/Ecrin-mac.dmg?t=${Date.now()}`, { credentials: 'omit' })
  if (!r.ok || !r.body) throw new Error(`Téléchargement refusé (${r.status})`)
  const hash = createHash('sha256')
  const out = await fs.promises.open(file, 'w')
  let done = 0
  let shown = -1
  try {
    for await (const part of r.body) {
      done += part.length
      if (done > info.size) break
      hash.update(part)
      await out.writeFile(part)
      const percent = Math.floor((done / info.size) * 100)
      if (percent !== shown) progress({ step: 'download', percent: (shown = percent) })
    }
  } finally {
    await out.close()
  }
  if (done !== info.size || hash.digest('hex') !== info.sha256) throw new Error('Fichier reçu incomplet ou modifié, réessaie dans quelques minutes')
}

async function install(progress) {
  const bundle = installed()
  const info = JSON.parse(await (await anon().fetch(`${FILES}/version.json?t=${Date.now()}`, { credentials: 'omit' })).text())
  if (!Number.isInteger(info.build) || !Number.isInteger(info.size) || !/^[0-9a-f]{64}$/.test(info.sha256 ?? '')) throw new Error('Fichier de version illisible')
  if (info.build <= Number(await plist(bundle, 'CFBundleVersion'))) throw new Error('Youfree est déjà à jour')

  const temp = fs.mkdtempSync(path.join(app.getPath('temp'), 'ecrin-maj-'))
  const volume = path.join(temp, 'volume')
  // À côté de l'appli : le remplacement est alors un simple changement de nom.
  const fresh = path.join(path.dirname(bundle), '.Ecrin-nouvelle.app')
  const old = path.join(path.dirname(bundle), '.Ecrin-ancienne.app')
  let mounted = false
  try {
    const dmg = path.join(temp, 'Ecrin.dmg')
    await download(dmg, info, progress)
    progress({ step: 'install', percent: 100 })
    fs.mkdirSync(volume)
    await run('/usr/bin/hdiutil', ['attach', dmg, '-nobrowse', '-readonly', '-noautoopen', '-mountpoint', volume])
    mounted = true
    await remove(fresh)
    await remove(old)
    await run('/usr/bin/ditto', [path.join(volume, 'Ecrin.app'), fresh])
    await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', fresh])
    if ((await plist(fresh, 'CFBundleIdentifier')) !== ID || Number(await plist(fresh, 'CFBundleVersion')) !== info.build) throw new Error('Le fichier publié ne correspond pas à la version annoncée')
    fs.renameSync(bundle, old)
    try {
      fs.renameSync(fresh, bundle)
    } catch (e) {
      fs.renameSync(old, bundle)
      throw e
    }
  } catch (e) {
    await remove(fresh).catch(() => {})
    if (e.code === 'EPERM' || e.code === 'EACCES') throw new Error('macOS a refusé le remplacement de l’appli')
    // Une commande du système a échoué : son texte complet n'aide personne.
    if (e.cmd) throw new Error(`Installation impossible (${path.basename(e.cmd.split(' ')[0])})`)
    throw e
  } finally {
    if (mounted) await run('/usr/bin/hdiutil', ['detach', volume, '-force']).catch(() => {})
    // Jamais tant que l'image est montée dedans.
    if (!fs.existsSync(path.join(volume, 'Ecrin.app'))) await remove(temp).catch(() => {})
  }
  // Attend la fermeture, retire l'ancienne version et ouvre la nouvelle.
  spawn('/bin/sh', ['-c', 'while kill -0 "$1" 2>/dev/null; do sleep 0.2; done; rm -rf "$2"; exec /usr/bin/open "$3"', 'sh', String(process.pid), old, bundle], { detached: true, stdio: 'ignore' }).unref()
  setTimeout(() => app.quit(), 600)
  setTimeout(() => app.exit(0), 5000)
  return { build: info.build }
}

let current = null
/** Un second clic suit la mise à jour déjà en cours. */
export const update = (progress) => (current ??= install(progress).catch((e) => ((current = null), Promise.reject(e))))

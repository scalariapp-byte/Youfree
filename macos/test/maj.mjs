// Essai de la mise à jour sur un Mac : node test/maj.mjs <Ecrin.app> <Ecrin-mac.dmg> <version.json>
// Une copie vieillie de l'appli se met à jour depuis un petit serveur local.
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'

const [source, dmg, versionFile] = process.argv.slice(2)
const info = JSON.parse(fs.readFileSync(versionFile, 'utf8'))
const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ecrin-essai-maj-')))
const bundle = path.join(dir, 'Ecrin.app')
const plist = path.join(bundle, 'Contents/Info.plist')
const exe = path.join(bundle, 'Contents/MacOS/Ecrin')
const sh = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8' }).trim()
const version = () => sh('/usr/libexec/PlistBuddy', '-c', 'Print :CFBundleVersion', plist)
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const running = () => {
  try {
    return sh('/usr/bin/pgrep', '-f', exe).split('\n').map(Number)
  } catch {
    return []
  }
}
let bad = 0
const check = (name, ok, more = '') => {
  if (!ok) bad++
  console.log(`${ok ? 'ok   ' : 'ÉCHEC'} ${name}${more ? ` : ${more}` : ''}`)
}
sh('/usr/bin/ditto', source, bundle)
sh('/usr/libexec/PlistBuddy', '-c', 'Set :CFBundleVersion 0', plist)
sh('/usr/bin/codesign', '--force', '--sign', '-', bundle)

let served = { ...info, sha256: '0'.repeat(64) }
const server = http.createServer((q, r) => (q.url.startsWith('/version.json') ? r.end(JSON.stringify(served)) : fs.createReadStream(dmg).pipe(r)))
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const port = 9334
const p = spawn(exe, ['--mute-audio', `--remote-debugging-port=${port}`, `--user-data-dir=${path.join(dir, 'donnees')}`], { env: { ...process.env, ECRIN_CACHE: '1', ECRIN_MAJ: `http://127.0.0.1:${server.address().port}` }, stdio: 'inherit' })
const gone = new Promise((r) => p.once('exit', r))
try {
  let url
  for (let i = 0; i < 80 && !url; i++, await wait(500)) url = (await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json(), () => [])).find((x) => x.url.startsWith('ecrin://app/'))?.webSocketDebuggerUrl
  const ws = new WebSocket(url)
  await new Promise((r, ko) => ((ws.onopen = r), (ws.onerror = ko)))
  await wait(3000)
  const js = (expression) =>
    new Promise((r) => {
      ws.onmessage = (m) => r(JSON.parse(m.data).result?.result?.value)
      ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }))
    })
  const update = 'Capacitor.nativePromise("Maj","install",{}).then(r=>"version "+r.build,e=>e.message)'
  check('fichier modifié refusé', /incomplet ou modifié/.test(await js(update)))
  check('appli intacte après un refus', version() === '0' && fs.readdirSync(dir).every((f) => !f.startsWith('.Ecrin')))
  served = { ...info, build: 0 }
  check('même version refusée', /déjà à jour/.test(await js(update)))
  served = info
  const said = await js(update)
  check('mise à jour acceptée', said === `version ${info.build}`, said)
  check('ancienne version fermée', (await Promise.race([gone.then(() => 'oui'), wait(20000)])) === 'oui')
  for (let i = 0; i < 40 && !running().length; i++) await wait(500)
  check('nouvelle version relancée', running().length > 0)
  check('version remplacée', version() === String(info.build), version())
  sh('/usr/bin/codesign', '--verify', '--deep', '--strict', bundle)
  check('aucun reste à côté de l’appli', fs.readdirSync(dir).every((f) => !f.startsWith('.Ecrin')))
  check('image disque démontée', !sh('/usr/bin/hdiutil', 'info').includes('ecrin-maj-'))
} catch (e) {
  check('essai', false, e.message)
} finally {
  for (const pid of running())
    try {
      process.kill(pid)
    } catch {
      /* déjà fermé */
    }
  await wait(1500)
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
}
process.exit(bad ? 1 : 0)

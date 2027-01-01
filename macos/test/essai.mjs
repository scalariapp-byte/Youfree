// Essai de l'appli complète, fenêtre cachée : node test/essai.mjs [exécutable] ; ECRIN_RESEAU=1 essaie aussi YouTube.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import tele, { fakeTv } from './tele.mjs'

const root = path.join(import.meta.dirname, '..')
const exe = process.argv[2] ?? createRequire(import.meta.url)('electron')
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'ecrin-essai-'))
const port = Number(process.env.ECRIN_PORT) || 9333
const tv = await fakeTv(data)
const p = spawn(exe, [...(process.argv[2] ? [] : [root]), '--mute-audio', ...(process.env.ECRIN_OPTIONS ?? '').split(' ').filter(Boolean), `--remote-debugging-port=${port}`, `--user-data-dir=${data}`], { env: { ...process.env, ECRIN_CACHE: '1', ECRIN_TELE: `127.0.0.1:${tv.port}` }, stdio: ['ignore', 'inherit', 'inherit'] })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let bad = 0
const check = (name, ok, more = '') => {
  if (!ok) bad++
  console.log(`${ok ? 'ok   ' : 'ÉCHEC'} ${name}${more ? ` : ${more}` : ''}`)
}
async function page() {
  for (let i = 0; i < 80; i++, await wait(500)) {
    const l = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json(), () => [])
    const t = l.find((x) => x.url.startsWith('ecrin://app/'))
    if (t) return t.webSocketDebuggerUrl
  }
  throw new Error('la fenêtre ne s’est pas ouverte')
}
try {
  const ws = new WebSocket(await page())
  await new Promise((r, ko) => ((ws.onopen = r), (ws.onerror = ko)))
  let id = 0
  const calls = new Map()
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data)
    if (d.id) calls.get(d.id)?.(d.result ?? d)
    if (d.method === 'Runtime.exceptionThrown') console.log('exception :', d.params.exceptionDetails.exception?.description?.slice(0, 300))
    if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') console.log('journal :', d.params.entry.text.slice(0, 200), d.params.entry.url ?? '')
  }
  const cdp = (method, params = {}) => new Promise((r) => (calls.set(++id, r), ws.send(JSON.stringify({ id, method, params }))))
  const js = async (expression) => {
    const r = await cdp('Runtime.evaluate', { expression: `(async()=>{${expression}})()`, awaitPromise: true, returnByValue: true, userGesture: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
    return r.result?.value
  }
  await cdp('Runtime.enable')
  await cdp('Log.enable')
  await wait(3000)
  check('interface affichée', (await js('return document.getElementById("root").innerText.length')) > 20, await js('return document.getElementById("root").innerText.slice(0,60).replace(/\\n/g," / ")'))
  check('plateforme macos', (await js('return Capacitor.getPlatform()+Capacitor.isNativePlatform()')) === 'macostrue')
  check('compte : aucun cookie au départ', (await js('return (await Capacitor.Plugins.WebLogin.cookies()).cookie')) === '')
  check('adresse interdite refusée', /refusée/.test(await js('return Capacitor.Plugins.WebLogin.request({url:"https://example.com/",headers:{},body:""}).then(()=>"",e=>e.message)')))
  check('erreur transmise telle quelle', (await js('return Capacitor.Plugins.Social.show({net:"x",url:"y"}).then(()=>"",e=>e.message)')) === 'Adresse refusée')
  check('site ajouté : adresse non sécurisée refusée', (await js('return Capacitor.Plugins.Social.show({net:"site_a1",url:"http://example.com/"}).then(()=>"",e=>e.message)')) === 'Adresse refusée')
  check('fichier hors de l’appli refusé', (await js('return (await fetch("ecrin://app/..%2f..%2fpackage.json")).status')) === 404)
  // Lien reçu d'une autre appli : la deuxième ouverture le donne à la première, qui affiche la page.
  await js('localStorage.setItem("youfree:settings",JSON.stringify({...JSON.parse(localStorage.getItem("youfree:settings")||"{}"),onboarded:true}))')
  const given = async (url) => {
    spawn(exe, [...(process.argv[2] ? [] : [root]), ...(process.env.ECRIN_OPTIONS ?? '').split(' ').filter(Boolean), `--user-data-dir=${data}`, url], { stdio: 'ignore' })
    for (let i = 0, was = await js('return location.hash'); i < 40; i++, await wait(250)) if ((await js('return location.hash')) !== was) break
    return js('return location.hash')
  }
  check('lien YouTube reçu', (await given('https://youtu.be/dQw4w9WgXcQ?si=x&t=5')) === '#/watch/dQw4w9WgXcQ?t=5')
  check('lien Instagram reçu', /^#\/social\/instagram\?p=reel%2FCabc%2F&o=\d+$/.test(await given('https://www.instagram.com/reel/Cabc/?igsh=x')))
  await js('location.hash="#/"')
  await tele({ js, check, wait, tv })
  if (process.env.ECRIN_RESEAU) await (await import('./reseau.mjs')).default({ js, cdp, check, wait, port })
} catch (e) {
  check('essai', false, e.message)
} finally {
  p.kill()
  tv.close()
  await wait(1500)
  fs.rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
}
process.exit(bad ? 1 : 0)

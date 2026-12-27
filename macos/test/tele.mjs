// Fausse télé (protocole Cast v2) : reçoit la piste comme un Chromecast et répond aux ordres, sans aucun son.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import tls from 'node:tls'

const NS = { tv: 'urn:x-cast:com.google.cast.receiver', media: 'urn:x-cast:com.google.cast.media' }
const varint = (n) => (n > 127 ? [(n & 127) | 128, ...varint(n >>> 7)] : [n])
const field = (k, t) => ((t = Buffer.from(t)), Buffer.concat([Buffer.from([(k << 3) | 2, ...varint(t.length)]), t]))
function pack(from, to, ns, json) {
  const b = Buffer.concat([Buffer.from([8, 0]), field(2, from), field(3, to), field(4, ns), Buffer.from([0x28, 0]), field(6, JSON.stringify(json))])
  const n = Buffer.alloc(4)
  n.writeUInt32BE(b.length)
  return Buffer.concat([n, b])
}
function unpack(b) {
  const f = {}
  for (let i = 0; i < b.length; ) {
    const tag = b[i++]
    let n = 0
    let s = 0
    do n |= (b[i] & 127) << s, (s += 7)
    while (b[i++] & 128)
    if ((tag & 7) === 2) (f[tag >> 3] = b.toString('utf8', i, i + n)), (i += n)
  }
  return { from: f[2], to: f[3], ns: f[4], json: JSON.parse(f[6]) }
}

export async function fakeTv(dir) {
  const [key, cert] = ['cle.pem', 'cert.pem'].map((x) => path.join(dir, x))
  const cnf = path.join(dir, 'essai.cnf')
  fs.writeFileSync(cnf, '[req]\ndistinguished_name=d\nprompt=no\n[d]\nCN=essai\n')
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-config', cnf, '-keyout', key, '-out', cert], { stdio: 'ignore' })
  const tv = { orders: [], loads: [], bytes: 0, ranges: [], sock: null, app: null, media: null, volume: 0.5 }
  const time = () => (tv.media?.state === 'PLAYING' ? tv.media.time + (Date.now() - tv.media.at) / 1000 : (tv.media?.time ?? 0))
  const send = (ns, json, from = 'receiver-0') => tv.sock.write(pack(from, '*', ns, json))
  const tvStatus = (requestId = 0) => send(NS.tv, { type: 'RECEIVER_STATUS', requestId, status: { volume: { level: tv.volume, muted: false }, ...(tv.app && { applications: [tv.app] }) } })
  const status = (requestId = 0, more = {}) => send(NS.media, { type: 'MEDIA_STATUS', requestId, status: [{ mediaSessionId: tv.media.id, playerState: tv.media.state, currentTime: time(), media: { contentId: tv.media.url }, ...more }] }, 'tv-1')
  tv.set = (state, more) => ((tv.media = { ...tv.media, time: time(), at: Date.now(), state }), status(0, more))
  tv.time = time
  let ids = 0
  const server = tls.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (sock) => {
    tv.sock = sock
    let left = Buffer.alloc(0)
    sock.on('error', () => {})
    sock.on('data', async (p) => {
      left = Buffer.concat([left, p])
      while (left.length >= 4 && left.length >= left.readUInt32BE(0) + 4) {
        const n = left.readUInt32BE(0)
        const { json: j } = unpack(left.subarray(4, n + 4))
        left = left.subarray(n + 4)
        if (!/PING|GET_STATUS|CONNECT/.test(j.type)) tv.orders.push(j.type)
        if (j.type === 'GET_STATUS' && !tv.app) tvStatus(j.requestId)
        else if (j.type === 'GET_STATUS') status(j.requestId)
        else if (j.type === 'LAUNCH') (tv.app = { appId: j.appId, sessionId: 's1', transportId: 'tv-1', isIdleScreen: false }), tvStatus(j.requestId)
        else if (j.type === 'SET_VOLUME') (tv.volume = j.volume.level), tvStatus(j.requestId)
        else if (j.type === 'STOP') (tv.app = null), tvStatus(j.requestId)
        else if (j.type === 'LOAD') {
          tv.loads.push(j)
          const r = await fetch(j.media.contentId, { headers: { Range: 'bytes=0-' } })
          tv.ranges.push([r.status, r.headers.get('content-type'), r.headers.get('content-range')])
          tv.bytes = (await r.arrayBuffer()).byteLength
          const r2 = await fetch(j.media.contentId, { headers: { Range: 'bytes=100-199' } })
          tv.ranges.push([r2.status, (await r2.arrayBuffer()).byteLength])
          tv.refused = (await fetch(new URL('/autre', j.media.contentId))).status
          tv.media = { id: ++ids, url: j.media.contentId, state: j.autoplay ? 'PLAYING' : 'PAUSED', time: j.currentTime, at: Date.now() }
          status(j.requestId)
        } else if (tv.media && j.type === 'PLAY') tv.set('PLAYING')
        else if (tv.media && j.type === 'PAUSE') tv.set('PAUSED')
        else if (tv.media && j.type === 'SEEK') (tv.media = { ...tv.media, time: j.currentTime, at: Date.now() }), status(j.requestId)
      }
    })
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  tv.port = server.address().port
  tv.close = () => (tv.sock?.destroy(), server.close())
  return tv
}

/** Parcours complet, par les vrais boutons de l'appli. */
export default async function ({ js, check, wait, tv }) {
  await js('localStorage.setItem("youfree:settings",JSON.stringify({...JSON.parse(localStorage.getItem("youfree:settings")||"{}"),onboarded:true}));location.reload()').catch(() => {})
  await wait(4000)
  const click = (text) => js(`const b=[...document.querySelectorAll("button")].find(x=>x.textContent.includes(${JSON.stringify(text)}));if(!b)return false;b.click();return true`)
  // Une minute de silence, dans un vrai fichier son.
  await js(`const n=8000*60,b=new ArrayBuffer(44+n),d=new DataView(b);const w=(o,s)=>[...s].forEach((c,i)=>d.setUint8(o+i,c.charCodeAt(0)));w(0,"RIFF");d.setUint32(4,36+n,true);w(8,"WAVEfmt ");d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,8000,true);d.setUint32(28,8000,true);d.setUint16(32,1,true);d.setUint16(34,8,true);w(36,"data");d.setUint32(40,n,true);new Uint8Array(b,44).fill(128);const a=new Audio(URL.createObjectURL(new Blob([b],{type:"audio/wav"})));a.id="essai";document.body.append(a);await a.play()`)
  const mac = () => js('const a=document.getElementById("essai");return {t:a.currentTime,p:a.paused}')
  await js('window.dispatchEvent(new Event("youfree:tv"))')
  await wait(1500)
  check('télé trouvée et choisie', await click('Télé d’essai'))
  await wait(3000)
  check('piste reçue en entier par la télé', tv.bytes === 480044 && tv.ranges[0]?.[0] === 206 && tv.ranges[0]?.[1] === 'audio/wav', JSON.stringify(tv.ranges))
  check('morceau demandé servi, autre adresse refusée', tv.ranges[1]?.[0] === 206 && tv.ranges[1]?.[1] === 100 && tv.refused === 404)
  await js('document.getElementById("essai").currentTime=30')
  await wait(800)
  check('avance suivie par la télé', Math.abs(tv.time() - 30) < 2, tv.time().toFixed(1))
  await js('document.getElementById("essai").pause()')
  await wait(500)
  check('pause suivie par la télé', tv.media.state === 'PAUSED')
  await js('await document.getElementById("essai").play()')
  await wait(3500)
  check('reprise suivie par la télé', tv.media.state === 'PLAYING')
  tv.set('PAUSED')
  await wait(500)
  check('pause de la télécommande suivie par le Mac', (await mac()).p)
  await wait(3000)
  tv.set('PLAYING')
  await wait(500)
  check('reprise de la télécommande suivie par le Mac', !(await mac()).p)
  // La télé a pris du retard : le Mac se recale sur elle.
  tv.media = { ...tv.media, time: tv.time() - 6, at: Date.now() }
  await wait(9500)
  const gap = Math.abs((await mac()).t - tv.time())
  check('Mac recalé sur la télé', gap < 1.5, `écart ${gap.toFixed(2)} s`)
  check('aucun rechargement inutile', tv.loads.length === 1, `${tv.loads.length} envoi(s)`)
  await js('const r=document.querySelector(".tele-vol input");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(r,"0.2");r.dispatchEvent(new Event("input",{bubbles:true}))')
  await wait(500)
  check('volume de la télé réglé', tv.volume === 0.2, String(tv.volume))
  check('son remis sur le Mac', (await click('Remettre le son sur le Mac')) && (await wait(800), tv.orders.at(-1) === 'STOP') && !(await mac()).p, tv.orders.join(' '))
  // Connexion perdue : le Mac se met en pause au lieu de repartir à plein volume.
  await wait(1500)
  await click('Télé d’essai')
  await wait(2500)
  tv.sock.destroy()
  await wait(800)
  check('télé éteinte : lecture en pause', (await mac()).p && tv.loads.length === 2)
  await js('document.getElementById("essai").remove();document.querySelector(".sheet-back")?.click();location.hash="#/"')
  await wait(1000)
  // Choix des réseaux.
  const nets = () => js('return [...document.querySelectorAll(".net-switch [role=tab]")].map(b=>b.getAttribute("aria-label")).join(", ")')
  check('trois réseaux au départ', (await nets()) === 'YouTube, TikTok, Instagram, Facebook', await nets())
  await js('document.querySelector(".net-edit").click()')
  await wait(400)
  const chip = (t) => js(`const b=[...document.querySelectorAll(".sheet .zone-chip")].find(x=>x.textContent.includes(${JSON.stringify(t)}));for(const e of ["pointerdown","pointerup"]){const v=new PointerEvent(e,{bubbles:true,pointerId:1});b.setPointerCapture=()=>{};b.dispatchEvent(v)}`)
  await chip('Reddit')
  await wait(200)
  await chip('Facebook')
  await wait(300)
  check('Reddit ajouté, Facebook retiré', (await nets()) === 'YouTube, TikTok, Instagram, Reddit', await nets())
  await js('document.querySelector(".sheet-back").click()')
}

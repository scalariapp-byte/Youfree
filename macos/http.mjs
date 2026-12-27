// Requêtes faites par le Mac lui-même : pas de blocage CORS, aucun cookie gardé ni envoyé tout seul.
import { session } from 'electron'

let jar = null
// Electron refuse ces deux en-têtes dans une requête : ils voyagent sous un autre nom, remis juste avant l'envoi.
const HELD = /^(origin|referer)$/i
const MARK = 'x-ecrin-'
export function anon() {
  if (jar) return jar
  jar = session.fromPartition('ecrin-anonyme', { cache: false })
  jar.webRequest.onBeforeSendHeaders((d, done) => {
    const h = {}
    for (const [k, v] of Object.entries(d.requestHeaders)) h[k.toLowerCase().startsWith(MARK) ? k.slice(MARK.length) : k] = v
    done({ requestHeaders: h })
  })
  return jar
}

export async function request({ url, method = 'GET', headers = {}, data, responseType }) {
  if (!/^https?:\/\//.test(url ?? '')) throw new Error('Adresse refusée')
  const h = {}
  for (const [k, v] of Object.entries(headers)) if (v != null && !/^(host|content-length|connection)$/i.test(k)) h[HELD.test(k) ? MARK + k : k] = String(v)
  const body = data == null || /^(GET|HEAD)$/i.test(method) ? undefined : typeof data === 'string' ? data : JSON.stringify(data)
  const r = await anon().fetch(url, { method, headers: h, body, credentials: 'omit' })
  const buf = Buffer.from(await r.arrayBuffer())
  return { status: r.status, url: r.url, headers: Object.fromEntries(r.headers), data: responseType === 'arraybuffer' ? buf.toString('base64') : buf.toString('utf8') }
}

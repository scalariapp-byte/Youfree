// Requêtes HTTP faites par le téléphone lui-même.
// - App Android (Capacitor) : la couche native fait la requête, donc pas de blocage CORS.
// - `npm run dev` sur ordinateur : passage par le proxy de développement de Vite (/__yt).
// - Site web publié : impossible (le navigateur bloque les requêtes vers youtube.com).
import { Capacitor, CapacitorHttp } from '@capacitor/core'

export const isNative = () => Capacitor.isNativePlatform()
/** Appli macOS (dossier macos/) : même interface, partie native différente. */
export const isMac = Capacitor.getPlatform() === 'macos'
/** « le téléphone », « ton Mac »… */
export const DEVICE = isMac ? 'Mac' : 'téléphone'
export const canUseLocal = () => isNative() || import.meta.env.DEV

function headersToObject(h: Headers) {
  const out: Record<string, string> = {}
  h.forEach((v, k) => (out[k] = v))
  return out
}

/** Dernière erreur HTTP de YouTube (affichée au lieu d'un « code 400 » muet). */
export let lastHttpError = ''
/** À appeler avant une action : l'erreur lue ensuite est bien celle de cette action. */
export const clearHttpError = () => void (lastHttpError = '')

export function noteHttpError(status: number, url: string, body: string) {
  let why = ''
  try {
    why = JSON.parse(body)?.error?.message ?? ''
  } catch {
    why = body.slice(0, 120)
  }
  lastHttpError = `${status} ${new URL(url).pathname}${why ? ` : ${why}` : ''}`
  import('./log').then((l) => l.log('réseau', lastHttpError))
}

const ORIGIN = 'https://www.youtube.com'
const cookieVal = (c: string, n: string) => c.match(new RegExp(`(?:^|;\\s*)${n.replace(/[-]/g, '\\-')}=([^;]+)`))?.[1]
async function sha1(s: string) {
  const b = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s))
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
}
export async function sidAuth(cookie: string) {
  const ts = Math.floor(Date.now() / 1000)
  const p1 = cookieVal(cookie, '__Secure-1PAPISID')
  const p3 = cookieVal(cookie, '__Secure-3PAPISID')
  const sap = cookieVal(cookie, 'SAPISID') ?? p3
  const out: string[] = []
  for (const [label, v] of [['SAPISIDHASH', sap], ['SAPISID1PHASH', p1], ['SAPISID3PHASH', p3]] as const)
    if (v) out.push(`${label} ${ts}_${await sha1(`${ts} ${v} ${ORIGIN}`)}`)
  return out.join(' ')
}

export const localFetch: typeof fetch = async (input, init) => {
  let req = new Request(input as RequestInfo, init)
  // Suggestions de recherche : sans cette demande, Google répond dans un autre alphabet informatique et « Capéo » devient « Cap\uFFFDo ».
  if (/^https:\/\/suggestqueries/.test(req.url) && !/[?&]oe=/.test(req.url)) req = new Request(`${req.url}&ie=utf-8&oe=utf-8`, req)
  if (!isNative()) {
    // Dev : réécriture vers le proxy Vite, qui relaie vers youtube.com.
    const url = new URL(req.url)
    const proxied = url.host === 'www.youtube.com' ? `/__yt${url.pathname}${url.search}` : req.url
    const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await req.text()
    return fetch(proxied, { method: req.method, headers: req.headers, body })
  }
  // En-têtes lus directement (pas via Request) : le navigateur retire « Cookie » et « Origin »
  // d'un objet Request, ce qui cassait les actions avec son compte (J'aime, commentaires…).
  const headers = headersToObject(req.headers)
  const raw = init?.headers
  if (raw) {
    const extra = raw instanceof Headers ? headersToObject(raw) : Array.isArray(raw) ? Object.fromEntries(raw) : (raw as Record<string, string>)
    for (const [k, v] of Object.entries(extra)) headers[k.toLowerCase()] = String(v)
  }
  // Connexion par cookies : signature complète, comme le site YouTube
  // (SAPISIDHASH + SAPISID1PHASH + SAPISID3PHASH), sinon YouTube répond « You must be signed in ».
  if (headers['cookie'] && /(^|\.)youtube\.com$/.test(new URL(req.url).host)) {
    const auth = await sidAuth(headers['cookie'])
    if (auth) {
      headers['authorization'] = auth
      headers['x-goog-authuser'] ??= '0'
      headers['origin'] = 'https://www.youtube.com'
      headers['x-origin'] = 'https://www.youtube.com'
      headers['referer'] ??= 'https://www.youtube.com/'
    }
  }
  let data: unknown
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const text = await req.text()
    const isJson = (headers['content-type'] ?? '').includes('json')
    try {
      data = isJson && text ? JSON.parse(text) : text
    } catch {
      data = text
    }
  }
  const res = await CapacitorHttp.request({ url: req.url, method: req.method, headers, data, responseType: 'text' })
  const body = res.data == null ? '' : typeof res.data === 'string' ? res.data : JSON.stringify(res.data)
  // On ne recopie que des en-têtes sûrs : Android en renvoie certains (ligne de statut,
  // valeurs multiples) que le constructeur Response refuse.
  const outHeaders = new Headers()
  for (const [k, v] of Object.entries(res.headers ?? {})) {
    if (!k || k === 'null' || /encoding|length/i.test(k)) continue
    try {
      outHeaders.set(k, String(v))
    } catch {
      /* en-tête invalide ignoré */
    }
  }
  const status = res.status >= 200 && res.status <= 599 ? res.status : 500
  if (status >= 400 && /youtube|google/.test(req.url)) noteHttpError(status, req.url, body)
  return new Response([101, 204, 205, 304].includes(status) ? null : body, { status, headers: outHeaders })
}

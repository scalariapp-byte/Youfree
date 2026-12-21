// Requêtes HTTP faites par le téléphone lui-même.
// - App Android (Capacitor) : la couche native fait la requête, donc pas de blocage CORS.
// - `npm run dev` sur ordinateur : passage par le proxy de développement de Vite (/__yt).
// - Site web publié : impossible (le navigateur bloque les requêtes vers youtube.com).
import { Capacitor, CapacitorHttp } from '@capacitor/core'

export const isNative = () => Capacitor.isNativePlatform()
export const canUseLocal = () => isNative() || import.meta.env.DEV

function headersToObject(h: Headers) {
  const out: Record<string, string> = {}
  h.forEach((v, k) => (out[k] = v))
  return out
}

/** Dernière erreur HTTP de YouTube (affichée au lieu d'un « code 400 » muet). */
export let lastHttpError = ''

export const localFetch: typeof fetch = async (input, init) => {
  const req = new Request(input as RequestInfo, init)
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
  // Connexion par cookies : YouTube vérifie l'origine de la signature SAPISIDHASH.
  if (headers['cookie'] && /^SAPISIDHASH/i.test(headers['authorization'] ?? '')) {
    headers['origin'] ??= 'https://www.youtube.com'
    headers['x-origin'] ??= 'https://www.youtube.com'
    headers['referer'] ??= 'https://www.youtube.com/'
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
  if (status >= 400 && /youtube|google/.test(req.url)) {
    let why = ''
    try {
      why = JSON.parse(body)?.error?.message ?? ''
    } catch {
      why = body.slice(0, 120)
    }
    lastHttpError = `${status} ${new URL(req.url).pathname}${why ? ` : ${why}` : ''}`
    import('./log').then((l) => l.log('réseau', lastHttpError))
  }
  return new Response([101, 204, 205, 304].includes(status) ? null : body, { status, headers: outHeaders })
}

// Diagnostic d'un réseau : parcourt ses pages dans l'appli et dit, en mots simples, ce qui cloche.
// Le rapport décrit la forme des pages (coupé, caché, vide, lent) : aucun nom, message ni texte de publication.
import { NETS, pageOf, Social, type Adapted, type Net } from './social'

export interface Scan {
  error?: string
  path: string
  w: number
  h: number
  wide: number
  cut: string[]
  under: string[]
  over: string[]
  bugs: number
  puzzle: boolean
  dialog: string
  login: boolean
  /** Le site affiche lui-même un message d'erreur. */
  fail?: boolean
  hits: number
  videos: number
  dead: number
  wait: boolean
  band: number
  images: number
  lost: number
  left: string[]
  acts: string[]
  empty: boolean
  ms: number
  parts?: string[]
}
export interface Look {
  name: string
  bad: string[]
  info: string
}
interface Step {
  name: string
  /** Adresse à ouvrir ; absente : la page déjà affichée. */
  p?: string
  /** Page de vidéos ou de publications : J'aime et commentaires attendus. */
  feed?: boolean
  comment?: boolean
}
export const STEPS: Record<Adapted, Step[]> = {
  tiktok: [
    { name: 'Pour toi', p: 'foryou', feed: true },
    { name: 'Commentaires', comment: true },
    { name: 'Explorer', p: 'explore' },
    { name: 'Suivis', p: 'following' },
    { name: 'Messages', p: 'messages' },
    { name: 'Profil', p: 'profile' },
  ],
  instagram: [
    { name: 'Accueil', p: '/', feed: true },
    { name: 'Commentaires', comment: true },
    { name: 'Reels', p: 'reels/', feed: true },
    { name: 'Recherche', p: 'explore/' },
    { name: 'Messages', p: 'direct/inbox/' },
  ],
  facebook: [
    { name: 'Accueil', p: '/' },
    { name: 'Vidéos', p: 'watch/' },
    { name: 'Reels', p: 'reel/' },
    { name: 'Notifications', p: 'notifications/' },
    { name: 'Profil', p: 'me/' },
  ],
}
const LEFT: Record<string, string> = { ads: 'publicité', shop: 'boutique', live: 'LIVE', app: '« ouvrir l’appli »', drama: 'mini-séries' }
const ACT: Record<string, string> = { like: 'J’aime', comment: 'Commentaires', share: 'Partager' }
const list = (l: string[]) => l.join(', ')

/** Ce qui cloche sur une page. Vide : rien trouvé. */
export function verdict(s: Scan, o: { light: number; dark: boolean; feed?: boolean; off: string[]; net: Net; logged: boolean }): string[] {
  if (s.error) return [`Page impossible à examiner (${s.error})`]
  if (s.puzzle) return ['Le site affiche une vérification (puzzle) : fais-la, puis relance le diagnostic']
  const bad: string[] = []
  if (s.empty) bad.push('Page vide')
  if (s.login) bad.push('Le site demande de se connecter')
  else if (s.dialog === 'connexion') bad.push('Une fenêtre de connexion couvre la page')
  if (s.dialog === 'appli') bad.push('Une fenêtre « ouvre l’appli » couvre la page')
  if (s.fail) bad.push('Le site affiche un message d’erreur')
  if (!s.empty && !s.hits) bad.push('Aucun bouton à l’écran')
  if (s.wide > 3) bad.push(`La page dépasse de l’écran (${s.wide} points de trop en largeur)`)
  if (s.cut.length) bad.push(`Coupé au bord : ${list(s.cut)}`)
  if (s.under.length) bad.push(`Caché sous autre chose : ${list(s.under)}`)
  if (s.over.length) bad.push(`Posé sur le texte à écrire : ${list(s.over)}`)
  if (s.band > 24) bad.push(`Vidéo réduite : ${s.band} points vides sur les côtés`)
  if (s.dead) bad.push(`${s.dead} vidéo${s.dead > 1 ? 's' : ''} en panne`)
  else if (s.wait) bad.push('Vidéo toujours en chargement')
  if (s.lost > 1 && s.lost > s.images / 4) bad.push(`${s.lost} images sur ${s.images} non affichées`)
  const left = [...new Set(s.left)].map((k) => LEFT[k]).filter(Boolean)
  if (left.length) bad.push(`Encore affiché alors que tu l’as retiré : ${list(left)}`)
  if (o.feed && o.logged && !s.login && !s.empty && !s.dialog) {
    const miss = ['like', 'comment', 'share'].filter((k) => !o.off.includes(k) && !s.acts.includes(k))
    if (miss.length) bad.push(`Bouton introuvable : ${list(miss.map((k) => ACT[k]))}`)
  }
  if (o.dark && o.light > 45) bad.push(`Page claire malgré le mode sombre (${o.light} % de l’écran en blanc)`)
  if (s.ms > 6000) bad.push(`Lente à s’ouvrir (${(s.ms / 1000).toFixed(1).replace('.', ',')} s)`)
  return bad
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function look(net: Net) {
  const r = await Social.scan({ net })
  return r.json ? { s: JSON.parse(r.json) as Scan, light: r.light } : null
}
/** Attend que la page ait fini de se remplir (elle ne change plus), 9 s au plus. */
async function settled(net: Net, stop: () => boolean) {
  let last = ''
  let got: Awaited<ReturnType<typeof look>> = null
  for (let i = 0; i < 6 && !stop(); i++) {
    await wait(1500)
    const now = await look(net).catch(() => null)
    if (!now) continue
    got = now
    const s = now.s
    const key = JSON.stringify([s.path, s.hits, s.images, s.videos, s.dialog, s.wait])
    if (s.puzzle || (key === last && !s.empty && !s.wait && s.hits)) break
    last = key
  }
  return got
}

export async function diagnose(net: Adapted, o: { here?: boolean; dark: boolean; off: string[]; logged: boolean; stop: () => boolean; step: (name: string, i: number, n: number) => void }): Promise<Look[]> {
  const steps: Step[] = o.here ? [{ name: 'Page affichée' }] : STEPS[net].filter((s) => !s.comment || !o.off.includes('comment'))
  const out: Look[] = []
  for (let i = 0; i < steps.length && !o.stop(); i++) {
    const st = steps[i]
    o.step(st.name, i + 1, steps.length)
    if (st.p) {
      await Social.go({ net, what: '', url: st.p === '/' ? NETS[net].home : pageOf(net, st.p) })
      await wait(800)
    }
    if (st.comment && (await Social.scan({ net, what: 'comment' }).catch(() => ({ json: '' }))).json !== 'true') {
      out.push({ name: st.name, bad: [], info: 'pas testé : aucun bouton de commentaires à l’écran' })
      continue
    }
    const got = await settled(net, o.stop)
    if (o.stop()) break
    if (!got) {
      out.push({ name: st.name, bad: ['La page n’a pas répondu'], info: '' })
      continue
    }
    const { s, light } = got
    out.push({
      name: st.name,
      bad: verdict(s, { light, dark: o.dark, off: o.off, net, logged: o.logged, feed: st.feed }),
      info: s.error ? '' : `${s.path} · ${s.w}×${s.h} · ${s.hits} boutons · ${s.videos} vidéo(s) · ${s.images} images · ${s.ms} ms · blanc ${light} % · erreurs ${s.bugs}${s.parts?.length ? ` · ${s.parts.join(' ')}` : ''}`,
    })
    // Vérification demandée : on n'insiste pas.
    if (s.puzzle) break
  }
  return out
}

export const reportText = (net: Net, l: Look[], logged: boolean) =>
  [`Diagnostic ${NETS[net].name} · Youfree ${logged ? '· connecté' : '· non connecté'}`, navigator.userAgent.match(/Android [\d.]+|Chrome\/\d+/g)?.join(' ') ?? '', ...l.map((x) => `\n${x.name}\n${x.bad.length ? x.bad.map((b) => `- ${b}`).join('\n') : '- rien trouvé'}${x.info ? `\n  (${x.info})` : ''}`)].join('\n')

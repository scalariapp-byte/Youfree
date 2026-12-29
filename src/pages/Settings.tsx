import { BatteryRow } from '../components/BatteryRow'
import { useState, type ChangeEvent, type ReactNode, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { askPermission } from '../lib/notify'
import { BUILD, checkUpdate, useUpdate } from '../lib/update'
import { copyReport, sendReport } from '../lib/report'
import { clearLog } from '../lib/log'
import { getSettings, exportAll, importAll, importLocalSubs, saveSettings, toggleBlock, useBlocked, useLocalSubs, useSettings } from '../lib/storage'
import { canUseLocal } from '../lib/nativeFetch'
import { LANGS } from '../lib/i18n'
import { DEVICE, isMac, isNative } from '../lib/nativeFetch'
import { ago } from '../lib/format'
import { Icon } from '../components/Icon'
import { UpdateButton } from '../components/UpdateButton'
import { InterestPicker } from '../components/InterestPicker'
import { TopicsSection } from '../components/TopicBlock'
import { useTikTok } from '../lib/tiktok'
import { AccountsPane } from '../components/Accounts'
import { useAccount } from '../lib/google'
import { DragList } from '../components/DragList'
import { Face } from '../components/AccountSheet'
import { useProfiles } from '../lib/profiles'
import { ZoneEditor } from '../components/ZoneEditor'
import { DiscreetSheet, useHold } from '../components/Discreet'
import { SB_CATEGORIES, SB_DEFAULT } from '../lib/extras'
import { RobotCheck } from '../components/RobotCheck'
import { ZONES, useZone, type Zone } from '../lib/layout'
import { autoBackup, filesInfo, uninstallApp } from '../lib/device'
import { Sheet } from '../components/Sheet'
import { NotifPanel } from '../components/NotifPanel'

const REGIONS = ['FR', 'BE', 'CH', 'CA', 'LU', 'MA', 'DZ', 'TN', 'SN', 'US', 'GB', 'DE', 'ES', 'IT', 'PT', 'BR', 'MX']

/** Export : fichier JSON dans Téléchargements/Youfree (natif), sinon téléchargement navigateur. */
interface Files {
  saveText(o: { name: string; text: string; folder?: string }): Promise<{ path: string }>
  saveTextAs(o: { name: string; text: string }): Promise<{ path: string }>
  pickFolder(): Promise<{ uri: string; label: string }>
}
const files = async () => (await import('@capacitor/core')).registerPlugin<Files>('YoutmusicDownloader')

/** Choix du dossier où sont enregistrés exports et vidéos téléchargées. */
async function chooseFolder(): Promise<string> {
  const r = await (await files()).pickFolder()
  saveSettings({ folderUri: r.uri, folderLabel: r.label })
  return `Dossier choisi : ${r.label}`
}

/** « Exporter vers… » : emplacement et nom choisis à chaque fois. */
async function exportAs(): Promise<string> {
  const r = await (await files()).saveTextAs({ name: `youfree-donnees-${new Date().toISOString().slice(0, 10)}.json`, text: exportAll() })
  return `Données enregistrées (${r.path})`
}

async function exportData(): Promise<string> {
  const name = `youfree-donnees-${new Date().toISOString().slice(0, 10)}.json`
  if (isNative()) {
    const r = await (await files()).saveText({ name, text: exportAll(), folder: getSettings().folderUri || undefined })
    return `Données enregistrées dans ${r.path}`
  }
  download(name, exportAll())
  return 'Données exportées'
}

function download(name: string, text: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}

/** Lit le subscriptions.csv de Google Takeout (ID, URL, titre). */
function parseTakeout(csv: string) {
  return csv
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.split(','))
    .filter((cols) => /^UC[\w-]{22}$/.test(cols[0]?.trim()))
    .map((cols) => ({ id: cols[0].trim(), title: cols.slice(2).join(',').trim().replace(/^"|"$/g, '').replace(/""/g, '"') || 'Chaîne', thumbnail: '' }))
}

// Couleurs d'accentuation de macOS (+ l'ancien turquoise).
const ACCENTS = ['#ffb77a', '#0a84ff', '#bf5af2', '#ff375f', '#ff453a', '#ff9f0a', '#ffd60a', '#30d158', '#8e8e93', '#19c3ae']

function BlockedSection() {
  const list = useBlocked().filter((c) => !c.id.startsWith('topic:'))
  if (!list.length) return null
  return (
    <section className="plain">
      <h2>Chaînes masquées</h2>
      {list.map((c) => (
        <div key={c.id + c.title} className="channel-row">
          <span>{c.title}</span>
          <button className="btn ghost small" onClick={() => toggleBlock(c)}>
            Réafficher
          </button>
        </div>
      ))}
    </section>
  )
}

function UpdatePane() {
  const s = useSettings()
  const u = useUpdate()
  return (
    <>
      <label>Mises à jour</label>
      <div className="pref">
        <span>
          <strong>Version installée : {BUILD || 'dev'}</strong>
          <small>
            {u.checking
              ? 'Vérification…'
              : u.error
                ? u.error
                : u.checkedAt
                  ? u.latest > BUILD
                    ? `Version ${u.latest} disponible${u.notes ? ' · ' + u.notes : ''}`
                    : `À jour · vérifié ${ago(u.checkedAt)}`
                  : 'Pas encore vérifié'}
          </small>
        </span>
        {u.latest > BUILD ? (
          <UpdateButton label="Installer" />
        ) : (
          <button className="btn small ghost" disabled={u.checking} onClick={checkUpdate}>
            Vérifier
          </button>
        )}
      </div>
      <Toggle on={s.autoUpdate} set={(v) => saveSettings({ autoUpdate: v })} label="Vérifier automatiquement" hint="Au lancement, au retour dans l’appli et toutes les 30 min" />
      <label>Signaler un problème</label>
      <p className="muted">Le rapport contient la version, ton {DEVICE}, quelques réglages et le journal des dernières actions (erreurs, lectures, son). Aucune donnée personnelle.</p>
      <div className="row-btns">
        <button className="btn" onClick={sendReport}>
          <Icon name="share" size={16} /> Envoyer le rapport
        </button>
        <button className="btn ghost" onClick={copyReport}>
          Copier le rapport
        </button>
        <button className="btn ghost" onClick={clearLog}>
          Effacer le journal
        </button>
      </div>
    </>
  )
}

const Toggle = ({ on, set, label, hint }: { on: boolean; set: (v: boolean) => void; label: string; hint?: string }) => (
  <div className="pref">
    <span>
      <strong>{label}</strong>
      {hint && <small>{hint}</small>}
    </span>
    <button role="switch" aria-checked={on} className={`switch ${on ? 'on' : ''}`} onClick={() => set(!on)} aria-label={label} />
  </div>
)

function Choice<T extends string | number>({ value, set, options }: { value: T; set: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="segmented wrap">
      {options.map(([v, l]) => (
        <button key={String(v)} className={value === v ? 'on' : ''} onClick={() => set(v)}>
          {l}
        </button>
      ))}
    </div>
  )
}

const TAB_LIST: [string, string][] = [
  ['/shorts', 'Shorts'],
  ['/music', 'Musique'],
  ['/subscriptions', 'Abonnements'],
  ['/library', 'Bibliothèque'],
]

/** Écran principal : une grille de tuiles, tout visible sans défiler. */
const TILES: [Pane, string, string, string][] = [
  ['quick', 'check', 'L’essentiel', 'Options rapides'],
  ['interests', 'like', 'Mes goûts', 'Thèmes à suivre'],
  ['content', 'block', 'Filtres et langue', 'Contenu et langues'],
  ['shorts', 'shorts', 'Shorts', 'Gestes et lecture'],
  ['play', 'play', 'Vidéos', 'Qualité et vitesse'],
  ['music', 'music', 'Musique', 'Audio et fichiers'],
  ['look', 'moon', 'Apparence', 'Thème et texte'],
  ['home', 'home', 'Personnaliser', 'Accueil et onglets'],
  ['notifs', 'bell', 'Notifications', 'Alertes des chaînes'],
  ['data', 'download', 'Mes données', 'Sauvegarde et import'],
  ['help', 'chart', 'Aide et MAJ', 'Diagnostic et version'],
  ['reset', 'refresh', 'Réinitialiser', 'Valeurs par défaut'],
]

const SECTION_LABELS: Record<string, string> = { continue: 'Reprendre', shorts: 'Shorts', subs: 'Nouveautés des abonnements', popular: 'Pour toi / Populaire' }

const WIDE = matchMedia('(min-width: 900px)')
/** Suit la taille de la fenêtre : sur Mac, elle change pendant qu'on s'en sert. */
const useWide = () =>
  useSyncExternalStore(
    (f) => (WIDE.addEventListener('change', f), () => WIDE.removeEventListener('change', f)),
    () => WIDE.matches,
  )

/** Sur téléphone, la fenêtre de réglage couvre tout l'écran (hors de la page). */
const portal = (n: ReactNode) => (!WIDE.matches ? createPortal(n, document.body) : n)

const QUICK_KEYS: Record<string, string> = {
  'Mode sombre': 'dark', 'Noir pur (OLED)': 'oled', 'Afficher les Shorts': 'shorts', 'Traduire en français': 'translate',
  'Seulement ma langue': 'lang', 'Masquer les vidéos IA': 'ai', 'Masquer les putaclics': 'bait', 'Masquer humiliation et haine': 'hate', 'Masquer la politique': 'politics', 'Masquer les vidéos pour enfants': 'kids', Notifications: 'notifs', 'Économie de données': 'saver', 'Me prévenir des mises à jour': 'update',
}
const COLORS: Record<string, string> = {
  interests: '#ff2d55', content: '#30b0c7', shorts: '#ff3b30', notifs: '#ff453a', home: '#5e5ce6',
  quick: '#ff9500', reset: '#ff3b30', look: '#1c1c1e', play: '#34c759', music: '#af52de', google: '#0a84ff', data: '#007aff', help: '#8e8e93',
}
const KEYWORDS: Record<string, string> = {
  interests: 'centres d interet themes gouts recommandations accueil pour toi',
  content: 'langue pays region sujets exclure bloquer chaines masquees cacher ia intelligence artificielle putaclic clickbait haine humiliation insulte harcelement racisme discrimination politique propagande complot',
  shorts: 'shorts boutons cote like details',
  notifs: 'notifications alertes nouvelles videos chaines',
  home: 'personnaliser disposition emplacement deplacer retirer masquer cacher boutons accueil onglets ordre sections dock barre',
  look: 'infos sous les vidéos nombre de vues date de sortie photo de la chaîne theme sombre clair noir pur oled amoled pixels couleur accent fond texte taille coins animations apparence',
  play: 'plein ecran rotation paysage portrait tourner bouton orientation video qualite vitesse sous-titres traduction lecture automatique arriere-plan doublage langue audio vf mrbeast ia sponsorblock sponsor sauter intro gestes sous-titres',
  music: 'musique audio qualite robot verification jeton telechargement bloque',
  google: 'comptes connexions connecter deconnecter google gmail youtube tiktok instagram facebook spotify reseaux sociaux ajouter retirer j aime commentaires site lien adresse url film serie arte france tv tf1 m6 pluto',
  data: 'donnees sauvegarde exporter importer takeout abonnements dossier',
  quick: 'essentiel raccourcis rapide interrupteurs mode sombre',
  reset: 'reinitialiser remettre a zero effacer tout premiere ouverture recommencer',
  help: 'mise a jour version aide diagnostic rapport bug',
}

type Pane = 'quick' | 'reset' | 'shorts' | 'notifs' | 'interests' | 'content' | 'home' | 'look' | 'play' | 'music' | 'data' | 'help' | 'google' | null

export function Settings() {
  const s = useSettings()
  const subs = useLocalSubs()
  const blocked = useBlocked()
  const [msg, setMsg] = useState('')
  const [params, setParams] = useSearchParams()
  const nav = useNavigate()
  const loc = useLocation()
  const [q, setQ] = useState('')
  // Grande fenêtre (Mac, tablette) : il y a toujours un réglage ouvert à droite de la liste.
  const wide = useWide()
  const pane = (params.get('pane') as Pane) || (wide ? 'quick' : null)
  const [discreet, setDiscreet] = useState(false)
  const hold = useHold(10_000, () => (navigator.vibrate?.(30), setDiscreet(true)))
  // Chaque fenêtre de réglage est une page : le geste/bouton « retour » d'Android y revient.
  const setPane = (k: Pane) => {
    if (k) setParams({ pane: k }, wide ? { replace: true, state: loc.state } : { state: { pushed: true } })
    else if ((loc.state as { pushed?: boolean } | null)?.pushed) nav(-1)
    else setParams({}, { replace: true })
  }

  const onFile = (kind: 'takeout' | 'backup') => async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const text = await file.text()
    try {
      if (kind === 'takeout') {
        const list = parseTakeout(text)
        importLocalSubs(list)
        setMsg(list.length ? `${list.length} abonnements importés.` : 'Aucun abonnement trouvé : choisis le fichier « abonnements.csv » de Google Takeout.')
      } else {
        importAll(text)
        setMsg('Sauvegarde restaurée.')
      }
    } catch {
      setMsg('Fichier illisible.')
    }
    e.target.value = ''
  }
  const order = s.homeOrder.filter((k) => SECTION_LABELS[k])
  const acc = useAccount()
  const tk = useTikTok()
  const on = [acc && 'YouTube', tk && s.discreet?.net !== 'tiktok' && 'TikTok'].filter(Boolean)
  const linked = on.length ? `${on.join(' et ')} · connecté${on.length > 1 ? 's' : ''}` : 'YouTube, réseaux, Spotify'

  const GROUPS: [string, [Pane, string, string, string][]][] = [
    [
      'Mes contenus',
      [
        ['interests', 'music', 'Ce que j’aime regarder', s.animeOnly ? 'Seulement des animés' : `${s.interests.length} thèmes choisis`],
        ['content', 'search', 'Langue, sujets exclus et chaînes cachées', `${LANGS.find((l) => l.code === s.lang)?.label ?? ''} · ${blocked.length} masquée(s)`],
        ['shorts', 'shorts', 'Shorts', s.showShorts ? 'Activés · boutons et côté' : 'Désactivés'],
        ['notifs', 'bell', 'Notifications', s.notificationsOn ? `${s.notifyChannels.length} chaîne(s)` : 'Désactivées'],
      ],
    ],
    [
      'Apparence',
      [
        ['home', 'home', 'Personnaliser l’app', 'Déplacer ou retirer chaque élément'],
        ['look', 'settings', 'Couleurs et affichage', 'Thème, couleur, fond, taille du texte'],
      ],
    ],
    [
      'Lecture',
      [
        ['play', 'play', 'Vidéos', 'Qualité, vitesse, sous-titres, traduction'],
        ['music', 'music', 'Musique', 'Qualité audio'],
      ],
    ],
    [
      'Compte',
      [['google', 'user', 'Comptes et réseaux', linked]],
    ],
    [
      'Sauvegarde',
      [
        ['data', 'download', 'Mes données', `${subs.length} abonnements · importer, exporter`],
      ],
    ],
    ['Aide', [['help', 'chart', 'Mises à jour et aide', `Version ${import.meta.env.VITE_BUILD ?? 'dev'}`], ['reset', 'refresh', 'Réinitialiser l’appli', 'Revenir comme à la première ouverture']]],
    ['Raccourcis', [['quick', 'check', 'L’essentiel', 'Mode sombre, filtres, notifications…']]],
  ]
  const MENU = GROUPS.flatMap((g) => g[1])
  const title = MENU.find((m) => m[0] === pane)?.[2]
  const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const nq = norm(q.trim())
  const { cur, list: people } = useProfiles()
  const me = people.find((p) => p.id === cur)!
  const match = (k: Pane, ...texts: string[]) => !nq || norm([...texts, KEYWORDS[k as string] ?? ''].join(' ')).includes(nq)
  const qz = useZone('quick')
  const quick: [string, string, string, boolean, (v: boolean) => void, string?][] = [
    ['moon', '#5e5ce6', 'Mode sombre', s.theme !== 'light', (v) => saveSettings({ theme: v ? (s.theme === 'oled' ? 'oled' : 'dark') : 'light' })],
    ['eye', '#000000', 'Noir pur (OLED)', s.theme === 'oled', (v) => saveSettings({ theme: v ? 'oled' : 'dark' }), 'Pixels éteints : économise la batterie'],
    ['shorts', '#ff3b30', 'Afficher les Shorts', s.showShorts, (v) => saveSettings({ showShorts: v })],
    ['globe', '#0a84ff', 'Traduire en français', s.translateTitles, (v) => saveSettings({ translateTitles: v }), 'Titres, descriptions et commentaires'],
    ['search', '#30b0c7', 'Seulement ma langue', s.strictLang, (v) => saveSettings({ strictLang: v })],
    ['block', '#ff9500', 'Masquer les vidéos IA', !!s.hideAI, (v) => saveSettings({ hideAI: v }), 'Générées par intelligence artificielle'],
    ['block', '#ff2d55', 'Masquer les putaclics', !!s.hideClickbait, (v) => saveSettings({ hideClickbait: v }), 'Titres en MAJUSCULES, « vous n’allez pas croire »…'],
    ['block', '#af52de', 'Masquer humiliation et haine', !!s.hideHate, (v) => saveSettings({ hideHate: v }), 'Moqueries, insultes, harcèlement, racisme, sexisme…'],
    ['block', '#8e8e93', 'Masquer la politique', !!s.hidePolitics, (v) => saveSettings({ hidePolitics: v }), 'Élections, partis, propagande, complots, chaînes d’info'],
    ['like', '#ff2d55', 'Seulement des animés', !!s.animeOnly, (v) => saveSettings({ animeOnly: v }), 'Accueil et Shorts : que des animés et des mangas'],
    ['block', '#ffcc00', 'Masquer les vidéos pour enfants', !!s.hideKids, (v) => saveSettings({ hideKids: v }), 'Histoires Minecraft pour petits, brainrot, jouets, comptines…'],
    [
      'bell',
      '#ff453a',
      'Notifications',
      s.notificationsOn,
      async (v) => {
        if (v) await askPermission()
        saveSettings({ notificationsOn: v })
      },
    ],
    ['chart', '#34c759', 'Économie de données', s.dataSaver, (v) => saveSettings({ dataSaver: v }), '360p max, pas de préchargement'],
    ['refresh', '#8e8e93', 'Me prévenir des mises à jour', s.autoUpdate, (v) => saveSettings({ autoUpdate: v })],
  ]
  const quickShown = quick.filter((t) => qz.has(QUICK_KEYS[t[2]] ?? '')).filter((t) => !nq || norm(t[2] + ' ' + (t[5] ?? '')).includes(nq))
  const groupsShown = GROUPS.map(([g, items]) => [g, items.filter(([k, , l, h]) => match(k, l, h, g))] as const).filter(([, items]) => items.length)

  return (
    <div className={`page settings mac-settings ${pane ? 'has-pane' : ''}`}>
      <DiscreetSheet open={discreet} onClose={() => setDiscreet(false)} />
      <aside className="ms-side">
        <div className="ms-title">
          <button className="ms-home-back" onClick={() => (history.length > 1 ? nav(-1) : nav('/'))} aria-label="Retour">
            <Icon name="back" size={22} />
          </button>
          <h1 className="page-title">Réglages</h1>
        </div>
        <label className="ms-search">
          <Icon name="search" size={16} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher un réglage" aria-label="Chercher un réglage" enterKeyHint="search" />
          {q && (
            <button onClick={() => setQ('')} aria-label="Effacer">
              <Icon name="close" size={14} />
            </button>
          )}
        </label>
        {!nq && (
          <button className="ms-account" onClick={() => setPane('google')}>
            <Face p={me} size={52} />
            <span className="sm-text">
              <strong>Comptes et réseaux</strong>
              <small>{linked}</small>
            </span>
            <Icon name="fwd" size={16} />
          </button>
        )}
        {!nq && (
          <div className="ms-tiles">
            {TILES.map(([k, icon, label, detail]) => (
              <button key={k} className={`ms-tile ${pane === k ? 'on' : ''}`} {...(k === 'home' ? hold.on : {})} onClick={() => (k === 'home' && hold.held.current ? (hold.held.current = false) : setPane(k))}>
                <span className="ms-ico" style={{ ['--category' as string]: COLORS[k as string] }}>
                  <Icon name={icon} size={18} />
                </span>
                <span>{label}<small>{detail}</small></span>
              </button>
            ))}
          </div>
        )}
        {nq && quickShown.length > 0 && (
          <div className="settings-group">
            <h4>L’essentiel</h4>
            <div className="ms-list">
              {quickShown.map(([icon, color, label, on, set, hint]) => (
                <div key={label} className="ms-row">
                  <span className="ms-ico" style={{ ['--category' as string]: color }}>
                    <Icon name={icon} size={16} />
                  </span>
                  <span className="sm-text">
                    <strong>{label}</strong>
                    {hint && <small>{hint}</small>}
                  </span>
                  <button role="switch" aria-checked={on} className={`switch ${on ? 'on' : ''}`} onClick={() => set(!on)} aria-label={label} />
                </div>
              ))}
            </div>
          </div>
        )}
        {nq && groupsShown.map(([group, items]) => (
          <div key={group} className="settings-group">
            <h4>{group}</h4>
            <div className="ms-list">
              {items.map(([k, icon, label, hint]) => (
                <button key={k} className={`ms-row ${pane === k ? 'on' : ''}`} onClick={() => setPane(k)}>
                  <span className="ms-ico" style={{ ['--category' as string]: COLORS[k as string] }}>
                    <Icon name={icon} size={16} />
                  </span>
                  <span className="sm-text">
                    <strong>{label}</strong>
                    <small>{hint}</small>
                  </span>
                  <Icon name="fwd" size={16} />
                </button>
              ))}
            </div>
          </div>
        ))}
        {nq && !quickShown.length && !groupsShown.length && <p className="muted end-note">Aucun réglage pour « {q} ».</p>}
      </aside>

      {pane && portal(
      <section className="ms-detail" key={pane}>
        <header className="ms-bar">
          <button className="ms-back" onClick={() => setPane(null)} aria-label="Retour">
            <Icon name="back" size={20} /> <span>Réglages</span>
          </button>
          <h2>{title}</h2>
        </header>
        <div className="pane">
          {pane === 'shorts' && (
            <>
              <Toggle on={s.showShorts} set={(v) => saveSettings({ showShorts: v })} label="Shorts" hint="Onglet et rangées de Shorts" />
              <ZoneEditor zone="shorts" />
              <Toggle on={!!s.shortsDoubleTap} set={(v) => saveSettings({ shortsDoubleTap: v })} label="Double toucher pour avancer / reculer" hint="Désactivé : un toucher met simplement en pause (avancer avec la barre du bas)" />
              <Toggle on={s.shortsBackground} set={(v) => saveSettings({ shortsBackground: v })} label="Shorts en arrière-plan" hint="Continuer le son des Shorts quand tu quittes l’appli" />
              <a href="#/diagnostic" className="btn ghost">
                ⏯ Tester la pause des Shorts (diagnostic)
              </a>
              <label>Côté des boutons</label>
              <Choice value={s.shortsSide} set={(v) => saveSettings({ shortsSide: v })} options={[['right', 'Droite'], ['left', 'Gauche']]} />
            </>
          )}

          {pane === 'quick' && (
            <div className="ms-list">
              {quick.filter((t) => qz.has(QUICK_KEYS[t[2]] ?? '')).map(([icon, color, label, on, set, hint]) => (
                <div key={label} className="ms-row">
                  <span className="ms-ico" style={{ ['--category' as string]: color }}>
                    <Icon name={icon} size={16} />
                  </span>
                  <span className="sm-text">
                    <strong>{label}</strong>
                    {hint && <small>{hint}</small>}
                  </span>
                  <button role="switch" aria-checked={on} className={`switch ${on ? 'on' : ''}`} onClick={() => set(!on)} aria-label={label} />
                </div>
              ))}
            </div>
          )}
          {pane === 'reset' && <ResetPane />}
          {pane === 'notifs' && <NotifPanel />}
          {pane === 'google' && <AccountsPane />}

          {pane === 'interests' && (
            <>
              <Toggle on={!!s.animeOnly} set={(v) => saveSettings({ animeOnly: v })} label="Seulement des animés" hint="L’accueil et les Shorts ne proposent que des animés et des mangas. Tes goûts restent gardés pour plus tard." />
              {!s.animeOnly && <InterestPicker value={s.interests} onChange={(v) => saveSettings({ interests: v })} />}
            </>
          )}

          {pane === 'content' && (
            <>
              <Toggle on={!!s.hideAI} set={(v) => saveSettings({ hideAI: v })} label="Masquer les vidéos IA" hint="Vidéos et musiques qui indiquent être faites par IA (Sora, Suno, « vidéo IA »…), et les « fan made »" />
              <Toggle on={!!s.hideClickbait} set={(v) => saveSettings({ hideClickbait: v })} label="Masquer les putaclics" hint="MAJUSCULES, !!!, 😱, « vous n’allez pas croire », « à 3h du matin »…" />
              <Toggle on={!!s.hideHate} set={(v) => saveSettings({ hideHate: v })} label="Masquer humiliation et haine" hint="Vidéos qui rabaissent ou humilient quelqu’un, moqueries, insultes, « clashs », harcèlement, racisme, sexisme, homophobie…" />
              <Toggle on={!!s.hidePolitics} set={(v) => saveSettings({ hidePolitics: v })} label="Masquer la politique et la propagande" hint="Élections, partis, personnalités politiques, propagande, complots, guerres, chaînes d’info en continu" />
              <Toggle on={!!s.hideKids} set={(v) => saveSettings({ hideKids: v })} label="Masquer les vidéos pour enfants" hint="Histoires jouées dans Minecraft (école des monstres, 100 jours en bébé…), brainrot, Peppa Pig, jouets, comptines. Minecraft normal reste ; Roblox reste s’il est dans tes centres d’intérêt." />
              <p className="muted small-hint">Ces filtres s’appliquent aussi au fil de TikTok, Instagram et Facebook.</p>
              <p className="muted small-hint">Si une vidéo passe quand même : ⋮ → « Vidéo IA ou putaclic : masquer la chaîne ».</p>
              <label>Langue des vidéos</label>
              <div className="lang-grid">
                {LANGS.map((l) => (
                  <button key={l.code} className={`lang ${s.lang === l.code ? 'on' : ''}`} onClick={() => saveSettings({ lang: l.code, region: l.region })}>
                    <span className="flag">{l.flag}</span>
                    {l.label}
                  </button>
                ))}
              </div>
              <Toggle on={s.strictLang} set={(v) => saveSettings({ strictLang: v })} label="Uniquement ma langue" hint="Accueil, Shorts, tendances et « Pour toi » de TikTok : écarte les vidéos détectées dans une autre langue" />
              <label>Région</label>
              <select value={s.region} onChange={(e) => saveSettings({ region: e.target.value })}>
                {REGIONS.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
              <TopicsSection />
              <BlockedSection />
            </>
          )}

          {pane === 'home' && (
            <>
              <label>Sections de l’accueil (glisser ⠿ pour réordonner)</label>
              <DragList
                items={order}
                keyOf={(k) => k}
                onChange={(o) => saveSettings({ homeOrder: o })}
                render={(k) => (
                  <div className="pref grow">
                    <span>
                      <strong>{SECTION_LABELS[k]}</strong>
                    </span>
                    <button
                      className={`switch ${s.sections[k as keyof typeof s.sections] ? 'on' : ''}`}
                      onClick={() => saveSettings({ sections: { ...s.sections, [k]: !s.sections[k as keyof typeof s.sections] } })}
                      aria-label={SECTION_LABELS[k]}
                    />
                  </div>
                )}
              />
              <label>Onglets (glisser pour réordonner, interrupteur pour afficher)</label>
              <DragList
                items={TAB_LIST.map((t) => t[0]).sort((x, y) => (s.tabs.indexOf(x) + 99 * +!s.tabs.includes(x)) - (s.tabs.indexOf(y) + 99 * +!s.tabs.includes(y)))}
                keyOf={(t) => t}
                onChange={(l) => saveSettings({ tabs: l.filter((t) => s.tabs.includes(t)) })}
                render={(t) => (
                  <div className="pref grow">
                    <span>
                      <strong>{TAB_LIST.find((x) => x[0] === t)?.[1]}</strong>
                    </span>
                    <button className={`switch ${s.tabs.includes(t) ? 'on' : ''}`} onClick={() => saveSettings({ tabs: s.tabs.includes(t) ? s.tabs.filter((x) => x !== t) : [...s.tabs, t] })} aria-label="Afficher" />
                  </div>
                )}
              />
              <label>Onglet au démarrage</label>
              <Choice value={s.startTab} set={(v) => saveSettings({ startTab: v })} options={[['/', 'Accueil'], ['/shorts', 'Shorts'], ['/music', 'Musique'], ['/subscriptions', 'Abonnements']]} />
              <label>Taille des vignettes</label>
              <Choice value={s.density} set={(v) => saveSettings({ density: v })} options={[['comfort', 'Grandes'], ['compact', 'Compactes']]} />
              <p className="muted small-hint custom-intro">Chaque élément ci-dessous : glisse ⠿ pour le déplacer, touche l’interrupteur pour le retirer.</p>
              {(Object.keys(ZONES) as Zone[]).filter((z) => !s.discreet || (z !== s.discreet.net && z !== `${s.discreet.net}Bar`)).map((z) => (
                <ZoneEditor key={z} zone={z} />
              ))}
              {s.layout && Object.keys(s.layout).length > 0 && (
                <button className="btn ghost" onClick={() => confirm('Remettre toute la disposition par défaut ?') && saveSettings({ layout: {}, homeOrder: ['continue', 'shorts', 'subs', 'popular'], sections: { continue: true, shorts: true, subs: true, popular: true } })}>
                  Tout remettre par défaut
                </button>
              )}
            </>
          )}

          {pane === 'look' && (
            <>
              <ZoneEditor zone="card" />
              <label>Thème</label>
              <p className="muted small-hint">« Noir pur » éteint les pixels des écrans OLED/AMOLED : plus de contraste et moins de batterie.</p>
              <Choice value={s.theme} set={(v) => saveSettings({ theme: v })} options={[['dark', 'Sombre'], ['oled', 'Noir pur (OLED)'], ['light', 'Clair'], ['system', 'Système']]} />
              <label>Couleur principale</label>
              <div className="swatches">
                {ACCENTS.map((c) => (
                  <button key={c} className={s.accent === c ? 'on' : ''} style={{ background: c }} onClick={() => saveSettings({ accent: c })} aria-label={c} />
                ))}
              </div>
              <label>Taille du texte</label>
              <Choice value={s.textScale} set={(v) => saveSettings({ textScale: v })} options={[[90, 'Petit'], [100, 'Normal'], [110, 'Grand'], [120, 'Très grand']]} />
              <label>Fond</label>
              <Choice
                value={s.background}
                set={(v) => saveSettings({ background: v })}
                options={[['halo', 'Halos'], ['aurora', 'Aurore'], ['gradient', 'Dégradé'], ['sunset', 'Coucher de soleil'], ['plain', 'Uni']]}
              />
              <label>Coins</label>
              <Choice value={s.radius} set={(v) => saveSettings({ radius: v })} options={[['round', 'Arrondis'], ['square', 'Droits']]} />
              <Toggle on={s.animations} set={(v) => saveSettings({ animations: v })} label="Animations" />
              <Toggle on={s.tabLabels} set={(v) => saveSettings({ tabLabels: v })} label="Noms sous les onglets" />
            </>
          )}

          {pane === 'play' && (
            <>
              {!isMac && (
              <>
              <label>Plein écran : tourner l’écran</label>
              <Choice value={s.rotateMode} set={(v) => saveSettings({ rotateMode: v })} options={[['button', 'Bouton'], ['auto', 'Automatique'], ['off', 'Jamais']]} />
              <p className="muted small-hint">
                {s.rotateMode === 'button'
                  ? 'En plein écran, quand tu tournes le téléphone, un bouton « Paysage » (ou « Portrait ») apparaît quelques secondes, même si la rotation auto du téléphone est coupée.'
                  : s.rotateMode === 'auto'
                    ? 'En plein écran, l’écran suit le téléphone, même si la rotation auto est coupée.'
                    : 'L’écran suit seulement le réglage de rotation du téléphone.'}
              </p>
              {s.rotateMode === 'button' && (
                <>
                  <label>Durée d’affichage du bouton</label>
                  <Choice value={s.rotateSeconds} set={(v) => saveSettings({ rotateSeconds: v })} options={[[2, '2 s'], [3, '3 s'], [5, '5 s'], [8, '8 s']]} />
                  <label>Place du bouton</label>
                  <Choice value={s.rotatePos} set={(v) => saveSettings({ rotatePos: v })} options={[['tl', '↖ Haut gauche'], ['tr', '↗ Haut droite'], ['bl', '↙ Bas gauche'], ['br', '↘ Bas droite']]} />
                </>
              )}
              </>
              )}
              <label>Lecteur</label>
              <Choice
                value={s.player}
                set={(v) => saveSettings({ player: v })}
                options={[['direct', 'Sans pub'], ['nocookie', 'YouTube intégré'], ['invidious', 'Invidious']]}
              />
              {s.player === 'direct' && !canUseLocal() && <p className="muted">Lecture sans pub : application Android uniquement.</p>}
              {s.player === 'invidious' && <input value={s.invidiousInstance} onChange={(e) => saveSettings({ invidiousInstance: e.target.value })} placeholder="https://…" />}
              <label>Qualité préférée</label>
              <Choice value={s.quality} set={(v) => saveSettings({ quality: v })} options={[[360, '360p'], [480, '480p'], [720, '720p'], [1080, '1080p'], [2160, '4K']]} />
              <label>Vitesse par défaut</label>
              <Choice value={s.speed} set={(v) => saveSettings({ speed: v })} options={[[0.75, '0,75×'], [1, '1×'], [1.25, '1,25×'], [1.5, '1,5×'], [2, '2×']]} />
              <label>Image</label>
              <Choice value={s.fit} set={(v) => saveSettings({ fit: v })} options={[['contain', 'Ajuster'], ['cover', 'Remplir']]} />
              <Toggle on={s.miniPlayer !== false} set={(v) => saveSettings({ miniPlayer: v })} label="Mini-lecteur" hint="La vidéo continue en petit quand tu quittes sa page" />
              <label>SponsorBlock (sauter les passages inutiles)</label>
              <Toggle on={s.sponsorBlock !== false} set={(v) => saveSettings({ sponsorBlock: v })} label="Sauter automatiquement" hint="Passages repérés par la communauté SponsorBlock" />
              {s.sponsorBlock !== false && (
                <div className="filter-opts sb-cats">
                  {SB_CATEGORIES.map(([k, l, color]) => {
                    const on = (s.sbCategories ?? SB_DEFAULT).includes(k)
                    return (
                      <button key={k} className={`chip ${on ? 'on' : ''}`} onClick={() => saveSettings({ sbCategories: on ? (s.sbCategories ?? SB_DEFAULT).filter((x) => x !== k) : [...(s.sbCategories ?? SB_DEFAULT), k] })}>
                        <i className="sb-dot" style={{ background: color }} /> {l}
                      </button>
                    )
                  })}
                </div>
              )}
              <p className="muted small-hint">
                {isMac
                  ? 'Clavier : espace = lecture/pause · ← → = 10 s · ↑ ↓ = volume · F = plein écran · M = couper le son · Échap = fermer.'
                  : 'Gestes : double toucher à gauche/droite = −10 s/+10 s · glisser à gauche = luminosité, à droite = volume · appui long = 2× · pincer = remplir l’écran.'}
              </p>
              <label>Langue de la vidéo (doublages)</label>
              <p className="muted small-hint">Quand le créateur a ajouté une version française (comme MrBeast), elle est choisie automatiquement. Les autres langues sont dans ⚙ du lecteur → Langue audio.</p>
              <Toggle on={!!s.autoDubAI} set={(v) => saveSettings({ autoDubAI: v })} label="Doublage automatique (IA) si pas de VF" hint="Utilise la traduction vocale générée par YouTube quand il n’existe pas de version française humaine" />
              <Toggle on={s.autoNext} set={(v) => saveSettings({ autoNext: v })} label="Enchaîner la vidéo suivante" />
              <Toggle on={s.autoEpisode !== false} set={(v) => saveSettings({ autoEpisode: v })} label="Enchaîner les épisodes" hint="Séries et animés : l’épisode suivant se lance à la fin" />
              <Toggle on={s.captions} set={(v) => saveSettings({ captions: v })} label="Sous-titres" hint="Lecteur YouTube intégré" />
              <Toggle on={s.translateTitles} set={(v) => saveSettings({ translateTitles: v })} label="Traduire titres et descriptions" hint="Sauf titres de musique et textes déjà dans ta langue" />
              <Toggle on={s.showStats} set={(v) => saveSettings({ showStats: v })} label="Statistiques de lecture" hint="Affiche ce qui ralentit le démarrage" />
            </>
          )}

          {pane === 'music' && (
            <>
              <BatteryRow />
              <RobotCheck />
              <Toggle on={s.antiBot !== false} set={(v) => saveSettings({ antiBot: v })} label="Vérification automatique" hint="Refait la vérification toute seule quand YouTube la redemande" />
              <label>Qualité audio</label>
              <Choice value={s.audioQuality} set={(v) => saveSettings({ audioQuality: v })} options={[['high', 'Haute'], ['low', 'Économie de données']]} />
              {isNative() && <Toggle on={s.musicFiles} set={(v) => saveSettings({ musicFiles: v })} label="Musiques dans mes fichiers" hint="Chaque titre téléchargé est aussi copié dans Musique/Youfree (prend deux fois la place)" />}
            </>
          )}


          {pane === 'data' && (
            <div className="row-btns">
              <Toggle
                on={s.saveSearches !== false}
                set={(v) => {
                  if (!v) localStorage.removeItem('youfree:recentSearches')
                  saveSettings({ saveSearches: v })
                }}
                label="Garder mes recherches"
                hint="Désactivé : rien n’est enregistré, et la liste des recherches récentes est effacée"
              />
              <label>Sauvegarde automatique</label>
              <Choice value={s.autoBackup} set={(v) => saveSettings({ autoBackup: v })} options={[['off', 'Non'], ['daily', 'Chaque jour'], ['weekly', 'Chaque semaine']]} />
              <p className="muted small-hint">
                {isNative() ? `Fichier daté dans ${s.folderLabel || 'Téléchargements/Youfree'}` : 'Disponible dans l’appli Android'}
                {s.lastBackup ? ` · dernière : ${new Date(s.lastBackup).toLocaleString('fr-FR')}` : ''}
              </p>
              {isNative() && (
                <button className="btn ghost" onClick={() => autoBackup(true).then((p) => setMsg(`Sauvegarde : ${p}`), (e) => setMsg((e as Error).message))}>
                  Sauvegarder maintenant
                </button>
              )}
              <label className="btn ghost">
                Importer Google Takeout
                <input type="file" accept=".csv" hidden onChange={onFile('takeout')} />
              </label>
              <div className="pref grow">
                <span>
                  <strong>Dossier de stockage</strong>
                  <small>{s.folderLabel || 'Téléchargements/Youfree (par défaut)'} · exports et vidéos téléchargées</small>
                </span>
                <button className="btn small ghost" disabled={!isNative()} onClick={() => chooseFolder().then(setMsg, (e) => setMsg((e as Error).message))}>
                  Choisir
                </button>
              </div>
              {s.folderUri && (
                <button className="link" onClick={() => saveSettings({ folderUri: '', folderLabel: '' })}>
                  Revenir au dossier par défaut
                </button>
              )}
              <button className="btn" onClick={() => exportData().then(setMsg, (e) => setMsg((e as Error).message))}>
                <Icon name="download" size={16} /> Exporter mes données
              </button>
              <button className="btn ghost" disabled={!isNative()} onClick={() => exportAs().then(setMsg, (e) => setMsg((e as Error).message))}>
                Exporter vers… (choisir l’emplacement)
              </button>
              <label className="btn ghost">
                Restaurer une sauvegarde
                <input type="file" accept=".json" hidden onChange={onFile('backup')} />
              </label>
              {isNative() && <UninstallButton />}
              <button
                className="btn ghost"
                onClick={() => {
                  Object.keys(localStorage)
                    .filter((k) => k.startsWith('youfree:cache:'))
                    .forEach((k) => localStorage.removeItem(k))
                  setMsg('Cache vidé.')
                }}
              >
                Vider le cache
              </button>
            </div>
          )}

          {pane === 'help' && <UpdatePane />}
          {pane === 'help' && (
            <div className="row-btns">
              <a href="#/diagnostic" className="btn ghost">
                Diagnostic
              </a>
              <button className="btn ghost" onClick={() => saveSettings({ onboarded: false })}>
                Revoir l’accueil
              </button>
              <p className="muted version">Youfree · version {import.meta.env.VITE_BUILD ?? 'dev'}</p>
            </div>
          )}
        </div>
      </section>,
      )}
      {msg && <p className="toast" onClick={() => setMsg('')}>{msg}</p>}
    </div>
  )
}


const mb = (b: number) => (b > 1e9 ? `${(b / 1e9).toFixed(1)} Go` : `${Math.round(b / 1e6)} Mo`)

/** Désinstaller en choisissant de tout supprimer (vidéos, musiques, données) ou de garder les fichiers. */
function UninstallButton() {
  const [open, setOpen] = useState(false)
  const [info, setInfo] = useState<{ count: number; bytes: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const show = () => (setOpen(true), setNote(''), filesInfo().then(setInfo, () => setInfo({ count: 0, bytes: 0 })))
  const go = async (all: boolean) => {
    if (all && !confirm('Supprimer définitivement les vidéos et musiques téléchargées, playlists, historique et réglages, puis désinstaller ?')) return
    setBusy(true)
    try {
      setNote(await uninstallApp(all))
    } catch (e) {
      setNote((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <button className="btn ghost danger-text" onClick={show}>
        Désinstaller Youfree…
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Désinstaller Youfree">
        <div className="uninstall">
          <p>
            {info == null
              ? 'Recherche des fichiers…'
              : info.count
                ? `${info.count} fichier(s) téléchargé(s) (${mb(info.bytes)}) : vidéos, musiques et sauvegardes dans ${getSettings().folderLabel || 'Téléchargements/Youfree'}.`
                : `Aucun fichier téléchargé trouvé dans le ${DEVICE}.`}
          </p>
          <button className="btn danger" disabled={busy} onClick={() => go(true)}>
            <Icon name="block" size={18} /> Tout supprimer et désinstaller
          </button>
          <small className="muted">Vidéos et musiques téléchargées, playlists, historique, abonnements, réglages.</small>
          <button className="btn" disabled={busy} onClick={() => go(false)}>
            <Icon name="download" size={18} /> Garder mes vidéos et désinstaller
          </button>
          <small className="muted">Les fichiers restent dans le dossier Youfree. Conseil : « Exporter mes données » avant, pour retrouver abonnements et playlists.</small>
          {note && <p className="err">{note}</p>}
        </div>
      </Sheet>
    </>
  )
}

/** Remet l'appli comme à la première ouverture : écran d'accueil, réglages, historique, tout. */
function ResetPane() {
  const [files, setFiles] = useState(false)
  const [busy, setBusy] = useState(false)
  const reset = async () => {
    if (!confirm('Tout effacer et revenir comme à la première ouverture ? Pense à « Exporter mes données » avant si tu veux garder abonnements et playlists.')) return
    setBusy(true)
    try {
      if (files && isNative()) await (await import('../lib/device')).deleteDownloads()
    } catch {
      /* fichiers : on continue quand même */
    }
    try {
      localStorage.clear()
      sessionStorage.clear()
      const dbs = (await indexedDB.databases?.()) ?? []
      await Promise.all(dbs.map((d) => d.name && new Promise((r) => {
        const q = indexedDB.deleteDatabase(d.name!)
        q.onsuccess = q.onerror = q.onblocked = () => r(null)
      })))
      if (typeof caches !== 'undefined') await Promise.all((await caches.keys()).map((k) => caches.delete(k)))
    } finally {
      location.replace(location.pathname + '#/')
      location.reload()
    }
  }
  return (
    <>
      <p>L’appli redevient comme au premier lancement : écran de bienvenue, centres d’intérêt à choisir, réglages par défaut.</p>
      <p className="muted small-hint">Sont effacés : abonnements, historique, J’aime, Plus tard, playlists, musique hors ligne, chaînes masquées, compte Google connecté, disposition personnalisée et tous les réglages.</p>
      {isNative() && <Toggle on={files} set={setFiles} label="Supprimer aussi les vidéos téléchargées" hint={`Fichiers du dossier Youfree (sinon ils restent dans le ${DEVICE})`} />}
      <button className="btn danger" disabled={busy} onClick={reset}>
        <Icon name="refresh" size={18} /> {busy ? 'Réinitialisation…' : 'Réinitialiser l’appli'}
      </button>
      <button className="btn ghost" onClick={() => exportData().then((m) => alert(m), (e) => alert((e as Error).message))}>
        <Icon name="download" size={18} /> Exporter mes données d’abord
      </button>
    </>
  )
}

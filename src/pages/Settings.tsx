import { useState, type ChangeEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { askPermission } from '../lib/notify'
import { APK, BUILD, checkUpdate, useUpdate } from '../lib/update'
import { copyReport, sendReport } from '../lib/report'
import { clearLog } from '../lib/log'
import { getSettings, exportAll, importAll, importLocalSubs, saveSettings, toggleBlock, useBlocked, useLocalSubs, useSettings } from '../lib/storage'
import { canUseLocal } from '../lib/nativeFetch'
import { LANGS } from '../lib/i18n'
import { isNative } from '../lib/nativeFetch'
import { ago } from '../lib/format'
import { Icon } from '../components/Icon'
import { InterestPicker } from '../components/InterestPicker'
import { TopicsSection } from '../components/TopicBlock'
import { GooglePane } from '../components/GoogleAccount'
import { useAccount } from '../lib/google'
import { DragList } from '../components/DragList'
import { ZoneEditor } from '../components/ZoneEditor'
import { SB_CATEGORIES, SB_DEFAULT } from '../lib/extras'
import { RobotCheck } from '../components/RobotCheck'
import { ZONES, useZone, type Zone } from '../lib/layout'
import { fmtDur, lastWeek, today, enableKid, checkPin } from '../lib/wellbeing'
import { PinPrompt } from '../components/Wellbeing'
import { autoBackup } from '../lib/device'
import { NotifPanel } from '../components/NotifPanel'

const REGIONS = ['FR', 'BE', 'CH', 'CA', 'LU', 'MA', 'DZ', 'TN', 'SN', 'US', 'GB', 'DE', 'ES', 'IT', 'PT', 'BR', 'MX']

/** Export : fichier JSON dans Téléchargements/Youtmusic (natif), sinon téléchargement navigateur. */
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
  const r = await (await files()).saveTextAs({ name: `youtmusic-donnees-${new Date().toISOString().slice(0, 10)}.json`, text: exportAll() })
  return `Données enregistrées (${r.path})`
}

async function exportData(): Promise<string> {
  const name = `youtmusic-donnees-${new Date().toISOString().slice(0, 10)}.json`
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
  URL.revokeObjectURL(a.href)
}

/** Lit le subscriptions.csv de Google Takeout (ID, URL, titre). */
function parseTakeout(csv: string) {
  return csv
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.split(','))
    .filter((cols) => /^UC[\w-]{22}$/.test(cols[0]?.trim()))
    .map((cols) => ({ id: cols[0].trim(), title: cols.slice(2).join(',').trim(), thumbnail: '' }))
}

// Couleurs d'accentuation de macOS (+ l'ancien turquoise).
const ACCENTS = ['#0a84ff', '#bf5af2', '#ff375f', '#ff453a', '#ff9f0a', '#ffd60a', '#30d158', '#8e8e93', '#19c3ae']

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
          <a className="btn small" href={APK}>
            Installer
          </a>
        ) : (
          <button className="btn small ghost" disabled={u.checking} onClick={checkUpdate}>
            Vérifier
          </button>
        )}
      </div>
      <Toggle on={s.autoUpdate} set={(v) => saveSettings({ autoUpdate: v })} label="Vérifier automatiquement" hint="Au lancement, au retour dans l’appli et toutes les 30 min" />
      <label>Signaler un problème</label>
      <p className="muted">Le rapport contient la version, ton téléphone, quelques réglages et le journal des dernières actions (erreurs, lectures, son). Aucune donnée personnelle.</p>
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
    <button className={`switch ${on ? 'on' : ''}`} onClick={() => set(!on)} aria-label={label} />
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

const SECTION_LABELS: Record<string, string> = { continue: 'Reprendre', shorts: 'Shorts', subs: 'Nouveautés des abonnements', popular: 'Pour toi / Populaire' }

/** Sur téléphone, la fenêtre de réglage couvre tout l'écran (hors de la page). */
const portal = (n: ReactNode) => (matchMedia('(max-width: 899px)').matches ? createPortal(n, document.body) : n)

const QUICK_KEYS: Record<string, string> = {
  'Mode sombre': 'dark', 'Noir pur (OLED)': 'oled', 'Afficher les Shorts': 'shorts', 'Traduire en français': 'translate',
  'Seulement ma langue': 'lang', 'Masquer les vidéos IA': 'ai', 'Masquer les putaclics': 'bait', Notifications: 'notifs', 'Économie de données': 'saver', 'Me prévenir des mises à jour': 'update',
}
const COLORS: Record<string, string> = {
  interests: '#ff2d55', content: '#30b0c7', shorts: '#ff3b30', notifs: '#ff453a', home: '#5e5ce6',
  look: '#1c1c1e', wellbeing: '#5856d6', kids: '#ffcc00', play: '#34c759', music: '#af52de', google: '#0a84ff', data: '#007aff', help: '#8e8e93',
}
const KEYWORDS: Record<string, string> = {
  interests: 'centres d interet themes gouts recommandations accueil pour toi',
  content: 'langue pays region sujets exclure bloquer chaines masquees cacher ia intelligence artificielle putaclic clickbait',
  shorts: 'shorts boutons cote like details',
  notifs: 'notifications alertes nouvelles videos chaines',
  home: 'personnaliser disposition emplacement deplacer retirer masquer cacher boutons accueil onglets ordre sections dock barre',
  look: 'theme sombre clair noir pur oled amoled pixels couleur accent fond texte taille coins animations apparence',
  play: 'video qualite vitesse sous-titres traduction lecture automatique arriere-plan doublage langue audio vf mrbeast ia sponsorblock sponsor sauter intro gestes sous-titres',
  music: 'musique audio qualite robot verification jeton telechargement bloque',
  google: 'compte google gmail connexion j aime commentaires',
  data: 'donnees sauvegarde exporter importer takeout abonnements dossier',
  wellbeing: 'temps d ecran limite pause minuteur coucher dormir bien etre addiction shorts duree',
  kids: 'enfant parental controle code pin verrouiller famille',
  help: 'mise a jour version aide diagnostic rapport bug',
}

type Pane = 'wellbeing' | 'kids' | 'shorts' | 'notifs' | 'interests' | 'content' | 'home' | 'look' | 'play' | 'music' | 'data' | 'help' | 'google' | null

/** En profil enfant, les réglages demandent le code parent. */
export function Settings() {
  const { kidMode, kidPin } = useSettings()
  const [open, setOpen] = useState(false)
  if (kidMode && kidPin && !open)
    return (
      <div className="page kid-lock">
        <div className="wb-card">
          <div className="wb-ico">🧒</div>
          <h2>Profil enfant</h2>
          <p className="muted">Les réglages sont protégés par le code parent.</p>
          <PinPrompt label="Déverrouiller" onOk={() => setOpen(true)} />
        </div>
      </div>
    )
  return <SettingsInner />
}

function SettingsInner() {
  const s = useSettings()
  const subs = useLocalSubs()
  const blocked = useBlocked()
  const [msg, setMsg] = useState('')
  const [params, setParams] = useSearchParams()
  const nav = useNavigate()
  const loc = useLocation()
  const pane = (params.get('pane') as Pane) || null
  const [q, setQ] = useState('')
  // Chaque fenêtre de réglage est une page : le geste/bouton « retour » d'Android y revient.
  const setPane = (k: Pane) => {
    if (k) setParams({ pane: k }, { state: { pushed: true } })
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
        setMsg(`${list.length} abonnements importés.`)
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

  const GROUPS: [string, [Pane, string, string, string][]][] = [
    [
      'Mes contenus',
      [
        ['interests', 'music', 'Ce que j’aime regarder', `${s.interests.length} thèmes choisis`],
        ['content', 'search', 'Langue, sujets exclus et chaînes cachées', `${LANGS.find((l) => l.code === s.lang)?.label ?? ''} · ${blocked.length} masquée(s)`],
        ['shorts', 'shorts', 'Shorts', s.showShorts ? 'Activés · boutons et côté' : 'Désactivés'],
        ['notifs', 'bell', 'Notifications', s.notificationsOn ? `${s.notifyChannels.length} chaîne(s)` : 'Désactivées'],
      ],
    ],
    [
      'Bien-être',
      [
        ['wellbeing', 'clock', 'Temps d’écran', `${fmtDur(today().total)} aujourd’hui${s.dailyLimit ? ` · limite ${s.dailyLimit} min` : ''}`],
        ['kids', 'user', 'Profil enfant', s.kidMode ? 'Activé · verrouillé par code' : 'Désactivé'],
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
      [['google', 'user', 'Compte Google', acc ? `${acc.name} · J’aime et commentaires` : 'Non connecté · facultatif']],
    ],
    [
      'Sauvegarde',
      [
        ['data', 'download', 'Mes données', `${subs.length} abonnements · importer, exporter`],
      ],
    ],
    ['Aide', [['help', 'chart', 'Mises à jour et aide', `Version ${import.meta.env.VITE_BUILD ?? 'dev'}`]]],
  ]
  const MENU = GROUPS.flatMap((g) => g[1])
  const title = MENU.find((m) => m[0] === pane)?.[2]
  const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const nq = norm(q.trim())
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
      <aside className="ms-side">
        <h1 className="page-title">Réglages</h1>
        <label className="ms-search">
          <Icon name="search" size={16} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher" enterKeyHint="search" />
          {q && (
            <button onClick={() => setQ('')} aria-label="Effacer">
              <Icon name="close" size={14} />
            </button>
          )}
        </label>
        {!nq && (
          <button className="ms-account" onClick={() => setPane('google')}>
            {acc?.avatar ? <img src={acc.avatar} alt="" /> : <span className="ms-avatar"><Icon name="user" size={26} /></span>}
            <span className="sm-text">
              <strong>{acc ? acc.name : 'Se connecter'}</strong>
              <small>{acc ? 'Compte Google · J’aime et commentaires' : 'avec un compte Google (facultatif)'}</small>
            </span>
            <Icon name="fwd" size={16} />
          </button>
        )}
        {quickShown.length > 0 && (
          <div className="settings-group">
            <h4>L’essentiel</h4>
            <div className="ms-list">
              {quickShown.map(([icon, color, label, on, set, hint]) => (
                <div key={label} className="ms-row">
                  <span className="ms-ico" style={{ background: color }}>
                    <Icon name={icon} size={16} />
                  </span>
                  <span className="sm-text">
                    <strong>{label}</strong>
                    {hint && <small>{hint}</small>}
                  </span>
                  <button className={`switch ${on ? 'on' : ''}`} onClick={() => set(!on)} aria-label={label} />
                </div>
              ))}
            </div>
          </div>
        )}
        {groupsShown.map(([group, items]) => (
          <div key={group} className="settings-group">
            <h4>{group}</h4>
            <div className="ms-list">
              {items.map(([k, icon, label, hint]) => (
                <button key={k} className={`ms-row ${pane === k ? 'on' : ''}`} onClick={() => setPane(k)}>
                  <span className="ms-ico" style={{ background: COLORS[k as string] }}>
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
        {!nq && (
          <button className="btn ghost export-btn" onClick={() => exportData().then(setMsg, (e) => setMsg((e as Error).message))}>
            <Icon name="download" size={18} /> Exporter mes données
          </button>
        )}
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
              <Toggle on={s.shortsBackground} set={(v) => saveSettings({ shortsBackground: v })} label="Shorts en arrière-plan" hint="Continuer le son des Shorts quand tu quittes l’appli" />
              <label>Côté des boutons</label>
              <Choice value={s.shortsSide} set={(v) => saveSettings({ shortsSide: v })} options={[['right', 'Droite'], ['left', 'Gauche']]} />
            </>
          )}

          {pane === 'wellbeing' && <WellbeingPane />}
          {pane === 'kids' && <KidsPane />}
          {pane === 'notifs' && <NotifPanel />}
          {pane === 'google' && <GooglePane />}

          {pane === 'interests' && <InterestPicker value={s.interests} onChange={(v) => saveSettings({ interests: v })} />}

          {pane === 'content' && (
            <>
              <Toggle on={!!s.hideAI} set={(v) => saveSettings({ hideAI: v })} label="Masquer les vidéos IA" hint="Titres, descriptions ou chaînes qui indiquent une vidéo générée par IA (Sora, Veo, Midjourney, « vidéo IA »…)" />
              <Toggle on={!!s.hideClickbait} set={(v) => saveSettings({ hideClickbait: v })} label="Masquer les putaclics" hint="MAJUSCULES, !!!, 😱, « vous n’allez pas croire », « à 3h du matin »…" />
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
              <Toggle on={s.strictLang} set={(v) => saveSettings({ strictLang: v })} label="Uniquement ma langue" hint="Accueil, Shorts et tendances : écarte les vidéos détectées dans une autre langue" />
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
              {(Object.keys(ZONES) as Zone[]).map((z) => (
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
              <p className="muted small-hint">Gestes : double toucher à gauche/droite = −10 s/+10 s · glisser à gauche = luminosité, à droite = volume · appui long = 2× · pincer = remplir l’écran.</p>
              <label>Langue de la vidéo (doublages)</label>
              <p className="muted small-hint">Quand le créateur a ajouté une version française (comme MrBeast), elle est choisie automatiquement. Les autres langues sont dans ⚙ du lecteur → Langue audio.</p>
              <Toggle on={!!s.autoDubAI} set={(v) => saveSettings({ autoDubAI: v })} label="Doublage automatique (IA) si pas de VF" hint="Utilise la traduction vocale générée par YouTube quand il n’existe pas de version française humaine" />
              <Toggle on={s.autoNext} set={(v) => saveSettings({ autoNext: v })} label="Enchaîner la vidéo suivante" />
              <Toggle on={s.captions} set={(v) => saveSettings({ captions: v })} label="Sous-titres" hint="Lecteur YouTube intégré" />
              <Toggle on={s.translateTitles} set={(v) => saveSettings({ translateTitles: v })} label="Traduire titres et descriptions" hint="Sauf titres de musique et textes déjà dans ta langue" />
              <Toggle on={s.showStats} set={(v) => saveSettings({ showStats: v })} label="Statistiques de lecture" hint="Affiche ce qui ralentit le démarrage" />
            </>
          )}

          {pane === 'music' && (
            <>
              <RobotCheck />
              <Toggle on={s.antiBot !== false} set={(v) => saveSettings({ antiBot: v })} label="Vérification automatique" hint="Refait la vérification toute seule quand YouTube la redemande" />
              <label>Qualité audio</label>
              <Choice value={s.audioQuality} set={(v) => saveSettings({ audioQuality: v })} options={[['high', 'Haute'], ['low', 'Économie de données']]} />
            </>
          )}


          {pane === 'data' && (
            <div className="row-btns">
              <label>Sauvegarde automatique</label>
              <Choice value={s.autoBackup} set={(v) => saveSettings({ autoBackup: v })} options={[['off', 'Non'], ['daily', 'Chaque jour'], ['weekly', 'Chaque semaine']]} />
              <p className="muted small-hint">
                {isNative() ? `Fichier daté dans ${s.folderLabel || 'Téléchargements/Youtmusic'}` : 'Disponible dans l’appli Android'}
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
                  <small>{s.folderLabel || 'Téléchargements/Youtmusic (par défaut)'} · exports et vidéos téléchargées</small>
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
              <p className="muted version">Youtmusic · version {import.meta.env.VITE_BUILD ?? 'dev'}</p>
            </div>
          )}
        </div>
      </section>,
      )}
      {msg && <p className="toast" onClick={() => setMsg('')}>{msg}</p>}
    </div>
  )
}

const LIMITS: [number, string][] = [[0, 'Aucune'], [30, '30 min'], [60, '1 h'], [90, '1 h 30'], [120, '2 h'], [180, '3 h']]

function WellbeingPane() {
  const s = useSettings()
  const week = lastWeek()
  const max = Math.max(60, ...week.map((d) => d.total))
  const t = today()
  return (
    <>
      <div className="wb-stats">
        <div>
          <strong>{fmtDur(t.total)}</strong>
          <small>aujourd’hui</small>
        </div>
        <div>
          <strong>{fmtDur(t.shorts)}</strong>
          <small>de Shorts</small>
        </div>
        <div>
          <strong>{fmtDur(week.reduce((a, d) => a + d.total, 0) / 7)}</strong>
          <small>moyenne / jour</small>
        </div>
      </div>
      <div className="wb-chart" aria-label="Temps d’écran des 7 derniers jours">
        {week.map((d, i) => (
          <div key={i} className="wb-col" title={fmtDur(d.total)}>
            <span className="wb-bar" style={{ height: `${(d.total / max) * 100}%` }}>
              <span className="wb-bar-shorts" style={{ height: `${d.total ? (d.shorts / d.total) * 100 : 0}%` }} />
            </span>
            <small>{d.label}</small>
          </div>
        ))}
      </div>
      <p className="muted small-hint"><span style={{ color: '#ff3b30' }}>■</span> Shorts · <span style={{ color: 'var(--accent)' }}>■</span> reste</p>
      <label>Limite par jour</label>
      <Choice value={s.dailyLimit} set={(v) => saveSettings({ dailyLimit: v })} options={LIMITS} />
      <label>Limite de Shorts par jour</label>
      <Choice value={s.shortsLimit} set={(v) => saveSettings({ shortsLimit: v })} options={[[0, 'Aucune'], [10, '10 min'], [20, '20 min'], [30, '30 min'], [60, '1 h']]} />
      <label>Rappel de pause</label>
      <Choice value={s.breakEvery} set={(v) => saveSettings({ breakEvery: v })} options={[[0, 'Non'], [15, '15 min'], [30, '30 min'], [45, '45 min'], [60, '1 h']]} />
      <label>Heure du coucher (jusqu’à 6 h)</label>
      <div className="row-btns">
        <input type="time" value={s.bedtime} onChange={(e) => saveSettings({ bedtime: e.target.value })} />
        {s.bedtime && (
          <button className="link" onClick={() => saveSettings({ bedtime: '' })}>
            Désactiver
          </button>
        )}
      </div>
      <p className="muted small-hint">Quand une limite est atteinte, la lecture s’arrête. « Encore 10 minutes » reste possible, sauf en profil enfant (code parent).</p>
    </>
  )
}

function KidsPane() {
  const s = useSettings()
  const [pin, setPin] = useState('')
  const [pin2, setPin2] = useState('')
  const [msg, setMsg] = useState('')
  if (s.kidMode)
    return (
      <>
        <p>Le profil enfant est activé : contenus pour adultes, vidéos IA, putaclics et commentaires masqués ; réglages et limites protégés par le code.</p>
        <button
          className="btn ghost"
          onClick={async () => {
            const p = prompt('Code parent pour désactiver')
            if (p == null) return
            if (await checkPin(p)) saveSettings({ kidMode: false, kidPin: '' })
            else setMsg('Code incorrect')
          }}
        >
          Désactiver le profil enfant
        </button>
        {msg && <p className="err">{msg}</p>}
      </>
    )
  return (
    <>
      <p>Pour un enfant : masque les contenus pour adultes (violence, horreur, 18+…), les vidéos IA, les putaclics et les commentaires. Les réglages et les « encore 10 minutes » demandent le code.</p>
      <p className="muted small-hint">Conseil : règle d’abord une limite dans « Temps d’écran ».</p>
      <label>Code parent (4 à 8 chiffres)</label>
      <input type="password" inputMode="numeric" maxLength={8} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} placeholder="Code" />
      <input type="password" inputMode="numeric" maxLength={8} value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, ''))} placeholder="Confirmer le code" />
      <button className="btn" disabled={pin.length < 4 || pin !== pin2} onClick={() => enableKid(pin).then(() => history.back())}>
        Activer le profil enfant
      </button>
      {pin2.length >= 4 && pin !== pin2 && <p className="err">Les deux codes sont différents</p>}
    </>
  )
}

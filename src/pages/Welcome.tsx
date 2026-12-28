// Premier lancement : toutes les options, étape par étape (langue, goûts, apparence, lecture, Shorts, filtres, données, compte).
import { useState } from 'react'
import { askPermission } from '../lib/notify'
import { LANGS } from '../lib/i18n'
import { saveSettings, useSettings } from '../lib/storage'
import { InterestPicker } from '../components/InterestPicker'
import { currentProfile, endQuickStart, isQuickStart } from '../lib/profiles'
import { Icon } from '../components/Icon'
import { GoogleConnect } from '../components/GoogleAccount'

const STEPS = 10
const ACCENTS = ['#ffb77a', '#0a84ff', '#bf5af2', '#ff375f', '#ff453a', '#ff9f0a', '#ffd60a', '#30d158', '#19c3ae']

/** Une ligne interrupteur. */
function Sw({ on, set, label, hint }: { on: boolean; set: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <div className="pref">
      <span>
        <strong>{label}</strong>
        {hint && <small>{hint}</small>}
      </span>
      <button role="switch" aria-checked={on} className={`switch ${on ? 'on' : ''}`} onClick={() => set(!on)} aria-label={label} />
    </div>
  )
}
/** Une ligne à choix. */
function Pick<T extends string | number>({ label, value, set, options }: { label: string; value: T; set: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="pref col">
      <strong>{label}</strong>
      <div className="segmented">
        {options.map(([v, l]) => (
          <button key={String(v)} className={value === v ? 'on' : ''} onClick={() => set(v)}>
            {l}
          </button>
        ))}
      </div>
    </div>
  )
}

export function Welcome() {
  const s = useSettings()
  // Nouveau compte : seulement les goûts et la connexion YouTube (l'apparence est déjà réglée).
  const [quick] = useState(isQuickStart)
  const seq = quick ? [2, 8, 9] : Array.from({ length: STEPS }, (_, i) => i)
  const [at, setStep] = useState(0)
  const step = seq[at]
  const last = at === seq.length - 1
  const [dir, setDir] = useState(1)
  const [interests, setInterests] = useState<string[]>(s.interests)
  const go = (n: number) => (setDir(n > at ? 1 : -1), setStep(n))
  const finish = () => (endQuickStart(), saveSettings({ interests, onboarded: true }))

  return (
    <div className="welcome">
      <div className="welcome-bg" aria-hidden>
        <span />
        <span />
        <span />
      </div>
      {(at > 0 || quick) && !last && (
        <button className="welcome-skip" onClick={finish}>
          Passer
        </button>
      )}
      <div className="welcome-dots" role="progressbar" aria-label="Configuration" aria-valuemin={1} aria-valuemax={seq.length} aria-valuenow={at + 1}>
        {seq.map((k, i) => (
          <i key={k} className={i === at ? 'on' : i < at ? 'done' : ''} />
        ))}
      </div>

      <div key={step} className={`welcome-step ${dir > 0 ? 'fwd' : 'back'}`}>
        {step === 0 && (
          <>
            <div className="welcome-logo">
              <img src={`${import.meta.env.BASE_URL}favicon.svg`} width="68" height="68" alt="" />
            </div>
            <h1>
              Bienvenue sur <span className="grad">Youfree</span>
            </h1>
            <p className="lead">Choisis tes thèmes pour créer un accueil qui te ressemble.</p>
            <ul className="perks">
              <li style={{ ['--i' as string]: 0 }}>
                <Icon name="trend" /> Explore les tendances
              </li>
              <li style={{ ['--i' as string]: 1 }}>
                <Icon name="history" /> Reprends tes vidéos où tu veux
              </li>
              <li style={{ ['--i' as string]: 2 }}>
                <Icon name="music" /> Retrouve tes playlists hors ligne
              </li>
            </ul>
          </>
        )}

        {step === 1 && (
          <>
            <h2>Dans quelle langue veux-tu tes vidéos ?</h2>
            <p className="lead">Elle oriente l’accueil, les thèmes et les Shorts.</p>
            <div className="lang-grid">
              {LANGS.map((l, i) => (
                <button
                  key={l.code}
                  style={{ ['--i' as string]: i }}
                  className={`lang ${s.lang === l.code ? 'on' : ''}`}
                  onClick={() => saveSettings({ lang: l.code, region: l.region })}
                >
                  <span className="flag">{l.flag}</span>
                  {l.label}
                </button>
              ))}
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <h2>{quick ? `${currentProfile().name}, qu’est-ce qui t’intéresse ?` : 'Qu’est-ce qui t’intéresse ?'}</h2>
            <p className="lead">Sois précis : ton accueil et tes Shorts seront composés avec. Modifiable dans les paramètres.</p>
            <InterestPicker value={interests} onChange={setInterests} instant />
          </>
        )}

        {step === 3 && (
          <>
            <h2>Apparence</h2>
            <p className="lead">Tout se change plus tard dans Réglages › Apparence.</p>
            <div className="w-list">
              <Pick label="Thème" value={s.theme} set={(v) => saveSettings({ theme: v })} options={[['dark', 'Sombre'], ['oled', 'Noir pur'], ['light', 'Clair'], ['system', 'Auto']]} />
              <div className="pref col">
                <strong>Couleur principale</strong>
                <div className="swatches">
                  {ACCENTS.map((c) => (
                    <button key={c} className={s.accent === c ? 'on' : ''} style={{ background: c }} onClick={() => saveSettings({ accent: c })} aria-label={c} />
                  ))}
                </div>
              </div>
              <Pick label="Taille du texte" value={s.textScale} set={(v) => saveSettings({ textScale: v })} options={[[90, 'Petit'], [100, 'Normal'], [110, 'Grand']]} />
              <Pick label="Fond" value={s.background} set={(v) => saveSettings({ background: v })} options={[['halo', 'Halo'], ['plain', 'Uni'], ['gradient', 'Dégradé'], ['aurora', 'Aurore']]} />
              <Sw on={s.animations} set={(v) => saveSettings({ animations: v })} label="Animations" />
            </div>
          </>
        )}

        {step === 4 && (
          <>
            <h2>Lecture des vidéos</h2>
            <div className="w-list">
              <Pick label="Qualité préférée" value={s.quality} set={(v) => saveSettings({ quality: v })} options={[[480, '480p'], [720, '720p'], [1080, '1080p']]} />
              <Sw on={s.autoNext} set={(v) => saveSettings({ autoNext: v })} label="Vidéo suivante automatique" />
              <Sw on={s.captions} set={(v) => saveSettings({ captions: v })} label="Sous-titres" hint="Affichés quand ils existent" />
              <Sw on={s.miniPlayer !== false} set={(v) => saveSettings({ miniPlayer: v })} label="Mini-lecteur" hint="La vidéo continue en petit quand tu navigues" />
              <Sw on={s.sponsorBlock !== false} set={(v) => saveSettings({ sponsorBlock: v })} label="Sauter les sponsors" hint="Passages sponsorisés sautés automatiquement" />
              <Sw on={!!s.showDislikes} set={(v) => saveSettings({ showDislikes: v })} label="Voir les « Je n’aime pas »" />
              <Sw on={s.translateTitles} set={(v) => saveSettings({ translateTitles: v })} label="Traduire les titres en français" />
              <Pick label="Plein écran en paysage" value={s.rotateMode} set={(v) => saveSettings({ rotateMode: v })} options={[['button', 'Bouton'], ['auto', 'Auto'], ['off', 'Jamais']]} />
            </div>
          </>
        )}

        {step === 5 && (
          <>
            <h2>Shorts</h2>
            <div className="w-list">
              <Sw on={s.showShorts} set={(v) => saveSettings({ showShorts: v })} label="Afficher les Shorts" hint="Onglet et rangées sur l’accueil" />
              <Pick label="Côté des boutons" value={s.shortsSide} set={(v) => saveSettings({ shortsSide: v })} options={[['right', 'Droite'], ['left', 'Gauche']]} />
              <Sw on={s.shortsBackground} set={(v) => saveSettings({ shortsBackground: v })} label="Son en arrière-plan" hint="Sinon les Shorts se mettent en pause quand tu quittes l’appli" />
              <Sw on={!!s.shortsDoubleTap} set={(v) => saveSettings({ shortsDoubleTap: v })} label="Double toucher pour avancer / reculer" hint="Désactivé : un toucher met en pause" />
            </div>
          </>
        )}

        {step === 6 && (
          <>
            <h2>Ce que tu ne veux pas voir</h2>
            <div className="w-list">
              <Sw on={!!s.hideAI} set={(v) => saveSettings({ hideAI: v })} label="Vidéos faites par IA" />
              <Sw on={!!s.hideClickbait} set={(v) => saveSettings({ hideClickbait: v })} label="Putaclics" />
              <Sw on={!!s.hideHate} set={(v) => saveSettings({ hideHate: v })} label="Humiliation et haine" />
              <Sw on={!!s.hidePolitics} set={(v) => saveSettings({ hidePolitics: v })} label="Politique et propagande" />
              <Sw on={!!s.hideKids} set={(v) => saveSettings({ hideKids: v })} label="Vidéos pour enfants" />
              <Sw on={s.strictLang} set={(v) => saveSettings({ strictLang: v })} label="Seulement dans ma langue" />
            </div>
          </>
        )}

        {step === 7 && (
          <>
            <h2>Données et notifications</h2>
            <div className="w-list">
              <Sw on={s.dataSaver} set={(v) => saveSettings({ dataSaver: v })} label="Économie de données" hint="360p max, pas de préchargement" />
              <Sw on={s.notificationsOn} set={(v) => (saveSettings({ notificationsOn: v }), v && askPermission().catch(() => {}))} label="Notifications" hint="Nouvelles vidéos de tes abonnements" />
              <Pick label="Sauvegarde automatique" value={s.autoBackup} set={(v) => saveSettings({ autoBackup: v })} options={[['off', 'Non'], ['daily', 'Chaque jour'], ['weekly', 'Chaque semaine']]} />
              <Sw on={s.autoUpdate} set={(v) => saveSettings({ autoUpdate: v })} label="Me prévenir des mises à jour" />
            </div>
          </>
        )}

        {step === 8 && (
          <>
            <h2>Ton compte YouTube</h2>
            <p className="lead">Facultatif. Connecte-toi dans le navigateur intégré : tes J’aime, commentaires et abonnements vont sur ta chaîne.</p>
            <div className="w-list">
              <GoogleConnect />
            </div>
          </>
        )}

        {step === 9 && (
          <>
            <div className="welcome-logo">
              <svg viewBox="0 0 64 64" width="88" height="88" aria-hidden>
                <rect width="64" height="64" rx="18" fill="var(--accent)" />
                <path d="M20 33l8 8 16-18" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <h2>C’est prêt !</h2>
            <p className="lead">Tous ces choix se retrouvent dans Réglages, et tu peux relancer cet accueil depuis Réglages › Aide.</p>
          </>
        )}
      </div>

      <div className="welcome-nav">
        {at > 0 ? (
          <button className="btn ghost" onClick={() => go(at - 1)}>
            Retour
          </button>
        ) : (
          <span />
        )}
        {!last ? (
          <button className="btn big" onClick={() => go(at + 1)}>
            {step === 0 ? 'C’est parti' : 'Continuer'}
          </button>
        ) : (
          <button className="btn big" onClick={finish}>
            Découvrir mes vidéos
          </button>
        )}
      </div>
    </div>
  )
}

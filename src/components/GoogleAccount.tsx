import { DEVICE, isMac } from '../lib/nativeFetch'
import { copyText } from '../lib/toast'
import { useState } from 'react'
import { Icon } from './Icon'
import { Avatar } from './Layout'
import { addMyComment } from '../lib/myComments'
import { EmojiButton } from './EmojiPicker'
import { switchChannel, connect, connectWeb, disconnect, isConfigError, postComment, useAccount } from '../lib/google'

const SHA1 = '7E:F0:BC:13:B4:71:A0:EF:05:D1:AB:5D:90:40:7E:CD:16:73:6A:3D'

/** Connexion par le navigateur intégré (comme Chrome) : on se connecte à YouTube et à sa chaîne. */
export function GoogleConnect() {
  const acc = useAccount()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  if (acc && !acc.expired)
    return (
      <>
      <div className="pref">
        <span className="pref-chan">
          <Avatar src={acc.avatar} name={acc.name} size={44} />
          <span>
            <strong>{acc.name}</strong>
            <small>{acc.handle ? `${acc.handle} · ` : ''}Connecté · J’aime, commentaires et abonnements sur ta chaîne</small>
          </span>
        </span>
        <button className="btn ghost small" onClick={() => disconnect()}>
          Déconnecter
        </button>
      </div>
      {(acc.channels?.length ?? 0) > 1 && (
        <>
          <p className="muted small-hint">Ton compte a plusieurs chaînes. Tes J’aime, commentaires et abonnements partent avec :</p>
          <div className="interest-grid left topic-chips">
            {acc.channels!.map((c) => {
              const on = (c.pageId || '') === (acc.pageId || '')
              return (
                <button key={c.pageId || 'main'} className={`interest ${on ? 'on' : ''}`} onClick={() => !on && switchChannel(c)}>
                  {on && <Icon name="check" size={15} />}
                  {c.name}
                </button>
              )
            })}
          </div>
        </>
      )}
      </>
    )
  return (
    <>
      {acc?.expired && <p className="cloud-err">YouTube a fermé ta session ({acc.name}). Reconnecte-toi : tes J’aime en attente partiront tout seuls.</p>}
      <button
        className="btn big google-web"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          setErr('')
          try {
            await connectWeb()
            ;(await import('../lib/likes')).flushLikes()
          } catch (e) {
            setErr((e as Error).message)
          } finally {
            setBusy(false)
          }
        }}
      >
        <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden>
          <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
          <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
          <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
          <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
        </svg>
        {busy ? 'Connexion en cours…' : acc?.expired ? 'Se reconnecter' : 'Se connecter avec Google'}
      </button>
      <p className="muted small-hint">Une page de connexion Google s’ouvre dans un navigateur intégré. Ton mot de passe est tapé chez Google, jamais dans l’appli ; seule la session YouTube est gardée sur ton {DEVICE}.</p>
      {err && <p className="cloud-err">{err}</p>}
    </>
  )
}

/** Réglages : connexion du compte Google, et guide de configuration si Google refuse. */
export function GooglePane() {
  const acc = useAccount()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [guide, setGuide] = useState(false)
  const go = async () => {
    setBusy(true)
    setErr('')
    try {
      await connect()
    } catch (e) {
      if (isConfigError(e)) setGuide(true)
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <p className="muted small-text">
        Facultatif. Connecte ton compte pour que tes « J’aime », commentaires et abonnements soient publiés sur ta chaîne YouTube. Tout le reste fonctionne sans compte.
      </p>
      <GoogleConnect />
      {!acc && !isMac && (
        <details className="alt-login">
          <summary>Autre méthode (avancé) : identifiant Google Cloud</summary>
          <button className="btn ghost export-btn" disabled={busy} onClick={go}>
            <Icon name="user" size={18} /> {busy ? 'Connexion…' : 'Se connecter avec l’écran Google du téléphone'}
          </button>
          {err && <p className="cloud-err">{isConfigError(err ? new Error(err) : null) ? 'Google n’autorise pas encore cette appli : suis les étapes ci-dessous une seule fois.' : err}</p>}
          <button className="link" onClick={() => setGuide(!guide)}>
            {guide ? 'Masquer' : 'Première fois ? Autoriser l’appli auprès de Google (5 min)'}
          </button>
          {guide && (
            <ol className="guide">
              <p className="muted small-hint">
                <strong>C’est gratuit, sans carte bancaire.</strong> Si Google propose un « essai gratuit » ou demande un compte de facturation, ferme simplement ce message : il n’est pas nécessaire. L’API YouTube est gratuite (environ 200 J’aime ou commentaires par jour).
              </p>
              <li>
                Sur un ordinateur, ouvre <strong>console.cloud.google.com</strong> avec ton compte Gmail et crée un projet (nom au choix).
              </li>
              <li>
                « API et services » → « Bibliothèque » → active <strong>YouTube Data API v3</strong>.
              </li>
              <li>
                « Écran de consentement OAuth » : type <strong>Externe</strong>, nom de l’appli « Youfree », ton e-mail. Dans « Utilisateurs test », ajoute <strong>ton adresse Gmail</strong>.
              </li>
              <li>
                « Identifiants » → « Créer des identifiants » → <strong>ID client OAuth</strong> → type <strong>Android</strong> :
                <br />
                Nom du package : <code>app.youfree</code>
                <br />
                Empreinte SHA-1 : <code className="sha">{SHA1}</code>{' '}
                <button className="link" onClick={() => copyText(SHA1)}>
                  copier
                </button>
              </li>
              <li>Reviens ici et touche « Se connecter avec Google ». Google affiche un avertissement « appli non validée » : c’est normal, c’est ta propre appli → « Continuer ».</li>
            </ol>
          )}
        </details>
      )}
    </>
  )
}

/** Zone pour écrire un commentaire (si un compte est connecté). */
export function CommentBox({ videoId, onPosted }: { videoId: string; onPosted?: (text: string) => void }) {
  const acc = useAccount()
  const [text, setText] = useState('')
  const [state, setState] = useState<'' | 'send' | 'ok' | string>('')
  if (!acc) return <p className="muted small-text">Connecte ton compte Google dans les paramètres pour commenter.</p>
  return (
    <form
      className="comment-box"
      onSubmit={async (e) => {
        e.preventDefault()
        const t = text.trim()
        if (!t) return
        setState('send')
        try {
          await postComment(videoId, t)
          addMyComment(videoId, { text: t, at: Date.now() })
          setText('')
          setState('ok')
          onPosted?.(t)
        } catch (er) {
          setState((er as Error).message)
        }
      }}
    >
      <Avatar src={acc.avatar} name={acc.name} size={32} />
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Ajouter un commentaire…" enterKeyHint="send" />
      <EmojiButton onPick={(e) => setText((t) => t + e)} />
      <button className="icon-btn small on" disabled={!text.trim() || state === 'send'} aria-label="Publier">
        <Icon name="fwd" size={18} />
      </button>
      {state && state !== 'send' && <small className={state === 'ok' ? 'muted' : 'cloud-err'}>{state === 'ok' ? 'Commentaire publié ✓' : state}</small>}
    </form>
  )
}

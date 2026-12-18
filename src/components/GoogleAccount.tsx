import { useState } from 'react'
import { Icon } from './Icon'
import { Avatar } from './Layout'
import { connect, disconnect, isConfigError, postComment, useAccount } from '../lib/google'

const SHA1 = '7E:F0:BC:13:B4:71:A0:EF:05:D1:AB:5D:90:40:7E:CD:16:73:6A:3D'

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
        Facultatif. Connecte ton compte Gmail pour que tes « J’aime » et tes commentaires soient publiés sur YouTube. Tout le reste fonctionne sans compte.
      </p>
      {acc ? (
        <div className="pref">
          <span className="pref-chan">
            <Avatar src={acc.avatar} name={acc.name} size={40} />
            <span>
              <strong>{acc.name}</strong>
              <small>Connecté · J’aime et commentaires envoyés à YouTube</small>
            </span>
          </span>
          <button className="btn ghost small" onClick={() => disconnect()}>
            Déconnecter
          </button>
        </div>
      ) : (
        <button className="btn export-btn" disabled={busy} onClick={go}>
          <Icon name="user" size={18} /> {busy ? 'Connexion…' : 'Se connecter avec Google'}
        </button>
      )}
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
            « Écran de consentement OAuth » : type <strong>Externe</strong>, nom de l’appli « Youtmusic », ton e-mail. Dans « Utilisateurs test », ajoute <strong>ton adresse Gmail</strong>.
          </li>
          <li>
            « Identifiants » → « Créer des identifiants » → <strong>ID client OAuth</strong> → type <strong>Android</strong> :
            <br />
            Nom du package : <code>app.youfree</code>
            <br />
            Empreinte SHA-1 : <code className="sha">{SHA1}</code>{' '}
            <button className="link" onClick={() => navigator.clipboard?.writeText(SHA1)}>
              copier
            </button>
          </li>
          <li>Reviens ici et touche « Se connecter avec Google ». Google affiche un avertissement « appli non validée » : c’est normal, c’est ta propre appli → « Continuer ».</li>
        </ol>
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
      <button className="icon-btn small on" disabled={!text.trim() || state === 'send'} aria-label="Publier">
        <Icon name="fwd" size={18} />
      </button>
      {state && state !== 'send' && <small className={state === 'ok' ? 'muted' : 'cloud-err'}>{state === 'ok' ? 'Commentaire publié ✓' : state}</small>}
    </form>
  )
}

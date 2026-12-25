import { Component, type ReactNode } from 'react'
import { log } from '../lib/log'

/** Une page qui plante affiche un message et un bouton, au lieu de rendre toute l'appli blanche. */
export class Crash extends Component<{ children: ReactNode; at?: string }, { error: Error | null; at?: string }> {
  state = { error: null as Error | null, at: this.props.at }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  /** Changement de page : on repart de zéro. */
  static getDerivedStateFromProps(p: { at?: string }, s: { error: Error | null; at?: string }) {
    return p.at !== s.at ? { error: null, at: p.at } : null
  }
  componentDidCatch(e: Error) {
    log('erreur', `page : ${e?.message ?? e}`)
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="page">
        <div className="notice error">
          <strong>Cette page a rencontré un problème</strong>
          <p>{String(this.state.error?.message ?? this.state.error)}</p>
          <div className="row-btns">
            {/* Recharge complète : un morceau de l'appli non chargé (réseau coupé) ne se redemande pas autrement. */}
            <button className="btn" onClick={() => location.reload()}>
              Réessayer
            </button>
            <button className="btn ghost" onClick={() => ((location.hash = '#/'), this.setState({ error: null }))}>
              Accueil
            </button>
          </div>
        </div>
      </div>
    )
  }
}

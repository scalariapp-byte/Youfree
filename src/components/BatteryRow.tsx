import { useEffect, useState } from 'react'
import { Icon } from './Icon'
import { askBattery, batteryFree } from '../lib/background'

/** Beaucoup de téléphones (Xiaomi, Samsung, Huawei…) coupent les applis en arrière-plan : on demande l'exception. */
export function BatteryRow({ closable }: { closable?: boolean }) {
  const [free, setFree] = useState(true)
  const [gone, setGone] = useState(() => !!closable && localStorage.getItem('youfree:batteryAsk') === '0')
  useEffect(() => {
    const f = () => void batteryFree().then(setFree)
    f()
    document.addEventListener('visibilitychange', f)
    return () => document.removeEventListener('visibilitychange', f)
  }, [])
  if (free || gone) return null
  const hide = () => {
    setGone(true)
    try {
      localStorage.setItem('youfree:batteryAsk', '0')
    } catch {
      /* stockage plein */
    }
  }
  return (
    <div className="bat-row">
    <button className="pref" onClick={() => void askBattery()}>
      <span>
        Garder la musique quand l’appli est fermée
        <small>Autorise Youfree à continuer en arrière-plan : sans cela, certains téléphones coupent le son pour économiser la batterie.</small>
      </span>
      <Icon name="fwd" size={16} />
    </button>
      {closable && (
        <button className="icon-btn small" onClick={hide} aria-label="Ne plus proposer">
          <Icon name="close" size={16} />
        </button>
      )}
    </div>
  )
}

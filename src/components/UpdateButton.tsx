import { isMac } from '../lib/nativeFetch'
import { APK, installUpdate, useUpdate } from '../lib/update'

/** Sur Mac : tout se fait en un clic. Sur Android, ou si le remplacement a échoué : télécharge le fichier. */
export function UpdateButton({ label }: { label: string }) {
  const u = useUpdate()
  if (!isMac || u.failed)
    return (
      <a className="btn small" href={APK}>
        {isMac ? 'Télécharger' : label}
      </a>
    )
  return (
    <button className="btn small" disabled={!!u.step} onClick={installUpdate}>
      {u.step || label}
    </button>
  )
}

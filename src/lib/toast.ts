/** Petit message en bas de l'écran. */
export const toast = (detail: string) => void window.dispatchEvent(new CustomEvent('youfree:toast', { detail }))

/** Copie un texte et le dit ; l'échec (autorisation refusée) est dit aussi, au lieu de passer pour une réussite. */
export async function copyText(text: string, ok = 'Copié') {
  try {
    if (!navigator.clipboard) throw new Error('presse-papiers absent')
    await navigator.clipboard.writeText(text)
    toast(ok)
  } catch {
    // Ancienne méthode, acceptée par les WebView qui refusent la première.
    const t = document.createElement('textarea')
    t.value = text
    t.style.cssText = 'position:fixed;opacity:0'
    document.body.appendChild(t)
    t.select()
    let done = false
    try {
      done = document.execCommand('copy')
    } catch {
      /* refusé */
    }
    t.remove()
    toast(done ? ok : 'Copie refusée par le téléphone')
  }
}

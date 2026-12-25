import { useAccount } from './google'
import { useSettings, type LocalChannel } from './storage'

/** Ma chaîne : toujours celle du compte YouTube connecté ; sans compte, celle choisie à la main. */
export function useMyChannel(): LocalChannel | null {
  const acc = useAccount()
  const { myChannel } = useSettings()
  if (acc?.mode !== 'web') return myChannel ?? null
  return acc.channelId ? { id: acc.channelId, title: acc.name, thumbnail: acc.avatar } : null
}

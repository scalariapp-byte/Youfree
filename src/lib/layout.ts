import { saveSettings, useSettings, getSettings } from './storage'
import { isMac } from './nativeFetch'

/** Réseaux en plus, sur Mac : le vrai site, tel quel. Cachés tant qu'on ne les a pas choisis. */
export const MORE_NETS = [['x', 'X (Twitter)'], ['threads', 'Threads'], ['snapchat', 'Snapchat'], ['reddit', 'Reddit'], ['pinterest', 'Pinterest'], ['linkedin', 'LinkedIn'], ['twitch', 'Twitch'], ['discord', 'Discord'], ['whatsapp', 'WhatsApp']] as const

/** Zones personnalisables : chaque élément peut être déplacé (ordre) ou retiré (masqué). */
export const ZONES = {
  card: { label: 'Infos sous les vidéos', items: [['avatar', 'Photo de la chaîne'], ['channel', 'Nom de la chaîne'], ['views', 'Nombre de vues'], ['date', 'Date de sortie'], ['themes', 'Thèmes (films, séries, animés)']], fixed: true },
  shorts: { label: 'Boutons des Shorts', items: [['like', 'J’aime'], ['desc', 'Description (Infos)'], ['comments', 'Commentaires (Avis)'], ['more', 'Plus (⋮)']] },
  watch: {
    label: 'Boutons sous une vidéo',
    items: [['subscribe', 'S’abonner'], ['likes', 'Nombre de J’aime'], ['dislikes', 'Nombre de Je n’aime pas'], ['like', 'J’aime'], ['download', 'Télécharger'], ['later', 'Plus tard'], ['share', 'Partager'], ['ytsave', 'Enregistrer (YouTube)'], ['music', 'Quelle musique ?'], ['cast', 'Diffuser sur la TV']],
  },
  watchPage: { label: 'Page d’une vidéo', items: [['desc', 'Description'], ['comments', 'Commentaires'], ['side', 'Plus de cette chaîne']] },
  channel: {
    label: 'Page d’une chaîne',
    items: [['banner', 'Bannière'], ['desc', 'Description'], ['mine', 'Bouton « C’est ma chaîne »'], ['others', 'Rangée « Autres chaînes »'], ['rail', 'Colonne de mes abonnements']],
    fixed: true,
  },
  channelTabs: { label: 'Onglets d’une chaîne', items: [['videos', 'Vidéos'], ['shorts', 'Shorts'], ['channels', 'Chaînes']] },
  library: { label: 'Onglets de la Bibliothèque', items: [['mylist', 'Ma liste'], ['mine', 'Ma chaîne'], ['history', 'Historique'], ['playlists', 'Playlists'], ['shorts', 'Shorts vus'], ['later', 'Plus tard'], ['liked', 'J’aime'], ['saved', 'Enregistrés (réseaux)']] },
  music: { label: 'Page Musique', items: [['playlists', 'Mes playlists'], ['offline', 'Hors ligne'], ['discover', 'Découvertes']] },
  quick: {
    label: 'Réglages › L’essentiel',
    items: [['dark', 'Mode sombre'], ['oled', 'Noir pur (OLED)'], ['shorts', 'Afficher les Shorts'], ['translate', 'Traduire en français'], ['lang', 'Seulement ma langue'], ['ai', 'Masquer les vidéos IA'], ['bait', 'Masquer les putaclics'], ['hate', 'Masquer humiliation et haine'], ['politics', 'Masquer la politique'], ['kids', 'Masquer les vidéos pour enfants'], ['notifs', 'Notifications'], ['saver', 'Économie de données'], ['update', 'Mises à jour']],
  },
  search: { label: 'Raccourcis de la recherche', items: [['kind', 'Vidéos / Shorts / Tout'], ['exact', 'Mots exacts'], ['popular', 'Populaires'], ['recent', 'Récentes']] },
  nets: { label: 'Réseaux (en haut de l’accueil)', items: [['tiktok', 'TikTok'], ['instagram', 'Instagram'], ['facebook', 'Facebook'], ...(isMac ? MORE_NETS : [])] },
  tiktokBar: { label: 'TikTok : barre du bas', items: [['foryou', 'Pour toi'], ['explore', 'Explorer'], ['following', 'Suivis'], ['upload', 'Publier'], ['messages', 'Messages'], ['profile', 'Profil']] },
  instagramBar: { label: 'Instagram : barre du bas', items: [['home', 'Accueil'], ['messages', 'Messages'], ['reels', 'Reels'], ['search', 'Recherche'], ['profile', 'Profil']] },
  tiktok: {
    label: 'TikTok : boutons et contenus',
    items: [['like', 'J’aime'], ['comment', 'Commentaires'], ['favorite', 'Favoris'], ['share', 'Partager'], ['follow', 'Suivre'], ['desc', 'Description'], ['likes', 'Nombre de J’aime'], ['counts', 'Tous les nombres'], ['suggest', 'Comptes suggérés'], ['ads', 'Publicités'], ['shop', 'TikTok Shop'], ['live', 'LIVE'], ['drama', 'Mini-séries'], ['app', '« Ouvrir l’application »']],
    fixed: true,
  },
  instagram: {
    label: 'Instagram : boutons et contenus',
    items: [['like', 'J’aime'], ['likes', 'Nombre de J’aime'], ['comment', 'Commentaires'], ['share', 'Partager'], ['favorite', 'Enregistrer'], ['stories', 'Stories'], ['reels', 'Reels'], ['search', 'Recherche'], ['messages', 'Messages'], ['ads', 'Publicités'], ['shop', 'Boutique'], ['live', 'Directs'], ['app', '« Ouvrir l’application »']],
    fixed: true,
  },
  facebook: {
    label: 'Facebook : boutons et contenus',
    items: [['stories', 'Stories'], ['reels', 'Reels'], ['ads', 'Publicités'], ['shop', 'Marketplace'], ['live', 'Directs'], ['app', '« Télécharger l’appli »']],
    fixed: true,
  },
} as const satisfies Record<string, { label: string; items: readonly (readonly [string, string])[]; fixed?: boolean }>

export type Zone = keyof typeof ZONES
export interface ZoneState {
  order?: string[]
  hidden?: string[]
}

const legacyHidden = (zone: Zone): string[] => {
  // Nom, vues et date : cachés tant qu'on ne les demande pas.
  if (zone === 'card') return ['channel', 'views', 'date']
  // Pubs, boutique et directs : retirés d'office sur les réseaux.
  if (zone === 'tiktok' || zone === 'instagram' || zone === 'facebook') return ZONES[zone].items.map((i) => i[0] as string).filter((k) => ['ads', 'shop', 'live', 'drama', 'app'].includes(k))
  if (zone !== 'shorts') return []
  const sb = getSettings().shortsButtons as Record<string, boolean> | undefined
  if (!sb) return []
  const h = Object.keys(sb).filter((k) => sb[k] === false)
  return h.includes('details') ? [...h, 'desc', 'comments'] : h
}

export function arrange(zone: Zone, st: ZoneState | undefined) {
  let all = ZONES[zone].items.map((i) => i[0] as string)
  if (zone === 'nets') all = all.filter((k) => k !== getSettings().discreet?.net)
  const order = [...new Set((st?.order ?? []).filter((k) => all.includes(k))), ...all.filter((k) => !(st?.order ?? []).includes(k))]
  let hidden = st?.hidden ?? legacyHidden(zone)
  // Jamais proposé jusqu'ici : il n'apparaît pas tout seul.
  if (zone === 'nets') hidden = [...new Set([...hidden, ...MORE_NETS.map((n) => n[0] as string).filter((k) => all.includes(k) && !st?.order?.includes(k))])]
  // Le cœur seul, sans son nombre, tant qu'on n'a pas choisi autre chose.
  if ((zone === 'tiktok' || zone === 'instagram') && !st?.order?.includes('likes')) hidden = [...hidden, 'likes']
  return { order, hidden, keys: order.filter((k) => !hidden.includes(k)) }
}

/** Ordre et visibilité des éléments d'une zone. */
export function useZone(zone: Zone) {
  const { layout } = useSettings()
  const r = arrange(zone, layout?.[zone])
  return { ...r, has: (k: string) => r.keys.includes(k) }
}

export function saveZone(zone: Zone, st: ZoneState | null) {
  const layout = { ...(getSettings().layout ?? {}) }
  if (st) layout[zone] = st
  else delete layout[zone]
  saveSettings({ layout })
}

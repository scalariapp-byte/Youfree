<div align="center">

<img src="public/favicon.svg" width="96" alt="Logo de Youfree">

# Youfree

**YouTube sans pub, et ta musique dans la même appli.**

[Télécharger pour Android](https://github.com/scalariapp-byte/Youfree/releases/download/android-latest/youfree.apk) · [Télécharger pour Mac](https://github.com/scalariapp-byte/Youfree/releases/download/macos-latest/Ecrin-mac.dmg) · [Nouveautés](https://github.com/scalariapp-byte/Youfree/releases)

</div>

> Youfree s'est aussi appelé Écrin : le fichier Mac garde ce nom technique.

## Ce que ça fait

| | |
|---|---|
| **Vidéos** | Lecture sans pub, choix de la qualité, mini-lecteur, minuterie, passages sponsorisés sautés (SponsorBlock). |
| **Shorts** | Défilement vertical en plein écran, avec des boutons à placer où tu veux. |
| **Musique** | Lecture en arrière-plan, playlists, écoute hors ligne, paroles, import depuis Spotify et YouTube. |
| **Filtres** | Masque au choix les vidéos faites par IA, les titres putaclics, la politique ou les autres langues. |
| **Compte YouTube** (facultatif) | Abonnements, J'aime, « Plus tard » et playlists synchronisés, réponses aux commentaires. |
| **Réseaux** (facultatif) | TikTok, Instagram et Facebook ouverts dans l'appli, avec ton propre compte. |

L'appli marche sans compte. Le téléphone interroge YouTube lui-même : aucun serveur intermédiaire.

## Installer

**Android 7 ou plus** : télécharge [youfree.apk](https://github.com/scalariapp-byte/Youfree/releases/download/android-latest/youfree.apk), ouvre-le et autorise l'installation. L'appli signale les nouvelles versions.

**Mac (Apple Silicon et Intel)** :

1. Ouvre [Ecrin-mac.dmg](https://github.com/scalariapp-byte/Youfree/releases/download/macos-latest/Ecrin-mac.dmg) et glisse Youfree dans Applications.
2. Lance Youfree. macOS le bloque, car l'appli n'est pas signée par un compte développeur Apple : ferme le message.
3. Va dans **Réglages Système → Confidentialité et sécurité**, tout en bas, puis **Ouvrir quand même**.

## À savoir

- Youfree utilise l'accès interne de YouTube, qui n'est pas documenté. Une modification de leur côté peut casser une fonction jusqu'à la mise à jour suivante.
- Cet usage est contraire aux conditions d'utilisation de YouTube.
- Un problème de lecture ? **Réglages → Diagnostic** montre ce qui bloque.

## Développement

```bash
npm install
npm run dev                               # sur ordinateur, avec le proxy de développement
npm run build && npx cap sync android
cd android && ./gradlew assembleRelease   # JDK 21 et Android SDK
```

React 19, TypeScript, Vite, Capacitor et [youtubei.js](https://github.com/LuanRT/YouTube.js). Un navigateur ordinaire ne peut pas interroger youtube.com (CORS) : dans l'appli, les requêtes passent par la couche réseau du téléphone.

Chaque modification est compilée et publiée par GitHub Actions. La version Mac se trouve sur la branche [`macos`](https://github.com/scalariapp-byte/Youfree/tree/macos).

## Licence

Usage personnel gratuit, redistribution et usage commercial interdits sans autorisation : voir [LICENSE](LICENSE).

---

Fait par **MyBlackWhite** · [Site](https://scalariapp-byte.github.io/) · [Toutes les applis](https://scalariapp-byte.github.io/applis.html)

<p align="center">
<img src="public/favicon.svg" width="96" alt="Logo de Youfree">
</p>

<h1 align="center">Youfree</h1>

<p align="center">YouTube sans pub, et ta musique dans la même appli.</p>

<p align="center">
<a href="https://github.com/scalariapp-byte/Youfree/releases/download/android-latest/youfree.apk"><img src="docs/readme/bouton-android.svg" width="440" alt="Télécharger pour Android"></a>
</p>

<p align="center"><sub>Gratuit · Android 7 ou plus · Sans compte</sub></p>

<p align="center">
<a href="https://github.com/scalariapp-byte/Youfree/releases/download/macos-latest/Ecrin-mac.dmg"><img src="docs/readme/bouton-mac.svg" width="440" alt="Télécharger pour Mac"></a>
</p>

<p align="center"><sub>Apple Silicon et Intel</sub></p>

<p align="center">
<a href="https://discord.gg/JAg7dEp3c"><img src="docs/readme/bouton-discord.svg" width="440" alt="Rejoindre le Discord"></a>
</p>

<br>

<p align="center">
<img src="docs/readme/accueil.webp" width="820" alt="Musique, bienvenue et bibliothèque de Youfree">
</p>

<h3 align="center">Les vidéos, sans pub</h3>

<p align="center">Choix de la qualité, mini-lecteur, minuterie et passages sponsorisés sautés. Les Shorts aussi, en plein écran.</p>

<br>

<p align="center">
<img src="docs/readme/musique.webp" width="820" alt="Onglet Musique">
</p>

<h3 align="center">Ta musique</h3>

<p align="center">Lecture en arrière-plan, paroles et écoute hors ligne. Tes playlists s'importent depuis Spotify et YouTube.</p>

<br>

<p align="center">
<img src="docs/readme/reglages.webp" width="820" alt="Réglages et bibliothèque">
</p>

<h3 align="center">À ta façon</h3>

<p align="center">Masque les vidéos faites par IA, les titres putaclics ou la politique. Compte YouTube et réseaux sociaux : seulement si tu veux.</p>

## Installer

<p align="center">
<a href="https://github.com/scalariapp-byte/Youfree/releases/download/android-latest/youfree.apk"><img src="docs/readme/bouton-android.svg" width="440" alt="Télécharger pour Android"></a>
</p>

**Android 7 ou plus** : télécharge [youfree.apk](https://github.com/scalariapp-byte/Youfree/releases/download/android-latest/youfree.apk), ouvre-le et autorise l'installation. L'appli signale les nouvelles versions.


<p align="center">
<a href="https://github.com/scalariapp-byte/Youfree/releases/download/macos-latest/Ecrin-mac.dmg"><img src="docs/readme/bouton-mac.svg" width="440" alt="Télécharger pour Mac"></a>
</p>

**Mac (Apple Silicon et Intel)** :

1. Ouvre [Ecrin-mac.dmg](https://github.com/scalariapp-byte/Youfree/releases/download/macos-latest/Ecrin-mac.dmg) et glisse Youfree dans Applications.
2. Lance Youfree. macOS le bloque, car l'appli n'est pas signée par un compte développeur Apple : ferme le message.
3. Va dans **Réglages Système → Confidentialité et sécurité**, tout en bas, puis **Ouvrir quand même**.

## À savoir

- Youfree utilise l'accès interne de YouTube, qui n'est pas documenté. Une modification de leur côté peut casser une fonction jusqu'à la mise à jour suivante.
- Cet usage est contraire aux conditions d'utilisation de YouTube.
- Un problème de lecture ? **Réglages → Diagnostic** montre ce qui bloque.
- Youfree s'est aussi appelé Écrin : le fichier Mac garde ce nom technique.
- Le téléphone interroge YouTube lui-même : aucun serveur intermédiaire.

## En savoir plus

<details>
<summary><b>Toutes les fonctions</b></summary>
<br>

- **Vidéos** : Lecture sans pub, choix de la qualité, mini-lecteur, minuterie, passages sponsorisés sautés (SponsorBlock).
- **Shorts** : Défilement vertical en plein écran, avec des boutons à placer où tu veux.
- **Musique** : Lecture en arrière-plan, playlists, écoute hors ligne, paroles, import depuis Spotify et YouTube.
- **Filtres** : Masque au choix les vidéos faites par IA, les titres putaclics, la politique ou les autres langues.
- **Compte YouTube** (facultatif) : Abonnements, J'aime, « Plus tard » et playlists synchronisés, réponses aux commentaires.
- **Réseaux** (facultatif) : TikTok, Instagram et Facebook ouverts dans l'appli, avec ton propre compte.

</details>

<details>
<summary><b>Développement</b></summary>
<br>

```bash
npm install
npm run dev                               # sur ordinateur, avec le proxy de développement
npm run build && npx cap sync android
cd android && ./gradlew assembleRelease   # JDK 21 et Android SDK
```

React 19, TypeScript, Vite, Capacitor et [youtubei.js](https://github.com/LuanRT/YouTube.js). Un navigateur ordinaire ne peut pas interroger youtube.com (CORS) : dans l'appli, les requêtes passent par la couche réseau du téléphone.

Chaque modification est compilée et publiée par GitHub Actions. La version Mac se trouve sur la branche [`macos`](https://github.com/scalariapp-byte/Youfree/tree/macos).

</details>

## Licence

Usage personnel gratuit, redistribution et usage commercial interdits sans autorisation : voir [LICENSE](LICENSE).

Les visuels montrent des données d'exemple : voir les [crédits des photos](docs/readme/CREDITS.md).

---

<p align="center">
Fait par <b>MyBlackWhite</b> · <a href="https://scalariapp-byte.github.io/">Site</a> · <a href="https://scalariapp-byte.github.io/applis.html">Toutes les applis</a> · <a href="https://github.com/scalariapp-byte/Youfree/releases">Nouveautés</a>
</p>

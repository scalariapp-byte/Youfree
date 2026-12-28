# Vérifications locales

Avec Node 24, installer les dépendances avec `npm ci`, puis lancer `npm run dev` sur le port 5173. Utiliser Python 3 avec Playwright et Chromium. Chaque script démarre un contexte isolé et bloque les requêtes vers les services externes.

- `python tests/regression.py` vérifie le démarrage, la saisie, le cache et la restauration.
- `python tests/shorts.py` injecte un résultat fictif et simule des images indisponibles. Le test vérifie que consulter une grille ne compte pas comme un visionnage.
- `python tests/navigation.py` ouvre 15 routes sur trois largeurs. Les contrôles portent sur les erreurs JavaScript, les pages absentes et le débordement horizontal du document. Une erreur réseau affichée normalement est attendue.

Exécuter aussi `npm run build` et `npx cap sync android`. Sur appareil, vérifier séparément la lecture, les téléchargements, les notifications, le passage en arrière-plan et le retour depuis le plein écran.

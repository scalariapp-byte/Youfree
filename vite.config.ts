import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base './' : l'app fonctionne sur GitHub Pages, dans un sous-dossier ou dans l'app Android.
export default defineConfig({
  base: './',
  plugins: [
    react(),
    {
      // Appli compilée : seul son propre code et celui de YouTube peut s'exécuter ; une page injectée est bloquée.
      // « unsafe-eval » est exigé par la vérification anti-robot et le déchiffrement des adresses vidéo.
      name: 'csp',
      apply: 'build',
      transformIndexHtml: () => [
        {
          tag: 'meta',
          attrs: {
            'http-equiv': 'Content-Security-Policy',
            content: "script-src 'self' 'unsafe-eval' https://www.youtube.com https://s.ytimg.com; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'",
          },
          injectTo: 'head-prepend',
        },
      ],
    },
  ],
  server: {
    // Développement uniquement : relaie /__yt/<chemin> vers YouTube pour tester
    // le mode sans clé sur ordinateur (dans l'app Android, le téléphone fait la requête lui-même).
    proxy: {
      '/__yt': {
        target: 'https://www.youtube.com',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/__yt/, ''),
        headers: { origin: 'https://www.youtube.com', referer: 'https://www.youtube.com/' },
      },
    },
  },
})

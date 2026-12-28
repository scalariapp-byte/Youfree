"""Lancer avec python tests/regression.py après npm run dev (Playwright et Chromium requis)."""
from playwright.sync_api import sync_playwright
from shutil import which

url = 'http://localhost:5173/'
failures = []
def check(name, passed):
    print('OK' if passed else 'ECHEC', name, flush=True)
    if not passed:
        failures.append(name)

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which('chromium'))
    p = browser.new_page(viewport={'width': 390, 'height': 820})
    p.route('**/*', lambda r: r.continue_() if r.request.url.startswith(url) and '/__yt' not in r.request.url else r.abort())
    p.goto(url)
    p.evaluate("""() => {
      localStorage.setItem('youfree:settings',JSON.stringify({onboarded:true, tabs:null, sections:null, interests:42, accent:12}))
      localStorage.setItem('youfree:recentSearches', JSON.stringify([null,'test',12]))
    }""")
    p.reload()
    p.wait_for_timeout(900)
    check('démarrage avec préférences incomplètes', p.locator('.page.home').count() == 1)
    p.evaluate("localStorage.setItem('youfree:settings',JSON.stringify({onboarded:true}))")
    p.reload()
    p.wait_for_timeout(800)
    p.locator('.net-find, .search-fake').first.click()
    p.locator('.search input:visible').fill('te')
    p.wait_for_timeout(200)
    check('historique de recherche partiellement illisible', p.locator('.page.home').count() == 1)
    p.evaluate("localStorage.removeItem('youfree:recentSearches')")
    p.reload()
    p.wait_for_selector('.page.home')
    checks = p.evaluate("""async () => {
      const storage = await import('/src/lib/storage.ts')
      const cache = await import('/src/lib/useAsync.ts')
      const key = 'regression:result'
      let finish
      const old = cache.fetchCached(key, () => new Promise(resolve => finish = resolve))
      await Promise.resolve()
      cache.forget('regression:')
      const fresh = cache.fetchCached(key, async () => 'nouveau')
      finish('ancien')
      await Promise.all([old,fresh])
      const saved = JSON.parse(localStorage.getItem('youfree:cache:'+key))
      storage.importAll(JSON.stringify({settings:{textScale:9999,speed:-2},playlists:[{id:'p',tracks:[{id:'t'},{id:'t'}]}]}))
      const s = storage.getSettings()
      return {'cache après suppression et rechargement':saved?.data === 'nouveau',
        'taille du texte restaurée':s.textScale <= 200,
        'vitesse de lecture restaurée':s.speed > 0,
        'fusion des doublons':storage.getPlaylists()[0].tracks.length===1}
    }""")
    for name, result in checks.items():
        check(name, result)
    browser.close()
assert not failures, failures

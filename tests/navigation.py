"""Parcours sans réseau avec Chromium et Vite sur le port 5173."""
from playwright.sync_api import sync_playwright
from shutil import which

url = 'http://localhost:5173/'
routes = ['library','library?tab=history','library?tab=playlists','music','settings',
          'subscriptions','trending','films','search?q=voyage','diagnostic','settings?pane=look',
          'shorts','channel/test','artist/test','watch/test','']
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which('chromium'))
    p = browser.new_page()
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.route('**/*', lambda r: r.continue_() if r.request.url.startswith(url) and '/__yt' not in r.request.url else r.abort())
    p.add_init_script("""localStorage.setItem('youfree:settings',JSON.stringify({onboarded:true,theme:innerWidth===320?'light':'dark'}))""")
    for w in [390,320,1120]:
        p.set_viewport_size({'width':w,'height':844})
        p.goto(url)
        p.wait_for_selector('.page.home')
        for path in routes:
            p.goto(url+'#/'+path)
            p.wait_for_timeout(450)
            text = p.locator('main').inner_text()
            if 'Cette page a rencontré un problème' in text or not p.locator('main > *').count():
                errors.append((w,path,text[:120]))
            if p.evaluate('document.body.scrollWidth > innerWidth'):
                errors.append((w,path,'débordement'))
        print(w, len(routes), 'routes', errors)
    browser.close()
    assert not errors, errors

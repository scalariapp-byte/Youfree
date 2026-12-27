"""Test isolé du mode grille. Utiliser uniquement avec le serveur Vite local."""
from playwright.sync_api import sync_playwright
from shutil import which

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which('chromium'))
    p = browser.new_page(viewport={'width': 390, 'height': 820})
    url = 'http://localhost:5173/'
    attempts = []
    def route(r):
        u = r.request.url
        if u.split('?')[0] == url+'src/lib/youtube.ts' and '?original' not in u:
            r.fulfill(content_type='application/javascript', body="""
              export * from '/src/lib/youtube.ts?original'
              export async function searchPlus() {
                return {videos:[{id:'sample00001',title:'Un exemple',isShort:true,channelTitle:'Studio',channelId:'ch',thumbnail:'https://example.invalid/img',description:'',views:1}]}
              }
            """)
        elif u.startswith(url) and '/__yt' not in u:
            r.continue_()
        else:
            if 'sample00001/hqdefault' in u:
                attempts.append(u)
            r.abort()
    p.on('pageerror', lambda e: print(str(e)[:150]))
    p.route('**/*',route)
    p.add_init_script("localStorage.setItem('youfree:settings',JSON.stringify({onboarded:true,translateTitles:false}))")
    p.goto(url+'#/shorts?q=exemple')
    p.wait_for_selector('.shorts-results .short-card',timeout=15000)
    p.wait_for_timeout(2400)
    history = p.evaluate("JSON.parse(localStorage.getItem('youfree:shortsHistory') || '[]').length")
    print('Historique sans lecture', history, 'Tentatives miniature de secours', len(attempts))
    browser.close()
    assert history == 0 and len(attempts) == 1

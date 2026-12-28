// Ajouté aux pages de TikTok, Instagram et Facebook ouvertes dans l'appli : mise en page du téléphone,
// pubs, boutique et LIVE retirés, boutons masqués au choix. Ne lit ni mot de passe, ni cookie, ni message ; n'envoie rien.
// Les filtres de l'appli (putaclic, IA, haine, politique, enfants, sujets exclus) comparent sur place le texte des publications du fil.
(function () {
  if (window.__ecrinSet || window.top !== window) return
  var host = location.hostname
  var net = /(^|\.)tiktok\.com$/.test(host) ? 'tiktok' : /(^|\.)instagram\.com$/.test(host) ? 'instagram' : /(^|\.)facebook\.com$/.test(host) ? 'facebook' : ''
  if (!net) return
  var conf = window.__ecrinConf || {}
  var off = {}, picks = []
  // Sans compte : ce qui ne sert qu'avec un compte est retiré, et le cœur range la publication dans l'appli.
  var visitor = false, kept = {}, sent = []
  var studio = function () { return net === 'tiktok' && /^\/tiktokstudio/.test(location.pathname) }

  // Ce que chaque interrupteur masque.
  var RULES = {
    tiktok: {
      // Selon la présentation, l'icône est dans le bouton ou le contient.
      like: '[data-e2e="like-icon"],button:has([data-e2e="like-icon"]),button:has([data-e2e="browse-like-icon"])',
      comment: '[data-e2e="comment-icon"],button:has([data-e2e="comment-icon"]),button:has([data-e2e="browse-comment-icon"])',
      favorite: '[data-e2e="favorite-icon"],button:has([data-e2e="favorite-icon"]),button:has([data-e2e="undefined-icon"])',
      share: '[data-e2e="share-icon"],button:has([data-e2e="share-icon"]),button:has([data-e2e="browse-share-icon"]),[data-e2e="share-btn"]',
      follow: '[data-e2e="cinema-video-info-follow"],[data-e2e="feed-follow"],[data-e2e="browse-follow"]',
      desc: '[data-e2e="anchoring-description-layer"]',
      likes: '[data-e2e="like-count"],[data-e2e="browse-like-count"]',
      counts: '[data-e2e="like-count"],[data-e2e="comment-count"],[data-e2e="favorite-count"],[data-e2e="share-count"]',
      live: 'a[href*="/live"],[data-e2e="live-event"]',
      shop: 'a[href*="shop.tiktok.com"],[data-e2e="nav-shop"],[data-e2e*="shop"],[data-e2e*="product"]',
      drama: 'a[href*="/shortdrama"],[data-e2e="drama-tab"]',
      suggest: '[data-e2e="show-suggested-accounts"],[data-e2e="suggest-accounts"]',
      app: '[data-e2e="bottom-cta-container"],[data-e2e="fyp-launch-popup"],[data-e2e="fyp-popup-mask-host"],[data-e2e="user-popup-mask-host"],[data-e2e="open-titok-icon"],[data-e2e="middle-cta-container"],[data-e2e="get-app"]',
    },
    instagram: {
      like: 'svg[aria-label="J’aime"],svg[aria-label="J\'aime"],svg[aria-label="Like"]',
      comment: 'svg[aria-label="Commenter"],svg[aria-label="Comment"]',
      share: 'svg[aria-label="Partager"],svg[aria-label="Share"],svg[aria-label="Share Post"]',
      favorite: 'svg[aria-label="Enregistrer"],svg[aria-label="Save"]',
      stories: 'div[role="menu"]:has(a[href^="/stories/"]),div:has(> ul a[href^="/stories/"])',
      reels: 'a[href="/reels/"]', search: 'a[href="/explore/"]', messages: 'a[href^="/direct/"]', live: 'a[href*="/live/"]',
      shop: 'a[href*="/shop"]',
      app: 'a[href^="intent:"],a[href*="play.google.com/store/apps"]',
    },
    facebook: {
      stories: 'a[href*="/stories/"],[data-tracking-duration-id]:has([aria-label*="tory"])',
      reels: '[role="button"][aria-label*="Reels"],a[href*="/reel"]',
      shop: 'a[href*="/marketplace"],[role="button"][aria-label*="Marketplace"]',
      live: 'a[href*="/live"],a[href*="/watch/live"]',
      app: 'a[href^="intent:"],a[href*="play.google.com/store/apps"]',
    },
  }
  // L'icône est dans un bouton : c'est lui qui part, pas seulement le dessin.
  var BUTTON = { instagram: { like: 1, comment: 1, share: 1, favorite: 1 } }

  // Sans compte.
  var VISITOR = {
    tiktok: '[data-e2e="top-login-button"],[data-e2e="message-button"],[data-e2e="more-menu-icon"],button:has([data-e2e="more-menu-icon"]),[data-e2e="user-more"],[data-e2e="nav-messages"],[data-e2e="comment-count"],' + RULES.tiktok.comment,
    instagram: 'html:not([data-ecrin-in]) a[href*="/accounts/login"],html:not([data-ecrin-in]) a[href*="/accounts/signup"],html:not([data-ecrin-in]) a[href*="/accounts/emailsignup"],a[href^="/direct/"],a[href="/u/direct/"],html:not([data-ecrin-in]) header:has(a[href*="/accounts/"])',
    facebook: '',
  }
  var MORE = 'svg[aria-label="Plus"],svg[aria-label="Plus d’options"],svg[aria-label="Autres options"],svg[aria-label="More"],svg[aria-label="More options"]'

  // TikTok a deux présentations du fil. Celle-ci pose les boutons à côté de la vidéo, avec une largeur minimale
  // qui déborde d'un téléphone : la vidéo prend tout l'écran, les boutons passent dessus.
  var CARD = 'html:not([data-ecrin-studio]) article[data-e2e="recommend-list-item-container"]:not(:has([data-e2e="anchoring-ambient"]))'
  var ACTS = CARD + '>div>*:not([data-e2e="feed-video"]):not(:has([data-e2e="feed-video"]))'
  var SIDE =
    CARD + '{height:100vh!important;min-height:100vh!important;max-width:100vw!important;padding:0!important;margin:0!important;gap:0!important;align-items:stretch!important}' +
    CARD + '>div{position:relative!important;display:block!important;width:100vw!important;max-width:100vw!important;height:100%!important;margin:0!important}' +
    CARD + '>div>div:has([data-e2e="feed-video"]){position:static!important;width:100%!important;max-width:none!important;height:100%!important;max-height:none!important}' +
    CARD + ' [data-e2e="feed-video"]{position:absolute!important;inset:0!important;width:100vw!important;min-width:0!important;max-width:none!important;height:100%!important;min-height:0!important;max-height:none!important;border-radius:0!important;background:#000!important}' +
    CARD + ' [data-e2e="feed-video"] video{width:100%!important;height:100%!important;object-fit:contain!important}' +
    CARD + ' [data-e2e="feed-video"] div:has(>div>[data-e2e="multiline-text-content"]){max-width:calc(100vw - 92px)!important}' +
    ACTS + '{position:absolute!important;inset:auto 6px 84px auto!important;width:52px!important;margin:0!important;z-index:5;filter:drop-shadow(0 0 2px rgba(0,0,0,.75)) drop-shadow(0 1px 4px rgba(0,0,0,.5))}' +
    // Le doigt fait défiler : les flèches cacheraient les boutons.
    'html:not([data-ecrin-studio]) :is([data-e2e="feed-navigation-prev"],[data-e2e="feed-navigation-next"]){display:none!important}' +
    // L'autre présentation : boutons lisibles sur une image claire, barre de lecture qui tient en largeur.
    '[data-e2e="anchoring-engagement-vertical"]{filter:drop-shadow(0 0 2px rgba(0,0,0,.75)) drop-shadow(0 1px 4px rgba(0,0,0,.5))}' +
    '[data-e2e="anchoring-playback-time"]{display:none!important}' +
    '[data-e2e="anchoring-playback-chrome"] [data-e2e="cinema-playback-control-autoscroll"]{flex:0 1 auto!important;width:auto!important;min-width:0!important;max-width:118px!important;gap:6px!important;padding-inline:0!important}' +
    '[data-e2e="anchoring-playback-chrome"] [data-e2e="cinema-playback-control-autoscroll"]>label{font-size:11px!important;line-height:13px!important;white-space:normal!important;overflow:visible!important;width:72px!important;min-width:0!important;text-align:end}'

  var LAYOUT = {
    tiktok:
      '[data-ecrin="rail"]{display:none!important}' +
      '[data-ecrin="railbox"]{width:0!important;min-width:0!important;flex:0 0 0!important}' +
      'html:not([data-ecrin-studio]),html:not([data-ecrin-studio]) body{overflow-x:clip!important}' +
      'html,body{overscroll-behavior:none;-webkit-tap-highlight-color:transparent}' +
      'html:not([data-ecrin-studio]) main[id^="main-content"]{min-width:0!important;width:100vw!important;max-width:100vw!important;padding-inline:0!important;margin:0!important}' +
      'html:not([data-ecrin-studio]) main[id^="main-content"]>div{max-width:100vw!important}' +
      'body{padding-right:0!important}#app,#app>div{width:100%!important}' +
      '[data-e2e="anchoring-player-column"]{padding:0!important;width:100vw!important}' +
      'aside:has([data-e2e="comment-sidebar"]){position:fixed!important;inset:28% 0 0 0!important;width:100vw!important;z-index:60}' +
      'aside:has([data-e2e="comment-sidebar"])>div{width:100vw!important;height:100%!important}' +
      '[data-e2e="comment-sidebar"]{position:static!important;width:100vw!important;min-width:0!important;max-width:none!important;height:100%!important;margin:0!important;box-sizing:border-box!important;border-radius:18px 18px 0 0!important}' +
      '#column-list-container{padding:0!important;width:100vw!important;border-radius:0!important}' +
      '[data-e2e="feed-video"]:has(video[data-ecrin-fill]){overflow:hidden!important}' +
      '[data-e2e="recommend-list-item-container"]{width:100vw!important;max-width:100vw!important;padding:0!important}' +
      '[data-e2e="recommend-list-item-container"] section,[data-e2e="feed-video"]{border-radius:0!important}' +
      SIDE +
      '[data-e2e="anchoring-chrome-host"]{left:0!important;right:0!important;width:100vw!important}' +
      '[data-e2e="user-page"]{padding-inline:12px!important;box-sizing:border-box!important;width:100vw!important;max-width:100vw!important}' +
      // Vidéos d'un profil : trois par rangée, comme dans l'appli de TikTok (ses cases de 184 points débordaient).
      '[data-e2e="user-page"] [data-e2e="user-post-item-list"]{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:3px!important;width:100%!important;max-width:100%!important;min-width:0!important}' +
      '[data-e2e="user-page"] [data-e2e="user-post-item-list"]>*{width:auto!important;min-width:0!important;max-width:none!important}' +
      // Onglets d'un profil : ils glissent au doigt au lieu d'être coupés.
      '[data-e2e="user-page"] div:has(>[data-e2e="favorites-tab"]){overflow-x:auto!important;max-width:100%!important;scrollbar-width:none}' +
      '[data-e2e="user-page"] div:has(>[data-e2e="favorites-tab"])>*{flex-shrink:0!important}' +
      '.user-profile-header div:has(>div>[data-e2e="user-more"]){gap:8px 4px!important}' +
      '.user-profile-header *{max-width:100%;box-sizing:border-box}' +
      '.user-profile-header div{flex-wrap:wrap;justify-content:center;min-width:0}',
    // Une rangée d'Instagram est plus large que l'écran : la page glissait sur le côté.
    // Sa barre du bas est remplacée par celle de l'appli ; la place qu'elle prenait est rendue à la page.
    instagram: 'html{overflow-x:hidden!important}[data-ecrin="nav"]{display:none!important}html[data-ecrin-nav] *{--mobile-nav-height:0px!important}', facebook: '',
  }

  var sheet = document.createElement('style')
  var safe = function (s) { return typeof s === 'string' && s.length < 400 && !/[{}<>;@]/.test(s.replace(/ > /g, ' ')) }
  function css() {
    var out = LAYOUT[net], r = RULES[net]
    Object.keys(r).forEach(function (k) {
      if (!off[k] || (BUTTON[net] || {})[k]) return
      out += '\n' + r[k] + '{display:none!important}'
    })
    if (visitor && VISITOR[net]) out += '\n' + VISITOR[net] + '{display:none!important}'
    document.documentElement && document.documentElement.toggleAttribute('data-ecrin-in', /^\/(accounts|challenge|auth_platform)\//.test(location.pathname))
    // Une règle par choix : une adresse devenue fausse n'annule pas les autres.
    picks.forEach(function (p) { out += '\n' + p + '{display:none!important}' })
    out += '\n[data-ecrin="gone"],[data-ecrin-no]{display:none!important}[data-ecrin-kept] svg,[data-ecrin-kept] svg *{color:#fe2c55!important;fill:#fe2c55!important}[data-ecrin="blank"]{visibility:hidden!important}[data-ecrin="blank"] *{visibility:hidden!important}'
    if (sheet.textContent !== out) sheet.textContent = out
    if (!sheet.isConnected && document.documentElement) (document.head || document.documentElement).appendChild(sheet)
  }

  // ---------- Pubs
  var AD = /^(sponsoris[ée]|sponsored|publicit[ée]|contenu sponsoris[ée]|commandit[ée]|annonce|ad|promoted|(sponsoris[ée]|sponsored) +(pay[ée]e? par|paid for by|par|by) .*)$/i
  var clean = function (s) { return (s || '').replace(/[^\p{L} ]/gu, '').trim() }
  function hasAd(box) {
    if (box.querySelector('a[href*="/ads/about"],[aria-label="Sponsorisé"],[aria-label="Sponsored"]')) return true
    var w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT), n = 0
    for (var t; (t = w.nextNode()) && n < 40; n++) if (AD.test(clean(t.nodeValue))) return true
    return false
  }

  // ---------- Filtres de l'appli (les mots viennent de quality.ts et topics.ts)
  var rules = null
  function compile(f) {
    var re = function (s, i) { try { return s ? new RegExp(s, i) : null } catch (e) { return null } }
    f = f || {}
    rules = { words: (f.words || []).map(function (s) { return re(s, 'i') }).filter(Boolean), bait: re(f.bait, 'i'), topic: re(f.topic, ''), artist: re(f.artist, ''), names: f.names || [], ai: !!f.ai, lang: f.lang || '' }
    rules.any = !!(rules.words.length || rules.bait || rules.topic || rules.artist || rules.names.length)
  }
  var fold = function (s) { return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() }
  var norm = function (s) { return fold(s).replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/ß/g, 'ss').replace(/[^\p{L}\p{N}#+]+/gu, ' ').trim() }
  function baited(s) {
    var n = rules.bait.test(fold(s)) ? 2 : 0
    var w = s.match(/\p{L}{3,}/gu) || [], caps = w.filter(function (x) { return x.length >= 4 && x === x.toUpperCase() && /\p{Lu}/u.test(x) })
    if (w.length >= 3 && caps.length / w.length >= 0.5) n += 2
    else if (caps.length >= 2) n += 1
    if (/[!?]{3,}|!{2,}/.test(s)) n += 1
    return n + Math.min(2, (s.match(/[😱🤯😳😨🚨\u26A0💀😮\u203C\u2049]/gu) || []).length) >= 3
  }
  /** Vrai si un filtre de l'appli écarte ce texte. « who » : le nom du compte. */
  function unwanted(text, who) {
    if (!rules.any) return false
    var all = ' ' + fold(text + ' ' + who) + ' ', n = norm(text + ' ' + who)
    return rules.words.some(function (r) { return r.test(all) }) || !!(rules.bait && baited(text)) ||
      !!(rules.topic && rules.topic.test(' ' + n + ' ')) || !!(rules.artist && rules.artist.test(n)) ||
      (!!who && rules.names.indexOf(norm(who)) >= 0)
  }
  /** Fil d'accueil seulement : une page ouverte exprès (profil, publication, messages) n'est jamais filtrée. */
  var feed = function () { return /^\/(home(\.php)?\/?)?$/.test(location.pathname) }
  /** Reels : chaque vidéo est une case de la liste qui défile. Une case déjà à l'écran n'est pas retirée sous les yeux. */
  function reels() {
    if (!/^\/reels?\//.test(location.pathname)) return
    document.querySelectorAll('video').forEach(function (v) {
      var e = v
      while (e.parentElement && e.parentElement !== document.body && e.parentElement.clientHeight < innerHeight * 1.6 && e.parentElement.scrollHeight < innerHeight * 1.6) e = e.parentElement
      var r = e.getBoundingClientRect()
      if (e === v || e.getAttribute('data-ecrin') === 'blank' || r.top < innerHeight * 0.5 || e.querySelectorAll('video').length > 1) return
      if ((off.ads && hasAd(e)) || refused(e, true)) { e.setAttribute('data-ecrin', 'blank'); window.__ecrinCut = (window.__ecrinCut || 0) + 1 }
    })
  }
  // Instagram fixe la place de chaque Reel : la case retirée reste vide, on passe donc aussitôt à la suivante, dans le même sens.
  var rolls = new WeakMap(), settle = 0
  if (net === 'instagram') {
    window.addEventListener('scroll', function (ev) {
      var l = ev.target === document ? document.scrollingElement : ev.target
      if (!l || !/^\/reels?\//.test(location.pathname)) return
      var was = rolls.get(l), now = l.scrollTop
      if (!was) rolls.set(l, (was = { top: now, dir: 1 }))
      if (Math.abs(now - was.top) > 2) { was.dir = now > was.top ? 1 : -1; was.top = now }
      clearTimeout(settle)
      settle = setTimeout(function () {
        var b = document.querySelectorAll('[data-ecrin="blank"]')
        for (var i = 0; i < b.length; i++) {
          var r = b[i].getBoundingClientRect()
          if (r.height && Math.abs(r.top + r.height / 2 - innerHeight / 2) < r.height * 0.4) return l.scrollBy({ top: was.dir * r.height, behavior: 'smooth' })
        }
      }, 90)
    }, true)
    window.addEventListener('play', function (e) { if (e.target.closest && e.target.closest('[data-ecrin="blank"]')) e.target.pause() }, true)
  }
  /** Texte d'une publication, sans les petits mots des boutons. */
  function textOf(box) {
    var w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT), out = ''
    for (var t; (t = w.nextNode()) && out.length < 600;) if (t.nodeValue.trim().length >= 12 && !/^(STYLE|SCRIPT)$/.test(t.parentNode.nodeName)) out += t.nodeValue.trim() + ' '
    return out
  }
  /** Étiquette posée par Instagram ou Facebook sur une publication faite avec l'IA. */
  var AILABEL = /^(infos? (sur l.)?ia|ai info|contenu (g[ée]n[ée]r[ée] par l.)?ia|cr[ée][ée]e? (avec|par) l.ia|fait avec l.ia|made with ai|ai.generated( content)?)$/i
  function madeByAI(box) {
    var w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT)
    for (var t, n = 0; (t = w.nextNode()) && n < 60; n++) if (AILABEL.test(t.nodeValue.trim())) return true
    return false
  }
  function refused(box, reel) {
    if (!(rules.any || rules.ai) || !(reel || feed())) return false
    if (rules.ai && madeByAI(box)) return true
    var s = textOf(box)
    if (box.__ecrinText !== s || box.__ecrinRules !== rules) { box.__ecrinText = s; box.__ecrinRules = rules; box.__ecrinNo = !!s && unwanted(s, '') }
    return box.__ecrinNo
  }
  var OPENAPP = /^(ouvrir l.appli(cation)?|ouvrir (instagram|tiktok|facebook)|utiliser l.appli(cation)?|open app|use the app|t[ée]l[ée]charger l.appli(cation)?|t[ée]l[ée]chargez facebook pour android.*)$/i
  /** « Ouvrir l'appli » : la fenêtre qui le propose est fermée par sa croix, la bande qui le porte part en entier. */
  function noApp(b) {
    b.setAttribute('data-ecrin', 'gone')
    if (net === 'tiktok') return
    var box = b.closest('[role="dialog"],[aria-modal="true"]')
    if (box) {
      // Une fenêtre où l'on écrit (connexion, message) n'est jamais fermée.
      if (box.__ecrinShut || box.querySelector('input,textarea')) return
      box.__ecrinShut = true
      // La page peut s'afficher avant de répondre au toucher : quelques essais, tant que la fenêtre est là.
      var left = 3
      var shut = function () {
        if (!off.app || !box.isConnected || !box.getClientRects().length) return
        var x = null
        for (var e = box, i = 0; !x && e && e !== document.body && i < 8; e = e.parentElement, i++) x = e.querySelector('[aria-label="Fermer"],[aria-label="Close"]')
        if (!x) return
        // La croix ne répond pas : la fenêtre, avec son voile gris, est masquée.
        if (!left--) { (box.closest('.fixed-container') || box).setAttribute('data-ecrin', 'gone'); return }
        x = x.closest('button,[role="button"]') || x
        x.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
        setTimeout(shut, 700)
      }
      shut()
      return
    }
    var text = (b.textContent || '').trim(), top = null
    for (var e = b.parentElement; e && e !== document.body; e = e.parentElement) {
      if ((e.textContent || '').trim() !== text || e.getBoundingClientRect().height > 90) break
      top = e
    }
    if (top) top.setAttribute('data-ecrin', 'gone')
  }
  function sweep() {
    var i, l
    if (net === 'instagram' || net === 'facebook') {
      reels()
      l = document.querySelectorAll(net === 'instagram' ? 'article' : '[data-tracking-duration-id]')
      for (i = 0; i < l.length; i++) {
        // Le contenu d'une même case change pendant le défilement.
        var ad = (!!off.ads && hasAd(l[i])) || refused(l[i])
        if (ad) l[i].setAttribute('data-ecrin', 'gone')
        else if (l[i].getAttribute('data-ecrin') === 'gone') l[i].removeAttribute('data-ecrin')
      }
      if (off.app) {
        l = document.querySelectorAll('a,button,[role="button"]')
        for (i = 0; i < l.length; i++) if (OPENAPP.test((l[i].textContent || '').trim())) noApp(l[i])
      }
    }
    var b = BUTTON[net] || {}
    for (var k in b) {
      l = document.querySelectorAll(RULES[net][k])
      for (i = 0; i < l.length; i++) {
        var hit = l[i].closest('[role="button"],button,a')
        if (!hit) continue
        if (off[k]) hit.setAttribute('data-ecrin', 'gone')
        else if (hit.getAttribute('data-ecrin') === 'gone') hit.removeAttribute('data-ecrin')
      }
    }
    if (net === 'tiktok') { rail(); fit(); guest() }
    if (net === 'instagram') insta()
    paint()
  }
  var NUM = /^[\d\s.,\u202f\u00a0]+(k|m|md|mille)?$/i
  var one = function (s) { return [].map.call(document.querySelectorAll(s), function (v) { return v.closest('[role="button"],button,a') }).filter(Boolean) }
  function insta() {
    // Barre du bas du site : le bloc étroit, collé en bas, qui porte ses liens.
    var n = document.querySelector('a[href="/reels/"]'), bar = null
    for (var e = n; e && e !== document.body; e = e.parentElement) {
      var r = e.getBoundingClientRect()
      if (r.height > 80) break
      if (r.width >= innerWidth * 0.9 && r.height > 20 && r.bottom >= innerHeight - 4 && e.querySelector('a[href^="/explore"]')) bar = e
    }
    if (bar) { bar.setAttribute('data-ecrin', 'nav'); document.documentElement.setAttribute('data-ecrin-nav', '') }
    // Le cœur sans son nombre.
    if (off.likes) one(RULES.instagram.like + ',svg[aria-label="Je n’aime plus"],svg[aria-label="Unlike"]').forEach(function (b) {
      var l = [].slice.call(b.querySelectorAll('span,div')).concat(b.nextElementSibling || [], (b.parentElement && b.parentElement.nextElementSibling) || [])
      l.forEach(function (x) { if (!x.querySelector('svg') && NUM.test((x.textContent || '').trim())) x.setAttribute('data-ecrin-no', '') })
    })
    if (!visitor) return
    one(RULES.instagram.comment + ',' + MORE).forEach(function (b) {
      if (b.getBoundingClientRect().width < 120) b.setAttribute('data-ecrin-no', '')
    })
    // « Inscrivez-vous pour continuer », ouvert tout seul : fermé par sa croix.
    document.querySelectorAll('[role="dialog"]').forEach(function (d) {
      if (d.__ecrinShut || Date.now() - asked < 2500 || d.querySelector('input,textarea') || !d.querySelector('a[href*="/accounts/"]')) return
      var x = d.querySelector('[aria-label="Fermer"],[aria-label="Close"]')
      if (!x) return
      d.__ecrinShut = true
      ;(x.closest('button,[role="button"]') || x).click()
    })
  }

  // ---------- Garder une publication sans compte : elle est rangée dans l'appli, rien n'est envoyé au site.
  var HEART = { tiktok: RULES.tiktok.like + ',' + RULES.tiktok.favorite, instagram: RULES.instagram.like + ',' + RULES.instagram.favorite }
  function heart(t) {
    if (!t || !t.closest || !HEART[net]) return null
    if (net === 'tiktok') return t.closest(HEART.tiktok)
    var b = t.closest('[role="button"],button')
    return b && b.getBoundingClientRect().width < 120 && b.querySelector(HEART.instagram) ? b : null
  }
  /** La publication qui porte ce bouton. */
  function post(b) {
    var box, m, id
    if (net === 'tiktok') {
      box = b.closest('[data-e2e="recommend-list-item-container"]') || document
      m = location.pathname.match(/^\/@[\w.]+\/(video|photo)\/(\d+)/)
      var p = box.querySelector('[data-player-item-id]'), w = box.querySelector('[id^="xgwrapper-"]')
      id = m ? m[2] : (p && p.getAttribute('data-player-item-id')) || (w && (w.id.match(/(\d{15,})$/) || [])[1])
      return id ? { id: id, box: box, kind: (m ? m[1] === 'photo' : box.querySelector('[data-swiper-slide-index]')) ? 'photo' : 'video' } : null
    }
    box = b.closest('article')
    if (!box) for (box = b; box.parentElement && box.parentElement !== document.body && (box.clientHeight < innerHeight * 0.6 || !box.querySelector('video,img')); ) box = box.parentElement
    var a = box.querySelector('a[href*="/p/"],a[href*="/reel/"]')
    m = location.pathname.match(/^\/(?:reels?|p)\/([\w-]{5,})/) || (a && a.getAttribute('href').match(/\/(?:reel|p)\/([\w-]{5,})/))
    return m ? { id: m[1], box: box, kind: 'reel' } : null
  }
  /** Petite image : celle de la vidéo à l'écran, sinon son aperçu. */
  function picture(box) {
    var v = box.querySelector('video'), i = 0, best = null
    if (v && v.videoWidth) try {
      var c = document.createElement('canvas')
      c.width = 150
      c.height = Math.min(266, Math.round(150 * v.videoHeight / v.videoWidth))
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height)
      return c.toDataURL('image/jpeg', 0.55)
    } catch (e) { /* image protégée par le site */ }
    if (v && /^https:/.test(v.poster)) return v.poster
    var l = box.querySelectorAll('img')
    for (; i < l.length; i++) if (l[i].clientWidth > 100 && (!best || l[i].clientWidth > best.clientWidth)) best = l[i]
    return best && /^https:/.test(best.currentSrc || best.src) ? best.currentSrc || best.src : ''
  }
  window.addEventListener('click', function (e) {
    if (!visitor || picking) return
    var b = heart(e.target)
    if (!b) return
    // Sans compte, le site n'ouvrirait qu'une demande de connexion.
    e.preventDefault()
    e.stopImmediatePropagation()
    var p = post(b)
    if (!p) return
    var on = !kept[p.id], a = null, l = p.box.querySelectorAll('a[href^="/"]'), re = net === 'tiktok' ? /^\/@([\w.]+)/ : /^\/([\w.]+)\/(reels\/)?(\?|$)/
    for (var i = 0; !a && i < l.length; i++) { a = l[i].getAttribute('href').match(re); if (a && /^(reels?|explore|direct|accounts|p|u|popular)$/.test(a[1])) a = null }
    var d = net === 'tiktok' && p.box.querySelector('[data-e2e="video-desc"]')
    if (on) kept[p.id] = 1
    else delete kept[p.id]
    sent.push({ id: p.id, on: on, kind: p.kind, user: a ? a[1] : '', title: on ? (d ? d.textContent : textOf(p.box)).trim().slice(0, 160) : '', img: on ? picture(p.box) : '' })
    paint()
  }, true)
  /** Cœur plein sur ce qui est déjà gardé. */
  function paint() {
    if (!visitor || !HEART[net]) return
    var l = net === 'tiktok' ? document.querySelectorAll(HEART.tiktok) : one(HEART.instagram)
    for (var i = 0; i < l.length; i++) {
      var r = l[i].getBoundingClientRect()
      if (!r.width || r.bottom < 0 || r.top > innerHeight) { l[i].removeAttribute('data-ecrin-kept'); continue }
      var p = post(l[i])
      l[i].toggleAttribute('data-ecrin-kept', !!(p && kept[p.id]))
    }
  }

  // Sans compte, TikTok ouvre sa fenêtre de connexion par-dessus le fil : son propre bouton « Ignorer » est touché.
  // Elle reste quand on vient de toucher un bouton (J'aime, Suivre…) : c'est alors une vraie demande de connexion.
  var SKIP = /^(ignorer|passer|plus tard|pas maintenant|skip|not now|continu(er|e) (en tant qu.invit[ée]|as guest))$/i
  var asked = 0
  window.addEventListener('click', function (e) { if (e.isTrusted && e.target.closest && e.target.closest('button,a,[role="button"]')) asked = Date.now() }, true)
  function guest() {
    var m = document.querySelector('[data-e2e="login-modal"],#login-modal')
    if (!m) return
    if (m.__ecrinKeep === undefined) m.__ecrinKeep = Date.now() - asked < 3000
    // Date de naissance : la réponse appartient à la personne, rien n'est touché.
    if (/date de naissance|birthday|date of birth/i.test(m.textContent || '')) return
    if (m.__ecrinKeep || !m.getClientRects().length || (m.__ecrinTries || 0) >= 5) return
    var box = m.closest('[role="dialog"]') || m.parentElement || m, l = box.querySelectorAll('button,[role="button"],a,div,span,p'), b = null
    for (var i = 0; !b && i < l.length; i++) if (!l[i].children.length && SKIP.test((l[i].textContent || '').trim())) b = l[i]
    b = b || box.querySelector('[data-e2e="modal-close-inner-button"]')
    if (!b) return
    m.__ecrinTries = (m.__ecrinTries || 0) + 1
    ;(b.closest('button,[role="button"],a') || b).click()
    setTimeout(guest, 800)
  }
  /** Colonne J'aime, commentaires… plus loin que le bord : ramenée dans l'écran, quelle que soit la présentation. */
  function fit() {
    if (studio()) return
    var l = document.querySelectorAll('[data-e2e="like-icon"],[data-e2e="comment-icon"],[data-e2e="favorite-icon"],[data-e2e="share-icon"]')
    for (var i = 0; i < l.length; i++) {
      var r = l[i].getBoundingClientRect(), out = Math.ceil(r.right - innerWidth)
      if (!r.width || r.bottom < 0 || r.top > innerHeight || (out <= 0 && r.left >= 0)) continue
      // La colonne : le plus grand bloc étroit autour de l'icône.
      var col = l[i]
      while (col.parentElement && col.parentElement.getBoundingClientRect().width < innerWidth * 0.4) col = col.parentElement
      var c = col.getBoundingClientRect(), by = c.right > innerWidth ? innerWidth - 8 - c.right : c.left < 0 ? 8 - c.left : 0
      var was = col.__ecrinBy || 0
      // Un bloc entièrement hors de l'écran est la vidéo d'à côté, pas une colonne coupée.
      if (!by || c.left >= innerWidth || c.right <= 0 || Math.abs(was + by) > innerWidth * 0.5) continue
      col.__ecrinBy = was + by
      col.style.setProperty('translate', Math.round(was + by) + 'px')
    }
  }
  /** La colonne de gauche de TikTok : les mêmes boutons sont en bas, dans l'appli. */
  function rail() {
    document.documentElement.toggleAttribute('data-ecrin-studio', studio())
    if (studio()) {
      var m = document.querySelector('meta[name=viewport]')
      if (m && m.content !== 'width=600') m.content = 'width=600'
    }
    // TikTok la recrée en changeant de page, parfois en cases grises, parfois sous une fenêtre : on regarde à chaque fois
    // tout ce qui occupe le bord gauche, même recouvert.
    var from = [].slice.call(document.elementsFromPoint(8, innerHeight / 2)).concat([].slice.call(document.elementsFromPoint(8, 40)))
    var nav = document.querySelector('[data-e2e="nav-foryou"]')
    if (nav) from.push(nav)
    from.forEach(function (e) {
      var best = null
      for (; e && e !== document.body; e = e.parentElement) {
        if (e.hasAttribute('data-ecrin') || e.querySelector('video,main,input[type="password"]')) return
        var r = e.getBoundingClientRect()
        if (r.width > 20 && r.width <= 260 && r.left < 20 && r.left > -200 && r.height >= innerHeight * 0.8) {
          if (best) { best.setAttribute('data-ecrin', 'rail'); e.setAttribute('data-ecrin', 'railbox'); return }
          best = e
        } else if (best) break
      }
      if (best) best.setAttribute('data-ecrin', 'rail')
    })
    if (scrollX && !studio()) scrollTo(0, scrollY)
  }

  // TikTok signale lui-même ses pubs dans la liste des vidéos : elles sont retirées avant l'affichage.
  function keep(v) {
    if (!v || typeof v !== 'object') return true
    if (off.ads && (v.isAd === true || v.ad_info || v.adInfo)) return false
    if (off.live && (v.liveRoomInfo || v.liveRoom)) return false
    if (off.shop && Array.isArray(v.anchors) && v.anchors.some(function (a) { return a && (a.type === 33 || a.type === 35 || /shop\.tiktok|"product_id"|ecom/i.test(JSON.stringify(a))) })) return false
    return true
  }
  /** Filtres de l'appli sur une vidéo de TikTok, y compris son propre repérage des vidéos faites par IA. */
  function liked(v) {
    if (!v || typeof v !== 'object') return true
    if (rules.ai && (v.aigcLabelType || v.moderationAigcLabelType)) return false
    var a = v.author || {}
    return !unwanted(String(v.desc || ''), String(a.nickname || ''))
  }
  // Langue annoncée par TikTok ; « un » : inconnue.
  function mine(v) { return !v || !rules.lang || !v.textLanguage || v.textLanguage === 'un' || v.textLanguage === rules.lang }
  /** Le fil ne doit jamais être vide : s'il ne reste rien, la langue est relâchée d'abord, puis les filtres ; les pubs en dernier. */
  function sift(list, anyLang) {
    var a = list.filter(keep), b = a.filter(liked), c = anyLang ? b : b.filter(mine)
    return c.length ? c : b.length ? b : a.length ? a : list
  }
  if (net === 'tiktok' && window.fetch) {
    var real = window.fetch
    window.fetch = function (input) {
      var p = real.apply(this, arguments)
      var url = typeof input === 'string' ? input : (input && input.url) || String(input)
      if (!/\/api\/(recommend|preload|following|prefetch\/explore|explore)\/item_list/.test(url)) return p
      return p.then(function (r) {
        return r.clone().json().then(function (j) {
          if (!Array.isArray(j.itemList)) return r
          var left = sift(j.itemList, /\/following\//.test(url))
          if (left.length === j.itemList.length) return r
          window.__ecrinCut = (window.__ecrinCut || 0) + j.itemList.length - left.length
          j.itemList = left
          var n = new Response(JSON.stringify(j), { status: r.status, statusText: r.statusText, headers: r.headers })
          Object.defineProperty(n, 'url', { value: r.url })
          return n
        }, function () { return r })
      })
    }
  }

  /** Les premières vidéos sont écrites dans la page elle-même : nettoyées avant que TikTok ne les lise. */
  var seeded = net !== 'tiktok'
  function seed() {
    var e = !seeded && document.getElementById('__UNIVERSAL_DATA_FOR_REHYDRATION__')
    if (!e) return
    var j, cut = 0
    try { j = JSON.parse(e.textContent) } catch (x) { return } // pas encore reçu en entier
    seeded = true
    var walk = function (o, d) {
      if (!o || typeof o !== 'object' || d > 6) return
      for (var k in o) {
        var v = o[k]
        if (k === 'itemList' && Array.isArray(v)) {
          var left = sift(v, false)
          if (left.length < v.length) { cut += v.length - left.length; o[k] = left }
        } else walk(v, d + 1)
      }
    }
    walk(j.__DEFAULT_SCOPE__, 0)
    if (!cut) return
    window.__ecrinCut = (window.__ecrinCut || 0) + cut
    e.textContent = JSON.stringify(j)
  }

  // ---------- Retirer n'importe quel bouton en le touchant
  function path(el) {
    var t = el.closest('button,a,[role="button"],[role="link"],[role="tab"],[data-e2e]') || el
    var q = function (s) { return '"' + String(s).replace(/["\\]/g, '\\$&') + '"' }
    var one = function (e) {
      var tag = e.tagName.toLowerCase(), a
      if ((a = e.getAttribute('data-e2e'))) return '[data-e2e=' + q(a) + ']'
      var inner = e.querySelector('[data-e2e]')
      if (inner && tag === 'button') return tag + ':has([data-e2e=' + q(inner.getAttribute('data-e2e')) + '])'
      if ((a = e.getAttribute('aria-label')) && a.length < 40 && !/\d/.test(a)) return tag + '[aria-label=' + q(a) + ']'
      var svg = e.querySelector('svg[aria-label]')
      if (svg) return tag + ':has(svg[aria-label=' + q(svg.getAttribute('aria-label')) + '])'
      if (tag === 'a' && (a = e.getAttribute('href')) && /^\/[a-z_]*\/?$/i.test(a)) return 'a[href=' + q(a) + ']'
      return ''
    }
    var s = one(t)
    if (s && safe(s)) return { sel: s, el: t }
    // Rien pour le reconnaître : sa place dans la page.
    var parts = [], e = t
    while (e && e !== document.body && parts.length < 7) {
      var up = one(e)
      if (parts.length && up && safe(up)) { parts.unshift(up); break }
      parts.unshift(e.tagName.toLowerCase() + ':nth-child(' + (1 + [].indexOf.call(e.parentElement.children, e)) + ')')
      e = e.parentElement
    }
    return { sel: parts.join(' > '), el: t }
  }
  var picking = false, fresh = []
  function onPick(e) {
    if (!picking) return
    e.preventDefault()
    e.stopImmediatePropagation()
    if (e.type !== 'click' || !e.target || e.target === document.body) return
    var p = path(e.target), r = p.el.getBoundingClientRect()
    // Toute la page ou une vidéo entière : touché à côté d'un bouton.
    if (!safe(p.sel) || r.width * r.height > innerWidth * innerHeight * 0.45) return
    fresh.push({ sel: p.sel, name: clean(p.el.getAttribute('aria-label') || p.el.getAttribute('data-e2e') || p.el.textContent).slice(0, 40) })
    picks.push(p.sel)
    css()
  }
  ;['click', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend'].forEach(function (t) { window.addEventListener(t, onPick, { capture: true, passive: false }) })
  window.__ecrinPick = function (on) {
    picking = !!on
    var out = JSON.stringify(fresh)
    fresh = []
    return out
  }
  /** Bouton de la barre de l'appli : navigue sans recharger la page quand le site le permet. */
  window.__ecrinGo = function (what) {
    var e = net === 'instagram'
      ? what === 'profile' ? [].slice.call(document.querySelectorAll('[data-ecrin="nav"] a')).pop() : document.querySelector({ home: 'a[href="/"],a[href^="/?"]', reels: 'a[href="/reels/"]', search: 'a[href="/explore/"]', messages: 'a[href^="/direct/"],a[href="/u/direct/"]' }[what] || 'x-rien')
      : document.querySelector('[data-e2e="nav-' + what + '"]') || (what === 'messages' ? document.querySelector('a[href^="/messages"]') : null)
    e = e && (e.closest('a') || e.querySelector('a') || e)
    if (!e || studio()) return false
    asked = Date.now()
    e.click()
    return true
  }
  // Vidéo en hauteur presque au format de l'écran : elle le remplit (au plus 15 % rognés). Les autres restent entières.
  function fill(v) {
    if (net !== 'tiktok' || !v || v.tagName !== 'VIDEO' || !v.videoWidth || !v.closest('[data-e2e="feed-video"]')) return
    var a = v.videoWidth / v.videoHeight, b = innerWidth / innerHeight
    var k = Math.max(a, b) / Math.min(a, b), on = a < 0.8 && k <= 1.18
    // Agrandie sans toucher à la taille ni à la position que TikTok impose.
    v.toggleAttribute('data-ecrin-fill', on)
    v.style.scale = on ? k.toFixed(4) : ''
  }
  ;['loadedmetadata', 'playing'].forEach(function (k) { window.addEventListener(k, function (e) { fill(e.target) }, true) })
  /** La hauteur a changé (retour dans l'appli, barre du téléphone) : la vidéo regardée revient pile à sa place. */
  var last = null, still = 0
  function align() {
    var l = net === 'tiktok' && !studio() && roll()
    if (!l || !last || !last.isConnected) return
    var by = last.getBoundingClientRect().top - l.getBoundingClientRect().top
    if (Math.abs(by) > 2) l.scrollTo({ top: l.scrollTop + by, behavior: 'instant' })
  }
  window.addEventListener('scroll', function () {
    if (net !== 'tiktok') return
    clearTimeout(still)
    still = setTimeout(function () {
      var e = document.elementFromPoint(innerWidth / 2, innerHeight / 2)
      e = e && e.closest('[data-e2e="recommend-list-item-container"]')
      if (e) last = e
    }, 200)
  }, true)
  window.addEventListener('resize', function () {
    document.querySelectorAll('[data-e2e="feed-video"] video').forEach(fill)
    clearTimeout(still)
    setTimeout(align, 60)
    setTimeout(align, 400)
    soon()
  })

  // Glisser depuis le texte ou les boutons, posés par-dessus la liste, ne la fait pas défiler : on passe alors à la vidéo voulue.
  var finger = null
  function roll() {
    var e = document.querySelector('[data-e2e="recommend-list-item-container"]')
    while (e && getComputedStyle(e).scrollSnapType === 'none') e = e.parentElement
    return e
  }
  function onTouch(e) {
    var t = e.touches[0]
    finger = null
    if (net !== 'tiktok' || picking || e.touches.length !== 1 || !e.target.closest) return
    if (!e.target.closest('[data-e2e="recommend-list-item-container"],[data-e2e="anchoring-chrome-host"]') || e.target.closest('[data-e2e="anchoring-progress-bar"],[role="slider"],input')) return
    var l = roll()
    if (l) finger = { x: t.clientX, y: t.clientY, list: l, top: l.scrollTop }
  }
  function offTouch(e) {
    var f = finger, t = e.changedTouches[0]
    finger = null
    if (!f || !t) return
    var dy = t.clientY - f.y
    if (Math.abs(dy) < 60 || Math.abs(dy) < Math.abs(t.clientX - f.x) * 1.5) return
    setTimeout(function () {
      if (Math.abs(f.list.scrollTop - f.top) > 4) return
      var b = document.querySelector('[data-e2e="feed-navigation-' + (dy < 0 ? 'next' : 'prev') + '"]')
      if (b && !b.disabled) b.click()
    }, 120)
  }
  window.addEventListener('touchstart', onTouch, { capture: true, passive: true })
  window.addEventListener('touchend', offTouch, { capture: true, passive: true })
  window.addEventListener('touchcancel', function () { finger = null }, { capture: true, passive: true })

  // ---------- Diagnostic (demandé depuis l'appli) : la forme de la page, jamais son contenu.
  // Aucun nom, message, texte de publication ni adresse complète n'en sort.
  var KNOWN = /^(j.aime|je n.aime plus|like|unlike|commenter|commentaires?|comment|partager|share|enregistrer|save|fermer|close|menu|plus|more|options|autres options|more options|retour|back|suivre|follow|accueil|home|recherche|rechercher|search|reels|messages?|messenger|notifications|profil|profile|explorer|explore|nouvelle publication|cr[ée]er|envoyer|send|post|publier|volume|muet|son|audio|lecture|play|pause|emoji|stories|vid[ée]os?|watch|marketplace|groupes|ami\(?e?\)?s|friends|param[èe]tres|settings)$/i
  var PATHS = /^(foryou|explore|following|friends|messages|upload|tiktokstudio|live|video|photo|search|reels?|p|direct|inbox|accounts|login|stories|watch|notifications|marketplace|groups|bookmarks|challenge|checkpoint|consent)$/
  var broken = 0
  window.addEventListener('error', function (e) { if (e.message) broken++ })
  function nameOf(e) {
    var a = e.closest('[data-e2e]')
    if (a && a.contains(e) && a.getBoundingClientRect().width < innerWidth * 0.6) return a.getAttribute('data-e2e').slice(0, 40)
    var l = e.getAttribute('aria-label') || (e.querySelector('svg[aria-label]') || e).getAttribute('aria-label') || ''
    if (KNOWN.test(l.trim())) return l.trim()
    var r = e.getBoundingClientRect(), x = (r.left + r.right) / 2 / innerWidth, y = (r.top + r.bottom) / 2 / innerHeight
    var what = /^(INPUT|TEXTAREA)$/.test(e.tagName) || e.isContentEditable ? 'champ de texte' : e.tagName === 'A' ? 'lien' : 'bouton'
    return what + ' ' + (y < 0.33 ? 'en haut' : y > 0.66 ? 'en bas' : 'au milieu') + (x < 0.33 ? ' à gauche' : x > 0.66 ? ' à droite' : '')
  }
  function seen(e) {
    var r = e.getBoundingClientRect()
    if (r.width < 4 || r.height < 4 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) return null
    if (e.checkVisibility && !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return null
    return r
  }
  /** Rangée qui glisse sur le côté : y dépasser est normal. */
  function slides(e) {
    for (var p = e.parentElement; p && p !== document.body; p = p.parentElement)
      if (p.scrollWidth > p.clientWidth + 4 && /auto|scroll/.test(getComputedStyle(p).overflowX)) return true
    return false
  }
  function scan() {
    var W = innerWidth, H = innerHeight, i, r
    var out = { path: '/' + location.pathname.split('/').filter(Boolean).slice(0, 2).map(function (p) { return PATHS.test(p) ? p : p[0] === '@' ? '@…' : '…' }).join('/'), w: W, h: H, cut: [], under: [], over: [], bugs: broken }
    var add = function (l, v) { if (l.length < 6 && l.indexOf(v) < 0) l.push(v) }
    out.wide = getComputedStyle(document.documentElement).overflowX === 'hidden' ? 0 : Math.max(0, document.documentElement.scrollWidth - W)
    var all = document.querySelectorAll('[id*="captcha" i],[class*="captcha" i]')
    out.puzzle = [].some.call(all, function (e) { r = seen(e); return r && r.width > 150 && r.height > 100 })
    var dlg = [].filter.call(document.querySelectorAll('[role="dialog"],[aria-modal="true"]'), function (e) { r = seen(e); return r && r.width > W * 0.5 && r.height > 120 })
    out.dialog = !dlg.length ? '' : dlg.some(function (d) { return d.querySelector('input[type="password"],a[href*="/login"],[data-e2e="login-modal"],[data-e2e="channel-item"]') || /login/i.test(d.id + ' ' + (d.getAttribute('data-e2e') || '')) }) ? 'connexion' : dlg.some(function (d) { return d.querySelector('a[href^="intent:"],a[href*="play.google.com"]') }) ? 'appli' : 'autre'
    out.login = !!document.querySelector('input[type="password"]') || /^\/(accounts\/)?login/.test(location.pathname)
    out.fail = /[ée]prouvons des difficult|rencontrons des probl[èe]mes|une erreur (s.est produite|est survenue)|un probl[èe]me est survenu|something went wrong|page (isn.t|n.est pas) (available|disponible)|having trouble playing/i.test(document.body ? document.body.innerText.slice(0, 20000) : '')
    var hits = document.querySelectorAll('button,a[href],[role="button"],[role="tab"],input,textarea,[contenteditable="true"]')
    var n = 0
    for (i = 0; i < hits.length && n < 250; i++) {
      var e = hits[i]
      if (!(r = seen(e)) || r.width > W * 1.5) continue
      n++
      if ((r.right > W + 6 || r.left < -6) && !slides(e)) {
        // Lien dans un texte replié (« plus ») : coupé exprès.
        if (getComputedStyle(e).display === 'inline') continue
        add(out.cut, nameOf(e) + ' (' + Math.round(r.left) + '→' + Math.round(r.right) + ')'); continue }
      if (r.top < 0 || r.bottom > H) continue
      var top = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)
      if (top && !dlg.length && !out.puzzle && !e.contains(top) && !top.contains(e)) {
        // Autre chose est posé dessus : gênant seulement si ça se voit.
        var c = getComputedStyle(top), solid = /^(IMG|VIDEO|SVG|PATH|INPUT|TEXTAREA|BUTTON)$/i.test(top.tagName) || (c.backgroundColor !== 'rgba(0, 0, 0, 0)' && c.backgroundColor !== 'transparent')
        if (solid && !slides(e)) add(out.under, nameOf(e) + ' (sous : ' + ((top.closest('[data-e2e]') || top).getAttribute('data-e2e') || top.tagName.toLowerCase()).slice(0, 30) + ')')
      }
      if (/^(INPUT|TEXTAREA)$/.test(e.tagName) || e.isContentEditable) {
        var s = getComputedStyle(e), a = r.left + parseFloat(s.paddingLeft), b = r.right - parseFloat(s.paddingRight)
        for (var j = 0; j < hits.length; j++) {
          var o = hits[j], q
          if (o === e || !/^(BUTTON|A|DIV)$/.test(o.tagName) || o.contains(e) || e.contains(o) || !(q = seen(o))) continue
          if (Math.min(b, q.right) - Math.max(a, q.left) > 8 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 8) add(out.over, nameOf(o))
        }
      }
    }
    out.hits = n
    var vs = [].filter.call(document.querySelectorAll('video'), function (v) { r = seen(v); return r && r.height > H * 0.3 })
    out.videos = vs.length
    out.dead = vs.filter(function (v) { return v.error }).length
    out.wait = vs.length > 0 && !vs.some(function (v) { return v.readyState > 1 })
    // Vidéo en hauteur entourée de bandes.
    out.band = vs.reduce(function (m, v) {
      if (!v.videoWidth || v.videoWidth >= v.videoHeight * 0.8) return m
      r = v.getBoundingClientRect()
      return r.width < W * 0.95 && r.height > H * 0.5 ? Math.max(m, Math.round(W - r.width)) : m
    }, 0)
    var im = [].filter.call(document.images, function (e) { return seen(e) && e.complete && e.currentSrc })
    out.images = im.length
    out.lost = im.filter(function (e) { return !e.naturalWidth }).length
    var left = function (k) { return off[k] && RULES[net][k] ? [].filter.call(document.querySelectorAll(RULES[net][k]), function (e) { return seen(e) }).length : 0 }
    out.left = Object.keys(off).filter(left)
    if (off.ads && net !== 'tiktok' && [].some.call(document.querySelectorAll(net === 'instagram' ? 'article' : '[data-tracking-duration-id]'), function (e) { return seen(e) && hasAd(e) })) out.left.push('ads')
    var has = function (k) { return RULES[net][k] && [].some.call(document.querySelectorAll(RULES[net][k]), function (e) { return e.getClientRects().length }) }
    out.acts = ['like', 'comment', 'share'].filter(function (k) { return !off[k] && has(k) })
    out.empty = !dlg.length && !vs.length && im.length < 2 && (document.body ? document.body.innerText.trim().length : 0) < 40
    // Pièces de TikTok présentes à l'écran : des noms fixes de son code, les mêmes pour tout le monde.
    out.parts = []
    ;[].forEach.call(document.querySelectorAll('[data-e2e]'), function (e) {
      var k = e.getAttribute('data-e2e')
      if (out.parts.length < 45 && /^[a-z][a-z-]{2,40}$/.test(k) && out.parts.indexOf(k) < 0 && seen(e)) out.parts.push(k)
    })
    var t = performance.getEntriesByType('navigation')[0]
    out.ms = t ? Math.round(t.domContentLoadedEventEnd) : 0
    return out
  }
  window.__ecrinScan = function (what) {
    if (what === 'at') return location.pathname
    if (what === 'kept') return JSON.stringify(sent.splice(0))
    if (what === 'comment') {
      var l = document.querySelectorAll(RULES[net].comment || 'x-rien')
      for (var i = 0; i < l.length; i++) {
        var r = seen(l[i])
        if (!r || r.top < 0 || r.bottom > innerHeight) continue
        ;(l[i].closest('button,[role="button"],a') || l[i].querySelector('button,[role="button"]') || l[i]).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
        return 'true'
      }
      return 'false'
    }
    try { return JSON.stringify(scan()) } catch (e) { return JSON.stringify({ error: String(e && e.message).slice(0, 120) }) }
  }

  var slept = null
  // Page cachée (préparée à l'avance, autre réseau, autre appli) : aucune vidéo ne démarre dans le dos de l'utilisateur.
  var asleep = false
  var hush = function (e) {
    if (!(asleep || document.hidden) || !e.target.pause) return
    if (window.__ecrinSeen && e.type === 'play') slept = e.target
    e.target.pause()
  }
  window.addEventListener('play', hush, true)
  window.addEventListener('playing', hush, true)
  window.__ecrinQuiet = function () {
    asleep = true
    document.querySelectorAll('video,audio').forEach(function (m) {
      if (!m.paused) slept = m
      m.pause()
    })
  }
  /** Site remontré : la vidéo en cours repart ; page préparée à l'avance : la première démarre. */
  window.__ecrinWake = function () {
    asleep = false
    soon()
    setTimeout(align, 80)
    setTimeout(align, 600)
    var first = slept === null && net === 'tiktok' && !window.__ecrinSeen
    window.__ecrinSeen = 1
    var m = slept && slept.isConnected ? slept : first ? document.querySelector('[data-e2e="feed-video"] video') : null
    slept = null
    if (m && m.paused) setTimeout(function () { if (m.isConnected && m.paused && !document.hidden) m.play().catch(function () {}) }, 250)
  }
  window.__ecrinSet = function (c) {
    conf = c || {}
    off = {}
    ;(conf.off || []).forEach(function (k) { off[k] = 1 })
    picks = (conf.picks || []).filter(safe)
    compile(conf.filters)
    visitor = !!conf.guest
    kept = {}
    ;(conf.kept || []).forEach(function (k) { kept[k] = 1 })
    // Pas encore lus par l'appli.
    sent.forEach(function (o) { if (o.on) kept[o.id] = 1; else delete kept[o.id] })
    document.querySelectorAll('[data-ecrin-no]').forEach(function (e) { e.removeAttribute('data-ecrin-no') })
    css()
    if (document.body) sweep()
  }
  window.__ecrinSet(conf)
  var due = 0
  var soon = function () {
    if (due) return
    due = setTimeout(function () { due = 0; css(); sweep() }, 150)
  }
  var start = function () {
    new MutationObserver(function () { seed(); soon() }).observe(document.documentElement, { childList: true, subtree: true })
    seed()
    soon()
  }
  if (document.documentElement) start()
  else document.addEventListener('readystatechange', start, { once: true })
})()

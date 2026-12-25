// Lit la liste affichée par open.spotify.com en la faisant défiler. Appelé toutes les 0,4 s ; renvoie l'avancement.
function vidzikRead(what, want) {
  // La page demandée n'est pas encore là : ne pas relire la précédente.
  if (want && location.pathname.slice(-want.length) !== want) return { wait: true }
  var S = window.__vz
  if (!S || S.what !== what || S.path !== location.pathname) S = window.__vz = { what: what, path: location.pathname, rows: {}, name: '', total: 0, count: 0, still: 0, ticks: 0, done: false }
  if (S.done) return S.out
  S.ticks++
  var scroller = function (el) {
    for (; el; el = el.parentElement) if (el.scrollHeight > el.clientHeight + 40 && /auto|scroll|overlay/.test(getComputedStyle(el).overflowY)) return el
    return document.scrollingElement
  }
  var finish = function (out) { S.done = true; out.done = true; S.out = out; return out }
  var grids = [].slice.call(document.querySelectorAll('[role=grid]'))
  if (what === 'library') {
    // Bibliothèque : le nom de chaque ligne porte l'adresse de la playlist (« spotify:playlist:… »).
    var side = document.querySelector('#Desktop_LeftSidebar_Id, nav') || document.body
    var html = side.outerHTML, m, re = /(?:spotify:|\/)playlist[:/]([A-Za-z0-9]{22})/g, before = Object.keys(S.rows).length
    if (/collection[:/]tracks|spotify:user:[^"\s]+:collection/.test(html)) S.rows['collection/tracks'] = 1
    while ((m = re.exec(html))) S.rows['playlist/' + m[1]] = 1
    var n = Object.keys(S.rows).length
    S.still = n > before ? 0 : S.still + 1
    var g = side.querySelector('[role=grid] [role=row], [role=listitem], li')
    if (g) { var c = scroller(g); if (c && side.contains(c)) c.scrollTop += c.clientHeight * 0.8 }
    return (n && S.still > 6) || S.ticks > 40 ? finish({ paths: Object.keys(S.rows) }) : { count: 0, done: false }
  }
  // Grille des titres : celle dont les lignes mènent à un titre (les recommandations en bas de page sont une autre grille).
  var grid = grids.filter(function (x) { return x.querySelector('[role=row] a[href*="/track/"]') })[0]
  if (!grid) return S.ticks > 45 ? finish({ name: '', tracks: [] }) : { count: 0, done: false }
  S.name = grid.getAttribute('aria-label') || S.name || (document.title || '').split(/ [-–|] /)[0]
  S.total = Math.max(0, (Number(grid.getAttribute('aria-rowcount')) || 1) - 1)
  var rows = [].slice.call(grid.querySelectorAll('[role=row]')), last = null, had = S.count
  rows.forEach(function (r) {
    var i = Number(r.getAttribute('aria-rowindex')), a = r.querySelector('a[href*="/track/"]')
    if (!i || !a) return
    last = r
    if (S.rows[i]) return
    var artists = [].slice.call(r.querySelectorAll('a[href*="/artist/"]')).map(function (x) { return x.textContent.trim() })
    var time = (r.innerText.match(/(?:\d+:)?\d{1,2}:\d{2}/g) || ['']).pop()
    S.rows[i] = [a.textContent.trim(), artists.filter(function (x, k) { return x && artists.indexOf(x) === k }).join(', '), time]
  })
  S.count = Object.keys(S.rows).length
  S.still = S.count > had ? 0 : S.still + 1
  var end = S.total ? S.count >= S.total : S.still > 12
  // Un titre retiré de Spotify n'a pas de lien : le compte n'est jamais atteint, on s'arrête quand plus rien ne vient.
  if (end || S.still > 25) return finish({ name: S.name, path: S.path, total: S.total, tracks: Object.keys(S.rows).map(Number).sort(function (x, y) { return x - y }).map(function (k) { return S.rows[k] }) })
  var box = scroller(grid)
  if (box) {
    // Bout de page atteint alors qu'il manque des titres : on repart du haut.
    if (S.still > 8 && box.scrollTop + box.clientHeight >= box.scrollHeight - 5) box.scrollTop = 0
    else box.scrollTop += box.clientHeight * 0.8
  }
  return { name: S.name, count: S.count, total: S.total, done: false }
}

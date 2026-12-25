// Lit ce que tiktok.com affiche à son propriétaire : qui est connecté, puis son profil et ses vidéos.
// Ni cookie, ni jeton, ni mot de passe. Appelé plusieurs fois ; la page garde l'avancement entre deux appels.
function ecrinTik(what) {
  var str = function (x) { return typeof x === 'string' ? x : typeof x === 'number' ? String(x) : '' }
  var url = function (x) { return Array.isArray(x) ? str(x[0]) : str(x) }
  var scope = {}
  try { scope = JSON.parse(document.getElementById('__UNIVERSAL_DATA_FOR_REHYDRATION__').textContent).__DEFAULT_SCOPE__ || {} } catch (e) { /* autre présentation de page */ }
  if (what === 'who') {
    var u = (scope['webapp.app-context'] || {}).user || {}
    var id = str(u.uniqueId)
    if (!id) {
      var nav = document.querySelector('a[data-e2e="nav-profile"][href*="/@"], [data-e2e="profile-icon"] a[href*="/@"], a[data-e2e="profile-icon"][href*="/@"]')
      var m = nav && /\/@([\w.]+)/.exec(nav.getAttribute('href'))
      id = m ? m[1] : ''
    }
    return { done: !!id, id: id, name: str(u.nickName), avatar: url(u.avatarUri) }
  }
  // Profil : la page doit bien être celle demandée.
  var here = /^\/@([\w.]+)/.exec(location.pathname)
  if (!here || here[1].toLowerCase() !== what.toLowerCase()) return { wait: true }
  var S = window.__ecrin = window.__ecrin || { seen: {}, list: [], still: 0, t: 0 }
  var before = S.list.length
  var links = document.querySelectorAll('a[href*="/@"]')
  for (var i = 0; i < links.length; i++) {
    var a = links[i], k = /\/@([\w.]+)\/(video|photo)\/(\d{8,25})/.exec(a.getAttribute('href') || '')
    if (!k || k[1].toLowerCase() !== what.toLowerCase()) continue
    var img = a.querySelector('img'), v = a.querySelector('[data-e2e="video-views"]')
    var old = S.seen[k[3]]
    if (!old) S.list.push(old = S.seen[k[3]] = { id: k[3], photo: k[2] === 'photo', title: '', cover: '', views: '' })
    // Le titre et l'image arrivent parfois après le lien.
    if (img && !old.cover && /^https:/.test(img.src)) old.cover = img.src
    if (!old.title) old.title = str((img && img.alt) || a.title || '')
    if (v && !old.views) old.views = str(v.textContent).trim()
  }
  S.t++
  S.still = S.list.length > before ? 0 : S.still + 1
  window.scrollTo(0, document.documentElement.scrollHeight)
  var info = (scope['webapp.user-detail'] || {}).userInfo || {}
  var p = info.user || {}, n = info.stats || info.statsV2 || {}
  var text = function (e) { var x = document.querySelector('[data-e2e="' + e + '"]'); return x ? str(x.textContent).trim() : '' }
  var face = document.querySelector('[data-e2e="user-avatar"] img')
  return {
    done: S.list.length >= 200 || (S.list.length ? S.still > 7 : S.t > 25), count: S.list.length,
    id: str(p.uniqueId) || here[1], name: str(p.nickname) || text('user-subtitle'), avatar: str(p.avatarMedium || p.avatarLarger || p.avatarThumb) || (face ? face.src : ''), bio: str(p.signature) || text('user-bio'),
    followers: str(n.followerCount) || text('followers-count'), following: str(n.followingCount) || text('following-count'), likes: str(n.heartCount) || text('likes-count'),
    total: str(n.videoCount), videos: S.list,
  }
}

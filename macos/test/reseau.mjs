// Essais qui ont besoin d'internet, à lancer à la main (YouTube refuse souvent les serveurs de GitHub).
// ECRIN_RESEAU=lecture|telecharger|integre|sites|comptes|musique ; plusieurs parties peuvent tourner en même temps, chacune avec son ECRIN_PORT.
import fs from 'node:fs'
export default async function ({ js, cdp, check, wait, port }) {
  const until = async (expr, s = 30) => {
    for (const end = Date.now() + s * 1000; Date.now() < end; await wait(400)) {
      const v = await js(`try{return ${expr}}catch{return null}`)
      if (v) return v
    }
    return null
  }
  const shot = async (name) => {
    if (!process.env.ECRIN_IMAGES) return
    const r = await Promise.race([cdp('Page.captureScreenshot', { format: 'jpeg', quality: 70 }), wait(6000)])
    if (r?.data) fs.writeFileSync(`${process.env.ECRIN_IMAGES}/${name}.jpg`, Buffer.from(r.data, 'base64'))
  }
  const open = async (hash, set = {}) => {
    await js(`localStorage.setItem("youfree:settings",JSON.stringify({...JSON.parse(localStorage.getItem("youfree:settings")||"{}"),onboarded:true,...${JSON.stringify(set)}}));location.hash=${JSON.stringify(hash)};setTimeout(()=>location.reload(),50)`)
    await wait(2500)
  }
  const click = (sel, re) => until(`(()=>{const b=[...document.querySelectorAll(${JSON.stringify(sel)})].find(b=>${re}.test(b.innerText+(b.ariaLabel||'')));if(b)b.click();return b&&b.innerText.slice(0,60)+' '})()`, 25)
  const ID = 'aqz-KE-bpKQ'
  const COURTE = 'jNQXAC9IVRw'
  const parts = {
    async lecture() {
      const h = JSON.parse((await js('return (await Capacitor.Plugins.CapacitorHttp.request({url:"https://postman-echo.com/get",headers:{Cookie:"a=1",Origin:"https://www.youtube.com",Referer:"https://www.youtube.com/","User-Agent":"essai"}})).data')) || '{}').headers ?? {}
      check('en-têtes HTTP', h.cookie === 'a=1' && h.origin === 'https://www.youtube.com' && h['user-agent'] === 'essai' && !JSON.stringify(h).includes('x-ecrin'))
      await open(`#/watch/${ID}`)
      const t = await until('(()=>{const v=document.querySelector(".player video");return v&&v.currentTime>2&&JSON.stringify({t:v.currentTime,h:v.videoHeight,src:v.currentSrc.slice(0,50),son:document.querySelector(".player audio")?.currentTime})})()', 35)
      check('lecture sans pub', t, t)
      await shot('lecture')
      // Loin du début : c'est là que YouTube coupe les flux qu'il refuse.
      await js('document.querySelector(".player video").currentTime=300')
      const loin = await until('(()=>{const v=document.querySelector(".player video");return v&&v.currentTime>301&&String(v.currentTime)})()', 12)
      check('lecture à 5 minutes', loin, loin)
      await js('dispatchEvent(new KeyboardEvent("keydown",{key:" "}))')
      await wait(500)
      check('espace met en pause', await js('return document.querySelector(".player video")?.paused'))
      await js('location.hash="#/"')
      check('accueil', await until('document.querySelectorAll("a[href*=\\"/watch/\\"]").length', 15))
      await shot('accueil')
    },
    async telecharger() {
      await open(`#/watch/${COURTE}`)
      check('bouton Télécharger', await click('button', /T.l.charger/))
      const q = await click('.sheet-list button', /(144|240|360)p/)
      check('qualités proposées', q, q)
      const r = await until('(()=>{const t=document.body.innerText.match(/[^\\n]*(T.l.chargements\\/Youfree|impossible)[^\\n]*/);return t&&t[0]})()', 45)
      check('fichier enregistré', /Youfree/.test(r ?? ''), r)
      await shot('telecharger')
    },
    async integre() {
      await open(`#/watch/${ID}`, { player: 'nocookie' })
      check('lecteur intégré créé', await until('!!document.querySelector(".player iframe")', 15))
      // Le temps n'arrive dans l'appli que si YouTube accepte de lui parler.
      const t = await js('return await new Promise(r=>{addEventListener("message",e=>{const m=/"currentTime":([\\d.]+)/.exec(String(e.data));if(m&&m[1]>1)r(m[1])});setTimeout(()=>r(""),25000)})')
      check('le lecteur intégré joue et répond', t, t)
      await shot('integre')
    },
    async sites() {
      await open('#/social/tiktok')
      await wait(6000)
      const s = await js('return await Capacitor.Plugins.Social.scan({net:"tiktok"}).catch(e=>({json:"",light:e.message}))')
      check('TikTok ouvert et adapté', s.json.length > 10, `${s.json.slice(0, 80)} clair=${s.light}`)
      await js('location.hash="#/"')
      const p = await js('return await Capacitor.Plugins.WebLogin.page({path:""}).then(JSON.stringify,e=>e.message)')
      check('page YouTube cachée', /loggedIn":false/.test(p), p)
      const r = await js('return await Capacitor.Plugins.WebLogin.request({url:"https://www.youtube.com/youtubei/v1/guide?prettyPrint=false",headers:{"content-type":"application/json"},body:JSON.stringify({context:{client:{clientName:"WEB",clientVersion:"2.20261201.00.00"}}})}).then(r=>r.status+" "+r.body.length,e=>e.message)')
      check('demande depuis youtube.com', /^200 /.test(r), r)
    },
    async comptes() {
      await js('window.__l=Capacitor.Plugins.WebLogin.login().then(()=>"",e=>e.message);window.__s=Capacitor.Plugins.WebLogin.spotify({url:"https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M"})')
      await wait(7000)
      const t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter((x) => x.type === 'page')
      const g = t.find((x) => x.url.startsWith('https://accounts.google.com/'))
      check('page de connexion Google', g && !/rejected|deniedsigninrejected/.test(g.url), g?.title)
      check('barre Spotify', t.some((x) => x.url.endsWith('barre.html')))
      if (g) await fetch(`http://127.0.0.1:${port}/json/close/${g.id}`)
      const l = await js('return await window.__l')
      check('fenêtre fermée = connexion annulée', l === 'Connexion annulée', l)
      const s = JSON.parse((await js('return (await Promise.race([window.__s,new Promise(r=>setTimeout(()=>r({json:""}),35000))])).json')) || '{}')
      check('playlist Spotify lue', s.lists?.[0]?.tracks?.length, `${s.lists?.[0]?.name} : ${s.lists?.[0]?.tracks?.length} titres`)
    },
    /** ECRIN_SON : un fichier son (m4a ou webm). */
    async musique() {
      const b = fs.readFileSync(process.env.ECRIN_SON)
      const r = await js(`const F=Capacitor.Plugins.YoutmusicDownloader,b=${JSON.stringify(b.toString('base64'))},n=Math.floor(b.length/8)*4;await F.saveAudio({job:'e',data:b.slice(0,n),first:true,last:false});const {uri}=await F.saveAudio({job:'e',data:b.slice(n),first:false,last:true,mime:'audio/mp4',title:'Essai / été',artist:'Youfree essai.'});const a=await F.missingAudio({uris:[uri,'/etc/hosts']});await F.deleteAudio({uri});const z=await F.missingAudio({uris:[uri]});return JSON.stringify({uri,a:a.missing.length,z:z.missing.length})`)
      check('musique copiée, retrouvée, supprimée', /"a":1,"z":1/.test(r) && /\.(m4a|ogg)"/.test(r), r)
    },
  }
  await parts[process.env.ECRIN_RESEAU]()
}

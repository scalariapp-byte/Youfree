const el = (id) => document.getElementById(id)
barre.suivre(({ text, busy }) => {
  el('text').textContent = text
  el('all').hidden = busy
  el('one').textContent = busy ? 'Arrêter et garder ce qui est lu' : 'Cette playlist'
})
for (const id of ['one', 'all']) el(id).onclick = () => barre.clic(id)

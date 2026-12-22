// Runs in the game's page, from artwork.mjs: the social card. The puzzle goes on the right and the logo on the left.
(async () => {
  document.querySelector('#bar').style.display = document.querySelector('#toast').style.display = 'none'
  const area = document.querySelector('#area')
  area.style.inset = '10px 14px 10px 500px'
  const words = document.createElement('div')
  words.style.cssText = 'position:absolute;left:64px;top:0;bottom:0;width:410px;display:grid;align-content:center;gap:26px;text-align:center;font:400 29px/1.3 Caprasimo;color:#fff1dc'
  words.innerHTML = '<img src="assets/ui/logo.webp" width="410" style="filter:drop-shadow(0 8px 14px rgb(28 13 24/.4))"><div>Your photos, in pieces.<br>Put them back together.</div>'
  document.querySelector('#app').append(words)
  // Deal it again, to fit the space.
  Object.assign(ui, { seed: 23 })
  await ui.start(0.6)
})()

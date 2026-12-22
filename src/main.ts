import './style.css'
import { UI } from './ui.ts'

// iOS home-screen apps under the translucent status bar can lay out one status bar short of the screen, leaving a strip at the
// bottom, and report it inconsistently. A full-screen app is the size of the screen, so when the window is full width, size the
// game from the screen (--app-h) instead of the viewport.
if ((navigator as Navigator & { standalone?: boolean }).standalone) {
  const root = document.documentElement
  root.classList.add('standalone')
  const fit = () => {
    const short = Math.min(screen.width, screen.height), long = Math.max(screen.width, screen.height), w = root.clientWidth
    root.style.setProperty('--app-h', w === short ? `${long}px` : w === long ? `${short}px` : '100%')
  }
  new ResizeObserver(fit).observe(root)
  addEventListener('load', fit)
}

const splash = document.getElementById('splash')!, params = new URLSearchParams(location.search)
try {
  let opened = false
  const ui = new UI(() => { if (opened) splash.classList.add('done') })
  if (import.meta.env.DEV) Object.assign(window, { ui, game: ui.game })
  await document.fonts.load('20px Caprasimo').catch(() => {})
  // The address already says which puzzle, after a reload.
  await (['photo', 'level', 'mode', 'placed'].some((k) => params.has(k)) && !location.hash ? ui.quick(params) : ui.route())
  opened = true
  requestAnimationFrame(() => splash.classList.add('done'))
} catch (error) {
  splash.innerHTML = '<p style="max-width:20em;padding:20px;text-align:center">Piece of Me couldn’t start. Please reload the page, or try another browser.</p>'
  console.error(error)
}

// Offline: sw.js (emitted by the build) precaches the whole game. Needs https or localhost.
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)

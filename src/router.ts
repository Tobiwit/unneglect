import { computed, signal } from '@preact/signals'

export const path = signal(location.pathname)

export type Route =
  | { name: 'home' | 'add' | 'settings' }
  | { name: 'friend' | 'edit'; id: string }

export const route = computed<Route>(() => {
  const [, a, id, b] = path.value.split('/')
  if (a === 'f' && id) return b === 'edit' ? { name: 'edit', id } : { name: 'friend', id }
  if (a === 'add' || a === 'settings') return { name: a }
  return { name: 'home' }
})

history.scrollRestoration = 'manual'
let homeScroll = 0

// Paths visited in this session, so finished screens can step back instead of piling up.
const trail = [path.value]
let index = 0
history.replaceState({ index }, '')

let landed = () => {}
let toTop = false

export function go(to: string, { replace = false } = {}) {
  if (to === path.value) return
  if (path.value === '/') homeScroll = scrollY
  if (!replace) {
    index++
    trail.length = index
  }
  trail[index] = to
  history[replace ? 'replaceState' : 'pushState']({ index }, '', to)
  enter(to)
}

/** Goes back in history, or to the fallback when the app was opened on this page. */
export function back(fallback = '/') {
  if (index > 0) history.back()
  else go(fallback, { replace: true })
}

/** Leaves a finished screen; resolves once `to` is showing. */
export async function finish(to: string, { top = false } = {}) {
  toTop = top
  if (index > 0 && trail[index - 1] === to) {
    const arrival = new Promise<void>(done => (landed = done))
    history.back()
    await arrival
  } else go(to, { replace: true })
}

addEventListener('popstate', () => {
  index = history.state?.index ?? 0
  trail[index] = location.pathname
  enter(location.pathname)
  landed()
})

function enter(to: string) {
  const y = to === '/' && !toTop ? homeScroll : 0
  toTop = false
  path.value = to
  requestAnimationFrame(() => scrollTo(0, y))
}

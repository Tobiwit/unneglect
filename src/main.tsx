import '@fontsource-variable/schibsted-grotesk/index.css'
import './style.css'
import './theme.js'
import { effect } from '@preact/signals'
import { render } from 'preact'
import { moment, skip } from './moment.js'
import { Header, Link } from './parts.js'
import { badge, sync } from './push.js'
import { go, route } from './router.js'
import { Form } from './screens/Form.js'
import { FriendView } from './screens/FriendView.js'
import { Home } from './screens/Home.js'
import { Settings } from './screens/Settings.js'
import { Stage } from './stage/Stage.js'
import { failed, friend, friends, loading, refresh, toast, today } from './store.js'
import { isDue } from './words.js'

function App() {
  const at = route.value
  const cheer = moment.value
  return (
    <div class="app">
      <Bar />
      <Stage />
      {/* keyed, so every screen mounts fresh and plays its entrance */}
      <Screen key={at.name + ('id' in at ? at.id : '')} />
      {cheer?.phase === 'fill' && (
        <button class="cheer" onClick={skip} autofocus>
          <strong>Nice. {cheer.friend.name} knows you exist.</strong>
          <span>{cheer.line}</span>
        </button>
      )}
      <div class="toasts" role="status">
        {toast.value && (
          <div class="toast" key={toast.value.text}>
            <span>{toast.value.text}</span>
            {toast.value.undo && <button onClick={() => { toast.value?.undo?.(); toast.value = null }}>Undo</button>}
          </div>
        )}
      </div>
    </div>
  )
}

function Bar() {
  const at = route.value
  if (at.name === 'home') return <Header><Link to="/settings" class="text">Settings</Link></Header>
  if (at.name === 'friend') return <Header title="">{friend(at.id) && <Link to={`/f/${at.id}/edit`} class="text">Edit</Link>}</Header>
  return <Header title="" fallback={at.name === 'edit' ? `/f/${at.id}` : '/'} />
}

function Screen() {
  const at = route.value
  if (at.name === 'settings') return <Settings />
  if (loading.value && at.name !== 'add') return <main class="screen"><p class="lead" role="status">Gathering your people…</p></main>
  if (at.name === 'add') return <Form />
  if (at.name === 'home') {
    if (failed.value && !friends.value.length) {
      return (
        <main class="screen">
          <h1>Can't reach your people.</h1>
          <p class="lead">Check your connection and try again.</p>
          <button class="button" onClick={refresh}>Try again</button>
        </main>
      )
    }
    return <Home />
  }
  const f = 'id' in at ? friend(at.id) : undefined
  if (!f) {
    return (
      <main class="screen">
        <h1>They're not here.</h1>
        <p class="lead">This person isn't on your list any more.</p>
        <Link to="/" class="button">See everyone</Link>
      </main>
    )
  }
  return at.name === 'edit' ? <Form f={f} /> : <FriendView f={f} />
}

render(<App />, document.getElementById('app')!)

effect(() => badge(friends.value.filter(f => isDue(f, today.value)).length))

void refresh().then(sync)

/** Picks up where a tapped notification wanted to go; iOS does not always open the right URL itself. */
async function followTap() {
  if (!('caches' in window)) return
  const cache = await caches.open('unneglect-tap')
  const hit = await cache.match('/tap')
  if (!hit) return
  await cache.delete('/tap')
  const { url, at } = await hit.json()
  if (Date.now() - at < 30_000) go(url)
}

let seen = Date.now()
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return
  void followTap()
  if (Date.now() - seen > 30_000) void refresh()
  seen = Date.now()
})
void followTap()

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', e => {
    if (e.data?.go) void followTap().then(() => go(e.data.go))
    void refresh()
  })
  if (import.meta.env.PROD) void navigator.serviceWorker.register('/sw.js')
  else void navigator.serviceWorker.register('/sw.js?dev')
}

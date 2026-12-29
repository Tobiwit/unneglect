import { useRef, useState } from 'preact/hooks'
import { api } from '../api.js'
import { MorphBar } from '../MorphBar.js'
import { Choice } from '../parts.js'
import { disable, enable, needsInstall, push, test } from '../push.js'
import { settingsSeed } from '../stage/Stage.js'
import { attempt, friends, link, say, setHour, state, wipe } from '../store.js'
import { setTheme, theme, type Theme } from '../theme.js'

const THEMES = [
  { value: 'auto', label: 'Auto' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
] as const satisfies readonly { value: Theme; label: string }[]

const clock = (hour: number) =>
  hour === 24 ? 'Midnight' : new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(new Date(Date.UTC(2000, 0, 1, hour)))

export function Settings() {
  return (
    <main class="screen settings">
      <h1>Settings</h1>
      <Nudges />
      <section>
        <h2>Look</h2>
        <Choice legend="Theme" hideLegend options={THEMES} value={theme.value} onPick={t => { setTheme(t); settingsSeed.value++ }} />
      </section>
      <Key />
    </main>
  )
}

function Nudges() {
  const [busy, setBusy] = useState(false)
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true)
    await attempt(work)
    setBusy(false)
  }
  const status = push.value
  return (
    <section>
      <h2>Nudges</h2>
      {needsInstall ? (
        <p>On iPhone, nudges only work from the Home Screen. Tap Share, then <b>Add to Home Screen</b>, open it from there and enter your key.</p>
      ) : status === 'unsupported' ? (
        <p>This browser can't show nudges. Try Chrome, Edge, Firefox or Safari.</p>
      ) : status === 'denied' ? (
        <p>Notifications are blocked for unneglect. Allow them in your device's notification settings, then come back.</p>
      ) : !state.value ? (
        <p>Add someone first, then you can turn nudges on.</p>
      ) : (
        <>
          <label class="switch">
            <span>Nudge me on this device</span>
            <input type="checkbox" role="switch" checked={status === 'on'} disabled={busy}
              onChange={e => run(e.currentTarget.checked ? enable : disable)} />
          </label>
          {status === 'on' && (
            <button class="button small quiet" disabled={busy} onClick={() => run(async () => { await test(); say('Sent. It should arrive in a moment.') })}>
              Send a test nudge
            </button>
          )}
        </>
      )}
      {state.value && <TimeOfDay saved={state.value.remindHour} />}
    </section>
  )
}

function TimeOfDay({ saved }: { saved: number }) {
  const [picked, setPicked] = useState<number | null>(null)
  const timer = useRef(0)
  const pick = (hour: number) => {
    setPicked(hour)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(async () => {
      await attempt(() => setHour(hour % 24))
      setPicked(now => (now === hour ? null : now))
    }, 400)
  }
  return <MorphBar label="Time of day" min={6} max={24} value={picked ?? (saved || 24)} format={clock} onPick={pick} />
}

function Key() {
  const [key, setKey] = useState('')
  const [linking, setLinking] = useState(false)
  const [sure, setSure] = useState(false)

  const show = () => attempt(async () => setKey((await api<{ key: string }>('GET', '/key')).key))
  const copy = async () => {
    await navigator.clipboard.writeText(key).then(() => say('Key copied.'), () => say('Copying is blocked here. Select it instead.'))
  }
  return (
    <section>
      <h2>Your key</h2>
      <p>There's no account and no password. This key opens your list on another device, and it's the only way back in if you lose this one.</p>
      {state.value && (key
        ? <div class="key"><code>{key}</code><button class="button small" onClick={copy}>Copy</button></div>
        : <button class="button small quiet" onClick={show}>Show my key</button>)}
      {linking
        ? <KeyForm />
        : <button class="button small quiet" onClick={() => setLinking(true)}>Use a key from another device</button>}
      {state.value && (sure ? (
        <div class="confirm">
          <p>Delete everyone, on every device? This can't be undone.</p>
          <div>
            <button class="button small danger" onClick={() => attempt(async () => { await disable(); await wipe() })}>Delete everything</button>
            <button class="button small quiet" onClick={() => setSure(false)}>Keep</button>
          </div>
        </div>
      ) : <button class="text danger" onClick={() => setSure(true)}>Delete everything</button>)}
    </section>
  )
}

export function KeyForm() {
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: Event) => {
    e.preventDefault()
    setBusy(true)
    await attempt(() => link(key))
    setBusy(false)
  }
  return (
    <form class="keyform" onSubmit={submit}>
      {friends.value.length > 0 && <p>This device will switch to the other list. Save the key shown here first if you want to come back to this one.</p>}
      <label class="field">
        <span>Key</span>
        <input type="text" required autocomplete="off" autocapitalize="none" spellcheck={false}
          placeholder="xxxx-xxxx-xxxx-xxxx-xxxx-xxxx" value={key} onInput={e => setKey(e.currentTarget.value)} />
      </label>
      <button class="button" disabled={busy || key.length < 24}>Open my list</button>
    </form>
  )
}

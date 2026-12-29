import { signal } from '@preact/signals'
import { useState } from 'preact/hooks'
import { bySoonest, drift, nextOn } from '../../shared/schedule.js'
import type { Friend } from '../../shared/types.js'
import { Balls, Chip, Glyph, Link } from '../parts.js'
import { enable, needsInstall, push } from '../push.js'
import { openFriend } from '../stage/Stage.js'
import { attempt, failed, friends, today } from '../store.js'
import { ago, ahead, date, headline, isDue, isSnoozed, upcoming } from '../words.js'
import { KeyForm } from './Settings.js'

export function Home() {
  if (!friends.value.length) return <Welcome />
  const day = today.value
  const list = [...friends.value].sort(bySoonest)
  const next = list.find(f => !f.paused)
  const calm = next && !isDue(next, day)
  return (
    <main class="screen">
      <h1>{headline(list, day)}</h1>
      {calm && <p class="lead">Next up: {next.name}, {ahead(nextOn(next)!, day)}.</p>}
      {failed.value && <p class="lead">You're offline. This is how things looked last time.</p>}
      <Nudge />
      <ul class="people">{list.map(f => <Row key={f.id} f={f} />)}</ul>
      <Link to="/add" class="button quiet"><Glyph name="plus" size={16} /> Add someone</Link>
    </main>
  )
}

function Row({ f }: { f: Friend }) {
  const day = today.value
  const next = nextOn(f)
  const due = isDue(f, day)
  const event = upcoming(f, day)[0]
  const when = !next ? 'paused' : ahead(next, day)
  return (
    <li>
      <a
        href={`/f/${f.id}`}
        class={`person ${f.paused ? 'paused' : ''}`}
        onClick={e => { e.preventDefault(); openFriend(f, e.currentTarget.querySelector('.chip')) }}
      >
        <Chip friend={f} />
        <span class="who">
          <strong>{f.name}</strong>
          <span><span class="sr">Last contacted </span>{ago(f.lastContact, day)}<span class="on">{date(f.lastContact, day)}</span></span>
          {event && <span class="event">{event.title}, {ahead(event.day, day)}</span>}
        </span>
        <span class="when">
          <span class={due ? 'due' : ''}><span class="sr">Next reminder </span>{when}</span>
          {f.paused || isSnoozed(f, day)
            ? <span class="state">{f.paused ? 'no nudges' : 'snoozed'}</span>
            : <Balls value={drift(f, day)} />}
        </span>
      </a>
    </li>
  )
}

const DISMISSED = 'unneglect:nudge-later'
const hidden = signal(localStorage.getItem(DISMISSED) === '1')

function Nudge() {
  const [busy, setBusy] = useState(false)
  if (hidden.value || (!needsInstall && push.value !== 'off')) return null
  const later = () => {
    localStorage.setItem(DISMISSED, '1')
    hidden.value = true
  }
  const turnOn = async () => {
    setBusy(true)
    await attempt(enable)
    setBusy(false)
  }
  return (
    <section class="nudge">
      <p>{needsInstall
        ? <>Nudges need the app on your Home Screen. Tap Share, then <b>Add to Home Screen</b>. Bring your key from <Link to="/settings">Settings</Link>.</>
        : "Want a nudge when it's someone's turn? One a day at most."}</p>
      <div>
        {!needsInstall && <button class="button small" disabled={busy} onClick={turnOn}>Turn on nudges</button>}
        <button class="button small quiet" onClick={later}>Not now</button>
      </div>
    </section>
  )
}

function Welcome() {
  const [hasKey, setHasKey] = useState(false)
  return (
    <main class="screen welcome">
      <h1>Don't forget your people.</h1>
      <p class="lead">Add the ones who matter and how often you'd like to talk. You get a nudge when it's been too long.</p>
      {needsInstall && (
        <p class="tip">On iPhone, install first: tap Share, then <b>Add to Home Screen</b>, and start from there. Nudges only work in the installed app.</p>
      )}
      {hasKey ? <KeyForm /> : (
        <>
          <Link to="/add" class={`button ${needsInstall ? 'quiet' : ''}`}>Add your first person</Link>
          <button class="text" onClick={() => setHasKey(true)}>I already have a key</button>
        </>
      )}
    </main>
  )
}

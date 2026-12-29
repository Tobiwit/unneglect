import { useEffect, useState } from 'preact/hooks'
import { add, daysBetween, nextOn } from '../../shared/schedule.js'
import type { Friend } from '../../shared/types.js'
import { moment, texted } from '../moment.js'
import { attempt, editFriend, say, snooze, today } from '../store.js'
import { Events } from './Events.js'
import { ago, ahead, date, isSnoozed, rhythm } from '../words.js'

export function FriendView({ f }: { f: Friend }) {
  const day = today.value
  const next = nextOn(f)
  const days = daysBetween(f.lastContact, day)
  const [snoozing, setSnoozing] = useState(false)
  const snoozed = isSnoozed(f, day)

  return (
    <main class="screen friend">
      <h1>{f.name}</h1>
      <p class="lead">{days <= 0 ? 'You talked today.' : days === 1 ? 'You talked yesterday.' : `It's been ${days} days.`}</p>
      <Note f={f} />
      <Events f={f} />
      <dl>
        <div><dt>Last contact</dt><dd>{date(f.lastContact, day)}, {ago(f.lastContact, day)}</dd></div>
        <div><dt>Rhythm</dt><dd>{rhythm(f)}</dd></div>
        <div>
          <dt>Next reminder</dt>
          <dd>{!next ? 'Paused' : `${ahead(next, day)}${snoozed ? ', snoozed' : ''}`}</dd>
        </div>
      </dl>
      <div class="actions">
        {snoozing && !f.paused && <Snooze f={f} onDone={() => setSnoozing(false)} />}
        <div class="row">
          {f.paused
            ? <button class="button quiet" onClick={() => attempt(() => editFriend(f.id, { paused: false }))}>Resume</button>
            : <button class="button quiet" aria-expanded={snoozing} onClick={() => setSnoozing(!snoozing)}>{snoozing ? 'Close' : 'Snooze'}</button>}
          <button class="button grow" disabled={moment.value !== null} onClick={() => texted(f)}>I've texted them</button>
        </div>
      </div>
    </main>
  )
}

function Note({ f }: { f: Friend }) {
  const [text, setText] = useState(f.note)
  useEffect(() => setText(f.note), [f.note])
  const save = () => {
    if (text.trim() !== f.note) void attempt(() => editFriend(f.id, { note: text }))
  }
  return (
    <label class="note">
      <span class="sr">Note about {f.name}</span>
      <textarea
        rows={1} maxLength={280} value={text}
        placeholder="Something to ask about? A new job, a trip…"
        onInput={e => setText(e.currentTarget.value)}
        onBlur={save}
      />
    </label>
  )
}

function Snooze({ f, onDone }: { f: Friend; onDone: () => void }) {
  const day = today.value
  const next = nextOn(f)!
  const from = next > day ? next : day // a future reminder moves back from its own date
  const options = [
    ['3 days', add(from, 3, 'day')],
    ['1 week', add(from, 1, 'week')],
    ['2 weeks', add(from, 2, 'week')],
    ['1 month', add(from, 1, 'month')],
  ] as const

  const pick = async (until: string) => {
    if (await attempt(async () => { await snooze(f, until); return true })) {
      say(`Snoozed until ${date(until, day)}.`)
      onDone()
    }
  }
  return (
    <div class="snooze">
      {options.map(([label, until]) => (
        <button key={label} onClick={() => pick(until)}><strong>{label}</strong><span>{date(until, day)}</span></button>
      ))}
      <label>
        <strong>Pick a day</strong>
        <input type="date" min={add(from, 1, 'day')} max={add(day, 24, 'month')} aria-label="Snooze until"
          onChange={e => e.currentTarget.value > from && void pick(e.currentTarget.value)} />
      </label>
      {isSnoozed(f, day) && (
        <button onClick={async () => { await attempt(() => editFriend(f.id, { snoozedUntil: null })); onDone() }}>
          <strong>Undo snooze</strong>
        </button>
      )}
    </div>
  )
}

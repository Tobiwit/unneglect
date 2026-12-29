import { useEffect, useRef, useState } from 'preact/hooks'
import { add, daysBetween } from '../../shared/schedule.js'
import type { Friend, FriendEvent } from '../../shared/types.js'
import { Glyph } from '../parts.js'
import { push } from '../push.js'
import { addEvent, attempt, removeEvent, say, today } from '../store.js'
import { ahead, date, upcoming } from '../words.js'

export function Events({ f }: { f: Friend }) {
  const [adding, setAdding] = useState(false)
  const day = today.value
  return (
    <section class="events" aria-label="Events">
      <ul>{upcoming(f, day).map(e => <Item key={e.id} f={f} e={e} />)}</ul>
      {adding
        ? <EventForm f={f} onDone={() => setAdding(false)} />
        : <button class="button small quiet" onClick={() => setAdding(true)}><Glyph name="plus" size={14} /> Add event</button>}
    </section>
  )
}

function Item({ f, e }: { f: Friend; e: FriendEvent }) {
  const day = today.value
  const n = daysBetween(day, e.day)
  const [number, month] = date(e.day, e.day).split(' ')
  return (
    <li>
      <span class={`day tint-${f.tint}`} aria-hidden="true"><b>{number}</b>{month}</span>
      <span class="what"><strong>{e.title}</strong><span>{n > 30 ? `in ${n} days` : ahead(e.day, day)}<span class="sr">, {date(e.day, day)}</span></span></span>
      <button class="icon" aria-label={`Remove ${e.title}`} onClick={() => attempt(() => removeEvent(f, e.id))}>
        <Glyph name="plus" turn={45} size={16} />
      </button>
    </li>
  )
}

function EventForm({ f, onDone }: { f: Friend; onDone: () => void }) {
  const day = today.value
  const [title, setTitle] = useState('')
  const [when, setWhen] = useState(add(day, 1, 'day'))
  const [busy, setBusy] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  const first = useRef<HTMLInputElement>(null)
  const second = useRef<HTMLInputElement>(null)
  useEffect(() => {
    first.current!.focus({ preventScroll: true })
    form.current!.scrollIntoView({ block: 'center' })
  }, [])

  const submit = async (e: Event) => {
    e.preventDefault()
    if (busy || !title.trim()) return
    setBusy(true)
    const ok = await attempt(async () => { await addEvent(f, title, when); return true })
    setBusy(false)
    if (!ok) return
    say(push.value !== 'on' ? 'Added. Turn on nudges in Settings to be reminded.'
      : when === day ? "Added for today." : `Added. You'll get a nudge on ${date(when, day)}.`)
    onDone()
  }
  return (
    <form ref={form} onSubmit={submit}>
      <label class="field">
        <span>What's happening?</span>
        <input ref={first} type="text" required maxLength={80} autocomplete="off" enterkeyhint="next" placeholder="Exam, birthday, moving day"
          value={title} onInput={e => setTitle(e.currentTarget.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); second.current!.focus() } }} />
      </label>
      <label class="field">
        <span>When</span>
        <input ref={second} type="date" required min={day} max={add(day, 60, 'month')} value={when}
          onInput={e => e.currentTarget.value && setWhen(e.currentTarget.value)} />
      </label>
      <div class="row">
        <button class="button small" disabled={busy || !title.trim()}>Add event</button>
        <button type="button" class="button small quiet" onClick={onDone}>Cancel</button>
      </div>
    </form>
  )
}

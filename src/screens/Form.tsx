import { useLayoutEffect, useState } from 'preact/hooks'
import { MARKS, TINTS, UNITS, type Friend, type FriendInput, type Rhythm, type Unit } from '../../shared/types.js'
import { MorphBar } from '../MorphBar.js'
import { Glyph } from '../parts.js'
import { shrink } from '../photo.js'
import { finish } from '../router.js'
import { tileId } from '../stage/scenes.js'
import { draft, renameTile } from '../stage/Stage.js'
import { addFriend, attempt, editFriend, friends, removeFriend, say, today } from '../store.js'
import { rhythm } from '../words.js'

const PERIODS: (Rhythm & { label: string })[] = [
  { every: 1, unit: 'week', label: 'Weekly' },
  { every: 2, unit: 'week', label: '2 weeks' },
  { every: 1, unit: 'month', label: 'Monthly' },
  { every: 3, unit: 'month', label: '3 months' },
]

export function Form({ f }: { f?: Friend }) {
  const count = friends.value.length
  const [form, setForm] = useState<FriendInput>(() => f ?? {
    name: '', tint: TINTS[count % TINTS.length]!, mark: MARKS[count % MARKS.length]!, photo: null,
    every: 2, unit: 'week', note: '', lastContact: today.value, snoozedUntil: null, paused: false,
  })
  const period = PERIODS.findIndex(p => p.every === form.every && p.unit === form.unit)
  const [custom, setCustom] = useState(period < 0)
  const [busy, setBusy] = useState(false)
  const set = (change: Partial<FriendInput>) => setForm(old => ({ ...old, ...change }))

  useLayoutEffect(() => {
    draft.value = { id: f?.id ?? null, name: form.name, tint: form.tint, mark: form.mark, photo: form.photo }
  }, [form.name, form.tint, form.mark, form.photo])
  useLayoutEffect(() => () => { draft.value = null }, [])

  const submit = async (e: Event) => {
    e.preventDefault()
    if (busy || !form.name.trim()) return
    setBusy(true)
    const ok = await attempt(async () => {
      if (f) {
        const change = Object.fromEntries(
          (Object.keys(form) as (keyof FriendInput)[]).filter(k => form[k] !== f[k]).map(k => [k, form[k]]),
        )
        if (Object.keys(change).length) await editFriend(f.id, change)
        await finish(`/f/${f.id}`)
      } else {
        const { friend, reveal } = await addFriend(form)
        renameTile('draft', tileId(friend.id))
        await finish('/', { top: true })
        reveal()
        say(`${friend.name} is one of your people now.`)
      }
      return true
    })
    if (!ok) setBusy(false)
  }

  const pickPhoto = async (e: Event & { currentTarget: HTMLInputElement }) => {
    const input = e.currentTarget
    const file = input.files?.[0]
    if (!file) return
    try {
      set({ photo: await shrink(file) })
    } catch {
      say("That image couldn't be read. Try another one.")
    }
    input.value = ''
  }

  return (
    <main class="screen">
      <h1 class="sr">{f ? `Edit ${f.name}` : 'Add someone'}</h1>
      <form onSubmit={submit}>
        <label class="field name">
          <span>Name</span>
          <input
            type="text" required maxLength={60} autocomplete="off" autocapitalize="words" enterkeyhint="done"
            placeholder="Who?" value={form.name} onInput={e => set({ name: e.currentTarget.value })}
          />
        </label>

        <fieldset class="look">
          <legend>Their tile</legend>
          <div class="swatches">
            {TINTS.map(t => (
              <label key={t}>
                <input type="radio" name="tint" aria-label={t} checked={form.tint === t} onChange={() => set({ tint: t })} />
                <span class={`tint-${t}`} />
              </label>
            ))}
          </div>
          <div class="marks">
            {MARKS.map(m => (
              <label key={m}>
                <input type="radio" name="mark" aria-label={m} checked={!form.photo && form.mark === m} onChange={() => set({ mark: m, photo: null })}
                  onClick={() => form.photo && set({ mark: m, photo: null })} />
                <span><Glyph name={m} size={22} /></span>
              </label>
            ))}
          </div>
          <label class="button small quiet file">
            {form.photo ? 'Change photo' : 'Use a photo instead'}
            <input type="file" accept="image/*" onChange={pickPhoto} />
          </label>
        </fieldset>

        <MorphBar
          label="Remind me" min={0} max={PERIODS.length - 1} value={custom ? null : period}
          format={i => rhythm(PERIODS[i]!)} text={form.every > 0 ? rhythm(form) : 'Custom'} labels={PERIODS.map(p => p.label)}
          onPick={i => {
            setCustom(false)
            set({ every: PERIODS[i]!.every, unit: PERIODS[i]!.unit })
          }}
        />
        {!custom ? (
          <button type="button" class="button small quiet other" onClick={() => setCustom(true)}>Custom</button>
        ) : (
          <div class="custom">
            <span>Every</span>
            <input
              type="number" inputMode="numeric" min={1} max={365} required aria-label="Number" value={form.every}
              onInput={e => set({ every: e.currentTarget.valueAsNumber })}
            />
            <select aria-label="Unit" value={form.unit} onChange={e => set({ unit: e.currentTarget.value as Unit })}>
              {UNITS.map(u => <option key={u} value={u}>{form.every === 1 ? u : `${u}s`}</option>)}
            </select>
          </div>
        )}

        <label class="field">
          <span>Last talked</span>
          <input
            type="date" required max={today.value} value={form.lastContact}
            onInput={e => e.currentTarget.value && set({ lastContact: e.currentTarget.value })}
          />
        </label>

        <label class="field">
          <span>Note</span>
          <textarea
            rows={2} maxLength={280} placeholder="Exams next week. Going to Japan in March."
            value={form.note} onInput={e => set({ note: e.currentTarget.value })}
          />
        </label>

        {f && (
          <label class="switch">
            <span>Pause reminders</span>
            <input type="checkbox" role="switch" checked={form.paused} onChange={e => set({ paused: e.currentTarget.checked })} />
          </label>
        )}

        {f && <Remove f={f} />}
        <div class="actions">
          <button class="button wide" disabled={busy || !form.name.trim()}>
            {f ? 'Save' : `Add ${form.name.trim() || 'them'}`}
          </button>
        </div>
      </form>
    </main>
  )
}

function Remove({ f }: { f: Friend }) {
  const [sure, setSure] = useState(false)
  if (!sure) return <button type="button" class="text danger" onClick={() => setSure(true)}>Remove {f.name}</button>
  return (
    <div class="confirm">
      <p>Remove {f.name} and their note for good?</p>
      <div>
        <button type="button" class="button small danger" onClick={() => attempt(() => removeFriend(f))}>Remove</button>
        <button type="button" class="button small quiet" onClick={() => setSure(false)}>Keep</button>
      </div>
    </div>
  )
}

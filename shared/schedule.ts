import type { Day, Friend, Rhythm, Unit } from './types.js'

const DAY_MS = 86_400_000
const iso = (d: Date): Day => d.toISOString().slice(0, 10)
const utc = (day: Day) => new Date(`${day}T00:00:00Z`)

export function isDay(value: unknown): value is Day {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const d = utc(value)
  return !Number.isNaN(d.getTime()) && iso(d) === value
}

export const daysBetween = (from: Day, to: Day) =>
  Math.round((utc(to).getTime() - utc(from).getTime()) / DAY_MS)

export function add(day: Day, n: number, unit: Unit): Day {
  const d = utc(day)
  if (unit !== 'month') {
    d.setUTCDate(d.getUTCDate() + n * (unit === 'week' ? 7 : 1))
    return iso(d)
  }
  const date = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() + n)
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
  d.setUTCDate(Math.min(date, last)) // 31 Jan + 1 month = 28 Feb
  return iso(d)
}

type Timed = Rhythm & Pick<Friend, 'lastContact' | 'snoozedUntil' | 'paused'>

export const dueOn = (f: Rhythm & Pick<Friend, 'lastContact'>) => add(f.lastContact, f.every, f.unit)

/** Day of the next reminder: snoozing can only push it later. */
export function nextOn(f: Timed): Day | null {
  if (f.paused) return null
  const due = dueOn(f)
  return f.snoozedUntil && f.snoozedUntil > due ? f.snoozedUntil : due
}

/** 0 right after contact, 1 when due, above 1 when overdue. */
export function drift(f: Timed, today: Day): number {
  return daysBetween(f.lastContact, today) / Math.max(1, daysBetween(f.lastContact, dueOn(f)))
}

const RENUDGE_DAYS = 7

export function needsNudge(f: Timed, notifiedOn: Day | null, today: Day): boolean {
  const next = nextOn(f)
  if (!next || next > today) return false
  return !notifiedOn || notifiedOn < next || daysBetween(notifiedOn, today) >= RENUDGE_DAYS
}

export function bySoonest(a: Friend, b: Friend): number {
  const x = nextOn(a) ?? '9999'
  const y = nextOn(b) ?? '9999'
  return x < y ? -1 : x > y ? 1 : a.name.localeCompare(b.name)
}

export function localNow(tz: string, now = new Date()): { day: Day; hour: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(now)
  const get = (type: string) => parts.find(p => p.type === type)!.value
  return { day: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) }
}

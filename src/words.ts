import { daysBetween, nextOn } from '../shared/schedule.js'
import type { Day, Friend, Rhythm } from '../shared/types.js'

export function date(day: Day, today: Day) {
  const close = Math.abs(daysBetween(today, day)) < 300 // no year needed to tell which one is meant
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC', day: 'numeric', month: 'short', ...(close ? {} : { year: 'numeric' }),
  }).format(new Date(`${day}T00:00:00Z`))
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export function ago(day: Day, today: Day) {
  const n = daysBetween(day, today)
  return n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`
}

export function ahead(day: Day, today: Day) {
  const n = daysBetween(today, day)
  if (n < 0) return `waiting ${plural(-n, 'day')}`
  if (n === 0) return 'today'
  if (n === 1) return 'tomorrow'
  return n <= 30 ? `in ${n} days` : date(day, today)
}

export const upcoming = (f: Friend, today: Day) => f.events.filter(e => e.day >= today)

export const isSnoozed = (f: Friend, today: Day) => !f.paused && f.snoozedUntil !== null && f.snoozedUntil > today
export const isDue = (f: Friend, today: Day) => (nextOn(f) ?? '9999') <= today

export function rhythm({ every, unit }: Rhythm) {
  return every === 1 ? `Every ${unit}` : `Every ${every} ${unit}s`
}

export function headline(friends: Friend[], today: Day): string {
  const active = friends.filter(f => !f.paused)
  const due = active.filter(f => isDue(f, today)).map(f => f.name)
  if (!active.length) return "Everyone's on pause."
  if (!due.length) return "Everyone's looked after."
  if (due.length === 1) return `${due[0]} could use a hello.`
  if (due.length <= 3) return `${due.slice(0, -1).join(', ')} and ${due.at(-1)} could use a hello.`
  return `${due.slice(0, 2).join(', ')} and ${due.length - 2} others could use a hello.`
}

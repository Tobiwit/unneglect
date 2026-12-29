import { expect, test } from 'vitest'
import { add, drift, dueOn, isDay, localNow, needsNudge, nextOn } from '../shared/schedule.js'

const alex = { every: 2, unit: 'week', lastContact: '2026-03-01', snoozedUntil: null, paused: false } as const

test('adds calendar months and clamps to the last day', () => {
  expect(add('2026-01-31', 1, 'month')).toBe('2026-02-28')
  expect(add('2028-01-31', 1, 'month')).toBe('2028-02-29')
  expect(add('2026-11-30', 3, 'month')).toBe('2027-02-28')
  expect(add('2026-03-28', 2, 'day')).toBe('2026-03-30')
})

test('rejects impossible dates', () => {
  expect(isDay('2026-02-30')).toBe(false)
  expect(isDay('2026-2-3')).toBe(false)
  expect(isDay('2026-02-28')).toBe(true)
})

test('snoozing postpones but never brings a reminder forward', () => {
  expect(dueOn(alex)).toBe('2026-03-15')
  expect(nextOn({ ...alex, snoozedUntil: '2026-03-20' })).toBe('2026-03-20')
  expect(nextOn({ ...alex, snoozedUntil: '2026-03-10' })).toBe('2026-03-15')
  expect(nextOn({ ...alex, paused: true })).toBeNull()
})

test('drift is 1 on the due day', () => {
  expect(drift(alex, '2026-03-01')).toBe(0)
  expect(drift(alex, '2026-03-15')).toBe(1)
})

test('nudges once per due date, then weekly', () => {
  expect(needsNudge(alex, null, '2026-03-14')).toBe(false)
  expect(needsNudge(alex, null, '2026-03-15')).toBe(true)
  expect(needsNudge(alex, '2026-03-15', '2026-03-16')).toBe(false)
  expect(needsNudge(alex, '2026-03-15', '2026-03-22')).toBe(true)
  expect(needsNudge({ ...alex, snoozedUntil: '2026-03-18' }, '2026-03-15', '2026-03-18')).toBe(true)
})

test('reads the local day and hour, across DST and date lines', () => {
  expect(localNow('Europe/Berlin', new Date('2026-07-01T22:30:00Z'))).toEqual({ day: '2026-07-02', hour: 0 })
  expect(localNow('Europe/Berlin', new Date('2026-01-01T09:00:00Z'))).toEqual({ day: '2026-01-01', hour: 10 })
  expect(localNow('America/Los_Angeles', new Date('2026-01-01T02:00:00Z'))).toEqual({ day: '2025-12-31', hour: 18 })
})

import { beforeAll, expect, test } from 'vitest'
import { localNow } from '../shared/schedule.js'
import { device, person, setup } from './helpers.js'

let env: Awaited<ReturnType<typeof setup>>
beforeAll(async () => { env = await setup() })

async function user(tz = 'Europe/Berlin') {
  const call = env.browser()
  await call('POST', '/start', { tz })
  return call
}

test('needs an account', async () => {
  expect((await env.browser()('GET', '/state')).status).toBe(401)
})

test('adds, edits, contacts, snoozes and removes a friend', async () => {
  const call = await user()
  const today = localNow('Europe/Berlin').day
  const { status, data: f } = await call('POST', '/friends', person({ name: ' Alex ', note: 'Exams next week' }))
  expect(status).toBe(201)
  expect(f).toMatchObject({ name: 'Alex', lastContact: '2026-03-01', snoozedUntil: null, paused: false, note: 'Exams next week' })

  const until = `${Number(today.slice(0, 4)) + 1}-06-01`
  const snoozed = await call('POST', `/friends/${f.id}/snooze`, { until })
  expect(snoozed.data).toMatchObject({ snoozedUntil: until, lastContact: '2026-03-01', every: 1, unit: 'week' })

  const contacted = await call('POST', `/friends/${f.id}/contact`, {})
  expect(contacted.data).toMatchObject({ lastContact: today, snoozedUntil: null })

  const edited = await call('PATCH', `/friends/${f.id}`, { every: 3, unit: 'month', paused: true })
  expect(edited.data).toMatchObject({ every: 3, unit: 'month', paused: true, lastContact: today })

  expect((await call('DELETE', `/friends/${f.id}`)).status).toBe(200)
  expect((await call('GET', '/state')).data.friends).toEqual([])
})

test('validates input', async () => {
  const call = await user()
  for (const bad of [{ name: '  ' }, { tint: 'beige' }, { every: 0 }, { every: 1.5 }, { unit: 'year' },
    { lastContact: '2026-02-30' }, { lastContact: '2999-01-01' }, { note: 'x'.repeat(281) }, { photo: 'data:text/html;base64,AAAA' }]) {
    expect((await call('POST', '/friends', person(bad))).status, JSON.stringify(bad)).toBe(400)
  }
  const { data: f } = await call('POST', '/friends', person())
  expect((await call('POST', `/friends/${f.id}/snooze`, { until: localNow('Europe/Berlin').day })).status).toBe(400)
})

test('accounts cannot see or touch each other', async () => {
  const a = await user()
  const b = await user()
  const { data: f } = await a('POST', '/friends', person({ photo: 'data:image/jpeg;base64,/9j/4AAQ' }))
  expect((await a('GET', `/friends/${f.id}/photo`)).headers.get('content-type')).toBe('image/jpeg')
  expect((await b('GET', `/friends/${f.id}/photo`)).status).toBe(404)
  expect((await b('PATCH', `/friends/${f.id}`, { name: 'Mallory' })).status).toBe(404)
  expect((await b('DELETE', `/friends/${f.id}`)).status).toBe(404)
  expect((await b('GET', '/state')).data.friends).toEqual([])
})

test('a key opens the same list on another device', async () => {
  const phone = await user()
  await phone('POST', '/friends', person({ name: 'Max' }))
  const { data } = await phone('GET', '/key')
  const laptop = env.browser()
  expect((await laptop('POST', '/link', { key: 'nope' })).status).toBe(404)
  expect((await laptop('POST', '/link', { key: data.key.toUpperCase() })).status).toBe(200)
  expect((await laptop('GET', '/state')).data.friends[0].name).toBe('Max')
})

test('only accepts real push services and stores subscriptions sealed', async () => {
  const call = await user()
  for (const endpoint of ['http://web.push.apple.com/x', 'https://169.254.169.254/x', 'https://evilpush.apple.com.attacker.dev/x', 'https://notpush.apple.com/x']) {
    expect((await call('POST', '/push', { ...device(1), endpoint })).status, endpoint).toBe(400)
  }
  expect((await call('POST', '/push', device(1))).status).toBe(200)
  const [row] = await env.db.query<{ sealed: string }>('select sealed from devices')
  expect(Buffer.from(row!.sealed, 'base64').toString()).not.toContain('apple')
})

test('adds and removes events, only for your own friends', async () => {
  const a = await user()
  const b = await user()
  const today = localNow('Europe/Berlin').day
  const later = `${Number(today.slice(0, 4)) + 1}-06-01`
  const { data: f } = await a('POST', '/friends', person())
  expect(f.events).toEqual([])

  await a('POST', `/friends/${f.id}/events`, { title: ' Moving day ', day: later })
  const { status, data } = await a('POST', `/friends/${f.id}/events`, { title: 'Exam', day: today })
  expect(status).toBe(201)
  expect(data.events).toMatchObject([{ title: 'Exam', day: today }, { title: 'Moving day', day: later }])

  for (const bad of [{ title: ' ', day: later }, { title: 'x'.repeat(81), day: later }, { title: 'Exam', day: '2020-01-01' }, { title: 'Exam' }]) {
    expect((await a('POST', `/friends/${f.id}/events`, bad)).status, JSON.stringify(bad)).toBe(400)
  }
  const path = `/friends/${f.id}/events/${data.events[0].id}`
  expect((await b('POST', `/friends/${f.id}/events`, { title: 'Hi', day: later })).status).toBe(404)
  expect((await b('DELETE', path)).status).toBe(404)
  expect((await a('DELETE', path)).data.events).toMatchObject([{ title: 'Moving day' }])
  expect((await a('GET', '/state')).data.friends[0].events).toHaveLength(1)
})

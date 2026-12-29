import { beforeAll, beforeEach, expect, test } from 'vitest'
import { remind } from '../server/remind.js'
import { device, person, setup } from './helpers.js'

let env: Awaited<ReturnType<typeof setup>>
let call: ReturnType<typeof env.browser>
beforeAll(async () => { env = await setup() })
beforeEach(async () => {
  await env.db.query('truncate accounts cascade')
  env.sent.length = 0
  for (const endpoint in env.outcomes) delete env.outcomes[endpoint]
  call = env.browser()
  await call('POST', '/start', { tz: 'Europe/Berlin' })
  await call('POST', '/push', device(1))
})

const run = (iso: string) => remind(env.db, new Date(iso), env.via)
const add = async (over = {}) => (await call('POST', '/friends', person(over))).data

// person() is due on 2026-03-08; Berlin is UTC+1 until 2026-03-29, reminders default to 10:00
test('waits for the local reminder hour, then sends exactly once', async () => {
  const f = await add({ note: 'Going to Japan' })
  expect(await run('2026-03-07T09:00:00Z')).toBe(0)
  expect(await run('2026-03-08T08:45:00Z')).toBe(0)
  expect(await run('2026-03-08T09:00:00Z')).toBe(1)
  expect(await run('2026-03-08T09:15:00Z')).toBe(0)
  expect(await run('2026-03-09T09:00:00Z')).toBe(0)
  expect(env.sent).toHaveLength(1)
  expect(env.sent[0]).toMatchObject({ url: `/f/${f.id}`, body: 'Going to Japan', badge: 1 })
  expect(env.sent[0]!.title).toContain('Alex')
})

test('reminds again after a quiet week', async () => {
  await add()
  await run('2026-03-08T09:00:00Z')
  expect(await run('2026-03-14T09:00:00Z')).toBe(0)
  expect(await run('2026-03-15T09:00:00Z')).toBe(1)
})

test('overlapping runs do not double-send', async () => {
  await add()
  await Promise.all([run('2026-03-08T09:00:00Z'), run('2026-03-08T09:00:01Z')])
  expect(env.sent).toHaveLength(1)
})

test('several due friends share one notification', async () => {
  await add()
  await add({ name: 'Max' })
  await add({ name: 'Sam', every: 6, unit: 'month' })
  await run('2026-03-08T09:00:00Z')
  expect(env.sent).toHaveLength(1)
  expect(env.sent[0]).toMatchObject({ url: '/', badge: 2, body: 'Alex and Max could use a hello.' })
})

test('snoozed friends come back on the snoozed day, paused ones never', async () => {
  const f = await add()
  const p = await add({ name: 'Paula' })
  await env.db.query(`update friends set snoozed_until = '2026-03-11' where id = $1`, [f.id])
  await call('PATCH', `/friends/${p.id}`, { paused: true })
  expect(await run('2026-03-08T09:00:00Z')).toBe(0)
  expect(await run('2026-03-11T09:00:00Z')).toBe(1)
  expect(env.sent[0]!.title).toContain('Alex')
})

test('retries within the window after a failure, but not late at night', async () => {
  await add()
  env.outcomes[device(1).endpoint] = 'failed'
  expect(await run('2026-03-08T09:00:00Z')).toBe(0)
  env.outcomes[device(1).endpoint] = 'ok'
  expect(await run('2026-03-08T21:00:00Z')).toBe(0)
  expect(await run('2026-03-08T09:15:00Z')).toBe(1)
})

test('forgets expired subscriptions and still reaches the others', async () => {
  await add()
  await call('POST', '/push', device(2))
  env.outcomes[device(1).endpoint] = 'gone'
  expect(await run('2026-03-08T09:00:00Z')).toBe(1)
  expect(env.sent.map(m => m.endpoint)).toEqual([device(2).endpoint])
  expect(await env.db.query('select 1 from devices')).toHaveLength(1)
})

const event = (friendId: string, title: string, day: string) =>
  env.db.query('insert into events (friend_id, title, day) values ($1, $2, $3::date)', [friendId, title, day])

test('announces an event once, on its day, at the chosen hour', async () => {
  const f = await add()
  await event(f.id, 'Exam', '2026-03-04')
  expect(await run('2026-03-03T09:00:00Z')).toBe(0)
  expect(await run('2026-03-04T08:45:00Z')).toBe(0)
  await Promise.all([run('2026-03-04T09:00:00Z'), run('2026-03-04T09:00:01Z')])
  expect(await run('2026-03-04T09:15:00Z')).toBe(0)
  expect(env.sent).toHaveLength(1)
  expect(env.sent[0]).toMatchObject({ title: 'Alex: Exam', url: `/f/${f.id}`, friendId: f.id })
})

test('an event goes before the regular nudge, which follows the next day', async () => {
  const f = await add()
  await event(f.id, 'Birthday', '2026-03-08')
  await run('2026-03-08T09:00:00Z')
  await run('2026-03-08T09:15:00Z')
  expect(env.sent.map(m => m.title)).toEqual(['Alex: Birthday'])
  await run('2026-03-09T09:00:00Z')
  expect(env.sent).toHaveLength(2)
})

test('an event added after the daily nudge still arrives, even for a paused friend', async () => {
  await add()
  const p = await add({ name: 'Paula', paused: true })
  await run('2026-03-08T09:00:00Z')
  await event(p.id, 'Exam', '2026-03-08')
  await run('2026-03-08T09:15:00Z')
  expect(env.sent.at(-1)!.title).toBe('Paula: Exam')
})

test('several events share one notification, and a failed one is retried', async () => {
  const f = await add()
  const m = await add({ name: 'Max' })
  await event(f.id, 'Exam', '2026-03-04')
  await event(m.id, 'Moving day', '2026-03-04')
  env.outcomes[device(1).endpoint] = 'failed'
  expect(await run('2026-03-04T09:00:00Z')).toBe(0)
  delete env.outcomes[device(1).endpoint]
  expect(await run('2026-03-04T09:15:00Z')).toBe(1)
  expect(env.sent).toHaveLength(1)
  expect(env.sent[0]).toMatchObject({ url: '/', title: 'Big day for your people' })
  expect(env.sent[0]!.body.split('\n').sort()).toEqual(['Alex: Exam', 'Max: Moving day'])
})

test('midnight announces an event as its day begins', async () => {
  expect((await call('PATCH', '/me', { remindHour: 0 })).status).toBe(200)
  const f = await add()
  await event(f.id, 'Birthday', '2026-03-04')
  expect(await run('2026-03-03T22:45:00Z')).toBe(0)
  expect(await run('2026-03-03T23:00:00Z')).toBe(1)
  expect(await run('2026-03-04T23:00:00Z')).toBe(0)
  expect(env.sent[0]).toMatchObject({ title: 'Alex: Birthday', body: expect.stringContaining('today') })
})

test('a failed 23:00 run catches up after midnight, once', async () => {
  await call('PATCH', '/me', { remindHour: 23 })
  const f = await add()
  await event(f.id, 'Exam', '2026-03-04')
  env.outcomes[device(1).endpoint] = 'failed'
  expect(await run('2026-03-04T22:00:00Z')).toBe(0)
  delete env.outcomes[device(1).endpoint]
  expect(await run('2026-03-04T23:15:00Z')).toBe(1)
  expect(await run('2026-03-04T23:30:00Z')).toBe(0)
  expect(env.sent[0]!.body).toContain('yesterday')
  expect(await run('2026-03-08T22:00:00Z')).toBe(1)
  expect(await run('2026-03-08T23:00:00Z')).toBe(0)
  expect(await run('2026-03-09T22:00:00Z')).toBe(0)
})

test('only hours on the bar are accepted', async () => {
  for (const remindHour of [5, 24, -1, 9.5]) expect((await call('PATCH', '/me', { remindHour })).status).toBe(400)
  for (const remindHour of [0, 6, 23]) expect((await call('PATCH', '/me', { remindHour })).status).toBe(200)
})

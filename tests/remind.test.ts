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

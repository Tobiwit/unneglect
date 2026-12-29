import { add, isDay, localNow } from '../shared/schedule.js'
import { MARKS, TINTS, UNITS, type FriendInput, type State } from '../shared/types.js'
import type { Db } from './db.js'
import { getFriend, listFriends, toFriend } from './friends.js'
import { deliver, readSubscription, saveDevice, send, type Send } from './push.js'
import { cleanKey, hash, newKey } from './vault.js'

const COOKIE = 'unneglect'
const MAX_FRIENDS = 200
const MAX_EVENTS = 50
const MAX_PHOTO = 120_000 // base64 characters, ~90 KB
const MAX_BODY = 200_000
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

class Fail extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

interface Account {
  id: string
  tz: string
  remindHour: number
}

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(data, { status, headers: { 'cache-control': 'no-store', ...headers } })

function setCookie(req: Request, value: string, maxAge = 400 * 86_400) {
  const secure = new URL(req.url).protocol === 'https:' || req.headers.get('x-forwarded-proto') === 'https'
  return { 'set-cookie': `${COOKIE}=${value}; Path=/api; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}` }
}

const readCookie = (req: Request) =>
  req.headers.get('cookie')?.split(/;\s*/).find(c => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1)

async function findAccount(db: Db, key: string | undefined): Promise<Account | undefined> {
  if (!key) return
  return (await db.query<Account>('select id, tz, remind_hour as "remindHour" from accounts where key_hash = $1', [hash(key)]))[0]
}

async function readBody(req: Request): Promise<Record<string, unknown>> {
  // A JSON content type can't be sent cross-site without a CORS preflight.
  if (!req.headers.get('content-type')?.startsWith('application/json')) throw new Fail(415, 'Expected JSON')
  const text = await req.text()
  if (text.length > MAX_BODY) throw new Fail(413, 'That is too large')
  try {
    const value = JSON.parse(text)
    if (value && typeof value === 'object' && !Array.isArray(value)) return value
  } catch {}
  throw new Fail(400, 'Malformed request')
}

function readTz(value: unknown): string {
  if (typeof value === 'string' && value.length <= 64) {
    try {
      new Intl.DateTimeFormat('en', { timeZone: value })
      return value
    } catch {}
  }
  return 'UTC'
}

const checks: { [K in keyof FriendInput]: (v: unknown, today: string) => boolean } = {
  name: v => typeof v === 'string' && v.trim().length > 0 && v.length <= 60,
  tint: v => TINTS.includes(v as never),
  mark: v => MARKS.includes(v as never),
  photo: v => v === null || (typeof v === 'string' && v.length <= MAX_PHOTO && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(v)),
  every: v => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 365,
  unit: v => UNITS.includes(v as never),
  note: v => typeof v === 'string' && v.length <= 280,
  lastContact: (v, today) => isDay(v) && v <= today && v >= '1950-01-01',
  snoozedUntil: (v, today) => v === null || (isDay(v) && v <= add(today, 24, 'month')),
  paused: v => typeof v === 'boolean',
}

const columns: Record<Exclude<keyof FriendInput, 'photo'>, string> = {
  name: 'name', tint: 'tint', mark: 'mark', every: 'every', unit: 'unit', note: 'note',
  lastContact: 'last_contact', snoozedUntil: 'snoozed_until', paused: 'paused',
}

/** Validates known fields and returns them as column/value pairs. */
function readFriend(body: Record<string, unknown>, today: string, required: (keyof FriendInput)[] = []) {
  const values: Record<string, unknown> = {}
  for (const key of required) if (!(key in body)) throw new Fail(400, `Missing ${key}`)
  for (const key of Object.keys(checks) as (keyof FriendInput)[]) {
    if (!(key in body)) continue
    const value = body[key]
    if (!checks[key](value, today)) throw new Fail(400, `That ${key} doesn't work`)
    if (key === 'photo') {
      values.photo = typeof value === 'string' ? value.slice(value.indexOf(',') + 1) : null
      values.photo_v = typeof value === 'string' ? hash(value).slice(0, 12) : null
    } else {
      values[columns[key]] = typeof value === 'string' ? value.trim() : value
    }
  }
  return values
}

export async function handle(req: Request, db: Db, via: Send = send): Promise<Response> {
  try {
    return await route(req, db, via)
  } catch (error) {
    if (error instanceof Fail) return json({ error: error.message }, error.status)
    console.error(error)
    return json({ error: 'Something broke on our side' }, 500)
  }
}

async function route(req: Request, db: Db, via: Send): Promise<Response> {
  const path = new URL(req.url).pathname.replace(/^\/api/, '')
  const on = (method: string, pattern: string) => req.method === method && path === pattern
  const key = readCookie(req)

  if (on('POST', '/start')) {
    if (await findAccount(db, key)) return json({ ok: true })
    const { tz } = await readBody(req)
    const fresh = newKey()
    await db.query('insert into accounts (key_hash, tz) values ($1, $2)', [hash(fresh), readTz(tz)])
    return json({ ok: true }, 201, setCookie(req, fresh))
  }

  if (on('POST', '/link')) {
    const given = cleanKey(String((await readBody(req)).key ?? ''))
    if (!(await findAccount(db, given))) throw new Fail(404, "That key doesn't match anyone's people")
    return json({ ok: true }, 200, setCookie(req, given))
  }

  const me = await findAccount(db, key)
  if (!me) throw new Fail(401, 'No people here yet')
  const today = localNow(me.tz).day

  if (on('GET', '/state')) {
    const state: State = {
      tz: me.tz,
      remindHour: me.remindHour,
      vapidKey: process.env.VAPID_PUBLIC_KEY ?? '',
      friends: (await listFriends(db, me.id)).map(toFriend),
    }
    return json(state, 200, setCookie(req, key!)) // rolling expiry
  }

  if (on('GET', '/key')) return json({ key: key!.match(/.{4}/g)!.join('-') })

  if (on('PATCH', '/me')) {
    const body = await readBody(req)
    const hour = body.remindHour ?? me.remindHour
    if (!Number.isInteger(hour) || (hour !== 0 && (hour as number) < 6) || (hour as number) > 23) throw new Fail(400, "That time doesn't work")
    await db.query('update accounts set remind_hour = $2, tz = $3 where id = $1', [me.id, hour, 'tz' in body ? readTz(body.tz) : me.tz])
    return json({ ok: true })
  }

  if (on('DELETE', '/me')) {
    await db.query('delete from accounts where id = $1', [me.id])
    return json({ ok: true }, 200, setCookie(req, '', 0))
  }

  if (on('POST', '/leave')) return json({ ok: true }, 200, setCookie(req, '', 0))

  if (path === '/push' || path === '/push/test' || path === '/push/remove') {
    if (req.method !== 'POST') throw new Fail(405, 'Method not allowed')
    const sub = readSubscription(await readBody(req))
    if (!sub) throw new Fail(400, "This browser's push service isn't supported")
    if (path === '/push/remove') {
      await db.query('delete from devices where endpoint_hash = $1 and account_id = $2', [hash(sub.endpoint), me.id])
      return json({ ok: true })
    }
    await saveDevice(db, me.id, sub)
    if (path === '/push') return json({ ok: true })
    const outcome = await deliver(db, me.id, {
      title: "Knock knock. It's working.",
      body: "This is how you'll hear about your people.",
      url: '/',
    }, via, hash(sub.endpoint))
    if (outcome !== 'ok') throw new Fail(502, "The push service didn't accept it. Try turning nudges off and on.")
    return json({ ok: true })
  }

  if (on('POST', '/friends')) {
    const values = readFriend(await readBody(req), today, ['name', 'tint', 'mark', 'every', 'unit', 'lastContact'])
    const [{ n } = { n: 0 }] = await db.query<{ n: number }>('select count(*)::int as n from friends where account_id = $1', [me.id])
    if (n >= MAX_FRIENDS) throw new Fail(409, `${MAX_FRIENDS} people is the limit. You're doing fine.`)
    const names = ['account_id', ...Object.keys(values)]
    const [row] = await db.query<{ id: string }>(
      `insert into friends (${names.join()}) values (${names.map((_, i) => `$${i + 1}`).join()}) returning id`,
      [me.id, ...Object.values(values)],
    )
    return json(toFriend((await getFriend(db, me.id, row!.id))!), 201)
  }

  const [, id, action, eventId] = path.match(/^\/friends\/([^/]+)(?:\/(\w+)(?:\/([^/]+))?)?$/) ?? []
  if (!id || !UUID.test(id)) throw new Fail(404, 'Not found')

  if (req.method === 'GET' && action === 'photo') {
    const [row] = await db.query<{ photo: string | null }>('select photo from friends where account_id = $1 and id = $2', [me.id, id])
    if (!row?.photo) throw new Fail(404, 'No photo')
    return new Response(Buffer.from(row.photo, 'base64'), {
      headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=31536000, immutable' },
    })
  }

  const friend = await getFriend(db, me.id, id)
  if (!friend) throw new Fail(404, "They're not on your list any more")

  if (req.method === 'POST' && action === 'contact') {
    await db.query('update friends set last_contact = $2::date, snoozed_until = null where id = $1', [id, today])
    return json(toFriend((await getFriend(db, me.id, id))!))
  }

  if (req.method === 'POST' && action === 'snooze') {
    const { until } = await readBody(req)
    if (!isDay(until) || until <= today || until > add(today, 24, 'month')) throw new Fail(400, 'Pick a day after today')
    await db.query('update friends set snoozed_until = $2::date where id = $1', [id, until])
    return json(toFriend((await getFriend(db, me.id, id))!))
  }

  if (req.method === 'POST' && action === 'events' && !eventId) {
    const { title, day } = await readBody(req)
    if (typeof title !== 'string' || !title.trim() || title.length > 80) throw new Fail(400, 'Give the event a short title')
    if (!isDay(day) || day < today || day > add(today, 60, 'month')) throw new Fail(400, 'Pick today or a later day')
    if (friend.events.length >= MAX_EVENTS) throw new Fail(409, `${MAX_EVENTS} events per person is the limit`)
    await db.query('insert into events (friend_id, title, day) values ($1, $2, $3::date)', [id, title.trim(), day])
    return json(toFriend((await getFriend(db, me.id, id))!), 201)
  }

  if (req.method === 'DELETE' && action === 'events' && eventId && UUID.test(eventId)) {
    await db.query('delete from events where id = $1 and friend_id = $2', [eventId, id])
    return json(toFriend((await getFriend(db, me.id, id))!))
  }

  if (req.method === 'PATCH' && !action) {
    const values = readFriend(await readBody(req), today)
    const names = Object.keys(values)
    if (names.length) {
      await db.query(`update friends set ${names.map((n, i) => `${n} = $${i + 2}`).join()} where id = $1`, [id, ...Object.values(values)])
    }
    return json(toFriend((await getFriend(db, me.id, id))!))
  }

  if (req.method === 'DELETE' && !action) {
    await db.query('delete from friends where id = $1', [id])
    return json({ ok: true })
  }

  throw new Fail(404, 'Not found')
}

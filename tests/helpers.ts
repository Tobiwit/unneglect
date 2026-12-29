import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { generateVAPIDKeys } from 'web-push'
import { handle } from '../server/app.js'
import type { Db } from '../server/db.js'
import type { Message, Outcome, Send } from '../server/push.js'

export async function setup() {
  const keys = generateVAPIDKeys()
  process.env.VAPID_PUBLIC_KEY = keys.publicKey
  process.env.VAPID_PRIVATE_KEY = keys.privateKey

  const pg = await PGlite.create()
  await pg.exec(await readFile('server/schema.sql', 'utf8'))
  const db: Db = { query: async (sql, params) => (await pg.query(sql, params)).rows as never }

  const sent: (Message & { endpoint: string })[] = []
  const outcomes: Record<string, Outcome> = {}
  const via: Send = async (sub, message) => {
    const outcome = outcomes[sub.endpoint] ?? 'ok'
    if (outcome === 'ok') sent.push({ ...message, endpoint: sub.endpoint })
    return outcome
  }

  /** A browser with its own cookie jar. */
  const browser = () => {
    let cookie = ''
    return async (method: string, path: string, body?: unknown) => {
      const res = await handle(new Request(`http://localhost/api${path}`, {
        method,
        headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      }), db, via)
      const set = res.headers.get('set-cookie')
      if (set) cookie = set.split(';')[0]!
      const type = res.headers.get('content-type') ?? ''
      return { status: res.status, headers: res.headers, data: type.includes('json') ? await res.json() as any : null }
    }
  }
  return { db, sent, outcomes, via, browser }
}

export const device = (n: number) => ({
  endpoint: `https://web.push.apple.com/device-${n}`,
  keys: { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) },
})

export const person = (over = {}) => ({
  name: 'Alex', tint: 'blue', mark: 'arrow', every: 1, unit: 'week', lastContact: '2026-03-01', ...over,
})

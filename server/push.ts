import { sendNotification } from 'web-push'
import type { Db } from './db.js'
import { hash, open, seal } from './vault.js'

export interface Subscription {
  endpoint: string
  keys: { p256dh: string; auth: string }
}

export interface Message {
  title: string
  body: string
  url: string
  /** friends currently due, for the app badge */
  badge?: number
  /** notifications with the same tag replace each other */
  tag?: string
  /** set when it's about one friend, enables quick actions */
  friendId?: string
  snoozeUntil?: string
}

export type Outcome = 'ok' | 'gone' | 'failed'
export type Send = (sub: Subscription, message: Message) => Promise<Outcome>

const MAX_FAILURES = 20

// Only real push services, so a forged subscription can't make us call arbitrary hosts.
const PUSH_HOSTS = [
  'push.apple.com', 'googleapis.com', 'push.services.mozilla.com', 'notify.windows.com',
]

export function readSubscription(value: unknown): Subscription | null {
  const sub = value as Partial<Subscription> | null
  if (typeof sub?.endpoint !== 'string' || sub.endpoint.length > 2048) return null
  const { p256dh, auth } = sub.keys ?? {}
  if (typeof p256dh !== 'string' || typeof auth !== 'string' || p256dh.length > 200 || auth.length > 100) return null
  if (!URL.canParse(sub.endpoint)) return null
  const url = new URL(sub.endpoint)
  if (url.protocol !== 'https:' || url.port) return null
  if (!PUSH_HOSTS.some(h => url.hostname === h || url.hostname.endsWith(`.${h}`))) return null
  return { endpoint: sub.endpoint, keys: { p256dh, auth } }
}

export async function saveDevice(db: Db, accountId: string, sub: Subscription) {
  await db.query(
    `insert into devices (endpoint_hash, account_id, sealed) values ($1, $2, $3)
     on conflict (endpoint_hash) do update set account_id = $2, sealed = $3, failures = 0`,
    [hash(sub.endpoint), accountId, seal(sub)],
  )
}

export const send: Send = async (sub, message) => {
  try {
    await sendNotification(sub, JSON.stringify(message), {
      TTL: 12 * 3600,
      timeout: 10_000,
      vapidDetails: {
        subject: process.env.VAPID_SUBJECT || `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL ?? 'example.com'}`,
        publicKey: process.env.VAPID_PUBLIC_KEY!,
        privateKey: process.env.VAPID_PRIVATE_KEY!,
      },
    })
    return 'ok'
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode
    if (status === 404 || status === 410) return 'gone'
    console.error('push failed', status ?? (error as Error).message)
    return 'failed'
  }
}

/** Sends to every device of an account and forgets the dead ones. */
export async function deliver(db: Db, accountId: string, message: Message, via: Send, only?: string): Promise<Outcome> {
  const devices = await db.query<{ endpoint_hash: string; sealed: string }>(
    'select endpoint_hash, sealed from devices where account_id = $1 and ($2::text is null or endpoint_hash = $2)',
    [accountId, only ?? null],
  )
  const outcomes = await Promise.all(devices.map(async d => {
    let sub: Subscription
    try {
      sub = open<Subscription>(d.sealed)
    } catch {
      await db.query('delete from devices where endpoint_hash = $1', [d.endpoint_hash]) // sealed with an old VAPID key
      return 'gone' as const
    }
    const outcome = await via(sub, message)
    if (outcome === 'gone') {
      await db.query('delete from devices where endpoint_hash = $1', [d.endpoint_hash])
    } else if (outcome === 'failed') {
      await db.query('update devices set failures = failures + 1 where endpoint_hash = $1', [d.endpoint_hash])
      await db.query('delete from devices where endpoint_hash = $1 and failures >= $2', [d.endpoint_hash, MAX_FAILURES])
    } else {
      await db.query('update devices set failures = 0 where endpoint_hash = $1 and failures > 0', [d.endpoint_hash])
    }
    return outcome
  }))
  if (outcomes.includes('ok')) return 'ok'
  return outcomes.includes('failed') ? 'failed' : 'gone'
}

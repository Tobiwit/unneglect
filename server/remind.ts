import { add, bySoonest, localNow, needsNudge, nextOn } from '../shared/schedule.js'
import { compose, composeEvents, type DueEvent } from './copy.js'
import type { Db } from './db.js'
import { listFriends, toFriend } from './friends.js'
import { deliver, send, type Send } from './push.js'

// Late or failed runs may catch up for this long; after that, wait for tomorrow.
const WINDOW_HOURS = 3

interface Account {
  id: string
  tz: string
  remind_hour: number
  pushed_on: string | null
}

export async function remind(db: Db, now = new Date(), via: Send = send): Promise<number> {
  const accounts = await db.query<Account>(
    `select id, tz, remind_hour, pushed_on::text from accounts a
     where exists (select 1 from devices d where d.account_id = a.id)`,
  )
  let sent = 0
  for (const account of accounts) {
    try {
      if (await remindAccount(db, account, now, via)) sent++
    } catch (error) {
      console.error('reminder failed for account', account.id, error)
    }
  }
  return sent
}

async function remindAccount(db: Db, account: Account, now: Date, via: Send): Promise<boolean> {
  const local = localNow(account.tz, now)
  const late = local.hour + 24 < account.remind_hour + WINDOW_HOURS // still catching up on yesterday evening
  const day = late ? add(local.day, -1, 'day') : local.day
  const hour = late ? local.hour + 24 : local.hour
  if (hour < account.remind_hour || hour >= account.remind_hour + WINDOW_HOURS) return false
  // Events have a fixed day, so they go first and the regular nudge waits until tomorrow.
  if (await announceEvents(db, account, day, late, via)) return true
  if (account.pushed_on === day) return false

  const friends = await listFriends(db, account.id)
  const due = friends.filter(f => needsNudge(f, f.notifiedOn, day))
  if (!due.length) return false
  due.sort((a, b) => bySoonest(toFriend(a), toFriend(b)))

  // Atomic claim: overlapping or duplicate scheduler runs can't both send.
  const claimed = await db.query(
    'update accounts set pushed_on = $2 where id = $1 and pushed_on is distinct from $2::date returning id',
    [account.id, day],
  )
  if (!claimed.length) return false

  const overdue = friends.filter(f => { const n = nextOn(f); return n && n <= day }).length
  const outcome = await deliver(db, account.id, compose(due, day, overdue), via)
  if (outcome !== 'ok') {
    await db.query('update accounts set pushed_on = $2::date where id = $1', [account.id, account.pushed_on])
    return false
  }
  await db.query(`update friends set notified_on = $2::date where id = any(string_to_array($1, ',')::uuid[])`, [due.map(f => f.id).join(), day])
  return true
}

async function announceEvents(db: Db, account: Account, day: string, late: boolean, via: Send): Promise<boolean> {
  // Marking and reading in one statement keeps overlapping runs from sending twice.
  const events = await db.query<DueEvent>(
    `update events e set notified = true from friends f
     where f.id = e.friend_id and f.account_id = $1 and e.day = $2::date and not e.notified
     returning e.id, e.title, f.id as "friendId", f.name`,
    [account.id, day],
  )
  if (!events.length) return false
  const outcome = await deliver(db, account.id, composeEvents(events, day, late), via)
  if (outcome !== 'ok') {
    await db.query(`update events set notified = false where id = any(string_to_array($1, ',')::uuid[])`, [events.map(e => e.id).join()])
    return false
  }
  await db.query('update accounts set pushed_on = $2::date where id = $1', [account.id, day])
  return true
}

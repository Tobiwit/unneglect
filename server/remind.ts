import { bySoonest, localNow, needsNudge, nextOn } from '../shared/schedule.js'
import { compose } from './copy.js'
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
  const { day, hour } = localNow(account.tz, now)
  if (hour < account.remind_hour || hour >= account.remind_hour + WINDOW_HOURS) return false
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

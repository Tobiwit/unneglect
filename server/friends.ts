import type { Friend } from '../shared/types.js'
import type { Db } from './db.js'

export interface FriendRow extends Omit<Friend, 'photo'> {
  photoV: string | null
  notifiedOn: string | null
}

// Dates are cast to text so drivers never turn them into timezone-shifted Date objects.
const COLUMNS = `id, name, tint, mark, photo_v as "photoV", every, unit, note, paused,
  last_contact::text as "lastContact", snoozed_until::text as "snoozedUntil", notified_on::text as "notifiedOn",
  coalesce((select json_agg(json_build_object('id', e.id, 'title', e.title, 'day', e.day::text) order by e.day, e.created_at)
    from events e where e.friend_id = friends.id and e.day >= current_date - 1), '[]') as events` // -1: UTC can be a day ahead

export const listFriends = (db: Db, accountId: string) =>
  db.query<FriendRow>(`select ${COLUMNS} from friends where account_id = $1`, [accountId])

export async function getFriend(db: Db, accountId: string, id: string): Promise<FriendRow | undefined> {
  return (await db.query<FriendRow>(`select ${COLUMNS} from friends where account_id = $1 and id = $2`, [accountId, id]))[0]
}

export function toFriend({ photoV, notifiedOn: _, ...f }: FriendRow): Friend {
  return { ...f, photo: photoV && `/api/friends/${f.id}/photo?v=${photoV}` }
}

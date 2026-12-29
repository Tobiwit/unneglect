import type { Day } from '../shared/types.js'
import { add, daysBetween } from '../shared/schedule.js'
import type { FriendRow } from './friends.js'
import type { Message } from './push.js'

const SOLO = [
  (n: string) => `It's been a while since you talked to ${n}.`,
  (n: string) => `Remember ${n} exists?`,
  (n: string) => `Your people miss you. Well, ${n} probably does.`,
  (n: string) => `A little human interaction wouldn't hurt. Try ${n}.`,
  (n: string) => `Somewhere, ${n} is wondering how you are.`,
  (n: string) => `${n} would probably like a text.`,
]

const GROUP = [
  'Your people miss you. Well, probably.',
  "A little human interaction wouldn't hurt.",
  'A few people would like to hear from you.',
]

function seed(text: string) {
  let h = 0
  for (const c of text) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return h
}

function names(list: string[]) {
  if (list.length <= 3) return `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`
  return `${list.slice(0, 2).join(', ')} and ${list.length - 2} others`
}

export interface DueEvent {
  id: string
  friendId: string
  name: string
  title: string
}

export function composeEvents(events: DueEvent[], day: Day, late = false): Message {
  const [e] = events as [DueEvent]
  const onePerson = events.every(x => x.friendId === e.friendId)
  const common = { tag: `event-${day}`, url: onePerson ? `/f/${e.friendId}` : '/', ...(onePerson && { friendId: e.friendId }) }
  if (events.length === 1) return { ...common, title: `${e.name}: ${e.title}`, body: late ? 'It was yesterday. Still a good moment to ask.' : "It's today. Good moment to say something." }
  return {
    ...common,
    title: onePerson ? `Big day for ${e.name}` : 'Big day for your people',
    body: events.map(x => (onePerson ? x.title : `${x.name}: ${x.title}`)).join('\n'),
  }
}

export function compose(due: FriendRow[], today: Day, badge: number): Message {
  if (due.length > 1) {
    return {
      title: GROUP[seed(today) % GROUP.length]!,
      body: `${names(due.map(f => f.name))} could use a hello.`,
      url: '/',
      badge,
    }
  }
  const f = due[0]!
  const days = daysBetween(f.lastContact, today)
  return {
    title: SOLO[seed(f.id + today) % SOLO.length]!(f.name),
    body: f.note || `Last contact: ${days} day${days === 1 ? '' : 's'} ago.`,
    url: `/f/${f.id}`,
    badge,
    friendId: f.id,
    snoozeUntil: add(today, 3, 'day'),
  }
}

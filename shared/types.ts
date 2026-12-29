export const TINTS = ['blue', 'pink', 'yellow', 'violet', 'cyan'] as const
export const MARKS = ['arrow', 'dot', 'star', 'smile', 'zig', 'bars', 'dots', 'chevrons'] as const
export const UNITS = ['day', 'week', 'month'] as const

export type Tint = (typeof TINTS)[number]
export type Mark = (typeof MARKS)[number]
export type Unit = (typeof UNITS)[number]

/** Calendar date, YYYY-MM-DD, in the user's own timezone. */
export type Day = string

export interface Rhythm {
  every: number
  unit: Unit
}

export interface FriendEvent {
  id: string
  title: string
  day: Day
}

export interface Friend extends Rhythm {
  id: string
  name: string
  tint: Tint
  mark: Mark
  photo: string | null
  note: string
  lastContact: Day
  snoozedUntil: Day | null
  paused: boolean
  /** upcoming only, soonest first */
  events: FriendEvent[]
}

/** What the client may send; `photo` is a JPEG data URL, or null to remove it. */
export type FriendInput = Omit<Friend, 'id' | 'events'>

export interface State {
  remindHour: number
  tz: string
  vapidKey: string
  friends: Friend[]
}

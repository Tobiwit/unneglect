import { computed, signal } from '@preact/signals'
import { localNow } from '../shared/schedule.js'
import type { Friend, FriendInput, State } from '../shared/types.js'
import { api, ApiError } from './api.js'
import { finish } from './router.js'

const CACHE = 'unneglect:state:2' // bump when the shape of State changes
export const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'

function cached(): State | null {
  try {
    return JSON.parse(localStorage.getItem(CACHE) ?? 'null')
  } catch {
    return null
  }
}

/** Last known state is shown right away; `loading` is only true when there is none. */
export const state = signal<State | null>(cached())
export const loading = signal(!state.value)
export const failed = signal(false)
export const today = signal(localNow(tz).day)
export const friends = computed(() => state.value?.friends ?? [])
export const friend = (id: string) => friends.value.find(f => f.id === id)

export interface Toast {
  text: string
  undo?: () => void
}
export const toast = signal<Toast | null>(null)
let toastTimer = 0

export function say(text: string, undo?: () => void) {
  toast.value = { text, undo }
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => (toast.value = null), undo ? 7000 : 4000)
}

function commit(next: State | null) {
  state.value = next
  if (next) localStorage.setItem(CACHE, JSON.stringify(next))
  else localStorage.removeItem(CACHE)
}

function put(f: Friend) {
  if (!state.value) return
  const rest = state.value.friends.filter(x => x.id !== f.id)
  commit({ ...state.value, friends: [...rest, f] })
}

/** Runs a change and reports failure; returns undefined when it did not go through. */
export async function attempt<T>(work: () => Promise<T>): Promise<T | undefined> {
  try {
    return await work()
  } catch (error) {
    say(error instanceof ApiError ? error.message : 'That did not work. Try again?')
  }
}

export async function refresh() {
  today.value = localNow(tz).day
  try {
    const next = await api<State>('GET', '/state')
    commit(next)
    failed.value = false
    if (next.tz !== tz) void api('PATCH', '/me', { tz }).catch(() => {})
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) commit(null)
    else failed.value = true
  }
  loading.value = false
}

async function ensureAccount() {
  if (state.value) return
  await api('POST', '/start', { tz })
  commit(await api<State>('GET', '/state'))
}

export async function addFriend(input: Partial<FriendInput>) {
  await ensureAccount()
  const f = await api<Friend>('POST', '/friends', input)
  return { friend: f, reveal: () => put(f) }
}

export async function editFriend(id: string, change: Partial<FriendInput>) {
  put(await api<Friend>('PATCH', `/friends/${id}`, change))
}

export async function contact(f: Friend) {
  const next = await api<Friend>('POST', `/friends/${f.id}/contact`)
  const undo = () => void attempt(() => editFriend(f.id, { lastContact: f.lastContact, snoozedUntil: f.snoozedUntil }))
  return { next, reveal: () => put(next), undo }
}

export async function snooze(f: Friend, until: string) {
  put(await api<Friend>('POST', `/friends/${f.id}/snooze`, { until }))
}

export async function addEvent(f: Friend, title: string, day: string) {
  put(await api<Friend>('POST', `/friends/${f.id}/events`, { title, day }))
}

export async function removeEvent(f: Friend, id: string) {
  put(await api<Friend>('DELETE', `/friends/${f.id}/events/${id}`))
}

export async function removeFriend(f: Friend) {
  await api('DELETE', `/friends/${f.id}`)
  await finish('/', { top: true })
  if (state.value) commit({ ...state.value, friends: state.value.friends.filter(x => x.id !== f.id) })
}

export async function setHour(remindHour: number) {
  await api('PATCH', '/me', { remindHour })
  if (state.value) commit({ ...state.value, remindHour })
}

export async function link(key: string) {
  await api('POST', '/link', { key })
  loading.value = true
  await refresh()
  await finish('/', { top: true })
}

export async function wipe() {
  await api('DELETE', '/me')
  commit(null)
  await finish('/', { top: true })
}

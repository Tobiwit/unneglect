import { signal } from '@preact/signals'
import { api } from './api.js'
import { state } from './store.js'

export const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
export const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

/** iOS only exposes Web Push to apps on the Home Screen. */
export const needsInstall = ios && !standalone
const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

export type PushState = 'unsupported' | 'off' | 'on' | 'denied'
export const push = signal<PushState>('off')

const OFF = 'unneglect:nudges-off'

async function current() {
  const worker = await navigator.serviceWorker.ready
  return worker.pushManager.getSubscription()
}

async function subscribe() {
  const worker = await navigator.serviceWorker.ready
  const old = await worker.pushManager.getSubscription()
  const key = state.value!.vapidKey
  if (old && encode(old.options.applicationServerKey) !== key) await old.unsubscribe() // key was rotated
  const sub = await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  await api('POST', '/push', sub)
  push.value = 'on'
}

const encode = (key: ArrayBuffer | null) =>
  key ? btoa(String.fromCharCode(...new Uint8Array(key))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : ''

/** Call only from a tap: this is what shows the permission prompt. */
export async function enable() {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') {
    push.value = permission === 'denied' ? 'denied' : 'off'
    return
  }
  localStorage.removeItem(OFF)
  await subscribe()
}

export async function disable() {
  const sub = await current()
  localStorage.setItem(OFF, '1')
  push.value = 'off'
  if (!sub) return
  await api('POST', '/push/remove', sub).catch(() => {})
  await sub.unsubscribe()
}

export async function test() {
  const sub = await current()
  if (sub) await api('POST', '/push/test', sub)
}

/** On launch: re-registers this device if the browser or server dropped its subscription. */
export async function sync() {
  if (!supported) return void (push.value = 'unsupported')
  if (Notification.permission === 'denied') return void (push.value = 'denied')
  if (Notification.permission !== 'granted' || localStorage.getItem(OFF) || !state.value) return void (push.value = 'off')
  await subscribe().catch(() => (push.value = 'off'))
}

export function badge(count: number) {
  if (!('setAppBadge' in navigator) || Notification.permission !== 'granted') return
  void (count ? navigator.setAppBadge(count) : navigator.clearAppBadge()).catch(() => {})
}

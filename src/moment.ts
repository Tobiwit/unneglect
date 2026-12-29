import { signal } from '@preact/signals'
import type { Friend } from '../shared/types.js'
import { finish } from './router.js'
import { attempt, contact, say, today } from './store.js'
import { ahead } from './words.js'
import { nextOn } from '../shared/schedule.js'

/** The "I've texted them" moment: fuse, fill the screen, land back in the overview. */
export const moment = signal<{ friend: Friend; phase: 'fuse' | 'fill'; line: string } | null>(null)

const wait = (ms: number) => new Promise(done => setTimeout(done, ms))
let resolveFill = () => {}
export const skip = () => resolveFill()

export async function texted(friend: Friend) {
  if (moment.value) return
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  moment.value = { friend, phase: 'fuse', line: '' }
  scrollTo({ top: 0 })
  const [done] = await Promise.all([attempt(() => contact(friend)), wait(calm ? 0 : 520)])
  if (!done) {
    moment.value = null
    return
  }
  const next = nextOn(done.next)
  const line = next ? `Next nudge ${ahead(next, today.value)}.` : 'No nudges while paused.'
  if (!calm) {
    moment.value = { friend, phase: 'fill', line }
    await Promise.race([wait(1500), new Promise<void>(r => (resolveFill = r))])
  }
  done.reveal()
  await finish('/', { top: true })
  moment.value = null
  say(`${friend.name}: ${line.charAt(0).toLowerCase()}${line.slice(1)}`, done.undo)
}

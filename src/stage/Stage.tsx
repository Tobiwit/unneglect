import { signal, useSignal, useSignalEffect } from '@preact/signals'
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks'
import type { Friend } from '../../shared/types.js'
import { moment } from '../moment.js'
import { go, route } from '../router.js'
import { friend, friends, loading, today } from '../store.js'
import { ahead, isDue } from '../words.js'
import { nextOn } from '../../shared/schedule.js'
import { Engine, type Tile } from './engine.js'
import type { Box } from './pack.js'
import { fillScene, formScene, friendScene, fuseScene, homeScene, loopScene, settingsScene, tileId, type Draft } from './scenes.js'

/** The person being added or edited, mirrored live into the mosaic. */
export const draft = signal<Draft | null>(null)
export const settingsSeed = signal(0)

let engine: Engine | null = null
let canvas: HTMLCanvasElement | null = null

/** Opens a friend and lets their tile grow out of the tapped element. */
export function openFriend(f: Friend, from?: Element | null) {
  const el = from?.getBoundingClientRect()
  go(`/f/${f.id}`)
  if (!engine || !canvas || !el) return
  const origin = canvas.getBoundingClientRect()
  const wide = matchMedia('(min-width: 860px)').matches
  const box = { x: el.left - origin.left, y: el.top - (wide ? origin.top : 0), w: el.width, h: el.height }
  engine.place(tileId(f.id), box, { id: tileId(f.id), box, tint: f.tint, glyph: f.mark, photo: f.photo })
}

export const renameTile = (from: string, to: string) => engine?.rename(from, to)

interface Hit {
  id: string
  box: Box
  label: string
  tap: () => void
}

export function Stage() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const area = useRef<HTMLDivElement>(null)
  const step = useSignal(0)
  const pressed = useSignal<string | null>(null)
  const hits = useSignal<Hit[]>([])
  const drawn = useRef('')

  const { name } = route.value
  const empty = name === 'home' && !friends.value.length
  const looping = empty || (loading.value && !friends.value.length)
  const kind = empty ? 'empty' : name

  useLayoutEffect(() => {
    canvas = canvasRef.current!
    engine = new Engine(canvas)
    const observer = new ResizeObserver(() => {
      engine!.resize()
      if (measure()?.key !== drawn.current) compose(true) // a plain resize should not look like an animation
    })
    observer.observe(area.current!)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!looping || engine!.still.matches) return
    const timer = setInterval(() => { if (!document.hidden) step.value++ }, loading.value ? 900 : 1900)
    return () => clearInterval(timer)
  }, [looping, loading.value])

  function measure() {
    if (!area.current || !canvas) return null
    const a = area.current.getBoundingClientRect()
    const o = canvas.getBoundingClientRect()
    if (!a.width) return null
    const box: Box = { x: a.left - o.left, y: a.top - o.top, w: a.width, h: a.height }
    return { box, screen: { x: 0, y: 0, w: o.width, h: o.height }, key: Object.values(box).map(Math.round).join() }
  }

  function compose(snap = false) {
    const m = measure()
    if (!engine || !m) return
    drawn.current = m.key
    const { box, screen } = m
    const at = route.value
    const day = today.value
    const cheer = moment.value
    let tiles: Tile[]
    let taps: Hit[] = []

    if (cheer) {
      tiles = cheer.phase === 'fuse' ? fuseScene(cheer.friend, box) : fillScene(cheer.friend, screen)
    } else if ((at.name === 'add' || at.name === 'edit') && draft.value) {
      tiles = formScene(draft.value, box)
    } else if (at.name === 'friend' && friend(at.id)) {
      tiles = friendScene(friend(at.id)!, day, box)
    } else if (at.name === 'settings') {
      tiles = settingsScene(box, settingsSeed.value)
    } else if (at.name === 'home' && friends.value.length) {
      tiles = homeScene(friends.value, day, box, pressed.value)
      const relative = (t: Tile): Box => ({ ...t.box, x: t.box.x - box.x, y: t.box.y - box.y })
      taps = tiles.flatMap((t): Hit[] => {
        if (t.id === 'add') return [{ id: t.id, box: relative(t), label: 'Add someone', tap: () => go('/add') }]
        const f = friends.value.find(x => tileId(x.id) === t.id)
        if (!f) return []
        const next = nextOn(f)!
        const when = isDue(f, day) ? 'could use a hello' : `next reminder ${ahead(next, day)}`
        return [{ id: t.id, box: relative(t), label: `${f.name}, ${when}`, tap: () => openFriend(f) }]
      })
    } else {
      tiles = loopScene(step.value, box)
    }
    engine.show(tiles, { snap })
    hits.value = taps
  }

  useSignalEffect(() => {
    void [step.value, pressed.value, draft.value, moment.value, route.value, friends.value, today.value, settingsSeed.value]
    compose()
  })
  useLayoutEffect(() => compose(), [kind]) // the stage height just changed

  const cheer = moment.value
  return (
    <>
      <canvas ref={canvasRef} class={`canvas ${cheer ? 'over' : ''}`} aria-hidden="true" />
      <div ref={area} class={`stage ${kind}`}>
        {hits.value.map(h => (
          <button
            key={h.id}
            class="hit"
            aria-label={h.label}
            style={{ left: `${h.box.x}px`, top: `${h.box.y}px`, width: `${h.box.w}px`, height: `${h.box.h}px` }}
            onPointerDown={() => (pressed.value = h.id)}
            onPointerUp={() => (pressed.value = null)}
            onPointerCancel={() => (pressed.value = null)}
            onPointerLeave={() => (pressed.value = null)}
            onClick={h.tap}
          />
        ))}
      </div>
    </>
  )
}

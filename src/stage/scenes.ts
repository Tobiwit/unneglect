import { bySoonest, drift, nextOn } from '../../shared/schedule.js'
import type { Day, Friend, Mark, Tint } from '../../shared/types.js'
import type { Tile } from './engine.js'
import type { GlyphName } from './marks.js'
import { GAP, pack, type Box } from './pack.js'

export const tileId = (friendId: string) => `f:${friendId}`

const FILL: Tint[] = ['violet', 'yellow', 'pink', 'cyan', 'blue']
const other = (...taken: (Tint | 'mute')[]) => FILL.find(t => !taken.includes(t))!

const face = (f: Friend) => ({
  tint: f.tint,
  glyph: f.mark as GlyphName,
  photo: f.photo,
})

/** Angle from one box to another, in 45° steps. The arrow glyph points right at 0°. */
function heading(from: Box, to: Box) {
  const dx = to.x + to.w / 2 - from.x - from.w / 2
  const dy = to.y + to.h / 2 - from.y - from.h / 2
  return Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * 45
}

/** Everyone as one mosaic: the more a friend needs attention, the bigger their tile. */
export function homeScene(friends: Friend[], today: Day, area: Box, pressed: string | null): Tile[] {
  const room = area.w * area.h > 200_000 ? 14 : 9
  const shown = friends.filter(f => !f.paused).sort(bySoonest).slice(0, room)
  const items: { tile: Omit<Tile, 'box'>; weight: number }[] = shown.map(f => {
    const quiet = f.snoozedUntil && f.snoozedUntil > today
    return {
      tile: { id: tileId(f.id), ...face(f), label: f.name },
      weight: quiet ? 1 : 1 + 2.4 * Math.min(1.25, Math.max(0, drift(f, today))) ** 2,
    }
  })
  const first = shown[0]
  items.splice(1, 0, { tile: { id: 'you', tint: other(first?.tint ?? 'blue', shown[1]?.tint ?? 'pink'), glyph: 'arrow' }, weight: 0.9 })
  for (let i = 0; items.length < 5; i++) {
    const tint = other(items.at(-1)!.tile.tint, items.at(-2)?.tile.tint ?? 'pink')
    items.push({ tile: { id: `x${i}`, tint, glyph: i ? 'dot' : 'none' }, weight: 0.8 })
  }
  items.push({ tile: { id: 'add', tint: 'mute', glyph: 'plus' }, weight: 0.8 })

  const weights = items.map(i => i.weight * (i.tile.id === pressed ? 1.5 : 1))
  const boxes = pack(weights, area, items.length)
  const tiles = items.map((item, i): Tile => ({ ...item.tile, box: boxes[i]!, top: item.tile.id === pressed }))
  const you = tiles.find(t => t.id === 'you')!
  const due = first && (nextOn(first) ?? '9999') <= today
  if (due) you.turn = heading(you.box, tiles[0]!.box)
  else you.glyph = 'smile'
  return tiles
}

/** You on the left, them on the right. Slivers between the two are the time that has passed. */
export function friendScene(f: Friend, today: Day, area: Box): Tile[] {
  const slivers = f.paused ? 0 : Math.round(3 * Math.min(1, Math.max(0, drift(f, today))))
  const sliverW = Math.max(16, area.w * 0.055)
  const between = slivers * (sliverW + GAP)
  const them = Math.round(area.w * 0.54)
  const youW = area.w - them - between - GAP
  const split = Math.round(area.h * 0.62)
  const youTint = other(f.tint)
  const tints = FILL.filter(t => t !== f.tint && t !== youTint)
  const napping = f.paused || (f.snoozedUntil !== null && f.snoozedUntil > today)

  const tiles: Tile[] = [
    { id: 'you', tint: youTint, glyph: 'arrow', turn: 0, box: { ...area, w: youW, h: split } },
    { id: 'x0', tint: tints[0]!, glyph: 'none', box: { x: area.x, y: area.y + split + GAP, w: youW, h: area.h - split - GAP } },
  ]
  for (let i = 0; i < slivers; i++) {
    const inset = [0, 0.28, 0.12][i]! * area.h
    tiles.push({
      id: `s${i}`, tint: tints[(i + 1) % tints.length]!, glyph: 'none', delay: 40 * (i + 1),
      box: { x: area.x + youW + GAP + i * (sliverW + GAP), y: area.y + inset, w: sliverW, h: area.h - inset * 1.6 },
    })
  }
  const nap = napping ? area.h * 0.52 : 0
  tiles.push({
    id: tileId(f.id), ...face(f), glyph: napping ? 'sleep' : f.mark, top: true,
    box: { x: area.x + area.w - them, y: area.y + nap, w: them, h: area.h - nap },
  })
  return tiles
}

export const cheerTint = (f: Friend): Tint => (f.tint === 'yellow' ? 'pink' : 'yellow')

/** The two tiles close the gap and become one shape. */
export function fuseScene(f: Friend, area: Box): Tile[] {
  const tint = cheerTint(f)
  const half = area.w / 2
  const r = 28
  return [
    { id: 'you', tint, glyph: 'none', box: { ...area, w: half + 0.5 }, radii: [r, 0, 0, r], span: area, top: true },
    { id: tileId(f.id), tint, glyph: 'check', box: { ...area, x: area.x + half, w: half }, radii: [0, r, r, 0], span: area, top: true },
  ]
}

export function fillScene(f: Friend, screen: Box): Tile[] {
  return [{ id: tileId(f.id), tint: cheerTint(f), glyph: 'check', box: screen, radii: [0, 0, 0, 0], top: true }]
}

export interface Draft {
  id: string | null
  name: string
  tint: Tint
  mark: Mark
  photo: string | null
}

/** The new tile grows and nudges its neighbours with every letter typed. */
export function formScene(draft: Draft, area: Box): Tile[] {
  const n = [...draft.name].length
  const self: Omit<Tile, 'box'> = {
    id: draft.id ? tileId(draft.id) : 'draft',
    tint: draft.tint, glyph: draft.mark, photo: draft.photo, label: draft.name.trim() || undefined, top: true,
  }
  const [a, b, c] = FILL.filter(t => t !== draft.tint) as [Tint, Tint, Tint]
  const items: Omit<Tile, 'box'>[] = [
    { id: 'you', tint: a, glyph: 'arrow' },
    { id: 'x0', tint: b, glyph: 'none' },
    self,
    { id: 'x1', tint: c, glyph: n % 2 ? 'dot' : 'none' },
  ]
  const weights = [1 + (n % 3) * 0.25, 0.8 + (n % 2) * 0.5, 2.4 + Math.min(n, 12) * 0.22, 0.9 + ((n + 1) % 3) * 0.2]
  const boxes = pack(weights, area, 1)
  const tiles = items.map((t, i): Tile => ({ ...t, box: boxes[i]! }))
  tiles[0]!.turn = heading(boxes[0]!, boxes[2]!)
  return tiles
}

const LOOP: GlyphName[] = ['arrow', 'none', 'smile', 'arrow', 'none', 'dot', 'arrow', 'star']

/** Restless composition for first run and loading. */
export function loopScene(step: number, area: Box): Tile[] {
  const count = area.h < 160 ? 5 : 8
  const wave = (i: number) => 1 + 2.6 * Math.max(0, Math.sin(i * 2.1 + step * 1.7)) ** 2
  const boxes = pack(Array.from({ length: count }, (_, i) => wave(i)), area, step % 3)
  return boxes.map((box, i) => ({
    id: ['you', 'x0', 'draft', 's0', 'x1', 's1', 's2', 'x2'][i]!,
    box,
    tint: FILL[(i * 2 + (i > 4 ? 1 : 0)) % FILL.length]!,
    glyph: LOOP[i]!,
    turn: LOOP[i] === 'arrow' ? ((step * (i + 1)) % 4) * 90 : 0,
    delay: i * 35,
  }))
}

export function settingsScene(area: Box, seed: number): Tile[] {
  const boxes = pack([1.6, 0.8, 1.1, 0.7, 1.4].map((w, i) => w + ((i + seed) % 3) * 0.4), area, 0)
  const glyphs: GlyphName[] = ['bars', 'none', 'dots', 'none', 'arrow']
  return boxes.map((box, i) => ({
    id: ['you', 'x0', 's0', 'x1', 's1'][i]!, box, tint: FILL[(i + 4) % 5]!, glyph: glyphs[i]!, turn: i === 4 ? 180 : 0,
  }))
}

import type { Tint } from '../../shared/types.js'
import { GLYPHS, type GlyphName } from './marks.js'
import type { Box } from './pack.js'
import { css, mixPaint, PAINTS, type Paint } from './tints.js'

export interface Tile {
  id: string
  box: Box
  tint: Tint | 'mute'
  glyph: GlyphName
  /** clockwise degrees */
  turn?: number
  label?: string
  photo?: string | null
  /** corner radii: tl, tr, br, bl. Zero on two touching sides fuses two tiles. */
  radii?: [number, number, number, number]
  /** paint the gradient across this larger box, so fused tiles share one */
  span?: Box
  /** draw above the others */
  top?: boolean
  delay?: number
}

const RADIUS = 20
const FONT = '"Schibsted Grotesk Variable", system-ui, sans-serif'

/** Critically damped spring: eases out, never bounces, keeps its velocity when retargeted. */
export class Spring {
  v = 0
  constructor(public x: number, public to = x, public speed = 12) {}
  step(dt: number) {
    const d = this.x - this.to
    const c = this.v + this.speed * d
    const e = Math.exp(-this.speed * dt)
    this.x = this.to + (d + c * dt) * e
    this.v = (this.v - this.speed * c * dt) * e
  }
  get still() {
    return Math.abs(this.x - this.to) < 0.05 && Math.abs(this.v) < 0.5
  }
  settle() {
    this.x = this.to
    this.v = 0
  }
}

interface Live {
  tile: Tile
  /** left, top, right, bottom move independently, which is what makes tiles stretch as they travel */
  edges: [Spring, Spring, Spring, Spring]
  radii: Spring[]
  strokes: Spring[]
  turn: Spring
  corner: Spring
  label: Spring
  tone: Spring
  from: Paint
  to: Paint
  text: string
  photo: HTMLImageElement | null
  photoIn: Spring
  span: Box | null
  spanIn: Spring
  leaving: boolean
  wait: number
  next: Tile | null
}

const photos = new Map<string, HTMLImageElement>()

export class Engine {
  private ctx: CanvasRenderingContext2D
  private live = new Map<string, Live>()
  private frame = 0
  private last = 0
  private width = 0
  private height = 0
  still = matchMedia('(prefers-reduced-motion: reduce)')

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!
    this.resize()
    void document.fonts.load(`600 16px ${FONT}`).then(() => this.wake())
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas
    const dpr = Math.min(devicePixelRatio || 1, 3)
    if (w === this.width && h === this.height && this.canvas.width === Math.round(w * dpr)) return
    this.width = w
    this.height = h
    this.canvas.width = Math.round(w * dpr)
    this.canvas.height = Math.round(h * dpr)
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    this.draw()
  }

  /** Starts a tile from somewhere else on screen, e.g. a list row. */
  place(id: string, box: Box, tile: Tile) {
    const live = this.live.get(id) ?? this.enter({ ...tile, box })
    const at = [box.x, box.y, box.x + box.w, box.y + box.h]
    live.edges.forEach((e, i) => { e.x = at[i]!; e.v = 0 })
    this.live.set(id, live)
  }

  /** Hands a tile's current shape to a new id, e.g. a draft that just became a friend. */
  rename(from: string, to: string) {
    const live = this.live.get(from)
    if (!live) return
    this.live.delete(from)
    this.live.set(to, live)
  }

  show(tiles: Tile[], { snap = false } = {}) {
    const ids = new Set(tiles.map(t => t.id))
    for (const [id, live] of this.live) if (!ids.has(id)) this.leave(live)
    for (const tile of tiles) {
      let live = this.live.get(tile.id)
      if (!live) this.live.set(tile.id, (live = this.enter(tile)))
      live.leaving = false
      if (tile.delay && !snap && !this.still.matches) {
        live.wait = tile.delay / 1000
        live.next = tile
      } else {
        live.next = null
        this.aim(live, tile)
      }
    }
    if (snap || this.still.matches) {
      for (const [id, live] of this.live) {
        if (live.leaving) this.live.delete(id)
        else for (const s of this.springs(live)) s.settle()
      }
      this.draw()
    }
    this.wake()
  }

  private enter(tile: Tile): Live {
    const { x, y, w, h } = tile.box
    const cx = x + w / 2
    const cy = y + h / 2
    const paint = PAINTS[tile.tint]
    return {
      tile, from: paint, to: paint, text: tile.label ?? '', leaving: false, wait: 0, next: null,
      edges: [new Spring(cx), new Spring(cy), new Spring(cx), new Spring(cy)],
      radii: [0, 1, 2, 3].map(() => new Spring(RADIUS)),
      strokes: GLYPHS[tile.glyph].flatMap(s => s.map(n => new Spring(n, n, 11))),
      turn: new Spring(tile.turn ?? 0, tile.turn ?? 0, 9),
      corner: new Spring(tile.label ? 1 : 0),
      label: new Spring(0, 0, 9),
      tone: new Spring(1, 1, 7),
      photo: null, photoIn: new Spring(0, 0, 8),
      span: null, spanIn: new Spring(0, 0, 14),
    }
  }

  private leave(live: Live) {
    if (live.leaving) return
    live.leaving = true
    live.next = null
    live.label.to = 0
    const [l, t, r, b] = live.edges
    const cx = (l.x + r.x) / 2
    const cy = (t.x + b.x) / 2
    l.to = r.to = cx
    t.to = b.to = cy
    for (const e of live.edges) e.speed = 16
  }

  private aim(live: Live, tile: Tile) {
    const { x, y, w, h } = tile.box
    const [l, t, r, b] = live.edges
    const dx = x + w / 2 - (l.x + r.x) / 2
    const dy = y + h / 2 - (t.x + b.x) / 2
    const lead = 15
    const trail = 9.5
    l.to = x; r.to = x + w; t.to = y; b.to = y + h
    l.speed = dx < -1 ? lead : dx > 1 ? trail : 12
    r.speed = dx > 1 ? lead : dx < -1 ? trail : 12
    t.speed = dy < -1 ? lead : dy > 1 ? trail : 12
    b.speed = dy > 1 ? lead : dy < -1 ? trail : 12

    const radii = tile.radii ?? [RADIUS, RADIUS, RADIUS, RADIUS]
    live.radii.forEach((s, i) => { s.to = radii[i]! })
    GLYPHS[tile.glyph].flat().forEach((n, i) => { live.strokes[i]!.to = n })
    if (tile.span) live.span = tile.span
    live.spanIn.to = tile.span ? 1 : 0
    live.tone.speed = tile.span ? 18 : 7 // fusing tiles must match before they fill the screen
    const turn = tile.turn ?? 0
    live.turn.to = turn + 360 * Math.round((live.turn.x - turn) / 360) // shortest way round
    live.corner.to = tile.label ? 1 : 0
    live.label.to = tile.label ? 1 : 0
    if (tile.label) live.text = tile.label

    const paint = PAINTS[tile.tint]
    if (paint !== live.to) {
      live.from = mixPaint(live.from, live.to, live.tone.x)
      live.to = paint
      live.tone.x = live.tone.v = 0
    }
    if (tile.photo) {
      live.photo = this.load(tile.photo)
      live.photoIn.to = live.photo.complete ? 1 : 0
    } else live.photoIn.to = 0
    live.tile = tile
  }

  private load(src: string) {
    let img = photos.get(src)
    if (!img) {
      img = new Image()
      img.src = src
      img.decode().then(() => {
        for (const live of this.live.values()) if (live.photo === img && live.tile.photo) live.photoIn.to = 1
        this.wake()
      }, () => photos.delete(src))
      photos.set(src, img)
    }
    return img
  }

  private springs(live: Live) {
    return [...live.edges, ...live.radii, ...live.strokes, live.turn, live.corner, live.label, live.tone, live.photoIn, live.spanIn]
  }

  private wake() {
    if (this.frame) return
    this.last = performance.now()
    this.frame = requestAnimationFrame(this.tick)
  }

  private tick = (now: number) => {
    const dt = Math.min(0.034, (now - this.last) / 1000)
    this.last = now
    let busy = false
    for (const [id, live] of this.live) {
      if (live.next && (live.wait -= dt) <= 0) {
        const next = live.next
        live.next = null
        this.aim(live, next)
      }
      let moving = live.next !== null
      for (const s of this.springs(live)) {
        if (s.still) s.settle()
        else {
          s.step(dt)
          moving = true
        }
      }
      const [l, , r] = live.edges
      if (live.leaving && r.x - l.x < 2) this.live.delete(id)
      busy ||= moving
    }
    this.draw()
    this.frame = busy ? requestAnimationFrame(this.tick) : 0
  }

  private draw() {
    this.ctx.clearRect(0, 0, this.width + 1, this.height + 1) // +1: the last pixel column can be fractional
    const order = [...this.live.values()].sort((a, b) =>
      Number(b.leaving) - Number(a.leaving) || Number(a.tile.top ?? false) - Number(b.tile.top ?? false))
    for (const live of order) this.drawTile(live)
  }

  private drawTile(live: Live) {
    const { ctx } = this
    const [x, y, r, b] = live.edges.map(e => e.x) as [number, number, number, number]
    const w = r - x
    const h = b - y
    if (w < 1 || h < 1) return
    const paint = live.tone.x >= 1 ? live.to : mixPaint(live.from, live.to, live.tone.x)
    const most = Math.min(w, h) / 2

    ctx.save()
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, live.radii.map(s => Math.min(Math.max(0, s.x), most)))
    ctx.fillStyle = css(paint.base)
    ctx.fill()
    ctx.clip()

    // Two soft blobs that drift with the tile's position, so colour flows while it moves.
    const k = live.span ? live.spanIn.x : 0
    const s = live.span ?? { x, y, w, h }
    const px = x + (s.x - x) * k
    const py = y + (s.y - y) * k
    const pw = w + (s.w - w) * k
    const ph = h + (s.h - h) * k
    const size = Math.max(pw, ph)
    const sway = Math.sin((px + py) / 90) * 0.18
    this.blob(px + pw * (0.12 + sway), py + ph * 0.05, size * 0.75, paint.glow, 0.95)
    this.blob(px + pw * (0.95 - sway), py + ph * 1.02, size * 0.7, paint.edge, 0.9)

    if (live.photo && live.photoIn.x > 0.01) this.drawPhoto(live.photo, x, y, w, h, live.photoIn.x)
    if (live.photoIn.x < 0.99) this.drawGlyph(live, x, y, w, h, paint, 1 - live.photoIn.x)
    this.drawLabel(live, x, y, w, h, paint)
    ctx.restore()
  }

  private blob(x: number, y: number, radius: number, color: [number, number, number], alpha: number) {
    const g = this.ctx.createRadialGradient(x, y, 0, x, y, radius)
    g.addColorStop(0, css(color, alpha))
    g.addColorStop(0.45, css(color, alpha * 0.45))
    g.addColorStop(1, css(color, 0))
    this.ctx.fillStyle = g
    this.ctx.fill()
  }

  private drawPhoto(img: HTMLImageElement, x: number, y: number, w: number, h: number, alpha: number) {
    const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight)
    const dw = img.naturalWidth * scale
    const dh = img.naturalHeight * scale
    this.ctx.globalAlpha = alpha
    this.ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh)
    this.ctx.globalAlpha = 1
  }

  private drawGlyph(live: Live, x: number, y: number, w: number, h: number, paint: Paint, alpha: number) {
    const { ctx } = this
    const side = Math.min(w, h)
    const size = Math.min(side * (0.5 - live.corner.x * 0.1), 170)
    const pad = Math.max(12, side * 0.1)
    const k = live.corner.x
    const cx = (x + w / 2) * (1 - k) + (x + w - pad - size / 2) * k
    const cy = (y + h / 2) * (1 - k) + (y + pad + size / 2) * k
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate((live.turn.x * Math.PI) / 180)
    ctx.scale(size / 100, size / 100)
    ctx.lineCap = 'round'
    ctx.strokeStyle = css(paint.ink)
    ctx.globalAlpha = alpha
    for (let i = 0; i < 20; i += 5) {
      const [x1, y1, x2, y2, width] = live.strokes.slice(i, i + 5).map(s => s.x) as [number, number, number, number, number]
      if (width < 0.5) continue
      ctx.lineWidth = width
      ctx.beginPath()
      ctx.moveTo(x1, y1)
      ctx.lineTo(x2 + 0.01, y2) // zero-length strokes would not paint their caps
      ctx.stroke()
    }
    ctx.restore()
  }

  private drawLabel(live: Live, x: number, y: number, w: number, h: number, paint: Paint) {
    if (live.label.x < 0.02 || w < 56 || h < 40) return
    const { ctx } = this
    const size = w > 150 && h > 110 ? 20 : 15
    ctx.globalAlpha = live.label.x
    if (live.photoIn.x > 0.01) {
      const shade = ctx.createLinearGradient(0, y + h - 64, 0, y + h)
      shade.addColorStop(0, 'rgb(0 0 0 / 0)')
      shade.addColorStop(1, `rgb(0 0 0 / ${0.65 * live.photoIn.x})`)
      ctx.fillStyle = shade
      ctx.fillRect(x, y + h - 64, w, 64)
    }
    ctx.font = `600 ${size}px ${FONT}`
    ctx.fillStyle = live.photoIn.x > 0.5 ? '#fff' : css(paint.ink)
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(this.fit(live.text, w - 24), x + 12, y + h - 13)
    ctx.globalAlpha = 1
  }

  private fit(text: string, max: number) {
    if (this.ctx.measureText(text).width <= max) return text
    const chars = [...text]
    while (chars.length > 1 && this.ctx.measureText(`${chars.join('')}…`).width > max) chars.pop()
    return `${chars.join('').trimEnd()}…`
  }
}


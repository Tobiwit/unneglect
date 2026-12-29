import type { Tint } from '../../shared/types.js'

type Rgb = [number, number, number]
export interface Paint {
  base: Rgb
  glow: Rgb
  edge: Rgb
  ink: Rgb
}

const rgb = (hex: number): Rgb => [hex >> 16, (hex >> 8) & 255, hex & 255]
const paint = (base: number, glow: number, edge: number, ink: number): Paint =>
  ({ base: rgb(base), glow: rgb(glow), edge: rgb(edge), ink: rgb(ink) })

const WHITE = 0xffffff
const INK = 0x14102b

export const PAINTS: Record<Tint | 'mute', Paint> = {
  blue: paint(0x1f35ff, 0x3f8bff, 0x5a1fff, WHITE),
  pink: paint(0xe01077, 0xff6a4d, 0xc21bff, WHITE),
  yellow: paint(0xffd400, 0xfff27a, 0xff9a3d, INK),
  violet: paint(0x7a24f5, 0xd44bff, 0x3a22f0, WHITE),
  cyan: paint(0x2ed3f7, 0xb4fff0, 0x4d9bff, INK),
  mute: paint(0x8d8aa3, 0xa9a6bd, 0x77748f, INK),
}

const mix3 = (a: Rgb, b: Rgb, t: number): Rgb =>
  [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

export const mixPaint = (a: Paint, b: Paint, t: number): Paint => ({
  base: mix3(a.base, b.base, t),
  glow: mix3(a.glow, b.glow, t),
  edge: mix3(a.edge, b.edge, t),
  ink: mix3(a.ink, b.ink, t),
})

export const css = (c: Rgb, alpha = 1) => `rgb(${c[0] | 0} ${c[1] | 0} ${c[2] | 0} / ${alpha})`

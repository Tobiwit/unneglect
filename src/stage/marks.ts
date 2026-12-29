import type { Mark } from '../../shared/types.js'

/** x1, y1, x2, y2, width: a round-capped stroke inside a -50..50 box. */
export type Stroke = readonly [number, number, number, number, number]
export type Glyph = readonly [Stroke, Stroke, Stroke, Stroke]
export type GlyphName = Mark | 'plus' | 'check' | 'sleep' | 'none'

const W = 17
const dot = (x: number, y: number, w: number): Stroke => [x, y, x, y, w]

// Every glyph is exactly four strokes, so any one can morph into any other.
export const GLYPHS: Record<GlyphName, Glyph> = {
  arrow: [[-40, 0, 38, 0, W], [38, 0, 6, -32, W], [38, 0, 6, 32, W], [-40, 0, 38, 0, W]],
  dot: [dot(0, 0, 78), dot(0, 0, 78), dot(0, 0, 78), dot(0, 0, 78)],
  star: [[-40, 0, 40, 0, W], [0, -40, 0, 40, W], [-28, -28, 28, 28, W], [-28, 28, 28, -28, W]],
  smile: [dot(-20, -20, 21), dot(20, -20, 21), [-32, 14, 0, 32, W], [0, 32, 32, 14, W]],
  zig: [[-42, 18, -21, -18, W], [-21, -18, 0, 18, W], [0, 18, 21, -18, W], [21, -18, 42, 18, W]],
  bars: [[-34, -18, 34, -18, 24], [-34, 18, 34, 18, 24], [-34, -18, 34, -18, 24], [-34, 18, 34, 18, 24]],
  dots: [dot(-21, -21, 31), dot(21, -21, 31), dot(-21, 21, 31), dot(21, 21, 31)],
  chevrons: [[-30, -30, 0, 0, W], [0, 0, -30, 30, W], [6, -30, 36, 0, W], [36, 0, 6, 30, W]],
  plus: [[-36, 0, 36, 0, W], [0, -36, 0, 36, W], [-36, 0, 36, 0, W], [0, -36, 0, 36, W]],
  check: [[-36, 4, -10, 30, W], [-10, 30, 36, -26, W], [-36, 4, -10, 30, W], [-10, 30, 36, -26, W]],
  sleep: [[-36, 0, 36, 0, W], [-36, 0, 36, 0, W], [-36, 0, 36, 0, W], [-36, 0, 36, 0, W]],
  none: [dot(0, 0, 0), dot(0, 0, 0), dot(0, 0, 0), dot(0, 0, 0)],
}

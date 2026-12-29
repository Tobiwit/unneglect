export interface Box {
  x: number
  y: number
  w: number
  h: number
}

export const GAP = 8

/**
 * Fills a box with one tile per weight, in reading order, by splitting it in two again and again.
 * `seed` varies the split directions, so the same weights can compose differently.
 */
export function pack(weights: number[], box: Box, seed = 0, unit = Math.max(8, box.w / 12)): Box[] {
  const n = weights.length
  if (n === 0) return []
  if (n === 1) return [box]

  const total = weights.reduce((a, b) => a + b, 0)
  let cut = 1
  let first = weights[0]!
  while (cut < n - 1 && Math.abs(first + weights[cut]! - total / 2) < Math.abs(first - total / 2)) first += weights[cut++]!

  const across = box.w * (((seed + n) % 3) * 0.22 + 0.8) > box.h
  const size = across ? box.w : box.h
  const min = Math.min(44, size / 3)
  const raw = (size - GAP) * (first / total)
  const at = Math.min(size - GAP - min, Math.max(min, Math.round(raw / unit) * unit))

  const a: Box = across ? { ...box, w: at } : { ...box, h: at }
  const b: Box = across
    ? { ...box, x: box.x + at + GAP, w: box.w - at - GAP }
    : { ...box, y: box.y + at + GAP, h: box.h - at - GAP }
  return [...pack(weights.slice(0, cut), a, seed + 1, unit), ...pack(weights.slice(cut), b, seed + 2, unit)]
}

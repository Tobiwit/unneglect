import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { Spring } from './stage/engine.js'

const HEIGHT = 64
const THIN = 7 // half-thickness of the plain bar
const PAD = 30 // keeps the thick part inside the bar at both ends

/** Outline of a bar that swells into a rounded tile around `at`. */
function outline(width: number, at: number, extra: number, reach: number) {
  const half = (x: number) => {
    const h = THIN + extra * Math.exp(-(Math.abs((x - at) / reach) ** 3))
    const r = Math.min(h, 16)
    const e = Math.min(x, width - x)
    return e >= r ? h : h - r + Math.sqrt(Math.max(0, e * (2 * r - e)))
  }
  const steps = Math.ceil(width / 3)
  const xs = Array.from({ length: steps + 1 }, (_, i) => (i / steps) * width)
  const point = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`
  const top = xs.map(x => point(x, HEIGHT / 2 - half(x)))
  const bottom = xs.reverse().map(x => point(x, HEIGHT / 2 + half(x)))
  return `M${top.join('L')}L${bottom.join('L')}Z`
}

/** Slider over whole steps. `value` is null when the current setting isn't on the bar; `text` then describes it. */
export function MorphBar({ label, value, min, max, format, text, labels, onPick }: {
  label: string
  value: number | null
  min: number
  max: number
  format: (step: number) => string
  text?: string
  labels?: readonly string[]
  onPick: (step: number) => void
}) {
  const [width, setWidth] = useState(0)
  const [finger, setFinger] = useState<number | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const shape = useRef<SVGPathElement>(null)
  const springs = useRef<{ at: Spring; extra: Spring; reach: Spring } | null>(null)

  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width))
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])

  const held = finger !== null
  const inside = (x: number) => Math.min(width - PAD, Math.max(PAD, x))
  const place = (step: number) => PAD + ((step - min) / (max - min)) * (width - 2 * PAD)
  const nearest = (x: number) => Math.round(min + ((inside(x) - PAD) / (width - 2 * PAD)) * (max - min))
  const step = held ? nearest(finger) : value
  const shown = step === null ? text ?? '' : format(step)

  useLayoutEffect(() => {
    if (!width) return
    const fresh = !springs.current
    const at = held ? inside(finger) : step === null ? springs.current?.at.to ?? width / 2 : place(step)
    const s = (springs.current ??= { at: new Spring(at, at, 24), extra: new Spring(0, 0, 18), reach: new Spring(18, 18, 18) })
    const all = [s.at, s.extra, s.reach]
    s.at.to = at
    s.extra.to = held ? 24 : step === null ? 0 : 9
    s.reach.to = held ? 27 : 18
    if (fresh || matchMedia('(prefers-reduced-motion: reduce)').matches) all.forEach(x => x.settle())

    let frame = 0
    let last = performance.now()
    const draw = () => shape.current!.setAttribute('d', outline(width, s.at.x, s.extra.x, s.reach.x))
    const tick = (now: number) => {
      const dt = Math.min(0.034, Math.max(0, now - last) / 1000)
      last = now
      for (const x of all) x.still ? x.settle() : x.step(dt)
      draw()
      if (all.some(x => !x.still)) frame = requestAnimationFrame(tick)
    }
    draw()
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [step, finger, width])

  const local = (e: PointerEvent) => e.clientX - box.current!.getBoundingClientRect().left
  const key = (e: KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, Home: min - max, End: max - min + 1 }[e.key]
    if (!by) return
    e.preventDefault()
    onPick(Math.min(max, Math.max(min, (value ?? min - 1) + by)))
  }

  return (
    <div class="morph">
      <p aria-hidden="true"><span>{label}</span><strong>{shown}</strong></p>
      <div
        ref={box} class="track" role="slider" tabIndex={0} aria-label={label}
        aria-valuemin={min} aria-valuemax={max} aria-valuenow={step ?? min} aria-valuetext={shown}
        onKeyDown={key}
        onPointerDown={e => {
          if (e.button) return
          e.currentTarget.setPointerCapture(e.pointerId)
          setFinger(local(e))
        }}
        onPointerMove={e => held && setFinger(local(e))}
        onPointerUp={e => {
          if (!held) return
          setFinger(null)
          onPick(nearest(local(e)))
        }}
        onPointerCancel={() => setFinger(null)}
      >
        <svg width="100%" height={HEIGHT} aria-hidden="true">
          <defs>
            <linearGradient id="morph" gradientUnits="userSpaceOnUse" x1="0" x2={width} y1="0" y2="0">
              <stop offset="0" stop-color="var(--cyan)" />
              <stop offset="0.3" stop-color="var(--yellow)" />
              <stop offset="0.62" stop-color="var(--pink)" />
              <stop offset="0.84" stop-color="var(--violet)" />
              <stop offset="1" stop-color="var(--blue)" />
            </linearGradient>
          </defs>
          <path ref={shape} fill="url(#morph)" />
        </svg>
        {labels
          ? <div class="stops">{labels.map((l, i) => <span key={l} class={i + min === step ? 'on' : ''} style={{ left: `${place(i + min)}px` }}>{l}</span>)}</div>
          : <div class="ends"><span>{format(min)}</span><span>{format(max)}</span></div>}
      </div>
    </div>
  )
}

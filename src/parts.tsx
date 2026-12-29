import type { ComponentChildren } from 'preact'
import type { Friend } from '../shared/types.js'
import { back, go } from './router.js'
import { GLYPHS, type GlyphName } from './stage/marks.js'

export function Glyph({ name, turn = 0, size = 20 }: { name: GlyphName; turn?: number; size?: number }) {
  return (
    <svg class="glyph" width={size} height={size} viewBox="-50 -50 100 100" aria-hidden="true">
      <g transform={`rotate(${turn})`}>
        {GLYPHS[name].map(([x1, y1, x2, y2, w]) => <line x1={x1} y1={y1} x2={x2 + 0.01} y2={y2} stroke-width={w} />)}
      </g>
    </svg>
  )
}

export function Chip({ friend: f }: { friend: Friend }) {
  return (
    <span class={`chip tint-${f.tint}`}>
      {f.photo ? <img src={f.photo} alt="" loading="lazy" /> : <Glyph name={f.mark} size={24} />}
    </span>
  )
}

const BALLS = ['cyan', 'yellow', 'pink', 'violet', 'blue'] // same order as the morphing bar

/** Balls that grow one after another until the reminder is due (`value` 1). */
export function Balls({ value }: { value: number }) {
  return (
    <span class="balls" aria-hidden="true">
      {BALLS.map((color, i) => {
        const full = Math.min(1, Math.max(0, value * BALLS.length - i))
        return <i key={color} style={{ '--c': `var(--${color})`, '--full': full, '--i': i }} />
      })}
    </span>
  )
}

export function Header({ title, children, fallback }: { title?: string; children?: ComponentChildren; fallback?: string }) {
  return (
    <header class="bar">
      {title === undefined
        ? <span class="wordmark">unneglect.</span>
        : <button class="icon" aria-label="Back" onClick={() => back(fallback)}><Glyph name="arrow" turn={180} /></button>}
      {children}
    </header>
  )
}

export function Link({ to, class: c, children }: { to: string; class?: string; children: ComponentChildren }) {
  return <a href={to} class={c} onClick={e => { e.preventDefault(); go(to) }}>{children}</a>
}

export function Choice<T extends string | number>({ legend, options, value, onPick, hideLegend }: {
  legend: string
  options: readonly { value: T; label: string }[]
  value: T
  onPick: (value: T) => void
  hideLegend?: boolean
}) {
  return (
    <fieldset class="choice">
      <legend class={hideLegend ? 'sr' : ''}>{legend}</legend>
      <div>
        {options.map(o => (
          <label key={o.value}>
            <input type="radio" name={legend} checked={o.value === value} onChange={() => onPick(o.value)} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

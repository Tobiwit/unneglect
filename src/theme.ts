import { signal } from '@preact/signals'

export type Theme = 'auto' | 'light' | 'dark'
const KEY = 'unneglect:theme'

export const theme = signal((localStorage.getItem(KEY) as Theme | null) ?? 'auto')

const metas = [...document.querySelectorAll<HTMLMetaElement>('meta[name=theme-color]')]
const defaults = metas.map(m => m.content)

function apply() {
  const t = theme.value
  if (t === 'auto') delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = t
  metas.forEach((m, i) => (m.content = defaults[t === 'auto' ? i : t === 'light' ? 0 : 1]!))
}

export function setTheme(t: Theme) {
  theme.value = t
  localStorage.setItem(KEY, t)
  apply()
}

apply()

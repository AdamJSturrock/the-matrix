/**
 * Water style settings shared by the HUD, URL permalinks, scripting API and render systems.
 *
 *   worldState.water = { style: 'classic' | 'sierra', clarity: 0.4..1.6, waves: 0..1.5 }
 *
 * `classic` is the original The Matrix ocean/river shading and stays the default. `sierra`
 * enables the Sierra lake & river optics (see `sierraWaterTSL.js`). Clarity and wind waves only
 * affect the Sierra style. URL keys: `waterStyle=sierra&clarity=120&waves=80` (percent).
 */

export const WATER_STYLES = Object.freeze(['classic', 'sierra'])
export const DEFAULT_WATER_SETTINGS = Object.freeze({ style: 'classic', clarity: 1, waves: 1 })
export const WATER_CLARITY_RANGE = Object.freeze([0.4, 1.6])
export const WATER_WAVES_RANGE = Object.freeze([0, 1.5])

function clampRange(v, [lo, hi], fallback) {
  const n = Number(v)
  if (!Number.isFinite(n)) return fallback
  return Math.min(hi, Math.max(lo, n))
}

/** Fresh mutable settings object with defaults. */
export function createWaterSettings() {
  return { ...DEFAULT_WATER_SETTINGS }
}

/** Normalize a (partial) settings patch on top of `base`. Unknown styles fall back to `base`. */
export function normalizeWaterSettings(patch = {}, base = DEFAULT_WATER_SETTINGS) {
  const src = patch && typeof patch === 'object' ? patch : {}
  const rawStyle = typeof src.style === 'string' ? src.style.trim().toLowerCase() : null
  const style = rawStyle && WATER_STYLES.includes(rawStyle) ? rawStyle : base.style
  return {
    style: WATER_STYLES.includes(style) ? style : DEFAULT_WATER_SETTINGS.style,
    clarity: clampRange(src.clarity ?? base.clarity, WATER_CLARITY_RANGE, DEFAULT_WATER_SETTINGS.clarity),
    waves: clampRange(src.waves ?? base.waves, WATER_WAVES_RANGE, DEFAULT_WATER_SETTINGS.waves),
  }
}

/** Apply a patch in place (keeps the `worldState.water` object identity) and return it. */
export function applyWaterSettings(target, patch) {
  const next = normalizeWaterSettings(patch, target || DEFAULT_WATER_SETTINGS)
  if (!target) return next
  target.style = next.style
  target.clarity = next.clarity
  target.waves = next.waves
  return target
}

function parsePercent(params, key, range) {
  const raw = params.get(key)
  if (raw === null || raw.trim() === '') return undefined
  const n = Number(raw)
  if (!Number.isFinite(n)) return undefined
  return clampRange(n / 100, range, undefined)
}

/** Parse `waterStyle`, `clarity` and `waves` URL params into a patch (or `null` if absent). */
export function parseWaterUrlParams(params) {
  if (!params || typeof params.get !== 'function') return null
  const patch = {}
  const style = params.get('waterStyle')?.trim().toLowerCase()
  if (style && WATER_STYLES.includes(style)) patch.style = style
  const clarity = parsePercent(params, 'clarity', WATER_CLARITY_RANGE)
  if (clarity !== undefined) patch.clarity = clarity
  const waves = parsePercent(params, 'waves', WATER_WAVES_RANGE)
  if (waves !== undefined) patch.waves = waves
  return Object.keys(patch).length > 0 ? patch : null
}

/** Write non-default water settings to `URLSearchParams` (Classic defaults add nothing). */
export function writeWaterUrlParams(params, settings) {
  const s = normalizeWaterSettings(settings || {})
  if (s.style !== DEFAULT_WATER_SETTINGS.style) params.set('waterStyle', s.style)
  if (s.style === 'sierra') {
    if (Math.abs(s.clarity - DEFAULT_WATER_SETTINGS.clarity) > 1e-6) {
      params.set('clarity', String(Math.round(s.clarity * 100)))
    }
    if (Math.abs(s.waves - DEFAULT_WATER_SETTINGS.waves) > 1e-6) {
      params.set('waves', String(Math.round(s.waves * 100)))
    }
  }
  return params
}

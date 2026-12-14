import { countryFlowers } from './countries/index.js'
import { paintWildflowers } from './flowers.js'
import { wildflowerProfile } from './wildflowers.js'
import { paintTussock } from './tussock.js'
import { paintFern } from './fern-geometry.js'
import { cropFinish } from './crop-surfaces.js'
import { paintCrop } from './crop-geometry.js'
import { basalLeaves } from './field-flowers.js'
import { seedHead } from './spikelets.js'
import { flowerSurface } from './flower-surface.js'
import { cover, plantKind, isPatchMesh } from './catalog.js'
import { random } from '../rules.js'

const { sin, cos, PI, abs, max, min } = Math
const clamp = (x) => min(1, max(0, x))
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const mix = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t)
const lit = (a, t) => a.map((v) => v * t)

// Rasterise tapered strokes directly into the worker's PBR buffers. All
// dimensions are fractions of a cell, so a seed works across resolutions.
function painter({ albedo, orm, height, n }, id, p) {
  const cell = n / 2,
    x0 = (id % 2) * cell,
    y0 = (id >> 1) * cell
  const edge = cell - 2
  function stroke(x, y, u, v, r, s, c, tip = c) {
    x *= cell
    y *= cell
    u *= cell
    v *= cell
    r *= cell
    s *= cell
    const dx = u - x,
      dy = v - y,
      len = dx * dx + dy * dy || 1,
      margin = max(r, s) + 1
    const xa = max(1, Math.floor(min(x, u) - margin)),
      xb = min(edge, Math.ceil(max(x, u) + margin))
    const ya = max(1, Math.floor(min(y, v) - margin)),
      yb = min(edge, Math.ceil(max(y, v) + margin))
    for (let j = ya; j <= yb; j++)
      for (let i = xa; i <= xb; i++) {
        const a = i + 0.5 - x,
          b = j + 0.5 - y,
          t = clamp((a * dx + b * dy) / len)
        const w = max(0.48, r + (s - r) * t),
          dist = Math.hypot(a - dx * t, b - dy * t)
        const alpha = clamp(w + 0.5 - dist)
        if (!alpha) continue
        const pixel = (y0 + j) * n + x0 + i,
          k = 4 * pixel
        const ridge = clamp(1 - dist / w)
        const light = 0.85 + 0.19 * ridge + 0.07 * t + 0.043 * sin(75 * i + 123 * j)
        const total = alpha + ((1 - alpha) * albedo[k + 3]) / 255
        for (let l = 0; l < 3; l++) {
          const value = light * (c[l] + (tip[l] - c[l]) * t)
          albedo[k + l] += ((value - albedo[k + l]) * alpha) / total
        }
        albedo[k + 3] = 255 * total
        height[pixel] = 0.013 + 0.029 * ridge
        orm[k] = 196 + (57 * j) / cell
        orm[k + 1] = 255 * (0.38 + 0.5 * p.roughness - 0.12 * ridge)
        orm[k + 3] = 255
      }
  }
  const dot = (x, y, r, c) => stroke(x, y, x, y, r, r, c)
  return { stroke, dot }
}

// Broad blades and petals follow a curved midrib and taper to a point.
function blade(stroke, x, y, dx, dy, bow, width, c) {
  let a = x,
    b = y,
    w = 0.001
  for (let k = 1; k <= 7; k++) {
    const t = k / 7
    const u = x + t * dx,
      v = y + t * dy + 4 * t * (1 - t) * bow
    const next = width * sin(PI * t) ** 0.7
    stroke(a, b, u, v, w, next, lit(c, 0.71 + 0.33 * t), c)
    a = u
    b = v
    w = next
  }
}

// Open panicles branch from the stem. Ricegrass carries a single grain
// on each fine stalk, while lovegrass carries a row of tiny flattened seeds.
function panicle({ stroke, dot }, form, rng, x, y, dir, len, c) {
  const rice = form === 'rice'
  const millet = form === 'millet'
  const count = rice ? 8 : millet ? 7 : 10
  stroke(x, y, x + dir * len, y + len, 0.0019, 0.00045, c)
  for (let k = 0; k < count; k++) {
    const t = k / count
    const u = x + t * dir * len,
      v = y + t * len
    const dx = (k % 2 ? 1 : -1) * (0.04 + 0.078 * rng()) * (1 - 0.64 * t)
    const dy = (0.045 + 0.039 * rng()) * (millet ? 0.52 : 1)
    const shade = lit(c, 0.73 + 0.37 * rng())
    const end = u + dx
    const top = v + dy
    stroke(u, v, end, top, 0.0013, 0.0005, shade)
    if (rice) {
      dot(end, top, 0.005, shade)
      stroke(end, top, end + dx * 0.13, top + 0.021, 0.001, 0.0003, c)
    } else {
      for (let j = 1; j <= 4; j++) {
        const a = u + dx * j * 0.25,
          b = v + dy * j * 0.25
        stroke(
          a,
          b,
          a + dx * 0.09,
          b + (millet ? -0.012 : 0.016),
          millet ? 0.0036 : 0.0024,
          0.0008,
          shade,
          c,
        )
      }
    }
  }
}
function plume({ stroke, dot }, flower, rng, x, y, dir, len, c) {
  if (flower === 'tumble') {
    // The female beach spinifex head is a radiating ball of bracts.
    for (let k = 0; k < 27; k++) {
      const a = k * 2.4
      const r = 0.056 + 0.046 * rng()
      stroke(x, y, x + cos(a) * r, y + sin(a) * r, 0.004, 0.0004, lit(c, 0.68), c)
    }
    return
  }
  if (flower === 'turkeyFoot' || flower === 'paired') {
    const paired = flower === 'paired'
    for (const angle of paired ? [-0.22, 0.22] : [-0.55, 0, 0.55]) {
      const dx = (dir + angle) * len,
        dy = len * (0.83 + 0.22 * rng())
      stroke(x, y, x + dx, y + dy, 0.003, 0.001, c)
      for (let k = 1; k <= 9; k++) {
        const u = x + (dx * k) / 9,
          v = y + (dy * k) / 9
        const side = k % 2 ? 1 : -1
        stroke(u, v, u + 0.014 * side + dx * 0.17, v + 0.029, 0.0033, 0.0007, c)
        if (paired) stroke(u, v, u + 0.021 * side + dx * 0.22, v + 0.068, 0.0012, 0.0002, lit(c, 1.24))
      }
    }
    return
  }
  if (['rice', 'millet', 'weeping', 'hakone', 'moor', 'floating'].includes(flower))
    return panicle({ stroke, dot }, flower, rng, x, y, dir, len, c)
  if (flower === 'awn') {
    stroke(x, y, x + dir * len, y + len, 0.004, 0.001, c)
    for (let j = 0; j < 20; j++) {
      const t = j / 20,
        u = x + dir * len * t,
        v = y + len * t
      const dx = dir * 0.05 + (j % 2 ? 1 : -1) * 0.02 * rng()
      stroke(u, v, u + dx, v + 0.054, 0.0045, 0.001, c)
      stroke(u + dx, v + 0.054, u + dx * 2, v + 0.123, 0.001, 0.0001, lit(c, 1.15))
    }
    return
  }
  const plumes = flower === 'plume',
    mist = flower === 'mist'

  if (plumes || flower === 'reed' || mist || flower === 'natal') {
    const reed = flower === 'reed',
      natal = flower === 'natal'
    const n = plumes ? 96 : mist ? 19 : 36
    const spread = plumes ? 0.043 : mist ? 0.105 : 0.057
    for (let k = 0; k < n; k++) {
      const t = k / n
      const a = x + dir * len * t * (reed ? 2.1 : 1),
        b = y + len * t * (reed ? 1 - 0.55 * t : 1)
      const dx = (k % 2 ? 1 : -1) * spread * (1 - t ** 1.9) * (0.33 + 0.67 * rng())
      const dy = (0.19 + 0.17 * rng()) * len * (reed ? 1 - 1.46 * t : natal ? 0.46 : 1)
      const tone = lit(c, 0.7 + 0.43 * t + 0.32 * rng())
      stroke(a, b, a + dx, b + dy, plumes ? 0.005 : 0.001, 0.0003, tone)
      if (natal) {
        stroke(
          a + dx * 0.51,
          b + dy * 0.51,
          a + dx,
          b + dy,
          0.006,
          0.0004,
          lit(tone, 0.68),
          lit(tone, 1.3),
        )
      } else if (!plumes)
        for (let l = 1; l <= 3; l++) dot(a + (dx * l) / 3, b + (dy * l) / 3, mist ? 0.002 : 0.004, tone)
    }
    return
  }
  const branches = flower === 'cloud' ? 32 : flower === 'brush' ? 54 : flower === 'spike' ? 25 : 14
  const sideways = flower === 'drooping' ? 0.13 : 0.055
  for (let k = 0; k < branches; k++) {
    const t = k / branches,
      side = k % 2 ? 1 : -1
    const a = x + dir * len * t,
      b = y + len * t * (flower === 'drooping' ? 1 - 1.14 * t : 1)
    const spread = side * sideways * (0.35 + rng() * 0.65) * sin(PI * (0.06 + 0.88 * t))
    const shade = lit(c, 0.8 + rng() * 0.38)
    if (flower === 'cloud') {
      const end = a + spread * 1.6,
        top = b + 0.05 * rng()
      stroke(a, b, end, top, 0.001, 0.0003, shade)
      dot(end, top, 0.0026, shade)
    } else if (flower === 'forked' || flower === 'drooping') {
      stroke(a, b, a + spread * 0.55, b + 0.034, 0.004, 0.001, shade)
      stroke(a + spread * 0.55, b + 0.034, a + spread * 0.84, b + 0.066, 0.0009, 0.0001, shade)
    } else {
      const wide = flower === 'brush' ? 0.45 : flower === 'spike' ? 0.17 : flower === 'fine' ? 0.33 : 1
      stroke(a, b, a + spread * wide, b + (flower === 'fan' ? 0.061 : 0.03), 0.003, 0.0006, shade)
    }
  }
}

function grass(brush, p, s, rng, base, tip) {
  const { stroke } = brush

  const reed = s.form === 'reed',
    basket = s.form === 'basket'
  const cascade = s.form === 'cascade',
    hummock = s.form === 'hummock'
  const mist = s.form === 'mist',
    plumes = s.form === 'plume'
  const hakone = s.form === 'hakone',
    weeping = s.form === 'weeping',
    millet = s.form === 'millet'
  const lush = p.variant === 'lush',
    seed = p.variant === 'seeded'
  const count = Math.round(s.count * p.density * (lush ? 1.4 : 1))
  const sweep = p.variant === 'windswept' ? 0.2 : 0
  for (let i = 0; i < count; i++) {
    const d = rng() * 2 - 1
    const x = 0.5 + 0.1 * d + 0.07 * (rng() - 0.5)
    if (s.form === 'sasa' || s.form === 'floating') {
      const bamboo = s.form === 'sasa'
      const u = 0.5 + (bamboo ? 0.19 : 0.3) * d + 0.26 * sweep
      const v = (bamboo ? 0.46 : 0.21) + rng() * 0.23
      stroke(x, 0.01, u, v, 0.006, 0.003, base)
      for (let k = 0; k < 5; k++) {
        const t = (k + 2) / 6
        const dx = (k % 2 ? 1 : -1) * (0.1 + 0.1 * rng())
        const dy = (bamboo ? 0.11 : 0.05) + 0.07 * rng()
        const a = x + (u - x) * t,
          b = 0.01 + (v - 0.01) * t
        const shade = lit(base, 0.7 + 0.63 * rng())
        if (bamboo) blade(stroke, a, b, dx, dy, 0.05, s.size, lit(tip, 0.95))
        blade(stroke, a, b, dx, dy, 0.05, s.size * (bamboo ? 0.85 : 1), shade)
      }
      continue
    }
    if (basket || reed) {
      const u = 0.5 + d * (basket ? 0.28 : 0.22) + sweep * 0.4,
        v = (basket ? 0.28 : 0.52) + rng() * (basket ? 0.31 : 0.22)
      stroke(x, 0.015, u, v, 0.005, 0.002, lit(base, 0.77 + 0.35 * rng()))
      for (let k = 1; k < 6; k++) {
        const t = k / 6
        const dx = (k % 2 ? 1 : -1) * (0.075 + 0.103 * rng())
        blade(
          stroke,
          x + (u - x) * t,
          0.015 + (v - 0.015) * t,
          dx,
          0.03 + 0.1 * rng(),
          reed ? 0.067 : 0.032,
          basket ? 0.027 : 0.013,
          lit(base, 0.71 + rng() * 0.6),
        )
      }
      if (reed && i % 3 === 0) plume(brush, s.form, rng, u, v, d * 0.3, 0.17 + 0.047 * rng(), tip)
      continue
    }
    if (s.spikelets) {
      const run = d * (0.14 + 0.28 * s.arch) + sweep * 0.48
      const rise = (0.44 + 0.34 * rng()) * (1 - 0.67 * s.arch * abs(d))
      const shade = lit(base, 0.63 + 0.73 * rng())
      const w = s.size * (0.22 + 0.35 * rng())
      const bow = s.arch * (0.073 + 0.213 * abs(d))
      if (s.form === 'flameBlade') {
        stroke(x, 0.009, x + run * 0.53, rise * 0.53, w * 0.54, w, shade, mix(shade, tip, 0.37))
        stroke(x + run * 0.53, rise * 0.53, x + run, rise, 0.95 * w, 0.0004, mix(shade, tip, 0.37), tip)
      } else if (s.form === 'oats' || s.form === 'tier') {
        const h = rise * 0.91
        stroke(x, 0, x + run * 0.66, h, 0.003, 0.0013, shade)
        for (let k = 1; k < 5; k++)
          blade(
            stroke,
            x + run * 0.132 * k,
            h * k * 0.2,
            (k % 2 ? 1 : -1) * (0.074 + 0.069 * rng()),
            0.068,
            0.03,
            w,
            shade,
          )
      } else blade(stroke, x, 0.008, run, rise, bow, w, shade)
      continue
    }
    const bend = d * (0.16 + 0.19 * rng()) + sweep * (1 - abs(d) * 0.65)
    const arch = plumes || ['fan', 'brush', 'forked', 'silk'].includes(s.form)
    const y = (0.34 + 0.46 * rng()) * (1 - 0.32 * abs(d))
    if (s.form === 'sevan' || s.form === 'buffel') {
      const buffel = s.form === 'buffel'
      const arc = abs(d) * (buffel ? 0.35 : 0.136)
      const reach = d * (0.21 + 0.165 * rng()) + sweep * 0.46 + (rng() - 0.5) * 0.15
      blade(
        stroke,
        x,
        0.01,
        reach,
        y * (buffel ? 0.71 : 0.84) - arc * 0.62,
        arc,
        s.size * (0.31 + rng() * 0.34),
        lit(base, 0.56 + 0.85 * rng()),
      )
      continue
    }
    if (hakone || weeping || millet) {
      const run = (hakone ? 0.21 + 0.49 * d : d) * (0.22 + 0.17 * rng())
      const tipY = (millet ? 0.57 : 0.63) * (1 - (weeping ? 0.9 : 0.68) * abs(d)) * (0.45 + 0.55 * rng())
      const bow = (weeping ? 0.33 : hakone ? 0.19 : 0.105) * abs(d)
      blade(
        stroke,
        x,
        0.013,
        run + sweep * 0.38,
        tipY,
        bow,
        s.size * (0.27 + 0.37 * rng()),
        lit(base, 0.65 + rng() * 0.75),
      )
      continue
    }
    if (cascade || hummock || s.form === 'tumble') {
      const u = abs(d)
      const top = (hummock ? 0.57 : 0.71) * (1 - 0.76 * u * u) * (0.68 + 0.37 * rng())
      blade(
        stroke,
        x,
        0.01,
        d * 0.362 + sweep * 0.34,
        top,
        cascade ? 0.24 * u : 0.09 * u,
        s.size * (0.26 + 0.38 * rng()),
        lit(base, 0.7 + 0.7 * rng()),
      )
      continue
    }
    const w = s.size * (0.55 + 0.66 * rng()) * 0.5
    const shade = lit(base, 0.66 + rng() * 0.66)
    const highlight = mix(shade, tip, rng() * 0.45)
    let a = x,
      b = 0.016,
      r = w * 0.76
    for (let j = 1; j <= 10; j++) {
      const t = j / 10
      const u = x + bend * t * (0.36 + 0.64 * t)
      const v =
        0.016 +
        (mist ? 0.62 : plumes ? 0.8 : 1) * y * t * (1 + (arch ? 1.08 : 0.3) * abs(d) * (0.72 - t))
      const width = w * (1 - t ** 2)
      stroke(a, b, u, v, r, width, lit(shade, 0.65 + 0.45 * t), mix(shade, highlight, t))
      a = u
      b = v
      r = width
    }
  }
  if (s.form === 'flameBlade' && !seed) return
  if (s.form === 'sasa' || ((reed || basket || cascade || hummock || hakone) && !seed)) return
  const stalks = Math.round(
    p.density *
      (s.spikelets
        ? ['comb', 'spokes', 'needleFan', 'tier', 'oats'].includes(s.form)
          ? 5
          : s.form === 'spray'
            ? 16
            : 9
        : ['millet', 'plume', 'rice', 'weeping', 'floating', 'tumble'].includes(s.form)
          ? 6
          : mist
            ? 27
            : s.form === 'cloud'
              ? 32
              : s.form === 'silk'
                ? 23
                : 11) *
      (seed ? 1.8 : 1) *
      (lush ? 0.34 : 1),
  )
  for (let i = 0; i < stalks; i++) {
    const d = rng() * 2 - 1,
      dir = d * 0.7 + sweep + 0.31 * (rng() - 0.5)
    const x = 0.5 + d * (s.form === 'buffel' ? 0.31 : 0.23) + sweep * 0.55
    const y = s.spikelets
      ? 0.435 + 0.259 * rng() - 0.066 * abs(d)
      : millet || s.form === 'awn'
        ? 0.51 + 0.142 * rng()
        : plumes
          ? 0.54 + 0.155 * rng()
          : 0.39 + 0.34 * rng() - 0.077 * abs(d)
    const color = lit(tip, 0.75 + rng() * 0.42)
    stroke(0.5 + 0.08 * d, 0.02, x, y, 0.0026, 0.0014, base, color)
    if (s.spikelets) {
      seedHead(brush, s, rng, x, y, dir, color)
      continue
    }
    plume(
      brush,
      s.form,
      rng,
      x,
      y,
      plumes ? dir * 0.31 : dir,
      plumes ? 0.21 : 0.066 + 0.132 * rng(),
      color,
    )
  }
}

function flowers(brush, p, s, rng, base, tip) {
  const { stroke } = brush
  const bells = s.form === 'bells',
    torch = s.form === 'torch',
    trout = s.form === 'trout'
  const iris = s.form === 'iris' || bells || torch,
    fireweed = s.form === 'raceme',
    heliconia = s.form === 'bract'
  const rosette = ['eye', 'wool', 'gerbera', 'ice', 'primrose', 'woodPoppy'].includes(s.form) || trout
  const count = Math.max(
    1,
    Math.round(
      p.density *
        (s.stems ?? (s.form === 'spire' || iris || fireweed || heliconia || trout ? 4 : 7)) *
        (p.variant === 'peak' ? 1.66 : p.variant === 'sparse' ? 0.5 : 1),
    ),
  )
  const core = rgb(s.core)
  const lean = p.variant === 'windswept' ? 0.19 : 0
  for (let i = 0; i < count; i++) {
    const d = ((i + 0.18 + 0.64 * rng()) / count) * 2 - 1
    const x = 0.5 + d * 0.35 + lean * (1 - 0.78 * abs(d))
    const y = s.stature
      ? s.stature * (0.77 + 0.25 * rng()) - 0.05 * abs(d)
      : (fireweed || heliconia || s.form === 'spire' || torch || bells ? 0.39 : 0.51) +
        (fireweed || heliconia || torch || bells || trout ? 0.23 : 0.34) * rng() -
        0.12 * abs(d)
    const root = 0.5 + 0.16 * d
    const stem = lit(base, 0.8 + 0.45 * rng())
    const petals = lit(tip, 1 + (rng() - 0.5) * 0.4 * p.variation)
    const size = s.size * (0.75 + 0.45 * rng())
    const angle = rng() * PI
    const fine =
      ['fringe', 'umbel', 'cup', 'anemone', 'tickseed'].includes(s.form) || p.species === 'Garden Cosmos'
    if (trout) {
      for (const sign of [-1, 1])
        blade(stroke, root, 0.01, sign * (0.14 + rng() * 0.103), 0.19, 0.085, 0.054, stem)
    } else if (iris || rosette) {
      for (let j = 0; j < 6; j++) {
        const dx = (rng() - 0.5) * 0.41
        blade(
          stroke,
          root,
          0.012,
          dx,
          (torch || bells ? 0.18 : iris ? 0.46 : 0.15) + rng() * (iris ? 0.34 : 0.24),
          0.04,
          iris ? 0.014 : 0.025,
          lit(stem, 0.75 + rng() * 0.56),
        )
      }
    }
    let a = root,
      b = 0.012
    for (let k = 1; k <= 15; k++) {
      const t = k / 15
      const u = root + (x - root) * t + 0.022 * sin(PI * t * 2) * d,
        v = 0.012 + t * (y - 0.012)
      stroke(a, b, u, v, 0.0037 - 0.0017 * t, 0.0035 - 0.0017 * t, stem)
      if (s.stems) {
        const basal = basalLeaves(s.form)
        if (s.form === 'whorl' ? k === 10 : basal ? k === 1 : k % 3 === 1 && k < 12) {
          const length = s.bladeLength
          for (const side of [-1, 1])
            blade(
              stroke,
              u,
              v,
              side * length * (basal ? 0.2 + 0.3 * rng() : 0.76),
              length * (basal ? 0.51 + 0.44 * rng() : 0.14),
              length * 0.19,
              s.bladeWidth * 0.76,
              stem,
            )
        }
      } else if (heliconia || s.form === 'marsh' || s.form === 'fiveSpot') {
        if (k % 4 === 1 && k < 11)
          blade(
            stroke,
            u,
            v,
            (k === 5 ? -1 : 1) * (0.09 + 0.1 * rng()),
            heliconia ? 0.31 : 0.084,
            0.05,
            heliconia ? 0.055 : s.form === 'fiveSpot' ? 0.044 : 0.076,
            lit(stem, 0.7 + rng() * 0.62),
          )
      } else if (!iris && !rosette && k < 12 && rng() > 0.19) {
        const side = k % 2 ? 1 : -1
        const len = (0.066 + 0.145 * rng()) * (1 - 0.77 * t),
          width = fine ? 0.006 : 0.011 + 0.012 * rng()
        const leaf = lit(stem, 0.8 + 0.48 * rng())
        stroke(u, v, u + side * len * 0.53, v + len * 0.48, 0.001, width, stem, leaf)
        stroke(
          u + side * len * 0.53,
          v + len * 0.48,
          u + side * len,
          v + len * 0.64,
          width,
          0.0001,
          leaf,
        )
        if (fine || s.form === 'spire')
          for (let m = 0; m < 6; m++) {
            const q = m / 7
            stroke(
              u + side * len * q,
              v + q * len * 0.78,
              u + side * (q + 0.24) * len,
              v + len * (0.55 * q + (m % 2 ? 0.54 : 0)),
              0.004,
              0.0005,
              leaf,
            )
          }
      }
      a = u
      b = v
    }
    if (p.variant === 'buds' && i % 4 !== 0) {
      stroke(x, y, x + 0.008, y + 0.045, 0.01, 0.014, base, petals)
      continue
    }
    flowerHead(brush, s, rng, { x, y, size, angle, stem, petals, core })
  }
}

function flowerHead({ stroke, dot }, s, rng, { x, y, size, angle, stem, petals, core }) {
  if (['lip', 'orchid', 'lilyStar'].includes(s.form)) {
    const count = s.form === 'lip' ? s.count : s.form === 'orchid' ? 5 : 7
    stroke(x, y, x, y + 0.297, 0.003, 0.001, stem)
    for (let i = 0; i < count; i++) {
      const v = y + (0.29 * (i + 1)) / count
      const a = i * 2.4 + angle
      const u = x + size * cos(a) * 1.34
      stroke(x, v, u, v + 0.014, 0.003, size * 0.18, stem, petals)
      for (let j = 0; j < 5; j++)
        blade(
          stroke,
          u,
          v + 0.014,
          cos(j * 1.26) * size * 0.57,
          sin(j * 1.26) * size * 0.59,
          0.007,
          size * 0.151,
          petals,
        )
      dot(u, v + 0.014, 0.006, core)
    }
    return
  }
  if (['lilyGlobe', 'starGlobe', 'ball', 'whorlTube'].includes(s.form)) {
    for (let i = 0; i < s.count; i++) {
      const t = Math.sqrt((i + 1) / s.count),
        a = i * 2.4 + angle
      const u = x + size * t * cos(a),
        v = y + size * t * sin(a) * (s.form === 'ball' ? 1 : 0.71)
      stroke(x, y, u, v, 0.002, size * 0.093, stem, petals)
      for (let k = 0; k < 5; k++)
        stroke(
          u,
          v,
          u + size * 0.31 * cos(1.26 * k),
          v + size * 0.31 * sin(1.26 * k),
          size * 0.05,
          size * 0.107,
          petals,
        )
      dot(u, v, size * 0.041, core)
    }
    return
  }
  if (['snowdrop', 'spur', 'reflex'].includes(s.form)) {
    const h = s.form === 'reflex' ? 1 : -1
    const u = x + size * 0.64 * cos(angle)
    stroke(x, y, u, y - size * 0.22, 0.003, 0.003, stem)
    for (let k = 0; k < s.count; k++) {
      const dx = size * cos((k * 2 * PI) / s.count + angle) * 0.55
      blade(stroke, u, y - size * 0.22, dx, h * size, 0.021, size * 0.184, petals)
      if (s.form === 'spur') stroke(u, y, u + dx * 0.54, y + size * 0.73, size * 0.128, 0.001, petals)
    }
    dot(u, y - size * 0.22 + size * h * 0.62, size * 0.15, core)
    return
  }
  if (s.form === 'torch') {
    const h = size * 4
    stroke(x, y, x, y + h, 0.007, 0.003, stem)
    for (let i = 0; i < s.count; i++) {
      const t = i / s.count,
        dy = y + t * h
      const dx = cos(i * 2.4) * size * (1 - t ** 6 * 0.69)
      stroke(
        x,
        dy,
        x + dx,
        dy + size * (1.28 * t * t - 0.7),
        size * 0.1,
        size * 0.16,
        lit(petals, 0.54),
        mix(core, petals, clamp(2.1 * t - 0.38)),
      )
    }
    return
  }
  if (s.form === 'bells') {
    const sign = x > 0.5 ? -1 : 1
    let a = x,
      b = y
    for (let i = 1; i <= s.count; i++) {
      const t = i / s.count
      const u = x + sign * 0.19 * t * t,
        v = y + 0.59 * t - 0.39 * t * t
      stroke(a, b, u, v, 0.003, 0.002, stem)
      stroke(u, v, u + sign * 0.029, v - 0.014, 0.0019, 0.002, stem)
      stroke(
        u + sign * 0.029,
        v - 0.014,
        u + sign * 0.045,
        v - 0.014 - size,
        0.008,
        0.018,
        lit(petals, 0.63),
        lit(petals, 1.25),
      )
      a = u
      b = v
    }
    return
  }
  if (s.form === 'trout') {
    const sign = x > 0.5 ? -1 : 1
    const u = x + sign * 0.082
    stroke(x, y, u, y + 0.04, 0.003, 0.002, stem)
    stroke(u, y + 0.04, u, y - 0.01, 0.002, 0.003, stem)
    for (let j = 0; j < 6; j++) {
      const dx = size * cos((j * PI) / 3 + angle)
      blade(
        stroke,
        u,
        y - 0.01,
        dx * 0.77,
        size * 0.51,
        -size * 0.5,
        size * 0.137,
        lit(petals, 0.77 + rng() * 0.5),
      )
      stroke(u, y - 0.01, u + dx * 0.14, y - size * 0.69, 0.001, 0.004, core)
    }
    return
  }
  if (s.form === 'bract') {
    for (let k = 0; k < 5; k++) {
      const dx = (k % 2 ? -1 : 1) * size * (1 - 0.12 * k),
        b = y + k * 0.039
      stroke(x, b, x, b + 0.04, 0.006, 0.005, petals)
      blade(stroke, x, b, dx, 0.112, -0.022, 0.021, lit(petals, 0.74 + 0.13 * k))
      stroke(x, b, x + dx * 0.41, b + 0.13, 0.006, 0.003, core)
      dot(x + dx * 0.41, b + 0.13, 0.004, [60, 25, 12])
    }
  } else if (s.form === 'raceme') {
    for (let k = 0; k < 23; k++) {
      const t = k / 23,
        dx = 0.058 * (1 - 0.81 * t) * sin(k * 2.4)
      const u = x + dx,
        v = y + t * 0.29
      stroke(x, y, x, v, 0.003, 0.001, stem, petals)
      stroke(x, v - 0.01, u, v, 0.001, 0.002, stem, petals)
      if (t > 0.73) dot(u, v, 0.006, petals)
      else
        for (let j = 0; j < 4; j++) {
          const theta = (j * PI) / 2 + angle + k,
            r = size * (0.78 - 0.53 * t)
          stroke(u, v, u + r * cos(theta), v + r * sin(theta), 0.003, r * 0.39, lit(petals, 0.7), petals)
          dot(u, v, 0.0035, core)
        }
    }
  } else if (s.form === 'iris') {
    for (const side of [-1, 0, 1]) {
      blade(stroke, x, y, side * size * 0.63, size * (side ? 0.86 : 1.11), 0, 0.016, petals)
      blade(stroke, x, y, side * size, size * (side ? -0.44 : -0.95), 0.038, 0.023, lit(petals, 0.92))
      stroke(x, y, x + side * size * 0.54, y + 0.004, 0.004, 0.001, core)
    }
  } else if (s.form === 'spire') {
    for (let k = 0; k < 36; k++) {
      const t = k / 36,
        dx = 0.047 * (1 - 0.81 * t) * sin(k * 2.4)
      stroke(
        x,
        y + t * 0.24,
        x + dx,
        y + t * 0.24 + 0.013,
        0.009,
        0.014 * (1 - 0.65 * t),
        lit(petals, 0.55),
        lit(petals, 0.76 + 0.59 * rng()),
      )
      dot(x + dx * 0.78, y + t * 0.24 + 0.012, 0.004, core)
    }
  } else if (s.form === 'umbel') {
    for (let k = 0; k < 23; k++) {
      const dx = size * (rng() * 2 - 1),
        h = y + 0.06 + 0.025 * rng() - 0.03 * (dx / size) ** 2
      stroke(x, y, x + dx, h, 0.0015, 0.0009, stem)
      dot(x + dx, h, 0.009 + 0.007 * rng(), lit(petals, 0.81 + 0.26 * rng()))
    }
  } else {
    const cup = ['goblet', 'chalice', 'cup', 'lily', 'fiveSpot', 'woodPoppy'].includes(s.form),
      cone = s.form === 'cone' || s.form === 'hat'
    const tilt = 0.44 + 0.53 * rng()
    for (let k = 0; k < s.count; k++) {
      const theta = (k * 2 * PI) / s.count + angle
      const dx = size * cos(theta) * (0.85 + 0.2 * rng())
      const dy = size * (tilt * sin(theta) * (cup ? 0.39 : 1) + (cup ? 0.49 : cone ? -0.42 : 0))
      const w =
        size *
        (cup
          ? 0.45
          : s.form === 'star' || s.form === 'wool'
            ? 0.27
            : s.form === 'fringe'
              ? 0.15
              : 2.2 / s.count)
      const lum = lit(petals, 0.63 + 0.56 * rng())
      stroke(x, y, x + dx * 0.74, y + dy * 0.74, size * 0.074, w, lit(petals, 0.57), lum)
      stroke(
        x + dx * 0.74,
        y + dy * 0.74,
        x + dx,
        y + dy,
        w,
        s.form === 'star' ? 0 : w * 0.45,
        lum,
        s.whiteTips ? [255, 255, 242] : lit(lum, 1.17),
      )
      stroke(x, y, x + dx * 0.87, y + dy * 0.87, 0.0016, 0.0004, lit(lum, 0.52), lit(lum, 1.02))
      if (s.form === 'rayBand') stroke(x, y, x + dx * 0.63, y + dy * 0.63, 0.008, w, [95, 26, 18], core)
      if (s.form === 'flannel') dot(x + dx, y + dy, w * 0.45, stem)
      if (s.form === 'ice')
        stroke(x, y, x + dx * 0.46, y + dy * 0.46, size * 0.06, w * 1.4, [255, 240, 226], lum)
      if (s.form === 'fiveSpot') dot(x + dx * 0.5, y + dy * 0.5, size * 0.106, [88, 12, 55])
      if (s.form === 'eye') stroke(x, y, x + dx * 0.44, y + dy * 0.44, 0.003, 0.009, core)
      if (s.form === 'lily')
        for (let k = 1; k < 4; k++) dot(x + dx * k * 0.16, y + dy * k * 0.16, 0.0025, core)
      if (s.form === 'fringe')
        for (let z = -1; z <= 1; z++)
          stroke(
            x + dx * 0.82,
            y + dy * 0.82,
            x + dx + dy * z * 0.19,
            y + dy - dx * z * 0.19,
            0.004,
            0.001,
            lum,
          )
    }
    const r = size * (cup ? 0.19 : cone ? 0.34 : 0.255)
    if (s.form === 'hat') stroke(x, y, x, y + size * 1.09, size * 0.21, size * 0.117, core)
    if (s.form === 'corona') stroke(x, y, x + size * 0.57, y + 0.012, size * 0.17, size * 0.32, core)
    if (s.form === 'wool')
      for (let j = 0; j < 6; j++)
        dot(x + r * cos((j * PI) / 3), y + r * 0.78 * sin((j * PI) / 3), 0.01, core)
    dot(x, y, r, s.form === 'eye' ? [222, 140, 34] : core)
    for (let k = 0; k < 24; k++)
      dot(
        x + r * 0.82 * cos(k * 2.4) * rng(),
        y + r * 0.72 * sin(k * 2.4) * rng(),
        r * 0.19,
        lit(core, 0.77 + 0.94 * rng()),
      )
  }
}

// Pad the cutout colours inside each quadrant. Alpha remains untouched so
// texture filtering no longer mixes black into the edges of narrow blades.
function padCutouts({ n, albedo, orm }) {
  const cell = n / 2
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4
      if (albedo[i + 3]) continue
      const u = x % cell,
        v = y % cell
      let source
      if (u && albedo[i - 1]) source = i - 4
      else if (u < cell - 1 && albedo[i + 7]) source = i + 4
      else if (v && albedo[i - 4 * n + 3]) source = i - 4 * n
      else if (v < cell - 1 && albedo[i + 4 * n + 3]) source = i + 4 * n
      else continue
      for (let c = 0; c < 3; c++) {
        albedo[i + c] = albedo[source + c]
        orm[i + c] = orm[source + c]
      }
    }
}
export function paintCover(p, field, tint, out) {
  if (!p.density) return
  const preset = cover[p.species]
  if (plantKind[p.species] === 'fern') {
    paintFern(out, p, preset, random(p.seed), field, isPatchMesh(p))
    padCutouts(out)
    return
  }
  const paint = plantKind[p.species] === 'grass' ? grass : flowers
  const fade = p.variant === 'dry' ? 0.86 : p.variant === 'faded' ? 0.46 : 0
  const base = mix(rgb(p.leaf), [192, 139, 66], fade)
  const tip = mix(rgb(p.tips), [224, 191, 136], fade)
  const mesh = isPatchMesh(p)
  if (preset.form === 'paramo' || preset.panicle)
    paintTussock(out, p, preset, random(p.seed), mesh ? 3 : 4)
  else if (Object.hasOwn(countryFlowers, p.species) || wildflowerProfile(p.species))
    paintWildflowers(out, p, preset, random(p.seed), mesh ? 3 : 4)
  else if (plantKind[p.species] === 'crop') paintCrop(out, p, preset, random(p.seed), mesh ? 3 : 4)
  else
    for (let id = 0; id < (mesh ? 3 : 4); id++) {
      const rng = random(p.seed + id * 19541)
      paint(painter(out, id, p), p, preset, rng, lit(base, 1 + (rng() - 0.5) * p.variation * 0.42), tip)
    }
  padCutouts(out)
  if (mesh) {
    flowerSurface(p, preset.form, out)
    if (plantKind[p.species] === 'crop') cropFinish(p, preset.form, field, out)
  }
}

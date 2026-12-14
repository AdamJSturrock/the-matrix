import { Vector3, Color } from 'three'
import { frame, surfaces } from './surfaces.js'

const { sin, cos, PI, abs, pow, exp, max, min } = Math
const up = new Vector3(0, 1, 0)
const pale = new Color('#dbed92')
const red = new Color('#ae1934')
const stripe = new Color('#132e19')
const clamp = (x) => max(0, min(x, 1))
const widthAt = (style, z) => {
  const r = Math.sqrt(max(0, 1 - z * z))
  switch (style) {
    case 'berry':
      return pow(r, 1.18) * (1 + 0.39 * z)
    case 'eggplant':
      return r * (0.91 - 0.34 * z + 0.13 * cos(PI * (z + 0.45)))
    case 'pepper':
      return pow(r, 0.55) * (1 + 0.13 * z)
    case 'cucumber':
      return pow(r, 0.57)
    case 'tomato':
      return pow(r, 0.85)
    case 'squash':
      return pow(r, 0.76) * (1 - 0.25 * z)
    case 'onion':
      return r * (1 - 0.21 * z) + 0.13 * pow(max(z, 0), 5)
    default:
      return r
  }
}

// Surface grids use the opaque quarter of the same atlas as distant cards.
// Keep winding and coordinates identical for the mesh and software projection.
export function cropSurfaces(batch, p) {
  const brush = surfaces(batch, p)
  function vertex(point, col, panel, u, v, i, j, cols) {
    batch.vertex(
      point.multiplyScalar(p.height),
      up,
      0.5 + 0.25 * ((panel % 2) + 0.055 + 0.89 * u),
      0.5 + 0.25 * ((panel >> 1) + 0.055 + 0.89 * v),
      col,
    )
    if (i && j) {
      const k = batch.count - 1
      batch.quad(k - cols - 2, k - cols - 1, k, k - 1)
    }
  }
  function fruit(center, axis, r, h, colour, style) {
    const dir = frame(axis)
    const [lobes, depth] = {
      pumpkin: [12, 0.095],
      tomato: [7, 0.043],
      pepper: [4, 0.13],
      squash: [9, 0.037],
      onion: [14, 0.012],
      berry: [6, 0.016],
    }[style] || [0, 0]
    const cols =
      style === 'melon'
        ? 64
        : style === 'pumpkin'
          ? 48
          : style === 'berry'
            ? 32
            : style === 'pepper'
              ? 28
              : 20
    const rows = style === 'melon' ? 24 : 16
    const buried = style === 'root' || style === 'onion'
    const start = buried ? Math.asin((-center.y - 0.001) / h) : -PI * 0.5
    const inset = { pepper: 0.135, pumpkin: 0.19, tomato: 0.16 }[style] || 0
    for (let j = 0; j <= rows; j++) {
      const v = (j + 0.002) / (rows + 0.004),
        z = sin(start + (PI * 0.5 - start) * v)
      const radius = widthAt(style, z)
      for (let i = 0; i <= cols; i++) {
        const u = i / cols,
          a = u * 2 * PI
        const wave = cos(a * lobes + 0.13 * sin(4 * z))
        const x = r * radius * (1 + depth * wave)
        const y = h * z * (1 - inset * pow(z, 10) + inset * 0.42 * wave * pow(z, 4))
        const pos = center.clone().addScaledVector(axis, y).addScaledVector(dir(a), x)

        const c = colour.clone().multiplyScalar((0.84 + 0.19 * z) * (1 + wave * depth * 1.58))
        if (buried) c.multiplyScalar(0.66 + 0.46 * clamp((pos.y / h) * 1.53) + 0.043 * sin(a * 28 + v))
        if (style === 'melon') {
          const band = sin(10 * a + sin(29 * z + cos(4 * a)) * 0.68 + sin(13 * z + 3 * a) * 0.43)
          c.lerp(stripe, clamp(0.46 + band * 1.07) * 0.93)
        }
        if (style === 'tomato' || style === 'pepper') c.lerp(pale, 0.055 * pow(max(0, z), 6))
        if (style === 'onion') c.lerp(pale, pow(max(0, z), 3) * 0.78)
        vertex(pos, c, 3, u, v, i, j, cols)
      }
    }
    if (style === 'berry') {
      const seed = new Color('#f2d890')
      for (let i = 0; i < 78; i++) {
        const z = ((i + 0.5) / 78) * 1.76 - 0.88
        const side = dir(i * 2.39996)
        const pos = center
          .clone()
          .addScaledVector(axis, h * z)
          .addScaledVector(side, widthAt(style, z) * r * 0.996)
        brush.bead(pos, axis, 0.031 * r, 0.056 * r, seed, 4, 3)
      }
    }
  }
  // Cucurbit leaf veins radiate from the petiole. Shape each lobe around its
  // own vein so the silhouette and the fold line agree from either side.
  function palmate(base, d, length, width, rise, arch, colour, style, phase) {
    const side = d.clone().cross(up).normalize()
    const melon = style === 'melon',
      squash = style === 'squash'
    const lobes = melon ? 7 : 5,
      cols = lobes * 10,
      rows = 9
    const depth = melon ? 0.65 : squash ? 0.35 : 0.19
    for (let j = 0; j <= rows; j++) {
      const v = (j + 0.01) / (rows + 0.01)
      for (let i = 0; i <= cols; i++) {
        const t = (i / cols) * 2 - 1,
          a = t * (melon ? 2.32 : 2.65)
        const wave = 0.5 + 0.5 * cos(t * lobes * PI)
        const edge =
          (1 - depth * pow(1 - wave, 2.26)) * (1 - 0.52 * t * t) * (0.977 + 0.023 * cos(a * 41 + phase))
        const reach = edge * v
        const pos = base
          .clone()
          .addScaledVector(d, cos(a) * length * reach)
          .addScaledVector(side, sin(a) * width * reach * 1.26)
        const roll = 0.113 * sin(phase + v * 2) * sin(a)
        pos.y +=
          rise * reach +
          arch * 3.4 * reach * (1 - reach) +
          width * reach * (roll - 0.095 * wave + 0.041 * sin(17 * a + phase))
        const col = colour.clone().multiplyScalar(0.67 + 0.39 * v + 0.046 * wave)
        col.lerp(pale, pow(wave, 14) * (0.21 - 0.114 * v))
        vertex(pos, col, 0, (t + 1) * 0.5, v, i, j, cols)
      }
    }
  }
  // A petiole, a midrib and branching lateral veins. The edge can fold back
  // towards the base as in a heart-shaped squash blade, or cup around a head.
  function lamina(base, d, length, width, rise, arch, colour, style, phase = 0) {
    const across = d.clone().cross(up).normalize()
    if (['squash', 'melon', 'cucumber'].includes(style))
      return palmate(base, d, length, width, rise, arch, colour, style, phase)
    const lettuce = style === 'lettuce'
    const cabbage = style === 'cabbage'
    const berry = style === 'berry'
    const beet = style === 'beet'
    const crinkle = lettuce ? 0.24 : beet ? 0.125 : cabbage ? 0.072 : 0.052
    const teeth = berry
      ? 0.112
      : lettuce
        ? 0.09
        : style === 'tomato'
          ? 0.14
          : style === 'eggplant'
            ? 0.071
            : 0.018
    const ragged = style === 'tomato' || style === 'eggplant'
    const rows = lettuce || cabbage ? 23 : berry ? 24 : ragged ? 14 : 10
    const cols = lettuce || cabbage ? 12 : beet || berry ? 8 : 6
    const serrations = ragged ? 4 : berry ? 10 : 7
    const bulbous = lettuce || cabbage || berry
    const tip = berry ? 0.48 : bulbous ? 0.37 : 0.69
    const veins = beet ? red : pale
    for (let j = 0; j <= rows; j++) {
      const v = j / rows
      const edge = 0.012 + pow(max(0, sin(v * PI)), tip) * (1 + (v - 0.5) * (bulbous ? 0.46 : -0.17))
      const mid = base.clone().addScaledVector(d, length * v)
      mid.y += rise * v + arch * 4 * v * (1 - v)
      for (let i = 0; i <= cols; i++) {
        const u = i / cols,
          x = 2 * u - 1,
          a = abs(x)
        const lobe = sin(PI * serrations * v + 0.25 * x) * sin(PI * serrations * v + 0.25 * x)
        const factor = 1 - a * a * lobe * teeth
        const span = edge * width * factor
        const pos = mid.clone().addScaledVector(across, x * span)
        const vein = cos(PI * 2 * (v * (berry ? 8 : 5) - a * 1.64 + x * 0.18))
        if (lettuce) pos.addScaledVector(d, crinkle * width * sin(22 * x + v * 11 + phase) * v ** 5)
        const roll = sin(phase + v * 3) * 0.23
        pos.y += span * ((cabbage ? 0.28 : lettuce ? 0.25 : 0.13) * x * x + roll * x + 0.034 * vein * a)
        pos.y +=
          crinkle * width * (sin(32 * v + phase + 6 * x) + 0.52 * cos(39 * x + v * 16)) * a * a * edge
        const c = colour
          .clone()
          .multiplyScalar(
            (0.68 + 0.44 * v) * (0.96 + vein * 0.048 + sin(17 * v + phase + 7 * x) * 0.033),
          )
        const rib = exp(-a * 23) * (1 - v * 0.84)
        c.lerp(veins, rib * (beet ? 0.94 : 0.29) + pow(max(0, vein), 12) * a * (beet ? 0.33 : 0.065))
        vertex(pos, c, 0, u, v, i, j, cols)
      }
    }
  }
  // Cupped inner leaves follow the head, with vein ridges converging at the crown.
  function wrap(phase, r, reach, colour) {
    const dir = frame(up)
    for (let j = 0; j <= 14; j++) {
      const t = j / 14
      for (let i = 0; i <= 16; i++) {
        const x = (i - 8) / 8
        const lat = -0.86 + t * (2.29 + reach - 0.68 * x * x + 0.035 * cos(x * 11 + phase))
        const a = phase + x * (1.04 + 0.25 * t) + 0.4 * t
        const pos = dir(a).multiplyScalar(r * cos(lat))
        pos.y = 0.485 + r * sin(lat)
        const col = colour.clone().multiplyScalar(0.83 + 0.24 * t)
        col.lerp(pale, 0.39 * exp(-abs(x) * 13))
        vertex(pos, col, 0, i / 16, t, i, j, 16)
      }
    }
  }
  return { ...brush, fruit, lamina, wrap }
}

// Replace the generic leaf and pollen panels with crop-specific venation
// and skin. Height and roughness follow the same features as the colour.
export function cropFinish(p, form, { noise }, { albedo, orm, height, n }) {
  const size = n / 4
  const straight = [
    'leek',
    'onion',
    'wheat',
    'rice',
    'maize',
    'barley',
    'millet',
    'oats',
    'rye',
    'sorghum',
  ].includes(form)
  const waxy = ['cabbage', 'canola', 'leek'].includes(form)
  const glossy = ['eggplant', 'pepper', 'strawberry', 'tomato'].includes(form)
  for (const skin of [false, true]) {
    const start = skin ? 3 * size : 2 * size
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const pixel = (start + y) * n + start + x,
          k = pixel * 4
        const u = (x + 0.5) / size,
          v = (y + 0.5) / size
        const grain = noise(u, v, 161, 132) - 0.5
        const mottle = noise(u, v, 9, 12) - 0.5
        const detail = noise(u, v, 39, 44) - 0.5
        let shade, relief, roughness, chlorosis
        if (skin) {
          const spots = pow(clamp((detail + 0.13) * 1.85), 6)
          const stripes = noise(u, v, 61, 4) - 0.5
          const stipple = ['cucumber', 'courgette', 'watermelon'].includes(form)
          const speckle = stipple ? 0.17 * spots + 0.094 * stripes : 0.033 * detail
          shade = 0.93 + 0.067 * mottle + 0.048 * grain + speckle
          chlorosis = 0.02 * grain + 0.022 * detail
          relief = 0.006 * grain + 0.005 * detail + (stipple ? 0.029 * spots : 0.003 * stripes)
          roughness = (glossy ? 0.13 : 0.29) + 0.39 * p.roughness + 0.075 * detail
        } else {
          const half = abs(u - 0.5) * 2
          const rib = exp(-half * (31 + 22 * v)) * (1 - 0.78 * v)
          const branch =
            (straight ? u * 14 : 7 * (v - 0.234 * half - 0.073 * half * half)) + 0.12 * mottle
          const vein = pow(abs(cos(branch * PI)), 17) * (1 - 0.41 * half)
          const cross = pow(abs(cos(PI * (branch * 3.7 + half * 7 + 0.41 * detail))), 9)
          const mottling = form === 'courgette' ? 0.25 * clamp(3 * mottle + 0.37) * cross : 0.022 * cross
          chlorosis = 0.025 * detail + 0.046 * mottle
          shade =
            0.857 + 0.133 * mottle + 0.065 * grain + 0.085 * detail + 0.16 * vein + 0.24 * rib + mottling
          relief = 0.012 * grain + 0.026 * detail + 0.032 * vein + 0.087 * rib + 0.009 * cross
          roughness = (waxy ? 0.22 : 0.32) + 0.5 * p.roughness + 0.087 * detail
        }
        albedo[k] = 255 * (shade + chlorosis)
        albedo[k + 1] = 255 * shade
        albedo[k + 2] = 255 * (shade - chlorosis)
        height[pixel] = relief
        orm[k + 1] = 255 * roughness
      }
  }
}

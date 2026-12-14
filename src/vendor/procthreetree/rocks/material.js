import { Color, Vector3 } from 'three'
import { project, inset, clamp, stoneField } from './field.js'
const { abs, max, min, floor } = Math
const rgb = (hex) => new Color(hex).convertLinearToSRGB().toArray()
const mix = (a, b, t) => a + (b - a) * t
const edge = (x, k) => clamp(1 - abs(x) * k) ** 2

// Jittered, variable-radius inclusions. A centre moves at most .29
// from its lattice point, so eight corners cover every sphere (r <= .5).
function cells(lattice, x, y, z, f) {
  x *= f
  y *= f
  z *= f
  let best = 0
  for (let i = 0; i < 8; i++) {
    const a = floor(x) + (i & 1),
      b = floor(y) + ((i >> 1) & 1),
      c = floor(z) + (i >> 2)
    const dx = x - a - 0.29 * lattice(a, b, c)
    const dy = y - b - 0.29 * lattice(a + 31, b, c)
    const dz = z - c - 0.29 * lattice(a, b - 11, c)
    const r = 0.35 + 0.15 * lattice(a, b, c + 71)
    best = max(best, 1 - (dx * dx + dy * dy + dz * dz) / (r * r))
  }
  return best
}

// All relief and optical variation travels with the asset as standard maps.
export function paintStone(p, _field, tint, { n, albedo, orm, height }) {
  const { sample, noise, lattice } = stoneField(p)
  const d = new Vector3(),
    s = {},
    mineral = rgb(p.mineral)
  const polished = p.variant === 'polished'
  const grit = p.grain
  const freq = min(158, n * 0.103) * grit
  const smoothness = p.roundness ** 3
  const wear = p.variant === 'worn' ? 0.64 : polished ? 0.19 : 1
  for (let j = 0, i = 0; j < n; j++)
    for (let k = 0; k < n; k++, i++) {
      const u = (3 * (k + 0.5)) / n,
        v = (2 * (j + 0.5)) / n
      project(
        floor(u) + 3 * floor(v),
        (u - floor(u) - 0.5) / (0.5 - inset),
        (v - floor(v) - 0.5) / (0.5 - inset),
        d,
      )
      sample(d, s)
      const { x, y, z, warp, band, bed, macro, lip, cut, crack, pit } = s
      const grain = noise(x, y, z, freq)
      const chips = noise(x, y, z, 32 * grit)
      const wash = noise(x + warp, y, z, 7)
      const fine = noise(x, y, z, freq * 2.16)
      const vein = x * 0.87 - y * 0.49 + z * 0.38 + warp * 1.46 + wash * 0.046 + chips * 0.014
      const dust = noise(x + 5.6, y + warp, z, 2.98) + 0.44 * wash + 0.21 * chips + 0.14 * grain
      let inclusion = 0
      let shade = 0.96 + 0.115 * macro + 0.11 * wash + 0.078 * chips + 0.1 * grain + 0.075 * fine
      let cavity = pit * 0.47 + p.pores * clamp((-chips - 0.36) * 3.2)
      let texture = 0,
        gloss = 0
      switch (p.pattern) {
        case 'granite':
        case 'diorite': {
          const fleck = 0.27 * chips + 0.88 * grain + 0.56 * fine
          const feldspar = clamp((fleck - 0.13 + 0.24 * wash) * 3.1)
          const mica = clamp((-fleck - 0.41 - 0.16 * macro) * 4.8)
          inclusion = 0.49 * feldspar + 0.19 * clamp(dust + 0.1)
          shade *= 1 - mica * (p.pattern === 'diorite' ? 0.48 : 0.4)
          gloss = 0.18 * feldspar + 0.23 * mica
          texture = 0.019 * feldspar - 0.021 * mica
          break
        }
        case 'column':
          inclusion = edge(vein, 43) * 0.55 + 0.18 * clamp(dust)
          texture = 0.026 * noise(x, y * 0.12, z, 27)
          break
        case 'strata':
        case 'iron':
        case 'slate':
        case 'chert':
        case 'folds':
        case 'schist': {
          const slate = p.pattern === 'slate',
            folded = p.pattern === 'folds'
          const line = bed + 0.011 * wash + 0.004 * chips + 0.002 * grain
          const lamina = noise(0.73, line, 2.72, slate ? 68 : folded ? 17 : 32)
          const thin = noise(0.4, line, 3.57, 92)
          const ribbon = 0.6 * band + 0.39 * lamina + 0.21 * thin
          inclusion =
            p.layers * clamp(0.23 + ribbon + 0.11 * dust) * (slate ? 0.36 : folded ? 0.9 : 0.56)
          if (p.pattern === 'schist') inclusion = max(inclusion, clamp(1.37 - abs(vein) * 19))
          shade += p.layers * (0.11 * ribbon + 0.085 * thin - 0.09 * lip)
          texture = p.layers * (0.045 * ribbon + 0.027 * thin - 0.083 * lip)
          gloss = p.pattern === 'schist' ? clamp(grain * 2) * 0.32 : 0.075 * inclusion
          break
        }
        case 'lava':
        case 'pumice': {
          const hole = cells(lattice, x + warp * 0.17, y, z, p.pattern === 'lava' ? 8.1 : 14)
          const rim = clamp(1 - abs(hole - 0.2) * 5)
          cavity =
            p.pores * (hole * 0.92 + clamp((grain - 0.29) * 3.7) * 0.56 + 0.36 * pit + 0.32 * cavity)
          texture = 0.058 * rim - 0.12 * hole
          shade += 0.095 * rim
          inclusion = clamp((wash + 0.6 * macro) * 0.52)
          break
        }
        case 'karst':
          inclusion = clamp(macro + wash * 0.66 + 0.14) * 0.58
          shade -= 0.18 * edge(vein + wash * 0.16, 13)
          texture = -0.054 * edge(dust, 4)
          break
        case 'clasts': {
          const large = cells(lattice, x + warp * 0.53, y * 1.51 + chips * 0.006, z + wash * 0.017, 3.9)
          const small = cells(lattice, x + warp, y * 1.19, z, 11.6)
          const clast = large > 0.04 ? large : small * 0.76
          const pebble = clamp((clast + chips * 0.115 - 0.1) * 8)
          const type = noise(x + 1.32, y, z, 4.78) + 0.22 * wash
          inclusion = pebble * clamp(0.22 + type * 1.26)
          shade *= 1 - pebble * clamp(0.27 - type * 1.6) * 0.53
          texture = clast * 0.22
          cavity += clamp(1 - abs(clast - 0.08) * 14) * 0.27
          break
        }
        case 'marble':
        case 'serpentine': {
          const seams = noise(x + warp, y, z, 2.06) + warp * 0.89 + wash * 0.17 + chips * 0.047
          inclusion =
            0.33 * edge(seams, 3) + 0.49 * edge(seams, 22) + 0.4 * edge(seams + wash * 0.29, 34)
          shade = 0.95 + 0.073 * wash + 0.035 * chips + 0.038 * grain + 0.065 * macro
          texture = -0.047 * inclusion
          break
        }
        case 'river':
          inclusion =
            clamp(1.5 - abs(bed + 0.23 * x - 0.07 + wash * 0.019 + chips * 0.005) * 63) *
            (0.6 + 0.27 * macro)
          break
        case 'glass':
          inclusion = 0.22 * clamp(band + 0.4) + 0.29 * edge(vein + 0.27 * wash, 26)
          shade = 1 + 0.09 * wash + 0.07 * macro
          break
        case 'quartz':
          inclusion = clamp(0.23 + wash * 0.39 + grain * 0.18) + 0.42 * edge(vein, 6)
          break
        case 'flint':
          inclusion = clamp((macro + wash * 0.28 - 0.16) * 8)
          gloss = -0.28 * inclusion
          break
      }
      const colony = noise(x + 4, y, z, 4.9) + 0.29 * chips + 0.24 * grain + 0.16 * fine + 0.23 * d.y
      const bloom = clamp((colony - 0.28) * 7) * p.lichen
      const rim = clamp(1 - abs(colony - 0.38) * 11) * bloom
      const stain = clamp(dust + 0.05 + 0.39 * cut - 0.19 * y)
      const occlusion = clamp(wear * (0.29 * cut + 0.63 * crack + 0.19 * lip + 0.52 * cavity))
      const rough = (1 - 0.72 * smoothness) * (p.pattern === 'glass' ? 0.14 : 1)
      const h = clamp(
        0.55 +
          wear *
            p.relief *
            rough *
            (texture +
              grain * 0.031 +
              fine * 0.017 +
              chips * 0.042 +
              wash * 0.044 -
              0.14 * cut -
              0.16 * crack -
              0.23 * cavity +
              0.075 * bloom +
              0.04 * rim),
      )
      height[i] = h
      const l = 4 * i
      for (let c = 0; c < 3; c++) {
        const matrix = mix(tint[c], mineral[c], clamp(inclusion))
        const oxide = matrix * (1 - stain * (0.057 + 0.056 * c))
        const colour = mix(
          oxide,
          [0.53, 0.55, 0.35][c] * (0.99 + 0.38 * chips + 0.21 * fine + 0.5 * rim),
          bloom,
        )
        albedo[l + c] = 255 * colour * shade * (1 - occlusion * 0.73)
      }
      albedo[l + 3] = 255
      orm[l] = 255 * (1 - occlusion)
      orm[l + 1] =
        255 *
        clamp(
          (polished ? 0.42 : 1) *
            max(0.12, p.roughness - gloss + grain * 0.095 + 0.18 * bloom + 0.22 * cavity),
        )
      orm[l + 2] = 0
      orm[l + 3] = 255 * h
    }
}

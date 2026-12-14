import { random } from '../rules.js'
const { sin, cos, abs, max, min, floor, hypot } = Math
const smooth = (t) => t * t * (3 - 2 * t)
export const clamp = (x) => max(0, min(1, x))
const mix = (a, b, t) => a + (b - a) * t

// Project six right-handed charts onto the same solid. Padding carries the
// physical pattern past each chart boundary for bilinear and mip filtering.
export const inset = 0.044
export function project(face, u, v, out) {
  const k = 1 / hypot(u, v, 1)
  switch (face) {
    case 0:
      return out.set(1, v, -u).multiplyScalar(k)
    case 1:
      return out.set(-1, v, u).multiplyScalar(k)
    case 2:
      return out.set(u, 1, -v).multiplyScalar(k)
    case 3:
      return out.set(u, -1, v).multiplyScalar(k)
    case 4:
      return out.set(u, v, 1).multiplyScalar(k)
    case 5:
      return out.set(-u, v, -1).multiplyScalar(k)
  }
}

// A shared, seeded 3D field keeps joints, bedding and colour continuous
// around corners. All distances are relative to the specimen's dimensions.
export function stoneField(p) {
  const rng = random(p.seed)
  const data = Float32Array.from({ length: 65536 }, () => rng() * 2 - 1)
  function noise(x, y, z, f) {
    x *= f
    y *= f
    z *= f
    const i = floor(x),
      j = floor(y),
      k = floor(z),
      id = i + 157 * j + 4751 * k
    const a = smooth(x - i),
      b = smooth(y - j),
      c = smooth(z - k)
    const l = mix(
      mix(data[id & 65535], data[(id + 1) & 65535], a),
      mix(data[(id + 157) & 65535], data[(id + 158) & 65535], a),
      b,
    )
    const h = mix(
      mix(data[(id + 4751) & 65535], data[(id + 4752) & 65535], a),
      mix(data[(id + 4908) & 65535], data[(id + 4909) & 65535], a),
      b,
    )
    return mix(l, h, c)
  }
  const column = p.pattern === 'column',
    glass = p.pattern === 'glass'
  const round = clamp(p.roundness + ({ fractured: -0.42, worn: 0.34, polished: 0.56 }[p.variant] ?? 0))
  const fracture = clamp(
    p.fractures * ({ fractured: 1.6, worn: 0.53, polished: 0.12 }[p.variant] ?? 1) +
      (p.variant === 'fractured' ? 0.18 : 0),
  )
  // Intersect a sheared block with irregular fracture planes. Two broad
  // opposing faces survive in bedded stone, while basalt keeps six sides.
  const slab = ['slate', 'strata', 'schist', 'iron'].includes(p.pattern)
  const phase = rng() * Math.PI * 2
  const planes = []
  for (let i = 0; i < (column ? 6 : glass ? 7 : 12); i++) {
    const a = phase + i * (column ? Math.PI / 3 : 2.4)
    const y = column ? 0 : (rng() - 0.5) * (slab ? 1.26 : 1.76)
    const r = Math.sqrt(1 - y * y) * (column ? 1.1 : 0.86 + rng() * 0.44)
    planes.push([cos(a) * r, y * (slab ? 1 : 1.19), sin(a) * r])
  }
  const lean = (rng() - 0.5) * 0.47,
    tilt = (rng() - 0.5) * 0.33
  const strike = phase + 0.63,
    nx = cos(strike),
    nz = sin(strike)
  const split = rng() * 0.84 - 0.42,
    secondary = rng() * 0.76 - 0.38
  const weather = (1 - round) ** 1.2
  function sample(d, s) {
    const { x, y, z } = d
    const top = y + lean * x + tilt * z
    let support = column
      ? abs(top)
      : max(top, -y * 1.06, abs(x + 0.16 * y + 0.12 * z), abs(z - 0.16 * x))
    for (let i = 0; i < planes.length; i++) {
      const a = planes[i]
      support = max(support, x * a[0] + y * a[1] + z * a[2])
    }
    if (glass) support = max(support, 1.22 * abs(x) + 0.72 * y, 1.1 * abs(z) + 0.68 * y)
    // Worn stones retain a little of the original bevel and asymmetric taper.
    const shape =
      (1 + round * (0.109 * x * z + 0.094 * x * y + lean * z * 0.41)) / mix(support, 1, round * 0.86)
    const a = x * shape,
      b = y * shape,
      c = z * shape
    const macro = noise(a, b, c, 1.54),
      chip = noise(a, b, c, 4.4),
      grit = noise(a, b, c, 12.2)
    const warp = macro * 0.126 + chip * 0.044 + grit * 0.015
    const strikeDistance = a * nx + c * nz + b * 0.26 + warp * 1.03 - split
    const cross = c * nx - a * nz - b * 0.65 + warp * 0.59 - secondary
    // Taper each joint along strike. Wide shoulders survive decimation,
    // narrower fissures continue into the baked height and occlusion maps.
    const joint = min(
      abs(strikeDistance),
      abs(cross) * 1.55 + clamp(0.11 - strikeDistance) * 0.36,
      abs(strikeDistance + 0.72 + 0.09 * b) * 1.74,
    )
    const damage = fracture * clamp(0.56 + 0.93 * chip + 0.64 * macro + 0.47 * grit)
    const cut = damage * clamp(1 - joint * 7.4) ** 2
    const crack = damage * clamp(1 - joint * 46)
    const step = clamp(0.5 - strikeDistance * 16) - 0.5
    const bed =
      b +
      a * (p.pattern === 'schist' ? 0.47 : 0.126) +
      c * 0.054 +
      warp * (p.pattern === 'folds' ? 2.85 : slab ? 0.26 : 0.54) +
      step * fracture * 0.075
    const band = noise(0.47, bed, 1.93, p.pattern === 'slate' ? 19 : 7.65)
    const lip = clamp((-band - 0.18) * 2.85 + grit * 0.24) * p.layers
    const pit = clamp((-grit - 0.31) * 2.6) * p.pores
    const flake = abs(chip + grit * 0.29) - 0.34
    const relief =
      (macro * (0.055 + weather * 0.056) + chip * 0.017 + grit * 0.008 - flake * weather * 0.07) *
      (glass ? 0.13 : column ? 0.25 : 1) *
      (1 - round * 0.68)
    const radius =
      shape *
      (1 + relief + weather * (step * fracture * 0.084 - 0.136 * cut - 0.043 * lip - 0.046 * pit))
    s.x = a
    s.y = b
    s.z = c
    s.warp = warp
    s.band = band
    s.bed = bed
    s.cut = cut
    s.crack = crack
    s.lip = lip
    s.pit = pit
    s.macro = macro
    s.radius = radius
  }
  // Integer cell centres need just one sample, with no interpolation.
  const lattice = (x, y, z) => data[(x + 157 * y + 4751 * z) & 65535]
  return { sample, noise, lattice }
}

import { Vector3 } from 'three'
import { random } from './rules.js'
import { shootLength } from './shoot-layout.js'

// Needle lengths in mm. The last three values tune the length of one branching
// shoot (m), the lift of its side shoots and the distribution around the axis.
// See docs/spruce.md for the botanical ranges and the modelling assumptions.
const species = {
  'Norway Spruce': [10, 25, 0.59, 0.54, 1],
  'Blue Spruce': [16, 30, 0.54, 0.39, 1],
  'Black Spruce': [6, 15, 0.38, 0.62, 0.96],
  'Sitka Spruce': [15, 25, 0.74, 0.52, 0.81],
  'West Himalayan Spruce': [33, 55, 0.84, 0.73, 1],
  'White Spruce': [15, 20, 0.59, 0.58, 1],
  'Red Spruce': [8, 25, 0.56, 0.56, 0.96],
  'Engelmann Spruce': [16, 30, 0.71, 0.48, 1],
  'Serbian Spruce': [8, 20, 0.52, 0.63, 0.49],
  'Oriental Spruce': [6, 8, 0.53, 0.56, 0.74],
}

export function spruceProfile(name) {
  if (!Object.hasOwn(species, name)) return
  const [min, max, length, sweep, depth] = species[name]
  return { min, max, length, sweep, depth, aspect: max > 30 ? 0.96 : 0.81 }
}

const { sin, cos, min, max } = Math
const forward = new Vector3(0, 0, 1)
const point = (a, axis, distance) => a.clone().addScaledVector(axis, distance)

// Local +Y follows the supporting twig. Use one deterministic arrangement for
// the cutout and for the solid shoot, independent of resolution and tree RNG.
export function spruceShoot(p, profile, tile) {
  const kind = profile.spruce
  const length = kind.length
  const span = length * profile.width * kind.aspect
  const rand = random(p.seed + 7381 + 7607 * tile)
  const jitter = () => rand() * 2 - 1
  const stems = [],
    needles = [],
    buds = []
  const short = kind.max <= 8
  const thick = kind.max >= 24
  // Separate the tips on long-needled forms. Short needles leave more space
  // between side shoots for younger forks.
  const frequency = short ? 0.95 : min(0.64, max(0.21, (0.54 * length) / (kind.max / 1000) / 32))
  const count = max(5, min(19, Math.round(profile.pairs * (frequency + 0.15 * rand()))))
  const reach = min(0.23 * length, kind.max / 1000)
  const leader = length * 0.955 - reach
  const lean = span * (jitter() * 0.19 + (profile.bend ?? 0))
  const curve = span * (0.065 + rand() * 0.14) * (tile % 2 ? 1 : -1)
  const head = (t) => new Vector3(lean * t + curve * sin(3.14 * t), leader * t, span * 0.14 * t * t)
  function twig(a, b, order, fresh, terminal) {
    const dir = b.clone().sub(a)
    const size = dir.length()
    dir.normalize()
    const side = dir.clone().cross(forward).normalize()
    const face = side.clone().cross(dir)
    const radius = order === 0 ? 0.0032 - 0.0019 * fresh : order === 1 ? 0.0017 : 0.001
    stems.push({ a, b, radius })
    if (terminal) buds.push({ b, dir, radius: order === 2 ? 0.0014 : 0.0021 })
    // Separate insertion points, progressing in a spiral down each twig.
    // Artist overrides affect density, divergence and bundle size independently.
    const cluster = profile.tuft
    const density = (1 + profile.pairs * 0.02) * (order === 0 ? 0.54 : 1)
    const sites = max(2, Math.round((size * density) / ((short ? 0.001 : 0.00145) * cluster)))
    const phase = rand() * 6.28
    for (let i = 0; i < sites; i++) {
      const t = (i + 0.5 + 0.29 * jitter()) / sites
      const base = point(a, dir, size * t)
      for (let k = 0; k < cluster; k++) {
        const turn = phase + i * 2.39996 + 0.27 * jitter() + (k * 6.283) / cluster
        const slope = max(0.04, min(1.28, profile.rise * 1.46 + 0.26 * jitter() + 0.52 * t ** 5))
        const axis = side
          .clone()
          .multiplyScalar(cos(turn))
          .addScaledVector(face, sin(turn) * kind.depth)
          .normalize()
          .multiplyScalar(cos(slope))
          .addScaledVector(dir, sin(slope))
        const mm = kind.min + (kind.max - kind.min) * (0.15 + 0.7 * rand() + 0.15 * sin(3.14 * t))
        const tip = point(base, axis, mm * 0.001)
        const light = 0.05 + 0.37 * fresh + 0.18 * t + 0.34 * jitter() + axis.z * 0.24
        needles.push({ a: base, b: tip, light })
      }
    }
  }

  // Stagger neighbouring branchlets. Small secondary forks fill the space
  // between successive years of growth without mirroring either side.
  let prev = new Vector3()
  for (let i = 0; i <= count; i++) {
    const f = i === count ? 1 : 0.065 + (0.81 * (i + 0.39 + jitter() * 0.32)) / count
    const origin = head(f)
    twig(prev, origin, 0, f, i === count)
    prev = origin
    if (i === count) break
    const sign = (i + tile) % 2 ? 1 : -1
    const wide = (span * 0.91 - sign * origin.x) * (1 - 0.68 * f * f)
    const dx = sign * max(span * 0.1, wide - reach * 0.74) * (0.62 + 0.38 * rand())
    const dy = min(leader * (1 - f) * 0.85, span * (kind.sweep + 0.31 + 0.62 * rand()))
    const dz = span * (0.44 * jitter() + 0.13)
    const end = origin.clone().add(new Vector3(dx, dy, dz))
    const forks = (kind.max < 18 ? 2 : 1) + Math.floor(rand() * (thick ? 2 : 3))
    let last = origin
    for (let j = 0; j <= forks; j++) {
      const u = j === forks ? 1 : (j + 0.6 + 0.22 * jitter()) / (forks + 0.5)
      const knot = origin.clone().lerp(end, u)
      knot.x += sin(u * Math.PI) * dx * 0.12
      knot.y -= sin(u * Math.PI) * dy * 0.13
      twig(last, knot, 1, u * 0.7 + f * 0.3, j === forks)
      last = knot
      if (j === forks) break
      const side = j % 2 ? 1 : -1
      const branch = new Vector3(
        dx * 0.24 - side * sign * dy * 0.32,
        dy * 0.28 + side * sign * dx * 0.38,
        span * 0.32 * jitter(),
      )
      branch.multiplyScalar(0.36 + 0.61 * rand()).add(knot)
      const limit = max(span * 0.4, min(span * 0.84, span * 0.96 - reach))
      branch.x = max(-limit, min(limit, branch.x))
      branch.y = min(leader, branch.y)
      twig(knot, branch, 2, 0.65 + 0.35 * f, true)
    }
  }
  // Keep a designer's widest, densest custom shoot inside the close-up
  // budget. Thin uniformly across the whole shoot, including its tip.
  const densityLimit = 12000
  const retained =
    needles.length <= densityLimit
      ? needles
      : Array.from(
          { length: densityLimit },
          (_, i) => needles[Math.floor((i * needles.length) / densityLimit)],
        )
  const triangles = stems.length * 8 + buds.length * 24 + retained.length * 4
  const needleScale = shootLength(p, kind) / length
  return { stems, needles: retained, buds, length, span, triangles, needleScale }
}

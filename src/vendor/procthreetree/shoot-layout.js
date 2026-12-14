import { Vector3 } from 'three'
import { random } from './rules.js'

const { sin, cos, PI, min } = Math
const up = new Vector3(0, 1, 0)
const forward = new Vector3(0, 0, 1)

// Stagger the annual tiers and vary the number and orientation of limbs.
// Precompute from a separate stream so pruning a limb cannot rotate its neighbours.
export function branchTiers(p) {
  const rand = random(p.seed + 2639)
  const tiers = []
  while (tiers.length < p.branches) {
    const start = tiers.length
    const count = min(p.branches - start, 4 + Math.floor(3 * rand()))
    const phase = 2 * PI * rand()
    for (let i = 0; i < count; i++) {
      const f = (i + 0.5) / count
      tiers.push({
        t: (start + count * (0.38 + 0.19 * f + 0.09 * rand())) / p.branches,
        angle: phase + (i * 2 * PI) / count,
      })
    }
  }
  return tiers
}

export function shootLength(p, kind) {
  return Math.min(0.14 * p.height, p.leafSize * kind.scale)
}

// A shoot is a branching unit. Only the individual needles or fascicles
// spiral around it. Native side shoots follow the local bank of the bough.
export function shootLayout(p, profile, dir, side, j) {
  const kind = profile.spruce ?? profile.pine ?? profile.branchlet
  const pine = !!profile.pine
  const length = shootLength(p, kind)
  const flank = new Vector3(),
    normal = new Vector3(),
    tangent = new Vector3()
  let size, line, chord, phase
  function start(path, direction, roll) {
    line = path
    chord = direction
    phase = roll
    flank.crossVectors(chord, Math.abs(chord.y) > 0.95 ? forward : up).normalize()
    flank.applyAxisAngle(chord, 0.37 * sin(phase))
    normal.crossVectors(flank, chord)
    const span = line[0].distanceTo(line.at(-1))
    size = min(length * (pine ? 1.12 : 1.24), length * 0.86 + span * 0.72) * (0.96 + 0.12 * cos(phase))
  }
  function place(k, i, t) {
    const leader = t === 1
    const jitter = j()
    const sign = (i % 2 ? -1 : 1) * (cos(phase) < 0 ? -1 : 1)
    tangent
      .subVectors(line[k + 1], line[k])
      .normalize()
      .lerp(chord, 0.36)
      .normalize()
    const sweep = leader ? jitter * 0.07 : sign * (1.12 - 0.54 * t + 0.32 * jitter)
    const lift = (pine ? 0.39 - 0.55 * p.droop : 0.31 * t - 0.53 * p.droop) + j() * (pine ? 0.36 : 0.37)
    dir.copy(tangent).addScaledVector(flank, sweep).addScaledVector(normal, lift).normalize()
    // Fold around a common upper surface. A little twist reveals the sides
    // of a shoot in profile without turning entire neighbouring cards over.
    side
      .crossVectors(dir, normal)
      .normalize()
      .applyAxisAngle(dir, (pine ? 0.84 : 0.64) * sin(phase + i * 2.4) + (pine ? 0.19 : 0.24) * j())
    return size * (leader ? 1.06 : 0.83 + 0.11 * t) * (1 + 0.21 * j())
  }
  return { start, place }
}

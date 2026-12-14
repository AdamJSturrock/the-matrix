import { Vector3 } from 'three'

const radial = (angle) => new Vector3(Math.cos(angle), 0, Math.sin(angle))

// Exposure models accumulated coastal pruning, independently of animated wind.
// Keep the same branch order and random stream as the headland is exposed.
export function montereyBranch(p, trunk, wind, angle, u, { at, limb, spray, r, rows }) {
  const { height: h, coastalExposure: exposure } = p
  const base = at(trunk, p.start + u * (0.97 - p.start))
  const heading = radial(angle)
  const windward = Math.max(0, -heading.dot(wind))
  const damage = exposure * windward * (1.15 - 0.4 * u)
  const width = h * p.spread * (0.67 + 0.37 * exposure) * (1 - 0.68 * u)
  const reach = width * (0.82 + p.irregularity * 0.28 * r()) * (1 - 0.58 * damage)
  const arm = heading
    .multiplyScalar(reach)
    .addScaledVector(wind, width * exposure * (0.44 - 0.32 * windward))
  const crown = h * (0.54 + 0.41 * u - exposure * (0.045 + 0.16 * u) + 0.065 * r())
  arm.y = Math.max(0.04 * h, (crown - base.y) * (0.31 + 0.72 * p.lift) * (1 - 0.54 * damage))
  const radius = p.radius * (0.58 - 0.42 * u)
  const scaffold = limb(base, arm, radius, 16, rows === 3 ? 26 : 16, 1, 0.08 * r() - 0.085, 0.09)
  for (let f = 0; f < p.forks; f++) {
    const t = (f + 0.52 + 0.32 * r()) / p.forks
    const start = at(scaffold, 0.36 + 0.63 * t)
    const a = angle + (f % 2 ? 1 : -1) * (1.28 - 0.74 * t + 0.4 * r())
    const branch = radial(a)
    const burn = damage + exposure * Math.max(0, -wind.dot(branch)) * 0.23
    const vigour = Math.max(0, Math.min(1, 1.3 - 1.58 * burn + 0.22 * r()))
    const length = h * p.spread * (0.21 + 0.13 * r()) * (0.52 + 0.48 * vigour)
    branch.multiplyScalar(length).addScaledVector(wind, exposure * length * 0.74)
    branch.y = (crown - start.y + 0.05 * h * r()) * (0.38 + 0.57 * vigour)
    const fork = limb(start, branch, radius * (0.49 - t * 0.32), 8, 8, 2, 0.13 * r())
    const cluster = at(fork, 0.75)
    const tint = 0.72 + 0.36 * u + 0.18 * r()
    // Outermost sprays form flattened, broken pads. Suppressed windward
    // shoots leave exposed wood while the lee side keeps its foliage.
    for (let k = 0; k < 9; k++) {
      const anchor = at(fork, 0.41 + (k + 0.55 + 0.3 * r()) * 0.065)
      const shoot = radial(a + 2.4 * k + r() * 0.49)
      const span = h * (0.067 + 0.032 * r()) * (0.22 + 0.78 * vigour)
      shoot.multiplyScalar(span).addScaledVector(wind, span * exposure * 0.52)
      shoot.y = span * (0.55 + r() * 0.63 - 0.32 * exposure)
      const twig = limb(anchor, shoot, radius * 0.053, 4, 3, 3, 0.08)
      spray(twig, cluster, tint, vigour * 1.14)
    }
  }
}

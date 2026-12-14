import { Color, Vector3 } from 'three'
import { random } from './rules.js'
import { peeling } from './designer.js'

// Each hanging sheet starts on an actual trunk grid edge. Append open strips
// after the branch graph so their indices cannot change twig attachments.
export function peelBark(p, wood, grids, links) {
  if (!peeling.has(p.barkType) || !p.peelAmount || !p.peelLift || grids[0] < 10) return 0
  const rng = random(p.seed + 80731),
    [segments, sides] = grids
  const paper = ['scroll', 'paper'].includes(p.barkType),
    shag = p.barkType === 'shaggy'
  const fibre = p.barkType === 'stringybark' || p.barkType === 'fibrous'
  const amount = Math.round(
    p.peelAmount *
      (fibre ? 112 : paper ? 54 : 34) *
      (p.detail === 'closeup' ? 1 : 0.57) *
      (p.barkDevelopment ?? 1),
  )
  const at = (row, side) => row * (sides + 1) + side
  const { sin, cos, PI } = Math
  for (let i = 0; i < amount; i++) {
    const t = p.barkTransition < 1 ? p.barkTransition * (0.5 + 0.54 * rng()) : 0.19 + 0.56 * rng()
    const row = Math.min(segments - 1, Math.max(2, Math.round(t * segments)))
    const cols = paper ? 5 : fibre ? 1 : 3
    const side = Math.floor(rng() * (sides - cols))
    const start = wood.count,
      rows = paper ? 10 : 7
    const roll = paper ? 3.6 + rng() * 1.72 : shag ? 1.35 : 0.47
    const len = Math.min(
      p.height * 0.21,
      p.radius * (0.6 + rng()) * (paper ? 0.59 : shag ? 1.9 : fibre ? 2.2 : 3.75),
      p.height * t * 0.86,
    )
    const axis = new Vector3()
      .fromArray(wood.pos, at(row + 1, side) * 3)
      .sub(new Vector3().fromArray(wood.pos, at(row - 1, side) * 3))
      .normalize()
    const fraction = (fibre ? 0.19 : paper ? 0.89 : 0.66) * (0.69 + 0.3 * rng())
    const shade = new Color(1.16, 0.95, 0.73).multiplyScalar(0.72 + rng() * 0.55)
    grids.push(rows, cols, 4)
    links.push(0, row / segments, 0)
    for (let j = 0; j <= rows; j++) {
      const q = j / rows
      for (let k = 0; k <= cols; k++) {
        const a = at(row, side),
          b = a + k
        const z = q * (0.93 + 0.07 * sin(k * 5.3 + i))
        const angle = z * roll
        const width = fraction * (1 - z * (0.23 + 0.1 * sin(j * 4 + i)))
        const from = (arr) =>
          new Vector3().fromArray(arr, 3 * a).lerp(new Vector3().fromArray(arr, 3 * b), width)
        const normal = from(wood.nor).normalize()
        const point = from(wood.pos)
          .addScaledVector(axis, (-len * sin(angle)) / roll)
          .addScaledVector(
            normal,
            p.peelLift *
              len *
              (((1 - cos(angle)) / roll) * (shag ? 0.45 : 1) +
                0.09 * z +
                0.042 * z * sin((PI * k) / cols)),
          )
        if (p.habit !== 'uprooted') point.y = Math.max(0.001, point.y)
        const u = wood.uv[2 * a] + width * (wood.uv[2 * b] - wood.uv[2 * a])
        const v = wood.uv[2 * a + 1] - (len * z) / p.barkScale
        const n = normal.multiplyScalar(cos(angle)).addScaledVector(axis, sin(angle)).normalize()
        wood.vertex(point, n, u, v, shade)
        const cur = wood.count - 1
        if (j && k) wood.quad(cur - cols - 2, cur - 1, cur, cur - cols - 1)
      }
    }
  }
  return amount
}

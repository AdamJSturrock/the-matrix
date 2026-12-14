import { Color, MathUtils, Vector3 } from 'three'
import { random } from './rules.js'
import { surface } from './junction.js'
import { plantKind, shrubs } from './plants/catalog.js'
import { countryTrees } from './plants/countries/index.js'
import { isNature } from './nature/catalog.js'
import { isRock } from './rocks/catalog.js'

// Leave specialised root systems and non-woody stems to their own generators.
const specialised = new Set([
  'Traveller’s Tree',
  'Cabbage Tree',
  'Mountain Cabbage Tree',
  'Joshua Tree',
  "Dragon's Blood Tree",
  'Quiver Tree',
  'Rhizophora racemosa',
  'Bald Cypress',
])

export function supportsSurfaceRoots(species, habit) {
  return (
    habit !== 'uprooted' &&
    !isNature(species) &&
    !isRock(species) &&
    !plantKind[species] &&
    !shrubs[species] &&
    !specialised.has(species) &&
    !['frond', 'pleated'].includes(countryTrees[species]?.shape) &&
    !/ (Palm|Tree Fern|Mangrove)$/.test(species)
  )
}

const { sin, cos, PI } = Math
const { smoothstep } = MathUtils
const up = new Vector3(0, 1, 0)
export function surfaceRoots(p, trunk, grids, links, joints) {
  if (!supportsSurfaceRoots(p.species, p.habit)) return
  const rng = random(p.seed ^ 0x4f1bbcdd)
  const relief = random(p.seed ^ 0x221b1097)
  const forks = random(p.seed ^ 0x2c359b1)
  const { radius: r, surfaceRoots: amount } = p
  const { wood, path } = trunk
  const paper = p.barkType === 'paper' || p.barkType === 'scroll'
  const bark = new Color()
  const rim = Array.from({ length: trunk.sides }, (_, i) =>
    new Vector3().fromArray(wood.pos, i * 3).setY(0),
  )
  // Find the foot of the actual flare in this root's sector. On a tree
  // with buttresses this can be several times the nominal trunk radius.
  function collar(direction) {
    let best = -Infinity,
      foot
    for (const v of rim) {
      const radius = v.length()
      const alignment = direction.dot(v) / radius
      if (alignment < 0.97) continue
      const score = radius + r * 5 * (alignment - 1)
      if (score > best) {
        best = score
        foot = v
      }
    }
    if (!foot) return r
    direction.copy(foot).normalize()
    return foot.length()
  }

  // Fade the trunk's own normals, colour and grain over the emerging ridge.
  function blend(pos, normal, colour, startAngle) {
    let i = 0
    while (i < path.length - 2 && path[i + 1].y < pos.y) i++
    const t = MathUtils.clamp(
      (pos.y - path[i].y) / Math.max(0.0001, path[i + 1].y - path[i].y),
      0,
      0.999,
    )
    const row = i + t
    const centre = path[i].clone().lerp(path[i + 1], t)
    const offset = Math.atan2(centre.z - pos.z, pos.x - centre.x) - startAngle
    const angle = startAngle + Math.atan2(sin(offset), cos(offset))
    const col = (angle * trunk.sides) / (2 * PI)
    const base = surface(trunk, row, col)
    const mix = 1 - smoothstep(pos.distanceTo(base.pos) / r, 0.08, 0.94)
    if (!mix) return
    const uv = surface(trunk, row, col, true)
    joints.push(wood.count, uv.u, uv.v, mix)
    colour.lerp(bark.setRGB(base.tint.x, base.tint.y, base.tint.z), mix)
    normal.lerp(base.normal, mix).normalize()
  }

  // The same root collar grows into a surface run as the slider increases.
  // A cross section has its seam on the ground and a rounded, raised crest.
  // Build the sections first so the normals follow the actual varying slope.
  function trace(base, direction, length, width, low, foot, fork = false) {
    const random = fork ? forks : rng
    const side = direction.clone().cross(up)
    const phase = random() * 2 * PI
    const startAngle = Math.atan2(-direction.z, direction.x)
    const curve = (random() - 0.5) * 0.24
    const drift = (random() - 0.5) * 0.43
    const compact = amount === 0
    const close = p.detail === 'closeup'
    const segments = fork ? 8 : compact ? 8 : close ? 24 : 16
    const sides = fork ? 8 : compact ? 10 : close ? 16 : 12
    grids.push(segments, sides, fork ? 2 : 1)
    links.push(-1, 0, 0)
    const colour = new Color()
    const sections = []
    for (let i = 0; i <= segments; i++) {
      const t = i / segments
      const d = length * t
      const bend = t * (curve * sin(7 * t + phase) + drift * t + 0.018 * sin(14 * t - phase))
      const center = base
        .clone()
        .addScaledVector(direction, d)
        .addScaledVector(side, length * bend)
      // The visible ridge subsides before it narrows to a point.
      const taper = 0.008 + 0.992 * (1 - 0.49 * t) * Math.sqrt(1 - t ** 5)
      const swell = 1 + 0.136 * sin(11 * t + phase) + 0.064 * sin(19 * t - phase)
      const shoulder = fork ? 0 : 1 - smoothstep(d, 0, foot + r * 1.2)
      // Bury the open first ring inside its parent, including slender
      // forks whose first section turns sharply across a broader root.
      const inlet = i === 0 ? (fork ? 0.38 : 0.51) : 1
      const halfWidth = width * taper * swell * (1 + 0.59 * shoulder) * inlet
      const crest = low ? 0.25 + 0.065 * sin(13 * t + phase) : 0.94 + 0.16 * sin(8 * t + phase)
      const height =
        halfWidth * (crest + (low ? 0.13 : 1.38) * shoulder) * (1 - 0.99 * smoothstep(t, 0.54, 1))
      sections.push({ center, halfWidth, height })
      trunk.extent = Math.max(trunk.extent ?? 0, center.length() + halfWidth)
    }
    let distance = 0
    for (let i = 0; i <= segments; i++) {
      const t = i / segments
      const { center, halfWidth, height } = sections[i]
      const prev = sections[Math.max(0, i - 1)]
      const next = sections[Math.min(segments, i + 1)]
      if (i) distance += center.distanceTo(prev.center)
      const tangent = next.center.clone().sub(prev.center)
      const slope = (prev.height - next.height) / tangent.length()
      tangent.normalize()
      const across = tangent.clone().cross(up)
      const earth = (fork ? 1 : smoothstep((distance - foot) / r, -0.3, 1.9)) * (paper ? 0.82 : 0.23)
      for (let j = 0; j <= sides; j++) {
        const a = (2 * PI * j) / sides
        // Only the top of a partly buried root is visible. Flatten the
        // underside so the outer edges make contact along the ground.
        const rise = Math.max(0, -cos(a))
        const ridge = 1 + 0.046 * sin(5 * a + t * 5 + phase) + 0.034 * cos(3 * a - t * 8)
        const pos = center.clone().addScaledVector(across, -sin(a) * halfWidth * ridge)
        pos.y = height * rise * ridge
        const normal = across.clone().multiplyScalar(-sin(a) * height)
        normal.y = -cos(a) * halfWidth
        normal.addScaledVector(tangent, slope * rise * normal.y).normalize()
        const shade = (0.24 + 0.65 * rise) * (1 - 0.36 * t)
        colour.setRGB(1 - 0.88 * earth, 1 - earth, 1 - 1.065 * earth).multiplyScalar(shade)
        if (!fork && distance < foot + r) blend(pos, normal, colour, startAngle)
        const b = wood.count
        wood.vertex(pos, normal, j / sides + phase, distance / p.barkScale + phase, colour)
        if (i && j) wood.quad(b - sides - 2, b - sides - 1, b, b - 1)
      }
    }
    return sections
  }

  // Keep the seeded direction and the exposure bias of the original anchors.
  // Do not use their Y coordinates. A height-based attachment can otherwise
  // leave the entire root above ground on a tall tree with a slender stem.
  let index = 0,
    shallow = 0
  return (points) => {
    const delta = points.at(-1).clone().sub(points[0]).setY(0)
    const load = MathUtils.clamp(delta.length() / r, 1, 4.8)
    const direction = delta.normalize()
    const radius = collar(direction)
    const start = Math.min(r * 0.38, radius * 0.35)
    const base = direction.clone().multiplyScalar(start)
    const foot = radius - start
    if (index % 3 === 0) shallow = index + Math.floor(relief() * 3)
    const low = index === shallow
    const major = index++ % 2 === 0
    const reach = major ? 0.86 + rng() * 1.09 : 0.07 + rng() * 0.71
    const length = foot + r * load * ((0.05 + rng() * 0.17) * Math.min(1, p.flare) + amount * reach)
    const width = r * (major ? 0.51 : 0.37) * (0.86 + rng() * 0.28) * (0.89 + 0.17 * p.flare)
    const sections = trace(base, direction, length, width, low, foot)
    if (major && amount > 0) {
      // This exact centre ring is kept by every reduced mesh. Start the
      // fork inside it and let the fork emerge as more root is exposed.
      const mid = sections.length >> 1
      const { center, halfWidth } = sections[mid]
      const angle = (forks() < 0.5 ? 1 : -1) * (0.43 + forks() * 0.58)
      const branch = sections[mid + 1].center
        .clone()
        .sub(sections[mid - 1].center)
        .normalize()
        .applyAxisAngle(up, angle)
      const span = length * (0.23 + 0.245 * forks()) * (0.15 + 0.85 * amount)
      trace(center, branch, span, halfWidth * 0.73 * Math.sqrt(amount), low, 0, true)
    }
  }
}

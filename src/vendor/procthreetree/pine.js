import { Vector3 } from 'three'
import { random } from './rules.js'
import { shootLength } from './shoot-layout.js'

// Nominal needle reach (mm) for drawing the fascicles. These are modelling
// values, not measured distributions. Keep the genus explicit. A common name
// like "Wollemi Pine" or the generic pine shape isn't enough to opt in.
const reach = {
  'Scots Pine': 52,
  'Italian Stone Pine': 125,
  'Eastern White Pine': 90,
  'Japanese Black Pine': 103,
  'Jack Pine': 34,
  'Great Basin Bristlecone Pine': 24,
  'Swiss Stone Pine': 72,
  'Mexican Blue Pine': 83,
  'Mexican Weeping Pine': 190,
  'Maritime Pine': 165,
  'Aleppo Pine': 87,
  'Gray Pine': 240,
  'Longleaf Pine': 310,
  'Ponderosa Pine': 180,
  'Himalayan Blue Pine': 140,
  'Lacebark Pine': 76,
  'Radiata Pine': 121,
  'Lodgepole Pine': 53,
  'Sugar Pine': 82,
  'Jeffrey Pine': 178,
  'Coulter Pine': 210,
  'Torrey Pine': 242,
  'Knobcone Pine': 116,
  'Bishop Pine': 110,
  'Western White Pine': 82,
  'Whitebark Pine': 58,
  'Limber Pine': 57,
  'Rocky Mountain Bristlecone Pine': 28,
  'Two-needle Pinyon': 39,
  'Loblolly Pine': 174,
  'Slash Pine': 228,
  'Shortleaf Pine': 94,
  'Pitch Pine': 98,
  'Red Pine': 135,
  'Virginia Pine': 53,
  'Austrian Pine': 130,
  'Mountain Pine': 54,
  'Canary Island Pine': 253,
  'Turkish Pine': 125,
  'Japanese Red Pine': 93,
  'Japanese White Pine': 48,
  'Chinese Pine': 126,
  'Korean Pine': 94,
  'Chir Pine': 255,
  'Dwarf Stone Pine': 55,
}

export function pineProfile(name, preset) {
  if (!Object.hasOwn(reach, name)) return
  const needle = reach[name] / 1000
  // Match the preset's crown scale. Editing height alone keeps needle size stable.
  // Keep the stem longer than the longest terminal fascicle on dwarf forms.
  const length = Math.max(0.11, needle * 1.95, Math.min(1.13, preset.height * preset.leafSize * 0.151))
  // The donor supplies needle flexibility. The editable droop control
  // changes branch direction without invalidating the leaf atlas.
  const weep = min(1, max(0, (preset.droop ?? 0) - 0.27) * 2.4)
  return { needle, length, weep, scale: length / preset.leafSize, aspect: needle < 0.07 ? 0.74 : 0.94 }
}

const { cos, sin, min, max, PI } = Math
const forward = new Vector3(0, 0, 1)

// Each year's terminal buds produce stems. Fascicles spiral around the new
// wood, with all the needles in one fascicle emerging from a single socket.
export function pineShoot(p, profile, tile) {
  const { length, needle, aspect, weep } = profile.pine
  const span = length * profile.width * aspect
  const rand = random(p.seed + 5197 + 31583 * tile)
  const jitter = () => 2 * rand() - 1
  const stems = [],
    buds = [],
    needles = []
  const tuft = profile.tuft
  const short = needle < 0.07
  const bristlecone = needle <= 0.03
  const tip = length * 0.965 - needle * 1.07
  const lean = span * ((profile.bend ?? 0) + 0.19 * jitter())
  // A long woody axis with short needles carries more lateral shoots.
  // Radiata has one terminal whorl. Longleaf has a single tuft.
  const forks = bristlecone ? 1 : min(7, max(3, Math.round(length / (needle * 1.75))))
  const forkCount = profile.tipSpray ? (needle / length > 0.2 ? 0 : 3) : forks + Math.floor(rand() * 3)
  const bent = needle >= 0.07
  const fall = bent ? min(0.27, needle * 0.56 + 0.18 * weep) : 0
  const bareBase = bristlecone ? 0.028 : profile.tipSpray ? 0.23 + 0.29 * rand() : short ? 0.09 : 0.19
  const phase = rand() * PI * 2
  const axisAt = (t) => new Vector3(lean * t + 0.085 * span * sin(PI * t), tip * t, span * 0.16 * t * t)
  function branch(a, b, leader, start, end) {
    const radius = min(0.005, length * 0.011) * (leader ? 1 - 0.48 * start : 0.57)
    stems.push({ a, b, radius })
    const dir = b.clone().sub(a)
    const distance = dir.length()
    dir.normalize()
    if (end === 1) buds.push({ b, dir, radius: radius * 1.38 })
    const side = dir.clone().cross(forward).normalize()
    const front = side.clone().cross(dir)
    const bare = leader ? bareBase : 0.09
    if (end <= bare) return
    const low = max(0, (bare - start) / (end - start))
    // The short, persistent needles of the two bristlecones form a dense brush.
    const density =
      (0.52 + 0.059 * profile.pairs) *
      (bristlecone ? 5400 : short ? 970 : 630) *
      (profile.tipSpray ? 1.54 : 1)
    const sites = max(1, Math.round((distance * (1 - low) * density) / tuft))
    const turn = rand() * 2 * PI
    for (let i = 0; i < sites; i++) {
      const t = low + ((1 - low) * (i + 0.5 + 0.35 * jitter())) / sites
      const base = a.clone().lerp(b, t)
      const age = start + (end - start) * t
      const az = turn + i * 2.39996 + 0.21 * jitter()
      const slope = min(
        1.44,
        max(0.16, profile.rise * 0.92 + 0.31 * age + 0.44 * age ** 4 + 0.2 * jitter()),
      )
      const size = needle * (0.72 + 0.36 * rand()) * (1 - 0.13 * age ** 7)
      // The sheath holds the bases together, then the tips spread apart.
      const splay = (bristlecone ? 0.31 : 0.12) + 0.19 * rand()
      for (let k = 0; k < tuft; k++) {
        const angle = ((k + 0.25 * jitter()) * 2 * PI) / tuft
        const theta = az + cos(angle) * splay
        const angleUp = slope + sin(angle) * splay * 0.69
        const d = side
          .clone()
          .multiplyScalar(cos(theta))
          .addScaledVector(front, sin(theta))
          .multiplyScalar(cos(angleUp))
          .addScaledVector(dir, sin(angleUp))
        d.z -= weep * (1 - age * 0.63)
        const b = base.clone().addScaledVector(d.normalize(), size * (0.92 + 0.13 * rand()))
        b.y = max(0.018 * length, b.y)
        let mid
        if (bent) {
          // A long needle first points along the new shoot, then bends
          // out and down. Keep a shared elbow in the atlas and solid mesh.
          mid = base
            .clone()
            .lerp(b, 0.5)
            .addScaledVector(dir, size * fall * (0.55 - age * 0.22))
          mid.z += size * fall * 0.42
          b.z -= size * fall * (0.52 - age * 0.26)
        }
        const light = 0.06 + 0.52 * age + 0.24 * d.z + 0.29 * jitter() + (leader ? 0.02 : 0)
        needles.push({ a: base, mid, b, light })
      }
    }
  }
  let origin = new Vector3(),
    start = 0
  for (let i = 0; i <= forkCount; i++) {
    const nodeIndex = Math.floor(i / 3)
    const t =
      i === forkCount
        ? 1
        : profile.tipSpray
          ? 0.41 + i * 0.061 + 0.025 * jitter()
          : 0.13 +
            (0.54 * (nodeIndex + 0.32 + 0.17 * (i % 3) + 0.07 * jitter())) / Math.ceil(forkCount / 3)
    const node = axisAt(t)
    branch(origin, node, true, start, t)
    if (t < 1) {
      const a = phase + ((i % 3) * 2 * PI) / 3 + nodeIndex * 2.4 + 0.27 * jitter()
      const across = max(span * 0.32, span * 0.98 - needle * 0.63)
      const b = new Vector3(
        cos(a) * across * (0.83 + 0.16 * rand()),
        tip * (t + (1 - t) * (0.32 + 0.52 * rand())),
        sin(a) * span * 0.45 + span * 0.14,
      )
      branch(node, b, false, 0, 1)
    }
    origin = node
    start = t
  }
  // Fit even a very narrow custom atlas without cutting needles in half.
  let x = span * 0.96,
    y = length * 0.99
  for (const { mid, b } of needles) {
    x = max(x, Math.abs(b.x), Math.abs(mid?.x ?? 0))
    y = max(y, b.y, mid?.y ?? 0)
  }
  const sx = (span * 0.96) / x,
    sy = (length * 0.99) / y
  if (sx < 1 || sy < 1) {
    const seen = new Set()
    for (const { a, mid, b } of [...stems, ...needles]) {
      for (const v of [a, mid, b])
        if (v && !seen.has(v)) {
          seen.add(v)
          v.x *= sx
          v.y *= sy
        }
    }
  }
  // Limit unusually wide, densely edited sprays by retaining whole fascicles.
  const limit = Math.floor((bent ? 4200 : 12000) / tuft)
  if (needles.length > limit * tuft) {
    const count = needles.length / tuft
    for (let i = 0; i < limit; i++) {
      const index = Math.floor((i * count) / limit) * tuft
      needles.copyWithin(i * tuft, index, index + tuft)
    }
    needles.length = limit * tuft
  }
  const triangles = 8 * stems.length + 24 * buds.length + (bent ? 12 : 4) * needles.length
  return {
    stems,
    needles,
    buds,
    length,
    span,
    triangles,
    needleScale: shootLength(p, profile.pine) / length,
  }
}

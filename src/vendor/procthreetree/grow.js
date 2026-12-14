import { peelBark } from './peeling.js'
import { leafRecorder } from './leaf-transforms.js'
import { coarse, customOrgan, organShape } from './designer.js'
import { conditionShape, fracture, deposit, topple } from './conditions.js'
import { attachPlants } from './attachments.js'
import { growNature } from './nature/geometry.js'
import { growFern } from './plants/fern-geometry.js'
import { growTussock } from './plants/tussock.js'
import { growCrop } from './plants/crop-geometry.js'
import { rockGeometry } from './rocks/geometry.js'
import { growthParameters } from './growth.js'
import { fronds, featherFrond } from './plants/fronds.js'
import { countryTrees } from './plants/countries/index.js'
import { evergreenPresets } from './plants/evergreens.js'
import { broadleaves } from './plants/broadleaves.js'
import {
  australianCrowns,
  boleRadius,
  eucalypts,
  gumBlossom,
  scaffold,
} from './plants/australian-trees.js'
import { branchReach, woodlandCrowns } from './plants/woodlands.js'
import { detailCanopy } from './canopy.js'
import { autumnLeaves } from './autumn.js'
import { growFlowers } from './plants/flowers.js'
import { growCards, emptyBark } from './plants/cards.js'
import { plantKind, shrubs, isCard, isPatchMesh, isTreeMesh } from './plants/catalog.js'
import { shrubStem } from './plants/shrub.js'
import * as T from 'three'
import { montereyBranch } from './monterey.js'
import { fitJunction, junction } from './junction.js'
import { noiseSource } from './noise.js'
import { barkField, barkSettings } from './bark.js'
import { supportsSurfaceRoots, surfaceRoots } from './surface-roots.js'
import { foliageProfile } from './foliage.js'
import { branchTiers, shootLayout, shootLength } from './shoot-layout.js'
import { random, rules } from './rules.js'
const V = T.Vector3,
  up = new V(0, 1, 0),
  forward = new V(0, 0, 1),
  { sin, cos, PI, pow, max, min } = Math
const radial = (a) => new V(cos(a), 0, sin(a))
const samplePath = (points, t) => {
  const x = t * (points.length - 1),
    i = min(points.length - 2, Math.floor(x))
  return points[i].clone().lerp(points[i + 1], x - i)
}
// Write floats directly into resizable buffers, avoiding boxed JS arrays and
// the final double-to-float copy on dense canopies.
class Batch {
  count = 0
  triangles = 0
  constructor(capacity) {
    this.capacity = capacity
    this.pos = new Float32Array(capacity * 3)
    this.nor = new Float32Array(capacity * 3)
    this.tint = new Float32Array(capacity * 3)
    this.uv = new Float32Array(capacity * 2)
    this.idx = new Uint32Array(capacity * 6)
  }
  reserve(capacity) {
    if (capacity > this.capacity) {
      for (const key of ['pos', 'nor', 'tint', 'uv', 'idx']) {
        const old = this[key]
        this[key] = new old.constructor((old.length / this.capacity) * capacity)
        this[key].set(old)
      }
      this.capacity = capacity
    }
  }
  vertex(p, n, u, v, c) {
    if (this.count === this.capacity) this.reserve(this.capacity * 2)
    const i = this.count++
    p.toArray(this.pos, i * 3)
    n.toArray(this.nor, i * 3)
    c.toArray(this.tint, i * 3)
    this.uv[i * 2] = u
    this.uv[i * 2 + 1] = v
  }
  quad(a, b, c, d) {
    let i = this.triangles * 3
    this.idx[i++] = a
    this.idx[i++] = b
    this.idx[i++] = c
    this.idx[i++] = a
    this.idx[i++] = c
    this.idx[i] = d
    this.triangles += 2
  }
  geometry() {
    const g = new T.BufferGeometry()
    for (const [key, arr, n] of [
      ['position', this.pos, 3],
      ['normal', this.nor, 3],
      ['color', this.tint, 3],
      ['uv', this.uv, 2],
    ]) {
      g.setAttribute(key, new T.BufferAttribute(arr.slice(0, this.count * n), n))
    }
    const sub = this.idx.subarray(0, this.triangles * 3)
    g.setIndex(new T.BufferAttribute(this.count < 65535 ? Uint16Array.from(sub) : sub.slice(), 1))
    if (this.triangles) g.computeBoundingSphere()
    return g
  }
}
function specimen(recipe) {
  const p = { ...recipe }
  if (p.habit === 'sapling') {
    p.height *= 0.63
    p.radius *= 0.38
    p.bend *= 0.48
    p.spread *= 0.68
    p.flare *= 0.4
    p.lift = Math.min(1, p.lift + 0.16)
    p.branches = Math.max(5, Math.round(p.branches * 0.58))
    p.forks = Math.max(3, p.forks - 2)
    p.leafSize *= 1.15
  } else if (p.habit === 'old') {
    p.radius *= 1.43
    p.spread *= 1.14
    p.bend *= 1.36
    p.twist *= 1.22
    p.flare *= 1.35
    p.density *= 0.78
    p.irregularity = Math.max(0.82, p.irregularity)
  } else if (p.habit === 'windswept') {
    if (p.species === 'Monterey Cypress') p.coastalExposure = Math.min(1, p.coastalExposure * 1.18)
    else p.lean += 0.23
    p.lift *= 0.68
    p.irregularity *= 1.3
  }
  if (!plantKind[p.species]) conditionShape(p)
  if (shrubs[p.species]) {
    if (p.variant === 'compact') p.height *= 0.79
    if (p.variant === 'spreading') p.height *= 0.84
    if (p.species === 'Bigleaf Hydrangea') p.leafSize *= 1.85
    if (p.species === 'King Protea') p.leafSize *= 1.42
  }
  return p
}
export function cardGeometry(recipe) {
  return growCards(recipe, new Batch(1), new Batch(16), random(recipe.seed))
}
const patchGrowers = { flower: growFlowers, crop: growCrop, fern: growFern, grass: growTussock }
export function grow(input = {}) {
  const recipe = rules(input)
  if (recipe.asset === 'nature')
    return { wood: emptyBark(new Batch(1)), ...growNature(recipe, new Batch(8192), random(recipe.seed)) }
  if (recipe.asset === 'rock')
    return { wood: rockGeometry(recipe), foliage: new Batch(1).geometry(), leaves: 0 }
  if (isPatchMesh(recipe))
    return {
      wood: emptyBark(new Batch(1)),
      ...patchGrowers[plantKind[recipe.species]](recipe, new Batch(8192), random(recipe.seed)),
    }
  if (isCard(recipe.species)) return cardGeometry(recipe)
  const p = specimen(growthParameters(recipe))
  const form = p.habit === 'pollarded' ? null : australianCrowns[p.species]
  const grounded = supportsSurfaceRoots(p.species, p.habit)
  const babul = p.species === 'Babul'
  const jujube = p.species === 'Ber Tree'
  const hingot = p.species === 'Hingot'
  const zigzag = p.species === 'Ber' || p.species === 'Gugal'
  let rng = random(p.seed),
    leafRand = random(p.seed + 893)
  const r = () => rng() * 2 - 1,
    j = () => leafRand() * 2 - 1
  const h = p.height,
    wood = new Batch(32768),
    foliage = new Batch(Math.max(512, Math.ceil(p.branches * p.forks * p.density * 600))),
    crownForm = woodlandCrowns[p.species],
    broadleaf = broadleaves[p.species]?.crown,
    spruce =
      crownForm?.spire ||
      [
        'Mexican Weeping Pine',
        'Siberian Fir',
        'Blue Spruce',
        'Norway Spruce',
        'Black Spruce',
        'Douglas Fir',
      ].includes(p.species),
    pine = p.shape === 'pine'
  const scale = h / 10,
    rows = p.detail === 'closeup' ? 3 : 2
  const bands = p.barkType === 'paper' || p.barkType === 'ringed'
  const surfaceNoise = noiseSource(p.seed + 13)
  const surfaceRecipe = barkSettings(p)
  const nativeSkin = evergreenPresets[surfaceRecipe.species]?.barkType === p.barkType
  const relief =
    coarse.has(p.barkType) || nativeSkin
      ? barkField(p.barkType, surfaceNoise, p.scars, surfaceRecipe)
      : null
  const young = new T.Color(p.youngBark)
  const old = new T.Color(p.bark)
  for (const c of ['r', 'g', 'b']) young[c] = Math.min(5, young[c] / Math.max(0.025, old[c]))
  const skin = []
  const grids = [],
    joints = []
  let parent, forkFocus
  // Keep the true attachment graph. Two crossing twigs can be closer to
  // one another than to their own parent, especially on a weeping canopy.
  const paths = new WeakMap()
  const origins = new WeakMap()
  const branches = [],
    blades = [],
    regions = []
  const placements = leafRecorder()
  function attachBlade(base) {
    const link = origins.get(base)
    blades.push(link?.id ?? grids.length / 3 - 1, link?.t ?? 1)
  }
  const attachments = new WeakMap()
  function at(path, t) {
    const point = samplePath(path, t)
    origins.set(point, { id: paths.get(path), t })
    if (path === parent?.path) attachments.set(point, t)
    return point
  }
  let leaves = 0,
    barkFocus
  // Transport the radial frame along each limb, including through vertical bends.
  function limb(
    origin,
    delta,
    radius,
    segments,
    sides,
    level,
    arch = 0,
    endRatio = 0,
    ivory = false,
    root,
  ) {
    const points = [origin],
      rough = p.twist * (level === 0 ? 0.017 : 0.075)
    const length = delta.length(),
      phase = r() * PI
    const lateral = delta.clone().cross(up).normalize()
    for (let i = 1; i <= segments; i++) {
      const t = i / segments,
        pt = origin.clone().addScaledVector(delta, t)
      pt.y += length * arch * sin(t * PI)
      pt.addScaledVector(lateral, length * rough * (sin(5 * t + phase) - sin(phase)) * 0.65)
      if (level && i < segments && zigzag)
        pt.addScaledVector(lateral, length * rough * (i % 2 ? 1 : -1) * (level === 3 ? 0.68 : 1.2))
      if (!level) pt.addScaledVector(radial(phase + 6 * t), length * p.bend * 0.098 * t)
      const f = (level ? 1 : p.bend) * length * rough * 0.32
      pt.addScaledVector(new V(r(), r() * 0.6, r()), f)
      if (!level) pt.x += length * (sin(8 * t + phase) - sin(phase)) * 0.022 * p.bend
      if (form && !root && level < 3) {
        // Change direction between forks, keeping the ends on the same
        // attachment graph for wind, growth and the lower detail meshes.
        const sway = length * form.bend * (level ? p.twist : p.bend) * sin(PI * t)
        if (!level) pt.addScaledVector(radial(phase + 3.4 * t), sway * 0.057)
        else {
          pt.addScaledVector(lateral, sway * (0.067 * sin(8 * t + phase) + 0.055))
          pt.y += sway * 0.059 * cos(phase + 9 * t)
        }
      }
      if (quadrijuga && level <= 1) {
        // Crooked scaffolds turn in more than one plane between forks.
        const bend = length * sin(PI * t) * (level ? p.twist : p.bend)
        pt.addScaledVector(radial(phase + 8 * t), bend * (level ? 0.102 : 0.084))
        pt.y += bend * sin(phase + 10 * t) * 0.058
      }
      if (coast && level <= 2) {
        // A vertical start followed by a turn towards the lee, with separate
        // bends along each scaffold. Keep both attachment points fixed.
        const curve = length * p.coastalExposure * sin(PI * t)
        pt.addScaledVector(coast, -curve * (level ? 0.072 : 0.113))
        if (level) {
          pt.y += curve * (0.074 * sin(t * 7 + phase) + 0.047 * cos(phase))
          pt.addScaledVector(lateral, curve * 0.066 * sin(t * 8 + phase))
        }
      }
      if (level === 3 && willow) pt.x += sin(t * 10 + phase) * length * 0.015
      points.push(pt)
    }
    if (root) return root(points)
    // Smooth the control polygon without moving either attachment.
    if (level < 3) {
      const previous = points.map((q) => q.clone())
      for (let i = 1; i < segments; i++)
        points[i]
          .multiplyScalar(0.48)
          .addScaledVector(previous[i - 1], 0.26)
          .addScaledVector(previous[i + 1], 0.26)
    }
    if (!level) {
      // Sample the same growth curve more densely for the furrowed silhouette.
      const path = new T.CatmullRomCurve3(points)
      // A shrub's root collar is less than 3% of its height. Resample
      // after growth so reducing its tessellation never changes the seed.
      if (bush) {
        segments = rows === 3 ? 16 : 8
        sides = rows === 3 ? 28 : 16
      } else {
        segments *= rows === 3 ? 4 : 2
        sides = rows === 3 ? 104 : 64
      }
      const rings = path.getPoints(segments)
      points.splice(0, points.length, ...rings)
    }
    let axis = new V(1, 0, 0),
      distance = 0
    // Whole turns meet at the seam. Keep the grain in proportion on thin twigs.
    const circumference = 2 * PI * radius
    const loops = max(1, Math.round(circumference / (0.91 * p.barkScale)))
    const tileHeight =
      p.barkType === 'ringed'
        ? 2.8 * p.barkScale
        : min(1.14 * p.barkScale, max(0.15, circumference * 1.6))
    if (!level) parent = { path: points, sides, wood, loops }
    const attachment = level === 1 && !palm && attachments.get(origin)
    const join = attachment && junction(parent, attachment, points, radius)
    if (join && !forkFocus) forkFocus = join.focus
    const extra = join?.extra ?? 0
    const start = wood.count
    const id = grids.length / 3
    const link = origins.get(origin)
    branches.push(link?.id ?? 0, link?.t ?? 0, extra)
    paths.set(points, id)
    origins.set(points.at(-1), { id, t: 1 })
    grids.push(segments + extra, sides, level)
    // Reserve the additional rows without altering the growth path or RNG.
    for (let j = 0; j < extra; j++) {
      for (let s = 0; s <= sides; s++) {
        const a = wood.count
        wood.vertex(origin, up, 0, 0, up)
        if (s) wood.quad(a - 1, a, a + sides + 1, a + sides)
      }
    }
    for (let i = 0; i <= segments; i++) {
      const t = i / segments,
        dir = points[min(i + 1, segments)]
          .clone()
          .sub(points[max(0, i - 1)])
          .normalize()
      if (i) distance += points[i].distanceTo(points[i - 1])
      if (Math.abs(axis.dot(dir)) > 0.98) axis.copy(up)
      axis.addScaledVector(dir, -axis.dot(dir)).normalize()
      const other = dir.clone().cross(axis)
      const collar = level && level < 3 ? 1 + 0.28 * Math.exp(-t * 15) : 1
      let rad =
        radius *
        collar *
        (palm && !level
          ? 0.93 - 0.29 * t + 0.13 * cos(t * 8) + 0.038 * sin(t * 80)
          : 0.027 + 0.973 * pow(1 - t, level ? 0.86 : oak ? 0.89 : 0.76))
      if (form && !level) rad = radius * boleRadius(form, p.start, t)
      if (endRatio) rad = radius * endRatio + rad * (1 - endRatio)
      if (!level && date) rad = radius * (1.07 - 0.23 * t + 0.35 * t ** 10 + 0.172 * (1 - t) ** 9)
      if (!level && desertDate) rad = radius * (0.924 - 0.13 * t + 0.147 * t ** 8 + 0.18 * (1 - t) ** 8)
      if (!level && fern)
        rad = radius * (0.91 + 0.36 * (1 - t) ** 5 + (silverFern ? 0.34 : 0.57) * t ** 8)
      if (!level && fanPalm && !windmill)
        rad = radius * (1.04 - 0.28 * t + 0.149 * t ** 7 + 0.18 * (1 - t) ** 8)
      if (!level && traveller) rad = radius * (0.98 - 0.16 * t + 0.35 * t ** 5)
      if (!level && p.species === 'Coconut Palm')
        rad = radius * (0.87 - 0.22 * t + 0.36 * (1 - t) ** 8 + 0.178 * t ** 9)
      if (!level && wine) rad = radius * (1.17 - 0.21 * t - 0.37 * t ** 5)
      if (!level && waxPalm) rad = radius * (1 - 0.34 * t + 0.14 * (1 - t) ** 9 + 0.12 * t ** 12)
      if (!level && bristle) rad = radius * (1 - 0.79 * t - 0.18 * t ** 5)
      if (!level && kauri) rad = radius * (1.28 - 0.17 * t) * (1 - t ** 9)
      if (!level && royal)
        rad =
          radius *
          (0.83 +
            0.24 * sin(1.23 * PI * t) +
            0.21 * (1 - t) ** 8 -
            0.168 * T.MathUtils.smoothstep(t, 0.74, 0.84))
      if (!level && quiver) rad = radius * (1.18 - 0.62 * t + 0.23 * (1 - t) ** 5)
      if (!level && joshua) rad = radius * (1.02 - 0.58 * t + 0.18 * (1 - t) ** 5)
      if (!level && yew) rad = radius * (1.11 - 0.95 * t ** 0.81)
      // Bottle trunks have their own radial profile, separate from the crown.
      if (!level && crownForm?.bole)
        rad = radius * branchReach({ widths: crownForm.bole }, t) * (1 - 0.98 * t ** 16)
      if (!level && grandidier) rad = radius * (1.58 - 0.34 * t) * (1 - 0.97 * t ** 18)
      if (!level && windmill) rad = radius * (0.76 + 0.29 * t + 0.04 * cos(76 * t))
      if (!level && p.species === 'Australian Boab')
        rad = radius * (1.24 + 0.61 * sin(PI * t * 1.34)) * (1 - 0.98 * t ** 8)
      if (!level && baobab)
        rad = radius * (1.75 - 0.76 * t + 0.13 * sin(PI * t * 1.9)) * (1 - 0.98 * t ** 10)
      if (!level && floss) rad = radius * (1 + 0.54 * sin(PI * min(1, t * 1.8))) * (1 - pow(t, 1.56))
      if (!level && dragon) rad = radius * (1 - 0.39 * t) * (1 - 0.97 * t ** 12)
      // Sequoias retain a thick bole well above the lowest branches.
      if (!level && p.species === 'Giant Sequoia') rad = radius * (1 - 0.97 * t ** 1.9)
      if (!level && redwood) rad = radius * (1 - 0.97 * t ** 1.35)
      const flare = level ? 0 : p.flare * Math.exp(-t * (bald ? 11 : 20))
      // Frame a real ring below the crown, even for leaning and swollen trunks.
      if (!level && i === Math.round(segments * min(0.16, max(0.085, p.start * 0.6))))
        barkFocus = [...points[i], rad * (1 + flare)]
      const c = new T.Color()
      for (let s = 0; s <= sides; s++) {
        const a = (s * 2 * PI) / sides
        const n = axis.clone().multiplyScalar(cos(a)).addScaledVector(other, sin(a))
        const fluting = 0.029 * sin(13 * a + 5 * t + phase) + 0.019 * sin(9 * a - 6 * t + phase)
        const ripple = level
          ? 0
          : 0.012 * sin(23 * a + sin(9 * t + phase) * 2 + sin(41 * t)) +
            0.007 * sin(29 * a + t * 25 + phase) +
            0.003 * cos(a * 44 + 12 * t)
        let k =
          (!level && (olive || cork || bristle || andean || argan)
            ? 0.16 * sin(6 * a + 12 * t) + 0.083 * cos(4 * a - 7 * t)
            : 0) +
          (bands && !level ? 0.31 : 1) * (ripple + fluting) +
          1 +
          0.056 * sin(5 * a + 3 * t) +
          0.035 * cos(3 * a - 2 * t) +
          flare * (1 + (grounded ? 0.35 : 0.56) * cos(9 * a + 2 * t))
        if ((kapok || fig || tualang || crownForm?.buttress) && !level && t < 0.29) {
          // Thin buttress fins blend into the trunk above the root flare.
          const ridge = pow(0.5 + 0.5 * cos(7 * a + 0.55 * sin(10 * t)), 12)
          k += ridge * (fig ? 1.74 : 1.6 + 2.25 * p.flare) * pow(1 - t / 0.29, 2.6)
        }
        if (!level && (p.species === 'Red Tingle' || p.species === 'Yellow Tingle')) {
          const ridge = (0.5 + 0.5 * cos(6 * a + 0.48 * sin(10 * t))) ** 3
          k += p.flare * (0.53 + ridge) * max(0, 1 - t * 3.5) ** 2
        }
        if (!level && (yew || coast || cypress))
          k += (yew ? 0.149 : 0.064) * sin(8 * a + 1.57 * t + 0.31 * sin(13 * t)) * (1 - 0.6 * t)
        const b = wood.count
        let u = (s / sides) * loops + phase
        let v = distance / tileHeight + phase
        let reliefOffset = 0
        let stain = 0
        if (!level) {
          // Drift the grain over successive tiles without opening the UV seam.
          const drift = surfaceNoise.noise(s / sides, t, 5, 11) - 0.5
          u += 0.12 * drift + 0.14 * sin(9 * t + phase)
          v += (bands ? 0.055 : 0.78) * (0.16 * drift + 0.073 * cos(3 * a + 4 * t))
          if (relief) {
            const sample = relief(u, v)
            reliefOffset =
              min(0.019 * p.barkScale, rad * 0.065) * sample.relief * (p.barkDevelopment ?? 1)
          }
          stain = surfaceNoise.noise(s / sides, t, 8, 6) - 0.5
        }
        const upper =
          p.barkTransition < 1
            ? T.MathUtils.smoothstep(
                points[i].y / h + 0.062 * stain,
                p.barkTransition - 0.052,
                p.barkTransition + 0.074,
              )
            : 0
        const age = Math.max(upper, Math.min(1, (level + t) * 0.44) * p.twigSmooth)
        skin[b] = age
        reliefOffset *= 1 - age
        const split =
          !level && p.habit === 'lightning'
            ? max(
                0,
                1 -
                  Math.abs(
                    Math.atan2(
                      sin(a + 1.27 + 0.28 * sin(t * 13) + 0.13 * sin(t * 59)),
                      cos(a + 1.27 + 0.28 * sin(t * 13) + 0.13 * sin(t * 59)),
                    ),
                  ) /
                    0.24,
              )
            : 0
        const ring = points[i].clone().addScaledVector(n, (k - 0.42 * split) * rad + reliefOffset)
        if (grounded && !level && !i) ring.y = 0
        else if (p.habit !== 'uprooted') ring.y = Math.max(0, ring.y)
        const moss =
          p.weathering * max(0, 1 - ring.y / (h * 0.21)) * (0.6 + 0.4 * sin(a * 4 + phase + t * 15))
        const ao = (0.6 + 0.4 * min(1, t * 7)) * (0.68 + 0.32 * min(1, ring.y / (0.06 * h)))
        const tint = ao * (1 + stain * 0.49)
        c.setRGB(tint * (1 - 0.52 * moss), tint * (1 + 0.09 * moss), tint * (1 - 0.45 * moss))
        if (age > 0)
          for (const ch of ['r', 'g', 'b'])
            c[ch] *= 1 + (young[ch] - 1) * age * (upper > 0.001 ? 1 : 0.38)
        if (split > 0.04) c.setRGB(1.64, 1.24, 0.56).multiplyScalar(split > 0.76 ? 0.096 : 1)
        if (ivory) c.setRGB(8.6, 9.1, 9).multiplyScalar(0.56 + 0.44 * t)
        if (p.habit === 'charred')
          c.multiplyScalar(0.59 + 0.31 * cos(a * 8 + t * 7) + 0.18 * sin(t * 93))
        if (royal && !level && t > 0.86) c.multiply(new T.Color(0.37, 0.73, 0.23))
        const slope =
          0.12 * sin(5 * a + 3 * t) +
          0.1 * cos(13 * a + 5 * t + phase) +
          flare * 0.39 * sin(9 * a + 2 * t)
        n.addScaledVector(axis, -slope * sin(a))
          .addScaledVector(other, slope * cos(a))
          .addScaledVector(dir, level ? 0.05 : 0.065 + flare * 0.38)
          .normalize()
        wood.vertex(ring, n, u, v, c)
        if (i && s) {
          const a = b - sides - 2
          wood.quad(a, a + 1, b, b - 1)
        }
      }
    }
    if (join) fitJunction(join, start, sides, points, tileHeight, joints)
    return points
  }
  const bristle = p.species === 'Great Basin Bristlecone Pine',
    swiss = p.species === 'Swiss Stone Pine',
    rhodo = p.species === 'Himalayan Rhododendron',
    mountainBirch = p.species === 'Mountain Birch',
    quadrijuga = p.species === 'Polylepis' || p.species.startsWith('Polylepis '),
    andean = p.species === 'Andean Polylepis' || quadrijuga,
    waxPalm = p.species === 'Quindío Wax Palm',
    silverFern = p.species === 'Silver Tree Fern',
    wine = p.species === 'Chilean Wine Palm',
    traveller = p.species === 'Traveller’s Tree',
    seaGrape = p.species === 'Sea Grape',
    argan = p.species === 'Argan Tree',
    apple = p.species === 'Apple Tree',
    orange = p.species === 'Sweet Orange',
    ghaf = p.species === 'Ghaf Tree',
    patula = p.species === 'Mexican Weeping Pine'
  const royal = p.species === 'Cuban Royal Palm',
    doum = p.species === 'Doum Palm',
    acai = p.species === 'Açaí Palm',
    desertDate = p.species === 'Date Palm',
    fern = silverFern || p.species === 'Tasmanian Tree Fern',
    snow = p.species === 'Snow Gum',
    alder = p.species === 'Black Alder',
    tualang = p.species === 'Tualang',
    guanacaste = p.species === 'Guanacaste',
    brazil = p.species === 'Brazil Nut Tree',
    kauri = p.species === 'Kauri',
    quiver = p.species === 'Quiver Tree',
    jack = p.species === 'Jack Pine',
    loopRoot = p.species === 'Loop-root Mangrove',
    lenga = p.species === 'Lenga Beech'
  const norfolk = p.species === 'Norfolk Island Pine',
    parana = p.species === 'Paraná Pine',
    grandidier = p.species === 'Grandidier’s Baobab',
    pohutukawa = p.species === 'Pōhutukawa',
    silverBirch = p.species === 'Silver Birch',
    paperBirch = p.species === 'Paper Birch',
    riverBirch = p.species === 'River Birch',
    himalayan = p.species === 'Himalayan Birch',
    birch = himalayan || paperBirch || riverBirch,
    palo = p.species === 'Blue Palo Verde',
    silk = p.species === 'Persian Silk Tree',
    windmill = p.species === 'Windmill Palm',
    fever = p.species === 'Fever Tree',
    tulip = p.species === 'American Tulip Tree'
  const date = p.species === 'Canary Island Date Palm',
    cabbage = p.species === 'Cabbage Tree',
    fig = p.species === 'Moreton Bay Fig',
    cork = p.species === 'Cork Oak',
    whitePine = p.species === 'Eastern White Pine',
    blackPine = p.species === 'Japanese Black Pine',
    deodar = p.species === 'Deodar Cedar',
    floss = p.species === 'Silk Floss Tree',
    marula = p.species === 'Marula',
    fanPalm =
      doum ||
      windmill ||
      countryTrees[p.species]?.shape === 'pleated' ||
      p.species === 'Bismarck Palm' ||
      p.species === 'California Fan Palm',
    stone = p.species === 'Italian Stone Pine',
    mangrove = loopRoot || p.species === 'Red Mangrove' || p.species === 'Rhizophora racemosa',
    kapok = p.species === 'Kapok',
    aspen = p.species === 'Quaking Aspen',
    larch = p.species === 'Tamarack' || p.species === 'European Larch' || p.species === 'Japanese Larch',
    dawn = p.species === 'Dawn Redwood',
    giant = p.species === 'Giant Sequoia',
    rainbow = p.species === 'Rainbow Eucalyptus',
    redbud = p.species === 'Eastern Redbud',
    chain = p.species === 'Golden Chain Tree',
    joshua = cabbage || p.species === 'Joshua Tree'
  const palm =
      waxPalm ||
      countryTrees[p.species]?.shape === 'frond' ||
      wine ||
      traveller ||
      royal ||
      acai ||
      desertDate ||
      fern ||
      date ||
      fanPalm ||
      p.species === 'Coconut Palm',
    umbrella = p.species === 'Flat-top Acacia',
    willow = ghaf || p.species === 'Weeping Willow'
  const cypress = p.species === 'Italian Cypress',
    feather = fronds[p.species],
    washingtonia = p.species === 'California Fan Palm',
    yew = p.species === 'English Yew',
    yellowwood = p.species === 'Outeniqua Yellowwood',
    cedar = p.species === 'Atlas Cedar',
    gum = snow || p.species === 'American Sycamore' || p.species === 'River Red Gum'
  const oak = p.species === 'English Oak' || p.species === 'Northern Red Oak',
    layered = whitePine || blackPine || deodar || cedar || p.species === 'Japanese Maple',
    swept = p.habit === 'windswept'
  const baobab = p.species === 'African Baobab',
    redwood = p.species === 'Coast Redwood',
    ginkgo = p.species === 'Ginkgo',
    olive = p.species === 'Mediterranean Olive',
    puzzle = p.species === 'Monkey Puzzle',
    dragon = p.species === "Dragon's Blood Tree",
    banyan = p.species === 'Indian Banyan',
    poinciana = p.species === 'Royal Poinciana' || p.species === 'Golden Trumpet Tree',
    bald = p.species === 'Bald Cypress',
    beech = p.species === 'European Hornbeam' || p.species === 'European Beech'
  const bush = shrubs[p.species]
  const coast = p.species === 'Monterey Cypress' ? radial((p.windAngle * PI) / 180) : null
  let stemHeight = crownForm?.stem ?? 0.97
  if (grandidier) stemHeight = 0.804
  if (pohutukawa || silk || palo || fever) stemHeight = 0.68
  if (palm) stemHeight = 0.55 + p.start * 0.31
  if (waxPalm) stemHeight = 0.79 + 0.13 * p.start
  if (traveller) stemHeight = 0.348
  if (royal) stemHeight = 0.698 + 0.133 * p.start
  if (date) stemHeight = 0.514 + 0.26 * p.start
  if (washingtonia) stemHeight = 0.727 + 0.11 * p.start
  if (yew) stemHeight = 0.689
  if (silverFern) stemHeight = 0.72
  if (mountainBirch || argan || seaGrape || andean) stemHeight = 0.61
  if (rhodo || apple || orange || ghaf) stemHeight = 0.68
  if (doum) stemHeight = 0.29 + 0.22 * p.start
  if (quiver) stemHeight = 0.406
  if (guanacaste || p.species === 'Desert Ironwood') stemHeight = 0.66
  if (kauri || brazil || tualang) stemHeight = 0.84
  if (cork || fig || marula) stemHeight = 0.67
  if (floss || blackPine) stemHeight = 0.79
  if (stone || kapok) stemHeight = 0.83
  if (mangrove || redbud || chain) stemHeight = 0.74
  if (joshua) stemHeight = 0.64
  if (umbrella) stemHeight = 0.78
  if (oak) stemHeight = 0.82
  if (baobab || olive || banyan) stemHeight = 0.68
  if (dragon) stemHeight = 0.53
  if (poinciana) stemHeight = 0.76
  if (coast) stemHeight = 0.9 - 0.29 * p.coastalExposure
  if (bush) stemHeight = bush.caudex ?? 0.028
  if (form) stemHeight = form.height
  if (!palm && p.habit === 'pollarded') stemHeight = 0.51
  if (p.habit === 'charred') stemHeight *= 0.85
  const leader = new V(h * p.lean * (bush ? 0.14 : 1), h * stemHeight, h * (p.leanZ ?? 0))
  if (coast) leader.addScaledVector(coast, h * 0.24 * p.coastalExposure)
  const trunk = limb(
    new V(),
    leader,
    p.radius,
    36,
    32,
    0,
    0,
    p.habit === 'pollarded' ? 0.62 : bush?.caudex ? 0.42 : 0,
  )
  if (p.habit === 'uprooted') {
    const rootRng = random(p.seed + 719)
    for (let i = 0; i < 17; i++) {
      const a = i * 2.39996
      const size = h * (0.092 + 0.092 * rootRng())
      const dir = radial(a)
        .multiplyScalar(size)
        .addScaledVector(up, -size * (0.26 + 0.51 * rootRng()))
      const root = limb(
        at(trunk, 0.019),
        dir,
        p.radius * (0.19 + 0.24 * rootRng()),
        13,
        9,
        1,
        -0.04,
        0.11,
      )
      for (let q = 0; q < 5; q++) {
        const tip = radial(a + (q % 2 ? 1 : -1) * (0.38 + 0.91 * rootRng())).multiplyScalar(
          size * (0.21 + 0.45 * rootRng()),
        )
        tip.y = -size * rootRng() * 0.42
        limb(at(root, 0.42 + 0.13 * q), tip, p.radius * (0.084 - 0.011 * q), 6, 5, 2, -0.085)
      }
    }
  }
  const roots = surfaceRoots(p, parent, grids, branches, joints)
  const rootCount = palm ? 5 : 9
  const rootStart = grids.length
  for (let a = 0; a < rootCount; a++) {
    const d = ((a + 0.16 * r()) * PI * 2) / rootCount
    // Spread anchoring roots against the prevailing load on exposed sites.
    const anchor = p.growth ? 1 + 0.52 * p.exposure * max(0, -cos(d)) : 1
    limb(
      at(trunk, (waxPalm ? 0.002 : 0.015) + (waxPalm ? 0.004 : 0.026) * rng()),
      radial(d)
        .multiplyScalar(p.radius * anchor * (1.72 + p.flare + r() * 0.48))
        .addScaledVector(up, -p.radius * scale * 0.63),
      p.radius * (0.24 + p.flare * 0.21),
      8,
      10,
      1,
      -0.06,
      0,
      false,
      roots,
    )
  }
  // Root forks occupy extra mesh grids. Keep crown seeds independent of those grids.
  const rootForks = (grids.length - rootStart) / 3 - rootCount
  // Avicennia sends pencil roots up from buried lateral roots. Their
  // bases belong to the pinned root system, independent of crown motion.
  const greyMangrove = p.species === 'Grey Mangrove' || p.species === 'Black Mangrove'
  if (greyMangrove && p.habit !== 'uprooted') {
    for (let ray = 0; ray < 17; ray++) {
      const a = ray * 2.39996 + 0.17 * r()
      const reach = h * p.spread * (0.65 + 0.46 * rng())
      for (let i = 0; i < 10; i++) {
        const base = radial(a + 0.105 * r()).multiplyScalar(p.radius * 1.4 + (reach * (i + rng())) / 10)
        const height = h * (0.025 + 0.054 * rng())
        limb(
          base,
          new V(0.09 * r(), 1, 0.09 * r()).multiplyScalar(height),
          h * (0.0021 + 0.0011 * rng()),
          4,
          5,
          2,
          0,
          0.22,
        )
      }
    }
  }
  if (p.species === 'Walking Palm' || p.species === 'Iriartea deltoidea') {
    // Separate stilt roots fan out from progressively higher trunk nodes.
    for (let i = 0; i < 15; i++) {
      const from = at(trunk, 0.076 + (i % 5) * 0.044)
      const to = radial(i * 2.4).multiplyScalar(h * (0.052 + 0.036 * (i % 3)))
      to.y = -0.008 * h
      limb(from, to.sub(from), p.radius * (0.41 + 0.05 * (i % 4)), 8, 6, 1, 0.036, 0.62)
    }
  }
  // Pin basal roots, including the extra root plate of an uprooted tree.
  for (let i = 3; i < branches.length; i += 3) branches[i] = -1
  if (mangrove) {
    // Stilt roots start well above ground and divide on the descending arc.
    for (let i = 0; i < 11; i++) {
      const top = at(trunk, 0.17 + 0.35 * rng())
      const a = i * 2.39996 + 0.33 * r()
      const span = h * p.spread * (0.27 + 0.32 * rng())
      const primary = limb(
        top,
        radial(a)
          .multiplyScalar(span)
          .addScaledVector(up, -top.y - 0.04),
        p.radius * (0.31 + 0.15 * rng()),
        14,
        8,
        1,
        0.21,
        0.42,
      )
      for (const side of [-1, 1]) {
        const fork = at(primary, 0.4 + 0.31 * rng())
        const step = radial(a + side * (0.56 + 0.52 * rng())).multiplyScalar(span * (0.4 + 0.29 * rng()))
        step.y = -fork.y - 0.04
        limb(fork, step, p.radius * 0.16, 9, 6, 2, 0.12, 0.4)
      }
    }
  }
  // A birch clump shares one root collar. Distribute the crown over all
  // three leaders without consuming the foliage stream.
  const leaders = [trunk]
  if (greyMangrove) {
    const angle = r() * PI
    for (const a of [angle, angle + 2.87]) {
      const step = radial(a).multiplyScalar(h * p.spread * 0.45)
      step.y = h * (0.52 + 0.065 * r())
      leaders.push(limb(at(trunk, 0.115), step, p.radius * 0.71, 15, 12, 1, -0.12))
    }
  }
  if (feather?.canes) {
    // Stagger the heights of the young shoots in clumping palms.
    for (let k = 1; k < feather.canes; k++) {
      const step = radial(k * 2.4 + 0.2 * r()).multiplyScalar(h * p.spread * (0.29 + 0.24 * rng()))
      step.y = h * stemHeight * (1 - (0.53 * k) / feather.canes)
      leaders.push(limb(at(trunk, 0.01), step, p.radius * 0.84, 16, 9, 1, -0.11, 0.82))
    }
  }
  if (birch || alder || acai || andean || mountainBirch) {
    for (const a of [0.27, 3.26]) {
      if (riverBirch || himalayan) {
        const side = radial(a + (riverBirch ? 0.56 : 0.29) * r())
        const branchHeight = riverBirch ? 0.04 : 0.021
        side.multiplyScalar(p.spread * h * (riverBirch ? 0.68 : 0.51))
        side.y = h * (0.62 + 0.19 * r())
        side.x += p.lean * h
        leaders.push(
          limb(at(trunk, branchHeight), side, p.radius * (riverBirch ? 0.69 : 0.79), 21, 14, 1, 0.082),
        )
        continue
      }
      const delta = radial(a + 0.34 * r()).multiplyScalar(h * p.spread * (0.42 + 0.08 * r()))
      delta.y =
        h * (acai ? 0.54 + 0.1 * r() : mountainBirch || andean ? 0.55 + 0.12 * r() : 0.81 + 0.09 * r())
      delta.x += h * p.lean
      if (quadrijuga) {
        // Unequal low forks keep the reddish stems visible below the crowns.
        delta.multiplyScalar(0.78 + 0.4 * rng())
        leaders.push(limb(at(trunk, 0.095 + 0.22 * rng()), delta, p.radius * 0.8, 22, 15, 1, -0.048))
      } else
        leaders.push(limb(at(trunk, 0.017), delta, p.radius * 0.79, 24, 16, 1, -0.038, acai ? 0.78 : 0))
    }
  }
  if (doum) {
    // Two generations of forks carry independent fans.
    leaders.length = 0
    const angle = r() * PI
    for (const sign of [-1, 1]) {
      const arm = limb(
        at(trunk, 0.95),
        radial(angle)
          .multiplyScalar(h * p.spread * 0.42 * sign)
          .addScaledVector(up, h * (0.22 + 0.035 * r())),
        p.radius * 0.72,
        12,
        10,
        1,
        -0.075,
        0.78,
      )
      for (const side of [-1, 1]) {
        const step = radial(angle + side * 1.21).multiplyScalar(h * p.spread * 0.39 * sign)
        step.y = h * (0.203 + 0.073 * r())
        leaders.push(limb(at(arm, 0.97), step, p.radius * 0.53, 9, 8, 1, -0.06, 0.81))
      }
    }
  }
  if (bald) {
    // Tapered cypress knees emerge in small groups along surface roots.
    for (let i = 0; i < 14; i++) {
      const a = (2 * PI * i) / 14 + r() * 0.21
      const origin = radial(a).multiplyScalar(p.radius * (2.2 + 2.8 * rng()))
      const size = p.radius * (0.57 + 1.47 * rng())
      limb(origin, new V(0.08 * r(), size, 0.08 * r()), p.radius * 0.24, 7, 8, 1)
    }
  }
  const leafColor = new T.Color(p.leaf),
    tipColor = new T.Color(p.tips)
  const pt = new V(),
    fold = new V(),
    smoothNormal = new V(),
    color = new T.Color(),
    end = new V(),
    axis = new V(),
    across = new V()
  const profile = foliageProfile(p)
  const leafHost = p.leafSource === 'native' ? p.species : p.leafSource
  const gumLeaves = p.shape === 'lance' && eucalypts[leafHost] && p.leafForm === 'native'
  const conifer = profile.spruce ?? profile.pine ?? profile.branchlet
  const pineShoots = !!profile.pine
  const nativeBoughs = conifer && (p.leafSource === 'native' || p.leafSource === p.species)
  const sprig = conifer && p.arrangement === 'native' && shootLayout(p, profile, axis, across, j)
  const tiers =
    nativeBoughs &&
    (profile.spruce || spruce || larch || redwood || bald) &&
    !crownForm?.tiers &&
    branchTiers(p)
  const shootNormal = new V(),
    shootU = new V(),
    shootV = new V()
  const tipSpray = profile.tipSpray
  const width =
    profile.width ??
    {
      lance: 0.153,
      maple: 0.54,
      frond: 0.045,
      compound: 0.41,
      bloom: 0.51,
      oak: 0.345,
      needle: 0.42,
      pine: 0.4,
      oval: 0.33,
      fan: 0.59,
      palmate: 0.59,
      sword: 0.078,
      scale: 0.35,
      flame: 0.49,
      round: 0.42,
      redbud: 0.48,
      raceme: 0.52,
      pleated: 0.76,
      star: 0.55,
      magnolia: 0.36,
      floss: 0.6,
      tulip: 0.51,
      fern: 0.14,
      wattle: 0.16,
      firebush: 0.29,
      succulent: 0.129,
      citrus: 0.28,
      apple: 0.36,
      paddle: 0.179,
      seagrape: 0.51,
      rhododendron: 0.19,
      brush: 0.24,
      silk: 0.41,
    }[p.shape]
  const reproductive = p.development === undefined || p.development > 0.16
  const extra = customOrgan(p)
  const organ = organShape(p)
  const fruit = !extra && (organ === 'apple' || organ === 'citrus')
  const plumes =
    p.organ === 'native' &&
    (p.shape === 'rhododendron' ||
      p.shape === 'wattle' ||
      p.shape === 'firebush' ||
      p.shape === 'silk' ||
      p.shape === 'brush')
  const mixedFlowers =
    extra ||
    (p.organ === 'native' &&
      ((bush && p.shape === 'bloom') || fruit || p.shape === 'redbud' || p.shape === 'raceme'))
  // Large fan leaves need curved ribs even in Balanced mode. Sample the
  // pleated tile as a radial grid with a short petiole at its centre.
  const detail = isTreeMesh(p)
  const curvedFans = fanPalm && p.shape === 'pleated' && !extra
  const ribs = rows === 3 ? 96 : 48
  const fanRows = rows === 3 ? 9 : 6
  function fanBlade(base, dir, side, size, shade, dry = false) {
    attachBlade(base)
    placements.add(base, dir, side, (dry ? 0.98 : 1.52) * size, 0.87 * size)
    const normal = side.clone().cross(dir).normalize()
    const variant = leaves % (detail ? 3 : 4)
    const tint = 1 + 0.22 * j() * p.variation
    for (let k = 0; k < fanRows; k++) {
      const t = 0.002 + (0.998 * k) / (fanRows - 1)
      for (let i = 0; i <= ribs; i++) {
        const a = 3.04 * (i / ribs - 0.5),
          x = sin(a),
          y = cos(a)
        const ridge = sin(a * ((profile.fingers ?? 21) + variant))
        const fold = (detail ? 0.043 : 0.024) * ridge * ridge + 0.18 * x * x
        // Flexible tips curl independently beyond the species' split line.
        const split = profile.split ?? 0.3
        const flex = max(0, (t - 1 + split) / split) ** 2
        pt.copy(base)
          .addScaledVector(dir, size * t * (0.11 + y * 0.76))
          .addScaledVector(side, size * t * x * (dry ? 0.49 : 0.76))
          .addScaledVector(normal, size * t * fold)
        pt.y -=
          size *
          (t * t * (0.16 + p.droop * 0.28) +
            flex * (washingtonia ? 0.167 : windmill ? 0.045 : 0.073) * (1 + sin(19 * a + variant)))
        smoothNormal
          .copy(normal)
          .addScaledVector(up, 0.46 * t)
          .addScaledVector(side, 0.33 * x + 0.36 * sin(a * 2 * ((profile.fingers ?? 21) + variant)))
          .normalize()
        color.setScalar(shade * tint * (0.67 + t * 0.46))
        if (dry) color.setRGB(1.32, 0.57, 0.42).multiplyScalar(tint * (0.55 + 0.32 * t))
        foliage.vertex(
          pt,
          smoothNormal,
          ((variant % 2) + 0.5 + 0.495 * t * x) * 0.5,
          (Math.floor(variant / 2) + 0.18 + 0.758 * t * y) * 0.5,
          color,
        )
        if (k && i) {
          const q = foliage.count - 1
          foliage.quad(q - ribs - 2, q - ribs - 1, q, q - 1)
        }
      }
    }
    leaves++
  }
  const bloom = p.organ === 'native' && p.shape === 'bloom'
  const flowerShape = ['flame', 'magnolia', 'floss'].includes(p.shape)
  const organAtlas = mixedFlowers || plumes || bloom || flowerShape
  const turn = autumnLeaves(p, surfaceNoise.noise, organAtlas && !extra)
  const organRand = random(p.seed + 4127)
  const gumFlowers = gumBlossom(p)
  function blade(
    base,
    dir,
    side,
    size,
    cluster,
    tint,
    w = width,
    blossom = false,
    flowerTile = leaves % 2,
  ) {
    if (blossom && (!reproductive || p.organ !== 'native')) return
    // Eucalypt flower heads gather at shoot tips and face out or up.
    const chance = gumFlowers && base === sprayBase ? (origins.get(base).t > 0.58 ? 1.8 : 0.16) : 1
    if (extra && reproductive && organRand() < p.organDensity * chance) {
      blossom = true
      w = p.organ === 'cone' ? 0.294 : 0.5
      size *= p.organSize
      if (gumFlowers || p.organ !== 'flower') {
        dir = dir
          .clone()
          .multiplyScalar(gumFlowers ? 0.84 : 0.31)
          .addScaledVector(up, gumFlowers ? 1 : -1)
          .normalize()
        side = side.clone().addScaledVector(dir, -side.dot(dir)).normalize()
      }
    }
    if (!blossom && profile.juvenile && profile.youth) {
      dir = dir
        .clone()
        .addScaledVector(up, -profile.youth * 1.38)
        .normalize()
      size *= 1 + 1.18 * profile.youth
    }
    attachBlade(base)
    end.copy(base).addScaledVector(dir, size * 0.58)
    const n = smoothNormal
    const twig = conifer && !blossom
    if (twig) {
      shootNormal.crossVectors(side, dir).normalize()
      n.copy(shootNormal)
        .multiplyScalar(0.43)
        .addScaledVector(up, 0.77)
        .addScaledVector(dir, 0.29)
        .normalize()
    } else {
      n.copy(end)
        .sub(cluster)
        .normalize()
        .addScaledVector(up, 0.65)
        .addScaledVector(dir, 0.32)
        .normalize()
    }
    const shade = (0.945 + j() * (twig ? 0.074 : 0.22)) * tint,
      ratio = (twig ? 0.25 + leafRand() * 0.23 : leafRand() * 0.63 + 0.06) * p.variation
    color.copy(leafColor).lerp(tipColor, ratio)
    for (const c of ['r', 'g', 'b'])
      color[c] = organAtlas
        ? shade * (1 + (ratio - 0.3) * 0.45)
        : min(4.2, color[c] / max(0.012, leafColor[c] * 0.7 + tipColor[c] * 0.3)) * shade
    const b = foliage.count
    const roll = leafRand()
    const curl = (roll * 2 - 1) * 0.12 + 0.085
    let variant = mixedFlowers || plumes ? (blossom ? 2 + flowerTile : leaves % 2) : leaves % 4
    if (bloom && !bush) {
      const flower = leafRand() < (profile.bloom ?? 0.7)
      variant = (flower ? 2 : 0) + (leaves % 2)
      if (flower) w = 0.52
    }
    if (p.organ === 'native' && flowerShape) {
      // Blossoms concentrate on outer, sunlit shoots.
      const flower =
        leafRand() < (p.shape === 'magnolia' ? (tint > 1.03 ? 0.23 : 0.035) : tint > 1.02 ? 0.67 : 0.16)
      variant = (flower ? 2 : 0) + (leaves % 2)
      if (flower) size *= p.shape === 'magnolia' ? 1.23 : 0.83
    }
    if (!reproductive && (bloom || flowerShape)) variant %= 2
    if (p.organ === 'none') variant %= 2
    if (twig) variant = Math.floor(roll * (extra || p.organ === 'none' ? 2 : detail ? 3 : 4))
    if (detail && variant === 3) variant = 2

    const organTile = variant >= 2 && organAtlas && p.organ === 'native'
    if (turn && !blossom && !organTile) turn(base, roll, color, shade)
    placements.add(
      base,
      dir,
      side,
      size * w * 2,
      size,
      blossom || organTile ? 'organ' : twig ? 'shoot' : 'leaf',
    )

    // The crease, rachis and leaf tip remain connected to the supporting twig.
    for (let row = 0; row < rows; row++)
      for (let x = -1; x <= 1; x++) {
        const y = row / (rows - 1)
        pt.copy(base)
          .addScaledVector(dir, size * y)
          .addScaledVector(side, size * w * x)
        if (twig) {
          // Fold the two flanks about the shoot. Even the single-quad LOD
          // interpolates to the twig attachment at the centre of the base.
          const lift = w * y * (Math.abs(x) * (0.32 + p.leafFold + p.leafCup * y) + p.leafTwist * x)
          pt.addScaledVector(shootNormal, size * (lift - p.leafCurl * y * y))
        } else if (!blossom) {
          const lift =
            w * (p.leafFold * Math.abs(x) + p.leafCup * x * x * (0.5 + y) + p.leafTwist * x * y) -
            p.leafCurl * y * y
          pt.addScaledVector(n, lift * size)
        }
        if (!twig)
          pt.y +=
            size * (Math.abs(x) * w * (0.21 + 0.1 * y) - y * curl + sin(PI * y) * (0.087 + curl * 0.22))
        fold
          .copy(n)
          .addScaledVector(
            side,
            x * ((twig ? 0.29 : 0.41) + p.leafFold + p.leafCup * y) + p.leafTwist * y,
          )
          .addScaledVector(dir, (y - 0.5) * 0.38)
          .normalize()
        foliage.vertex(
          pt,
          fold,
          ((variant % 2) + 0.5 + x * 0.495) * 0.5,
          (Math.floor(variant / 2) + 0.005 + y * 0.99) * 0.5,
          color,
        )
      }
    for (let r = 0; r < rows - 1; r++) {
      const i = b + r * 3
      foliage.quad(i, i + 1, i + 4, i + 3)
      foliage.quad(i + 1, i + 2, i + 5, i + 4)
    }
    leaves++
  }
  const sprayBase = new V(),
    tangent = new V()
  function spray(line, cluster, tint, multiplier = 1) {
    const count = Math.round(
      (p.density / p.leafSpacing) *
        (nativeBoughs && (giant || dawn)
          ? 13
          : (nativeBoughs && (larch || redwood || bald)) || spruce
            ? 9
            : oak
              ? 19
              : 17) *
        multiplier *
        (1 + j() * 0.25),
    )
    const phase = leafRand() * 6.28
    const group =
      p.arrangement === 'opposite' ||
      (p.arrangement === 'native' && gumLeaves && leafHost === 'Sydney Red Gum')
        ? 2
        : p.arrangement === 'whorled'
          ? p.whorlSize
          : p.arrangement === 'native' && ginkgo && p.shape === 'fan'
            ? 4
            : 1
    const link = { id: paths.get(line), t: 0 }
    origins.set(sprayBase, link)
    tangent.copy(line.at(-1)).sub(line[0]).normalize()
    if (sprig) sprig.start(line, tangent, phase)
    else if (conifer) {
      shootU.crossVectors(tangent, Math.abs(tangent.y) > 0.95 ? forward : up).normalize()
      shootV.crossVectors(tangent, shootU)
    }
    const localTint = tint * (1 + j() * (conifer ? 0.09 : 0.21))
    const first = tipSpray ? 0.68 : sprig && pineShoots ? 0.24 : gumLeaves ? 0.18 : 0.045
    for (let i = 0; i < count; i++) {
      // Longleaf needles concentrate in terminal tufts, leaving the lower shoot bare.
      const along =
        group === 1 ? i + leafRand() : ((Math.floor(i / group) + 0.5) * count) / Math.ceil(count / group)
      const t = sprig && i === count - 1 ? 1 : first + ((1 - first) * along) / count
      const s = t * (line.length - 1),
        k = min(line.length - 2, Math.floor(s))
      link.t = t
      sprayBase.copy(line[k]).lerp(line[k + 1], s - k)
      if (sprig) {
        const size = sprig.place(k, i, t)
        blade(
          sprayBase,
          axis,
          across,
          size,
          cluster,
          localTint * (0.91 + 0.16 * t),
          width * conifer.aspect,
        )
        continue
      }
      const a =
        group > 1
          ? phase + Math.floor(i / group) * PI * 0.5 + ((i % group) * 2 * PI) / group
          : (p.arrangement === 'alternate' || (p.arrangement === 'native' && (willow || gumLeaves))
              ? i * PI
              : i * 2.39996) +
            phase +
            j() * (p.arrangement === 'native' ? 0.45 : 0.072)
      if (conifer) {
        // Honour explicit spiral, opposite and whorled arrangements.
        axis
          .copy(tangent)
          .multiplyScalar(0.6 + 0.23 * j() + 0.45 * t)
          .addScaledVector(shootU, cos(a) * 0.8)
          .addScaledVector(shootV, sin(a) * 0.8)
        axis.y -= p.droop * (1 - t * 0.54)
        axis.normalize()
        across.copy(shootU).multiplyScalar(-sin(a)).addScaledVector(shootV, cos(a))
        across
          .addScaledVector(axis, -across.dot(axis))
          .normalize()
          .applyAxisAngle(axis, j() * 0.79)
        const size = shootLength(p, conifer) * (1 + j() * 0.14)
        blade(sprayBase, axis, across, size, cluster, localTint, width * conifer.aspect)
        continue
      }
      axis
        .set(cos(a), j() * 0.74 + 0.39 - p.droop, sin(a))
        .addScaledVector(tangent, willow ? 1.15 : 0.47)
        .normalize()
      across.set(-sin(a), 0, cos(a)).applyAxisAngle(axis, j() * 0.97)
      if (gumLeaves) {
        // Adult gum leaves hang on angled petioles, with the blade often
        // close to vertical. Keep some outward lift on the youngest pair.
        axis.y -= 0.64 + 0.24 * p.droop - 0.34 * t
        axis.normalize()
        across
          .crossVectors(axis, up)
          .normalize()
          .applyAxisAngle(axis, j() * 1.34)
      }
      const size =
        p.leafSize *
        scale *
        (bush
          ? p.species === 'Mānuka'
            ? 2.6
            : p.species === 'Common Heather' || p.species === 'Rosemary' || p.species === 'Aak'
              ? 2.25
              : 1.56
          : 1) *
        (1 + j() * 0.31) *
        (spruce || pine ? 1.36 : 1)
      blade(sprayBase, axis, across, size, cluster, localTint)
    }
  }
  // Crossed sprays of long stamens sit above the leaves at the shoot tip.
  function plume(tip, cluster, tint) {
    if ((p.species === 'Coast Banksia' || p.species === 'Firewood Banksia') && p.shape === 'brush') {
      // One upright cylindrical spike per flowering shoot. Keep the
      // silhouette on crossed cards at distance, and a single close-up axis.
      if (leafRand() > p.density * 0.24) return
      const dir = radial(leafRand() * 2 * PI)
        .multiplyScalar(0.26)
        .add(up)
        .normalize()
      const size = scale * p.leafSize * (1.05 + 0.16 * j())
      const side = dir.clone().cross(radial(0)).normalize()
      for (let k = 0; k < (p.detail === 'closeup' ? 1 : 2); k++)
        blade(tip, dir, side.clone().applyAxisAngle(dir, (k * PI) / 2), size, cluster, tint, 0.29, true)
      return
    }
    const count = Math.round(
      p.density * (p.shape === 'silk' ? 3 : p.species === 'Chinese Fringetree' ? 8 : 5),
    )
    const phase = leafRand() * 2 * PI
    for (let k = 0; k < count; k++) {
      const a = phase + k * 2.4
      const dir = radial(a)
        .addScaledVector(up, 1.15 + 0.6 * j())
        .normalize()
      blade(
        tip,
        dir,
        radial(a + PI / 2),
        scale * p.leafSize * (1.03 + 0.2 * j()),
        cluster,
        tint,
        0.58,
        true,
      )
    }
  }
  // Use the foliage RNG so changing blossom density cannot move a branch.
  function flowers(line, cluster, tint) {
    const pendant = p.shape === 'raceme'
    const direction = p.species === 'Brazilian Coral Tree' ? 1 : -1
    const count = Math.round(p.density * (pendant ? 2 : line.length * 1.43))
    for (let i = 0; i < count; i++) {
      const start = at(line, (i + leafRand()) / count)
      const a = leafRand() * 2 * PI
      const length = scale * p.leafSize * (2.1 + 0.56 * j()) * (0.77 + p.droop)
      const n = pendant ? 17 : 6
      for (let k = 0; k < n; k++) {
        const t = k / n,
          az = a + k * 2.4
        const base = pendant
          ? start
              .clone()
              .addScaledVector(up, direction * t * length)
              .addScaledVector(radial(a), t * t * length * 0.13)
          : start
        if (pendant) origins.set(base, origins.get(start))
        const dir = radial(az)
          .addScaledVector(up, pendant ? direction * (0.55 + t) : 0.93 * j())
          .normalize()
        const size = p.leafSize * scale * (pendant ? 0.55 - 0.23 * t : 0.46) * (1 + 0.19 * j())
        blade(
          base,
          dir,
          radial(az + PI / 2).applyAxisAngle(dir, j() * 0.85),
          size,
          cluster,
          tint,
          0.54,
          true,
        )
      }
    }
  }
  // Araucaria carries tightly overlapping leaves around the entire branch.
  function scales(line, tint) {
    const count = Math.round(p.density * (line.length - 1) * (puzzle ? 8 : 6))
    for (let m = 0; m < count; m++) {
      const t = (m + leafRand()) / count
      const base = at(line, t)
      const dir = at(line, min(1, t + 0.02))
        .sub(base)
        .normalize()
      const normal = dir
        .clone()
        .cross(Math.abs(dir.y) > 0.95 ? axis.set(1, 0, 0) : up)
        .normalize()
      normal.applyAxisAngle(dir, m * 2.4 + (puzzle ? 0.042 : 0.15) * j())
      const side = dir.clone().cross(normal)
      const size = p.leafSize * scale * (1.06 + 0.2 * j())
      blade(base, dir.addScaledVector(normal, 0.84).normalize(), side, size, line[0], tint)
    }
  }
  function whorl(i, u, offset) {
    const tier = Math.floor(i / 5)
    const t = (tier + 0.32) / Math.ceil(p.branches / 5)
    const a = offset + (i * 2 * PI) / 5 + tier * 0.54 + r() * p.irregularity * 0.24
    const base = at(trunk, p.start + (0.99 - p.start) * t)
    const reach = h * p.spread * (1 - t ** 2.37) * (0.98 + 0.134 * r())
    const delta = radial(a).multiplyScalar(reach)
    delta.y = reach * (p.lift - 0.49 + 0.35 * u - p.droop * 0.4)
    if (swept) delta.x += reach * 0.51
    const main = limb(base, delta, p.radius * (0.19 - 0.11 * u), 21, 8, 1, -0.22)
    scales(main, 0.93)
    for (let k = 0; k < p.forks; k++) {
      const start = at(main, 0.23 + (0.72 * k) / p.forks)
      const step = radial(a + (k % 2 ? -1 : 1) * (0.993 + 0.27 * r()))
        .addScaledVector(up, 0.42 + p.lift + 0.34 * r())
        .multiplyScalar(h * (0.044 + 0.068 * (1 - u)))
      const tip = limb(start, step, p.radius * 0.065, 8, 5, 2, -0.19)
      scales(tip, 0.93 + 0.17 * rng())
    }
  }
  // Norfolk pines carry flat, regularly spaced sprays. Paraná pines leave
  // a long exposed trunk and bend their arms up into a shallow crown.
  function araucaria(i, offset) {
    const tier = Math.floor(i / 5)
    const t = (tier + 0.48 + r() * (parana ? 0.35 : 0.1)) / Math.ceil(p.branches / 5)
    const a = offset + (i * 2 * PI) / 5 + tier * 0.69 + r() * p.irregularity * 0.58
    const start = at(trunk, p.start + (0.995 - p.start) * t)
    const span = h * p.spread * (parana ? 1.13 - 0.85 * t : pow(1 - t, 0.74)) * (1 + 0.09 * r())
    const step = radial(a).multiplyScalar(span)
    step.y = parana
      ? (h * (0.831 + t * 0.1) - start.y) * (0.52 + p.lift)
      : span * (p.lift - 0.34 + 0.11 * r())
    if (swept) step.x += span * 0.45
    const arm = limb(
      start,
      step,
      p.radius * (parana ? 0.32 : 0.19) * (1 - 0.64 * t),
      15,
      8,
      1,
      parana ? -0.132 : -0.067,
    )
    for (let k = 0; k < p.forks; k++) {
      const f = (k + 0.72) / p.forks
      const origin = at(arm, parana ? 0.54 + 0.46 * f : f)
      for (const sign of [-1, 1]) {
        const reach = parana ? h * (0.04 + 0.092 * (1 - f)) : span * (0.31 - 0.21 * f) + h * 0.012
        const delta = radial(a + sign * (0.51 + 0.69 * (1 - f) + 0.12 * r())).multiplyScalar(reach)
        delta.y = parana
          ? h * (0.052 + t * 0.01 + 0.029 * r()) + (arm.at(-1).y - origin.y) * 0.59
          : reach * (0.13 - p.droop * 0.61 + 0.33 * r())
        const line = limb(
          origin,
          delta,
          p.radius * (parana ? 0.057 : 0.036),
          5,
          4,
          2,
          parana ? -0.12 : 0.085,
        )
        if (parana) {
          // The lower lengths of mature arms are bare. Carry the scale leaves
          // on spreading terminal shoots, with short upward-facing tips.
          for (const turn of [-1, 0, 1]) {
            const twig = radial(a + sign * 0.86 + turn * 1.17 + r() * 0.32).multiplyScalar(
              h * (0.041 + 0.016 * r()),
            )
            twig.y = h * (0.025 + 0.015 * r())
            const tip = limb(at(line, turn === 0 ? 1 : 0.7), twig, p.radius * 0.022, 3, 3, 3, -0.095)
            if (conifer) spray(tip, tip[0], 0.82 + 0.36 * f)
            else scales(tip, 0.82 + 0.36 * f)
          }
        } else spray(line, origin, 0.78 + 0.32 * f, 1.15 - 0.4 * t)
      }
    }
  }
  // Repeated Y forks carry dense terminal rosettes on a domed crown.
  function dragonBranch(base, a, u) {
    const reach = h * p.spread * (1 - 0.794 * u) * (0.704 + 0.094 * r() * p.irregularity)
    const rise = h * (0.418 + 0.384 * u ** 0.913 + (p.lift - 0.5) * 0.24) - base.y
    const delta = radial(a).multiplyScalar(reach)
    delta.y = rise
    if (swept) delta.x += reach * 0.52
    function fork(origin, angle, depth, count, radius) {
      const dir = radial(angle).multiplyScalar(h * p.spread * (depth === 0 ? 0.21 : 0.095))
      dir.y = h * (0.057 + 0.016 * r() + 0.009 * u)
      const tip = limb(origin, dir, radius, 4, 6, 2, -0.065, 0.68).at(-1)
      if (count > 1) {
        const left = Math.floor(count / 2)
        fork(tip, angle - 0.99 + r() * 0.55, depth + 1, left, radius * 0.68)
        fork(tip, angle + 0.99 + r() * 0.55, depth + 1, count - left, radius * 0.68)
        return
      }
      const blades = Math.round(38 * p.density)
      const phase = leafRand() * 2 * PI
      for (let k = 0; k < blades; k++) {
        const v = k / blades,
          az = k * 2.4 + phase
        const tilt = (1 - v) * 1.837 + p.droop + 0.16 * j()
        const direction = radial(az).multiplyScalar(sin(tilt)).addScaledVector(up, cos(tilt))
        blade(
          tip,
          direction,
          radial(az + PI / 2),
          scale * p.leafSize * (2.12 + 0.46 * j()),
          tip,
          0.72 + v * 0.54,
        )
      }
    }
    const stem = limb(base, delta, p.radius * (0.49 - 0.24 * u), 9, 10, 1, -0.084, 0.64)
    for (const sign of [-1, 1]) {
      fork(stem.at(-1), a + sign * 1.12, 0, p.forks, p.radius * 0.21)
    }
  }
  function rosette(origin, tilt, a) {
    const amount = Math.round(p.density * (quiver ? 68 : cabbage ? 142 : 172))
    for (let k = 0; k < amount; k++) {
      const angle = k * 2.39996 + a
      const age = k / amount
      const polar =
        (quiver ? 1.42 : cabbage ? 1.85 : 2.025) * Math.sqrt(age) +
        p.droop * 0.39 +
        0.092 * sin(7 * angle)
      const dry = !quiver && age > (cabbage ? 0.91 : 0.79) && p.habit !== 'pruned'
      const side = radial(angle + PI / 2)
      const dir = radial(angle)
        .multiplyScalar(sin(polar))
        .addScaledVector(up, cos(polar))
        .addScaledVector(radial(a), tilt)
        .normalize()
      if (cabbage) dir.addScaledVector(up, -0.81 * age ** 1.7).normalize()
      if (dry) dir.addScaledVector(up, -1.04 - 1.7 * age).normalize()
      const first = foliage.count
      blade(
        origin,
        dir,
        side,
        scale * p.leafSize * ((quiver ? 1.98 : cabbage ? 3.51 : 2.47) + 0.42 * j()) * (dry ? 1.11 : 1),
        origin,
        1.29 - (0.63 * k) / amount,
        width,
      )
      if (dry && !extra && p.shape === 'sword')
        for (let b = first; b < foliage.count; b++) {
          foliage.tint[3 * b] *= 2.27
          foliage.tint[3 * b + 1] *= 0.63
          foliage.tint[3 * b + 2] *= 0.44
        }
    }
  }
  function yuccaArm(base, a, u) {
    const span = h * p.spread * (1.15 - 0.82 * u) * (0.88 + 0.33 * r())
    const delta = radial(a).multiplyScalar(span)
    delta.y = h * ((cabbage ? 0.15 : 0.053) + p.lift * 0.19 + 0.089 * r())
    if (swept) delta.x += span * 0.43
    const arm = limb(
      base,
      delta,
      p.radius * (cabbage ? 0.497 : 0.655),
      9,
      9,
      1,
      cabbage ? -0.093 : -0.17,
      0.78,
    )
    const count = 1 + Math.floor(rng() * p.forks * 0.72)
    for (let k = 0; k < count; k++) {
      const start = at(arm, 1 - (k / count) * 0.73)
      const angle = a + k * 2.4
      const step = radial(angle).multiplyScalar(h * (0.044 + 0.1 * rng()))
      step.y = h * (0.098 + (cabbage ? 0.109 : 0.17) * rng())
      const tip = limb(start, step, p.radius * (cabbage ? 0.298 : 0.417), 6, 7, 2, -0.09, 0.77).at(-1)
      rosette(tip, 0.29, angle)
    }
  }
  // Split succulent arms in alternating planes. Bound the depth independently
  // of the number of leaves so the bare skeleton is identical.
  function aloeFork(start, a, span, radius, depth) {
    const step = radial(a).multiplyScalar(h * p.spread * span)
    step.y = h * (0.101 + 0.022 * r() + 0.07 * p.lift) * (0.814 + 0.16 * depth)
    const end = limb(start, step, radius, 5, 7, 1, -0.074, 0.67).at(-1)
    if (depth > 0) {
      for (const sign of [-1, 1])
        aloeFork(end, a + sign * (0.97 + 0.27 * r()), span * 0.612, radius * 0.72, depth - 1)
    } else rosette(end, 0.24, a)
  }
  if (joshua) rosette(at(trunk, 1), 0, 0)
  const bough = form && scaffold(p, form, trunk, { at, limb, radial, r })
  const offset = r() * PI
  for (let i = 0; i < p.branches; i++) {
    // A different sequence from the whorl angle avoids removing a whole
    // sector on juvenile crowns.
    const rank = (i * 0.754877666) % 1
    // Independent streams keep existing limbs in place when new buds open.
    if (p.growth) {
      if (rank > 0.22 + p.development * 1.6) continue
      rng = random(p.seed + 104729 * (i + 1))
      leafRand = random(p.seed + 104729 * (i + 1) + 893)
    }
    const u = (i + 0.5 + r() * 0.32) / p.branches
    let a = tiers ? tiers[i].angle + offset + r() * 0.22 : i * 2.39996 + offset + r() * 0.44
    const fork = bough && bough(i, a)
    if (fork) a = fork.direction
    if (!bush && !palm && p.habit === 'pollarded') {
      const start = at(trunk, 0.75 + 0.239 * u)
      const tip = limb(
        start,
        radial(a)
          .multiplyScalar(h * (0.12 + 0.147 * u))
          .addScaledVector(up, h * (0.14 + 0.07 * r())),
        p.radius * 0.51,
        9,
        12,
        1,
        -0.041,
        0.69,
      ).at(-1)
      for (let q = 0; q < 6; q++) {
        const delta = radial(a + q * 2.39996).multiplyScalar(h * (0.044 + 0.066 * rng()))
        delta.y = h * (0.132 + 0.164 * rng())
        const shoot = limb(tip, delta, p.radius * 0.13, 7, 6, 2, 0.045)
        spray(shoot, tip, 1.07, 2.44)
        for (let j = 0; j < 4; j++) {
          const twig = limb(
            at(shoot, 0.42 + j * 0.146),
            radial(j * 2.4 + a)
              .multiplyScalar(0.045 * h)
              .addScaledVector(up, 0.051 * h),
            0.037 * p.radius,
            4,
            4,
            3,
          )
          spray(twig, tip, 1.05, 0.93)
        }
      }
      continue
    }
    if (palm && p.habit === 'pollarded' && i % 3 !== 0) continue
    if (palm && p.habit === 'pruned' && u < 0.28) continue
    if (!bush && fracture(p.habit, u, a, rank)) {
      const start = at(trunk, p.start + (1 - p.start) * u)
      const delta = radial(a).multiplyScalar(h * p.spread * (0.081 + 0.317 * rng()) * (1 - 0.59 * u))
      delta.y = h * (0.018 + 0.091 * rng())
      const radius = p.radius * (0.46 - 0.33 * u)
      const broken = limb(start, delta, radius, 8, 10, 1, 0.024, 0.49)
      for (let j = 0; j < 4; j++) {
        const shard = delta
          .clone()
          .normalize()
          .multiplyScalar(radius * (0.72 + 1.95 * rng()))
          .addScaledVector(radial(j * 1.57), radius * 0.41)
        limb(at(broken, 0.964), shard, radius * 0.168, 3, 4, 2)
      }
      continue
    }
    if (bush) {
      shrubStem(p, trunk, i, a, { at, limb, spray, blade, r, j, leafRand })
      continue
    }
    if (coast) {
      montereyBranch(p, trunk, coast, a, u, { at, limb, spray, r, rows })
      continue
    }
    if (traveller) {
      // Two opposing ranks of long petioles open like a fan. The blades
      // turn about the rachis, with irregular tears supplied by the atlas.
      const sign = i % 2 === 0 ? 1 : -1
      const angle = sign * (0.025 + 1.46 * u + 0.016 * r())
      const base = at(trunk, 0.992 - 0.083 * u)
      const dir = new V(sin(angle), cos(angle), r() * 0.14).normalize()
      const length = (h * (0.359 - 0.147 * u + 0.019 * r()) * p.spread) / 0.568
      const step = dir.clone().multiplyScalar(length)
      const line = limb(base, step, p.radius * (0.31 - 0.09 * u), 10, 7, 1, 0.041, 0.51)
      const tip = line.at(-1)
      const bend = angle + sign * (u * p.droop + 0.105 * r())
      const bladeDir = new V(sin(bend), cos(bend), r() * 0.21).normalize()
      const side = new V(cos(bend), -sin(bend), 0.85 * r()).normalize()
      if (i < Math.round(p.branches * Math.min(1, p.density / 1.45)))
        blade(
          tip,
          bladeDir,
          side,
          scale * p.leafSize * (10.54 - 3.15 * u + 0.59 * j()),
          base,
          1.06 + 0.18 * j(),
        )
      continue
    }
    if (quiver) {
      aloeFork(
        at(trunk, p.start + (1 - p.start) * u),
        a,
        0.503 * (1 - 0.75 * u),
        p.radius * (0.41 - 0.12 * u),
        p.forks >= 6 ? 3 : 2,
      )
      continue
    }
    if (norfolk || parana) {
      araucaria(i, offset)
      continue
    }
    if (joshua) {
      yuccaArm(at(trunk, p.start + (0.994 - p.start) * u), a, u)
      continue
    }
    if (fanPalm) {
      // Each Doum fork carries its own crown. Old fan leaves hang below
      // the younger blades until the tree is pruned.
      const leader = leaders[i % leaders.length]
      const rankSample = (i * 0.754877666) % 1
      const skirt = washingtonia ? 0.302 : windmill ? 0.129 : doum ? 0.217 : 0
      const dry = u < skirt && p.habit !== 'pruned'
      const rank = max(0, (u - skirt) / (1 - skirt))
      const start = at(leader, (doum ? 0.91 : 0.951) + (doum ? 0.089 : 0.048) * u)
      const tilt = dry
        ? -1.35 + (0.65 * u) / skirt + 0.087 * r()
        : (doum ? -1.12 : -0.81) +
          (doum ? 2.61 : 2.19) * rank +
          0.53 * (p.lift - 0.52) -
          0.44 * (p.droop - 0.26) +
          0.154 * r()
      const direction = radial(a).multiplyScalar(cos(tilt)).addScaledVector(up, sin(tilt))
      const stalk = direction
        .clone()
        .multiplyScalar(h * p.spread * (0.326 + 0.132 * rng()) * (doum ? 0.46 : 1))
      const tip = limb(
        start,
        stalk,
        p.radius * (doum ? 0.094 : 0.126),
        9,
        6,
        1,
        dry ? -0.028 : 0.086,
        0.44,
      ).at(-1)
      if (rankSample < p.density / 1.8) {
        const side = radial(a + PI / 2).applyAxisAngle(direction, 0.65 * j())
        const dir = direction
          .addScaledVector(up, dry ? -0.212 : 0.36 + 0.17 * rank - p.droop * 0.35)
          .normalize()
        side.addScaledVector(dir, -side.dot(dir)).normalize()
        const size = scale * p.leafSize * (doum ? 7.56 : 7.73) * (1 + 0.11 * j())
        if (curvedFans) fanBlade(tip, dir, side, size, 0.86 + rank * 0.32, dry)
        else blade(tip, dir, side, size, start, 0.84 + 0.31 * rank)
      }
      continue
    }
    if (puzzle) {
      whorl(i, u, offset)
      continue
    }
    if (dragon) {
      dragonBranch(at(trunk, p.start + (0.986 - p.start) * u), a, u)
      continue
    }
    if (waxPalm) {
      // The newest spear leaves rise at the centre. Older fronds arch
      // outwards from a tight crown and carry two ranks of hanging pinnae.
      const origin = at(trunk, 0.976 + 0.024 * u)
      const elevation = (u - 0.38) * 2.25 + (p.lift - 0.5) * 0.9 + r() * 0.12
      const reach = h * p.spread * (1.02 + 0.08 * r() - 0.18 * u)
      const step = radial(a).multiplyScalar(reach * cos(elevation))
      step.y = reach * sin(elevation)
      const rachis = limb(
        origin,
        step,
        p.radius * 0.24,
        22,
        7,
        1,
        (0.1 + 0.32 * p.droop) * (1 - 0.75 * u),
      )
      const pairs = Math.round(p.density * (42 + 3 * p.forks))
      for (let m = 0; m < pairs; m++) {
        for (const side of [-1, 1]) {
          const t = 0.105 + (0.89 * (m + leafRand())) / pairs
          const dir = radial(a + side * (1.49 - 0.91 * t))
            .addScaledVector(up, u * 1.1 - 1.72 * p.droop - t * 0.3 + j() * 0.19)
            .normalize()
          const length = scale * p.leafSize * (0.63 + 2.67 * sin(PI * t) ** 0.63) * (1 + j() * 0.13)
          blade(
            at(rachis, t),
            dir,
            radial(a).addScaledVector(up, 0.19),
            length,
            origin,
            0.77 + 0.35 * u,
            width,
          )
        }
      }
      continue
    }
    if (feather) {
      const origin = at(feather.canes ? leaders[i % leaders.length] : trunk, 0.96 + 0.039 * u)
      featherFrond(p, feather, origin, a, u, width, fern, { at, limb, blade, r, j })
      continue
    }
    if (palm) {
      const length = h * p.spread * (1.04 - 0.49 * u) * (0.89 + 0.17 * r())
      const origin = at(leaders[i % leaders.length], 0.914 + 0.086 * u)
      const step = radial(a)
        .multiplyScalar(length)
        .addScaledVector(up, h * ((u - 0.54) * 0.44 + p.lift * 0.22 - p.droop * 0.16))
      const rachis = limb(origin, step, p.radius * 0.24, 18, 7, 1, 0.18 + 0.18 * p.droop)
      const pairs = Math.round(p.density * (26 + 2 * p.forks))
      for (let m = 0; m < pairs; m++)
        for (let side of [-1, 1]) {
          const t = 0.105 + (0.891 * (m + leafRand())) / pairs,
            base = at(rachis, t)
          const dir = radial(a + side * (1.22 - 0.88 * t))
            .addScaledVector(up, 0.26 - p.droop * (1.3 - t) + j() * 0.17)
            .normalize()
          const length = scale * p.leafSize * (0.98 + 2.8 * pow(sin(t * PI), 0.68)) * (1 + j() * 0.16)
          blade(base, dir, radial(a).addScaledVector(up, 0.16), length, origin, 0.78 + 0.35 * u, width)
        }
      continue
    }
    const tier = tiers
      ? tiers[i].t
      : crownForm?.tiers
        ? (Math.floor(u * crownForm.tiers) + 0.45 + 0.17 * r()) / crownForm.tiers
        : kapok
          ? (Math.floor(u * 4) + 0.4 + 0.15 * r()) / 4
          : layered
            ? (Math.floor(u * 6) + 0.46 + r() * 0.14) / 6
            : u
    // Keep lateral branches between whorls instead of stacking all
    // attachments at the same height and leaving bare rings of trunk.
    const level = nativeBoughs ? u + (tier - u) * (tiers ? 0.2 : 0.26) : tier
    const t = grandidier
        ? 0.74 + 0.21 * p.start + u * (0.25 - 0.21 * p.start)
        : crownForm?.bole
          ? p.start + (0.986 - p.start) * (0.33 + 0.67 * level)
          : p.start + (0.986 - p.start) * level,
      base = fork ? fork.base : at(leaders[i % leaders.length], t)
    let profile = spruce ? pow(1 - u, 0.82) : pow(1 - u, oak ? 0.3 : 0.47) * (0.84 + 0.27 * sin(u * PI))
    if (grandidier) profile = 1 - 0.57 * u
    if (pohutukawa || palo || silk || fever) profile = 1.06 - 0.74 * u
    if (brazil || tualang) profile = 1.07 - 0.76 * u
    if (guanacaste) profile = 1.18 - 0.77 * u
    if (bristle) profile = (0.69 + 0.33 * sin(PI * u)) * (1 - 0.4 * u)
    if (swiss) profile = (0.87 + 0.26 * sin(PI * u)) * pow(1 - u, 0.52)
    if (patula) profile = (0.88 + 0.22 * sin(PI * u)) * pow(1 - u, 0.64) * (0.88 + 0.17 * sin(37 * u))
    if (mountainBirch || andean || argan) profile = 1.1 - 0.71 * u
    if (apple || rhodo) profile = (0.76 + 0.47 * sin(PI * u)) * (1 - 0.44 * u)
    if (orange) profile = 0.43 + 0.69 * pow(sin(PI * (0.062 + 0.934 * u)), 0.73)
    if (seaGrape || ghaf) profile = 1.16 - 0.76 * u
    if (alder) profile = 0.68 * pow(1 - u, 0.48)
    if (jack) profile = pow(1 - u, 0.42)
    if (birch) profile = pow(1 - u, 0.52) * (0.57 + 0.28 * sin(PI * u))
    if (silverBirch) profile = pow(1 - u, 0.47) * (0.68 + 0.45 * sin(PI * u))
    if (tulip) profile = pow(1 - u, 0.43) * (0.64 + 0.43 * sin(PI * u))
    if (oak) profile = pow(1 - u, 0.43) * (0.99 + 0.195 * sin(PI * u))
    if (cypress) profile = (0.966 + 0.079 * sin(PI * u)) * pow(1 - u, 0.31)
    if (yew) profile = (1.039 + 0.29 * sin(PI * u)) * pow(1 - u ** 2, 0.39)
    if (yellowwood) profile = 0.85 + 0.28 * sin(PI * u) - 0.43 * u
    if (kauri) profile = 0.91 + 0.23 * sin(PI * u) - 0.56 * u
    if (umbrella) profile = 1 - 0.47 * u
    if (willow && !ghaf) profile = 1 - 0.58 * u
    if (cedar) profile = pow(1 - u, 0.65)
    if (gum) profile = pow(1 - u, 0.31)
    if (baobab) profile = 0.86 - 0.54 * u
    if (olive) profile = 0.9 - 0.55 * u
    if (poinciana || banyan) profile = 1 - 0.74 * u
    if (redwood) profile = pow(1 - u, 0.59) * (0.81 + 0.29 * sin(PI * u))
    if (bald) profile = pow(1 - u, 0.58) * (0.79 + 0.33 * sin(PI * u))
    if (ginkgo) profile = (0.65 + 0.41 * sin(PI * u)) * pow(1 - u, 0.52)
    if (bald) profile = pow(1 - u, 0.7)
    if (p.species === 'Sweetgum') profile = pow(1 - u, 0.75)
    if (p.species === 'Southern Magnolia') profile = pow(1 - u, 0.5) * (0.99 + 0.15 * sin(PI * u))
    if (fig || cork || marula || floss) profile = 1.06 - 0.68 * u
    if (blackPine) profile = pow(1 - u, 0.29)
    if (whitePine) profile = pow(1 - u, 0.52)
    if (deodar) profile = pow(1 - u, 0.74)
    if (stone) profile = 1.04 - 0.71 * u
    if (rainbow) profile = pow(1 - u, 0.39) * (0.89 + 0.28 * sin(PI * u))
    if (aspen) profile = (0.88 + 0.55 * sin(PI * u)) * pow(1 - u, 0.43)
    if (kapok) profile = 1.17 - 0.91 * tier
    if (mangrove || redbud || chain) profile = 0.98 - 0.64 * u
    if (larch) profile = pow(1 - u, p.species === 'Tamarack' ? 0.79 : 0.67)
    if (beech) profile = 0.58 + 0.49 * sin(PI * (u + 0.05)) - 0.39 * u
    if (p.species === 'Mango') profile = (0.98 + 0.22 * sin(PI * u)) * (1 - 0.57 * u)
    if (p.species === 'Black Tupelo') profile = pow(1 - u, 0.61) * (0.79 + 0.41 * sin(PI * u))
    if (p.species === 'Tawa') profile = 0.37 + 0.67 * pow(sin(PI * (0.1 + 0.89 * u)), 0.68)
    if (crownForm) profile = branchReach(crownForm, u)
    if (riverBirch) profile *= 0.76
    if (broadleaf) profile *= broadleaf.lower + (broadleaf.upper - broadleaf.lower) * u
    const reach = fork
      ? fork.reach
      : h * p.spread * profile * (0.87 + (0.11 + 0.28 * p.irregularity) * r())
    let rise =
      spruce || cedar
        ? h * (0.025 + (p.lift - 0.14) * 0.16 + 0.022 * r())
        : (h - base.y) * (p.lift * (0.71 + 0.27 * u) + 0.15 * u + 0.115 * r())
    if (grandidier) rise = (h * (0.88 + 0.053 * u) - base.y) * (0.7 + p.lift + 0.21 * r())
    if (pohutukawa || palo || fever) rise = (h - base.y) * (p.lift * (0.52 + 0.76 * u) + 0.15 * r())
    if (silk) rise = (h * (0.63 + u * 0.19) - base.y) * (0.51 + p.lift + 0.12 * r())
    if (kauri || brazil || tualang)
      rise = (h * (0.73 + 0.14 * u) - base.y) * (0.47 + p.lift) + h * r() * 0.05
    if (guanacaste) rise = (h * (0.58 + 0.21 * u) - base.y) * (0.46 + p.lift + 0.1 * r())
    if (swiss || patula) rise = h * (0.042 + p.lift * 0.22 + 0.02 * r())
    if (bristle) rise *= 0.67 + 0.52 * r()
    if (orange || apple || argan || rhodo || seaGrape)
      rise = (h * (0.73 + 0.26 * u) - base.y) * (0.26 + 0.5 * p.lift + 0.095 * r())
    if (orange) rise = h * (0.04 + 0.12 * u + 0.04 * r())
    if (ghaf) rise = (h * 0.9 - base.y) * (0.63 + p.lift * 0.53 + 0.09 * r())
    if (jack) rise *= 0.74 + 0.42 * r()
    if (oak) rise = (h - base.y) * (p.lift * (0.26 + 0.92 * u) + 0.1 * r())
    if (cypress) rise = h * (1 - u) * p.lift * 0.119
    if (yew) rise = h * (0.19 + p.lift * 0.29 + 0.39 * u) * (1 - 0.92 * u)
    if (yellowwood) rise = (h * (0.671 + 0.26 * u) - base.y) * (p.lift + 0.31) + 0.037 * h * r()
    if (umbrella) rise = (h * 0.886 - base.y) * (0.96 + 0.1 * r()) * p.lift * 1.85
    if (baobab || olive) rise = (h - base.y) * (p.lift * (0.51 + u * 0.78) + 0.2 * r())
    if (poinciana || banyan)
      rise = (h * ((banyan ? 0.44 : 0.62) + u * 0.29) - base.y) * (0.47 + p.lift + 0.09 * r())
    if (redwood || bald) rise = h * (0.021 + (p.lift - 0.23) * 0.19 + 0.02 * r() + 0.038 * u ** 18)
    if (fig || marula || cork || floss) rise = (h - base.y) * (p.lift * (0.52 + 0.72 * u) + 0.17 * r())
    if (cork || olive || palo || argan) {
      // Smaller trees fill the space above the first low fork unevenly.
      rise += (h - base.y) * (0.125 * (1 - u) + 0.068 * sin(a * 3.0))
    }
    if (layered && (whitePine || blackPine || deodar))
      rise = h * (0.026 + 0.18 * (p.lift - 0.31) + 0.043 * r())
    if (stone) rise = (h * (0.77 + u * 0.15) - base.y) * (p.lift + 0.46)
    if (kapok) rise = h * (0.05 + 0.08 * tier + 0.21 * (p.lift - 0.53) + 0.04 * r())
    if (larch) rise = h * (0.021 + 0.17 * (p.lift - 0.25) + 0.024 * r() + 0.026 * u)
    if (dawn) rise = h * (0.034 + 0.16 * (p.lift - 0.4) + 0.041 * u + 0.012 * r())
    if (giant) rise = h * (0.007 + 0.17 * (p.lift - 0.34) + 0.097 * u + 0.014 * r())
    if (mangrove || redbud || chain) rise = (h - base.y) * (p.lift * (0.66 + 0.51 * u) + 0.13 * r())
    if (babul) {
      // Form a rising dome. The outermost boughs finish below the central leader.
      rise = (h * (0.405 + 0.56 * u + r() * 0.043) - base.y) * (0.68 + p.lift)
    }
    if (jujube || hingot) rise = (h * (0.34 + 0.6 * u + r() * 0.087) - base.y) * (0.57 + p.lift)
    if (p.species === 'Andean Oak')
      rise = (h * (0.186 + 0.72 * u + 0.058 * r()) - base.y) * (0.43 + p.lift)
    if (silverBirch) rise = (h - base.y) * (p.lift * (0.54 + 0.36 * u) + 0.145 * r())
    if (birch) rise = (h - base.y) * (p.lift * (0.39 + 0.35 * u) + 0.077 * r())
    if (aspen) rise = (h - base.y) * (0.38 * p.lift + 0.22 * u + 0.086 * r())
    if (ginkgo) rise = (h - base.y) * (0.41 * p.lift + 0.047 * r() + 0.29 * u)
    if (quadrijuga) rise = (h * (0.64 + 0.29 * u + 0.105 * r()) - base.y) * (0.47 + p.lift)
    if (fork) rise = fork.rise
    // Preserve branch indices and random draws as the crown fills out. Stagger
    // expansion of the laterals instead of rerolling every fork each birthday.
    const expansion = p.growth ? 0.33 + 0.67 * min(1, max(0, p.development * 2.15 + 0.54 - rank)) : 1
    const length = Math.hypot(reach, rise) * expansion
    const minFork = h * (redwood || bald || larch ? 0.009 + 0.047 * (1 - u) : 0.046)
    const d = radial(a)
      .multiplyScalar(reach * (umbrella ? 0.96 : 0.77))
      .addScaledVector(up, rise * (umbrella ? 0.97 : 0.83))
    if (mountainBirch || (andean && !quadrijuga) || bristle || seaGrape)
      d.x += reach * (mountainBirch ? 0.48 : 0.3)
    if (snow || lenga) d.x += reach * (snow ? 0.43 : 0.58)
    if (swept || blackPine) d.x += reach * (blackPine ? 0.36 : 0.56)
    if (p.growth) {
      const light = cos(a - (p.growth.sunAngle * PI) / 180)
      const bias = (1 - p.growth.sunlight / 100) * light * 0.32
      d.multiplyScalar(expansion * (1 + bias))
      d.x += reach * p.exposure * 0.2
    }
    const radius = fork
      ? p.radius * Math.sqrt(expansion) * fork.radius
      : p.radius *
        Math.sqrt(expansion) *
        (grandidier || crownForm?.bole ? 0.46 - 0.2 * u : 0.48 - 0.405 * u) *
        (spruce || redwood ? 0.44 : gum || oak ? 1.04 : 1)
    let arch
    if (fork) arch = form.bend * (0.112 * r() + (form.fill ? 0.073 : -0.026))
    else if (silverBirch) arch = 0.13 + 0.16 * (1 - u) * p.droop
    else if (ginkgo) arch = -0.093 * (1 - u)
    else if (crownForm) arch = crownForm.arch * (1 - 0.55 * u) + 0.027 * r()
    else if (stone || kapok || larch || patula) arch = -0.12
    else if (chain) arch = 0.18
    else if (spruce || redwood) arch = -0.09
    else if (willow) arch = ghaf ? 0.145 : 0.24
    else if (umbrella) arch = 0.11
    else arch = (oak ? 0.094 - 0.123 * u : 0) - 0.012 + 0.087 * r()
    const main = limb(base, d, radius, 12, rows === 3 ? 24 : 16, 1, arch)
    // Old or chronically stressed trees keep occasional bare lower scaffolds.
    if (p.dieback && (i * 0.414214 + 0.47) % 1 < p.dieback * (1 - u)) continue
    // Exposed snags leave the oldest windward limbs bare.
    if (bristle && (!p.growth || p.development > 0.5) && (i % 4 === 0 || (i % 3 === 0 && u > 0.64))) {
      const prong = radial(a - 0.6).multiplyScalar(h * 0.089)
      prong.y = h * (0.12 + 0.08 * r())
      limb(at(main, 0.68), prong, radius * 0.38, 7, 6, 2, -0.07)
      continue
    }
    if (organ === 'redbud') flowers(main, base, 1.19)
    if (loopRoot && u < 0.38) {
      const start = at(main, 0.63)
      const step = radial(a).multiplyScalar(0.16 * h)
      step.y = -start.y - 0.04
      limb(start, step, p.radius * 0.225, 12, 7, 2, 0.11, 0.52)
    }
    if (banyan && u < 0.67) {
      // Separate pendant roots from mature props that have reached the ground.
      const anchor = at(main, 0.44 + 0.43 * rng())
      for (let k = 0; k < 4; k++) {
        const top = k === 0 ? anchor : at(main, 0.42 + 0.57 * rng())
        const drop = k === 0 ? top.y : top.y * (0.23 + rng() * 0.68)
        const foot = top.clone().add(new V(h * r() * 0.012, -drop, h * r() * 0.012))
        if (k === 0) limb(foot, top.clone().sub(foot), p.radius * 0.2, 10, 8, 1, 0, 0.65)
        else limb(top, foot.sub(top), p.radius * 0.035, 10, 6, 1)
      }
    }
    for (let f = 0; f < p.forks; f++) {
      if (p.growth) {
        if ((f * 0.618034) % 1 > 0.18 + p.development * 1.55) continue
        const bud = p.seed + 104729 * (i + 1) + 4441 * (f + 1)
        rng = random(bud)
        leafRand = random(bud + 893)
      }
      const v = (f + 0.6 + r() * 0.31) / p.forks
      const begin =
        andean ||
        kauri ||
        brazil ||
        tualang ||
        guanacaste ||
        jack ||
        stone ||
        kapok ||
        grandidier ||
        silk ||
        fever
          ? 0.61
          : umbrella || willow || baobab || poinciana || blackPine
            ? 0.5
            : oak || gum || olive || banyan
              ? 0.35
              : 0.17
      const forkStart = fork ? (form.fill ? 0.19 : 0.43) : begin
      const anchor = at(main, forkStart + (1 - forkStart) * v)
      // The last fork continues the parent axis. The others grow out to either side.
      const phi =
        a +
        (f % 2 === 0 ? -1 : 1) *
          (nativeBoughs
            ? f === p.forks - 1
              ? r() * 0.12
              : 0.48 + (1 - v) * 0.82 + r() * 0.21
            : 0.32 + (1 - v) * 1.19 + r() * 0.35)
      const extension =
        (spruce
          ? h * (0.012 + 0.096 * (1 - u))
          : fork
            ? max(h * 0.057, length * (0.26 + 0.15 * (1 - v)))
            : cypress
              ? h * (0.015 + 0.049 * (1 - u))
              : max(minFork, length * (0.21 + 0.17 * (1 - v)))) *
        (0.98 + 0.28 * r())
      const forkDir = radial(phi).multiplyScalar(
        extension * (spruce ? 1 : p.spread < 0.2 ? 0.42 : yew ? 0.66 : 0.87),
      )
      forkDir.y = extension * (spruce ? 0.1 + r() * 0.18 : 0.47 + p.lift * 0.55 + r() * 0.52)
      if (crownForm) forkDir.y *= crownForm.forkLift
      if (broadleaf) forkDir.y *= broadleaf.fork + (1 - broadleaf.fork) * u * v
      if (silverBirch) forkDir.y *= 0.89 - 0.81 * v * p.droop
      if (aspen || birch) forkDir.y *= 0.69
      if (mountainBirch) {
        forkDir.x += extension * 0.32
        forkDir.y *= 0.57 + 0.36 * v
      }
      if (ginkgo) forkDir.y *= 0.37 + 0.71 * v
      if (yellowwood) forkDir.y *= 0.68 + 0.26 * v
      if (yew) forkDir.y = h * (0.714 - 0.344 * v + 0.242 * u + 0.045 * r()) - anchor.y
      if (nativeBoughs && spruce)
        forkDir.y += extension * (0.26 * v - 0.26 + 0.24 * sin(8 * f + a * 1.43))
      if (oak) forkDir.y = extension * (0.15 + 0.68 * u + 0.54 * r() * 0.95 + 0.17 * sin(v * PI))
      if (layered || redwood || bald || larch || swiss || patula) forkDir.y *= 0.29
      if (larch) forkDir.y += extension * (0.15 * u - 0.24 * p.droop * (1 - v))
      if (giant) forkDir.y += extension * (0.32 * v - 0.19 * (1 - u))
      if (silk) forkDir.y = h * (0.72 + u * 0.18 + 0.031 * r()) - anchor.y
      if (grandidier) forkDir.y = h * (0.916 + 0.046 * u + 0.031 * r()) - anchor.y
      if (kauri || brazil || tualang || guanacaste)
        forkDir.y =
          h * ((guanacaste ? 0.7 : 0.81) + u * (guanacaste ? 0.19 : 0.115) + 0.05 * r()) - anchor.y
      if (kauri) forkDir.y += h * (0.136 * u - 0.119 * v - 0.024)
      if (stone) forkDir.y = h * (0.83 + 0.13 * u + 0.032 * r()) - anchor.y
      if (kapok) forkDir.y = h * (0.072 + 0.041 * r())
      if (poinciana || banyan)
        forkDir.y = h * ((banyan ? 0.57 : 0.69) + u * 0.23 + 0.037 * r()) - anchor.y
      if (baobab) forkDir.y *= 1.37
      if (umbrella) forkDir.y = h * (0.93 + 0.026 * r()) - anchor.y
      if (willow) forkDir.y = extension * (0.33 + r() * 0.54)
      if (fork)
        forkDir.y = extension * (0.68 + 0.63 * p.lift + 0.65 * r() - fork.edge * (0.47 + 0.41 * v))
      if (swept) forkDir.x += extension * 0.64
      const branch = limb(
        anchor,
        forkDir,
        radius * (0.46 - 0.26 * v),
        6,
        7,
        2,
        willow ? 0.23 : -0.047 + r() * 0.13,
      )
      if (babul || hingot || jujube) {
        // Babul has two pale stipular spines at each node. Hingot bears
        // solitary green spines and the jujube has short woody thorns.
        const len = h * (babul ? 0.009 : hingot ? 0.013 : 0.006)
        for (let n = 0; n < 3; n++) {
          const node = at(branch, 0.33 + n * 0.24)
          for (const sign of babul ? [-1, 1] : [1]) {
            const spine = radial(phi + sign * (1.15 + 0.16 * r()))
            spine.y = 0.3 + 0.5 * r()
            limb(node, spine.multiplyScalar(len), len * 0.052, 2, 4, 3, 0, 0, babul)
          }
        }
      }
      const cluster = at(branch, 0.59),
        light = 0.68 + 0.39 * rng() + 0.27 * u
      // Fruit uses the same atlas layout but grows once per fruiting shoot.
      // A flower whorl here would scatter extra fruit images around each node.
      if (mixedFlowers && !fruit) flowers(branch, cluster, light + 0.18)
      const shoots = giant || dawn ? 6 : spruce || larch ? 4 : willow ? 5 : oak ? 9 : 6
      for (let m = 0; m < shoots; m++) {
        if (p.growth) {
          if (1 - (m + 1) / shoots > 0.2 + p.development * 1.6) continue
          const bud = p.seed + 104729 * (i + 1) + 4441 * (f + 1) + 199 * (m + 1)
          rng = random(bud)
          leafRand = random(bud + 893)
        }
        // Pine candles emerge together from buds near a year's end.
        // Keep a distinct tip and offset each lateral along the same node.
        const along = (m + 0.88 + r() * 0.115) / shoots
        const q =
          nativeBoughs && pineShoots
            ? m === shoots - 1
              ? 1
              : 0.38 * along + (0.62 * (Math.floor(m / 2) + 0.76)) / Math.ceil(shoots / 2)
            : along
        const origin = at(branch, q)
        const heading =
          phi +
          (m % 2 ? -1 : 1) *
            (nativeBoughs
              ? m === shoots - 1
                ? r() * 0.12
                : 0.62 + 0.46 * (1 - q) + r() * 0.25
              : 1.2 + r() * 0.95)
        const len =
          (0.029 * h + 0.28 * extension) *
          (1 + 0.42 * r()) *
          (spruce
            ? 0.18 + 0.69 * (1 - u)
            : cypress
              ? 0.44
              : redwood || bald || larch
                ? 0.21 + 0.71 * (1 - u)
                : 1)
        const step = radial(heading).multiplyScalar(len * (p.spread < 0.2 ? 0.56 : 1))
        step.y = len * (0.48 + 0.8 * r() - p.droop * 1.8) * (layered || umbrella ? 0.38 : 1)
        if (nativeBoughs) {
          step.y *= 0.73
          step.y += len * (0.21 * q - (pineShoots ? 0 : 0.19))
        }
        if (patula) step.y = -h * p.droop * (0.026 + 0.134 * rng()) * (1 - 0.77 * u)
        if (p.species === 'Norway Spruce') step.y -= len * (0.77 - 0.61 * v)
        if (deodar) step.y -= len * (0.36 + v * 0.47)
        if (blackPine) step.x += len * 0.51
        if (tualang || guanacaste || grandidier || silk || stone || kapok) step.y *= 0.47
        if (yew || kauri || yellowwood) step.y *= 0.44 + 0.37 * u
        if (cypress) {
          step.multiplyScalar(0.52)
          step.y += len * 0.435
        }
        if (larch) step.y = len * (0.31 - p.droop * (1.85 - 1.73 * v) + r() * 0.41)
        if (silverBirch) {
          step.multiplyScalar(0.68)
          step.y = len * (0.39 * u + 0.47 * r() - p.droop * (0.46 + 2.48 * v * q))
        }
        if (paperBirch || himalayan) step.y -= len * p.droop * 0.31 * v
        if (aspen) step.y -= len * 0.16
        if (mountainBirch) {
          step.x += len * 0.38
          step.y += len * 0.47 * q
        }
        if (broadleaf) step.y += len * broadleaf.tip * (0.38 + 0.62 * v) * (1 - 0.63 * u)
        if (fork && eucalypts[p.species]) step.y = len * (0.51 + 0.71 * r() - 1.62 * p.droop)
        if (chain) step.y -= 0.3 * len
        if (bald || redwood) step.y -= len * (0.31 - 0.21 * q)
        if (dawn) step.y = len * (0.56 * q - 0.9 * p.droop + 0.17 * u + 0.68 * r())
        if (giant) step.y += len * (0.48 * q - 0.55 * (1 - u))
        if (oak) step.y += len * (u * 0.39 - 0.175)
        if (jujube || hingot)
          step.y -= Math.min(origin.y * 0.6, h * p.droop * (0.035 + rng() * 0.15) * (1 - u))
        if (swept) step.x += len * 0.64
        if (willow) {
          step.y = -min(origin.y * 0.91, h * p.droop * (0.17 + 0.4 * rng()) * (0.5 + 0.52 * q))

          if (ghaf) step.y *= 0.65
          step.x *= 0.48
          step.z *= 0.48
        }
        // A branching shoot carries foliage right to its end.
        // Leave a woody tip instead of tapering this support to a point.
        const shoot = limb(
          origin,
          step,
          max(conifer ? 0.009 * min(1, h / 13) : 0.0011 * scale, radius * 0.061),
          willow || silverBirch ? 8 : 3,
          3,
          3,
          willow ? 0.024 : silverBirch ? 0.21 : nativeBoughs ? -0.055 : 0.16,
          conifer ? 0.49 : 0,
        )
        if (p.species === 'Trumpet Tree' && p.shape === 'maple' && p.organ === 'native') {
          // Large peltate leaves radiate from the apex of each pioneer shoot.
          const point = shoot.at(-1)
          const phase = leafRand() * 2 * PI
          const count = Math.round(6 * p.density)
          for (let n = 0; n < count; n++) {
            const a = phase + 2.4 * n
            const axis = radial(a)
              .addScaledVector(up, 0.73 - 0.24 * n + j() * 0.18)
              .normalize()
            const side = radial(a + PI / 2)
            blade(point, axis, side, scale * p.leafSize * (1.69 + 0.28 * j()), cluster, light)
          }
        } else
          spray(shoot, cluster, light, tipSpray ? 0.59 : willow ? 1.86 : p.shape === 'redbud' ? 0.32 : 1)
        if (
          fruit &&
          p.species !== 'Cannonball Tree' &&
          leafRand() < p.density * (p.shape === 'citrus' ? 0.26 : 0.19)
        ) {
          const top = at(shoot, 0.63 + 0.3 * leafRand())
          const size = p.leafSize * scale * (1.04 + 0.14 * j())
          const dir = new V(0.1 * j(), -1, 0.12 * j()).normalize()
          const az = leafRand() * PI
          for (const angle of [az, az + PI / 2])
            blade(top, dir, radial(angle), size, cluster, light + 0.42, 0.49, true)
        }
        if (babul && p.shape === 'wattle' && plumes) {
          if (p.density && leafRand() < 0.38 * p.density) {
            const tip = shoot.at(-1)
            const size = h * 0.0065 * (1 + 0.24 * j())
            const direction = radial(heading).addScaledVector(up, 0.75).normalize()
            for (let k = 0; k < (detail ? 1 : 2); k++)
              blade(
                tip,
                direction,
                radial(heading + PI / 2).applyAxisAngle(direction, (k * PI) / 2),
                size,
                cluster,
                light + 0.42,
                0.34,
                true,
              )
          }
        } else if (plumes && leafRand() < (p.shape === 'silk' ? 0.72 : 0.95))
          plume(shoot.at(-1), cluster, light + 0.42)
        if (organ === 'redbud' || (organ === 'raceme' && m % 2 === 0))
          flowers(shoot, cluster, light + 0.2)
      }
    }
  }
  if (fruit && p.species === 'Cannonball Tree' && reproductive) {
    // The woody fruit stalks emerge directly from the main trunk.
    // Keep woody attachment points stable when the foliage density changes.
    const stalks = 30
    for (let i = 0; i < stalks; i++) {
      const angle = i * 2.4
      const foot = at(trunk, 0.15 + (0.49 * (i + 0.5)) / stalks)
      const offset = radial(angle).multiplyScalar(p.radius * (1.52 + 0.14 * (i % 3)))
      offset.y = -p.radius * (0.71 + 0.76 * (i % 4))
      const tip = limb(foot, offset, p.radius * 0.062, 6, 4, 1, 0.22, 0.76).at(-1)
      if ((i * 17) % stalks >= p.density * 24) continue
      for (let plane = 0; plane < (detail ? 1 : 2); plane++)
        blade(
          tip,
          new V(0, -1, 0),
          radial(angle + (plane * PI) / 2),
          p.radius * (0.692 + 0.118 * j()),
          foot,
          1.1,
          0.49,
          true,
        )
    }
  }
  // Integrate canopy density in a coarse voxel field, then shade all vertices.
  const N = 48,
    vox = new Float32Array(N ** 3),
    stride = N * N
  const cell = (v, shift) => min(N - 1, max(0, Math.floor(((v / h + shift) * N) / 1.7)))
  const index = (a, i) => cell(a[i], 0.85) + N * cell(a[i + 2], 0.85) + stride * cell(a[i + 1], 0.08)
  const bladeStride = curvedFans ? 3 * (ribs + 1) * fanRows : 9 * rows
  for (let i = 0; i < foliage.count * 3; i += bladeStride)
    vox[index(foliage.pos, i)] += p.leafSize ** 2 * 0.48
  for (let y = N - 2; y >= 0; y--)
    for (let z = 1; z < N - 1; z++)
      for (let x = 1; x < N - 1; x++) {
        const i = x + z * N + y * stride,
          j = i + stride
        vox[i] += 0.86 * (vox[j] * 0.4 + 0.15 * (vox[j - 1] + vox[j + 1] + vox[j - N] + vox[j + N]))
      }
  const detailData =
    detail && leaves ? detailCanopy(p, foliage, leaves, bladeStride / 3, Batch, regions) : null
  const strips = peelBark(p, wood, grids, branches)
  for (const batch of [wood, foliage])
    for (let i = 0; i < batch.count * 3; i += 3) {
      const ao = 0.18 + 0.82 * Math.exp(-vox[index(batch.pos, i)] * 1.28)
      for (let k = 0; k < 3; k++) batch.tint[i + k] *= ao
    }
  const trunkMesh = wood.geometry()
  trunkMesh.lodGrids = Uint16Array.from(grids)
  trunkMesh.rigLinks = Float32Array.from(branches)
  const joint = new T.BufferAttribute(new Float32Array(wood.count * 3), 3)
  for (let i = 0; i < joints.length; i += 4)
    joint.setXYZ(joints[i], joints[i + 1], joints[i + 2], joints[i + 3])
  trunkMesh.setAttribute('joint', joint)
  const age = new Float32Array(wood.count)
  for (let i = 0; i < skin.length; i++) age[i] = skin[i] ?? 0
  trunkMesh.setAttribute('youngSkin', new T.BufferAttribute(age, 1))
  if (strips) trunkMesh.userData.peelStrips = strips
  trunkMesh.userData.barkFocus = barkFocus
  if (roots) trunkMesh.userData.rootFocus = [0, p.radius * 0.77, 0, parent.extent]
  if (forkFocus) trunkMesh.userData.forkFocus = forkFocus
  const attached = p.epiphytes ? attachPlants(p, trunkMesh, foliage, Batch, rootForks) : null
  const crown = foliage.geometry()
  crown.leafFrames = placements.finish()
  crown.rigLinks = Float32Array.from(blades)
  if (regions.length) crown.rigDetails = Uint32Array.from(regions)
  if (detailData) crown.userData = detailData
  if (attached) {
    crown.userData.bladeStride = bladeStride / 3
    crown.userData.hostVertices = attached.base
    crown.userData.epiphytes = attached.mounts
    crown.lodGrids = attached.grids
  }
  if (conifer) crown.userData.coniferShoots = true
  if (
    bush?.anchorShoots ||
    waxPalm ||
    feather ||
    traveller ||
    joshua ||
    dragon ||
    quiver ||
    puzzle ||
    kauri ||
    yellowwood ||
    quadrijuga ||
    p.species === 'Andean Oak'
  )
    crown.userData.anchorShoots = true
  if (waxPalm || feather) crown.userData.pairedLeaflets = true
  if (traveller) crown.userData.keepBlades = true
  if (joshua || dragon || quiver) crown.userData.rosettes = true
  deposit(p, trunkMesh, false)
  deposit(p, crown, true)
  if (p.habit === 'uprooted') topple(p, trunkMesh, crown)
  return { wood: trunkMesh, foliage: crown, leaves }
}

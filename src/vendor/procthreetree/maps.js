import { customOrgan, organShape } from './designer.js'
import { gumBlossom } from './plants/australian-trees.js'
import { outlineWidth, veinPattern, edgeOffset } from './leaf-design.js'
import { conditionMaterial } from './conditions.js'
import { paintNature } from './nature/texture.js'
import { paintStone } from './rocks/material.js'
import { growthParameters } from './growth.js'
import { foliageMips } from './foliage-mips.js'
import { flowerSurface } from './plants/flower-surface.js'
import { isCard, isTreeMesh, floweringShape, fruitShape, shrubs } from './plants/catalog.js'
import { paintCover } from './plants/paint.js'
import * as T from 'three'
import { noiseSource } from './noise.js'
import { foliageProfile, leaflet, needles } from './foliage.js'
import { paintConifer } from './conifer.js'
import { autumnMix, parchment } from './autumn.js'
import { paintBark } from './bark.js'
import { random, rules } from './rules.js'
const { abs, sin, cos, pow, floor, PI, exp } = Math
const sat = (x) => Math.max(0, Math.min(1, x))
const smooth = (x) => x * x * (3 - 2 * x)
const mix = (a, b, k) => a + (b - a) * k
export function generateMaps(input = {}, kind = 'bark') {
  const p = conditionMaterial(growthParameters(rules(input))),
    wood = kind === 'bark' || kind === 'stone',
    n = (wood && p.barkResolution) || p.resolution,
    field = p.asset === 'rock' ? null : noiseSource(p.seed + 13)
  // Keep a stable two-material API without synthesising unused bark for cutouts.
  if ((wood && (p.planes || p.asset === 'nature')) || (!wood && p.asset === 'rock'))
    return createMaps(
      {
        albedo: new Uint8Array([255, 255, 255, 255]),
        normal: new Uint8Array([128, 128, 255, 255]),
        orm: new Uint8Array([255, 255, 0, 255]),
      },
      1,
      kind,
    )
  const height = new Float32Array(n * n),
    rgba = () => new Uint8ClampedArray(n * n * 4)
  const albedo = rgba(),
    normal = rgba(),
    orm = rgba()
  const tint = new T.Color(p.matrix ?? (wood ? p.bark : p.leaf)).convertLinearToSRGB().toArray()
  const paint =
    p.asset === 'nature'
      ? paintNature
      : p.asset === 'rock'
        ? paintStone
        : wood
          ? paintBark
          : isCard(p.species)
            ? paintCover
            : paintLeaves
  const buffers = { albedo, orm, height, n }
  paint(p, field, tint, buffers)
  if (!wood && isTreeMesh(p)) flowerSurface(p, p.shape, buffers)
  for (let j = 0, i = 0; j < n; j++)
    for (let x = 0; x < n; x++, i++) {
      const dx =
        (height[j * n + ((x + n - 1) % n)] - height[j * n + ((x + 1) % n)]) * n * (wood ? 0.008 : 0.009)
      const dy =
        (height[((j + n - 1) % n) * n + x] - height[((j + 1) % n) * n + x]) * n * (wood ? 0.008 : 0.009)
      const f = 127 / Math.hypot(dx, dy, 1)
      normal[i * 4] = 128 + dx * f
      normal[i * 4 + 1] = 128 + dy * f
      normal[i * 4 + 2] = 128 + f
      normal[i * 4 + 3] = 255
    }
  if (wood) bakeCavities(height, orm, n)
  if (!wood && p.epiphytes) {
    // Reserve the last eighth for vertex-coloured epiphytes. The same
    // square texture and two material slots work in all mesh exporters.
    const rows = (n * 7) / 8
    for (const [map, sample] of [
      [albedo, [255, 255, 255, 255]],
      [normal, [128, 128, 255, 255]],
      [orm, [255, 188, 0, 255]],
    ]) {
      for (let y = 0; y < rows; y++) {
        const from = Math.floor(((y + 0.5) * n) / rows) * n * 4
        map.copyWithin(y * n * 4, from, from + n * 4)
      }
      for (let k = n * rows * 4; k < map.length; k += 4) map.set(sample, k)
    }
  }
  return createMaps({ albedo, normal, orm }, n, p.asset === 'rock' ? 'stone' : kind)
}
// Compare the height with the surrounding surface at three physical scales.
// The toroidal addressing matches texture wrapping, including the four corners.
function bakeCavities(height, orm, n) {
  const mask = n - 1
  const steps = [1, Math.max(2, n >> 8), Math.max(4, n >> 6)]
  for (let y = 0, i = 0; y < n; y++) {
    for (let x = 0; x < n; x++, i++) {
      const h = height[i]
      let occlusion = 0
      for (let k = 0; k < 3; k++) {
        const d = steps[k]
        const near =
          (height[y * n + ((x - d) & mask)] +
            height[y * n + ((x + d) & mask)] +
            height[((y - d) & mask) * n + x] +
            height[((y + d) & mask) * n + x]) *
          0.25
        occlusion += sat(((near - h) * n * 0.013) / d) * 0.22
      }
      orm[4 * i] *= 1 - occlusion
    }
  }
}
// Match the tessellated blade to the silhouette used by its lower levels.
// Take the union of neighbouring scanlines so even sharp lobes fit the mesh.
export function bladeContours(p, rows) {
  const n = 128,
    side = n / 2,
    albedo = new Uint8ClampedArray(n * n * 4)
  paintLeaves(p, noiseSource(p.seed + 13), [0, 0, 0], {
    albedo,
    orm: new Uint8ClampedArray(albedo.length),
    height: new Float32Array(n * n),
    n,
  })
  return Array.from({ length: 3 }, (_, tile) =>
    Array.from({ length: rows + 1 }, (_, j) => {
      let left = side / 2 - 1,
        right = side / 2 + 1
      for (
        let y = Math.max(0, Math.floor(((j - 1) * side) / rows));
        y < Math.min(side, ((j + 1) * side) / rows);
        y++
      )
        for (let x = 0; x < side; x++) {
          const i = (y + (tile >> 1) * side) * n + (tile % 2) * side + x
          if (albedo[4 * i + 3]) {
            left = Math.min(left, x - 2)
            right = Math.max(right, x + 3)
          }
        }
      return [Math.max(-1, (left * 2) / side - 1), Math.min(1, (right * 2) / side - 1)]
    }),
  )
}

function paintLeaves(p, { noise }, tint, { albedo, orm, height, n }) {
  const season = autumnMix(p)
  const organ = organShape(p),
    extra = customOrgan(p)
  const shrubBloom = shrubs[p.species]?.bloom
  const funnel = shrubs[p.species]?.funnel
  const berry = !extra && organ === 'bloom' && !!shrubs[p.species]?.berries
  const fruit = fruitShape(organ),
    mixed = fruit || floweringShape(organ) || organ === 'cone'
  const profile = foliageProfile(p),
    sample = {}
  const { form, ribs = 8, teeth = 0, bend = 0 } = profile
  const organTint = extra ? new T.Color(p.organColour).convertLinearToSRGB().toArray() : null
  const gumFlowers = gumBlossom(p)
  const rng = random(p.seed)
  const tip = new T.Color(p.tips).convertLinearToSRGB().toArray()
  const conifer = profile.spruce || profile.pine || profile.branchlet
  if (conifer) {
    paintConifer(p, profile, tint, tip, { albedo, orm, height, n }, mixed ? 2 : isTreeMesh(p) ? 3 : 4)
    if (!mixed) return
  }
  for (let j = 0, i = 0; j < n; j++)
    for (let k = 0; k < n; k++, i++) {
      const grain = rng() - 0.5
      if (conifer && j < n / 2) continue
      let u = (k + 0.5) / n,
        v = (j + 0.5) / n
      let value,
        alpha = 1,
        ao,
        rough,
        t = 0,
        rust = 0
      // Four independently shaped and blemished leaves share an atlas.
      const variant = floor(2 * u) + 2 * floor(2 * v)
      const mottled = noise(u, v, 25, 28),
        speck = noise(u, v, 151, 167),
        mottling = noise(u, v, 64, 51)
      u = (u * 2) % 1
      v = (((v * 2) % 1) - 0.021) / 0.958
      const signed =
        2 * u - 1 + sin(v * PI) * (0.035 * sin(v * 4 + variant * 3) + bend * (variant % 2 ? 1 : -1))
      const x = abs(signed),
        side = Math.sign(signed)
      const serration =
        0.016 * sin(163 * v + variant) + 0.009 * sin(274 * v + side) + 0.014 * (speck - 0.5)
      const f = profile.petiole
        ? sat((v - profile.petiole) / (0.999 - profile.petiole))
        : sat((v - 0.069) / 0.93)
      const lobes = sin(PI * f)
      let outline = 0.87 * pow(lobes, 0.74) * (1.28 - 0.56 * f) + serration
      let lateral =
        f -
        (0.29 + 0.037 * variant) * x -
        0.092 * x * x +
        0.034 * sin(8 * f + variant) * x +
        0.012 * side
      let vein = 0
      if (form) {
        const tooth =
          teeth && p.margin === 'native'
            ? 0.026 * cos(f * PI * 2 * teeth + 0.44 * side + variant) +
              0.012 * cos(f * PI * 4 * teeth + variant)
            : 0
        const arch = pow(lobes, 0.64)
        switch (form) {
          case 'elm': {
            // Unequal basal lobes and two tooth sizes along each margin.
            const base = 0.054 * (1 + side * (variant % 2 ? 1 : -1))
            const progress = sat((f - base) / (1 - base))
            outline = 0.91 * pow(sin(PI * progress), 0.56) * (1.27 - 0.61 * progress)
            if (!progress) outline = -0.05
            break
          }
          case 'chestnut':
            outline =
              pow(lobes, 0.54) * (1 - 0.33 * f) + 0.09 * pow(0.5 + 0.5 * cos(f * teeth * PI * 2), 6)
            break
          case 'triangle':
            outline = 0.93 * pow(lobes, 0.245) * (1.36 - 1.24 * f)
            break
          case 'diamond':
            outline = 0.92 * pow(lobes, 0.71) * (1.47 - 0.99 * f)
            break
          case 'pointed':
            outline = 0.91 * arch * (1.27 - 0.69 * f)
            break
          case 'ovate':
            outline = 0.91 * arch * (1.29 - 0.61 * f)
            break
          case 'obovate':
          case 'mucronate':
            outline = 0.87 * pow(lobes, form === 'mucronate' ? 0.56 : 0.48) * (0.59 + 0.75 * f)
            break
          case 'oblong':
            outline = 0.87 * pow(lobes, 0.45)
            break
          case 'lance':
            outline = 0.83 * pow(lobes, 0.72) * (1.28 - 0.63 * f)
            break
          case 'strap':
            outline = 0.8 * pow(lobes, 0.24) * (1.16 - 0.43 * f)
            break
          default:
            outline = 0.9 * arch
        }
        outline = Math.min(0.94 - bend * sin(PI * f), outline + tooth + 0.004 * (speck - 0.5))
        lateral = f - x * (0.22 + 0.075 * variant) - 0.086 * x * x + 0.012 * side
      }
      if (p.shape === 'oak' && !profile.oak) {
        const scallop = cos(
          (f - 0.115 * x) * PI * ((profile.lobes ? 2 * profile.lobes : 9.4) + variant * 0.59) +
            0.53 * side +
            0.18 * sin(23 * f),
        )
        outline =
          (0.75 + (profile.depth ?? 0.288) * 0.5 * scallop - 0.037 * cos(2 * Math.acos(scallop))) *
            pow(lobes, 0.49) *
            (0.72 + 0.53 * f) +
          serration * 0.3
        // Bur oak has deep central sinuses below a broad terminal lobe.
        if (profile.waist) outline *= 0.82 + 0.27 * f - 0.54 * exp(-((f - 0.49) ** 2) * 155)
        if (profile.pointed) {
          const wave =
            (f - 0.19 * x) * PI * (profile.lobes ? 2 * profile.lobes : 8.6) + 0.43 * side + 0.2 * variant
          outline =
            (0.58 +
              (profile.depth ?? 0.64) * 0.5 * pow(0.5 + 0.5 * cos(wave), 1.7) +
              0.084 * cos(3 * wave)) *
            pow(lobes, 0.44)
        }
        lateral = f - 0.147 * x + 0.017 * side
      }
      if (!form && (p.shape === 'wattle' || p.shape === 'lance' || p.shape === 'frond'))
        outline = 0.9 * pow(lobes, 0.63) * (0.99 + 0.18 * sin(f * PI * 2)) + serration * 0.26
      if (p.shape === 'round') {
        outline =
          0.94 * pow(lobes, 0.53) * (1.12 - 0.49 * f) + 0.023 * sin(f * (teeth || 18) * PI * 2 + variant)
        if (form === 'notched')
          outline =
            0.89 * pow(lobes, 0.4) * (0.64 + 0.71 * f) + 0.022 * sin(f * teeth * PI * 2 + variant)
      }
      outline = outlineWidth(form, f, x, side, variant, profile, p, outline)
      const stem = x < (profile.petiole ? 0.022 : 0.029) && v >= 0 && v < 0.49
      alpha = (f > 0 && f < 1 && x < outline) || stem ? 1 : 0
      if (form === 'notched' && f > 0.965 - 0.093 * exp(-x * 11)) alpha = 0
      const rib = exp(-x * 66)
      const dist = abs(lateral * ribs - Math.round(lateral * ribs))
      const network = abs(sin(lateral * 142 - 31 * x + speck * 0.76 + 1.7 * mottling))
      vein = rib + 0.73 * exp(-dist * 23) * (1 - 0.78 * x) + 0.23 * exp(-network * 9)
      if (form === 'strap' || p.shape === 'frond')
        vein = rib + 0.43 * exp(-abs(sin(x * (1 + 0.5 * f) * ribs * PI)) * 7)
      if (profile.blade === 'Outeniqua Yellowwood')
        vein = 1.37 * rib + 0.36 * exp(-abs(x - 0.12) * 36) + 0.16 * exp(-abs(sin(19 * x + 1.2 * f)) * 6)
      if (p.shape === 'seagrape') {
        const a = Math.atan2(signed, (f - 0.209) * 1.68)
        const rad = Math.hypot(signed, (f - 0.209) * 1.68)
        const rim = 0.737 + 0.524 * cos(a) - 0.054 * cos(3 * a)
        alpha = stem || (f > 0 && f < 1 && rad < rim) ? 1 : 0
        vein = rib + 0.78 * exp(-abs(sin(a * 6)) * rad * 19)
        t = 0.69 * vein
      }
      if (p.shape === 'paddle') {
        const cut = (f - 0.069 * x) * 27 + variant * 0.7 + 0.018 * sin(35 * x)
        const edge = profile.blade
          ? 0.862 * pow(lobes, 0.24) * (1.05 - 0.16 * f + side * 0.055)
          : 0.94 * pow(lobes, 0.38) * (0.83 + 0.27 * f)
        const line = Math.round(cut)
        const gap = cos(line * 14.9 + variant + side * 1.87)
        const tear = profile.blade
          ? gap > 0.14 && x > 0.18 + 0.46 * (1 - gap) && abs(cut - line) < (0.053 + 0.28 * x * x) * gap
          : abs(cut - line) < 0.057 && x > 0.28 + 0.51 * cos(line * 14.9 + variant)
        alpha =
          (v > 0 && v < 0.83 && x < 0.058) || (f > 0 && f < 1 && x < edge && (x < 0.17 || !tear)) ? 1 : 0
        vein = 1.45 * rib + 0.47 * exp(-abs(sin(cut * PI)) * 8)
      }
      if (p.shape === 'succulent') {
        const margin = profile.blade
          ? 0.88 * (1 - f ** 1.6) * (0.96 + 0.31 * f) + serration * 0.72
          : 0.83 * (1 - f * f) * (0.69 + 0.74 * f) + serration * 0.3
        alpha = v > 0 && v < 1 && x < margin ? 1 : 0
        vein = 0.4 * x + 0.48 * exp(-abs(margin - x) * 31)
      }
      if (p.shape === 'fern') {
        const q = (f - 0.16 * x) * (profile.pairs ?? 14) + 0.15 * side + 0.09 * sin(14 * x + variant)
        const extent = pow(lobes, 0.57) * (1.25 - 0.67 * f)
        const d = abs(q - Math.round(q))
        alpha =
          stem ||
          (v > 0 &&
            v < 1 &&
            (x < 0.036 || (q > 0.32 && x < extent && d < 0.405 - 0.16 * x + 0.058 * sin(56 * x + q))))
            ? 1
            : 0
        vein = 0.73 * rib + 0.43 * exp(-d * 24)
        if (profile.blade) {
          // Each pinna has its own midrib and rows of smaller pinnules.
          const silver = profile.blade === 'Silver Tree Fern'
          const y =
            (f - x * (silver ? 0.104 : 0.16)) * (profile.pairs ?? 14) +
            side * 0.22 +
            0.064 * sin(10 * x + variant)
          const dist = abs(y - Math.round(y))
          const len = pow(lobes, silver ? 0.5 : 0.41) * (1.2 - 0.73 * f)
          const tip = x / Math.max(0.001, len)
          const groove = pow(0.5 + 0.5 * cos((x - dist * 0.074) * (silver ? 61 : 79) + side + y), 3)
          const edge = (silver ? 0.413 : 0.46) * (1 - tip ** 3) - (silver ? 0.13 : 0.22) * groove
          alpha = v > 0 && v < 1 && (x < 0.037 || (y > 0.43 && x < len && dist < edge)) ? 1 : 0
          vein = 0.91 * rib + 0.68 * exp(-dist * 16) + 0.18 * groove
        }
      }
      if (p.shape === 'tulip') {
        // A shallow notch separates the two upper lobes. The lower pair
        // project sideways from the petiole.
        const top =
          profile.blade === 'American Tulip Tree'
            ? 0.837 + 0.15 * x + 0.011 * sin(9 * x + variant)
            : 0.79 + 0.19 * x + 0.017 * sin(5 * x + variant)
        const base = 0.02 + 0.32 * x * x
        const waist =
          profile.blade === 'American Tulip Tree'
            ? 0.97 - 0.34 * exp(-((f - 0.53) ** 2) * 136) - 0.14 * f
            : 0.92 - 0.43 * exp(-((f - 0.56) ** 2) * 86) - 0.42 * f * f * f
        alpha = stem || (f > base && f < top && x < waist + serration * 0.3) ? 1 : 0
      }
      if (p.shape === 'pleated') {
        // Radiating folds split into separate tapered fingers at the rim.
        const a = Math.atan2(signed, (v - 0.16) * 1.3)
        const radius = Math.hypot(signed, (v - 0.16) * 1.3)
        const phase = a * ((profile.fingers ?? 21) + variant) + 0.08 * sin(27 * radius)
        const split = abs(sin(phase))
        const rim =
          0.941 + 0.024 * sin(13 * a + variant) - (profile.split ?? 0.3) * pow(split, 13) - 0.065 * split
        alpha = stem || (abs(a) < 1.47 && radius < rim) ? 1 : 0
        if (profile.blade) {
          // Split the outer folds at the pleats, with a second short
          // notch along the midrib of each finger.
          const segment = Math.round(phase / PI)
          const tip = 0.924 + 0.029 * cos(4.7 * segment + variant) - 0.032 * abs(a)
          const depth = (profile.split ?? 0.42) * (1 + 0.097 * cos(7.1 * segment))
          const edge = tip - depth * pow(split, 9) - 0.056 * pow(split, 2) - 0.067 * exp(-split * 11)
          alpha = stem || (abs(a) < 1.47 && radius < edge) ? 1 : 0
        }
        vein = 0.57 * split + 0.34 * exp(-abs(sin(phase * 4)) * 7)
        t = 0.28 * split + 0.14 * radius
      }
      if (p.shape === 'fan') {
        // Veins radiate from the petiole to the notched outer margin.
        const angle = Math.atan2(x * 0.88, f - 0.16)
        const radius = Math.hypot(x * 0.88, f - 0.16)
        const fan = profile.blade === 'Ginkgo'
        const notch = fan
          ? (0.114 + 0.09 * variant) * exp(-x * 12) + 0.014 * sin(angle * 13 + side * variant)
          : (0.11 + 0.042 * variant) * exp(-x * 12)
        const rim = 0.805 + 0.013 * sin(angle * 39 + variant) - notch + serration * 0.32
        alpha =
          stem || (angle < (fan ? 1.36 - 0.054 * variant : 1.19) + 0.06 * side && radius < rim) ? 1 : 0
        if (fan) {
          // Each vein forks toward the margin. Curve daughter veins away
          // from the parent gradually, keeping the two sides symmetric.
          const branch = abs(sin(angle * 17))
          const split = sat((radius - 0.16) * 3.6)
          vein =
            0.75 * exp(-abs(branch - 0.69 * split) * 9) +
            0.41 * exp(-abs(abs(cos(angle * 34)) - 0.7 * sat((radius - 0.45) * 3.7)) * 9) * split
        } else vein = 0.56 * exp(-abs(sin(angle * 29)) * 7) + 0.32 * exp(-abs(sin(angle * 58)) * 6)
        t = 0.19 * radius
      }
      if (
        p.shape === 'palmate' ||
        ((p.shape === 'floss' || (p.shape === 'bloom' && profile.fingers)) && variant < 2)
      ) {
        // Leaflets spring from a single point near the base.
        const angle = Math.atan2(signed, (f - 0.19) * 1.54)
        const half = ((profile.fingers ?? 5) - 1) / 2
        const interval = 1.26 / half
        const finger = Math.max(-half, Math.min(half, Math.round(angle / interval)))
        const delta = angle - finger * interval
        const length = 1.18 - (0.288 * abs(finger)) / half
        const radius = Math.hypot(signed, (f - 0.19) * 1.54)
        const along = (radius * cos(delta)) / length
        const across = radius * abs(sin(delta))
        const maxWidth =
          0.18 *
          (profile.fingerWidth ?? 1) *
          (2 / half) ** 0.65 *
          pow(sin(PI * sat(along)), 0.89) *
          (0.86 + along * 0.22)
        alpha = stem || (along > 0 && along < 1 && across < maxWidth) ? 1 : 0
        vein = exp(-across * 94) + 0.36 * exp(-abs(sin(26 * along - across * 15)) * 8)
      }
      if (p.shape === 'sword' || p.shape === 'scale') {
        const sword = p.shape === 'sword'
        outline = sword
          ? 0.82 * pow(1 - f, form === 'strap' ? 0.34 : 0.63)
          : 0.91 * (1 - f) * (1 + f * 0.54)
        if (!sword && !profile.scales) outline *= 0.67 + 0.038 * ribs + 0.18 * sin(PI * f)
        if (profile.blade === 'Monkey Puzzle') outline = 0.91 * pow(1 - f, 0.79) * (0.74 + 1.69 * f)
        if (profile.blade === "Dragon's Blood Tree") outline = 0.831 * pow(1 - f ** 2.6, 0.64)
        if (profile.blade === 'Joshua Tree') outline = 0.899 * pow(1 - f, 0.71) * (0.98 + 0.66 * f)
        if (profile.blade === 'Cabbage Tree')
          outline = 0.87 * pow(1 - f ** 2.2, 0.51) * (0.67 + 0.37 * sin(PI * f))
        if (teeth) outline += serration * 0.54
        alpha = v > 0 && v < 1 && x < outline ? 1 : 0
        vein = 0.54 * rib + 0.27 * exp(-abs(sin(x * 39 + 0.9 * f)) * 5)
        t = 0.18 * f
      }
      // Two quadrants hold flowers, two hold foliage. Keep them in one draw.
      const plume = p.shape === 'brush' || p.shape === 'silk'
      const flame = p.shape === 'flame' || p.shape === 'silk'
      const flower = mixed && variant >= 2
      let pollen = 0
      if (form === 'cordate' || (!flower && p.shape === 'redbud')) {
        const a = Math.atan2(signed, (f - 0.24) * 1.27)
        const rad = Math.hypot(signed, (f - 0.24) * 1.27)
        const margin =
          form === 'cordate'
            ? profile.blade && p.margin !== 'native'
              ? edgeOffset(p.margin, (a * teeth) / PI, p.toothDepth)
              : 0.024 * sin(a * teeth * 2)
            : 0
        const rim = 0.68 + 0.38 * cos(a) - 0.19 * cos(3 * a) + 0.077 * exp(-x * 16) + margin
        const sinus = 0.035 + 0.203 * exp(-x * 6)
        alpha = stem || (f > sinus && f < 1 && rad < rim) ? 1 : 0
        vein = rib + 0.68 * exp(-abs(sin(5 * a)) * rad * 30) + 0.2 * exp(-network * 9)
      }
      if (!flower && p.shape === 'raceme') {
        const a = Math.atan2(signed, (f - 0.21) * 1.64)
        const finger = Math.max(-1, Math.min(1, Math.round(a / 1.17)))
        const d = a - finger * 1.17
        const radius = Math.hypot(signed, (f - 0.21) * 1.64)
        const along = (radius * cos(d)) / (1.24 - 0.27 * abs(finger))
        const across = radius * abs(sin(d))
        alpha =
          stem ||
          (across <
            (profile.blade === 'Golden Chain Tree' ? 0.244 : 0.31) * pow(sin(PI * sat(along)), 0.71) &&
            along > 0 &&
            along < 1)
            ? 1
            : 0
        vein = exp(-across * 82) + 0.49 * exp(-abs(sin(21 * along - 9 * across)) * 8)
      }
      if (organ === 'cone' && flower) {
        const phase = PI * (f * 9 + 0.22 * cos(signed * 14))
        const radius = 0.73 * pow(lobes, 0.53) * (1.26 - 0.74 * f) + 0.055 * cos(phase * 2)
        alpha = stem || (f > 0 && f < 1 && x < radius) ? 1 : 0
        vein = 0.36 + 0.26 * cos(phase * 2) + 0.16 * cos(signed * 23 + phase)
      } else if ((fruit || berry) && flower) {
        const dy = (f - 0.54) * 2.19
        const rad = Math.hypot(signed, dy)
        const rim =
          p.species === 'Indian Gooseberry'
            ? 0.52 + 0.014 * cos(f * 22)
            : p.species === 'Surinam Cherry'
              ? 0.86 + 0.046 * cos(f * 36)
              : !extra && p.shape === 'apple'
                ? 0.955 - 0.16 * exp(-x * 8) + 0.075 * sin(f * 6)
                : 0.932
        alpha = stem || (v > 0 && v < 1 && rad < rim) ? 1 : 0
        vein = 1.32 * sat(1 - rad * rad) + 0.22 * grain
      } else if (gumFlowers && flower) {
        // A cup and radiating, pollen-tipped stamens share the same
        // silhouette as the individual filaments in the close-up mesh.
        const y = (f - 0.27) * 1.92
        const angle = Math.atan2(signed, y)
        const radius = Math.hypot(signed, y)
        const ray = Math.round(angle * 8)
        const length = 1.14 - 0.21 * abs(angle) + 0.107 * sin(13 * ray + 1.43 * variant)
        const offset = abs(angle * 8 - ray)
        const cup = f > 0.055 && f < 0.31 && x < f * 0.9
        pollen = abs(length - radius) < 0.048 && offset < 0.41 ? 0.69 : 0
        const fan = abs(angle) < 1.49 && (pollen || (radius < length && offset < 0.5 - 0.29 * radius))
        alpha = stem || cup || fan ? 1 : 0
        vein = 0.39 + 0.32 * cos(50 * angle) + 0.18 * grain
      } else if (organ === 'wattle' && flower && p.species === 'Babul') {
        const radius = Math.hypot(signed, (f - 0.64) * 2.92)
        alpha = stem || (f > 0 && f < 1 && (x < 0.041 || radius < 0.79 + 0.2 * speck)) ? 1 : 0
        vein = 0.76 * (1 - sat(radius)) + 0.34 * grain
      } else if (organ === 'wattle' && flower) {
        const row = Math.floor(f * 5)
        const d = Math.hypot((signed - (row % 2 ? 0.27 : -0.27)) * 2.35, (f * 5 - row - 0.5) * 1.47)
        alpha = stem || (f > 0 && f < 1 && (x < 0.033 || d < 0.77 + 0.18 * speck)) ? 1 : 0
        vein = 0.6 * (1 - sat(d)) + 0.28 * grain
      } else if (organ === 'firebush' && flower) {
        const a = Math.atan2(signed, (f - 0.07) * 1.7)
        const radius = Math.hypot(signed, (f - 0.07) * 1.7)
        const delta = a - 0.37 * Math.round(a / 0.37)
        const len = 1.28 - 0.57 * abs(a) + 0.11 * sin(17 * a + variant)
        alpha =
          stem ||
          (abs(a) < 1.23 && radius < len && abs(delta * radius) < 0.074 + 0.055 * pow(radius / len, 4))
            ? 1
            : 0
        vein = 0.67 * exp(-abs(delta) * 16)
      } else if (
        !extra &&
        plume &&
        flower &&
        (p.species === 'Coast Banksia' || p.species === 'Firewood Banksia')
      ) {
        const edge =
          (p.species === 'Firewood Banksia' ? 0.93 - 0.34 * f * f : 0.77) +
          0.09 * sin(f * 139 + variant) +
          0.054 * grain
        alpha =
          stem || (f > 0.1 && f < 1 && x < edge * pow(sat(sin(((f - 0.1) * PI) / 0.9)), 0.16)) ? 1 : 0
        vein = 0.4 + 0.23 * cos(f * 163 + 3 * x) + 0.26 * (1 - x)
      } else if (!extra && plume && flower) {
        const dy = (f - 0.1) * 1.23
        const radius = Math.hypot(signed, dy)
        const a = Math.atan2(signed, dy)
        const phase = a * (organ === 'silk' ? 33 : 25) + 0.18 * sin(15 * radius + variant)
        const rim = 0.86 + 0.093 * sin(Math.round(phase) * 18.13 + variant)
        const strand = abs(phase - Math.round(phase))
        const tip = abs(radius - rim) < 0.022
        alpha =
          stem || (abs(a) < 1.38 && radius < rim + 0.014 && strand < (tip ? 0.47 : 0.46 - 0.15 * radius))
            ? 1
            : 0
        vein = 0.5 * (1 - strand)
      } else if (
        flower &&
        organ === 'bloom' &&
        variant === 3 &&
        (shrubBloom === 'bells' || shrubBloom === 'lacecap' || p.species === 'Brittlebush')
      ) {
        alpha = v > 0 && v < 1 && x < 0.47 - 0.21 * f ? 1 : 0
        vein = rib
      } else if (flower && organ === 'bloom' && (shrubBloom === 'bells' || shrubBloom === 'trumpets')) {
        const neck = shrubBloom === 'bells' ? 0.38 + 0.51 * pow(lobes, 0.67) : 0.26 + 0.62 * f ** 2
        const lip = 0.048 * cos(signed * PI * 2.6 + variant)
        alpha = v > 0 && v < 0.955 + lip && x < neck ? 1 : 0
        vein = 0.39 * rib + 0.17 * cos(signed * 11)
      } else if (flower && organ === 'bloom' && shrubBloom === 'pincushion') {
        const rim = variant === 3 ? pow(lobes, 0.61) : 0.63 + 0.21 * lobes
        alpha = v > 0 && v < 1 && x < rim ? 1 : 0
        vein = rib * 0.6
      } else if (flower && organ === 'bloom' && shrubBloom === 'forsythia') {
        alpha = v > 0 && v < 1 && x < 0.82 * pow(lobes, 0.69) ? 1 : 0
        vein = rib
      } else if (flower && organ === 'bloom' && p.species === 'Sickle Bush') {
        alpha = v > 0 && v < 1 && x < 0.68 * pow(lobes, 0.54) + 0.12 * speck ? 1 : 0
        vein = 0.43 * rib
      } else if (flower && organ === 'bloom' && shrubBloom === 'pendant') {
        const rim = funnel
          ? 0.179 + 0.274 * f + 0.512 * f ** 4
          : variant === 2
            ? 0.9 * pow(sin(PI * f), 0.78)
            : 0.92 * pow(sin(PI * f), 0.46)
        alpha = v > 0 && v < 1 && x < rim ? 1 : 0
        vein = 0.33 * rib
      } else if (flower && organ === 'bloom' && p.species === 'Buttonbush') {
        alpha =
          v > 0 &&
          v < 1 &&
          (x < 0.12 || Math.hypot(signed, (f - 0.93) * 7) < 0.33 || (f < 0.55 && x < 0.87))
            ? 1
            : 0
        vein = 0.6 * rib
      } else if (!extra && flower && p.species === 'Poinsettia' && organ === 'bloom') {
        const breadth = pow(lobes, 0.761) * (1.15 - 0.41 * f) * (1 + 0.094 * sin(f * PI * 6))
        alpha = stem || (v > 0 && v < 1 && x < breadth) ? 1 : 0
        vein = exp(-x * 41) + 0.41 * exp(-abs(sin(f * 18 - x * 4)) * 8)
      } else if (flower && p.species === 'King Protea' && organ === 'bloom') {
        const core = variant === 3
        const rim = core ? 0.91 - 0.16 * f : 0.94 * pow(sin(PI * f), 0.7) * (1.3 - 0.72 * f)
        alpha = v > 0 && v < 1 && x < rim ? 1 : 0
        vein = core ? 0.39 * pow(abs(cos(18 * x)), 4) : 0.35 * rib + 0.2 * (1 - x)
      } else if (flower) {
        const dy = (f - 0.5) * 1.74,
          angle = Math.atan2(signed, dy)
        const count =
          profile.bracts ??
          (p.species === 'Brittlebush'
            ? 14
            : organ === 'magnolia'
              ? 8
              : p.species === 'Jungle Geranium'
                ? 4
                : 5)
        const wave = angle * count + 0.105 * sin(angle * 5 + variant)
        const rad = Math.hypot(signed, dy)
        const rim = profile.bracts
          ? 0.638 + 0.25 * cos(wave) - (p.species === 'Flowering Dogwood' ? 0.091 * cos(2 * wave) : 0)
          : 0.693 + 0.132 * cos(wave) - 0.038 * cos(2 * wave)
        alpha = stem || (f > 0 && f < 1 && rad < rim) ? 1 : 0
        vein =
          0.48 * exp(-abs(sin(wave * 0.5)) * rad * 39) +
          0.23 * exp(-abs(sin(angle * count * 4)) * rad * 8)
        t = 0.31 * sat(rad * 1.45)
      } else if (p.shape === 'maple' || p.shape === 'star' || (profile.lobes && p.shape === 'bloom')) {
        const star = p.shape === 'star'
        const count = profile.lobes ?? 5,
          depth = profile.depth ?? 0.52
        const dy = (f - 0.386) * 1.63,
          angle = Math.atan2(signed, dy)
        const radial = Math.hypot(signed, dy)
        const a = angle * count + 0.081 * sin(3 * angle + variant)
        const sector = abs(a / (2 * PI) - Math.round(a / (2 * PI))) * 2
        const wave = 1 - sector
        const style = profile.palm
        const tip = 1 - depth + depth * pow(wave, style === 'star' ? 1.21 : star ? 1.65 : 1.19)
        const heel = star
          ? 0.87 + 0.08 * cos(angle)
          : 0.81 + 0.148 * cos(angle) - 0.16 * pow(Math.max(0, -cos(angle)), 4)
        const lobule = star ? 0 : (0.119 * cos(3 * a) + 0.035 * cos(6 * a)) * wave * (1 - wave) * 3.65
        const tooth =
          (profile.tooth ?? 0.023) * (sin(45 * angle + variant) + 0.48 * sin(91 * angle + side))
        // Shorter basal lobes and broader outer shoulders distinguish
        // the plane tree and maples from a radial star.
        let bladeEdge = (tip + lobule) * heel
        if (style) {
          const basal = sat((-cos(angle) - 0.1) * 1.32)
          const broad = style === 'broad',
            sugar = style === 'sugar',
            fine = style === 'fine'
          const web = sin(wave * PI)
          const shoulder = broad
            ? 0.105
            : sugar
              ? 0.09
              : style === 'silver'
                ? 0.043
                : fine
                  ? -0.051
                  : 0.032
          const lobule = style === 'star' ? 0 : fine ? 0.037 : sugar ? 0.156 : 0.123
          const lobe =
            pow(wave, style === 'star' ? 1.49 : fine ? 1.13 : 1) +
            web * (shoulder + lobule * cos(3.8 * a + side * 0.28))
          const cut =
            style === 'red' ? 0.55 : sugar ? 0.39 : broad ? 0.38 : style === 'star' ? 0.15 : 0.28
          const reach = (0.972 - 0.09 * abs(sin(angle))) * (1 - basal * cut)
          const sinus = broad ? depth * 1.23 : depth
          bladeEdge = reach * (1 - sinus + sinus * lobe) + 0.023 * sin(3 * a + variant) * web
          bladeEdge *= 0.994 + 0.033 * sin(3 * angle + variant) + 0.028 * sin(8 * angle)
        }
        const edge =
          bladeEdge +
          (p.margin === 'native'
            ? tooth
            : edgeOffset(p.margin, (angle * (teeth || 12)) / PI, p.toothDepth))
        alpha = stem || (f > 0 && f < 1 && radial < edge) ? 1 : 0
        const line = abs(sin(a * 0.5)) * radial
        const branch = abs(sin(radial * 26 - 6 * line))
        vein = 0.89 * exp(-line * 32) + 0.46 * exp(-branch * 11) + 0.17 * exp(-network * 8)
        if (style)
          vein +=
            0.43 * exp(-abs(sin((radial - 0.31 * line) * 42 + 0.35 * variant)) * 12) * sat(radial * 2)
      }
      if (
        !flower &&
        (p.shape === 'needle' ||
          p.shape === 'pine' ||
          profile.scales ||
          p.shape === 'compound' ||
          flame ||
          profile.pinnae ||
          profile.compound)
      ) {
        if (profile.scales || p.shape === 'needle' || p.shape === 'pine')
          needles(profile, x, v, side, variant, sample)
        else leaflet(profile, x, v, side, variant, sample)
        alpha = sample.alpha ? 1 : 0
        vein = sample.vein
      }
      if (!flower) {
        if (form === 'cordate' && p.apex > 0) {
          const narrow = 1 - 0.7 * p.apex
          const lower = sat(f / narrow)
          const width = 0.92 * pow(sin(PI * lower), 0.49) * (1.36 - 0.86 * lower) + 0.078 * f
          const tip = (0.078 * (1 - f)) / (1 - narrow)
          alpha = stem || (f > 0.023 + 0.117 * exp(-x * 6) && x < (f < narrow ? width : tip)) ? 1 : 0
        }
        if (!stem && f < p.basalNotch * exp(-x * 5)) alpha = 0
        const split = p.splitTip || (form === 'bilobed' ? 0.27 : 0)
        if (split && f > 1 - split * exp(-x * 5)) alpha = 0
        if (p.venation !== 'native') vein = veinPattern(p, signed, f, outline, ribs, speck)
        else if (p.veinWidth !== 1) vein = pow(Math.max(0, vein), 1 / p.veinWidth)
      }
      // A transparent texel at every edge keeps neighbouring atlas tiles
      // out of the alpha test at all supported source resolutions.
      if (u < 2 / n || u > 1 - 2 / n || v <= 0 || v >= 1) alpha = 0
      const freckles =
        smooth(sat((0.47 * mottled + 0.38 * mottling + 0.15 * speck - 0.69) * 12)) * p.spots
      const edge = sat((x - outline + 0.065) * 14) * 0.08
      vein *= p.veins
      const mottle =
        0.136 * (mottled - 0.5) + 0.092 * (mottling - 0.5) + 0.053 * (speck - 0.5) + 0.048 * grain
      height[i] =
        0.093 * (1 - x) + 0.059 * vein + 0.165 * mottle - 0.031 * freckles + 0.01 * sin(45 * x + f * 15)
      t = sat(t + 0.36 * v + 0.24 * vein + 0.07 * variant + 0.43 * mottle + edge)
      if (mixed && !extra) {
        t = flower ? 0.96 + 0.04 * t : 0.055 * t
      }
      ao = 0.81 + 0.18 * f - 0.19 * freckles
      rough = p.leafRoughness - 0.12 * vein + 0.12 * grain + 0.15 * freckles
      value = 0.82 + 0.18 * f + mottle + 0.226 * vein - 0.25 * freckles
      if ((fruit || berry) && flower) {
        const d = sat(Math.hypot(signed, (f - 0.54) * 2.19))
        value *= 0.42 + 0.58 * Math.sqrt(1 - d * d)
        height[i] += 0.5 * Math.sqrt(1 - d * d)
        rough = 0.44 + 0.07 * grain
      }
      rust = freckles * 0.84
      // Colour breaks unevenly between veins. Preserve the organ tiles.
      const age =
        season && !flower
          ? smooth(sat(0.61 + mottle * 9 + (f - 0.65) * 0.67 + 0.38 * x - 1.65 * vein))
          : 0
      for (let c = 0; c < 3; c++) {
        let colour = mix(tint[c], tip[c], t)
        if (p.shape === 'bloom' && flower)
          colour = mix(colour, 1, 0.06 + 0.26 * sat(0.5 + sin(v * 8) * 0.5))
        if (p.shape === 'bloom' && flower) {
          if (berry) colour = tip[c] * (variant === 2 ? 0.85 : 1.12)
          if (profile.bracts && Math.hypot(signed, (f - 0.5) * 1.74) < 0.166)
            colour = [0.76, 0.72, 0.18][c]
          if (shrubBloom === 'bracts' || shrubBloom === 'forsythia') colour = tip[c] * (0.85 + 0.28 * f)
          if (p.species === 'Sickle Bush') colour = variant === 3 ? [1, 0.73, 0.096][c] : tip[c]
          if (p.species === 'Kerda') colour = tip[c] * (0.88 + 0.42 * f)
          if (p.species === 'Aak') {
            const radius = Math.hypot(signed, (f - 0.5) * 1.74)
            colour = mix(
              [1, 0.95, 0.84][c],
              tip[c],
              sat((radius - 0.38) * 3.4 + 0.87 * exp(-radius * 10)),
            )
          }
          if ((shrubBloom === 'bells' || shrubBloom === 'lacecap') && variant === 3) colour = tint[c]
          if (p.species === 'Brittlebush') {
            if (variant === 3) colour = tint[c]
            else if (Math.hypot(signed, (f - 0.5) * 1.74) < 0.235) colour = [0.66, 0.32, 0.042][c]
            else colour = tip[c]
          }
          if (p.species === 'Sage-leaved Rockrose' && Math.hypot(signed, (f - 0.5) * 1.74) < 0.22)
            colour = [0.98, 0.68, 0.075][c]
          if (shrubBloom === 'trumpets') colour = tip[c] * (0.75 + 0.39 * f)
          if (p.species === 'Andean Fuchsia') colour = tip[c] * (variant === 3 ? 0.67 : 1.1)
          else if (funnel && shrubBloom === 'pendant')
            colour = mix(
              p.species === 'Red Angel’s Trumpet' ? [0.98, 0.745, 0.092][c] : tip[c] * 0.65,
              tip[c],
              smooth(sat(f * 1.65)),
            )
          else if (shrubBloom === 'pendant' && variant === 3)
            colour = mix(colour, [0.38, 0.045, 0.69][c], 0.91)
          if (shrubBloom === 'pincushion')
            colour = variant === 3 ? [1, 0.74, 0.14][c] : tip[c] * (0.76 + 0.35 * f)
          if (p.species === 'Blushing Bride') colour = variant === 3 ? [0.65, 0.24, 0.28][c] : tip[c]
          if (p.species === 'King Protea' && variant === 3)
            colour = mix(colour, c === 0 ? 0.91 : c === 1 ? 0.89 : 1, 0.86)
          if (p.species === 'Mānuka')
            colour *= 0.44 + 0.56 * smooth(sat((Math.hypot(signed, (f - 0.5) * 1.74) - 0.11) * 5))
        }
        if (plume && flower)
          colour = mix(colour, 1, (p.shape === 'silk' ? 0.75 : 0.27) * sat(1 - 1.53 * f))
        if (extra && flower)
          colour = pollen ? mix(organTint[c], [1, 0.78, 0.35][c], pollen) : organTint[c]
        if (!flower && profile.youth)
          colour = mix(colour, c === 2 ? 0.13 : c === 1 ? 0.71 : 0.67, profile.youth * 0.56)
        if (season && !flower) {
          const fade = c === 0 ? 0.91 + 0.12 * age : 1.19 - (c === 1 ? 0.46 : 0.61) * age
          colour = mix(colour, parchment[c] * (0.93 + 0.17 * t + mottle) * fade, season)
        }
        colour = mix(colour, c === 0 ? 0.47 : c === 1 ? 0.25 : 0.106, rust)
        albedo[i * 4 + c] = 255 * value * colour
      }
      albedo[i * 4 + 3] = alpha * 255
      orm[i * 4] = ao * 255
      orm[i * 4 + 1] = rough * 255
      orm[i * 4 + 3] = 255
    }
}

export function createMaps({ albedo, normal, orm, mips }, n, kind) {
  const wood = kind === 'bark' || kind === 'stone'
  function texture(data, name) {
    const tex = new T.DataTexture(new Uint8Array(data.buffer), n, n)
    tex.name = kind + '-' + name
    if (name === 'albedo') tex.colorSpace = T.SRGBColorSpace
    tex.magFilter = T.LinearFilter
    tex.minFilter = T.LinearMipmapLinearFilter
    tex.generateMipmaps = true
    if (!wood && name === 'albedo') {
      tex.generateMipmaps = false
      tex.mipmaps = [
        tex.image,
        ...(mips ?? foliageMips(tex.image.data, n)).map((data, i) => ({
          data,
          width: n >> (i + 1),
          height: n >> (i + 1),
        })),
      ]
    }
    if (wood) tex.wrapS = tex.wrapT = T.RepeatWrapping
    tex.anisotropy = 4
    tex.needsUpdate = true
    return tex
  }
  return {
    albedo: texture(albedo, 'albedo'),
    normal: texture(normal, 'normal'),
    orm: texture(orm, 'orm'),
  }
}

import { wildflowerProfile, wildLeaves } from './wildflowers.js'
import { projectedAtlas } from './crop-atlas.js'
import { fieldHeads, fieldLeaves } from './field-flowers.js'
import { bluebells, poker, troutLily } from './inflorescences.js'
import { frame, surfaces } from './surfaces.js'
import { Vector3, Color } from 'three'
import { cover } from './catalog.js'
const { PI, cos, sin } = Math
const up = new Vector3(0, 1, 0)
const radial = (a) => new Vector3(cos(a), 0, sin(a))
const shifted = (p, d, x) => p.clone().addScaledVector(d, x)
const tint = (colour, t) => colour.clone().multiplyScalar(t)
const turn = Math.PI * (3 - Math.sqrt(5))

// Half-width, tip elevation and midrib arch in units of bloom radius.
// Iris falls and pea-shaped lupine florets vary within a single whorl.
const petalProfiles = {
  periwinkle: [0.533, 0.081, -0.02],
  oxalis: [0.571, 0.241, -0.09],
  whorl: [0.44, 0.26, -0.13],
  bunchberry: [0.47, 0.184, -0.11],
  buttercup: [0.567, 0.498, -0.145],
  pasque: [0.421, 0.726, -0.22],
  dahlia: [0.339, 0.017, 0.091],
  dianthus: [0.516, 0.199, -0.065],
  felicia: [0.134, 0.089, 0.036],
  swan: [0.133, 0.13, 0.037],
  rayBand: [0.173, -0.092, 0.122],
  hat: [0.239, -0.91, 0.043],
  flannel: [0.143, 0.01, 0.067],
  goblet: [0.381, 1.19, -0.21],
  chalice: [0.315, 0.88, -0.192],
  tickseed: [0.29, 0.045, 0.1],
  tormentil: [0.56, 0.26, -0.025],
  ice: [0.042, 0.22, 0.04],
  gerbera: [0.085, 0.015, 0.083],
  woodPoppy: [0.66, 0.57, -0.12],
  primrose: [0.49, 0.27, 0.056],
  fiveSpot: [0.65, 0.89, -0.26],
  anemone: [0.54, 0.35, -0.12],
  cup: [0.69, 0.7, -0.14],
  lily: [0.32, 0.68, -0.07],
  wool: [0.205, -0.04, 0.095],
  star: [0.38, 0.62, -0.22],
  marsh: [0.5, 0.36, 0.095],
  raceme: [0.46, -0.04, 0.095],
  umbel: [0.43, -0.04, 0.095],
}
const centres = {
  whorl: 0.13,
  rayBand: 0.41,
  hat: 0.18,
  flannel: 0.379,
  goblet: 0.16,
  chalice: 0.12,
  tickseed: 0.28,
  tormentil: 0.19,
  ice: 0.165,
  gerbera: 0.3,
  woodPoppy: 0.18,
  primrose: 0.16,
  cone: 0.37,
  cup: 0.15,
  lily: 0.15,
  eye: 0.31,
  dianthus: 0.123,
  buttercup: 0.241,
  felicia: 0.298,
  swan: 0.29,
  daisy: 0.31,
}

function blossom(brush, base, axis, r, colour, plant, mini = false) {
  const { bead, tube, blade } = brush
  const { form, core, s, rng, leaf } = plant
  const direction = frame(axis)
  const phase = rng() * PI
  const iris = form === 'iris',
    lily = form === 'lily',
    cup = form === 'cup',
    wool = form === 'wool'
  const cone = form === 'cone',
    susan = plant.p.species === 'Black-eyed Susan',
    poppy = plant.p.species === 'Common Poppy'
  const rays = form === 'spire' ? 3 : form === 'umbel' ? 5 : s.count
  const layered = form === 'ice' || form === 'gerbera'
  const wild = plant.wild
  const disc = susan ? 0.335 : (centres[form] ?? 0.245)
  const [halfWidth, tipElevation, midrib] = petalProfiles[form] ?? [
    2.3 / rays,
    cone ? -0.43 : -0.04,
    0.095,
  ]
  bead(shifted(base, axis, -0.08 * r), axis, 0.21 * r, 0.16 * r, leaf, 6, 3)
  for (let i = 0; i < rays; i++) {
    const a = phase + (2 * PI * (i + 0.09 * sin(13 * i + phase))) / rays
    const inner = i % 2 === 1
    const dir = direction(a)
    const reach = r * (0.88 + 0.21 * rng())
    const marked =
      (poppy && inner) || form === 'fiveSpot' || (iris && !inner) || (lily && inner) || form === 'eye'
    let width = r * halfWidth,
      rise = r * tipElevation,
      length = reach,
      arch = midrib * r
    if (wild && !mini) {
      if (cup) {
        width = r * (poppy ? 0.82 : 0.67)
        rise = r * (poppy ? 0.29 : 0.84) * (inner ? 1.16 : 0.89)
        arch = r * (poppy ? -0.035 : -0.18)
        length *= inner ? 0.89 : 1.02
      } else if (form === 'daisy' || cone) {
        width *= susan ? 1.21 : cone ? 0.91 : 1.12
        rise = r * (cone ? -0.39 : susan ? -0.12 : 0.018) + r * 0.18 * sin(a * 2)
        arch = r * (susan ? 0.18 : 0.093)
      } else if (form === 'star') {
        length *= 0.92
        width *= 1.18
        rise = r * 0.46
      } else if (form === 'fringe') {
        rise = r * (inner ? 0.59 : 0.31)
        width *= 0.84
        arch = -0.08 * r
      }
    }
    if (layered) {
      const tier = i % 3
      length *= 1 - tier * 0.17
      rise += r * tier * (form === 'ice' ? 0.17 : 0.081)
    }
    if (iris) {
      width = r * (inner ? 0.135 : 0.385)
      length = reach * (inner ? 0.37 : 1)
      rise = r * (inner ? 0.86 : -0.54)
      arch = r * (inner ? -0.1 : 0.44)
    }
    const shade = tint(colour, 0.9 + rng() * 0.25)
    if (form === 'spire' && i === 0) shade.lerp(core, 0.49)
    if (form === 'spire') {
      width = r * (i === 0 ? 0.63 : 0.36)
      rise = r * (i === 0 ? 0.88 : 0.41)
      length = r * (i === 0 ? 0.58 : 0.71)
    }
    const fringe = form === 'fringe'
    const options = {
      panel: marked ? 2 : 1,
      shape: plant.wild && form === 'star' ? 1.15 : wool || form === 'eye' ? 0.86 : cup ? 0.5 : 0.62,
      flare: plant.wild && form === 'star' ? 0.29 : cup ? 0.58 : 0.82,
      fold: cup ? 0.51 : 0.21,
      ripple: poppy ? 0.25 : wild && cup ? 0.087 : cup ? 0.21 : 0.095,
      notch: wild && (form === 'daisy' || cone) ? 0.081 : 0,
      phase: a,
      rows: mini || layered ? 5 : 12,
      cols: form === 'dianthus' ? 16 : layered ? 3 : mini ? 4 : 8,
    }
    blade(base, axis, dir, length, width, rise + (0.13 * rng() - 0.06) * r, arch, shade, options)
    if (fringe)
      for (const tilt of [-0.12, 0.12])
        blade(base, axis, direction(a + tilt), reach * 1.14, width * 0.41, 0.18 * r, 0, shade, {
          ...options,
          rows: 5,
          cols: 2,
        })
  }
  if (iris) return
  if (wool) {
    for (let i = 0; i < 7; i++) {
      const c = shifted(base, direction((i * PI) / 3), i === 6 ? 0 : 0.205 * r).addScaledVector(
        axis,
        r * 0.12,
      )
      bead(c, axis, r * 0.113, r * 0.125, tint(core, 0.9), 8)
      for (let k = 0; k < 5; k++)
        bead(
          shifted(c, direction(k * turn), r * 0.069).addScaledVector(axis, 0.106 * r),
          axis,
          0.029 * r,
          0.052 * r,
          new Color('#dbad36'),
          4,
          2,
        )
    }
    return
  }
  if (form === 'star') {
    const tip = shifted(base, axis, 0.59 * r)
    tube(base, tip, 0.052 * r, 0.034 * r, core)
    bead(tip, axis, 0.07 * r, 0.13 * r, tint(colour, 0.71))
    return
  }
  const h = r * (form === 'hat' ? 0.67 : cone ? 0.37 : susan ? 0.24 : 0.14)
  const centre = shifted(base, axis, r * (form === 'hat' ? 0.59 : 0.074))
  bead(centre, axis, r * disc, h, poppy ? new Color('#a2973d') : core, mini ? 6 : 16, mini ? 3 : 7)
  if (poppy)
    for (let k = 0; k < 10; k++) {
      const side = direction((k * PI) / 5)
      tube(
        shifted(centre, axis, h * 1.04),
        shifted(centre, side, r * disc).addScaledVector(axis, 0.041 * r),
        0.013 * r,
        0.006 * r,
        new Color('#ded790'),
        4,
      )
    }
  if (mini) return
  if (form === 'whorl' || form === 'goblet' || form === 'chalice') {
    for (let i = 0; i < 6; i++) {
      const dir = direction((i * PI) / 3)
      const tip = shifted(base, axis, r * (form === 'whorl' ? 0.24 : 0.64)).addScaledVector(
        dir,
        0.11 * r,
      )
      tube(base, tip, 0.015 * r, 0.012 * r, core, 5)
      bead(tip, axis, 0.033 * r, 0.11 * r, core)
    }
    return
  }
  const filaments =
    lily || poppy || cup || ['marsh', 'pasque', 'anemone', 'fiveSpot', 'buttercup'].includes(form)
  const count = lily ? 6 : filaments ? 27 : cone || susan ? 117 : 94
  for (let k = 0; k < count; k++) {
    const dir = direction(k * turn + 0.075 * sin(k * 7.3))
    const t = poppy ? 0.88 + 0.11 * rng() : Math.sqrt((k + 0.5 + 0.23 * sin(k * 2.88)) / count)
    const pt = shifted(centre, dir, r * disc * t).addScaledVector(axis, h * Math.sqrt(1 - t * t))
    if (cone || form === 'fringe') {
      const ray = axis.clone().addScaledVector(dir, t).normalize()
      const end = shifted(pt, ray, r * (cone ? 0.115 : 0.29) * (0.63 + 0.57 * rng()))
      tube(pt, end, 0.034 * r, 0.008 * r, core, 4)
      bead(end, ray, 0.015 * r, 0.034 * r, new Color(cone ? '#f08b19' : '#dcd3fc'), 4, 2)
      continue
    }
    if (filaments) {
      const end = shifted(pt, axis, r * (lily ? 0.59 : 0.14) * (0.72 + rng() * 0.42)).addScaledVector(
        dir,
        r * (lily ? 0.2 : 0.092),
      )
      tube(pt, end, 0.009 * r, 0.007 * r, lily ? colour : core, 4)
      pt.copy(end)
    }
    bead(
      pt,
      axis,
      r * (0.023 + 0.009 * sin(k * 1.81)),
      r * (lily ? 0.069 : 0.041),
      tint(core, 0.88 + rng() * 0.5),
      5,
      3,
    )
  }
}

function cluster(brush, base, r, colour, plant) {
  const { blade, tube, bead } = brush
  const { form, rng, leaf, core } = plant
  const bract = form === 'bract',
    flat = form === 'umbel',
    lily = form === 'lily'
  const count = plant.wild
    ? flat
      ? 35
      : 46
    : bract
      ? 5
      : flat
        ? 14
        : lily
          ? 3
          : form === 'spire'
            ? 32
            : 20
  const height = bract ? 0.22 : flat || lily ? 0 : 0.31
  const axis = radial(rng() * PI * 2)
    .multiplyScalar(0.08 + 0.2 * rng())
    .add(up)
    .normalize()
  const dir = frame(axis)
  let flower
  if (height) tube(base, shifted(base, axis, height), 0.004, 0.0015, bract ? colour : leaf)
  for (let k = 0; k < count; k++) {
    const t = (k + 0.5) / count
    const side = dir(k * (bract ? PI : turn))
    const origin = shifted(base, axis, t * height)
    if (bract) {
      blade(origin, axis, side, 0.098 * (1 - 0.31 * t), 0.021, 0.165, 0.005, colour, {
        panel: 1,
        fold: 0.78,
        shape: 1.24,
        flare: -0.53,
        rows: 11,
      })
      blade(origin, axis, side, 0.094 * (1 - 0.31 * t), 0.012, 0.157, 0.005, tint(colour, 0.82), {
        panel: 1,
        fold: -0.25,
        shape: 1.2,
        flare: -0.53,
      })
      const tip = shifted(origin, axis, 0.15).addScaledVector(side, 0.024)
      tube(origin, tip, 0.009, 0.005, core)
      bead(tip, axis, 0.005, 0.009, new Color('#49283a'))
      bead(shifted(tip, axis, 0.009), axis, 0.004, 0.003, new Color('#ffe394'))
      continue
    }
    if (flat && plant.wild) {
      // Common Yarrow forms a corymb of small groups at unequal heights.
      const group = Math.floor(k / 5),
        ray = k % 5
      const fork = shifted(base, axis, 0.006 * group)
      const centre = shifted(
        fork,
        dir(group * turn),
        group === 6 ? 0 : r * (1.26 - 0.057 * group),
      ).addScaledVector(axis, 0.042 - 0.003 * group + 0.008 * sin(group * turn))
      if (!ray) tube(fork, centre, 0.0023, 0.0014, leaf, 4)
      if (!k) tube(base, shifted(base, axis, 0.036), 0.003, 0.0017, leaf, 5)
      const joint = shifted(
        centre,
        dir((ray * PI) / 2 + group),
        ray === 4 ? 0 : r * 0.35,
      ).addScaledVector(axis, ray === 4 ? 0.029 : 0.022)
      tube(centre, joint, 0.0014, 0.00084, leaf, 4)
      blossom(brush, joint, axis, r * 0.29, colour, plant, true)
      continue
    }
    const offset = flat ? r * 2.35 * Math.sqrt(t) : lily ? 0.068 : 0.041 * (1 - 0.76 * t)
    const joint = shifted(origin, side, offset).addScaledVector(
      axis,
      flat ? 0.08 - 0.023 * t : lily ? 0.083 + 0.043 * rng() : 0.02,
    )
    const outward = side
      .clone()
      .addScaledVector(axis, flat ? 4 : lily ? 0.79 : 0.31 + t)
      .normalize()
    if (lily && (!flower || joint.z > flower.point.z)) flower = { point: joint, view: outward }
    tube(origin, joint, 0.0023, 0.0011, leaf, 5)
    if (height && t > 0.76) bead(joint, outward, 0.006, 0.013, tint(colour, 0.82))
    else
      blossom(brush, joint, outward, r * (flat ? 0.49 : lily ? 0.78 : 1 - 0.5 * t), colour, plant, !lily)
  }
  return flower
}

function foliage(brush, stem, plant, index) {
  if (plant.wild) return wildLeaves(brush, stem, plant, index)
  if (plant.s.stems) return fieldLeaves(brush, stem, plant, index)
  const { form, leaf, rng, p } = plant
  const fan = ['iris', 'bells', 'torch'].includes(form),
    broad = form === 'bract',
    marsh = form === 'marsh' || form === 'fiveSpot'
  const basal =
    ['gerbera', 'woodPoppy'].includes(form) ||
    fan ||
    form === 'anemone' ||
    form === 'marsh' ||
    form === 'eye' ||
    form === 'wool'
  const fine = ['fringe', 'cup', 'umbel', 'anemone'].includes(form) || p.species === 'Garden Cosmos'
  if (form === 'trout') {
    for (const sign of [-1, 1])
      brush.blade(
        stem(0.03),
        up,
        radial(index * turn).multiplyScalar(sign),
        0.29,
        0.093,
        0.22,
        0.08,
        leaf,
        { fold: 0.32, shape: 0.65, phase: index },
      )
    return
  }
  const count = form === 'torch' ? 11 : fan ? 6 : broad ? 4 : basal ? 6 : form === 'raceme' ? 13 : 8
  for (let k = 0; k < count; k++) {
    const t = k / count
    const a = fan ? index * turn + k * PI + 0.2 * rng() : index * turn + k * turn
    const side = radial(a)
    const root = stem(basal ? 0.035 : 0.08 + t * 0.73)
    if (form === 'wool' && k < 4)
      brush.blade(
        stem(0.3 + 0.153 * k),
        up,
        side,
        0.072,
        0.021,
        0.13 - 0.019 * k,
        0.011,
        tint(leaf, 1.36),
      )
    const length = (0.14 + 0.093 * rng()) * (1 - 0.62 * t)
    const c = tint(leaf, (0.64 + 0.7 * rng()) * (0.88 + 0.36 * t))
    if (form === 'ice') {
      for (const angle of [a, a + PI])
        brush.blade(root, up, radial(angle), length, 0.032, 0.069, 0.032, c, { fold: 0.9, shape: 0.45 })
    } else if (form === 'primrose') {
      brush.blade(root, up, side, length, 0.071, 0.021, 0.013, c, { shape: 0.48, fold: 0.16 })
    } else if (form === 'tormentil' || form === 'tickseed') {
      const joint = shifted(root, side, length * 0.53).addScaledVector(up, 0.058)
      brush.tube(root, joint, 0.003, 0.002, leaf)
      for (const angle of [-0.84, 0, 0.84])
        brush.blade(
          joint,
          up,
          radial(a + angle),
          length * 0.62,
          form === 'tormentil' ? 0.034 : 0.014,
          0.032,
          0.012,
          c,
          { rows: 7, cols: 4, ripple: 0.27 },
        )
    } else if (form === 'gerbera' || form === 'woodPoppy') {
      const end = shifted(root, side, length * 1.32).addScaledVector(up, 0.13)
      brush.tube(root, end, 0.005, 0.002, leaf)
      for (const step of [0.33, 0.63, 0.92]) {
        const joint = root.clone().lerp(end, step)
        for (const sign of [-1, 1])
          brush.blade(
            joint,
            up,
            radial(a + sign * (1.27 - step * 0.68)),
            0.105,
            form === 'gerbera' ? 0.038 : 0.055,
            0.042,
            0.012,
            c,
            { rows: 6, cols: 4, ripple: 0.25 },
          )
      }
    } else if (fan || broad) {
      brush.blade(
        root,
        up,
        side,
        fan ? (form === 'torch' ? 0.13 + 0.34 * rng() : 0.054 + 0.21 * rng()) : 0.23,
        form === 'torch' ? 0.019 : fan ? 0.012 : 0.071,
        fan ? (form === 'iris' ? 0.44 : 0.19) + 0.43 * rng() : 0.31,
        form === 'torch' ? 0.17 : 0.075,
        c,
        { fold: 0.24, rows: 12 },
      )
    } else if (marsh) {
      const joint = shifted(root, side, length).addScaledVector(
        up,
        form === 'fiveSpot' ? 0.035 : 0.08 + rng() * 0.29,
      )
      brush.tube(root, joint, 0.004, 0.002, leaf)
      const size = form === 'fiveSpot' ? 0.085 : 0.18
      brush.blade(joint, up, side, size, form === 'fiveSpot' ? 0.05 : 0.103, 0.036, -0.018, c, {
        shape: 0.38,
        flare: -0.56,
        fold: 0.37,
        ripple: 0.07,
      })
    } else if (form === 'spire') {
      const tip = shifted(root, side, 0.135).addScaledVector(up, 0.086)
      brush.tube(root, tip, 0.002, 0.001, c, 4)
      for (let j = 0; j < 8; j++)
        brush.blade(tip, up, radial(a + (j * PI) / 4), 0.081, 0.011, 0.035, 0.01, c, {
          cols: 2,
          rows: 4,
        })
    } else {
      const width = fine ? 0.009 : form === 'raceme' ? 0.015 : basal ? 0.03 : 0.023
      brush.blade(root, up, side, length, width, basal ? 0.2 * rng() + 0.068 : length * 0.43, 0.032, c, {
        ripple: 0.1,
      })
      if (fine)
        for (let j = 1; j <= 6; j++) {
          const u = j / 8
          const point = shifted(root, side, length * u).addScaledVector(
            up,
            length * 0.43 * u + 0.128 * u * (1 - u),
          )
          brush.blade(
            point,
            up,
            radial(a + (j % 2 ? 1 : -1) * 0.71),
            length * 0.42,
            0.005,
            0.018,
            0.013,
            c,
            { cols: 2, rows: 4 },
          )
        }
    }
  }
}

function drawFlowers(p, batch, rng) {
  const wild = wildflowerProfile(p.species)
  const s = cover[p.species],
    form = s.form
  const brush = surfaces(batch, p)
  const special = fieldHeads[form] ?? { bells: bluebells, torch: poker, trout: troutLily }[form]
  const clustered = !!special || ['bract', 'raceme', 'spire', 'umbel', 'lily'].includes(form)
  const count = p.density
    ? Math.max(
        1,
        Math.round(
          (wild?.count ?? s.stems ?? (clustered ? 4 : 7)) *
            p.density *
            (p.variant === 'sparse' ? 0.5 : p.variant === 'peak' ? 1.55 : 1),
        ),
      )
    : 0
  const fade = p.variant === 'faded' ? 0.55 : 0
  const leaf = new Color(p.leaf).lerp(new Color('#bc903f'), fade)
  const tips = new Color(p.tips).lerp(new Color('#dcb78a'), fade)
  const plant = { s, form, leaf, core: new Color(s.core), p, rng, wild }
  let bloomFocus,
    score = -Infinity
  const phase = rng() * PI * 2
  for (let i = 0; i < count; i++) {
    const dir = radial(i * turn + phase + 0.23 * rng())
    const spread = Math.sqrt((i + 0.2) / count) * p.spread
    const stature =
      wild?.stature ??
      s.stature ??
      (form === 'ice' || form === 'primrose' ? 0.55 : form === 'wool' ? 0.62 : clustered ? 0.6 : 0.86)
    const height = stature * (0.82 + 0.32 * rng()) - 0.14 * spread
    const curve = (rng() - 0.5) * (wild ? 0.183 : 0.093) * p.variation
    const bend = radial(i * turn + phase + PI / 2)
    const stem = (t) => {
      const extent =
        form === 'twin' ? 0.84 : wild ? 0.23 + (form === 'spire' ? 0.4 : 0.42) * t : 0.25 + 0.54 * t
      const point = dir.clone().multiplyScalar(spread * extent + 0.026 * sin(t * PI))
      point.addScaledVector(bend, curve * sin(PI * t))
      point.y = height * t - 0.014
      point.x += p.lean * height * t + (p.variant === 'windswept' ? 0.21 * t * t : 0)
      return point
    }
    const width = form === 'bract' || form === 'torch' ? 0.01 : 0.0043
    for (let j = 0; j < 12; j++)
      brush.tube(
        stem(j / 12),
        stem((j + 1) / 12),
        width * (1 - j / 36),
        width * (1 - (j + 1) / 36),
        leaf,
      )
    foliage(brush, stem, plant, i)
    const head = stem(1)
    const r =
      s.size * (0.9 + rng() * 0.34) * (form === 'wool' ? 1.32 : wild && form === 'daisy' ? 1.14 : 1)
    const colour = tint(tips, 1 + (rng() - 0.5) * p.variation * 0.68)
    if (wild && (form === 'cup' || form === 'fringe') && i % 3 === 1) {
      const origin = stem(0.59)
      const bend = shifted(origin, dir, 0.07).addScaledVector(up, height * 0.27)
      const erect = p.species === 'California Poppy'
      const hook = shifted(bend, dir, erect ? 0.014 : 0.041).addScaledVector(
        up,
        erect || form === 'fringe' ? 0.046 : -0.04,
      )
      brush.tube(origin, bend, 0.0031, 0.0026, leaf, 4)
      brush.tube(bend, hook, 0.0026, 0.0021, leaf, 4)
      if (erect) brush.tube(hook, shifted(hook, up, r * 0.69), r * 0.15, 0.0006, tint(leaf, 1.16), 7)
      else brush.bead(hook, up, r * 0.19, r * 0.29, tint(leaf, 1.21), 7, 5, 'ribbed')
    }
    const closed = p.variant === 'buds' && i % 4 !== 0
    // Prefer a high unobstructed stem toward the default camera.
    const selected = !closed && head.y + head.z * 0.7 > score
    if (selected) {
      score = head.y + head.z * 0.7
      const offset = form === 'lily' || form === 'umbel' ? 0.09 : clustered ? 0.15 : 0
      const size = form === 'lily' || form === 'umbel' ? 0.155 : clustered ? 0.2 : r * 1.23
      const point = shifted(head, up, offset).multiplyScalar(p.height)
      const view = dir
        .clone()
        .addScaledVector(up, clustered ? 0.46 : form === 'iris' ? 0.88 : 1.73)
        .normalize()
      bloomFocus = [...point, size * p.height, ...view]
    }
    if (closed) {
      brush.bead(head, up, r * 0.27, r * 0.52, colour)
      brush.bead(shifted(head, up, -r * 0.27), up, r * 0.29, r * 0.32, leaf)
    } else if (clustered) {
      const flower = special
        ? special(brush, head, dir, r, colour, plant)
        : cluster(brush, head, r, colour, plant)
      if (flower && selected)
        bloomFocus = [
          ...flower.point.clone().multiplyScalar(p.height),
          (flower.radius ?? r * 1.22) * p.height,
          ...flower.view,
        ]
    } else
      blossom(
        brush,
        head,
        dir
          .clone()
          .multiplyScalar(wild ? 0.27 + rng() * 1.16 : 0.19 + rng() * 0.77)
          .add(up)
          .normalize(),
        r,
        colour,
        plant,
      )
  }
  return { count, bloomFocus }
}

export function paintWildflowers(out, p, s, rng, views) {
  const atlas = projectedAtlas(out, p, s.spread, views)
  drawFlowers({ ...p, height: 1, spread: s.spread, lean: 0 }, atlas, rng)
}

export function growFlowers(p, batch, rng) {
  const { count, bloomFocus } = drawFlowers(p, batch, rng)
  const foliageMesh = batch.geometry()
  foliageMesh.computeVertexNormals()
  foliageMesh.userData.bloomFocus = bloomFocus
  return { foliage: foliageMesh, leaves: count }
}

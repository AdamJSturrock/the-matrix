import { countryGrasses } from './countries/index.js'
import { Color, Vector3 } from 'three'
import { surfaces, frame } from './surfaces.js'

const turn = Math.PI * (3 - Math.sqrt(5))
const up = new Vector3(0, 1, 0)
const radial = (a, length = 1) => new Vector3(length * Math.cos(a), 0, length * Math.sin(a))
const offset = (p, d, k) => p.clone().addScaledVector(d, k)

// The growth and projection passes share one unit-height surface stream.
// Blade length and outer arch are independent of the flowering stem height.
function tuft(height, spread, leaf, tips, form, count, size, rise, arch, heads, panicle) {
  return { height, spread, leaf, tips, form, count, size, rise, arch, heads, panicle }
}
export const meadowGrasses = {
  ...countryGrasses,
  'Blue Fescue': tuft(0.36, 0.74, '#769ba3', '#d8c898', 'fine', 740, 0.0054, 0.68, 0.067, 14, 0.193),
  'Mexican Feather Grass': tuft(
    0.78,
    0.64,
    '#899449',
    '#efdfb2',
    'silk',
    685,
    0.0033,
    0.62,
    0.16,
    48,
    0.31,
  ),
  'Kangaroo Grass': tuft(1.14, 0.55, '#758040', '#ac5732', 'forked', 276, 0.0084, 0.49, 0.16, 23, 0.25),
  'Fountain Grass': tuft(0.95, 0.73, '#6f903c', '#dab98a', 'brush', 510, 0.0062, 0.74, 0.28, 26, 0.184),
  'Chinese Silver Grass': tuft(
    1.85,
    0.61,
    '#55773b',
    '#f0dcc5',
    'fan',
    272,
    0.0109,
    0.76,
    0.27,
    19,
    0.205,
  ),
  'Pink Muhly': tuft(0.92, 0.675, '#527140', '#d87eac', 'cloud', 534, 0.0042, 0.51, 0.14, 81, 0.395),
  'Marram Grass': tuft(0.84, 0.49, '#8b975f', '#e7d59a', 'spike', 470, 0.0057, 0.84, 0.083, 19, 0.174),
  Cheatgrass: tuft(0.52, 0.54, '#978345', '#bd8154', 'drooping', 202, 0.0081, 0.56, 0.187, 18, 0.276),
}

export function drawMeadow(batch, p, s, rng) {
  if (!p.density) return 0
  const { blade, tube } = surfaces(batch, { ...p, height: 1 })
  const { form, spread } = s
  const leaf = new Color(p.leaf),
    seed = new Color(p.tips),
    straw = new Color('#bea061')
  const lush = p.variant === 'lush'
  if (p.variant === 'dry') {
    leaf.lerp(straw, 0.84)
    seed.lerp(straw, 0.62)
  }
  const blades = Math.ceil(s.count * p.density * (lush ? 1.28 : 1))
  const phase = 2 * Math.PI * rng()
  const stiff = form === 'fine' || form === 'spike'
  const push = form === 'silk' ? 0.156 : form === 'spike' ? 0.11 : 0
  const variation = () => 1 + (rng() - 0.5) * p.variation
  for (let i = 0; i < blades; i++) {
    const a = i * turn + phase
    const outer = Math.sqrt((i + rng()) / blades)
    const foot = radial(a, spread * outer * (0.09 + 0.14 * rng()))
    if (form === 'carpet') {
      // Creeping stolons root at the nodes. Place leaf pairs along each
      // runner, maintaining the same node spacing when density changes.
      const bearing = (i % 9) * turn
      const node = (Math.floor(i / 18) % 10) + 1
      foot.copy(radial(bearing, node * 0.073 * spread))
      if (i % 18 < 9) tube(radial(bearing, (node - 1) * 0.073 * spread), foot, 0.005, 0.004, leaf, 4)
    }
    const age = outer ** (stiff ? 3.1 : 2.36)
    const reach = spread * (0.04 + outer ** 1.7 * (0.37 + 0.42 * rng()))
    const direction = radial(a + 0.63 * (rng() - 0.5))
    direction.x += push / Math.max(0.21, reach)
    const rise = s.rise * (0.72 + 0.34 * rng()) * (1 - age * (stiff ? 0.69 : 0.96))
    const arch = s.arch * outer * (0.54 + 0.74 * rng())
    const dry = age > (lush ? 0.92 : 0.68) + rng() * 0.32
    const colour = leaf
      .clone()
      .lerp(dry ? straw : seed, dry ? 0.31 + 0.52 * rng() : 0.057 * rng())
      .multiplyScalar(variation())
    blade(foot, up, direction, reach, s.size * (0.54 + 0.68 * rng()), rise, arch, colour, {
      rows: stiff ? 6 : 9,
      cols: 2,
      fold: form === 'spike' ? 0.87 : 0.34,
      shape: 0.42,
      flare: -0.65,
      phase: a,
      torsion: (rng() - 0.5) * (stiff ? 0.67 : 1.71),
    })
  }
  const heads = Math.ceil(s.heads * p.density * (p.variant === 'seeded' ? 1.65 : lush ? 0.34 : 1))
  for (let i = 0; i < heads; i++) {
    const a = phase + turn * i
    const side = radial(a)
    const foot = radial(a, rng() * spread * 0.19)
    const length = s.panicle * (0.81 + 0.31 * rng())
    const lean = (stiff ? 0.34 : 0.58) * spread * (0.1 + 0.9 * Math.sqrt((i + 0.2) / heads))
    const tall =
      form === 'matRush'
        ? 0.48 + 0.345 * rng()
        : form === 'silk'
          ? 0.61 + 0.39 * rng() - lean * 0.37
          : 0.77 + 0.211 * rng()
    const c = seed.clone().multiplyScalar(variation())
    const stem = leaf.clone().lerp(c, form === 'cloud' ? 0.27 : 0.41)
    const nod = form === 'drooping'
    const neck = radial(a, lean * 0.74)
    neck.x += push
    neck.y = nod ? tall - 0.07 : tall - length
    const base = foot.clone().add(neck)
    const axis = side.clone().multiplyScalar(lean * 1.6)
    axis.x += form === 'silk' ? push * 2.5 + lean * 0.61 : push
    axis.y = 1
    axis.normalize()
    const around = frame(axis)
    const at = (t) => offset(base, axis, length * t)
    const radius = form === 'cloud' || form === 'silk' ? 0.0011 : 0.0023
    tube(foot, base, radius * 1.2, radius, stem, 4)
    if (form === 'paspalum' || form === 'inflexa') {
      // Rows of spikelets on separate racemes. The short bent spike
      // of Echinolaena has a single row of pendant grains.
      const single = form === 'inflexa'
      const n = single ? 1 : p.species === 'Dallisgrass' ? 5 : p.species === 'Brownseed Paspalum' ? 6 : 9
      if (!single) tube(base, at(1), 0.0021, 0.0008, stem, 4)
      for (let k = 0; k < n; k++) {
        const node = at(k / n)
        const dir = single ? side : around(k * turn)
        const tip = offset(node, dir, length * (single ? 0.88 : 0.53 - (0.17 * k) / n)).addScaledVector(
          axis,
          length * (single ? -0.23 : 0.35),
        )
        tube(node, tip, 0.0023, 0.0007, stem, 4)
        for (let j = 0; j < 14; j++) {
          const from = node.clone().lerp(tip, j / 14)
          const grain = offset(from, dir, 0.008).addScaledVector(
            axis,
            single ? -0.027 : 0.012 * (j % 2 ? 1 : -1),
          )
          tube(from, grain, 0.0039, 0.0017, c, 4)
        }
      }
      continue
    }
    if (form === 'carpet') {
      for (const sign of [-1, 1]) {
        const tip = offset(at(1), side, sign * 0.091)
        tube(base, tip, 0.0024, 0.00087, stem, 4)
        for (let j = 0; j < 15; j++) {
          const n = base.clone().lerp(tip, j / 15)
          const grain = offset(n, side, (j % 2 ? 1 : -1) * 0.008).addScaledVector(axis, 0.016)
          tube(n, grain, 0.0039, 0.0016, c, 4)
        }
      }
      continue
    }
    if (form === 'featherAwn') {
      tube(base, at(1), 0.0023, 0.0008, c, 4)
      const pale = c.clone().lerp(new Color('#fff7e8'), 0.64)
      // Each awn coils back towards the ripe spike rather than sharing
      // a flat plume with the rest of the stem.
      for (let k = 0; k < 7; k++) {
        const node = at(0.125 * k)
        const ray = around(turn * k)
        const root = offset(node, ray, 0.016).addScaledVector(axis, 0.056)
        tube(node, root, 0.0039, 0.00094, c, 4)
        let last = root
        for (let j = 1; j <= 15; j++) {
          const t = j / 15
          const angle = 3 * Math.PI * t
          const tip = offset(root, ray, 0.069 * t + 0.012 * Math.sin(angle))
            .addScaledVector(axis, 0.099 * t * (1 - 1.4 * t) + 0.014 * (1 - Math.cos(angle)))
            .addScaledVector(around(turn * k + Math.PI / 2), 0.009 * Math.sin(angle))
          tube(last, tip, 0.00104 - 0.00058 * t, 0.00093 - 0.00058 * t, pale, 3)
          last = tip
        }
      }
      continue
    }
    if (form === 'matRush') {
      // Small clusters at spaced nodes, each subtended by a pointed bract.
      tube(base, at(1), 0.0034, 0.0012, stem, 5)
      for (let j = 0; j < 7; j++) {
        const node = at(j / 7)
        const bearing = j * turn + a
        const bract = offset(node, around(bearing), 0.023).addScaledVector(axis, 0.058)
        tube(node, bract, 0.0047, 0.00025, stem, 4)
        for (let k = 0; k < 8; k++) {
          const end = offset(node, around(bearing + k * turn), 0.009 + 0.009 * rng())
          end.addScaledVector(axis, 0.009 + 0.017 * rng())
          tube(node, end, 0.0042, 0.0029, c, 5)
        }
      }
      continue
    }
    if (form === 'bluestem') {
      // Short, separated racemes along a rust-coloured upright culm.
      const pale = c.clone().lerp(new Color('#ffefd8'), 0.62)
      tube(base, at(1), 0.0019, 0.00067, c, 4)
      for (let j = 0; j < 6; j++) {
        const node = at(0.156 * j),
          ray = around(turn * j)
        const tip = offset(node, ray, 0.023).addScaledVector(axis, 0.081)
        tube(node, tip, 0.0022, 0.00042, c, 4)
        for (let h = 0; h < 9; h++) {
          const root = node.clone().lerp(tip, h / 10)
          tube(
            root,
            offset(root, around(h * turn), 0.0073).addScaledVector(axis, 0.023),
            0.00116,
            0.00027,
            pale,
            3,
          )
        }
      }
      continue
    }
    if (nod) {
      // Drooping panicle with long awns hanging below individual spikelets.
      const curve = (t) =>
        offset(base, side, length * 0.81 * t).addScaledVector(up, length * t * (0.72 - 1.14 * t))
      for (let j = 1; j <= 10; j++) {
        const node = curve(j / 10)
        tube(curve((j - 1) / 10), node, 0.002, 0.0017, stem, 4)
        for (let k = 0; k < 2; k++) {
          const dir = radial(a + 1.64 * (k - 0.5), 0.019 + 0.04 * rng())
          dir.y = -0.022 - 0.062 * rng()
          const end = node.clone().add(dir)
          tube(node, end, 0.0017, 0.0011, stem, 3)
          for (let b = 0; b < 3; b++) {
            const grain = offset(end, dir, -0.17 * b)
            const awn = radial(a + turn * b, 0.017).addScaledVector(dir, 0.55)
            tube(grain, grain.clone().add(awn), 0.0058, 0.0011, c, 4)
            tube(grain.clone().add(awn), offset(grain, awn, 2), 0.001, 0.00021, c, 3)
          }
        }
      }
      continue
    }
    tube(base, at(1), radius, radius * 0.36, c, 4)
    if (form === 'brush' || form === 'spike') {
      const plume = form === 'brush'
      const n = plume ? 112 : 39
      for (let j = 0; j < n; j++) {
        const t = j / n
        const start = at(t)
        const width =
          (plume ? 0.023 : 0.008) * (0.56 + 0.45 * Math.sin(Math.PI * t)) * (1 - 0.62 * t ** 5)
        const end = offset(start, around(j * turn), width * variation()).addScaledVector(
          axis,
          0.026 * variation(),
        )
        tube(start, end, plume ? 0.0036 : 0.003, 0.00049, c, 3)
        if (plume) tube(end, end.clone().lerp(start, -0.47), 0.00093, 0.00016, c, 3)
      }
    } else if (form === 'forked') {
      // Rust-coloured sheaths and bent dark awns at spaced nodes.
      for (let k = 0; k < 6; k++) {
        const node = at(k / 6)
        const dir = around(k * turn)
        const elbow = offset(node, dir, 0.044 * variation()).addScaledVector(axis, 0.035)
        tube(node, elbow, 0.003, 0.0015, stem, 3)
        for (let b = 0; b < 5; b++) {
          const tip = offset(elbow, around(b * turn), 0.022 * variation()).addScaledVector(
            axis,
            0.049 * variation(),
          )
          tube(elbow, tip, 0.0064, 0.0009, c, 4)
          const knee = offset(tip, dir, 0.016).addScaledVector(axis, 0.017)
          const black = c.clone().multiplyScalar(0.26)
          tube(tip, knee, 0.0012, 0.00061, black, 3)
          tube(knee, offset(knee, axis, 0.032), 0.00062, 0.00018, black, 3)
        }
      }
    } else {
      const cloud = form === 'cloud',
        fan = form === 'fan',
        silk = form === 'silk'
      const n = cloud ? 15 : fan ? 16 : silk ? 14 : 9
      for (let j = 0; j < n; j++) {
        const t = j / n
        const start = at(t * 0.89)
        const dir = around(turn * j)
        const width =
          length * (cloud ? 0.31 : fan ? 0.43 : silk ? 0.156 : 0.124) * (1 - 0.72 * t) * variation()
        const ray = dir
          .multiplyScalar(width)
          .addScaledVector(axis, length * (1 - t) * (silk ? 0.91 : fan ? 0.79 : 0.41))
        const end = start.clone().add(ray)
        const colour = c.clone().multiplyScalar(variation())
        tube(start, end, fan ? 0.0029 : 0.00119, 0.00054, colour, 3)
        for (let k = 0; k < (fan ? 11 : cloud ? 4 : 5); k++) {
          const node = offset(start, ray, 0.18 + 0.79 * rng())
          const hair = offset(
            node,
            around(turn * k),
            (cloud ? 0.034 : fan ? 0.016 : 0.011) * variation(),
          )
          hair.addScaledVector(axis, (fan ? 0.044 : silk ? 0.072 : 0.024) * variation())
          tube(node, hair, fan ? 0.0029 : cloud ? 0.0015 : 0.00196, 0.00022, colour, 3)
        }
      }
    }
  }
  return blades + heads
}

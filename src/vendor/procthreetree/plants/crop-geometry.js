import { projectedAtlas } from './crop-atlas.js'
import { Vector3, Color } from 'three'
import { cropSurfaces } from './crop-surfaces.js'
import { frame } from './surfaces.js'
import { cropCover } from './crops.js'

const up = new Vector3(0, 1, 0),
  origin = new Vector3()
const radial = frame(up)
const { sin, cos, PI } = Math
const turn = 2.39996323
const at = (point, dir, distance, dy = 0) =>
  point.clone().addScaledVector(dir, distance).addScaledVector(up, dy)
const shade = (c, f) => c.clone().multiplyScalar(f)

// The geometry and cutout paths consume the same plant construction commands.
// Only the brush changes. Card orientation, lean and spread are applied by growCards.
function draw(brush, p, s, rng) {
  const { tube, bead, blade, fruit, lamina } = brush
  const { form: f, spread: w } = s
  const young = p.variant === 'young',
    dry = p.variant === 'dry'
  const count = p.density
    ? Math.max(1, Math.round(s.count * p.density * (p.variant === 'sparse' ? 0.53 : 1)))
    : 0
  const phase = rng() * PI * 2
  const vary = (range = 0.24) => 1 + (rng() - 0.5) * p.variation * range * 2
  const green = new Color(p.leaf).lerp(
    new Color('#cba052'),
    dry ? 0.83 : young ? 0.13 : p.variant === 'ripe' ? 0.26 : 0,
  )
  const produce = new Color(p.tips)
    .lerp(green, young ? 0.82 : 0)
    .lerp(new Color('#d5af77'), dry ? 0.72 : 0)
  const ripe = p.variant === 'ripe'
  const leaf = (base, d, l, r, h, arch, opts = {}, col = green) =>
    blade(base, up, d, l, r, h, arch, shade(col, vary(0.36)), { fold: 0.24, ripple: 0.08, ...opts })
  const bud = (base, axis, size, col, n = 5) => {
    const dir = frame(axis)
    for (let i = 0; i < n; i++)
      blade(base, axis, dir((i * 2 * PI) / n), size, size * 0.36, size * 0.16, size * 0.09, col, {
        panel: 1,
        rows: 4,
        cols: 2,
        shape: 0.49,
      })
    bead(base, axis, size * 0.26, size * 0.22, new Color('#efb537'))
  }
  function grainHead(base, dir) {
    const barley = f === 'barley',
      rice = f === 'rice',
      oats = f === 'oats',
      millet = f === 'millet'
    const length =
      {
        millet: 0.193,
        rye: 0.139,
        wheat: 0.126,
        barley: 0.139,
        maize: 0.123,
        rice: 0.196,
        oats: 0.158,
        sorghum: 0.161,
      }[f] * vary(0.154)
    const bent = barley || rice || f === 'rye'
    const tip = at(
      base,
      dir,
      length * (bent ? 0.87 : 0.16),
      length * (barley ? -0.42 : rice ? -0.27 : f === 'rye' ? 0.42 : 0.94),
    )
    const bend = rice ? 0.093 : barley ? 0.062 : f === 'rye' ? 0.028 : 0.003
    const arc = stem(base, tip, millet ? 0.009 : 0.003, 0.001, produce, bend, up, 9)
    const n = oats ? 9 : rice ? 11 : millet ? 96 : f === 'maize' ? 12 : f === 'sorghum' ? 16 : 21
    for (let j = 0; j < n; j++) {
      const t = j / n
      const node = arc(t)
      const axis = arc(t + 0.015)
        .sub(node)
        .normalize()
      const side = frame(axis)
      const d = side(j * turn)
      const c = shade(produce, vary(0.38))
      if (oats || rice || f === 'maize' || f === 'sorghum') {
        const spread =
          { rice: 0.072, oats: 0.133, sorghum: 0.034, maize: 0.097 }[f] * (1 - 0.78 * t) * vary()
        const fork = at(node, d, spread, (rice ? -0.069 : oats ? 0.019 : spread * 1.21) * vary())
        const path = stem(node, fork, 0.0017, 0.0007, c, oats ? 0.032 : rice ? 0.021 : 0.002, up, 3)
        const seeds = rice ? 8 : oats ? 3 : f === 'maize' ? 7 : 10
        for (let k = 0; k < seeds; k++) {
          const point = path(0.43 + (0.56 * k) / seeds)
          const axis = at(up, side(k * turn), oats ? 0.37 : rice ? 0.68 : 0.5).normalize()
          const size = oats ? 0.016 : rice ? 0.009 : 0.008
          const center = at(point, axis, (oats || rice ? -1 : 1) * size * 0.88)
          bead(
            center,
            axis,
            oats ? 0.0057 : f === 'sorghum' ? 0.008 : 0.0039,
            size,
            shade(c, vary(0.21)),
            5,
            3,
          )
        }
      } else {
        const q = millet ? d : side(j * PI + j * 0.134)
        const radius = millet ? 0.009 : 0.0047
        const center = at(node, q, radius * (0.61 + 0.39 * sin(t * PI)))
        const direction = at(axis, q, 0.28).normalize()
        bead(center, direction, millet ? 0.006 : 0.0057, millet ? 0.008 : 0.012, c, 6, 4)
        if (!millet) {
          const length = (barley ? 0.106 : f === 'rye' ? 0.051 : 0.016) * vary()
          for (const sign of [-1, 1]) {
            const hair = at(at(center, axis, length), q, length * 0.18)
            hair.x += length * 0.087 * sign
            tube(center, hair, 0.00084, 0.00012, c, 3)
          }
        }
      }
    }
  }
  function grain(i, maize) {
    const a = phase + i * turn,
      d = radial(a),
      radius = w * Math.sqrt(i / count)
    const foot = at(origin, d, radius * 0.33)
    const bent = f === 'barley' || f === 'rice' || f === 'rye'
    const axis = radial(a + 0.48 * sin(i))
    const head = at(
      foot,
      d,
      radius * (bent ? 0.27 : 0.19),
      (i ? 0.72 * vary(0.14) : 0.788) + (bent ? 0.076 : 0),
    )
    const radius0 = maize ? 0.011 : f === 'sorghum' ? 0.007 : 0.0033
    const stemCol = green
      .clone()
      .lerp(produce, young || ['rice', 'maize', 'millet', 'sorghum'].includes(f) ? 0 : 0.42)
    const path = stem(foot, head, radius0, radius0 * 0.63, stemCol, -w * 0.052, d, 12)
    const n = maize ? 14 : f === 'rice' ? 9 : f === 'sorghum' || f === 'millet' ? 8 : 6
    for (let j = 0; j < n; j++) {
      const t = (j + 0.48 + (rng() - 0.5) * 0.56) / n
      const node = path(0.042 + 0.84 * t)
      const side = radial(
        (maize ? phase + 1.21 : a) + PI * j + 0.48 * sin(i * 3 + j * 1.45) + rng() * 0.79,
      )
      const wide = maize || f === 'sorghum' || f === 'millet'
      const length = w * (wide ? 0.937 : f === 'rice' ? 0.422 : 0.576) * vary(0.49) * (1 - 0.41 * t * t)
      const width =
        (maize ? 0.032 : wide ? 0.026 : f === 'rice' ? 0.011 : 0.009) * (1 - 0.39 * t) * vary(0.27)
      // Let the drooping tips settle just above the soil. Keep the same
      // random sequence and curvature above the lower pair of leaves.
      const rise = Math.max(0.006 - node.y, (wide ? 0.238 : 0.27) * t - 0.088 + (rng() - 0.5) * 0.169)
      const col = green.clone().lerp(stemCol, 1 - t)
      leaf(
        node,
        side,
        length,
        width,
        rise,
        0.127 * vary(0.39),
        {
          shape: 0.57,
          torsion: (rng() - 0.5) * 3.6,
          fold: 0.53,
          flare: -0.56,
          ripple: 0.21,
          rows: 12,
          cols: wide ? 4 : 2,
        },
        col,
      )
    }
    if (young) return
    if (maize) {
      const node = path(0.475),
        axis = at(up, radial(phase + 1.56), 0.65).normalize()
      const center = at(node, axis, 0.064)
      fruit(center, axis, 0.026, 0.073, shade(green, 1.9), 'cucumber')
      for (let j = 0; j < 6; j++)
        blade(node, axis, frame(axis)(j * turn), 0.034, 0.02, 0.14, 0.019, shade(green, 1.72), {
          fold: 0.62,
        })
      for (let j = 0; j < 23; j++) {
        const silk = at(center, axis, 0.076)
        stem(
          silk,
          at(silk, radial(j * turn), 0.022 * vary(), -0.028 * vary()),
          0.001,
          0.00035,
          new Color('#ecd285'),
          0.018,
          up,
          4,
        )
      }
    }
    grainHead(head, axis)
  }
  function sunflower(i) {
    const top = at(origin, radial(i * turn), i * 0.16, 0.85 * vary(0.04))
    tube(origin, top, 0.014, 0.008, green, 9)
    for (let j = 0; j < 14; j++) {
      const node = top.clone().multiplyScalar(0.12 + 0.059 * j),
        dir = radial(phase + j * turn)
      const petiole = at(node, dir, 0.067, 0.05)
      tube(node, petiole, 0.005, 0.003, green)
      broad(
        petiole,
        dir,
        (0.21 - 0.007 * j) * vary(),
        0.098 - 0.003 * j,
        -0.077 + 0.007 * j,
        0.058,
        'cucumber',
      )
    }
    if (young) return
    const axis = new Vector3(0.65 * sin(phase), ripe ? -0.62 : 0.31, 1).normalize(),
      dir = frame(axis)
    bead(top, axis, 0.093, 0.024, green, 18, 6)
    const face = at(top, axis, 0.018)
    for (let j = 0; j < 37; j++)
      blade(
        at(face, dir(j * turn), 0.069),
        axis,
        dir(j * turn),
        0.082 * vary(),
        0.015,
        vary() * 0.009,
        0.017,
        shade(produce, vary()),
        { panel: 1, fold: 0.45 },
      )
    bead(face, axis, 0.081, 0.019, new Color('#532908'), 22, 8)
    for (let j = 0; j < 160; j++) {
      const t = Math.sqrt(j / 160)
      const seed = at(at(face, dir(j * turn), 0.077 * t), axis, 0.019 * Math.sqrt(1 - t * t))
      bead(seed, axis, 0.005, 0.005, new Color(t > 0.81 ? '#ab590b' : '#62370f'), 4, 3)
    }
  }
  // Curved internodes keep secondary branches attached at their actual nodes.
  function stem(base, end, r, tip, col, bow = 0.03, side = up, n = 5) {
    const point = (t) => at(base.clone().lerp(end, t), side, 4 * bow * t * (1 - t))
    let prev = base
    for (let i = 1; i <= n; i++) {
      const next = point(i / n)
      tube(prev, next, r + ((tip - r) * (i - 1)) / n, r + ((tip - r) * i) / n, col, 6)
      prev = next
    }
    return point
  }
  function broad(base, d, l, r, h, b, style = f, c = green) {
    lamina(base, d, l, r, h, b, shade(c, vary(0.32)), style, rng() * 2 * PI)
  }
  function strawberry(i) {
    const a = phase + i * turn,
      d = radial(a),
      t = (i + 0.4) / count
    const root = at(origin, d, 0.068, 0.012)
    if (!i) tube(origin, at(origin, up, 0.052), 0.078, 0.047, shade(green, 0.73), 10)
    const petiole = at(root, d, (0.11 + 0.476 * t) * vary(), (0.652 - 0.453 * t) * vary(0.16))
    stem(root, petiole, 0.012, 0.006, green, 0.07)
    for (let k = -1; k <= 1; k++) {
      const side = radial(a + 1.26 * k)
      const blade = at(petiole, side, 0.035, 0.018)
      tube(petiole, blade, 0.006, 0.004, green)
      broad(blade, side, (k ? 0.304 : 0.365) * vary(), 0.16, 0.122 - 0.211 * t, 0.08, 'berry')
    }
    if (young || i % 3 !== 0) return
    const stalk = at(root, d, 0.35, 0.28 * vary())
    stem(root, stalk, 0.01, 0.006, shade(green, 1.22), 0.11)
    for (let k = 0; k < 3; k++) {
      const side = radial(a + 0.54 * (k - 1))
      const blossom = k === 2 && i % 2 === 0
      const r = (k === 0 ? 0.081 : k === 1 ? 0.064 : 0.046) * vary(0.18)
      const tip = at(stalk, side, 0.483 - 0.094 * k, blossom ? 0.156 : 0.01 - 0.065 * k)
      if (blossom) {
        stem(stalk, tip, 0.006, 0.003, green, 0.046)
        bud(tip, at(up, d, 0.91).normalize(), 0.098, new Color('#fffefa'))
        continue
      }
      tip.y = 2.28 * r + 0.025 + 0.048 * rng()
      stem(stalk, tip, 0.006, 0.004, green, 0.066)
      const axis = at(up, side, -0.3).normalize()
      const color = produce
        .clone()
        .lerp(new Color('#f0dc88'), ripe ? 0 : k === 2 ? 0.83 : k === 1 ? 0.084 : 0)
      fruit(at(tip, axis, -r * 1.056), axis, r, 1.21 * r, color, 'berry')
      const rays = frame(axis)
      for (let j = 0; j < 8; j++)
        blade(tip, axis, rays(j * turn), r * 0.85, 0.019, 0.008, 0.015, green, { rows: 4, cols: 2 })
    }
  }
  function vine(i) {
    const a = phase + turn * i,
      d = radial(a),
      side = radial(a + PI / 2)
    const bush = f === 'courgette',
      melon = f === 'watermelon',
      pumpkin = f === 'pumpkin'
    const style = melon ? 'melon' : f === 'cucumber' ? f : 'squash'
    const end = at(origin, d, bush ? 0.087 : w * 0.74 * vary(0.18), 0.028)
    const runner = stem(origin, end, 0.022, 0.012, green, bush ? 0.018 : 0.17, side, 10)
    const nodes = bush ? 1 : melon ? 7 : 5
    for (let j = 0; j < nodes; j++) {
      const root = runner((j + 1) / nodes)
      const angle = bush ? a + (rng() - 0.5) * 0.39 : a + (j % 2 ? -1 : 1) * 1.46 + (rng() - 0.5) * 0.68
      const direction = radial(angle)
      const t = bush ? (i + 0.45) / count : 0.18 + (0.66 * (j + 1)) / nodes
      const l = bush ? 0.442 : melon ? 0.269 : pumpkin ? 0.445 : 0.383
      const petiole = at(
        root,
        direction,
        (bush ? 0.57 * Math.sqrt(t) : l * 0.73) * vary(),
        (0.68 - 0.33 * t) * vary(0.42),
      )
      if (bush) petiole.y += 0.11 * sin(i * 1.87)
      stem(root, petiole, bush ? 0.026 : 0.014, 0.008, green, 0.057)
      broad(petiole, direction, l * vary(), l * 0.781, 0.08 - 0.213 * t, 0.125, style)
      if (!bush && j % 2 === 1) {
        let prev = root
        for (let m = 1; m <= 18; m++) {
          const next = at(
            at(root, direction, 0.011 * m),
            d,
            0.038 * sin(m * 0.74),
            0.045 * (1 - cos(m * 0.74)),
          )
          tube(prev, next, 0.003, 0.0023, green, 4)
          prev = next
        }
        if (j === 3) bud(prev, at(up, d, 0.35).normalize(), melon ? 0.038 : 0.072, new Color('#ffbf0b'))
      }
    }
    if (young || i % (bush ? 3 : 2)) return
    if (bush || f === 'cucumber') {
      const root = bush ? end : runner(0.825)
      const axis = at(bush ? radial(a + 0.89) : radial(a + 0.37), up, bush ? 0.25 : 0.04).normalize(),
        h = (bush ? 0.386 : 0.227) * vary(0.18)
      const center = at(root, axis, h + 0.057, bush ? 0.042 : 0.059)
      stem(root, at(center, axis, -h * 0.88), 0.022, 0.016, green, 0.02)
      fruit(center, axis, bush ? 0.092 : 0.081, h, shade(produce, 1.56), bush ? 'squash' : 'cucumber')
      if (bush) bud(at(center, axis, h), axis, 0.103, new Color('#ffae21'))
    } else {
      const root = runner(0.79)
      const r = (pumpkin ? 0.312 : 0.315) * vary(0.26)
      const center = at(root, side, 0.314)
      center.y = r * (pumpkin ? 0.869 : 0.99)
      const pole = pumpkin ? up : d
      fruit(center, pole, r, r * (pumpkin ? 0.93 : 1.32), produce, pumpkin ? 'pumpkin' : 'melon')
      if (pumpkin) {
        const neck = at(center, d, 0.057, r * 1.19)
        stem(at(center, up, r * 0.7), neck, 0.048, 0.019, new Color('#6e7836'), 0.032, d)
        stem(root, neck, 0.014, 0.011, green, 0.04, side)
      } else stem(root, at(center, pole, -r * 1.25), 0.015, 0.009, green, 0.041)
    }
  }
  function pinnate(base, a, l, pairs, r, shape, terminal = true) {
    const d = radial(a),
      end = at(base, d, l, 0.029 * vary())
    const path = stem(base, end, 0.004, 0.0018, green, 0.038)
    for (let j = 0; j < pairs; j++) {
      const node = path(0.29 + (0.62 * j) / pairs)
      for (const sign of [-1, 1]) {
        const dir = radial(a + sign * (1.46 - (0.41 * j) / pairs))
        broad(node, dir, r * 2.15 * vary(), r, 0.028 - 0.059 * rng(), r * 0.56, shape)
      }
    }
    if (terminal) broad(end, d, r * 2.59, r * 1.26, -r * 0.54, r * 0.67, shape)
    return end
  }
  function truss(node, a, i) {
    const d = radial(a),
      tomato = f === 'tomato',
      pepper = f === 'pepper'
    const stemEnd = at(node, d, tomato ? 0.18 : 0.167, -0.022)
    const path = stem(node, stemEnd, 0.008, 0.004, green, 0.061)
    const n = tomato ? 4 : 1
    for (let k = 0; k < n; k++) {
      const branch = path((k + 1) / n)
      const side = radial(a + (k % 2 ? -1 : 1) * 1.12)
      const r = (tomato ? 0.036 : pepper ? 0.066 : 0.061) * vary(0.186) * (1 - 0.075 * k)
      const h = r * (tomato ? 0.89 : pepper ? 1.13 : 1.94)
      const tip = at(branch, side, tomato ? 0.049 : 0.023, -0.038 - 0.018 * k)
      const axis = at(up, side, 0.14 * vary()).normalize()
      const unripe = ripe
        ? 0
        : tomato
          ? ((i % 3 === 1 ? 0.78 : 0.013) * k) / 3
          : pepper && i % 3 === 0
            ? 0.98
            : 0.008
      const col = produce.clone().lerp(shade(green, 1.26), unripe)
      stem(branch, tip, 0.005, 0.004, green, 0.013)
      fruit(at(tip, axis, -h * (tomato ? 0.84 : pepper ? 0.88 : 0.97)), axis, r, h, col, f)
      const rays = frame(axis)
      for (let j = 0; j < 6; j++)
        blade(
          tip,
          axis,
          rays((j * PI) / 3),
          r * (pepper ? 0.48 : 0.76),
          r * (tomato ? 0.103 : 0.263),
          -h * (pepper ? 0.12 : 0.24),
          r * 0.105,
          shade(green, 0.86),
          { rows: 5, cols: 2 },
        )
    }
  }
  function branch(i) {
    const a = i * turn + phase,
      dir = radial(a),
      t = (i + 0.41) / count
    const fruiting = ['tomato', 'eggplant', 'pepper'].includes(f)
    const bush = ['soy', 'bean', 'potato', 'peanut'].includes(f)
    const pea = f === 'pea',
      canola = f === 'canola'
    const root = at(origin, dir, fruiting || canola ? 0 : 0.014)
    const fork = at(
      root,
      dir,
      fruiting || canola ? 0 : w * 0.079 * t,
      fruiting ? 0.114 : canola ? 0.21 : 0.038,
    )
    const end = at(
      fork,
      dir,
      w * (bush ? 0.524 : 0.451) * Math.sqrt(t),
      (0.87 - fork.y - (bush ? 0.315 : 0.226) * t) * vary(0.136),
    )
    if (!i || !(fruiting || canola)) stem(root, fork, 0.014, 0.011, green, 0, dir)
    const path = stem(
      fork,
      end,
      fruiting ? 0.012 : 0.007,
      0.0036,
      green,
      w * (bush ? 0.104 : 0.054),
      dir,
      11,
    )
    const n = canola ? 11 : fruiting ? 7 : pea ? 7 : 6
    for (let j = 0; j < n; j++) {
      const v = (j + 1) / n
      const angle = a + j * turn + rng() * 0.97,
        d = radial(angle)
      const node = path(v)
      if (canola) {
        if (v < 0.5) broad(node, d, 0.187, 0.046, 0.061, 0.032, 'tomato')
        else {
          const tip = at(node, d, 0.091, 0.067)
          tube(node, tip, 0.0028, 0.0017, green)
          if (v < 0.76) tube(tip, at(tip, d, 0.031, 0.067), 0.003, 0.0019, green)
          else if (!young)
            for (let k = 0; k < 7; k++) {
              const point = at(tip, radial(k * turn), 0.026, 0.008 * k)
              tube(tip, point, 0.0017, 0.001, green, 4)
              bud(point, at(up, d, 0.42).normalize(), 0.022 * vary(), produce, 4)
            }
        }
        continue
      }
      if (f === 'tomato' || f === 'potato') {
        pinnate(node, angle, w * 0.374, 3, w * 0.094, f)
      } else if (fruiting) {
        const tip = at(node, d, w * 0.136, 0.045)
        tube(node, tip, 0.006, 0.003, green)
        broad(
          tip,
          d,
          w * 0.431 * vary(),
          w * (f === 'eggplant' ? 0.186 : 0.114),
          0.069 - 0.128 * rng(),
          0.075,
          f,
        )
      } else {
        const [pairs, size, terminal] = {
          peanut: [2, 0.071, false],
          bean: [1, 0.123, true],
          soy: [1, 0.141, true],
          pea: [2, 0.084, false],
          lentil: [6, 0.035, false],
          chickpea: [5, 0.046, true],
        }[f]
        const tip = pinnate(node, angle, w * 0.279, pairs, w * size, f, terminal)
        if (pea) {
          broad(node, radial(angle - 0.75), 0.081, 0.048, 0.054, 0.023, 'pea')
          let prev = tip
          for (let m = 1; m <= 19; m++) {
            const next = at(
              at(tip, d, 0.004 * m),
              dir,
              0.023 * sin(0.66 * m),
              m * 0.004 + 0.022 * (1 - cos(m * 0.66)),
            )
            tube(prev, next, 0.0018, 0.0013, green, 4)
            prev = next
          }
        }
      }
      if (young) continue
      if (fruiting) {
        if (j === 2 || (j === 4 && i % 2 === 0)) truss(node, angle + 1.24, i + j)
        if (j === n - 1 && i % 2 === 0)
          bud(end, d, 0.017, new Color(f === 'tomato' ? '#ffcd21' : '#fff6ef'))
      } else if (f === 'peanut' || f === 'potato') {
        if (j === n - 1 || j === 2) {
          const tip = at(node, d, 0.07, 0.055)
          tube(node, tip, 0.004, 0.002, green)
          for (let k = 0; k < (f === 'peanut' ? 1 : 4); k++) {
            const point = at(tip, radial(k * turn), 0.04, 0.018 * k)
            tube(tip, point, 0.002, 0.001, green)
            bud(point, at(up, radial(k * turn), 0.93).normalize(), 0.035, produce)
          }
        }
      } else if (j % 2 === 1 || (pea && j === 4)) {
        const hanging = f === 'bean' || f === 'soy' || pea
        const pods = f === 'soy' ? 3 : f === 'bean' ? 3 : f === 'pea' ? 2 : 1
        for (let k = 0; k < pods; k++) {
          const side = radial(a + k * 0.8 - 0.92 + j * 0.752)
          const top = at(node, side, w * (0.15 + 0.071 * k), 0.018)
          stem(node, top, 0.004, 0.002, green, 0.025)
          const l = { bean: 0.277, soy: 0.103, pea: 0.116, lentil: 0.052, chickpea: 0.082 }[f] * vary()
          const bottom = at(top, side, l * 0.28, -Math.min(l, top.y - 0.018))
          const r = f === 'bean' ? 0.012 : f === 'chickpea' ? 0.023 : 0.014
          if (hanging) {
            const arc = stem(top, bottom, r * 0.42, r * 0.31, produce, l * 0.094, side)
            for (let m = 0; m < 8; m++) {
              const radius = (x) =>
                r * (0.17 + 0.88 * Math.sin(PI * x) ** 0.35) * (1 + 0.125 * cos(x * PI * 6))
              tube(
                arc(m / 8),
                arc((m + 1) / 8),
                radius(m / 8),
                radius((m + 1) / 8),
                shade(produce, 1.12),
                7,
              )
            }
            tube(bottom, at(bottom, side, 0.018, -0.014), r * 0.33, 0.001, green, 4)
          } else
            bead(top.clone().lerp(bottom, 0.5), up, r, l * 0.48, produce.clone().lerp(green, 0.41), 8, 6)
        }
      }
    }
  }
  function rosette(i) {
    const a = phase + i * turn,
      d = radial(a),
      t = (i + 0.5) / count
    if (f === 'cabbage') {
      // Outer wrapper leaves are concave. The inner rosette turns over
      // the head instead of opening into a second flat fan.
      if (!i) {
        tube(origin, at(origin, up, 0.19), 0.082, 0.134, shade(green, 0.81), 12)
        fruit(at(origin, up, 0.485), up, 0.406, 0.414, shade(produce, 0.98), 'head')
      }
      const wrapper = i < Math.ceil(count * 0.55)
      const v = wrapper ? t / 0.55 : (t - 0.55) / 0.45
      const base = at(origin, d, wrapper ? 0.079 : 0.214, wrapper ? 0.135 : 0.224)
      if (wrapper) {
        broad(
          base,
          d,
          0.823 - 0.456 * v,
          0.356 + 0.072 * v,
          0.025 + 0.602 * v,
          -0.055,
          'cabbage',
          green.clone().lerp(produce, v * 0.26),
        )
      } else {
        brush.wrap(a, 0.416 + 0.014 * v, 0.15 + 0.39 * v, produce.clone().lerp(green, 0.34 * v))
      }
      return
    }
    if (f === 'lettuce') {
      if (!i) tube(origin, at(origin, up, 0.049), 0.04, 0.064, green, 10)
      const col = green.clone().lerp(produce, t * 0.74)
      broad(
        at(origin, d, 0.043, 0.019),
        d,
        (0.77 - 0.7 * t) * vary(0.12),
        0.186 + 0.113 * (1 - t),
        (0.24 + 0.63 * Math.sqrt(t)) * vary(0.115),
        -0.043,
        'lettuce',
        col,
      )
      return
    }
    if (f === 'onion' || f === 'leek') {
      const leek = f === 'leek'
      const neck = leek ? 0.19 : 0.137
      const start = at(origin, up, neck)
      if (!i) {
        if (!leek) fruit(at(origin, up, 0.019), up, 0.099, 0.108, produce, 'onion')
        tube(
          at(origin, up, leek ? -0.022 : 0.098),
          start,
          leek ? 0.041 : 0.037,
          0.033,
          leek ? green.clone().lerp(produce, 0.43) : shade(green, 1.34),
          12,
        )
      }
      const side = leek ? radial(1.43 + PI * i + sin(i) * 0.23 + cos(phase) * 0.19) : d
      const base = at(start, side, 0.019, (leek ? 0.156 : 0.076) * (1 - t))
      tube(start, base, leek ? 0.013 : 0.012, 0.013, shade(green, 1.22), 6)
      const reach = w * t * 0.92 * vary(0.25),
        rise = (leek ? 0.628 : 0.742) * vary(0.28) - 0.571 * t * t
      if (leek)
        leaf(base, side, reach, 0.047, rise, 0.246 * t, {
          shape: 0.286,
          fold: 0.63,
          rows: 16,
          ripple: 0.068,
        })
      else {
        const end = at(base, side, reach, rise)
        stem(base, end, 0.018, 0.001, shade(green, vary(0.19)), 0.176 * t, up, 13)
      }
      return
    }
    const carrot = f === 'carrot',
      beet = f === 'beet'
    const base = at(origin, up, carrot ? 0.021 : 0.068)
    if (!i)
      fruit(
        at(origin, up, carrot ? -0.044 : -0.05),
        up,
        carrot ? 0.045 : 0.143,
        carrot ? 0.078 : 0.137,
        produce,
        'root',
      )
    if (carrot) {
      const tip = at(base, d, t * w * 0.96, (0.91 - 0.39 * t * t) * vary(0.2))
      const path = stem(base, tip, 0.008, 0.001, green, 0.12, up)
      for (let j = 0; j < 8; j++) {
        const root = path(0.31 + (0.66 * j) / 8)
        for (const sign of [-1, 1]) {
          const side = radial(a + sign * 1.17)
          const length = 0.215 * (1 - j / 10) * vary(0.28)
          const end = at(root, side, length, 0.068)
          tube(root, end, 0.003, 0.001, green, 4)
          for (let k = 0; k < 7; k++) {
            const pt = root.clone().lerp(end, k / 7)
            for (const s of [-1, 1])
              leaf(
                pt,
                radial(a + sign * 1.17 + s * 0.81),
                0.046 * (1 - (0.48 * k) / 7),
                0.006,
                0.038,
                0.012,
                { rows: 3, cols: 2 },
              )
          }
        }
      }
      return
    }
    const node = at(base, d, w * 0.412 * t, (0.333 - 0.204 * t) * vary())
    const vein = beet ? produce : green
    stem(base, node, 0.016, 0.008, vein, 0.062)
    const l = w * (0.13 + 0.449 * t),
      h = 0.53 - 0.564 * t * t
    broad(node, d, l, beet ? 0.145 : 0.139, h, 0.128, beet ? 'beet' : 'eggplant')
    if (beet) stem(node, at(node, d, l * 0.86, h * 0.86 + 0.059), 0.008, 0.001, vein, 0.091)
    else
      for (let j = 0; j < 2; j++) {
        const u = 0.19 * j + 0.05
        const root = at(node, d, l * u, h * u + 0.51 * u * (1 - u))
        for (const sign of [-1, 1])
          broad(root, radial(a + sign * 1.26), 0.095, 0.051, 0.022, 0.037, 'eggplant')
      }
  }
  for (let i = 0; i < count; i++) {
    if (['wheat', 'barley', 'oats', 'rye', 'millet', 'sorghum', 'rice', 'maize'].includes(f))
      grain(i, f === 'maize')
    else if (f === 'sunflower') sunflower(i)
    else if (f === 'strawberry') strawberry(i)
    else if (['pumpkin', 'watermelon', 'cucumber', 'courgette'].includes(f)) vine(i)
    else if (['carrot', 'beet', 'leek', 'onion', 'cabbage', 'lettuce', 'radish'].includes(f)) rosette(i)
    else branch(i)
  }
  return count
}

export function growCrop(p, batch, rng) {
  const s = cropCover[p.species]
  const leaves = draw(cropSurfaces(batch, p), p, s, rng)
  const foliage = batch.geometry()
  const position = foliage.attributes.position
  const width = p.spread / s.spread
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i) * (p.variant === 'young' ? 0.69 : 1)
    position.setXYZ(i, position.getX(i) * width + p.lean * y, y, position.getZ(i) * width)
  }
  foliage.computeVertexNormals()
  foliage.computeBoundingSphere()
  return { foliage, leaves }
}

export function paintCrop(out, p, s, rng, views) {
  const batch = projectedAtlas(out, p, s.spread, views)
  draw(cropSurfaces(batch, { height: 1 }), p, s, rng)
}

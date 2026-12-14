import { polar, shift, shade, mix, colour, pi, tau, turn, up, clamp } from './brush.js'
const { sin, cos, sqrt, abs } = Math
const notch = (t, n) => 1 - 0.14 * (0.5 + 0.5 * sin(n * tau * t)) ** 2

// Build the fruit around its attachment point. Keep the core at every LOD,
// even when the smaller drupelets, seeds and spent flowers drop away.
function fruit(b, at, r, f) {
  const { bead, blade, accent, base, phase, rng, close } = b
  const c = mix(accent, colour('#ced475'), rng() ** 6 * 0.75)
  const raised = f === 'cloudberry',
    strawberry = f === 'woodberry'
  const compound = raised || f === 'raspberry' || f === 'blackberry'
  const h = r * (strawberry ? 1.21 : f === 'blackberry' ? 1.29 : raised ? 0.81 : 1.04)
  const dir = raised ? 1 : -1
  const centre = shift(at, up, h * dir)
  const shape = (z) => (strawberry ? 0.95 + 0.39 * z : compound ? 0.92 - 0.12 * dir * z : 1)
  const stripe = f === 'gooseberry'
  bead(centre, r * (compound ? 0.86 : 1), h, c, {
    cols: stripe ? (close ? 48 : 24) : close ? 14 : 9,
    rows: close ? 9 : 6,
    shape,
    paint: (t, a) => shade(c, (0.58 + 0.6 * t) * (stripe ? 1 + 0.36 * cos(a * 12) : 1)),
  })
  for (let j = 0; j < (compound ? (raised ? 14 : 30) : strawberry ? 37 : 0); j++) {
    const z = ((j + 0.5) * 2) / (raised ? 14 : strawberry ? 37 : 30) - 1
    const a = j * turn + phase
    const point = shift(
      centre,
      polar(a),
      r * sqrt(1 - z * z) * shape(z) * (compound ? 0.78 : 1),
    ).addScaledVector(up, h * z)
    const diameter = r * (raised ? 0.466 : strawberry ? 0.058 : 0.34)
    bead(
      point,
      diameter,
      diameter * (strawberry ? 1.38 : 1.08),
      strawberry ? colour('#efc271') : b.varied(c, 0.64),
      {
        cols: close ? 7 : 5,
        rows: close ? 5 : 3,
        fine: true,
      },
    )
  }
  if (strawberry || compound)
    for (let j = 0; j < 5; j++) {
      blade(at, (j * tau) / 5 + phase, 0.81 * r, dir * r * 0.32, 0.225 * r, base, {
        rows: 4,
        cols: 2,
        minRows: 2,
        arch: r * 0.19,
      })
    }
  else
    bead(shift(centre, up, -h), r * 0.17, r * 0.12, colour('#593328'), { rows: 3, cols: 5, fine: true })
}

export function berries(b) {
  const {
    sweep,
    stem,
    blade,
    base,
    phase,
    rng,
    random,
    close,
    m: { form: f, count, width: w },
  } = b
  const cane = f === 'blackberry' || f === 'raspberry',
    low = f === 'woodberry' || f === 'cloudberry'
  const currant = f === 'redcurrant' || f === 'blackcurrant',
    cranberry = f === 'cranberry'
  const wood = mix(base, colour('#7c4932'), low ? 0.18 : 0.8)
  for (let i = 0; i < count; i++) {
    const a = phase + i * turn,
      q = sqrt((i + 0.2) / count),
      h = 0.71 + rng() * 0.36
    const path = (t) =>
      polar(
        a + 0.19 * sin(t * 4 + i),
        cranberry
          ? 0.14 + 1.66 * t
          : low
            ? q * (0.49 + 0.68 * t)
            : 0.093 * q + q * t ** 1.37 * (f === 'blackberry' ? 1.33 : 0.78),
        cranberry
          ? 0.064 + 0.104 * sin(t * pi) + 0.036 * sin(i + t * 12)
          : h * t * (1 - (cane ? q ** 2 * t * (f === 'blackberry' ? 0.88 : 0.53) : 0.22 * q)),
      )
    sweep(path, (t) => (low ? 0.021 : cranberry ? 0.012 : 0.013) * (1 - 0.58 * t), wood, {
      rows: close ? 17 : 11,
      cols: 6,
      minRows: 5,
    })
    const n = low ? 1 : cranberry ? 16 : cane ? 10 : 8
    for (let j = 0; j < n; j++) {
      const t = low ? 1 : 0.085 + (0.89 * (j + 0.4)) / n,
        dir = a + turn * j + i * 0.74,
        from = path(t)
      const pt = shift(from, polar(dir), low ? 0.046 : cranberry ? 0.017 : w * 0.83).addScaledVector(
        up,
        0.033,
      )
      stem(from, pt, 0.0048, 0.0036, base)
      const three = cane || f === 'woodberry'
      for (let k = three ? -1 : 0; k <= (three ? 1 : 0); k++) {
        const lobed = currant || f === 'gooseberry' || f === 'cloudberry'
        const size =
          w * (cane ? 0.76 : cranberry ? 1.41 : 1) * (1 - 0.15 * abs(k)) * (0.81 + 0.33 * rng())
        blade(
          pt,
          dir + k * 1.11,
          size * (lobed ? 2.03 : cranberry ? 3.3 : 2.45),
          size * (0.42 + 0.96 * random()),
          size,
          base,
          {
            power: lobed ? 0.49 : 0.68,
            flare: f === 'woodberry' ? 0.64 : 0,
            fold: 0.21,
            twist: random() * 0.46,
            rows: close ? 18 : 10,
            cols: close ? 6 : 4,
            ripple: cranberry ? 0 : 0.06,
            arch: 0.44 * size,
            edge: (t, x) =>
              cranberry
                ? 1
                : lobed
                  ? (1 + 0.21 * sin(t * 5 * pi + 0.7)) * (1 + 0.18 * abs(x)) * notch(t, 7)
                  : notch(t, 9),
          },
        )
      }
      if ((f === 'blackberry' || f === 'gooseberry') && j > 0)
        stem(
          from,
          shift(from, polar(dir + pi), 0.028).addScaledVector(up, -0.019),
          0.007,
          0.0004,
          wood,
          { fine: true },
        )
      if (low || j < 2 || (!cranberry && j % 3 !== 0) || (cranberry && j % 5 !== 0)) continue
      const tip = shift(
        from,
        polar(dir + 1.8),
        cranberry ? 0.124 : cane ? 0.281 : 0.189,
      ).addScaledVector(up, cranberry ? 0.115 : -0.047)
      stem(from, tip, 0.0044, 0.0027, base)
      if (currant) {
        const many = f === 'redcurrant' ? 9 : 6
        const end = shift(tip, up, -0.026 * many)
        stem(tip, end, 0.003, 0.0015, base)
        for (let k = 0; k < many; k++) {
          const root = mix(tip, end, k / many),
            at = shift(root, polar(k * turn), 0.033)
          stem(root, at, 0.0022, 0.0015, base)
          fruit(b, at, 0.03 - 0.00076 * k, f)
        }
      } else fruit(b, tip, cranberry ? 0.077 : cane ? 0.058 : 0.042, f)
    }
    if (low) {
      if (f === 'cloudberry') {
        const node = path(0.43)
        blade(node, a - 1.09, 0.39, 0.2, 0.205, base, {
          power: 0.49,
          rows: 14,
          edge: (t) => 1 + 0.238 * sin(t * 5 * pi + 0.7),
          fold: 0.28,
        })
      }
      const from = path(0.57),
        tip = shift(from, polar(a + 0.87), 0.365).addScaledVector(up, f === 'cloudberry' ? 0.398 : 0.056)
      stem(from, tip, 0.016, 0.009, base)
      if (i % 4 === 1) b.bloom(tip, 0.156, colour('#fff7dd'), 5, 1, 0.18)
      else fruit(b, tip, f === 'cloudberry' ? 0.134 : 0.127, f)
    }
  }
}

// Lace-like umbels and globe heads use separate spokes with tiny flowers.
function head(b, at, r, ball, n) {
  for (let k = 0; k < n; k++) {
    const y = ball ? 1 - (1.82 * k) / n : 0.51 - (0.21 * k) / n
    const d = polar(k * turn, ball ? sqrt(1 - y * y) : sqrt((k + 1) / n), y)
    const pt = shift(at, d, r)
    b.stem(at, pt, 0.021 * r, 0.009 * r, b.base, { cols: 4, fine: ball && k % 3 === 1 })
    if (ball) {
      b.bead(pt, r * 0.154, r * 0.305, b.varied(b.accent), {
        axis: d,
        rows: 4,
        cols: b.close ? 7 : 5,
        shape: (z) => 1 + 0.28 * z,
        fine: k % 3 === 1,
      })
    } else
      for (let j = 0; j < 6; j++) {
        const bud = shift(pt, polar(j * turn), 0.036 * r * sqrt(j)).addScaledVector(up, r * 0.049)
        b.bead(bud, 0.048 * r, 0.054 * r, b.varied(b.accent), { rows: 3, cols: 4, fine: j > 2 })
      }
  }
}
export function kitchen(b) {
  const {
    sweep,
    stem,
    blade,
    bead,
    base,
    accent,
    rng,
    random,
    phase,
    close,
    m: { form: f, width: w, count },
  } = b
  const dill = f === 'dill',
    thyme = f === 'thyme',
    chives = f === 'chives'
  const parsley = f === 'parsley' || f === 'coriander'
  for (let i = 0; i < count; i++) {
    const a = phase + i * turn,
      q = sqrt((i + 0.1) / count)
    const h = (1 - q * (thyme ? 0.57 : 0.38)) * (0.79 + 0.36 * rng())
    const reach = q * (thyme ? 0.98 : chives ? 0.52 : parsley ? 0.624 : dill ? 0.26 : 0.5)
    const path = (t) =>
      polar(
        a + 0.16 * sin(t * 5 + i),
        reach * (0.19 + 0.81 * t ** 1.56),
        h * t * (chives ? 1 - 0.42 * q * t : 1),
      )
    const girth = chives ? w : parsley ? 0.009 : thyme ? 0.006 : 0.012
    sweep(
      path,
      (t) => girth * (1 - (chives ? 0.995 * t ** 7 : 0.7 * t)),
      thyme ? colour('#8b663f') : b.varied(base),
      { rows: close ? 12 : 8, cols: chives ? 6 : 5, minRows: 3 },
    )
    const tip = path(1)
    if (parsley && (f === 'parsley' || i % 2 === 1)) {
      blade(tip, a, 2.14 * w, 0.89 * w, w, base, {
        power: 0.53,
        edge: (t) => 0.68 + 0.27 * cos(t * 6 * pi - 1.61),
        fold: 0.38,
        rows: 14,
      })
    }
    if (chives) {
      if (i % 9 === 0) head(b, tip, 0.057, true, 53)
      continue
    }
    if (dill || (f === 'coriander' && i % 2 === 0))
      head(b, tip, dill ? 0.176 : 0.102, false, dill ? 20 : 11)
    if (dill || parsley) {
      for (let j = 0; j < (dill ? 6 : 3); j++) {
        const from = path(0.29 + 0.214 * j * (dill ? 0.56 : 1)),
          dir = a + turn * j
        const length = dill ? 0.247 : 0.158,
          end = shift(from, polar(dir), length).addScaledVector(up, length * 0.61)
        stem(from, end, 0.006, 0.0024, base)
        if (dill) {
          for (let side of [-1, 1])
            for (let k = 0; k < 9; k++) {
              const node = mix(from, end, (k + 1) / 10),
                d = dir + side * (0.92 - k * 0.04)
              blade(node, d, 0.133 - 0.006 * k, 0.065, w, base, {
                arch: 0.014,
                rows: 4,
                cols: 2,
                minRows: 2,
                twist: side * 0.63,
              })
            }
        } else
          for (let k = -1; k <= 1; k++) {
            const size = w * (1 - 0.181 * abs(k))
            blade(end, dir + k * 1.31, 2.22 * size, 0.49 * size, size, base, {
              rows: close ? 21 : 14,
              cols: 4,
              edge: (t) => (0.67 + 0.39 * cos(t * 6 * pi - 1.47)) * notch(t, 8),
              power: 0.57,
              fold: 0.36,
              ripple: 0.114,
              twist: random() * 0.61,
              flare: 0.51,
            })
          }
      }
      continue
    }
    const mint = f === 'mint',
      sage = f === 'sage',
      spikes = (mint || sage || thyme) && i % 3 !== 2
    const pairs = thyme ? 10 : mint ? 8 : 6
    for (let j = 0; j < pairs; j++) {
      const t = (j + 0.89) / (pairs + Number(spikes) * 2),
        size = w * (0.63 + 0.54 * sin(t * pi))
      for (const side of [0, pi]) {
        const dir = a + side + (pi * j) / 2
        blade(
          path(t),
          dir,
          size * (sage ? 4.12 : thyme ? 2.53 : 2.92),
          size * (1.13 - t + random() * 0.59),
          size,
          base,
          {
            power: sage ? 0.44 : 0.72,
            flare: sage ? 0.45 : mint ? -0.69 : 0,
            rows: close ? 18 : 12,
            cols: 6,
            arch: size * (sage ? 0.49 : 0.95),
            fold: mint ? 0.29 : -0.19,
            edge: (t) => (mint ? notch(t, 8) : 1),
            twist: random() * 0.37,
            ripple: mint ? 0.078 : sage ? 0.049 : 0.033,
            paint: (t, x, c) => mix(c, shade(base, 1.63), clamp(0.21 - 0.54 * abs(x))),
          },
        )
      }
    }
    if (spikes)
      for (let j = 0; j < (thyme ? 9 : 29); j++) {
        const t = 1 - (thyme ? 0.006 : 0.0065) * j,
          d = polar(a + j * turn, 0.86, 0.51)
        const size = sage ? 0.016 : thyme ? 0.014 : 0.01
        bead(shift(path(t), d, size * 0.79), size, size * (sage ? 2 : 1.26), b.varied(accent), {
          axis: d,
          rows: 4,
          cols: 5,
          shape: (z) => 1 + 0.37 * z,
        })
      }
  }
}

import { up, polar, shift, mix, turn, pi, tau } from './brush.js'
const { sin, cos, abs, sqrt, max } = Math

// Successive forks on the two sides of the stem are offset in height and
// azimuth so the silhouette remains branched from more than one direction.
export function tuft(b, root, a, len, r, depth, lean, tint, fine = false) {
  const bend = b.random() * 0.43
  const path = (t) =>
    shift(root, polar(a + bend * t), lean * len * t).addScaledVector(
      up,
      len * t * (1 + 0.08 * sin(t * pi)),
    )
  const end = path(1)
  b.sweep(path, (t) => r * (1 - (depth ? 0.38 : 0.95 * t * t) * t), tint, {
    rows: b.close ? 6 : 4,
    cols: b.close ? 7 : 5,
    minRows: 2,
    tile: 3,
    fine,
    paint: (t) => mix(tint, b.accent, t * (depth ? 0.28 : 0.93)),
  })
  if (depth) {
    const n = depth === 2 ? 3 : 2
    for (let i = 0; i < n; i++) {
      const angle = a + turn * i + 0.57 * b.random()
      tuft(
        b,
        i === 0 ? end : path(0.74 + 0.15 * b.rng()),
        angle,
        len * (0.51 + 0.34 * b.rng()),
        r * 0.68,
        depth - 1,
        0.41 + 0.52 * b.rng(),
        mix(tint, b.accent, 0.28),
        depth === 1 && i === 1,
      )
    }
  }
}

function rosette(b, foot, a, r, shield) {
  const { base, accent, blade, bead, random, rng, close } = b
  const n = shield ? 20 : 4
  for (let j = 0; j < n; j++) {
    const d = a + (shield ? j * turn : (j - 1.5) * 0.74)
    const size = r * (1 + 0.18 * random()) * (shield ? 1 - (0.64 * j) / n : 1.52)
    blade(
      foot,
      d,
      size,
      size * (shield ? 0.072 + j * 0.004 : 0.16),
      size * (shield ? 0.259 : 0.44),
      base,
      {
        power: 0.55,
        fold: 0.13,
        ripple: 0.148,
        flare: 0.63,
        twist: 0.31 * random(),
        arch: size * 0.091,
        tile: 3,
        rows: close ? 21 : 14,
        cols: close ? 10 : 6,
        minRows: 4,
        edge: (t, x) => 1 + 0.185 * sin(7 * pi * t + 2 * x) + 0.093 * cos(14 * pi * t),
        paint: (t, x, c) => mix(c, accent, 0.123 + 0.72 * abs(x) ** 3 + 0.08 * cos(14 * x + t * 13)),
      },
    )
  }
  if (shield)
    for (let j = 0; j < 13; j++) {
      const pt = shift(foot, polar(a + j * turn), sqrt(j / 13) * 0.47 * r).addScaledVector(up, r * 0.117)
      const radius = r * (0.048 + 0.061 * rng())
      bead(pt, radius, radius * 0.55, base, {
        shape: (z) => 1 + 0.61 * z,
        paint: (t) => mix(base, accent, max(0, 1 - abs(t - 0.636) * 5)),
      })
    }
}

export function carpets(b) {
  const {
    sweep,
    blade,
    stem,
    bead,
    patch,
    phase,
    base,
    accent,
    random,
    rng,
    close,
    m: { form: f, width: w, count },
  } = b
  const liver = f === 'marchantia',
    silver = f === 'bryum',
    spore = f === 'soldiers',
    feather = f === 'feather'
  const lobe = f === 'lungwort',
    shield = f === 'shield'
  for (let i = 0; i < count; i++) {
    const a = i * turn + phase,
      q = sqrt(i / count)
    const r = w * (1 + 0.24 * random())
    const foot = polar(
      a,
      q * (shield ? 1.1 : feather ? 0.579 : lobe ? 0.937 : f === 'reindeer' ? 0.72 : 1.01),
    )
    const h = (1 - 0.25 * q) * (0.68 + 0.32 * rng())
    const tint = b.varied(base, 0.59)
    if (f === 'reindeer') {
      tuft(b, foot, a, h * 0.392, 0.05, 4, q * 0.66, tint)
      tuft(b, foot, a + 2, h * 0.239, 0.041, 3, 0.94, tint)
    } else if (shield || lobe) {
      rosette(b, foot, a, r * (lobe ? 2.5 : 1), shield)
    } else if (liver) {
      for (let j = -1; j <= 1; j++) {
        blade(foot, a + j * 1.17, r * 2.7, 0.056, r * 0.86, tint, {
          power: 0.42,
          ripple: 0.13,
          flare: 0.69,
          arch: 0.07,
          fold: 0.26,
          rows: close ? 18 : 11,
          edge: (t) => 1 + 0.21 * sin(6 * pi * t),
          paint: (t, x, c) => mix(c, accent, 0.49 * max(0, 1 - 4 * abs(x))),
        })
      }
      if (i % 3 === 0) {
        const top = shift(foot, polar(a), 0.18).addScaledVector(up, h)
        stem(foot, top, 0.021, 0.014, accent)
        patch(
          7,
          close ? 64 : 40,
          1,
          (u, t) => {
            const d = u * tau,
              l = (0.012 + t) * (0.56 + 0.44 * cos(4 * d) ** 4)
            return [
              shift(top, polar(d), 0.249 * l).addScaledVector(up, -0.126 * l ** 2),
              mix(accent, tint, t * 0.78),
            ]
          },
          { wrap: true, minRows: 3, minCols: 16 },
        )
      }
    } else if (feather) {
      for (let j = 0; j < 9; j++)
        blade(foot, a + j * turn, 0.55, 0.267, 0.118, tint, {
          rows: 5,
          cols: 2,
          edge: (t) => 0.74 + 0.26 * sin(t * 7 * pi),
        })
      const path = (t) =>
        shift(foot, polar(a + 0.33 * sin(3 * t + i)), 1.65 * t).addScaledVector(
          up,
          h * (t + 0.25 * sin(t * pi)),
        )
      sweep(path, (t) => 0.024 * (1 - 0.9 * t), tint, { rows: 11, cols: 5 })
      for (let j = 0; j < 29; j++) {
        const t = (j + 0.8) / 30,
          size = 0.36 * (1 - t * t)
        blade(
          path(t),
          a + (j % 2 ? 1 : -1) * 1.06,
          size,
          0.071,
          0.064 * (1 - 0.62 * t),
          mix(tint, accent, 0.23 + 0.59 * t),
          {
            rows: close ? 15 : 9,
            cols: 2,
            minRows: 3,
            edge: (v) => 0.64 + 0.37 * sin(9 * pi * v),
            fold: 0.51,
            arch: size * 0.29,
          },
        )
      }
    } else if (spore) {
      const path = (t) =>
        shift(foot, polar(a), t * (0.087 + 0.07 * sin(t * 4 + i))).addScaledVector(up, t * h)
      sweep(path, (t) => r * (0.76 - 0.26 * sin(t * pi) + 0.41 * t ** 6), tint, { rows: 9, cols: 8 })
      for (let j = 0; j < 5; j++) {
        const pt = shift(path(1), polar(a + j * turn), r * 0.79)
        bead(pt, r * 0.594, r * (0.43 + 0.31 * rng()), accent, { rows: 4, cols: 7 })
      }
      for (let j = 0; j < 9; j++)
        blade(path(0.15 * rng()), a + j * turn, 0.256, 0.118, 0.065, tint, {
          fold: 0.52,
          rows: 5,
          cols: 2,
        })
    } else {
      // A shaded cushion unites the tufts. The exposed tips catch the light.
      const height = h * (silver ? 0.475 : 0.71)
      const top = shift(foot, up, height)
      bead(shift(foot, up, height * 0.48), r * (silver ? 1.49 : 1.27), height * 0.56, tint, {
        rows: 7,
        cols: 9,
        shape: (z) => 1 + 0.12 * z,
      })
      if (!silver)
        for (let j = 0; j < 7; j++) {
          const end = shift(top, polar(a + j * turn), r * 1.43).addScaledVector(up, -r * 0.86)
          stem(top, end, 0.041, 0.031, tint)
          for (let k = 0; k < 5; k++) {
            const pt = mix(top, end, (k + 1) / 5)
            bead(pt, 0.061, 0.089, b.varied(mix(tint, accent, 0.57)), {
              rows: 3,
              cols: 5,
              fine: k % 2 === 0,
            })
          }
        }
      for (let j = 0; j < (silver ? 18 : 13); j++) {
        const t = j / 18
        blade(
          shift(top, up, (t - 0.76) * r),
          j * turn + a,
          r * (1.58 - t),
          r * (0.34 + t),
          r * 0.39,
          mix(tint, accent, 0.26 + t * 0.71),
          {
            fold: 0.56,
            rows: 5,
            cols: 2,
            minRows: 2,
            arch: 0.051,
          },
        )
      }
      if (silver && i % 5 === 0) {
        const end = shift(top, polar(a), 0.143).addScaledVector(up, h * 0.79)
        stem(top, end, 0.012, 0.006, tint)
        bead(end, 0.043, 0.091, accent, { axis: polar(a, 0.41, 0.912).normalize() })
      }
    }
  }
}

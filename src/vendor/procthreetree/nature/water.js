import { origin, up, polar, shift, shade, mix, colour, turn, pi, tau, clamp } from './brush.js'
import { tropical } from './canopy.js'
const { sqrt, sin, cos, max, abs } = Math
export function water(b) {
  const {
    patch,
    sweep,
    stem,
    bead,
    blade,
    bloom,
    phase,
    base,
    accent,
    close,
    rng,
    random,
    varied,
    m: { form: f, count, width: w },
  } = b
  if (f === 'waterLettuce') return tropical(b)
  const starLily = f === 'nouchali',
    whiteLily = f === 'whiteLotus'
  if (starLily || whiteLily || f === 'lily' || f === 'lotus' || f === 'duckweed') {
    const floating = f !== 'lotus',
      tiny = f === 'duckweed'
    for (let i = 0; i < count; i++) {
      const a = i * turn + phase,
        r = w * (0.78 + 0.29 * rng()),
        center = polar(
          a,
          sqrt(i) * w * (tiny ? 1.21 : starLily || whiteLily ? 1.17 : 1.44),
          floating ? 0.024 * rng() : 0.29 + 0.43 * rng(),
        )
      const c = varied(base)
      if (!floating) stem(shift(center, up, -center.y), center, 0.008, 0.006, base)
      patch(
        tiny ? 4 : close ? 19 : 10,
        tiny ? 12 : whiteLily ? 72 : close ? 48 : 24,
        1,
        (u, t) => {
          const theta = (tiny || !floating ? tau : tau - 0.365) * u + a
          const pt = shift(
            center,
            polar(theta),
            r *
              (0.006 + 0.994 * t) *
              (1 + 0.033 * sin(8 * theta) + (whiteLily ? 0.033 * sin(19 * theta) : 0)),
          )
          pt.y +=
            r *
            ((floating ? 0.073 : 0.34) * t ** 2 + (0.03 * sin(7 * theta) + 0.023 * sin(theta * 3)) * t)
          return [pt, shade(c, 0.87 + 0.23 * t + 0.09 * cos(18 * (theta - a)))]
        },
        { wrap: tiny || !floating, minCols: tiny ? 5 : whiteLily || starLily ? 24 : 12, minRows: 3 },
      )
      if (tiny) bead(shift(center, polar(a), r * 0.78), r * 0.62, r * 0.12, accent, { rows: 3, cols: 6 })
    }
    if (!tiny) {
      const at = shift(origin, up, starLily ? 0.316 : whiteLily ? 0.114 : floating ? 0.18 : 0.86)
      stem(origin, at, w * 0.049, w * 0.026, base)
      bloom(at, w * 0.72, accent, 13, 3, 0.64, {
        point: starLily ? 1.17 : whiteLily ? 0.64 : floating ? 0.84 : 0.57,
        flutter: starLily || whiteLily || b.m.name === 'Nymphaea amazonum',
      })
      bead(shift(at, up, 0.24 * w), 0.132 * w, 0.159 * w, colour('#f9c631'))
    }
    return
  }
  for (let i = 0; i < count; i++) {
    const a = phase + i * turn,
      l = 0.66 + 0.34 * rng(),
      foot = polar(a, sqrt(i / count) * (f === 'kelp' ? 0.092 : 0.31))
    const path = (t) =>
      shift(foot, up, l * t)
        .addScaledVector(polar(a), 0.21 * t * t)
        .addScaledVector(polar(phase), 0.063 * sin(t * 7 + i) * t)
    if (f === 'lettuce' || f === 'eelgrass') {
      blade(foot, a, 0.28, l, w, base, {
        mid: path,
        twist: random() * 2.74,
        fold: 0.26,
        ripple: f === 'lettuce' ? 0.51 : 0.1,
        rows: close ? 24 : 16,
        cols: f === 'lettuce' ? 10 : 2,
        power: 0.32,
        flare: f === 'lettuce' ? 1.06 : 0,
        minRows: 5,
      })
    } else if (f === 'kelp' || f === 'hornwort') {
      const kelp = f === 'kelp'
      sweep(path, 0.004, base, { rows: 19, minRows: 5 })
      for (let j = 1; j <= 22; j++) {
        const tip = path(j / 22)
        if (kelp) bead(tip, 0.011, 0.023, accent, { cols: 6, rows: 4 })
        for (let k = 0; k < (kelp ? 1 : 6); k++) {
          blade(
            tip,
            a + j * turn + (k * tau) / 6,
            kelp ? 0.16 : 0.081,
            kelp ? 0.1 * random() : 0.043,
            kelp ? w : 0.006,
            varied(base),
            {
              cols: kelp ? 4 : 2,
              rows: kelp ? 11 : 4,
              ripple: 0.341,
              twist: random(),
              arch: kelp ? 0.068 : 0.021,
              fine: !kelp && k % 2 === 0,
            },
          )
        }
      }
    } else if (f === 'wrack') {
      function branch(pt, dir, h, k) {
        const end = blade(pt, dir, h * 0.51, h, w, base, {
          power: 0.27,
          twist: random() * 0.62,
          ripple: 0.19,
        })
        if (k) for (const sign of [-1, 1]) branch(end, dir + sign * 0.88, h * 0.81, k - 1)
        if (k === 1)
          for (const sign of [-1, 1])
            bead(shift(end, polar(dir + (sign * pi) / 2), 0.025), 0.029, 0.043, accent, { cols: 6 })
      }
      branch(foot, a, l * 0.38, 3)
    } else if (f === 'hyacinth') {
      const end = polar(a, 0.48, 0.38 + 0.19 * rng())
      stem(origin, end, 0.049, 0.025, base)
      bead(mix(origin, end, 0.49), 0.079, 0.137, base, { axis: end.clone().normalize() })
      blade(end, a, 0.166, 0.172, 0.147, base, { fold: 0.44, power: 0.44 })
      if (i < 2) {
        const top = polar(a, 0.13, 0.98)
        stem(origin, top, 0.017, 0.009, base)
        for (let k = 0; k < 13; k++)
          bloom(shift(top, up, -k * 0.026), 0.086, accent, 6, 1, 0.35, {
            axis: polar(k * turn, 0.8, 0.6),
            small: true,
          })
      }
    } else {
      sweep(path, (t) => w * (0.83 - 0.4 * t), base, { rows: 9, cols: 6 })
      if (f === 'cattail') {
        stem(path(0.81), path(0.984), 0.019, 0.017, accent, { cols: 10 })
        bead(path(0.98), 0.017, 0.019, accent)
        for (let j = 0; j < 4; j++)
          blade(foot, a + j * turn, 0.33, 0.51 + 0.37 * rng(), 0.021, base, {
            power: 0.49,
            arch: 0.14,
            twist: random(),
          })
      } else
        for (let k = 0; k < 4; k++) {
          const pt = shift(path(0.91), polar(k * turn), 0.028)
          stem(path(0.88), pt, 0.002, 0.001, base)
          bead(pt, 0.011, 0.021, accent, { cols: 5, rows: 3 })
        }
    }
  }
}

export function carnivores(b) {
  const {
    blade,
    stem,
    bead,
    patch,
    sweep,
    phase,
    base,
    accent,
    rng,
    random,
    close,
    varied,
    m: { form: f, count, width: w },
  } = b
  for (let i = 0; i < count; i++) {
    const a = phase + i * turn,
      d = polar(a),
      side = polar(a + pi / 2),
      l = 0.65 + 0.35 * rng()
    if (f === 'pitcher') {
      const path = (t) => polar(a, (0.05 + (0.33 * i) / count) * t, l * t)
      const radius = (t) => w * (0.22 + 0.62 * t + 0.22 * t ** 14)
      sweep(path, radius, base, {
        rows: 18,
        cols: close ? 24 : 12,
        minRows: 6,
        minCols: 7,
        paint: (t, q) =>
          mix(base, accent, 0.51 * max(0, sin(q * 13 + sin(33 * t))) ** 8 * t + 0.31 * t ** 9),
      })
      sweep(
        (t) => path(0.79 + 0.21 * t),
        (t) => 0.89 * radius(0.79 + 0.21 * t),
        shade(accent, 0.28),
        { rows: 6, cols: 12 },
      )
      const top = path(1)
      patch(
        7,
        18,
        2,
        (u, t) => [
          shift(top, polar(u * tau), w * (1 + 0.13 * cos(t * tau))).addScaledVector(
            up,
            w * 0.13 * sin(t * tau),
          ),
          accent,
        ],
        { wrap: true, minRows: 4, minCols: 7 },
      )
      blade(shift(top, d, -w), d, w * 1.91, w * 0.66, w * 1.19, base, {
        arch: w * 0.65,
        fold: -0.26,
        ripple: 0.12,
      })
      continue
    }
    const tip = blade(origin, d, l, l * (0.39 + 0.63 * random()), w * 0.87, base, {
      arch: 0.14,
      fold: 0.24,
    })
    if (f === 'sundew') {
      bead(tip, w * 1.28, w * 0.36, base)
      for (let j = 0; j < 35; j++) {
        const pt = shift(tip, polar(turn * j), w * sqrt(j / 35)),
          end = shift(pt, polar(turn * j), w * 0.49).addScaledVector(up, w * (0.73 + 0.29 * rng()))
        stem(pt, end, w * 0.047, w * 0.029, accent, { cols: 3, fine: j % 3 !== 0 })
        bead(end, w * 0.105, w * 0.128, colour('#f07357'), { cols: 5, rows: 3, fine: j % 3 !== 0 })
      }
    } else {
      const angle = 0.29 + rng() * 0.94
      for (const sign of [-1, 1]) {
        const edge = (u, t) =>
          shift(tip, d, w * (1.89 - 1.87 * cos(pi * u)))
            .addScaledVector(side, sign * 1.55 * w * sin(pi * u) * t * cos(angle))
            .addScaledVector(up, 1.55 * w * t * sin(pi * u) * sin(angle))
        patch(6, close ? 20 : 12, 2, (u, t) => [edge(u, t), mix(accent, base, t ** 4)], {
          minRows: 2,
          minCols: 6,
        })
        for (let j = 1; j < 14; j++) {
          const pt = edge(j / 14, 1),
            to = shift(pt, up, w * 0.55).addScaledVector(side, -sign * w * 0.21 * sin(angle))
          stem(pt, to, w * 0.048, w * 0.001, base, { cols: 3, fine: j % 2 === 0 })
        }
      }
    }
  }
}

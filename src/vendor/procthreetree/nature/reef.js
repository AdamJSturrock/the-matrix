import { coralChannels } from './coral-pattern.js'
import { v, up, polar, shift, shade, mix, turn, pi, tau, clamp, origin } from './brush.js'
const { sin, cos, sqrt } = Math

function chimneys(b, barrel) {
  const {
    patch,
    bead,
    base,
    accent,
    phase,
    rng,
    close,
    m: { width: w, count },
  } = b
  for (let i = 0; i < count; i++) {
    const a = phase + i * turn,
      q = sqrt(i / count),
      r = w * (0.83 + 0.24 * rng())
    const root = polar(a, r * sqrt(i) * 1.41)
    const h = (1 - 0.35 * q) * (0.68 + 0.32 * rng())
    const lean = polar(a, q * h * 0.47, h)
    const lip = barrel ? 0.083 : 0.139
    const point = (t, u, inner) => {
      const theta = u * tau
      const ripple = barrel
        ? 0.12 * cos(17 * theta + 2 * t) + 0.041 * sin(39 * theta + t)
        : 0.028 * cos(7 * theta + 2 * t)
      const k = t * (1 + 0.027 * cos(theta * 3 + i) + 0.013 * sin(theta * 5 + phase))
      const width = r * (barrel ? 0.81 + 0.29 * sin(pi * t) : 0.942 + 0.13 * cos(5 * t))
      const radius = width * (1 + ripple - inner * lip * (1 + 1.18 * (1 - t)))
      return shift(root, lean, k).addScaledVector(polar(theta), radius)
    }
    const cols = barrel ? (close ? 128 : 84) : close ? 31 : 18
    for (const inside of [0, 1]) {
      patch(
        close ? 24 : 16,
        cols,
        3,
        (u, t) => {
          const vein = 0.112 * cos(tau * u * 11 + 1.64 * t) + 0.067 * sin(u * tau * 15 - t)
          const c = mix(base, accent, clamp(t ** 5 + 0.26 * t + vein))
          return [point(t, u, inside), shade(c, inside ? 0.094 + 0.52 * t ** 6 : 0.45 + 0.65 * sqrt(t))]
        },
        { wrap: true, minRows: 5, minCols: barrel ? 53 : 11 },
      )
    }
    patch(4, cols, 3, (u, t) => [point(1, u, t), shade(accent, 1 - 0.39 * t)], {
      wrap: true,
      minCols: barrel ? 53 : 11,
    })
    bead(root, r * 0.81, r * 0.071, shade(base, 0.109))
  }
}

function brain(b) {
  const {
    patch,
    phase,
    base,
    accent,
    close,
    m: { count, width },
  } = b
  const channels = coralChannels(b.p.seed, count)
  patch(
    close ? 168 : 96,
    close ? 352 : 220,
    3,
    (u, t) => {
      const a = u * tau + phase,
        lat = t * pi * 0.582
      const k = channels(u, t)
      const r =
        width * (1 + 0.061 * k + 0.072 * cos(5 * a) * sin(lat) + 0.043 * cos(9 * a + 10 * t) * sin(lat))
      const pt = polar(a, r * (sin(lat) + 0.001), (0.28 + cos(lat)) * r * 0.87)
      return [pt, shade(mix(base, accent, k), 0.73 + 0.29 * cos(lat) + 0.12 * k)]
    },
    { wrap: true, minRows: 31, minCols: 57 },
  )
}

function colony(b, table) {
  const {
    stem,
    sweep,
    phase,
    base,
    accent,
    rng,
    random,
    close,
    m: { count, width: w },
  } = b
  function branch(from, dir, len, r, level, fine = false) {
    const d = polar(rng() * tau, len * 0.111)
    const path = (t) => shift(from, dir, t * len).addScaledVector(d, sin(pi * t))
    sweep(path, (t) => r * (1 - (level ? 0.38 : 0.79 * t ** 6) * t), base, {
      rows: close ? 9 : 6,
      cols: close ? 9 : 6,
      tile: 3,
      minRows: 3,
      fine,
      paint: (t, a) =>
        shade(mix(base, accent, !level ? t ** 2 : 0.081 * t), 0.73 + 0.41 * t + 0.093 * cos(a * 5 + t)),
    })
    if (!level) return
    const many = level === 2 ? 5 : 3
    for (let j = 0; j < many; j++) {
      const at = path(j === 0 ? 1 : 0.26 + (0.66 * j) / many)
      const offset = polar(
        j * turn + dir.x * 17 + random() * 0.65,
        j === 0 ? 0.39 : 0.934,
        (table ? 1.7 : 0.48) + rng() * 0.56,
      )
      const next = shift(offset, dir, 0.46).normalize()
      branch(at, next, len * (0.36 + 0.39 * rng()), r * (0.54 + 0.18 * rng()), level - 1)
    }
  }
  if (table) stem(origin, v(0, 0.49, 0), 0.123, 0.051, shade(base, 0.59), { cols: 12 })
  for (let i = 0; i < count; i++) {
    const a = phase + turn * i,
      k = sqrt(i / count)
    if (!table) {
      const pt = polar(a, k * 0.29)
      branch(pt, polar(a, k, 0.94 + 0.27 * random()).normalize(), 0.41 + 0.25 * rng(), w, 2)
    } else {
      const foot = v(0, i * 0.024, 0)
      const tip = shift(foot, polar(a), 0.43 + 0.22 * rng()).addScaledVector(up, 0.42 + 0.12 * rng())
      stem(foot, tip, 0.089, 0.059, base, { cols: 9 })
      for (let j = 0; j < 19; j++) {
        const dir = a + turn * j,
          reach = (0.24 + 0.284 * rng()) * (0.76 + 0.21 * cos(dir - a))
        const end = shift(tip, polar(dir), reach).addScaledVector(up, 0.056)
        stem(tip, end, w * 0.86, w * 0.47, base)
        for (let s = 1; s < 7; s++)
          branch(
            mix(tip, end, s / 6),
            polar(dir, 0.31, 1),
            0.061 + 0.058 * rng(),
            w * 0.469,
            0,
            s % 2 !== 0,
          )
      }
    }
  }
}

function fan(b) {
  const {
    stem,
    base,
    accent,
    phase,
    random,
    rng,
    close,
    m: { width: w },
  } = b
  const plane = polar(-0.15 + 0.34 * sin(phase))
  const side = polar(-0.15 + 0.34 * sin(phase) + pi / 2)
  const root = v(0, 0.122, 0)
  stem(origin, root, 0.049, 0.033, base)
  let last = [root]
  for (let j = 1; j <= 21; j++) {
    const next = [],
      n = j * 3 + 1
    for (let i = 0; i < n; i++) {
      const u = (i + 0.21 * random()) / (n - 1),
        a = (u - 0.5) * 2.368
      const h =
        ((j + 0.38 * random()) / 21) * (0.975 + 0.063 * sin(17 * u + phase) + 0.057 * cos(23 * u))
      const pt = shift(root, plane, sin(a) * h * 0.773)
        .addScaledVector(up, h * cos(a))
        .addScaledVector(side, h * 0.081 * sin(11 * u + 3 * h))
      const tint = mix(base, accent, 0.72 * h * h + 0.19 * rng())
      const prev = last[Math.round(clamp(u) * (last.length - 1))]
      const rad = w * (0.17 + 0.37 * (1 - h) ** 4)
      const width = i % 7 === 0 ? 1.26 * rad : rad
      stem(prev, pt, width, width * 0.87, tint, { cols: close ? 7 : 4 })
      if (i > 0 && rng() > 0.31)
        stem(next.at(-1), pt, rad * 0.63, rad * 0.54, tint, { cols: 4, fine: (i + j) % 3 === 0 })
      if (j === 21) stem(pt, shift(pt, up, 0.027 + 0.056 * rng()), rad, rad * 0.11, accent, { cols: 5 })
      next.push(pt)
    }
    last = next
  }
}

export function reef(b) {
  const {
    patch,
    bead,
    phase,
    base,
    accent,
    rng,
    random,
    close,
    m: { form: f, width: w, count },
  } = b
  if (f === 'brain') return brain(b)
  if (f === 'fan') return fan(b)
  if (f === 'tube' || f === 'barrelSponge') return chimneys(b, f === 'barrelSponge')
  if (f === 'staghorn' || f === 'table') return colony(b, f === 'table')
  for (let i = 0; i < count; i++) {
    const a = phase + turn * i,
      k = sqrt(i / count),
      r = w * (0.91 + 0.25 * rng())
    if (f === 'bubble') {
      const centre = polar(a, k * 0.467, 0.321 * (1 - k * k) + 0.148)
      bead(centre, r * 1.15, 0.19, base)
      for (let j = 0; j < 42; j++) {
        const y = 1 - j / 42,
          d = polar(j * turn, sqrt(1 - y * y), y)
        const pt = shift(centre, d, r * 1.14)
        bead(pt, r * 0.37, r * (0.72 + 0.25 * random()), mix(base, accent, 0.54 + 0.42 * rng()), {
          axis: d,
          rows: close ? 9 : 6,
          cols: close ? 13 : 8,
          tile: 3,
        })
      }
    } else {
      const root = polar(a, k * 0.287, k * 0.07)
      patch(
        close ? 21 : 14,
        close ? 48 : 29,
        3,
        (u, t) => {
          const d = a + (u - 0.5) * 2.136,
            ripple = 0.131 * sin(21 * u + i) + 0.062 * sin(45 * u + 3 * t)
          const dist = r * (0.031 + t * (0.34 + 0.799 * k) + t * ripple)
          const y = r * (1.33 - k * 0.91 + ripple) * t * t + 0.127 * t
          return [
            shift(root, polar(d), dist).addScaledVector(up, y),
            shade(mix(base, accent, t ** 7), 0.57 + 0.43 * t),
          ]
        },
        { minRows: 5, minCols: 8 },
      )
    }
  }
}

import { v, up, polar, shift, mix, shade, turn, pi, tau, clamp } from './brush.js'
const { sin, cos, abs, sqrt, pow, max } = Math

function valves(b, foot, angle, size) {
  const {
    patch,
    base,
    accent,
    close,
    rng,
    random,
    m: { form: f },
  } = b
  const fan = f === 'scallop',
    mussel = f === 'mussel'
  const length = size * (fan ? 1.7 : mussel ? 3.45 : 1.84)
  const ribs = fan ? 15 : mussel ? 2 : 21
  const rise = mussel ? 0.32 + 0.64 * rng() : 0.076
  const forward = polar(angle, cos(rise), sin(rise)),
    side = polar(angle + pi / 2)
  const normal = side.clone().cross(forward)
  const tint = b.varied(base, 0.58),
    phase = rng() * tau
  const flip = fan && random() < -0.36
  for (const sign of fan ? [1] : [1, -1]) {
    patch(
      close ? 32 : 18,
      close ? 84 : 48,
      3,
      (u, t) => {
        const x = 2 * u - 1,
          rib = 0.5 + 0.5 * cos(u * tau * ribs),
          edge = abs(x)
        const ripple = (mussel ? 0.014 : 0.066) * (rib - 0.5)
        const span = t ** (fan ? 0.86 : 0.55)
        const breadth = fan ? 0.67 : mussel ? 0.262 : 0.594
        const y = fan
          ? 0.31 * span * (1 - x * x) * (0.42 + 0.58 * cos(t * 2.1))
          : 0.206 * sqrt(max(0, sin(t * pi))) * (1 - x * x)
        const w = fan
          ? span * (1.21 - 0.23 * t) + 0.2 * max(0, 1 - 6 * t)
          : pow(0.001 + sin(pi * t), 0.43) * (0.56 + t * 0.52)
        const z = t * (1 - (fan ? 0.36 : 0.097) * edge * edge + ripple * 0.51)
        const at = shift(foot, forward, length * z).addScaledVector(side, length * breadth * x * w)
        at.addScaledVector(
          normal,
          length * (sign * (y + w * ripple) * (flip ? -1 : 1) + (fan ? 0.044 : 0.164)),
        )
        const bands = sin(79 * t + 1.4 * sin(7 * u) + phase)
        const colour = mix(
          tint,
          accent,
          clamp(0.12 + 0.31 * rib + 0.13 * bands + 0.44 * t ** 7 + 0.08 * cos(u * 24)),
        )
        return [at, shade(colour, (0.62 + 0.54 * t) * (mussel ? 0.87 : 1))]
      },
      { minRows: 10, minCols: 20 },
    )
  }
}

function spiral(b, foot, a, r, long) {
  const { patch, base, accent, close, phase } = b
  // Logarithmic whorls around an inclined axis. The tube remains open at
  // its last turn. A flared and darkened inner lip gives the aperture depth.
  const side = polar(a + pi / 2)
  const slope = long ? -0.219 : 0.414,
    axis = polar(a, cos(slope), sin(slope))
  const cross = side.clone().cross(axis)
  const coils = long ? 9 : 3.45
  const profile = (t, u, inner) => {
    const growth = long ? 0.092 + 0.908 * t : pow(14, t - 1)
    const theta = coils * t * tau + (long ? phase : 1.39 - 0.45 * tau)
    const out = shift(side.clone().multiplyScalar(cos(theta)), cross, sin(theta))
    const path = shift(
      foot,
      axis,
      (long ? -8.72 * (0.076 * t + 0.462 * t * t) : 1.65 * (1 - growth)) * r,
    ).addScaledVector(up, r * (long ? 0.068 : 1.04))
    const ridge = long ? 0.032 * cos(14 * theta) : 0.014 * sin(41 * theta)
    const span = (long ? 0.627 : 0.693) * r * growth * (1 + 0.16 * t ** 33 + ridge) * inner
    const rad = r * growth * (0.748 + ridge) + span * cos(u)
    return shift(path, out, rad).addScaledVector(axis, sin(u) * span * (long ? 0.89 : 1.059))
  }
  patch(
    long ? (close ? 289 : 180) : close ? 146 : 94,
    close ? 32 : 18,
    3,
    (u, t) => {
      const line = 0.5 + 0.5 * cos(tau * (6 * u + 0.12 * sin(27 * t) + 0.09 * sin(46 * t)))
      const tint = mix(
        base,
        accent,
        clamp(0.24 + 0.32 * line + 0.12 * cos(t * tau * 34) + 0.35 * t ** 26),
      )
      return [profile(t, u * tau, 1), shade(tint, 0.66 + 0.42 * t)]
    },
    { wrap: true, minRows: long ? 63 : 60, minCols: 18 },
  )
  patch(
    8,
    close ? 32 : 18,
    3,
    (u, t) => [
      profile(1 - 0.071 * t, u * tau, 1 - 0.183 * sqrt(t)),
      shade(accent, 1 - 0.947 * t ** 0.56),
    ],
    { wrap: true, minCols: 18, minRows: 6 },
  )
}

function barnacles(b, pt, r, h, seed) {
  const { patch, base, accent, close } = b
  patch(
    close ? 18 : 12,
    close ? 48 : 30,
    3,
    (u, t) => {
      const a = u * tau,
        k = sin(pi * t)
      const ridge = 0.5 + 0.5 * cos(a * 6 + seed),
        split = ridge ** 8
      const width = t < 0.5 ? 1 - 0.61 * t - 0.74 * t * t : 0.51 - 0.271 * (t - 0.5)
      const at = shift(pt, polar(a), r * width * (1 - 0.17 * split + 0.073 * cos(a * 19)))
      at.y += h * (k * (1 - 0.259 * split) + 0.099 * sin(5 * a + seed) * k)
      return [
        at,
        shade(mix(base, accent, t < 0.5 ? k * k : 0.22), (0.83 - 0.49 * split) * (t > 0.5 ? 0.19 : 1)),
      ]
    },
    { wrap: true, minRows: 5, minCols: 12 },
  )
  b.bead(shift(pt, up, h * 0.62), r * 0.318, h * 0.134, shade(base, 0.29), { cols: 8, rows: 4 })
}
function wood(b) {
  const {
    sweep,
    bead,
    random,
    base,
    accent,
    phase,
    m: { width: w, count },
    close,
  } = b
  const path = (t) =>
    v((t - 0.5) * 3.46, 0.18 + 0.189 * t + 0.089 * sin(t * 7), 0.23 * cos(t * 6 + phase))
  const grain = {
    tile: 0,
    rows: close ? 40 : 22,
    cols: close ? 44 : 24,
    minCols: 9,
    minRows: 6,
    sculpt: (pt, c, t, a) =>
      mix(c, pt, 1 + 0.12 * sin(11 * a + 4 * t) + 0.053 * sin(23 * a + 7 * t + phase)),
    paint: (t, a) =>
      mix(
        base,
        accent,
        clamp(0.36 + 0.21 * sin(a * 11 + t * 4) + 0.16 * cos(a * 17 - 2 * t) + 0.44 * t),
      ),
  }
  sweep(path, (t) => w * (1.24 - 0.68 * t) * (1 - 0.91 * t ** 13), base, grain)
  bead(path(0), w * 1.23, w * 0.18, base, { axis: v(1, 0, 0), cols: 17, rows: 6 })
  for (let j = 0; j < count; j++) {
    const root = path((j + 0.23) / count),
      a = phase + turn * j
    const len = (1 + 0.52 * random()) * (j % 3 ? 0.553 : 1.06)
    const branch = (t) =>
      shift(root, polar(a + t * 0.38), len * t).addScaledVector(
        up,
        len * (0.46 * t + 0.136 * sin(t * 6)),
      )
    sweep(branch, (t) => w * (0.73 - 0.69 * t), accent, grain)
    if (j % 2 === 0) {
      const from = branch(0.56)
      const tip = shift(from, polar(a - 0.67), len * 0.45).addScaledVector(up, 0.143)
      sweep(
        (t) => mix(from, tip, t),
        (t) => w * (0.38 - 0.36 * t),
        accent,
        { ...grain, rows: 7, cols: 12 },
      )
    }
  }
}

export function tideline(b) {
  const {
    rng,
    phase,
    random,
    base,
    accent,
    blade,
    close,
    m: { form: f, width: w, count },
  } = b
  if (f === 'drift') return wood(b)
  for (let i = 0; i < count; i++) {
    const a = i * turn + phase,
      dir = a + random() * 0.49,
      q = sqrt(i)
    const r = w * (0.76 + 0.44 * rng())
    if (f === 'turret' || f === 'snail') {
      const pt = polar(a, q * 1.17 * w)
      spiral(b, pt, f === 'turret' ? dir + pi : 2.59 + random() * 0.183, r, f === 'turret')
    } else if (f === 'barnacle') {
      barnacles(b, polar(a, q * w * 0.93), r, r * (1.24 + 0.93 * rng()), a)
    } else if (f === 'wrackline') {
      const pt = v((i / count - 0.5) * 2.48, 0, 0.21 * random())
      const len = 0.52 + 0.41 * rng()
      for (let j = 0; j < 3; j++) {
        const angle = dir + 0.38 * j,
          twist = (2.31 + 3.25 * rng()) * (j % 2 ? -1 : 1)
        blade(pt, angle, len, 0.082, r * 1.38, j ? base : accent, {
          mid: (t) =>
            shift(pt, polar(angle + 0.57 * sin(t * 4)), len * t).addScaledVector(
              up,
              0.139 * t + 0.084 * sin(t * 9),
            ),
          twist,
          ripple: 0.39,
          fold: 0.31,
          rows: close ? 24 : 14,
          minRows: 6,
          edge: (t) => 0.7 + 0.29 * cos(17 * t),
          power: 0.33,
        })
      }
    } else {
      const mussel = f === 'mussel'
      const start = polar(a, q * r * (mussel ? 0.679 : 1.21))
      valves(b, start, mussel ? dir : dir + pi * 0.36, r)
    }
  }
}

import { polar, shift, mix, colour, turn, pi, up, origin } from './brush.js'
const { sin, cos, abs, sqrt, pow } = Math

// Place the veins in leaf coordinates so they follow the folds and the
// backwards sweep of each heart lobe even on a drooping blade.
function patterned({ m, phase, random, rng, stem, blade, base, accent, close }) {
  const { form, count, width } = m
  const heart = ['verrucosum', 'mamei', 'pastazanum'].includes(form)
  const net = form === 'albivenis',
    cane = form === 'seguine',
    velvet = form === 'verrucosum'
  const rings = net ? 6 : heart ? 9 : 8
  const reach = net ? 0.09 : velvet ? 0.27 : heart ? 0.44 : cane ? 0.32 : 0.55
  const length = net ? 0.393 : heart ? 0.586 : 0.501
  const start = polar(phase, 0.078, cane ? 0.917 : velvet ? 0.77 : 0.01)
  if (cane || velvet) stem(origin, start, cane ? 0.045 : 0.012, cane ? 0.026 : 0.01, base)
  for (let i = 0; i < count; i++) {
    const a = i * turn + phase + random() * 0.16,
      t = (i + rng()) / count
    const at =
      cane || velvet ? mix(origin, start, 0.18 + 0.8 * t) : polar(a, (net ? 0.471 : 0.094) * sqrt(1 - t))
    const root = at
      .clone()
      .add(
        polar(
          a,
          reach * (1 - 0.71 * t),
          net
            ? 0.154 + 0.323 * t + random() * 0.041
            : cane || velvet
              ? 0.124
              : 0.31 + t * 0.47 + random() * 0.083,
        ),
      )
    stem(at, root, net ? 0.015 : 0.011, 0.006, base)
    const scale = 0.88 + rng() * 0.22
    const long = length * scale * (1 - 0.39 * t),
      down = heart ? -0.277 + 0.21 * t : net ? -0.042 + 0.162 * t : -0.103 + 0.432 * t
    blade(root, a, long, down, width * scale, base, {
      rows: close ? 40 : 24,
      cols: close ? 20 : 12,
      minRows: 14,
      minCols: 10,
      flutter: true,
      arch: heart ? 0.034 : 0.087,
      twist: random() * 0.21,
      power: heart ? 0.47 : 0.719,
      flare: heart ? -1.02 : -0.18,
      fold: 0.236,
      mid(t) {
        return root
          .clone()
          .add(
            polar(
              a,
              long * t - (heart ? 0.125 * sin(2 * pi * t) * Math.exp(-3 * t) : 0),
              down * t + 0.083 * sin(pi * t),
            ),
          )
      },
      ripple: heart ? 0.098 : 0.04,
      paint(t, x, c) {
        const u = abs(x),
          rib = cos((t - 0.15 * u) * rings * 2 * pi),
          centre = u < 0.04
        const amount = centre
          ? 0.91
          : net
            ? rib > 0.86 || u > 0.92
              ? 0.77
              : 0.005
            : cane
              ? u < 0.76 && sin(t * 80 + 17 * x) * cos(33 * x + t * 157) > 0.43 * u
                ? 0.885
                : 0.012
              : form === 'veitchiana'
                ? u > 0.83 && u < 0.99
                  ? 0.84
                  : u < 0.41 + 0.227 * rib
                    ? 0.654
                    : 0.019
                : form === 'mamei'
                  ? 0.68 * pow((1 - rib) * 0.5, 2)
                  : rib > 0.901
                    ? 0.684 * (1 - u)
                    : 0.017
        return c.lerp(accent, amount)
      },
    })
  }
}

function heliconia({ m, phase, random, rng, stem, blade, sweep, base, accent }) {
  const pink = m.form === 'chartacea',
    thin = m.form === 'hirsuta'
  for (let i = 0; i < m.count; i++) {
    const a = phase + i * turn,
      side = a + (i % 2 ? pi / 2 : -pi / 2)
    const at = polar(a, rng() * 0.17),
      tip = polar(a, 0.19 + 0.15 * rng(), 0.45 + 0.285 * rng())
    stem(at, tip, 0.015, 0.009, base)
    for (let k = 0; k < 3; k++) {
      const angle = side + k * pi
      blade(
        mix(at, tip, 0.51 + k * 0.231),
        angle,
        0.396 - k * 0.061,
        0.103 + k * 0.11 + random() * 0.101,
        m.width,
        base,
        {
          flutter: true,
          arch: 0.105,
          twist: random() * 0.38,
          ripple: 0.083,
          power: 0.5,
          flare: -0.359,
        },
      )
    }
  }
  for (let i = 0; i < 3; i++) {
    const a = phase + turn * i,
      start = polar(a, 0.43, 0.79 + random() * 0.122)
    sweep((t) => polar(a, 0.43 * t * t, start.y * t + 0.075 * sin(pi * t)), 0.013, base)
    const len = thin ? 0.29 : pink ? 0.623 : 0.539
    const path = (t) => start.clone().add(polar(a, 0.129 * t, (thin ? 1 : -1) * len * t))
    sweep(path, 0.008, accent)
    const points = thin ? 6 : pink ? 8 : 15
    for (let k = 0; k < points; k++) {
      const b = a + pi / 2 + pi * k + (pink ? k * 0.21 : 0)
      const s = 1 - (0.29 * k) / points,
        at = path(k / points)
      blade(
        at,
        b,
        (thin ? 0.128 : pink ? 0.18 : 0.093) * s,
        (thin ? 0.099 : pink ? 0.026 : -0.047) * s,
        thin ? 0.011 : pink ? 0.031 : 0.043,
        accent,
        {
          arch: thin ? -0.024 : 0.012,
          fold: 1.09,
          power: 0.76,
          flare: -1.32,
          twist: 0.53,
          rows: 8,
          paint: (t, x, c) =>
            c.lerp(
              colour(thin ? '#ffc52c' : pink ? '#e9f0c1' : '#ffdc23'),
              pink ? abs(x) ** 3 : t > 0.68 ? 0.935 : 0.04,
            ),
        },
      )
    }
  }
}
function spiral({ m, phase, random, blade, sweep, base, accent, bead }) {
  for (let j = 0; j < m.count; j++) {
    const a = j * turn + phase,
      h = 0.83 + 0.134 * random()
    const path = (t) => polar(a + 3 * t, 0.065 + t * 0.232, t * h)
    sweep(path, 0.017, base, { rows: 14 })
    for (let i = 0; i < 14; i++) {
      const t = 0.23 + 0.053 * i
      blade(path(t), a + i * 1.136, 0.224, 0.025 + 0.057 * t, m.width, base, {
        flutter: true,
        arch: 0.041,
        curve: 0.025,
      })
    }
    const top = path(1)
    for (let i = 0; i < 21; i++) {
      const t = i / 21,
        r = 0.047 * (1 - t * t)
      const pt = shift(top, up, t * 0.134)
      bead(pt.add(polar(a + turn * i, r * 0.6)), r * 0.591, 0.041, accent, { rows: 4, cols: 6 })
    }
    for (let i = 0; i < 3; i++)
      blade(shift(top, up, 0.097), a + i * turn, 0.049, 0.11, 0.019, colour('#ff751a'), { fold: 1.2 })
  }
}
export const understoryForms = {
  seguine: patterned,
  veitchiana: patterned,
  mamei: patterned,
  pastazanum: patterned,
  verrucosum: patterned,
  albivenis: patterned,
  chartacea: heliconia,
  hirsuta: heliconia,
  rostrata: heliconia,
  scaber: spiral,
}

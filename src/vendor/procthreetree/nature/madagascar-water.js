import { pi, turn, tau, origin, up, polar, shift, mix, shade, colour } from './brush.js'
const { sin, cos, sqrt } = Math

// Cross veins and longitudinal ribs follow the same curved surface.
// The windows between them are empty space, including in the reduced mesh.
function lace({ m, base, accent, phase, random, stem, patch }) {
  for (let i = 0; i < m.count; i++) {
    const a = phase + turn * i,
      q = i / m.count
    const foot = polar(a, 0.19 * q, 0.161 + 0.127 * random())
    stem(origin, foot, 0.011, 0.006, base)
    const side = polar(a + pi / 2)
    const reach = 0.19 + 0.55 * q,
      rise = 0.815 - 0.71 * q + 0.124 * random()
    const surface = (x, t) => {
      const width = m.width * (0.015 + sin(pi * t) ** 0.762)
      return shift(foot, polar(a, reach * t, rise * t + 0.201 * sin(pi * t)), 1)
        .addScaledVector(side, x * width)
        .addScaledVector(up, width * (x * x * 0.29 + 0.18 * x * sin(7 * t)))
    }
    for (let k = -5; k <= 5; k++) {
      const half = k === 0 ? 0.039 : 0.014
      patch(26, 1, 1, (u, t) => [surface(0.2 * k + half * (2 * u - 1), t), k === 0 ? accent : base], {
        flutter: true,
        minRows: 18,
      })
    }
    for (let k = 1; k < 22; k++) {
      patch(1, 10, 1, (u, t) => [surface(2 * u - 1, k / 22 + 0.0047 * (t - 0.5)), base], {
        minCols: 9,
        flutter: true,
      })
    }
  }
}

function banks({ m, phase, base, accent, random, stem, sweep, blade, bead }) {
  const reed = m.form === 'mauritianus',
    sedge = m.form === 'umbrellaSedge'
  const top = shift(origin, up, 0.375)
  if (!reed && !sedge)
    sweep(
      (t) => mix(origin, top, t),
      (t) => 0.101 - 0.047 * t + 0.006 * cos(76 * t),
      colour('#695138'),
      { rows: 36, minRows: 9, minCols: 9 },
    )
  for (let i = 0; i < m.count; i++) {
    const q = i / m.count,
      a = phase + turn * i
    const root = reed || sedge ? polar(a, q * (reed ? 0.521 : 0.196)) : top
    const height = (reed || sedge ? 0.942 - 0.41 * q : 0.296 - 0.192 * q) + 0.071 * random()
    const end = shift(root, polar(a, q * (reed ? 0.152 : 0.298), height), 1)
    stem(root, end, reed ? 0.009 : sedge ? 0.006 : 0.037, reed ? 0.005 : sedge ? 0.004 : 0.014, base)
    if (sedge) {
      for (let j = 0; j < 17; j++) {
        const angle = a + turn * j
        blade(end, angle, m.width * (0.841 + 0.2 * random()), 0.038 + 0.097 * random(), 0.012, base, {
          power: 0.664,
          flare: -0.876,
          arch: 0.04,
          flutter: true,
        })
        if (j % 2) continue
        const tip = shift(end, polar(angle, 0.059, 0.053 + 0.021 * random()), 1)
        stem(end, tip, 0.002, 0.002, base)
        for (let s = 0; s < 4; s++)
          bead(shift(tip, polar(s * turn), 0.008), 0.0038, 0.014, accent, {
            axis: polar(s * turn, 1, 0.92).normalize(),
            rows: 3,
            cols: 4,
          })
      }
    } else if (reed) {
      for (let j = 0; j < 9; j++) {
        const foot = mix(root, end, 0.152 + j * 0.084)
        blade(
          foot,
          a + j * pi + 0.366 * random(),
          m.width * (1 - 0.041 * j),
          0.018 + j * 0.014,
          0.021,
          base,
          { arch: 0.072, flutter: true, twist: 0.48 * random(), flare: -0.628 },
        )
      }
      const path = (t) => shift(end, polar(a, t * t * 0.123, t * 0.178), 1)
      sweep(path, (t) => 0.003 * (1 - t), accent, { rows: 9, cols: 4 })
      for (let j = 0; j < 34; j++) {
        const q = j / 34
        blade(path(q), a + j * turn, 0.061 * (1 - 0.57 * q), 0.058, 0.009, accent, {
          rows: 5,
          cols: 2,
          arch: 0.018,
          flutter: true,
          flare: 0.35,
          twist: 1.71 * random(),
        })
      }
    } else {
      // Arrow-shaped blade with two basal lobes running back past the petiole.
      blade(end, a, 0.15 + 0.24 * q, 0.363 - 0.412 * q, m.width * (1 - 0.205 * q), base, {
        rows: 18,
        cols: 16,
        minRows: 8,
        minCols: 10,
        arch: 0.096,
        power: 0.629,
        flare: -0.713,
        flutter: true,
        edge: (t) => 1 - 0.181 * sin(3 * pi * t),
        paint: (t, x, c) => (Math.abs(x) < 0.051 ? accent : c),
      })
      for (let sign of [-1, 1])
        blade(end, a + sign * 2.18, 0.176, -0.119, 0.087, base, { fold: 0.316, flutter: true })
    }
  }
}

function sundew({ m, phase, stem, blade, bead, base, accent }) {
  const top = shift(origin, up, 0.724)
  stem(origin, top, 0.019, 0.012, base)
  for (let i = 0; i < m.count; i++) {
    const a = phase + i * turn,
      q = i / m.count
    const start = mix(origin, top, 0.105 + 0.895 * q)
    const dir = polar(a, 0.291, 0.48 * q - 0.178)
    const centre = shift(start, dir, 1)
    stem(start, centre, 0.006, 0.009, base)
    const tip = blade(centre, a, 0.173, 0.146 * q, m.width, base, {
      flare: 0.776,
      flutter: true,
      arch: 0.01,
    })
    for (let j = 0; j < 21; j++) {
      const t = (j * tau) / 21
      const pt = shift(
        mix(centre, tip, 0.57 + 0.38 * cos(t)),
        polar(a + pi / 2),
        0.85 * m.width * sin(t),
      )
      const end = shift(pt, polar(a + t, 0.039, 0.064), 1)
      const fine = j % 3 !== 0
      stem(pt, end, 0.0026, 0.0013, accent, { cols: 3, fine })
      bead(end, 0.0067, 0.0078, accent, { cols: 5, rows: 3, fine })
    }
  }
}

function pitchers({ m, phase, stem, blade, sweep, patch, base, accent, random }) {
  const red = m.form === 'redPitcher',
    rim = red ? colour('#e89a55') : colour('#b38c28')
  const top = shift(origin, up, red ? 0.236 : 0.468)
  stem(origin, top, 0.024, 0.012, base)
  for (let i = 0; i < m.count; i++) {
    const a = phase + i * turn,
      q = i / m.count
    const start = mix(origin, top, 0.168 + 0.832 * q)
    const tip = blade(start, a, 0.286 + 0.102 * random(), q * 0.253, 0.069, base, {
      flare: 0.122,
      fold: 0.31,
      power: 0.646,
      arch: 0.103,
      flutter: true,
    })
    const foot = shift(tip, polar(a, 0.158, -0.094), 1)
    foot.y = Math.max(0.017, tip.y - 0.229)
    sweep((t) => mix(tip, foot, t).addScaledVector(up, -0.077 * sin(pi * t)), 0.004, base, {
      rows: 10,
      cols: 5,
      minRows: 6,
    })
    const h = red ? 0.243 : 0.303
    const mid = (t) => shift(foot, polar(a, (red ? 0.055 : 0.041) * sin(t * pi * 0.5), h * t), 1)
    const radius = (t) =>
      m.width *
      (red ? 0.496 + 0.63 * sin(pi * t) ** 0.71 + 0.27 * t ** 11 : 0.276 + 0.594 * t + 0.22 * t ** 11)
    const tilt = (pt, c, t) => shift(pt, up, -0.29 * pt.clone().sub(c).dot(polar(a)) * t ** 4)
    sweep(mid, radius, accent, {
      rows: 18,
      cols: 16,
      minRows: 9,
      minCols: 12,
      sculpt: tilt,
      paint: (t, x, c) => mix(c, rim, 0.29 * sin(x * 11 + 21 * t) ** 8 + 0.44 * t ** 8),
    })
    const mouth = mid(1),
      w = radius(1)
    patch(
      8,
      20,
      2,
      (u, t) => {
        const entry = shift(mouth, polar(tau * u), w * (1 + 0.109 * sin(t * tau)))
        entry.y += w * 0.126 * cos(t * tau)
        return [tilt(entry, mouth, 1), shade(rim, 0.923 + 0.12 * sin(17 * tau * u))]
      },
      { minRows: 5, minCols: 12, wrap: true },
    )
    const back = shift(mouth, polar(a, -w, w * 0.29), 1)
    blade(back, a, 1.48 * w, 1.24 * w, 0.921 * w, accent, {
      arch: w * 0.345,
      fold: -0.262,
      flutter: true,
    })
  }
}
export const wetlandForms = {
  lacePlant: lace,
  mauritianus: banks,
  typhonodorum: banks,
  umbrellaSedge: banks,
  islandSundew: sundew,
  yellowPitcher: pitchers,
  redPitcher: pitchers,
}

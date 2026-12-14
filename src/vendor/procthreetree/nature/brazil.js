import { origin, up, polar, shift, shade, mix, colour, turn, pi, tau, clamp } from './brush.js'
import { epiphytes } from './epiphytes.js'

// Keep each floating leaf in a separate sector. The last two rings turn
// upwards and back in so the rim also reads on a coarse radial grid.
function victoria({
  patch,
  stem,
  bloom,
  bead,
  phase,
  base,
  accent,
  close,
  rng,
  varied,
  m: { count, width },
}) {
  const wall = colour('#854334')
  for (let i = 0; i < count; i++) {
    const a = phase + (i * tau) / count
    const r = width * (0.76 + 0.23 * rng())
    const center = polar(a, width * (1.73 + 0.25 * rng()), 0.012 * rng())
    const c = varied(base)
    patch(
      close ? 24 : 12,
      close ? 60 : 36,
      1,
      (u, t) => {
        const theta = tau * u + a
        const edge = clamp((t - 5 / 6) * 6)
        const radius = r * (0.004 + 0.996 * clamp((t * 6) / 5) - 0.018 * edge ** 3)
        const pos = shift(center, polar(theta), radius)
        pos.y += r * (0.038 * t ** 2 + 0.153 * edge + 0.01 * Math.sin(theta * 9) * t)
        const ribs = Math.cos(18 * (theta - a))
        return [pos, shade(mix(c, wall, edge * 0.76), 0.86 + 0.22 * t + 0.083 * ribs)]
      },
      { wrap: true, minRows: 6, minCols: 18 },
    )
  }
  const flower = shift(origin, up, 0.077)
  stem(origin, flower, 0.016, 0.011, base)
  bloom(flower, 0.277, accent, 17, 4, 0.66, { point: 0.81, flutter: true })
  bead(shift(flower, up, 0.1), 0.044, 0.041, colour('#f6ba61'))
}

function riverbank({ stem, blade, phase, base, accent, random, rng, m: { count, width } }) {
  for (let i = 0; i < count; i++) {
    const a = phase + i * turn,
      foot = polar(a, 0.28 * Math.sqrt(i / count))
    const top = shift(foot, polar(a, 0.14, 0.52 + 0.3 * rng()), 1)
    stem(foot, top, 0.017, 0.012, base)
    for (let j = 0; j < 5; j++) {
      const d = a + j * turn
      const from = shift(top, up, -0.053 * j)
      const petiole = shift(from, polar(d, 0.127, 0.257 - 0.047 * j), 1)
      stem(from, petiole, 0.007, 0.004, mix(base, accent, 0.24))
      // The two basal lobes extend behind the point of petiole attachment.
      const plane = { minRows: 5, fold: 0.23, twist: 0.21 * random(), flutter: true }
      blade(petiole, d, 0.292, 0.116 - 0.056 * j, width, base, { ...plane, flare: -0.72, power: 0.88 })
      for (let side of [-1, 1]) blade(petiole, d + side * 2.48, 0.128, -0.059, 0.52 * width, base, plane)
    }
  }
}

function spiralGinger({ stem, blade, phase, base, accent, rng, random, m: { count, width } }) {
  for (let i = 0; i < count; i++) {
    const a = phase + turn * i,
      foot = polar(a, 0.211 * Math.sqrt(i / count))
    const l = 0.61 + 0.32 * rng()
    const node = (t) => shift(foot, polar(a, 0.19 * t, l * t), 1).add(polar(a + 7 * t, 0.033))
    for (let j = 0; j < 14; j++) {
      const at = node(j / 14)
      stem(at, node((j + 1) / 14), 0.011, 0.011, base)
      if (j > 2)
        blade(at, a + j * 0.99, 0.245, 0.072 - j * 0.009, width, base, {
          power: 0.67,
          arch: 0.054,
          twist: 0.26 * random(),
          flutter: true,
        })
    }
    if (i % 3 === 2) continue
    for (let j = 0; j < 20; j++) {
      const at = shift(node(1), up, 0.005 * j)
      const d = a + j * turn,
        r = 0.029 - 0.018 * (j / 20) ** 3
      blade(at, d, r, 0.038, 0.78 * r, accent, { fold: 0.52, arch: 0, curve: 0.005 })
    }
  }
}

function heliconia({ blade, stem, phase, base, accent, rng, random, m: { count, width } }) {
  for (let i = 0; i < count; i++) {
    const a = phase + i * turn
    const foot = polar(a, 0.108 * Math.sqrt(i / count))
    const at = shift(foot, polar(a, 0.16, 0.34 + 0.16 * rng()), 1)
    stem(foot, at, 0.011, 0.007, base)
    blade(at, a, 0.21 + 0.18 * rng(), 0.24 + 0.23 * random(), width, base, {
      power: 0.43,
      minRows: 5,
      twist: 0.42 * random(),
      ripple: 0.086,
      arch: 0.109,
      flutter: true,
    })
    if (i % 4 !== 0) continue
    const h = 0.87 + 0.136 * random(),
      tip = shift(at, up, h - at.y)
    stem(at, tip, 0.009, 0.005, base)
    for (let j = 0; j < 7; j++) {
      const start = shift(tip, up, -0.043 * j)
      blade(start, a + j * pi, 0.048 + 0.015 * j, 0.075, 0.036, accent, {
        arch: -0.018,
        fold: 0.79,
        flare: -0.66,
        paint: (t, x, c) => (t > 0.88 ? mix(c, base, 0.77) : shade(c, 1 + 0.22 * x)),
      })
    }
  }
}

function bromeliad({ stem, blade, bead, phase, base, accent, rng, random, m: { form, count, width } }) {
  const blush = form === 'carolinae',
    giant = form === 'imperialis',
    flat = form === 'carinata'
  const golden = colour('#f9c642')
  const scale = blush ? 1.5 : giant ? 0.78 : 1
  for (let i = 0; i < count; i++) {
    const t = i / count,
      angle = i * turn + phase
    const at = polar(angle, 0.056 * (1 - t), 0.102 * t)
    const rise = scale * (0.05 + 0.41 * t + 0.051 * random())
    const length = scale * (0.642 - 0.528 * t + 0.043 * random())
    const col = mix(base, accent, blush ? clamp(4.6 * (t - 0.56)) : giant ? 0.34 * t : 0.117 * t)
    blade(at, angle, length, rise, width, col, {
      power: 0.29,
      flare: -0.25,
      arch: 0.32 * length,
      fold: 0.391,
      twist: 0.273 * random(),
      flutter: true,
      paint: (s, x, c) => shade(c, 0.97 + 0.062 * Math.cos(13 * x) + 0.17 * (1 - s)),
    })
  }
  if (blush) return
  const end = shift(origin, up, flat ? 0.76 : 1)
  stem(origin, end, giant ? 0.026 : 0.014, 0.006, accent)
  if (flat) {
    for (let i = 0; i < 11; i++) {
      const at = shift(end, up, -0.036 * i)
      blade(at, phase + i * pi, 0.047 + 0.009 * i, 0.132 - 0.004 * i, 0.051, accent, {
        power: 0.68,
        fold: 0.652,
        arch: -0.028,
        paint: (t, x, c) => mix(c, golden, clamp(2.4 * t - 1.54)),
      })
    }
    return
  }
  for (let i = 0; i < (giant ? 21 : 14); i++) {
    const d = phase + i * turn
    const foot = shift(end, up, -0.025 * i)
    const tip = shift(
      foot,
      polar(d, 0.064 + i * (giant ? 0.004 : 0.018), giant ? 0.117 : 0.11 + 0.092 * random()),
      1,
    )
    stem(foot, tip, giant ? 0.01 : 0.005, 0.003, accent)
    blade(foot, d, 0.055, 0.096, giant ? 0.039 : 0.02, accent, { fold: 0.6 })
    for (let j = 0; j < 10; j++) {
      const node = mix(foot, tip, 0.13 + j * 0.096)
      if (giant) blade(node, d + j * pi, 0.059, 0.061, 0.012, golden, { fold: 0.332, twist: 0.5 })
      else bead(node, 0.009, 0.018, rng() < 0.76 ? accent : golden, { rows: 4, cols: 6 })
    }
  }
}

function begonia({ blade, bloom, stem, phase, base, accent, random, rng, close, m: { count, width } }) {
  const dot = colour('#dddccb')
  for (let i = 0; i < count; i++) {
    const a = phase + i * turn,
      foot = polar(a, 0.11)
    const h = 0.52 + 0.48 * rng(),
      top = shift(foot, polar(a, 0.15, h), 1)
    stem(foot, top, 0.01, 0.005, shade(base, 0.68))
    for (let j = 0; j < 8; j++) {
      const node = mix(foot, top, 0.19 + j * 0.111)
      const d = a + (j % 2 ? 1 : -1) * 1.07 + 0.29 * random()
      const at = shift(node, polar(d, 0.083, 0.04), 1)
      stem(node, at, 0.004, 0.003, base)
      blade(at, d, 0.24, -0.114 + 0.061 * random(), width, base, {
        arch: 0.058,
        fold: 0.29,
        twist: 0.21,
        curve: 0.058,
        flutter: true,
        rows: close ? 34 : 24,
        cols: close ? 18 : 12,
        flare: -0.739,
        edge: (t, x) => 1 + 0.45 * x,
        paint: (t, x, c) => {
          const u = x * 2.1 + 0.34 * Math.sin(t * 19),
            v = t * 6.21 + 0.266 * Math.cos(x * 9)
          const dist = (u - Math.round(u)) ** 2 + (v - Math.round(v)) ** 2
          return mix(c, dot, clamp(1.3 - 27 * dist))
        },
      })
      if (j !== 4 && j !== 7) continue
      const cluster = shift(node, polar(d - 0.84, 0.133, -0.118), 1)
      stem(node, cluster, 0.004, 0.002, accent)
      for (let k = 0; k < 7; k++) {
        const pt = shift(cluster, polar(turn * k, 0.048, -0.045 * rng()), 1)
        stem(cluster, pt, 0.002, 0.001, accent)
        bloom(pt, 0.031, accent, 4, 1, 0.22, { axis: polar(turn * k, 0.8, -0.6), small: true })
      }
    }
  }
}

function sinningia({ blade, patch, stem, phase, base, accent, random, m: { count, width } }) {
  for (let i = 0; i < count; i++) {
    const d = phase + i * turn
    blade(origin, d, 0.51 - 0.026 * i, 0.086 + 0.032 * i, width, base, {
      arch: 0.128,
      fold: 0.19,
      flutter: true,
      edge: (t) => 1 + 0.024 * Math.cos(35 * t),
    })
  }
  for (let j = 0; j < 5; j++) {
    const a = phase + j * turn
    const foot = polar(a, 0.099, 0.311 + 0.128 * random())
    stem(origin, foot, 0.012, 0.007, base)
    const normal = polar(a, 0.8, 0.6)
    const tangent = polar(a + pi / 2)
    const vertical = tangent.clone().cross(normal)
    patch(
      12,
      30,
      2,
      (u, t) => {
        const angle = tau * u,
          scallop = Math.cos(5 * angle)
        const radius = 0.022 + 0.061 * t + 0.091 * t ** 5 * (1 + 0.12 * scallop)
        const p = shift(foot, normal, 0.211 * t + 0.021 * t ** 4 * scallop)
        p.addScaledVector(tangent, radius * Math.cos(angle)).addScaledVector(
          vertical,
          radius * Math.sin(angle),
        )
        return [p, mix(colour('#ffddf5'), accent, clamp((t - 0.29) * 2.2))]
      },
      { wrap: true, minRows: 5, minCols: 15 },
    )
  }
}

function campo({
  stem,
  blade,
  bloom,
  bead,
  base,
  accent,
  phase,
  rng,
  random,
  m: { count, width, form },
}) {
  const golden = form === 'syngonanthus',
    star = form === 'vellozia'
  const straw = colour(golden ? '#d39b3e' : '#b6a462')
  const fans = star ? count : 1
  for (let i = 0; i < fans; i++) {
    const d = phase + turn * i
    const top = star ? polar(d, 0.25, 0.19 + 0.321 * rng()) : origin
    if (star) stem(polar(d, 0.113), top, 0.038, 0.033, colour('#675039'))
    for (let j = 0; j < (star ? 18 : 35); j++) {
      const t = rng(),
        l = star ? 0.38 : golden ? 0.246 : 0.337
      blade(top, d + j * turn, l * (1 - t * 0.67), l * (t + 0.12), width, base, {
        fold: 0.43,
        arch: l * 0.19,
        flutter: true,
        power: 0.53,
      })
    }
    if (star) {
      const at = shift(top, polar(d, 0.084, 0.391), 1)
      stem(top, at, 0.009, 0.006, base)
      bloom(at, 0.132, accent, 6, 1, 0.2, { axis: polar(d, 0.6, 0.8), point: 0.931 })
    }
  }
  if (star) return
  // A spherical spray on a single stalk, or a basal tuft of golden scapes.
  const from = golden ? origin : shift(origin, up, 0.524)
  if (!golden) stem(origin, from, 0.019, 0.014, base)
  for (let i = 0; i < count; i++) {
    const d = phase + i * turn,
      cos = 1 - ((golden ? 0.169 : 1.47) * (i + 0.23)) / count
    const dir = polar(d, Math.sqrt(1 - cos * cos), cos)
    const tip = shift(from, dir, golden ? 0.839 + 0.148 * random() : 0.472 + 0.039 * random())
    stem(from, tip, golden ? 0.0041 : 0.0028, 0.002, straw, { cols: 4 })
    bead(tip, 0.016, golden ? 0.021 : 0.014, accent, { rows: 5, cols: 7, axis: dir })
  }
}

function dryRosette({ phase, blade, bead, stem, base, accent, random, m: { form, count, width } }) {
  const banded = form === 'variegata'
  const top = shift(origin, up, banded ? 0.84 : 0.646)
  const purple = colour('#6b3249')
  for (let i = 0; i < count; i++) {
    const t = i / count,
      a = phase + i * turn
    const c = banded ? base : mix(base, accent, clamp((t - 0.57) * 3))
    blade(
      origin,
      a,
      (banded ? 0.94 : 0.783) * (0.97 - 0.79 * t),
      0.045 + 0.46 * t + 0.087 * random(),
      width,
      c,
      {
        fold: 0.461,
        arch: 0.273 - 0.15 * t,
        twist: 0.31 * random(),
        power: 0.457,
        flutter: true,
        edge: (u) => 1 + 0.115 * Math.sin(51 * u),
        paint: (u, x, col) => (banded ? shade(col, 1 + 0.438 * Math.sin(47 * u + 1.6 * x)) : col),
      },
    )
  }
  stem(origin, top, 0.018, 0.009, accent)
  for (let i = 0; i < 27; i++) {
    const at = shift(top, up, -0.009 * i),
      a = phase + turn * i
    const tip = blade(at, a, banded ? 0.126 : 0.062, 0.081, width, accent, { fold: 0.642, arch: 0.002 })
    bead(tip, 0.015, 0.024, banded ? accent : purple, { rows: 4, cols: 6 })
  }
}

function wetland({
  phase,
  blade,
  bead,
  bloom,
  stem,
  base,
  accent,
  rng,
  random,
  m: { form, count, width },
}) {
  const arrow = form === 'sagittaria',
    spike = form === 'pontederia'
  for (let i = 0; i < count; i++) {
    const d = phase + i * turn
    const start = polar(d, 0.107 * Math.sqrt(i / count))
    const node = shift(start, polar(d, 0.196 * rng(), 0.247 + 0.251 * rng()), 1)
    stem(start, node, spike ? 0.011 : 0.007, 0.005, base)
    const size = spike ? 0.291 : arrow ? 0.238 : 0.382
    const lift = 0.149 + 0.135 * random()
    blade(node, d, size, lift, width, base, {
      power: arrow ? 0.87 : spike ? 0.78 : 0.611,
      flare: arrow ? -1.18 : spike ? -0.56 : 0.12,
      arch: 0.066,
      twist: 0.29 * random(),
      flutter: true,
    })
    if (arrow || spike)
      for (let side of [-1, 1])
        blade(
          node,
          d + side * (arrow ? 2.41 : 2.03),
          arrow ? 0.11 : 0.069,
          arrow ? -0.068 : -0.011,
          width * 0.56,
          base,
          { power: arrow ? 0.91 : 0.52, flutter: true },
        )
    if (i % 4) continue
    const tip = shift(node, up, 0.924 + 0.156 * random() - node.y)
    stem(node, tip, 0.006, 0.004, base)
    if (arrow) {
      for (let j = 0; j < 9; j++) {
        const a = d + j * turn,
          at = shift(tip, up, -Math.floor(j / 3) * 0.09)
        const end = shift(at, polar(a, 0.081, 0.033), 1)
        stem(at, end, 0.003, 0.002, base)
        bloom(end, 0.061, accent, 3, 1, 0.21, { axis: polar(a, 0.8, 0.6), point: 0.39 })
      }
    } else if (spike) {
      for (let j = 0; j < 49; j++) {
        const a = d + j * turn,
          at = shift(tip, up, -0.0049 * j)
        const taper = 0.51 + 0.489 * Math.sin((Math.PI * (j + 0.19)) / 54)
        const end = shift(at, polar(a, 0.023 * taper, 0.014), 1)
        stem(at, end, 0.006, 0.004, accent, { cols: 4 })
        bloom(end, 0.019 * taper, accent, 5, 1, 0.32, { axis: polar(a, 0.8, 0.6), small: true })
      }
    } else {
      for (let j = 0; j < 6; j++) {
        const a = d + j * turn,
          at = shift(tip, up, -0.013 * j)
        const joint = shift(at, polar(a, 0.037, 0.014), 1)
        stem(at, joint, 0.003, 0.002, base)
        const end = shift(joint, polar(a, 0.055, -0.106), 1)
        stem(joint, end, 0.003, 0.002, base)
        for (let k = 0; k < 6; k++)
          bead(mix(joint, end, k / 5), 0.009, 0.016, k % 3 ? base : accent, { rows: 4, cols: 5 })
      }
    }
  }
}
function waterPoppy({ blade, bloom, stem, base, accent, phase, rng, m: { count, width } }) {
  for (let i = 0; i < count; i++) {
    const d = phase + i * turn
    const at = polar(d, 0.116 + 0.335 * rng(), 0.023 * rng())
    stem(origin, at, 0.008, 0.007, base)
    blade(at, d, width, 0.018, 0.173, base, {
      power: 0.459,
      fold: 0.078,
      arch: 0.021,
      minRows: 6,
      minCols: 4,
    })
    if (i % 3) continue
    const top = shift(at, up, 0.166)
    stem(at, top, 0.008, 0.006, base)
    bloom(top, 0.139, accent, 3, 1, 0.43, { heart: colour('#60212b'), point: 0.39, flutter: true })
  }
}
function sedge({ stem, blade, base, accent, phase, random, rng, m: { count, width } }) {
  for (let i = 0; i < count; i++) {
    const d = phase + i * turn,
      foot = polar(d, 0.168 * Math.sqrt(i / count)),
      top = polar(d, 0.319, 0.88 + 0.19 * random())
    stem(foot, top, 0.009, 0.006, base)
    for (let j = 0; j < 28; j++) {
      const broad = j < 9
      const len = width * (0.587 + 0.468 * rng())
      blade(
        top,
        d + j * turn,
        len,
        len * (broad ? -0.572 : 0.372) + 0.124 * random(),
        broad ? 0.013 : 0.003,
        broad ? base : accent,
        { fold: 0.43, arch: 0.121, curve: 0.068 * random(), flutter: true },
      )
    }
  }
}

function wingedBroom({ stem, blade, base, accent, phase, rng, random, m: { count, width } }) {
  for (let i = 0; i < count; i++) {
    const d = phase + turn * i
    const foot = polar(d, 0.114 * rng())
    const tip = polar(d, 0.364 * rng(), 0.57 + 0.42 * rng())
    stem(foot, tip, 0.007, 0.004, base)
    for (let j = 0; j < 6; j++) {
      const a = d + j * 0.15
      const start = mix(foot, tip, j / 6),
        end = mix(foot, tip, (j + 1) / 6)
      for (let k = 0; k < 3; k++) {
        const dir = a + (k * tau) / 3
        const w = width * (0.92 + 0.09 * random())
        blade(start, dir, 0, end.y - start.y, w, base, {
          mid: (t) => mix(start, end, t).add(polar(dir - pi / 2, w * Math.sin(t * pi) ** 0.37)),
          power: 0.37,
          fold: 0.108,
          flutter: true,
        })
      }
      if (j > 3 && rng() < 0.4) blade(end, a, 0.027, 0.058, 0.013, accent, { arch: 0 })
    }
  }
}

export const brazilForms = {
  trimera: wingedBroom,
  sagittaria: wetland,
  pontederia: wetland,
  thalia: wetland,
  hydrocleys: waterPoppy,
  giganteus: sedge,
  laciniosa: dryRosette,
  variegata: dryRosette,
  vellozia: campo,
  paepalanthus: campo,
  syngonanthus: campo,
  carolinae: bromeliad,
  imperialis: bromeliad,
  carinata: bromeliad,
  blanchetiana: bromeliad,
  coccinea: epiphytes,
  purpurata: epiphytes,
  sinningia,
  maculata: begonia,
  victoria,
  montrichardia: riverbank,
  costus: spiralGinger,
  stricta: heliconia,
}

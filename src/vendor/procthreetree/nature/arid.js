import { v, up, polar, shift, shade, mix, colour, turn, pi, tau, origin, clamp } from './brush.js'
const { sin, cos, sqrt, abs, max, round } = Math
export function cactus(b) {
  const {
    patch,
    sweep,
    stem,
    bead,
    bloom,
    base,
    accent,
    close,
    rng,
    random,
    varied,
    phase,
    m: { form: f, width: w, count },
  } = b
  const straw = colour(f === 'wool' ? '#eeeadd' : f === 'fishhook' ? '#9b4422' : '#eed499')
  function areole(pt, a, r, spines) {
    if (close || spines > 3) bead(pt, r * 0.19, r * 0.16, straw, { cols: 4, rows: 3, fine: true })
    for (let i = 0; i < spines; i++) {
      const x = i * turn
      const tip = shift(pt, polar(a), r * (0.25 + 0.39 * rng())).addScaledVector(
        polar(a + pi / 2),
        r * sin(x) * 0.61,
      )
      tip.y += r * (f === 'wool' ? -1.8 : cos(x) * 0.9)
      stem(pt, tip, 0.069 * r, 0.003 * r, varied(straw), { cols: 3, fine: true })
    }
  }
  if (['pear', 'ears', 'beavertail', 'galapageia'].includes(f)) {
    const woody = f === 'galapageia'
    const flowers = f === 'beavertail',
      ears = f === 'ears'
    function pad(pt, a, tilt, size, depth) {
      const axis = polar(a, sin(tilt), cos(tilt)),
        side = polar(a, cos(tilt), -sin(tilt)),
        face = polar(a + pi / 2)
      const radius = w * size,
        h = (flowers ? 0.29 : 0.245) * size,
        c = varied(base)
      const center = shift(pt, axis, h * 0.82)
      function surface(t, u) {
        const z = sin(t),
          r = radius * cos(t) * (1 + 0.17 * z)
        return shift(center, axis, h * z)
          .addScaledVector(side, r * cos(u))
          .addScaledVector(face, r * 0.235 * sin(u))
      }
      patch(
        close ? 20 : 12,
        close ? 28 : 16,
        0,
        (u, t) => [surface((t - 0.5) * 3.135, u * tau), shade(c, 0.74 + 0.42 * t)],
        { wrap: true, minRows: 5, minCols: 6 },
      )
      for (let j = -3; j <= 3; j++)
        for (let k = 0; k < 10; k++) {
          const theta = ((k + 0.5 * (j & 1)) * tau) / 10,
            at = surface(j * 0.318, theta)
          bead(at, radius * (ears ? 0.05 : 0.028), radius * 0.038, ears ? accent : straw, {
            cols: 4,
            rows: 3,
            fine: true,
          })
        }
      if (depth) {
        for (const sign of [-1, 1]) {
          if (depth === 1 && rng() < 0.3) continue
          pad(
            surface(0.91 + rng() * 0.2, sign === 1 ? 0 : pi),
            a + random() * 0.58,
            tilt * 0.49 + sign * (0.36 + 0.34 * rng()),
            size * 0.79,
            depth - 1,
          )
        }
      } else if (woody) {
        if (rng() < 0.38)
          bloom(surface(1.49, 0), radius * 0.384, accent, 9, 1, 0.617, { axis, small: true })
      } else if (flowers || (!ears && rng() > 0.33)) {
        const head = surface(1.48, 0)
        if (flowers) bloom(head, radius * 0.7, accent, 10, 2, 0.53, { axis })
        else bead(head, radius * 0.26, radius * 0.43, accent, { axis })
      }
    }
    if (woody) {
      const bark = colour('#76513b')
      const trunk = (t) => polar(phase, 0.051 * sin(4 * t), 1.26 * t)
      sweep(trunk, (t) => 0.162 - 0.067 * t, bark, {
        rows: 17,
        cols: 23,
        minRows: 7,
        minCols: 9,
        paint: (t, a, c) =>
          shade(c, 0.764 + 0.216 * sin(19 * a + 1.75 * sin(t * 9)) + 0.183 * cos(31 * t + 3 * a)),
      })
      for (let i = 0; i < count; i++) {
        const a = phase + i * turn,
          t = (i + 0.5) / count
        const at = trunk(0.631 + 0.369 * t),
          tip = at.clone().add(polar(a, 0.353 * (1 - t), 0.194))
        stem(at, tip, 0.081, 0.059, bark)
        pad(tip, a, 0.946 - 0.874 * t, 0.963, 2)
      }
      return
    }
    for (let i = 0; i < (ears ? 1 : 3); i++)
      pad(origin, phase + i * turn, i ? 0.76 : 0.05, 1 - i * 0.11, ears ? 2 : flowers ? 1 : 2)
    return
  }
  if (['barrel', 'fishhook', 'globose', 'melocactus'].includes(f)) {
    const ribs = count,
      rows = close ? 32 : 21
    const surface = (u, t) => {
      const angle = u * tau + 0.26 * t
      return polar(
        angle,
        w * (0.92 + 0.08 * cos(ribs * u * tau)) * max(0.013, sin(pi * t)) ** 0.68,
        0.5 - 0.5 * cos(t * pi),
      )
    }
    patch(
      rows,
      ribs * (close ? 6 : 4),
      0,
      (u, t) => [surface(u, t), shade(base, 0.73 + 0.16 * cos(ribs * u * tau) + 0.35 * t)],
      { wrap: true, minRows: 7, minCols: f === 'melocactus' ? ribs * 2 : 12 },
    )
    for (let k = 0; k < ribs; k++)
      for (let j = 2; j <= 12; j++) {
        const t = (j + 0.35 * (k % 2)) / 14
        areole(surface(k / ribs, t), (k / ribs) * tau + 0.26 * t, 0.11 * w, close ? 6 : 3)
      }
    if (f === 'melocactus') {
      // The red bristled cephalium sits above the last green ribs.
      const cap = polar(0, 0, 0.984)
      patch(
        9,
        24,
        3,
        (u, t) => {
          const radius = w * 0.508 * Math.max(0.004, sin(t * pi)) ** 0.69
          return [
            shift(cap, polar(tau * u, radius, 0.286 * t - 0.108), 1),
            shade(accent, 0.54 + 0.46 * t),
          ]
        },
        { wrap: true, minRows: 6, minCols: 12 },
      )
      for (let i = 0; i < 168; i++) {
        const r = Math.sqrt(i / 168)
        const pt = polar(phase + i * turn, r * w * 0.464, 1 + 0.141 * Math.sqrt(1 - r * r))
        stem(pt, shift(pt, up, 0.028 + 0.017 * rng()), 0.011, 0.004, varied(accent), {
          cols: 3,
          rows: 2,
          fine: true,
        })
      }
      return
    }
    const num = f === 'globose' ? 2 : f === 'fishhook' ? 6 : 0
    for (let i = 0; i < num; i++) {
      const a = i * turn + phase
      const from = polar(a, 0.4 * w, 0.96),
        tip = shift(from, polar(a), w * 0.36)
      tip.y += f === 'globose' ? 0.37 : 0.031
      stem(from, tip, 0.044, 0.032, base)
      bloom(tip, w * (f === 'globose' ? 0.66 : 0.24), accent, 12, 2, 0.59)
    }
    if (!num)
      for (let k = 0; k < 34; k++)
        bead(polar(k * turn, 0.12 * sqrt(k / 34), 0.982), 0.029, 0.029, varied(accent), {
          cols: 5,
          rows: 3,
        })
    return
  }
  const lava = f === 'nesioticus',
    jointed = f === 'thouarsii'
  const mandacaru = f === 'mandacaru',
    blue = f === 'pachycladus'
  const saguaro = f === 'saguaro',
    ribs = blue ? 9 : mandacaru || f === 'cereus' ? 7 : f === 'finger' ? 9 : 14
  function column(path, r, areoles, main) {
    const c = varied(lava ? mix(base, accent, main ? 0.861 : 0.159) : base)
    const rad = (t) =>
      r *
      (jointed ? 0.907 - 0.172 * cos(8 * pi * t) : 0.91 + 0.09 * sin(pi * t)) *
      sqrt(max(0.0003, 1 - clamp((t - 0.903) / 0.097) ** 2))
    // Pack several rings onto the rounded crown rather than forming a cone.
    const parameter = (t) => (t < 0.8 ? (t * 0.903) / 0.8 : 0.903 + 0.097 * sin((t - 0.8) * pi * 2.5))
    sweep(
      (t) => path(parameter(t)),
      (t) => rad(parameter(t)),
      c,
      {
        cols: ribs * (close ? 4 : 3),
        rows: close ? 46 : 29,
        minRows: 15,
        minCols: 9,
        sculpt: (pt, o, t, a) =>
          mix(o, pt, mandacaru || blue ? 0.86 + 0.143 * cos(ribs * a) : 0.938 + 0.073 * cos(ribs * a)),
        paint: (t, a) => shade(c, 0.81 + 0.24 * t + 0.15 * cos(ribs * a)),
      },
    )
    for (let j = 1; j < areoles; j++)
      for (let k = 0; k < ribs; k++) {
        const t = (j + 0.4 * (k % 2)) / areoles,
          a = (tau * k) / ribs
        const pos = path(t).addScaledVector(polar(a), rad(t))
        if (lava || jointed || f === 'wool' || f === 'finger' || f === 'torch' || close)
          areole(pos, a, r * (f === 'wool' ? 0.44 : 0.195), f === 'wool' ? 4 : close ? 2 : 1)
      }
    if (f === 'torch' || f === 'cereus')
      for (let i = 0; i < 3; i++) {
        const a = phase + i * turn,
          pt = path(0.84 + rng() * 0.1).addScaledVector(polar(a), r)
        bead(pt, 0.38 * r, 0.8 * r, accent, { axis: polar(a, 0.8, 0.6) })
      }
    if (saguaro && main)
      for (let i = 0; i < 3; i++)
        bloom(polar(i * turn, w * 0.36, 0.995), w * 0.38, accent, 7, 1, 0.52, { small: true })
  }
  if (lava) {
    for (let i = 0; i < count; i++) {
      const a = phase + i * turn,
        u = i / count,
        reach = 0.089 + 0.608 * u,
        rise = (1 - 0.778 * u) * (0.83 + 0.144 * random())
      column(
        (t) => polar(a, reach * (0.27 + 0.73 * t), rise * t ** 1.36),
        w * (1 + 0.169 * random()),
        10,
        u < 0.418,
      )
    }
    return
  }
  if (jointed) {
    const main = (t) => polar(phase, 0.024 * sin(4 * t), t)
    column(main, w, 19, true)
    for (let i = 0; i < count; i++) {
      const a = phase + turn * i,
        t = 0.183 + (0.444 * i) / count,
        h = (0.98 - t) * (0.651 + 0.214 * rng())
      const arm = (s) => main(t).add(polar(a, 0.194 * (1 - (1 - s) ** 2.74), h * s))
      column(arm, w * 0.712, 12)
      if (i % 2 === 0) {
        const joint = arm(0.484)
        column(
          (s) => joint.clone().add(polar(a + 1.19, 0.099 * (1 - (1 - s) ** 3), h * s * 0.446)),
          w * 0.544,
          8,
        )
        bead(arm(0.814).add(polar(a, w * 0.701)), w * 0.272, w * 0.48, accent)
      }
    }
    return
  }
  if (mandacaru || blue) {
    const main = (t) => v(0.018 * sin(4 * t), t, 0)
    column(main, w, 22, true)
    for (let i = 0; i < count; i++) {
      const a = i * turn + phase
      const start = 0.13 + 0.49 * (i / count)
      const reach = (blue ? 0.372 : 0.184) * (0.72 + 0.42 * rng())
      const rise = (0.98 - start) * (0.53 + 0.45 * rng())
      const arm = (t) =>
        shift(main(start), polar(a, reach * (1 - (1 - t) ** (blue ? 2.6 : 4)), rise * t ** 1.46), 1)
      column(arm, w * 0.74, 13)
      if (blue && i % 2 === 0) {
        const joint = arm(0.48)
        column(
          (t) => shift(joint, polar(a + 0.96, 0.13 * (1 - (1 - t) ** 3), rise * t * 0.42), 1),
          w * 0.53,
          8,
        )
      }
      if (i % 3 === 0) {
        if (blue) bead(arm(0.894).add(polar(a, w * 0.71)), w * 0.421, w * 0.61, accent)
        else
          bloom(arm(0.951).add(polar(a, w * 0.59)), w * 0.918, accent, 12, 2, 0.46, {
            axis: polar(a, 0.8, 0.6),
          })
      }
    }
    return
  }
  if (saguaro) {
    column((t) => v(0.013 * sin(5 * t), t, 0), w, 28, true)
    for (let i = 0; i < count; i++) {
      const a = i * turn + phase,
        height = 0.26 + i * 0.105 + 0.04 * random(),
        span = 0.156 + 0.089 * rng()
      const length = (0.87 - height) * (0.69 + 0.35 * rng())
      column(
        (t) =>
          polar(
            a,
            span * (1 - (1 - t) ** 5) + 0.013 * sin(5 * t) + 0.034 * t,
            height + length * t ** 1.7,
          ),
        w * (0.57 + 0.23 * rng()),
        12,
      )
    }
  } else
    for (let i = 0; i < count; i++) {
      const a = i * turn + phase,
        r = sqrt(i / count),
        h = i ? 0.99 - r * 0.24 + random() * 0.188 : 1
      column(
        (t) =>
          polar(
            a,
            r * (w * sqrt(count) * 0.91 + t * (f === 'pipe' ? 0.275 : 0.128)) + 0.026 * t * t,
            h * t,
          ),
        w * (1 + 0.17 * random()),
        f === 'wool' ? 17 : 10,
        !i,
      )
    }
}

// Euphorbia caducifolia. Stems fork outwards at a joint and turn back
// towards the vertical. Keep the elbows and five angled ribs at low LOD.
function thor({ m, phase, base, accent, varied, rng, random, sweep, stem, bead, close }) {
  function arm(at, a, height, reach, width, forks) {
    const side = polar(a + pi / 2)
    const bend = random() * 0.039
    const path = (t) =>
      at
        .clone()
        .add(polar(a, reach * (1 - (1 - t) ** 3), height * t))
        .addScaledVector(side, bend * sin(5 * t) * t)
    const length = 4 + round(13 * height)
    const tone = varied(mix(base, accent, 0.08 + 0.25 * rng()))
    // A separate cap keeps the tips blunt when LOD removes stem rings.
    const rows = close ? length * 3 : length
    sweep(path, (t) => width * (1 - 0.19 * t) * (1 - 0.11 * cos(t * pi * length)), tone, {
      rows,
      cols: close ? 20 : 10,
      minRows: 4,
      minCols: 5,
      sculpt: (pt, centre, t, angle) => pt.lerp(centre, -0.16 * cos(5 * angle)),
      paint: (t, angle, c) =>
        shade(mix(c, accent, t ** 5 * 0.47), 0.79 + 0.22 * t + 0.19 * cos(5 * angle)),
    })
    bead(path(1), width * 0.84, width * 0.81, mix(tone, accent, 0.47), { rows: 4, cols: 10, tile: 0 })
    if (close) {
      // Paired short stipular spines, omitted by the distant mesh.
      for (let k = 1; k < length; k++) {
        const t = k / length
        const ray = polar(a + (k * tau) / 5)
        const joint = shift(path(t), ray, width * 0.73)
        for (const sign of [-1, 1]) {
          const tip = shift(joint, ray, width * 0.62).addScaledVector(up, sign * width * 0.28)
          stem(joint, tip, width * 0.068, width * 0.004, accent, { cols: 3, fine: true })
        }
      }
    }
    for (let j = 0; j < forks; j++) {
      const t = 0.26 + (0.41 * (j + rng())) / forks
      arm(
        path(t),
        a + (j % 2 ? -1 : 1) * (0.87 + rng()),
        height * (1 - t) * (0.62 + rng() * 0.43),
        0.074 + rng() * 0.095,
        width * 0.79,
        0,
      )
    }
  }
  for (let i = 0; i < m.count; i++) {
    const a = phase + turn * i + random() * 0.18
    const u = sqrt(i / m.count)
    arm(
      polar(a, u * 0.24),
      a,
      0.99 - 0.35 * u * u + random() * 0.13,
      u * (0.21 + 0.18 * rng()),
      m.width * (0.94 + 0.17 * random()),
      2 + (i % 2),
    )
  }
}

export function succulent(b) {
  if (b.m.form === 'thor') return thor(b)
  const {
    patch,
    bead,
    stem,
    blade,
    bloom,
    phase,
    base,
    accent,
    rng,
    random,
    close,
    varied,
    m: { form: f, count, width: w },
  } = b
  if (f === 'pearls' || f === 'sedum') {
    for (let i = 0; i < count; i++) {
      const a = phase + i * turn,
        l = i ? 0.54 + 0.46 * rng() : 1
      const path = (t) =>
        polar(a, 0.045 + 0.22 * sqrt(t) + 0.06 * sin(t * 6 + i) * t, 1 - l * t + 0.066 * sin(2 * pi * t))
      b.sweep(path, 0.006, base, { rows: 14, cols: 5 })
      for (let k = 0; k < l * (f === 'pearls' ? 18 : 61); k++) {
        const pt = path(k / (l * (f === 'pearls' ? 18 : 61))),
          dir = polar(k * turn, 0.8, -0.6)
        bead(
          shift(pt, dir, w * 0.79),
          w * 0.83,
          w * (f === 'pearls' ? 0.92 : 1.68),
          varied(mix(base, accent, rng() * 0.44)),
          { axis: dir, cols: close ? 9 : 5, rows: close ? 6 : 4 },
        )
      }
    }
    return
  }
  if (f === 'lithops') {
    for (let i = 0; i < count; i++) {
      const a = phase + i * turn,
        pt = polar(a, sqrt(i) * 0.545, 0.28 + rng() * 0.056)
      for (const side of [-1, 1]) {
        const core = shift(pt, polar(a), side * w * 0.69)
        b.sweep(
          (t) => shift(core, up, t * 0.51),
          (t) => w * (1 + 0.163 * sin(pi * t)) * sqrt(1 - 0.999 * t ** 38),
          varied(base),
          {
            rows: 18,
            cols: 15,
            minRows: 5,
            sculpt: (p, c) => p.addScaledVector(polar(a), -0.36 * p.clone().sub(c).dot(polar(a))),
            paint: (t, x, c) => shade(c, 0.7 + 0.43 * t + 0.13 * cos(7 * x + 9 * t)),
          },
        )
      }
      if (i === 0) bloom(shift(pt, up, 0.51), 0.306, accent, 19, 2, 0.21)
    }
    return
  }
  if (f === 'jade') {
    const branch = (pt, a, h, r, depth) => {
      const tip = shift(pt, polar(a), h * 0.52).addScaledVector(up, h)
      stem(pt, tip, r, r * 0.56, colour('#837858'))
      if (depth)
        for (let j = 0; j < 3; j++)
          branch(
            mix(pt, tip, 0.6 + 0.2 * j),
            a + turn * j + 0.39,
            h * (0.62 + 0.27 * rng()),
            r * 0.57,
            depth - 1,
          )
      if (depth < 2)
        for (let i = 0; i < 9; i++) {
          const axis = polar(a + i * 1.62, 0.8, 0.6)
          bead(
            shift(mix(pt, tip, 0.4 + (0.6 * i) / 8), axis, 0.046),
            w,
            0.079,
            varied(mix(base, accent, 0.13 * rng())),
            { axis, depth: 0.49 },
          )
        }
    }
    branch(origin, phase, 0.41, 0.056, 3)
    return
  }
  const long = ['agave', 'aloe', 'blueAgave'].includes(f)
  const stems = f === 'aeonium' ? 5 : f === 'chicks' ? 6 : 1
  for (let j = 0; j < stems; j++) {
    const at =
      f === 'aeonium'
        ? polar(j * turn, 0.32 * sqrt(j), 0.76 - 0.084 * j)
        : polar(j * turn, j ? 0.72 + 0.08 * rng() : 0)
    if (f === 'aeonium') stem(origin, at, 0.043, 0.024, colour('#906141'))
    const s = (j && f === 'chicks' ? 0.45 : 1) * (f === 'aeonium' ? 0.53 : 1)
    for (let i = 0; i < count; i++) {
      const t = i / count,
        a = phase + i * turn + j,
        l = s * (1 - 0.48 * t ** 3) * (0.94 + rng() * 0.12),
        h = l * (0.09 + 1.23 * t + 0.055 * random()),
        r = l * (1 - t * 0.87)
      const c = varied(base)
      const wide = ['chicks', 'aeonium', 'echeveria'].includes(f)
      const mid = (u) =>
        shift(at, polar(a), r * (u + 0.06 * sin(u * pi))).addScaledVector(
          up,
          h * u + (long ? 0.147 : -0.066) * l * sin(pi * u),
        )
      const width = (u) =>
        s *
        w *
        (0.012 +
          (wide ? sin(pi * u) ** 0.54 * (0.65 + u) : (0.7 + 0.48 * sin(u * pi)) * (1 - u) ** 0.52))
      const side = polar(a + pi / 2)
      patch(
        close ? 16 : 10,
        close ? 12 : 8,
        1,
        (x, u) => {
          const theta = x * tau,
            q = cos(theta),
            y = sin(theta)
          const point = shift(mid(u), side, width(u) * q)
            .addScaledVector(up, width(u) * (0.27 * q * q + 0.27 * y))
            .addScaledVector(polar(a), -width(u) * 0.27 * y * t)
          let amount =
            f === 'zebra'
              ? 0.81 * max(0, cos(53 * u + 5 * q)) ** 6
              : f === 'victoria'
                ? abs(q) ** 16 * 0.91
                : wide
                  ? clamp(u ** 5 + 0.39 * abs(q) ** 8)
                  : 0.25 * u
          if (f === 'aeonium') amount = 0.63 * t ** 5
          return [point, shade(mix(c, accent, amount), 0.62 + 0.49 * u + 0.12 * y)]
        },
        { wrap: true, minRows: 4, minCols: 5 },
      )
      if (long && close)
        for (let k = 1; k < 11; k++)
          for (const sign of [-1, 1]) {
            const u = k / 12,
              pt = shift(mid(u), side, width(u) * sign)
            stem(
              pt,
              shift(pt, side, sign * w * 0.15).addScaledVector(polar(a), 0.023),
              0.005,
              0.0003,
              colour('#d6c791'),
              { cols: 3, fine: true },
            )
          }
    }
  }
  if (f === 'aloe') {
    stem(origin, up.clone().multiplyScalar(1.44), 0.014, 0.008, base)
    for (let k = 0; k < 34; k++)
      bead(polar(k * turn, 0.037, 1 + k * 0.013), 0.021, 0.075, varied(accent), {
        axis: polar(k * turn, 0.6, 0.8),
        cols: 6,
      })
  }
}

import { Vector3, Color } from 'three'
import { flutterGrid } from '../leaf-wind.js'
import { frame } from '../plants/surfaces.js'
export const pi = Math.PI,
  tau = pi * 2,
  turn = pi * (3 - Math.sqrt(5))
export const v = (x = 0, y = 0, z = 0) => new Vector3(x, y, z)
export const up = v(0, 1, 0),
  origin = v()
export const polar = (a, r = 1, y = 0) => v(Math.cos(a) * r, y, Math.sin(a) * r)
export const shift = (pt, dir, s) => pt.clone().addScaledVector(dir, s)
export const mix = (a, b, t) => a.clone().lerp(b, t)
export const shade = (c, x) => c.clone().multiplyScalar(x)
export const colour = (hex) => new Color(hex)
export const clamp = (x) => Math.min(1, Math.max(0, x))
const { sin, cos, abs, max, round, sqrt } = Math

// Every surface is a regular grid with its own minimum sampling rate. U crosses
// the leaf or wraps the stem. V follows growth. Keep the UV split but weld normals.
export function makeBrush(batch, p, m, rng) {
  const grids = [],
    seams = []
  const close = p.detail === 'closeup',
    random = () => rng() * 2 - 1
  const base = colour(p.leaf),
    accent = colour(p.tips),
    phase = rng() * tau
  const varied = (c, k = 0.28) => shade(c, 1 + random() * p.variation * k)
  function patch(
    rows,
    cols,
    tile,
    sample,
    { wrap = false, minRows = 1, minCols = 1, fine = false, flutter = false } = {},
  ) {
    const start = batch.count
    // Rows and columns use six bits each. Bits 12 and 13 mark fine details and closed cross sections.
    const flags = (fine ? 4096 : 0) | (wrap ? 8192 : 0) | (flutter ? flutterGrid : 0)
    grids.push(rows, cols, minRows * 64 + minCols + flags)
    for (let j = 0; j <= rows; j++) {
      const t = j / rows
      for (let i = 0; i <= cols; i++) {
        const u = i / cols
        const [pt, c] = sample(wrap && i === cols ? 0 : u, t, j, i)
        const k = batch.count
        batch.vertex(
          pt,
          up,
          ((tile % 2) + 0.024 + 0.952 * u) / 2,
          ((tile >> 1) + 0.024 + 0.952 * t) / 2,
          c,
        )
        if (j && i) batch.quad(k - cols - 2, k - cols - 1, k, k - 1)
      }
      if (wrap) seams.push(start + j * (cols + 1), start + j * (cols + 1) + cols)
    }
  }
  // Parallel transport prevents a sudden half turn near the vertical on elbowed stems.
  function sweep(
    path,
    radius,
    c,
    {
      rows = 6,
      cols = close ? 10 : 7,
      tile = 0,
      sculpt,
      paint,
      minRows = 2,
      minCols = 3,
      fine = false,
    } = {},
  ) {
    let centre, axis, side, other, r
    patch(
      rows,
      cols,
      tile,
      (u, t, j, i) => {
        if (!i) {
          centre = path(t)
          axis = path(Math.min(1, t + 0.001))
            .sub(path(Math.max(0, t - 0.001)))
            .normalize()
          if (axis.lengthSq() < 0.1) axis.copy(up)
          if (!side || abs(axis.dot(side)) > 0.998) side = frame(axis)(0)
          else side.addScaledVector(axis, -axis.dot(side)).normalize()
          other = axis.clone().cross(side)
          r = typeof radius === 'function' ? radius(t) : radius
        }
        const a = u * tau
        const pt = shift(centre, side, cos(a) * r).addScaledVector(other, sin(a) * r)
        const point = sculpt ? sculpt(pt, centre, t, a, axis, side, other) : pt
        return [point, paint ? paint(t, a, c, point) : shade(c, 0.78 + 0.26 * t)]
      },
      { wrap: true, minRows, minCols, fine },
    )
  }
  function stem(a, b, r, s, c, opts = {}) {
    sweep(
      (t) => mix(a, b, t),
      (t) => r + (s - r) * t,
      c,
      { rows: 1, cols: close ? 7 : 5, minRows: 1, ...opts },
    )
  }
  function bead(at, w, h, c, opts = {}) {
    const {
      axis = up,
      rows = close ? 7 : 5,
      cols = close ? 11 : 8,
      depth = 1,
      angle = 0,
      tile = 3,
      shape,
      paint,
      fine = false,
    } = opts
    const ring = frame(axis)
    patch(
      rows,
      cols,
      tile,
      (u, t) => {
        const a = u * tau,
          lat = pi * (t - 0.5),
          z = sin(lat),
          r = w * max(0.004, cos(lat)) * (shape ? shape(z, a) : 1)
        const pos = shift(at, axis, h * z)
          .addScaledVector(ring(angle), cos(a) * r)
          .addScaledVector(ring(angle + pi / 2), sin(a) * r * depth)
        return [pos, paint ? paint(t, a, c, pos) : shade(c, 0.79 + 0.31 * t)]
      },
      { wrap: true, minRows: opts.minRows ?? 2, minCols: opts.minCols ?? 4, fine },
    )
  }
  // The midvein is independent of the lamina. Positive arch curves a drooping blade
  // up and then down. An explicit edge function supports lobes and deep sinuses.
  function blade(at, a, length, rise, width, c, opts = {}) {
    const {
      rows = close ? 12 : 7,
      cols = close ? 6 : 4,
      tile = 1,
      arch = 0.1 * length,
      fold = 0.18,
      curve = 0.0,
      twist = 0.0,
      power = 0.72,
      flare = 0,
      edge,
      paint,
      ripple = 0,
      mid,
      axis = up,
      fine = false,
      minRows = 3,
      minCols = 2,
    } = opts
    const d = typeof a === 'number' ? polar(a) : a
    const side = d.clone().cross(axis).normalize()
    const n = side.clone().cross(d).normalize()
    const tint = varied(c, 0.2)
    const path =
      mid ??
      ((t) =>
        shift(at, d, length * t)
          .addScaledVector(axis, rise * t + arch * 4 * t * (1 - t))
          .addScaledVector(side, curve * t * t))
    patch(
      rows,
      cols,
      tile,
      (u, t) => {
        const x = u * 2 - 1,
          b = abs(x)
        const w =
          width *
          (0.012 + max(0, sin(pi * t)) ** power * (1 + flare * (t - 0.5))) *
          (edge ? edge(t, x) : 1)
        const pt = path(t)
          .addScaledVector(side, x * w * cos(t * twist))
          .addScaledVector(n, w * (fold * x * x + x * sin(t * twist) + ripple * sin(17 * t + 5 * x) * b))
        const col = shade(tint, (0.59 + 0.54 * sqrt(t)) * (1 - 0.095 * b + 0.05 * cos(7 * x + 6 * t)))
        return [pt, paint ? paint(t, x, col) : col]
      },
      { minRows, minCols, fine, flutter: opts.flutter },
    )
    return path(1)
  }
  function bloom(at, r, c, petals = 8, layers = 1, cup = 0.2, options = {}) {
    const { axis = up, heart = colour('#e9af32'), point = 0.55, spread = 1, small = false } = options
    const dir = frame(axis)
    for (let l = 0; l < layers; l++) {
      const k = l / layers,
        n = max(3, round(petals * (1 - 0.35 * k)))
      for (let i = 0; i < n; i++) {
        const a = phase + ((i + 0.04 * random()) * tau) / n + l * turn
        const radius = r * (1 - 0.73 * k) * (0.97 + 0.055 * random())
        blade(
          shift(at, axis, k * r * 0.13),
          dir(a),
          radius * spread,
          (cup + 0.74 * k + 0.065 * random()) * r,
          radius * Math.min(0.67, 4.25 / n),
          shade(c, 1 - 0.28 * k),
          {
            axis,
            tile: 2,
            arch: r * (0.095 - 0.32 * k),
            fold: 0.33,
            power: point,
            flare: 0.37,
            twist: random() * 0.28,
            ripple: 0.055,
            cols: small ? 2 : close ? 6 : 4,
            rows: small ? 4 : close ? 9 : 6,
            flutter: options.flutter,
            fine: l >= 2,
            minRows: 2,
          },
        )
      }
    }
    bead(at, r * 0.245, r * 0.206, heart, { axis, rows: 4, cols: 8 })
    if (close && !small && layers < 3)
      for (let i = 0; i < 16; i++) {
        const pt = shift(at, dir(i * turn), 0.22 * r * sqrt(i / 16)).addScaledVector(
          axis,
          r * (0.2 + 0.1 * rng()),
        )
        bead(pt, r * 0.043, r * 0.061, varied(heart), { cols: 4, rows: 3, fine: true })
      }
  }
  function finish() {
    const g = batch.geometry()
    const pos = g.attributes.position
    g.computeBoundingBox()
    const { min, max } = g.boundingBox,
      cy = p.mount ? 0 : min.y,
      cx = p.mount ? 0 : (min.x + max.x) / 2,
      cz = p.mount ? 0 : (min.z + max.z) / 2
    const s = p.height / (max.y - min.y)
    const scale = s * p.spread * (p.variant === 'compact' ? 0.67 : p.variant === 'spreading' ? 1.42 : 1)
    for (let i = 0; i < pos.count; i++) {
      const y = (pos.getY(i) - cy) * s
      pos.setXYZ(i, (pos.getX(i) - cx) * scale + y * p.lean, y, (pos.getZ(i) - cz) * scale)
    }
    g.computeVertexNormals()
    const normal = g.attributes.normal,
      vec = v(),
      other = v()
    for (let i = 0; i < seams.length; i += 2) {
      const a = seams[i],
        b = seams[i + 1]
      vec.fromBufferAttribute(normal, a).add(other.fromBufferAttribute(normal, b)).normalize()
      normal.setXYZ(a, ...vec)
      normal.setXYZ(b, ...vec)
    }
    g.computeBoundingBox()
    g.computeBoundingSphere()
    g.lodGrids = Uint16Array.from(grids)
    return { foliage: g, leaves: grids.length / 3 }
  }
  return {
    patch,
    stem,
    sweep,
    bead,
    blade,
    bloom,
    finish,
    phase,
    base,
    accent,
    close,
    random,
    rng,
    varied,
    m,
    p,
  }
}

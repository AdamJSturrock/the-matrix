import { fernSurfaces } from './fern-surfaces.js'
import { Color, Vector3 } from 'three'
import { fernCover } from './ferns.js'
import { projectedAtlas } from './crop-atlas.js'

const { PI, sin, cos, pow, abs, max, min, sqrt } = Math
const up = new Vector3(0, 1, 0)
const turn = PI * (3 - sqrt(5))
const offset = (p, d, r) => p.clone().addScaledVector(d, r)
const mix = (a, b, t) => a.clone().lerp(b, t)
const clamp = (t) => max(0, min(t, 1))
const bronze = new Color('#926133')
const straw = new Color('#b98e4b')
const charcoal = new Color('#382720')
const purple = new Color('#6b2942')

// Work in units of mature height. Apply the same stem, pinna and blade
// commands to a mesh buffer or the multi-angle atlas rasteriser.
function drawFern(batch, p, s, rng) {
  const f = s.form
  const fresh = p.variant === 'unfurling',
    dry = p.variant === 'dry'
  const count = p.density
    ? max(
        1,
        Math.round(
          p.density * s.count * (p.variant === 'sparse' ? 0.55 : p.variant === 'lush' ? 1.32 : 1),
        ),
      )
    : 0
  const start = rng() * 2 * PI
  const jitter = () => (rng() - 0.5) * p.variation * 2
  const green = new Color(p.leaf).lerp(straw, dry ? 0.81 : 0)
  const tip = new Color(p.tips).lerp(straw, dry ? 0.91 : 0)
  const maiden = f === 'delta' || f === 'pedatum'
  const strap = f === 'nest' || f === 'tongue'
  const lobed = f === 'blue' || f === 'paw'
  const fine = ['lady', 'copper', 'painted', 'leather', 'bracken', 'royal'].includes(f)
  // Vary surface placement independently of the shape RNG. Each species
  // uses three blade tiles, with the remaining tile reserved for stipes.
  const seams = []
  let surface = p.seed
  function bladeTile() {
    const tile = (surface + Math.floor(surface * 0.618)) % 3
    surface++
    return tile === 2 ? 3 : tile
  }
  let focus
  // Each row joins only the preceding row, so a projection needs no mesh
  // allocation. The four material panels stay clear of the three LOD views.
  function vertex(pos, col, panel, u, v, i, j, n) {
    batch.vertex(
      pos,
      up,
      0.5 + 0.25 * ((panel % 2) + 0.05 + 0.9 * u),
      0.5 + 0.25 * ((panel >> 1) + 0.05 + 0.9 * v),
      col,
    )
    if (i && j) {
      const k = batch.count - 1
      batch.quad(k - n - 2, k - n - 1, k, k - 1)
    }
  }
  function stem(path, side, r0, r1, col, rows, sides = 5) {
    for (let j = 0; j <= rows; j++) {
      const t = j / rows
      const base = path(t)
      const tangent = path(min(t + 0.002, 1))
        .sub(path(max(t - 0.002, 0)))
        .normalize()
      const normal = tangent.clone().cross(side).normalize()
      const across = normal.clone().cross(tangent)
      const r = r0 + (r1 - r0) * t
      for (let i = 0; i <= sides; i++) {
        const a = (2 * PI * i) / sides
        const point = offset(base, across, r * cos(a)).addScaledVector(normal, r * sin(a))
        vertex(
          point,
          col.clone().multiplyScalar(0.69 + 0.32 * t + 0.12 * cos(a)),
          2,
          i / sides,
          t,
          i,
          j,
          sides,
        )
      }
    }
  }
  // Smallest divisions. A radial fan has a narrow attachment and scalloped
  // outer edge. Feather-shaped segments instead taper into a fine point.
  function segment(root, axis, normal, len, width, col, style, roll) {
    const across = axis.clone().cross(normal).normalize()
    const fan = style === 'fan',
      round = style === 'round',
      serrated = style === 'saw'
    const panel = bladeTile()
    const phase = 57 * root.y + 31 * root.x - 23 * root.z
    const twist = p.variation * sin(phase)
    const rows = fan ? 5 : serrated ? 10 : round ? 6 : 5,
      cols = fan ? 12 : 2
    for (let j = 0; j <= rows; j++) {
      const t = round ? 0.5 - 0.5 * cos((PI * j) / rows) : j / rows
      const span = fan
        ? 0.05 + 0.88 * sin(1.77 * t)
        : 0.025 +
          pow(max(0, sin(PI * t)), round ? 0.37 : serrated ? 0.54 : 0.62) *
            (1.19 - 0.46 * t) *
            (serrated && j % 2 ? 0.81 : 1)
      for (let i = 0; i <= cols; i++) {
        const x = (2 * i) / cols - 1
        const notch = fan ? 0.31 * x * x * t + 0.108 * pow(0.5 + 0.5 * cos(x * 4 * PI), 3) * t ** 4 : 0
        const lobule = style === 'small' ? 1 + 0.12 * sin(j * PI * 0.92 + x * 1.74 + roll * 4) : 1
        const edge = width * x * span * lobule * (1 + 0.078 * twist * sin(9 * t + x))
        const point = offset(
          root,
          axis,
          len * (t - notch) + edge * ((fan ? -0.04 : 0.14) * x + 0.09 * roll),
        )
          .addScaledVector(across, len * 0.069 * sin(t * PI) * sin(roll * 8))
          .addScaledVector(across, edge)
          .addScaledVector(
            normal,
            len * (0.061 * sin(PI * t) - 0.072 * t * t) +
              edge * (roll + 0.15 * x + twist * (0.54 * t - 0.11)),
          )
        const c = col
          .clone()
          .multiplyScalar((0.74 + 0.37 * t) * (0.96 - 0.084 * x * x + 0.04 * sin(13 * t + roll)))
        c.r *= 1 + 0.16 * twist
        c.b *= 1 - 0.18 * twist
        if (f === 'painted' && !dry) {
          c.lerp(green, 0.48 * t ** 2)
          c.lerp(purple, 0.43 * (1 - t) ** 3)
        }
        vertex(point, c, panel, i / cols, t * (0.93 + 0.07 * cos(phase)), i, j, cols)
      }
    }
  }
  // Blue star and kangaroo ferns keep a continuous central blade. The
  // outer lobes reach forward along the midrib, never across the next lobe.
  function simpleBlade(path, side, normal, begin, col, phase, scale) {
    const juvenilePaw = f === 'paw' && sin(phase * 2.6) > 0.24
    const pairs = f === 'paw' ? max(1, 2 + Math.round(1.54 * jitter())) : s.pairs
    // Lay a long blade across all three tiles, keeping the same triangle
    // count as a continuous strip. Duplicate only the two UV boundaries.
    const rows = lobed ? pairs * 6 + 6 : 24
    const cols = 12
    const handedness = sin(phase) < 0 ? -1 : 1
    for (let section = 0; section < 3; section++) {
      const panel = section === 2 ? 3 : section
      if (section && batch.pos) seams.push([batch.count, cols + 1])
      for (let j = 0; j <= rows; j++) {
        const t = (section + j / rows) / 3,
          u = begin + (1 - begin) * t
        const mid = path(u),
          n = normal(u)
        const angle = phase + u * 4
        const along = path(min(1, u + 0.006))
          .sub(path(max(0, u - 0.006)))
          .normalize()
        for (let i = 0; i <= cols; i++) {
          // Concentrate two narrow rows at the midrib. A continuous blade
          // removes the cylindrical stem that used to sit on the lamina.
          const across = (2 * i) / cols - 1
          const x = Math.sign(across) * pow(abs(across), 1.62)
          const a = abs(x)
          const lobe = pow(
            0.5 + 0.5 * cos(2 * PI * (pairs * t + 0.058 * sin(7 * t) + 0.138 * Math.sign(x))),
            0.82,
          )
          const finger = juvenilePaw ? 0 : lobe * clamp((0.84 - t) * 7) * clamp(t * 12)
          const cut = lobed ? (0.224 + 0.91 * finger) * (0.95 + 0.24 * sin(phase + t * 14 + 3 * x)) : 1
          const heart = f === 'tongue' ? 1.34 - 0.6 * t : f === 'nest' ? 0.59 + 0.85 * t : 1
          const span =
            s.width *
            scale *
            cut *
            heart *
            (0.012 + pow(max(0, sin(PI * t)), f === 'tongue' ? 0.33 : 0.53))
          const wave = (33 + 4 * sin(phase)) * t + phase + 2.3 * x + 0.9 * sin(14 * t + phase)
          const ripple = sin(wave) + 0.27 * sin(1.84 * wave + 6 * x)
          const edge = span * x * (1 + 0.046 * ripple + 0.055 * sin(11 * t + 2 * phase + x))
          const drift = lobed
            ? (0.58 + 0.85 * t) * abs(edge)
            : f === 'tongue'
              ? -0.57 * span * a * (1 - t) ** 8
              : 0
          const pos = offset(mid, side, edge).addScaledVector(
            n,
            edge * (0.24 * x + 0.32 * sin(angle) + 0.065 * cos(wave)) +
              span * (0.14 * a * a * ripple + (i === cols / 2 ? 0.023 * (1 - t) : 0)),
          )
          pos.addScaledVector(along, drift)
          const color = col
            .clone()
            .multiplyScalar((0.63 + 0.52 * sqrt(t)) * (1 + 0.04 * ripple - 0.07 * a))
          const flush = sin(8 * t + phase + 1.7 * x) * (lobed ? 0.38 : 0.58)
          color.r *= 1 + 0.22 * flush
          color.b *= 1 - 0.18 * flush
          if (i === cols / 2) {
            if (f === 'nest') color.lerp(charcoal, 0.9 * (1 - t) ** 0.75)
            else color.lerp(tip, 0.22 * (1 - t))
          }
          vertex(pos, color, panel, 0.5 + handedness * x * 0.5, j / rows, i, j, cols)
        }
      }
    }
  }
  function feather(root, d, n, len, color, style, segments, halfWidth) {
    const along = n.clone().cross(d).normalize()
    const path = (t) => offset(root, d, t * len).addScaledVector(n, 0.062 * len * sin(t * PI))
    stem(path, along, 0.0024, 0.00058, f === 'painted' ? purple : color, 5, 3)
    for (let k = 0; k < segments; k++) {
      for (const sign of [-1, 1]) {
        const t = (k + 0.44 + 0.15 * sign + 0.105 * sin(k * turn + root.x * 41)) / segments
        const v = path(t)
        const phase = k * turn + sign * 1.18 + root.y * 11
        const dir = along
          .clone()
          .multiplyScalar(sign)
          .addScaledVector(d, 0.32 + 0.54 * t + 0.08 * sin(phase))
          .normalize()
        const w =
          min(0.47 * len, halfWidth) *
          (1 - 0.43 * t) *
          (0.67 + 0.33 * sin(PI * sqrt(t))) *
          (1 + 0.091 * sin(phase))
        const tint = color.clone().multiplyScalar(0.88 + 0.23 * t + 0.07 * cos(phase))
        if (f === 'painted') tint.lerp(purple, 0.25 * (1 - t) ** 3)
        segment(
          v,
          dir,
          n,
          w,
          (len / segments) * (style === 'round' ? 0.49 : 0.5),
          tint,
          style,
          0.17 * sign + 0.18 * sin(phase),
        )
      }
    }
    segment(path(0.9), d, n, len * 0.21, len * 0.079, color, 'small', 0)
  }
  function maidenhair(path, side, d, col, open) {
    const northern = f === 'pedatum'
    const arms = northern ? 8 : 6
    for (let k = 0; k < arms; k++) {
      const sign = k % 2 ? 1 : -1
      const t = (k + 0.5) / arms
      const root = path(northern ? 0.96 : 0.31 + 0.62 * t)
      const direction = northern
        ? d
            .clone()
            .multiplyScalar(cos(sign * t * 1.82))
            .addScaledVector(side, sin(sign * t * 1.82))
        : side
            .clone()
            .multiplyScalar(sign)
            .addScaledVector(d, 0.36 + t * 0.65)
            .normalize()
      const length = (northern ? 0.44 : 0.34) * (1 - 0.33 * t) * open
      const across = up.clone().cross(direction).normalize()
      const pinna = (u) =>
        offset(root, direction, length * u)
          .addScaledVector(up, length * (0.132 * sin(PI * u) + (northern ? -0.08 : 0.17) * u))
          .addScaledVector(across, 0.14 * sign * length * u * u)
      stem(pinna, across, 0.0023, 0.0006, charcoal, 9, 4)
      const pairs = northern ? 10 : 5
      for (let j = 0; j < pairs; j++) {
        for (const flank of [-1, 1]) {
          const u = (j + 0.71 + 0.18 * flank) / pairs
          const p = pinna(u)
          const axis = across
            .clone()
            .multiplyScalar(flank)
            .addScaledVector(direction, 0.48 + 0.61 * u)
            .normalize()
          const size =
            length * (northern ? 0.115 : 0.208) * (1.14 - 0.39 * u) * (1 + 0.11 * cos(j * turn + k))
          const base = offset(p, axis, size * 0.54)
          stem((t) => mix(p, base, t), direction, 0.0013, 0.00052, charcoal, 1, 3)
          segment(
            base,
            axis,
            up,
            size,
            size * (northern ? 0.57 : 0.77) * pWidth,
            col,
            'fan',
            0.3 * sin(j * turn + k),
          )
        }
      }
    }
  }
  const pWidth = p.frondWidth
  for (let i = 0; i < count; i++) {
    const indexStart = batch.pos ? batch.triangles * 3 : 0
    const age = (i + 0.28) / count
    const fertile = (f === 'deer' || f === 'royal' || f === 'ostrich') && i < Math.floor(count * 0.19)
    const az = start + i * turn + jitter() * 0.25
    const d = new Vector3(sin(az), 0, cos(az)),
      side = new Vector3(cos(az), 0, -sin(az))
    const juvenile = count > 5 && i === Math.floor(count * 0.25) && !dry
    const open = clamp(p.unfurl * (juvenile ? 0.25 : fresh ? 0.35 + 0.59 * age : 1))
    const vigor = 1 + 0.115 * jitter()
    const base = d
      .clone()
      .multiplyScalar((f === 'bracken' ? 0.244 : f === 'nest' ? 0.099 : 0.055) * sqrt(age))
    const vase = f === 'ostrich' || f === 'royal'
    const wide = f === 'boston' || f === 'deer' || f === 'tongue'
    const reach =
      s.spread *
      (maiden ? 0.54 : fine ? 0.75 : 0.86) *
      (fertile ? 0.19 : 0.14 + 0.86 * pow(age, 0.68)) *
      (0.25 + 0.75 * open) *
      vigor
    const slope = fertile
      ? 0.15
      : maiden
        ? 0.38
        : vase
          ? 0.51
          : f === 'sword'
            ? 0.825
            : wide
              ? 0.89
              : 0.765
    const end = (0.899 - slope * age * min(1.04, p.frondArch) * open) * vigor * (0.69 + 0.31 * open)
    const lift =
      (fertile
        ? 0.041
        : maiden
          ? 0.108
          : f === 'boston'
            ? 0.16 + 0.198 * age
            : f === 'deer'
              ? 0.08 + 0.108 * age
              : 0.084 + 0.166 * age) *
      p.frondArch *
      open
    const skew = 0.124 * jitter()
    const path = (t) =>
      offset(base, d, reach * t * (0.64 + 0.36 * t))
        .addScaledVector(up, max(0.018 * t, end * t + lift * sin(PI * t)))
        .addScaledVector(side, skew * sin(PI * t))
    const tangent = (t) =>
      path(min(1, t + 0.002))
        .sub(path(max(0, t - 0.002)))
        .normalize()
    const normal = (t) => tangent(t).cross(side).normalize()
    const freshMix =
      f === 'copper' ? clamp(1.2 - 3.4 * age) : f === 'painted' ? 0.74 : 0.025 + 0.29 * (1 - age) ** 1.4
    const color = mix(green, tip, freshMix).multiplyScalar(1.06 - 0.21 * age + 0.32 * jitter())
    const hue = sin(az * 3.1) * p.variation * (lobed ? 0.51 : 1)
    color.r *= 0.89 + 0.24 * hue
    color.b *= 1.13 - 0.27 * hue
    const stemColor = maiden
      ? charcoal
      : f === 'painted'
        ? purple
        : fertile && f !== 'deer'
          ? bronze
          : mix(green, tip, 0.44)
    const thick = maiden ? 0.0025 : strap ? 0.008 : 0.0048
    const bare = (strap || lobed) && open > 0.064
    if (bare)
      stem(
        (t) => path(t * s.stipe),
        side,
        thick,
        thick * 0.68,
        stemColor,
        max(3, Math.ceil(28 * s.stipe)),
      )
    else stem(path, side, thick, thick * 0.19, stemColor, 28)
    const scale = (0.25 + 0.75 * open) * pWidth * vigor
    if (open < 0.99) {
      const top = path(1),
        axis = tangent(1),
        n = normal(1)
      const radius = (0.012 + 0.048 * (1 - open)) * (maiden ? 0.68 : 1)
      const curl = (t) => {
        const a = t * PI * 3.39,
          r = radius * (1 - 0.89 * t)
        return offset(top, n, radius - r * cos(a)).addScaledVector(axis, r * sin(a))
      }
      stem(curl, side, radius * 0.157, radius * 0.094, tip, 38, 6)
    }
    if (open > 0.064) {
      if (strap || lobed) simpleBlade(path, side, normal, s.stipe, color, az, scale)
      else if (maiden) maidenhair(path, side, d, color, open)
      else {
        const pairs = max(3, Math.round(s.pairs * (0.69 + 0.31 * open)))
        for (let k = 0; k < pairs; k++)
          for (const sign of [-1, 1]) {
            const stagger = 0.12 * sin(k * turn + sign + az)
            const v = 1 - pow(1 - (k + 0.47 + 0.135 * sign + stagger) / pairs, fine ? 1.08 : 1.25)
            const u = s.stipe + (1 - s.stipe) * v
            const root = path(u),
              axis = tangent(u),
              n = normal(u)
            const pitch = (f === 'sword' ? 0.41 : f === 'royal' ? 0.48 : 0.21) + 0.7 * stagger
            const dir = side
              .clone()
              .multiplyScalar(sign)
              .addScaledVector(axis, pitch + 0.45 * v * v)
              .addScaledVector(n, 0.16 * sin(az + v * 6) + 0.55 * stagger)
              .normalize()
            const shape =
              f === 'ostrich'
                ? pow(sin(PI * v), 0.58) * (0.48 + 0.94 * v)
                : f === 'bracken' || f === 'leather'
                  ? 1.32 - 1.19 * v
                  : f === 'deer'
                    ? pow(sin(PI * v), 0.43)
                    : (0.55 + 0.48 * pow(sin(PI * v), 0.67)) * (1 - 0.86 * v ** 4)
            const length = max(0.006, s.width * scale * shape * (1 + 0.14 * jitter()))
            const col = shadePinna(color, v, k, sign)
            if (fertile && (f !== 'royal' || v > 0.58)) {
              const spores = f === 'deer' ? col : bronze
              if (f === 'royal') feather(root, dir, n, length * 0.57, spores, 'round', 5, 0.026)
              else
                segment(
                  root,
                  dir,
                  n,
                  length * (f === 'deer' ? 0.58 : 0.31),
                  f === 'ostrich' ? 0.014 : 0.008,
                  spores,
                  'small',
                  0,
                )
            } else if (fine) {
              const divisions = f === 'royal' ? 5 : f === 'bracken' ? 10 : f === 'lady' ? 6 : 7
              const halfWidth =
                (f === 'royal' ? 0.056 : f === 'lady' ? 0.036 : f === 'bracken' ? 0.056 : 0.045) *
                scale *
                (0.56 + 0.44 * shape)
              feather(
                root,
                dir,
                n,
                length,
                col,
                ['copper', 'royal', 'leather'].includes(f) ? 'round' : 'small',
                divisions,
                halfWidth,
              )
            } else {
              const width =
                (f === 'sword' ? 0.013 : f === 'deer' ? 0.018 : f === 'boston' ? 0.016 : 0.015) *
                scale *
                (0.56 + 0.44 * shape)
              segment(
                root,
                dir,
                n,
                length,
                width,
                col,
                f === 'sword' || f === 'ostrich' ? 'saw' : 'round',
                0.33 * sin(u * 7 + az + 0.65 * sign),
              )
            }
          }
      }
    }
    if (batch.pos && !fertile && !juvenile) {
      const score = d.z - 0.48 * abs(age - 0.55)
      if (!focus || focus.score < score) {
        const t = maiden ? 0.86 : strap ? 0.51 : 0.62
        const point = path(t)
        const view = normal(t)
          .addScaledVector(up, 0.62)
          .addScaledVector(d, strap ? 0.35 : 1.18)
          .normalize()
        focus = {
          score,
          point,
          view,
          radius: max(0.13, s.width * scale * (fine ? 0.95 : strap ? 2.18 : 1.35)),
          range: [indexStart, batch.triangles * 3 - indexStart],
        }
      }
    }
  }
  function shadePinna(col, t, k, sign) {
    const c = col.clone().multiplyScalar((0.83 + 0.25 * t) * (1 + 0.076 * sin(k * turn + sign)))
    if (f === 'painted') c.lerp(green, 0.28 * pow(sin(PI * t), 2))
    return c
  }
  return { count, focus, seams }
}
export function growFern(p, batch, rng) {
  const s = fernCover[p.species]
  const { count, focus, seams } = drawFern(batch, p, s, rng)
  const foliage = batch.geometry()
  const width = p.spread / s.spread
  const transform = (point) =>
    point.set(point.x * width + point.y * p.lean, point.y, point.z * width).multiplyScalar(p.height)
  const position = foliage.attributes.position
  const pos = new Vector3()
  for (let i = 0; i < position.count; i++) {
    transform(pos.fromBufferAttribute(position, i))
    position.setXYZ(i, pos.x, pos.y, pos.z)
  }
  if (focus) {
    foliage.userData.frondFocus = [
      ...transform(focus.point),
      focus.radius * p.height * max(0.68, width),
      ...focus.view,
    ]
    foliage.userData.frondRange = focus.range
  }
  foliage.computeBoundingSphere()
  foliage.computeVertexNormals()
  // UV boundaries must not break the smooth highlight across a blade.
  const normals = foliage.attributes.normal
  const other = new Vector3()
  for (const [start, width] of seams) {
    for (let k = start; k < start + width; k++) {
      pos
        .fromBufferAttribute(normals, k)
        .add(other.fromBufferAttribute(normals, k - width))
        .normalize()
      normals.setXYZ(k, pos.x, pos.y, pos.z)
      normals.setXYZ(k - width, pos.x, pos.y, pos.z)
    }
  }
  return { foliage, leaves: count }
}

export function paintFern(out, p, s, rng, field, mesh) {
  const surface = fernSurfaces(out, p, s, field, mesh)
  drawFern(projectedAtlas(out, p, s.spread, mesh ? 3 : 4, surface), p, s, rng)
}

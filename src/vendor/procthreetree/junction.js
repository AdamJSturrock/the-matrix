import { Vector3 as V, MathUtils } from 'three'

// Locate the first unobstructed ring of a scaffold branch. Work in the
// transported trunk frame so the attachment also follows a leaning tree.
export function junction(parent, t, points, radius) {
  if (!(t > 0.05 && t < 0.97)) return
  const { path, sides, wood } = parent
  const row = t * (path.length - 1)
  const i = Math.round(row)
  const tangent = path[i + 1]
    .clone()
    .sub(path[i - 1])
    .normalize()
  const radial = (s) => new V().fromArray(wood.pos, 3 * (i * (sides + 1) + s)).sub(path[i])
  const x = radial(0)
  const r =
    (x.length() +
      radial(sides / 2).length() +
      radial(sides / 4).length() +
      radial((3 * sides) / 4).length()) /
    4
  if (radius > 0.95 * r || radius < 0.06 * r) return
  x.normalize()
  const y = tangent.clone().cross(x).normalize()
  for (let k = 1; k <= (points.length - 1) * 0.6; k++) {
    const d = points[k].clone().sub(points[0])
    const out = d.clone().addScaledVector(tangent, -d.dot(tangent))
    if (out.length() < r + 1.3 * radius) continue
    out.normalize()
    d.normalize()
    const sine = d.dot(out)
    if (sine < 0.27) return
    const rise = d.dot(tangent) / sine
    const pitch = path[i + 1].distanceTo(path[i - 1]) / 2
    const centre = row + (r * rise) / pitch
    if (centre + (1.7 * radius) / (pitch * sine) >= path.length - 1) return
    const angle = Math.atan2(out.dot(y), out.dot(x))
    const across = tangent.clone().cross(out)
    // Convert offsets around the limb into fractional trunk rows and columns.
    function footprint(offset) {
      const vertical = offset.dot(tangent) - rise * offset.dot(out)
      const bend = Math.asin(MathUtils.clamp((1.47 * offset.dot(across)) / r, -0.96, 0.96))
      return [
        MathUtils.clamp(
          centre + (vertical * (vertical < 0 ? 1.68 : 1.38) - rise * r * (1 - Math.cos(bend))) / pitch,
          0,
          path.length - 1.001,
        ),
        ((angle + bend) * sides) / (2 * Math.PI),
      ]
    }
    function project(point, surfacePoint) {
      const offset = point.clone().sub(points[0])
      const bend = Math.atan2(offset.dot(across), offset.dot(out))
      const distance = point.distanceTo(surfacePoint)
      // Continue the trunk's UVs down the sides of the collar. Roll the
      // chart over the lip rather than stretching a single texel along it.
      const vertical = offset.dot(tangent) - rise * r
      const side = offset.dot(across)
      const roll = (distance * 0.31) / Math.max(0.001, Math.hypot(side, vertical))
      const v = MathUtils.clamp(
        row + (offset.dot(tangent) - roll * vertical) / pitch,
        0,
        path.length - 1.001,
      )
      const u = ((angle + bend - (roll * side) / r) * sides) / (2 * Math.PI)
      return surface(parent, v, u, true)
    }
    const focus = [...points[0].clone().addScaledVector(d, r / sine), radius * 2.25, ...out]
    return { parent, k, d, footprint, project, focus, extra: 5 }
  }
}

// Sample the same two triangles as the trunk mesh. Unwrap before interpolation
// so a socket crossing the cylindrical UV seam doesn't smear the grain.
export function surface({ wood, sides, loops }, row, col, uvOnly = false) {
  const turn = Math.floor(col / sides)
  col -= sides * turn
  const a = Math.floor(row) * (sides + 1) + Math.floor(col)
  const u = col % 1,
    v = row % 1
  const b = a + (u > v ? 1 : sides + 1),
    c = a + sides + 2
  const w0 = 1 - Math.max(u, v),
    w1 = Math.abs(u - v),
    w2 = Math.min(u, v)
  const read = (arr, j, n = 3) => arr[a * n + j] * w0 + arr[b * n + j] * w1 + arr[c * n + j] * w2
  if (uvOnly) return { u: read(wood.uv, 0, 2) + turn * loops, v: read(wood.uv, 1, 2) }
  const vec = (arr) => new V(read(arr, 0), read(arr, 1), read(arr, 2))
  return { pos: vec(wood.pos), normal: vec(wood.nor).normalize(), tint: vec(wood.tint) }
}

export function fitJunction(
  { parent, k, d, footprint, project, extra },
  start,
  sides,
  points,
  tileHeight,
  joints,
) {
  const { wood } = parent
  const rows = k + extra
  const point = new V(),
    n = new V()
  for (let s = 0; s <= sides; s++) {
    const end = start + rows * (sides + 1) + s
    const tip = new V().fromArray(wood.pos, 3 * end)
    const offset = tip.clone().sub(points[k])
    const base = surface(parent, ...footprint(offset))
    const normal = new V().fromArray(wood.nor, 3 * end)
    const tint = new V().fromArray(wood.tint, 3 * end)
    // Leave the root just under the bark, then bend from the trunk tangent
    // plane into the original branch tangent. Keep the distal ring untouched.
    const r = offset.length()
    const root = base.pos.clone().addScaledVector(base.normal, -0.09 * r)
    const a = base.pos.clone().lerp(tip, 0.57)
    a.addScaledVector(base.normal, -a.clone().sub(base.pos).dot(base.normal) + 0.09 * r)
    const len = tip.distanceTo(root)
    const b = tip.clone().addScaledVector(d, -Math.min(0.38 * len, 1.22 * r))
    for (let j = 0; j <= rows; j++) {
      const id = start + j * (sides + 1) + s
      const t = j / rows,
        f = 1 - t,
        w = MathUtils.smoothstep(t, 0.12, 0.93)
      point
        .copy(root)
        .multiplyScalar(f * f * f)
        .addScaledVector(a, 3 * t * f * f)
        .addScaledVector(b, 3 * t * t * f)
        .addScaledVector(tip, t * t * t)
        .toArray(wood.pos, id * 3)
      n.copy(base.normal)
        .lerp(normal, w)
        .normalize()
        .toArray(wood.nor, id * 3)
      n.copy(base.tint)
        .lerp(tint, w)
        .toArray(wood.tint, id * 3)
      wood.uv[id * 2] = wood.uv[end * 2]
      wood.uv[id * 2 + 1] = wood.uv[end * 2 + 1] - (f * len) / tileHeight
      // Project the first part of the strip into the parent grain.
      const uv = project(point, base.pos)
      joints.push(id, uv.u, uv.v, 1 - MathUtils.smoothstep(t, 0.06, 0.55))
    }
  }
}

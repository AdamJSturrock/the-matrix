import { Color, Vector3 } from 'three'
import { branchletShoot } from './branchlet.js'
import { spruceShoot } from './spruce.js'
import { pineShoot } from './pine.js'

const { min, max } = Math
const point = (a, axis, distance) => a.clone().addScaledVector(axis, distance)
export function coniferShoot(p, profile, tile) {
  if (profile.branchlet) return branchletShoot(p, profile, tile)
  return profile.pine ? pineShoot(p, profile, tile) : spruceShoot(p, profile, tile)
}

// A solid shoot replaces the focused card in Close-up mode. Use the same
// axes and lengths as the card and the existing detail material's white tile.
export function meshConifer(batch, brush, shoot, item) {
  const { base, dir, side, axis, len, green } = item
  const scale = len / shoot.length
  const world = (v) =>
    base
      .clone()
      .addScaledVector(dir, v.y * scale)
      .addScaledVector(side, v.x * scale)
      .addScaledVector(axis, v.z * scale)
  const bark = new Color('#825036')
  const bud = new Color('#ad7244')
  for (const { a, b, radius, green: living } of shoot.stems)
    brush.tube(world(a), world(b), radius * scale, radius * scale * 0.86, living ? green : bark, 4)
  for (const { b, dir: d, radius } of shoot.buds) {
    const tip = world(b)
    const direction = world(point(b, d, 1))
      .sub(tip)
      .normalize()
    brush.bead(
      point(tip, direction, radius * scale),
      direction,
      radius * scale,
      radius * scale * 1.6,
      bud,
      4,
      3,
    )
  }
  const ring = new Vector3(),
    u = new Vector3(),
    v = new Vector3(),
    w = new Vector3()
  const tint = new Color()
  for (const { a, mid, b, light, radius, flat } of shoot.needles) {
    const root = world(a),
      tip = world(b)
    // Vary the length of the woody shoot without scaling each individual
    // needle with it. A deliberate change to Leaf size still rescales both.
    tip
      .sub(root)
      .multiplyScalar(shoot.needleScale / scale)
      .add(root)
    w.subVectors(tip, root).normalize()
    const ref = flat ? axis : dir
    u.crossVectors(w, Math.abs(w.dot(ref)) < 0.9 ? ref : side).normalize()
    v.crossVectors(w, u)
    let first = batch.count
    tint.copy(green).multiplyScalar(0.58 + 0.67 * light)
    // A diamond section rooted inside the woody axis, tapering to a point.
    for (let i = 0; i < 4; i++) {
      const r = radius ? radius * (flat ? (i % 2 ? 0.18 : 0.55) : 1) : 0.00108
      ring.copy(root).addScaledVector(i % 2 ? v : u, (i < 2 ? 1 : -1) * shoot.needleScale * r)
      batch.vertex(ring, w, 0.525 + 0.06 * i, 0.535, tint)
    }
    if (mid) {
      const joint = world(mid)
        .sub(root)
        .multiplyScalar(shoot.needleScale / scale)
        .add(root)
      for (let i = 0; i < 4; i++) {
        const r = radius ? radius * (flat && i % 2 ? 0.2 : 1) : 0.00078
        ring.copy(joint).addScaledVector(i % 2 ? v : u, (i < 2 ? 1 : -1) * shoot.needleScale * r)
        batch.vertex(ring, w, 0.525 + 0.06 * i, 0.635, tint)
      }
      for (let i = 0; i < 4; i++) {
        const j = first + ((i + 1) % 4)
        batch.quad(first + i, j, j + 4, first + i + 4)
      }
      first += 4
    }
    batch.vertex(tip, w, 0.625, 0.715, tint.multiplyScalar(1.44))
    for (let i = 0; i < 4; i++) {
      const k = batch.triangles++ * 3
      batch.idx[k] = first + i
      batch.idx[k + 1] = first + ((i + 1) % 4)
      batch.idx[k + 2] = first + 4
    }
  }
}

// Project the same branches into the existing four-tile leaf atlas. Depth
// decides which needle is visible. A minimum pixel width keeps fine tips in
// 128 px previews without making the source geometry wider.
export function paintConifer(p, profile, tint, tip, { n, albedo, orm, height }, tiles) {
  // A pixel covers many differently angled needles, so a whole shoot
  // should not share one sharp specular highlight.
  const roughness = Math.sqrt(p.leafRoughness)
  // Scale leaves lie against the twig. Keep the fan's edge thick enough to
  // survive mip filtering at the same cutout threshold as individual needles.
  const layout = profile.branchlet?.layout
  const strokeWidth =
    layout === 'fan' || layout === 'cypress' || layout === 'sequoia'
      ? 0.0048
      : layout === 'alternate' || layout === 'opposite'
        ? 0.00148
        : 0.0025
  const side = n / 2
  const z = new Float32Array(side * side)
  const wood = [0.46, 0.3, 0.18]
  for (let tile = 0; tile < tiles; tile++) {
    const { stems, needles, buds, length, span } = coniferShoot(p, profile, tile)
    const ox = (tile % 2) * side,
      oy = (tile >> 1) * side
    const sx = (side * 0.495) / span,
      sy = (side * 0.99) / length
    z.fill(-Infinity)
    // Dilate the background colour through the cutout margin so a mip
    // footprint that crosses an edge doesn't sample a heavy black outline.
    for (let y = 0; y < side; y++)
      for (let x = 0; x < side; x++) {
        const i = (y + oy) * n + x + ox
        albedo[i * 4] = 255 * tint[0]
        albedo[i * 4 + 1] = 255 * tint[1]
        albedo[i * 4 + 2] = 255 * tint[2]
        albedo[i * 4 + 3] = 0
        height[i] = 0.05
        orm[i * 4] = 239
        orm[i * 4 + 1] = 255 * roughness
        orm[i * 4 + 3] = 255
      }

    function stroke(a, b, radius, light, stem = false, taper = true) {
      const x0 = side * 0.5 + a.x * sx - 0.5,
        y0 = side * 0.005 + a.y * sy - 0.5
      const dx = (b.x - a.x) * sx,
        dy = (b.y - a.y) * sy
      const inv = 1 / max(0.00001, dx * dx + dy * dy)
      const size = max(stem ? 1.26 : 0.78, radius * sy, side * (stem ? 0.0037 : strokeWidth))
      const loX = max(1, Math.ceil(x0 + min(0, dx) - size)),
        hiX = min(side - 2, Math.floor(x0 + max(0, dx) + size))
      const loY = max(1, Math.ceil(y0 + min(0, dy) - size)),
        hiY = min(side - 2, Math.floor(y0 + max(0, dy) + size))
      const fade = stem ? 0 : max(0, min(0.78, light * 0.59))
      for (let y = loY; y <= hiY; y++)
        for (let x = loX; x <= hiX; x++) {
          const u = x - x0,
            v = y - y0
          const t = max(0, min(1, (u * dx + v * dy) * inv))
          const d = (u - dx * t) ** 2 + (v - dy * t) ** 2
          const w = size * (stem || !taper ? 1 - 0.16 * t : 1 - 0.62 * t ** 4)
          if (d > w * w) continue
          const depth = a.z + (b.z - a.z) * t
          const id = y * side + x
          if (z[id] > depth) continue
          z[id] = depth
          const i = (y + oy) * n + x + ox
          const ridge = 1 - d / (w * w)
          // The centre of a spray is shaded by its younger side shoots.
          // Keep that gradient in the atlas when mipmaps merge the needles.
          const exposure = max(0, min(1, y / side + 0.8 * Math.abs(x / side - 0.5)))
          const value =
            0.57 +
            0.32 * light +
            0.13 * ridge * p.veins +
            0.18 * t +
            0.22 * exposure -
            0.12 * p.spots * (1 - light)
          for (let k = 0; k < 3; k++) {
            const c = stem ? wood[k] : tint[k] + (tip[k] - tint[k]) * fade
            albedo[4 * i + k] = 255 * c * value
          }
          albedo[4 * i + 3] = 255
          height[i] = 0.05 + 0.086 * ridge + 0.058 * light
          orm[4 * i] = 255 * min(1, 0.67 + 0.21 * light + 0.18 * exposure)
          orm[4 * i + 1] = 255 * (stem ? 0.84 : roughness + 0.06 - 0.08 * ridge)
        }
    }
    for (const { a, b, radius, green } of stems) stroke(a, b, radius, 0.38, !green, false)
    for (const { a, mid, b, light, radius = 0.00083 } of needles) {
      if (mid) stroke(a, mid, radius, light - 0.09, false, false)
      stroke(mid ?? a, b, radius, light)
    }
    for (const { b, dir, radius } of buds) stroke(b, point(b, dir, 2.2 * radius), radius, 0.74, true)
  }
}

// Rasterise the same surface stream as the close-up model. Project once per
// angle directly into the atlas, sharing a small rolling vertex buffer across
// all organs. Surface quads reference the current and previous rows only.
export function projectedAtlas({ albedo, orm, height, n }, p, spread, views, surface = null) {
  const cell = n / 2
  const stride = surface ? 8 : 6
  const depth = new Float32Array(n * n).fill(-Infinity)
  const planes = Array.from({ length: views }, (_, i) => {
    // A fourth card replaces the surface panel only in the card-only profile.
    const angle = i === 3 ? Math.PI / 2 : (i * Math.PI) / 3
    return {
      x: (i % 2) * cell,
      y: (i >> 1) * cell,
      c: Math.cos(angle),
      s: Math.sin(angle),
      points: new Float32Array(256 * stride),
    }
  })
  const scale = ((cell - 4) * 0.49) / spread
  const h = (cell - 4) * (p.variant === 'young' ? 0.66 : 0.95)
  const buf = {
    count: 0,
    vertex(pos, normal, u, v, col) {
      const k = (buf.count++ % 256) * stride
      col.convertLinearToSRGB()
      for (const { points: a, c, s } of planes) {
        a[k] = cell * 0.5 + scale * (pos.x * c + pos.z * s)
        a[k + 1] = 2 + h * pos.y
        a[k + 2] = pos.z * c - pos.x * s
        a[k + 3] = col.r * 255
        a[k + 4] = col.g * 255
        a[k + 5] = col.b * 255
        if (surface) {
          a[k + 6] = surface.origin + (u - 0.5) * surface.scale
          a[k + 7] = surface.origin + (v - 0.5) * surface.scale
        }
      }
    },
    quad(i, j, k, l) {
      if (l - i >= 256) throw RangeError('Plant surface exceeded the projection buffer')
      for (const view of planes) {
        triangle(view, i, j, k)
        triangle(view, i, k, l)
      }
    },
  }
  function triangle({ x, y, points: v }, a, b, c) {
    a = (a % 256) * stride
    b = (b % 256) * stride
    c = (c % 256) * stride
    const ax = v[a],
      ay = v[a + 1],
      ux = v[b] - ax,
      uy = v[b + 1] - ay,
      vx = v[c] - ax,
      vy = v[c + 1] - ay
    const det = ux * vy - uy * vx
    if (Math.abs(det) < 1e-7) return
    const x0 = Math.max(1, Math.floor(Math.min(ax, v[b], v[c]))),
      x1 = Math.min(cell - 2, Math.floor(Math.max(ax, v[b], v[c])))
    const y0 = Math.max(1, Math.floor(Math.min(ay, v[b + 1], v[c + 1]))),
      y1 = Math.min(cell - 2, Math.floor(Math.max(ay, v[b + 1], v[c + 1])))
    const dz = v[b + 2] - v[a + 2],
      ez = v[c + 2] - v[a + 2]
    const nx = (uy * ez - vy * dz) * scale,
      ny = (vx * dz - ux * ez) * h
    const light =
      0.81 + (0.21 * Math.abs(det + 0.32 * ny - 0.47 * nx)) / Math.sqrt(nx * nx + ny * ny + det * det)
    for (let j = y0; j <= y1; j++)
      for (let i = x0; i <= x1; i++) {
        const dx = i + 0.5 - ax,
          dy = j + 0.5 - ay
        const s = (dx * vy - dy * vx) / det,
          t = (dy * ux - dx * uy) / det,
          w = 1 - s - t
        if (s < 0 || t < 0 || w < 0) continue
        const z = v[a + 2] + dz * s + ez * t
        const pixel = (y + j) * n + x + i,
          k = pixel * 4
        if (depth[pixel] >= z) continue
        depth[pixel] = z
        for (let m = 0; m < 3; m++)
          albedo[k + m] = light * (w * v[a + 3 + m] + s * v[b + 3 + m] + t * v[c + 3 + m])
        albedo[k + 3] = 255
        orm[k] = 196 + (56 * j) / cell
        orm[k + 1] = 255 * (0.33 + 0.51 * p.roughness)
        orm[k + 3] = 255
        height[pixel] = 0.026 + 0.02 * z
        if (surface) {
          // Project pigment and roughness as well as vertex colour.
          // Keep the card normals in the plane's own tangent space.
          const u = Math.floor(w * v[a + 6] + s * v[b + 6] + t * v[c + 6])
          const vTex = Math.floor(w * v[a + 7] + s * v[b + 7] + t * v[c + 7])
          const texel = 4 * (vTex * surface.stride + u)
          for (let m = 0; m < 3; m++) albedo[k + m] *= surface.albedo[texel + m] / 255
          orm[k + 1] = surface.orm[texel + 1]
        }
      }
  }
  return buf
}

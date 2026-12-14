import { Vector3, Color, BufferAttribute } from 'three'
import { cardLayouts, isPatchMesh } from './catalog.js'

// X and star intersect at the root. Hash offsets parallel pairs so the
// silhouette retains volume. Detailed flowers cycle through the three remaining cutouts.
export function growCards(p, wood, foliage, rng) {
  const count = p.density > 0 ? cardLayouts[p.planes] : 0
  const height = p.height * (p.variant === 'short' ? 0.58 : 1)
  const width = height * p.spread
  const phase = Math.floor(rng() * 4)
  const mesh = isPatchMesh(p)
  const inset = mesh ? 0.035 : 0
  for (let i = 0; i < count; i++) {
    const angle = p.planes === 'hash' ? ((i % 2) * Math.PI) / 2 : (i * Math.PI) / count
    const side = new Vector3(Math.cos(angle), 0, Math.sin(angle))
    const normal = new Vector3(-side.z, 0, side.x)
    const offset = count === 4 ? (i < 2 ? -0.24 : 0.24) : 0
    const tile = (phase + i) % (mesh ? 3 : 4)
    const top = height * (i ? 1 + (rng() - 0.5) * p.variation * 0.28 : 1)
    const tilt = count === 1 ? 0 : (i % 2 ? 1 : -1) * 0.13
    for (let y = 0; y <= 1; y++)
      for (const x of [-1, 1]) {
        const pos = side
          .clone()
          .multiplyScalar(width * x)
          .addScaledVector(normal, width * (offset + y * tilt))
        pos.y = top * (y ? 1 : -0.025)
        pos.x += p.lean * top * y
        const n = new Vector3(0, 1, 0)
          .addScaledVector(side, x * 0.46)
          .addScaledVector(normal, 0.13)
          .normalize()
        const c = new Color().setScalar((y ? 1.14 : 0.56) * (1 + (rng() - 0.5) * p.variation * 0.33))
        foliage.vertex(
          pos,
          n,
          ((tile % 2) + 0.5 + x * (0.5 - inset)) * 0.5,
          (Math.floor(tile / 2) + inset + y * (1 - 2 * inset)) * 0.5,
          c,
        )
      }
    const base = i * 4
    foliage.quad(base, base + 1, base + 3, base + 2)
  }
  return { wood: emptyBark(wood), foliage: foliage.geometry(), leaves: count }
}
export function emptyBark(wood) {
  const bark = wood.geometry()
  bark.lodGrids = new Uint16Array()
  bark.setAttribute('joint', new BufferAttribute(new Float32Array(), 3))
  return bark
}

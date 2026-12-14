import { Color, Vector3 } from 'three'
import { surfaces } from './surfaces.js'
import { projectedAtlas } from './crop-atlas.js'
import { drawMeadow, meadowGrasses } from './meadow.js'
import { cover } from './catalog.js'

const up = new Vector3(0, 1, 0)
const radial = (a, r = 1) => new Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)
const turn = Math.PI * (3 - Math.sqrt(5))

// Generate both the near mesh and the atlas in units of tussock height.
// The old blades at the outside bend back over the foot of the clump.
function draw(batch, p, rng) {
  if (!p.density) return 0
  const s = cover[p.species]
  if (Object.hasOwn(meadowGrasses, p.species)) return drawMeadow(batch, p, s, rng)
  const { blade, tube } = surfaces(batch, { ...p, height: 1 })
  const dry = p.variant === 'dry'
  const lush = p.variant === 'lush'
  const leaf = new Color(p.leaf)
  const tip = new Color(p.tips)
  if (dry) leaf.lerp(tip, 0.78)
  const count = Math.ceil(s.count * p.density * (lush ? 1.35 : 1))
  const phase = rng() * Math.PI * 2
  for (let i = 0; i < count; i++) {
    const age = ((i + rng()) / count) ** 0.4
    const a = phase + i * turn
    const root = radial(a, age * (0.064 + rng() * 0.066))
    const d = radial(a + 0.46 * (rng() - 0.5))
    const reach = (0.046 + 0.35 * age) * (0.42 + rng() * 0.88)
    const arch = (0.216 + rng() * 0.289) * age ** 2.04
    const rise = (0.57 + 0.235 * rng()) * (1 - Math.min(1, age ** 2.4 * 1.29)) + 0.051 * rng()
    const straw = age > (lush ? 0.85 : 0.7) + 0.23 * (rng() - 0.5)
    const c = leaf.clone().lerp(tip, straw ? 0.44 + rng() * 0.56 : rng() * 0.34)
    c.multiplyScalar(0.81 + (rng() - 0.5) * p.variation)
    blade(root, up, d, reach, s.size * (0.45 + 0.82 * rng()), rise, arch, c, {
      rows: 8,
      cols: 2,
      fold: 0.48,
      shape: 0.49,
      torsion: 1.1 * (rng() - 0.5),
      phase: a,
    })
  }
  const heads = Math.ceil(p.density * (p.variant === 'seeded' ? 23 : lush ? 4 : 11))
  for (let i = 0; i < heads; i++) {
    const a = phase + i * turn
    const foot = radial(a, 0.074 * rng())
    const axis = radial(a, 0.092 + 0.282 * rng())
    axis.y = 0.77 + 0.21 * rng()
    const c = tip.clone().multiplyScalar(0.53 + 0.51 * rng())
    tube(foot, foot.clone().add(axis), 0.0024, 0.00053, c, 5)
    for (let j = 0; j < 9; j++) {
      const t = j / 9
      const start = foot.clone().addScaledVector(axis, 0.72 + 0.26 * t)
      const step = radial(a + turn * j, (0.05 + rng() * 0.079) * (1 - 0.71 * t))
      step.y = 0.032 + 0.037 * rng()
      tube(start, start.clone().add(step), 0.0012, 0.00056, c, 3)
      for (let k = 0; k < 4; k++) {
        const pos = start.clone().addScaledVector(step, 0.4 + k * 0.2)
        const end = pos.clone().add(radial(a + k * turn, 0.012 * rng()))
        end.y += 0.009 + 0.018 * rng()
        tube(pos, end, 0.0028, 0.0005, c, 4)
      }
    }
  }
  return count + heads
}

export function growTussock(p, batch, rng) {
  const leaves = draw(batch, p, rng)
  const foliage = batch.geometry()
  const pos = foliage.attributes.position
  const h = p.height * (p.variant === 'short' ? 0.58 : 1)
  const scale = (h * p.spread) / cover[p.species].spread
  const lean = p.lean + (p.variant === 'windswept' ? 0.3 : 0)
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) * h
    pos.setXYZ(i, pos.getX(i) * scale + y * lean, y, pos.getZ(i) * scale)
  }
  foliage.computeVertexNormals()
  return { foliage, leaves }
}

export function paintTussock(out, p, s, rng, views) {
  const atlas = projectedAtlas(out, p, s.spread, views)
  if (p.variant === 'windswept') {
    const vertex = atlas.vertex
    atlas.vertex = (pos, ...args) => {
      pos.x += pos.y * 0.3
      vertex(pos, ...args)
    }
  }
  draw(atlas, p, rng)
}

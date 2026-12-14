const maxSeam = (angle) => Math.max(0, Math.cos(angle)) ** 64
import { Vector3, Color } from 'three'
const { PI, cos, sin, pow, abs } = Math
const up = new Vector3(0, 1, 0)
const shifted = (p, d, x) => p.clone().addScaledVector(d, x)
const tint = (colour, t) => colour.clone().multiplyScalar(t)
// Local units are fractions of the specimen height. Orient the flower's
// frame around its own axis so lateral florets open away from the stalk.
export function frame(axis) {
  const u = new Vector3().crossVectors(axis, abs(axis.x) < 0.9 ? new Vector3(1, 0, 0) : up).normalize()
  const v = new Vector3().crossVectors(axis, u)
  return (a) => u.clone().multiplyScalar(cos(a)).addScaledVector(v, sin(a))
}

export function surfaces(batch, p) {
  function vertex(pos, panel, u, v, c) {
    batch.vertex(
      pos.multiplyScalar(p.height),
      up,
      0.5 + 0.25 * ((panel % 2) + 0.055 + 0.89 * u),
      0.5 + 0.25 * ((panel >> 1) + 0.055 + 0.89 * v),
      c,
    )
  }
  function stitch(i, w) {
    batch.quad(i - w - 2, i - w - 1, i, i - 1)
  }
  function tube(from, to, radius, tip, colour, sides = 6) {
    const normal = to.clone().sub(from).normalize(),
      dir = frame(normal)
    for (let j = 0; j <= 1; j++)
      for (let i = 0; i <= sides; i++) {
        const pos = shifted(j ? to : from, dir((i * 2 * PI) / sides), j ? tip : radius)
        vertex(pos, 0, i / sides, j, tint(colour, j ? 1.08 : 0.91))
        if (j && i) stitch(batch.count - 1, sides)
      }
  }
  function bead(center, axis, width, height, colour, sides = 7, rows = 4, fruit) {
    const dir = frame(axis)
    for (let j = 0; j <= rows; j++) {
      const a = PI * ((j + 0.016) / (rows + 0.032) - 0.5)
      const apple = fruit === 'apple'
      const z = sin(a)
      const base = shifted(center, axis, z * height * (apple ? 1 - 0.19 * z ** 10 : 1))
      for (let i = 0; i <= sides; i++) {
        const theta = (2 * PI * i) / sides
        let lobe = apple ? 1 - 0.089 * z + 0.026 * cos(5 * theta) * z * z : 1
        if (fruit === 'gooseberry') lobe = 1 + 0.049 * cos(6 * theta) * (1 - z * z)
        if (fruit === 'ribbed') lobe = 1 + 0.14 * cos(8 * theta) - 0.11 * z * z
        if (fruit === 'cone') lobe = 1 - 0.29 * z + 0.061 * cos(theta * 6 + 14 * a)
        if (fruit === 'persimmon') lobe = 1 + 0.042 * cos(4 * theta) - 0.09 * z
        if (fruit === 'pear') lobe = 1 + 0.36 * z - 0.109 * cos(z * 4)
        if (fruit === 'pear' || fruit === 'avocado') lobe *= 1 + 0.19 * z
        if (fruit === 'lemon') lobe = 1 - 0.115 * z * z + 0.032 * cos(9 * theta)
        if (fruit === 'peach' || fruit === 'apricot') lobe = 1 - 0.126 * maxSeam(theta)
        if (fruit === 'almond') lobe = 0.87 + 0.1 * cos(2 * theta) - 0.16 * z * z
        const shade = tint(colour, 0.74 + (0.4 * j) / rows)
        if (apple)
          shade.lerp(
            new Color('#f3ae46'),
            0.16 * (1 - z) * (0.5 + 0.5 * cos(theta * 3 + sin(theta * 17))),
          )
        vertex(shifted(base, dir(theta), width * cos(a) * lobe), 3, i / sides, j / rows, shade)
        if (i && j) stitch(batch.count - 1, sides)
      }
    }
  }
  // Loft a folded ribbon along a curved midrib. The arch and endpoint
  // elevations are independent so e.g. iris falls can turn back down.
  function blade(
    base,
    axis,
    dir,
    length,
    width,
    rise,
    arch,
    colour,
    {
      panel = 0,
      notch = 0,
      teeth = 0,
      shape = 0.72,
      fold = 0.18,
      flare = 0,
      ripple = 0,
      rows = 8,
      cols = 4,
      phase = 0,
      torsion = 0,
    } = {},
  ) {
    const across = dir.clone().cross(axis).normalize()
    for (let j = 0; j <= rows; j++) {
      const t = j / rows
      const edge = teeth ? 1 - 0.16 * (1 - ((teeth * t) % 1)) : 1
      const half =
        width * (0.022 + pow(Math.max(0, sin(PI * t)), shape) * (1 + flare * (t - 0.5))) * edge
      const mid = shifted(base, dir, length * t).addScaledVector(axis, rise * t + arch * 4 * t * (1 - t))
      for (let i = 0; i <= cols; i++) {
        const x = (i / cols) * 2 - 1
        const lift =
          fold * x * x + ripple * (sin(12 * t + phase + 6 * x) + 0.41 * sin(27 * t + 13 * x)) * t
        const twist = torsion * t * t
        const pos = shifted(mid, across, x * half * cos(twist)).addScaledVector(
          axis,
          half * (lift + x * sin(twist)),
        )
        if (panel === 1 && p.species === 'Chinese Pink' && i % 2)
          pos.addScaledVector(dir, -length * 0.112 * t ** 6)
        if (notch) pos.addScaledVector(dir, -length * notch * t ** 6 * (1 - x * x))
        const light =
          (0.65 + 0.48 * Math.sqrt(t)) * (1 - 0.11 * abs(x) + 0.045 * sin(x * 12 + phase + t * 6))
        const shade = tint(colour, light)
        if (panel === 1 && p.species === 'Chinese Pink' && t > 0.19 && t < 0.39 + 0.038 * cos(x * 12))
          shade.multiplyScalar(0.32)
        if (panel === 1 && p.species === 'Silk Floss Tree') {
          shade.lerp(new Color('#ffeab0'), Math.max(0, 1 - 1.76 * t))
          if (t < 0.45 && sin(57 * x + cos(19 * t)) > 0.75 && cos(48 * t + phase) > 0.35)
            shade.multiplyScalar(0.29)
        }
        if (panel === 1 && notch && t > 0.86 && abs(x) < 0.45) shade.multiplyScalar(0.46)
        if (panel === 1 && p.species === 'Blanketflower' && t < 0.68 + 0.045 * sin(6 * x))
          shade.setRGB(light * 0.63, light * 0.026, light * 0.008)
        if (panel === 1 && p.species === 'Flannel Flower' && t > 0.864)
          shade.multiply(new Color('#afbc77'))
        if (panel === 1 && p.species === 'Tidy Tips' && t > 0.71 + 0.043 * cos(5 * x))
          shade.setRGB(light, light, light * 0.94)
        if (panel === 1 && p.species === 'Royal Bluebell')
          shade.lerp(new Color('#d3d6ff'), 0.83 * (1 - t) ** 3)
        vertex(pos, panel, i / cols, t, shade)
        if (j && i) stitch(batch.count - 1, cols)
      }
    }
  }
  return { tube, bead, blade }
}

import { Vector3 } from 'three'
import { frame } from './surfaces.js'

const up = new Vector3(0, 1, 0)
const shift = (point, axis, d) => point.clone().addScaledVector(axis, d)
const turn = Math.PI * (3 - Math.sqrt(5))

// A curved, one-sided raceme. Keep the opening hollow, with the six
// tepal tips curling away from the mouth of each bell.
export function bluebells(brush, base, out, r, colour, { leaf, core, rng, s }) {
  const side = out.clone().cross(up)
  let last = base
  for (let i = 0; i < s.count; i++) {
    const t = (i + 1) / s.count
    const point = shift(base, out, 0.226 * t * t).addScaledVector(up, 0.61 * t - 0.4 * t * t)
    brush.tube(last, point, 0.0038, 0.0031, leaf, 5)
    last = point
    const axis = out
      .clone()
      .multiplyScalar(0.24 + 0.12 * rng())
      .addScaledVector(side, (i % 2 ? 1 : -1) * 0.63)
      .sub(up)
      .normalize()
    const neck = shift(point, axis, 0.04)
    brush.tube(point, neck, 0.0024, 0.0015, leaf, 4)
    const l = r * (1.28 - 0.37 * t)
    const rim = shift(neck, axis, l)
    const around = frame(axis)
    const tint = colour.clone().multiplyScalar(0.85 + 0.31 * rng())
    brush.tube(neck, rim, 0.14 * l, 0.28 * l, tint, 10)
    for (let j = 0; j < 6; j++) {
      const dir = around((j * Math.PI) / 3)
      brush.blade(
        shift(rim, dir, l * 0.265),
        axis,
        dir,
        l * 0.22,
        l * 0.155,
        -l * 0.04,
        l * 0.19,
        tint,
        { panel: 1, rows: 5, cols: 2 },
      )
      brush.bead(shift(rim, dir, l * 0.118), axis, l * 0.027, l * 0.079, core, 4, 2)
    }
  }
  return {
    point: shift(base, out, 0.122).addScaledVector(up, 0.104),
    view: out.clone().addScaledVector(side, 0.91).normalize(),
    radius: 0.205,
  }
}

// Buds stand upright at the tip. Older open tubes hang below them.
export function poker(brush, base, out, r, colour, { leaf, core, rng, s }) {
  const height = 0.274
  brush.tube(base, shift(base, up, height), 0.011, 0.005, leaf)
  for (let i = 0; i < s.count; i++) {
    const t = i / (s.count - 1)
    const ray = out.clone().applyAxisAngle(up, i * turn)
    const axis = ray
      .clone()
      .addScaledVector(up, -1.48 + 2.52 * t * t)
      .normalize()
    const root = shift(base, up, t * height)
    const l = r * (1.13 + 0.18 * rng() - 0.42 * t ** 5)
    const end = shift(root, axis, l)
    const tone = core
      .clone()
      .lerp(colour, Math.min(1, Math.max(0, 2.25 * t - 0.38)))
      .multiplyScalar(0.85 + rng() * 0.33)
    const w = r * (0.143 + 0.061 * (1 - t))
    brush.tube(root, end, w * 0.68, w, tone, 7)
    if (t > 0.68) brush.bead(end, axis, w, w * 1.47, tone, 6, 3)
    else brush.tube(end, shift(end, axis, l * 0.22), 0.0013, 0.0006, core, 4)
  }
  return { point: shift(base, up, 0.124), view: out, radius: 0.21 }
}

// A single nodding flower. The six blades turn back above the anthers.
export function troutLily(brush, base, out, r, colour, { leaf, core }) {
  let last = base
  for (let i = 1; i <= 9; i++) {
    const a = (i * Math.PI) / 9
    const next = shift(base, out, 0.071 * (1 - Math.cos(a))).addScaledVector(up, 0.095 * Math.sin(a))
    brush.tube(last, next, 0.006, 0.005, leaf)
    last = next
  }
  const axis = out.clone().multiplyScalar(0.31).sub(up).normalize()
  const around = frame(axis)
  for (let i = 0; i < 6; i++) {
    const ray = around((i * Math.PI) / 3)
    brush.blade(last, axis, ray, 0.87 * r, 0.219 * r, -0.59 * r, 0.51 * r, colour, {
      panel: 2,
      flare: -0.46,
      rows: 16,
      cols: 6,
      fold: 0.26,
    })
    const end = shift(last, axis, r * 0.61).addScaledVector(ray, 0.14 * r)
    brush.tube(last, end, r * 0.022, r * 0.013, colour, 5)
    brush.bead(end, axis, r * 0.039, r * 0.143, core, 6, 3)
  }
  return { point: last, view: out.clone().addScaledVector(up, -0.32).normalize(), radius: r * 1.15 }
}

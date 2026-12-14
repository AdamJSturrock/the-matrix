import { Vector3 } from 'three'
import { countryFronds } from './countries/index.js'

const { sin, cos, PI, min, floor } = Math
const up = new Vector3(0, 1, 0)
// Elevation of oldest/newest fronds, arch, position of the first pinna,
// pitch of paired blades, variation in pitch and bare rachis thickness.
const feather = (low, high, arch, start, pitch, scatter, stalk) => ({
  low,
  high,
  arch,
  start,
  pitch,
  scatter,
  stalk,
})
export const fronds = {
  ...countryFronds,
  'Coconut Palm': feather(-0.91, 1.29, 0.25, 0.116, -0.54, 0.19, 0.243),
  'Canary Island Date Palm': feather(-1.075, 1.36, 0.255, 0.087, 0.27, 0.32, 0.157),
  'Date Palm': feather(-0.79, 1.19, 0.17, 0.126, 0.35, 0.36, 0.179),
  'Cuban Royal Palm': feather(-0.79, 1.16, 0.186, 0.064, -0.14, 0.86, 0.19),
  'Chilean Wine Palm': feather(-0.99, 1.39, 0.205, 0.109, 0.12, 0.14, 0.133),
  'Tasmanian Tree Fern': feather(-0.375, 1.22, 0.21, 0.153, -0.09, 0.11, 0.119),
  'Silver Tree Fern': feather(-0.53, 0.87, 0.201, 0.203, 0.03, 0.082, 0.103),
}

// Follow the tangent of the curved frond instead of pitching every leaflet
// from a single fixed world direction. Pinnae stay in two ranks even on
// the nearly vertical fronds at the centre of the crown.
export function featherFrond(p, form, origin, azimuth, u, width, fern, { at, limb, blade, r, j }) {
  const horizontal = new Vector3(cos(azimuth), 0, sin(azimuth))
  const lateral = new Vector3(-horizontal.z, 0, horizontal.x)
  const pitch =
    form.low +
    (form.high - form.low) * u +
    0.72 * (p.lift - 0.54) -
    0.42 * (p.droop - 0.41) +
    0.124 * r()
  const span = p.height * p.spread * (1.02 - 0.29 * u ** 3) * (1 + 0.086 * r())
  const step = horizontal
    .clone()
    .multiplyScalar(span * cos(pitch))
    .addScaledVector(up, span * sin(pitch))
  const arch = form.arch * (0.69 + 0.76 * p.droop) * (1 - 0.82 * u * u)
  const line = limb(origin, step, p.radius * form.stalk, 22, 7, 1, arch, 0.055)
  const count = Math.round(p.density * (fern ? 12 + p.forks : 41 + 2 * p.forks))
  for (let m = 0; m < count; m++) {
    const h = (m + 0.5) / count
    for (const side of [-1, 1]) {
      const t = form.start + (0.992 - form.start) * (h + (0.14 * (side + j())) / count)
      const base = at(line, t)
      const k = min(line.length - 2, floor(t * (line.length - 1)))
      const along = line[k + 1].clone().sub(line[k]).normalize()
      const normal = lateral.clone().cross(along).normalize()
      const bank = form.pitch + form.scatter * j() - 0.43 * p.droop * t
      const sweep = fern ? 0.18 + 0.59 * h : 0.26 + 0.89 * h * h
      const dir = lateral
        .clone()
        .multiplyScalar(side * cos(bank))
        .addScaledVector(normal, sin(bank))
        .addScaledVector(along, sweep)
        .normalize()
      const across = along.addScaledVector(dir, -along.dot(dir)).normalize()
      const envelope = sin(PI * h) ** (fern ? 0.75 : 0.62)
      const length =
        p.height *
        0.1 *
        p.leafSize *
        (fern ? 0.48 + 4.68 * envelope : 0.62 + 2.47 * envelope) *
        (1 + j() * 0.088)
      blade(base, dir, across, length, origin, 0.81 + u * 0.33, width)
    }
  }
}

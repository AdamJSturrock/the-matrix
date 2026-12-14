import { Vector3 } from 'three'

const { sin, cos, PI } = Math
const up = new Vector3(0, 1, 0)
const side = (a) => new Vector3(cos(a), 0, sin(a))
const turn = PI * (3 - Math.sqrt(5))

// Stem count, height to first bloom and the width of an adult leaf.
// Keep the variations scoped to the species: many other flowers share a head type.
const profiles = {
  'Oxeye Daisy': [10, 0.81, 'spoon', 0.021],
  'Common Poppy': [8, 0.78, 'lobed', 0.016],
  'Black-eyed Susan': [8, 0.8, 'rough', 0.036],
  Cornflower: [10, 0.79, 'lance', 0.011],
  'Large-leaved Lupine': [4, 0.57, 'palmate', 0.015],
  'California Poppy': [9, 0.73, 'divided', 0.006],
  'Royal Bluebell': [6, 0.7, 'rosette', 0.019],
  'Garden Cosmos': [7, 0.82, 'thread', 0.0045],
  'Purple Coneflower': [6, 0.82, 'broad', 0.048],
  'Common Yarrow': [6, 0.75, 'feather', 0.0039],
}

export function wildflowerProfile(name) {
  if (!Object.hasOwn(profiles, name)) return
  const [count, stature, leaf, width] = profiles[name]
  return { count, stature, leaf, width }
}

export function wildLeaves(brush, stem, plant, index) {
  const { blade, tube } = brush
  const { wild, leaf, rng } = plant
  const { leaf: kind, width } = wild
  const basal = kind === 'rosette',
    palm = kind === 'palmate'
  const split = kind === 'thread' || kind === 'divided' || kind === 'feather' || kind === 'lobed'
  const n = basal ? 10 : palm ? 6 : kind === 'broad' ? 9 : kind === 'lance' ? 12 : 8
  for (let k = 0; k < n; k++) {
    const t = k / n
    const a = (index + k) * turn + 0.21 * rng()
    const dir = side(a)
    const joint = stem(0.029 + (basal ? 0.39 : palm ? 0.54 : 0.78) * t ** 1.5)
    const length = (0.126 + 0.121 * rng()) * (1 - 0.6 * t)
    const c = leaf.clone().multiplyScalar(0.71 + 0.46 * rng() + 0.19 * t)
    if (palm) {
      const tip = joint
        .clone()
        .addScaledVector(dir, length * 0.57)
        .addScaledVector(up, 0.054 + 0.051 * rng())
      tube(joint, tip, 0.0026, 0.0017, c, 4)
      const fingers = 8 + Math.floor(rng() * 4)
      for (let j = 0; j < fingers; j++) {
        const az = a + (j * 2 * PI) / fingers
        blade(
          tip,
          up,
          side(az),
          length * (0.43 + 0.15 * rng()),
          width * (1 - 0.47 * t),
          0.023 + 0.024 * cos(az - a),
          0.012,
          c,
          { rows: 7, cols: 4, fold: 0.51, flare: 0.4, shape: 0.62 },
        )
      }
    } else if (split) {
      const feather = kind === 'feather',
        lobed = kind === 'lobed',
        thread = kind === 'thread'
      const start = joint.clone()
      const end = start
        .clone()
        .addScaledVector(dir, length)
        .addScaledVector(up, 0.067 + 0.052 * rng())
      tube(start, end, 0.0021, 0.001, c, 3)
      const pairs = feather ? 12 : lobed ? 5 : 6
      for (let j = 1; j <= pairs; j++) {
        const f = j / (pairs + 1)
        const point = start.clone().lerp(end, f)
        for (const sign of [-1, 1]) {
          const az = a + sign * (1.36 - 0.87 * f)
          const reach = length * (feather ? 0.27 : thread ? 0.52 : 0.4) * (1 - 0.42 * f)
          const rise = reach * (0.16 + 0.49 * rng())
          const b = side(az)
          blade(point, up, b, reach, width * (1 - 0.31 * f), rise, 0, c, {
            rows: lobed ? 6 : 3,
            cols: 2,
            flare: 0.37,
            shape: lobed ? 0.41 : 0.66,
            teeth: lobed ? 4 : 0,
          })
          if (!lobed && (j % 2 === 0 || kind === 'divided')) {
            const splitPoint = point
              .clone()
              .addScaledVector(b, reach / 3)
              .addScaledVector(up, rise / 3)
            blade(
              splitPoint,
              up,
              side(az + sign * 0.77),
              reach * 0.51,
              width * 0.71,
              rise * 0.55,
              0,
              c,
              { rows: 3, cols: 2 },
            )
          }
        }
      }
    } else {
      const broad = kind === 'broad' || kind === 'rough'
      const spoon = kind === 'spoon' || basal
      const reach = length * (basal ? 0.82 : broad ? 1.08 : 0.93)
      const rise = (basal ? 0.12 : kind === 'lance' ? 0.78 : 0.44) * reach + 0.036 * rng()
      blade(joint, up, dir, reach, width * (1 - 0.63 * t), rise, reach * 0.18, c, {
        rows: spoon || broad ? 17 : 8,
        cols: 4,
        flare: spoon ? 1.12 : broad ? -0.19 : -0.41,
        fold: broad ? 0.28 : 0.19,
        shape: spoon ? 0.49 : 0.73,
        teeth: spoon ? 7 : broad ? 8 : 0,
        ripple: 0.12,
        phase: a,
        torsion: 0.61 * (rng() - 0.5),
      })
    }
  }
}

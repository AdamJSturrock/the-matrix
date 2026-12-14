import { Vector3 } from 'three'
import { random } from './rules.js'
import { shootLength } from './shoot-layout.js'

// A common name isn't a leaf arrangement. Shoots use metres, blades use
// nominal lengths and half widths in mm. These are modelling parameters.
const designs = {
  // layout, shoot length, blade length, half width, aspect, lateral shoots
  'Norfolk Island Pine': ['awl', 0.76, 12, 2.1, 0.95, 15],
  'Paraná Pine': ['lance', 0.58, 49, 3.55, 1.83, 6],
  'Bunya Pine': ['lance', 0.85, 27, 4.8, 1.08, 10],
  'Wollemi Pine': ['ranks', 0.62, 49, 3.8, 0.74, 0],
  'Japanese Umbrella Pine': ['whorl', 0.61, 110, 1.72, 0.87, 6],
  'Atlas Cedar': ['spur', 0.65, 26, 0.94, 0.91, 10],
  'Deodar Cedar': ['spur', 0.75, 41, 0.94, 0.9, 8],
  'Cedar of Lebanon': ['spur', 0.73, 32, 0.95, 0.89, 10],
  'Douglas Fir': ['fir', 0.57, 28, 0.98, 0.92, 8],
  'European Larch': ['larch', 0.59, 31, 0.68, 0.92, 7],
  Tamarack: ['larch', 0.47, 24, 0.63, 0.87, 6],
  'Japanese Larch': ['larch', 0.64, 34, 0.75, 0.98, 8],
  'Coast Redwood': ['coastal', 0.58, 23, 1.42, 1.02, 10],
  'Dawn Redwood': ['opposite', 0.62, 21, 1.15, 1.09, 16],
  'Bald Cypress': ['alternate', 0.51, 17, 0.94, 0.98, 13],
  'Giant Sequoia': ['sequoia', 0.84, 12, 1.96, 1.38, 16],
  'Western Larch': ['larch', 0.63, 35, 0.72, 0.96, 7],
  'Western Redcedar': ['fan', 0.39, 6, 1.25, 1.08, 10],
  'Italian Cypress': ['cypress', 0.342, 4.7, 1.06, 0.97, 10],
  'Monterey Cypress': ['cypress', 0.486, 5.5, 1.22, 1.22, 12],
  'Japanese Hemlock': ['fir', 0.574, 18, 0.894, 1.05, 11],
  'Japanese Fir': ['fir', 0.563, 32, 1.233, 0.977, 9],
  'Sacred Fir': ['fir', 0.538, 28, 0.991, 0.954, 8],
  'Pacific Silver Fir': ['fir', 0.468, 24, 1.056, 0.92, 9],
  'Eastern Redcedar': ['cypress', 0.361, 4.4, 1.2, 1.12, 11],
  'Atlantic White Cedar': ['fan', 0.347, 4.3, 1.14, 0.953, 9],
  'Alaska Yellow Cedar': ['fan', 0.41, 5.9, 1.18, 1.24, 13],
  'Siberian Fir': ['fir', 0.53, 26, 0.855, 0.9, 9],
  'English Yew': ['yew', 0.386, 26, 1.36, 1.13, 7],
}

export function branchletProfile(name, preset) {
  if (!Object.hasOwn(designs, name)) return
  const [layout, length, size, width, aspect, forks] = designs[name]
  return {
    layout,
    length,
    size: size / 1000,
    width: width / 1000,
    aspect,
    forks,
    scale: length / preset.leafSize,
  }
}

const { sin, cos, min, max, PI, round } = Math
const forward = new Vector3(0, 0, 1)
const swivel = 2.399963
export function branchletShoot(p, profile, tile) {
  const kind = profile.branchlet
  const { layout, length, size, width, aspect, forks } = kind
  const rand = random(p.seed + 9901 + 7297 * tile)
  const jitter = () => rand() * 2 - 1
  const span = profile.width * aspect * length
  const stems = [],
    needles = [],
    buds = []
  const larch = layout === 'larch',
    fir = layout === 'fir',
    cypress = layout === 'cypress',
    fan = layout === 'fan' || cypress
  const spur = layout === 'spur' || larch,
    whorl = layout === 'whorl',
    ranks = layout === 'ranks'
  const sequoia = layout === 'sequoia'
  const awl = layout === 'awl' || sequoia
  const opposite = layout === 'opposite'
  const feather = opposite || layout === 'alternate' || layout === 'coastal' || layout === 'yew'
  const density = (profile.pairs ?? 10) / (whorl || spur ? 6 : 14)
  const rise = profile.rise ?? 0.34
  const bend = (profile.bend ?? 0) + jitter() * (ranks ? 0.085 : 0.16)
  const peak = 0.96 * length - size * (whorl ? 1.05 : ranks ? 0.4 : 1)
  const leader = (t) =>
    new Vector3(
      span * (bend * t + (ranks ? 0.24 : 0.085) * sin(PI * t)),
      peak * t,
      span * (fan ? -0.34 * t * t : t * t * 0.21 - 0.07 * t),
    )
  const phase = rand() * PI * 2
  function twig(a, b, main, start, end) {
    const axis = b.clone().sub(a)
    const run = axis.length()
    axis.normalize()
    const side = axis.clone().cross(forward).normalize()
    const face = side.clone().cross(axis)
    const radius = (main ? 0.0037 : 0.0024) * (1 - 0.46 * end) * (fan ? 0.48 : 1)
    stems.push({ a, b, radius, green: (fan || sequoia) && (!main || end > 0.46) })
    if (end === 1 && (whorl || spur || fir || layout === 'yew'))
      buds.push({ b, dir: axis, radius: radius * 1.6 })
    const angle = phase + start * 19
    function blade(root, azimuth, tilt, reach, age) {
      const radial = side.clone().multiplyScalar(cos(azimuth)).addScaledVector(face, sin(azimuth))
      const dir = radial.multiplyScalar(cos(tilt)).addScaledVector(axis, sin(tilt))
      const tip = root.clone().addScaledVector(dir, reach)
      const mid = spur
        ? null
        : root
            .clone()
            .lerp(tip, 0.51)
            .addScaledVector(axis, reach * (awl ? -0.13 : whorl ? 0.08 : 0.035))
      const light = 0.23 + 0.49 * age + 0.18 * dir.z + jitter() * 0.18
      needles.push({ a: root, b: tip, mid, light, radius: width * (0.92 + 0.13 * rand()), flat: !spur })
    }
    if (feather) {
      // Flat sprays. Dawn Redwood has opposite short shoots and opposite
      // leaves. The blades of Bald Cypress and Coast Redwood alternate.
      const spacing = width * (opposite ? 3.26 : layout === 'coastal' ? 1.68 : 2.5)
      const n = max(1, round((run * min(1.4, density)) / spacing))
      for (let i = 0; i < n; i++) {
        const t = (i + 0.46 + jitter() * 0.1) / n
        const age = start + (end - start) * t
        if (age < 0.054) continue
        const root = a.clone().lerp(b, t)
        const reach = size * (0.59 + 0.42 * sin(PI * age) ** 0.72) * (1 + 0.09 * jitter())
        const pitch = rise + 0.51 * age ** 6 + 0.07 * jitter()
        const roll = (layout === 'coastal' ? 0.29 : layout === 'yew' ? 0.185 : 0.13) * jitter()
        const sign = i % 2 ? PI : 0
        blade(root, sign + roll, pitch, reach, age)
        if (opposite) blade(root, PI - sign - roll, pitch, reach * (0.98 + 0.055 * jitter()), age)
      }
      return
    }
    if (fan) {
      // Opposite pairs of overlapping scales clasp the twig. The broad
      // lateral pair alternates with a shorter pair on the two faces.
      const sites = max(1, round((run * min(density, 1.6)) / 0.0035))
      for (let i = 0; i < sites; i++) {
        const socket = a.clone().lerp(b, (i + 0.35) / sites)
        const facePair = i % 2 === 1
        for (const az of [0, PI])
          blade(
            socket,
            az + (facePair ? PI / 2 : 0),
            (cypress ? 0.98 : facePair ? 1.07 : 0.8) + rise * 0.65,
            size * (facePair && !cypress ? 0.81 : 1) * (1 + jitter() * 0.09),
            end,
          )
      }
      return
    }
    if (whorl || spur) {
      // Cladodes radiate in umbrellas at shoot nodes. Cedar needles crowd
      // short spurs on older wood and attach individually on long tips.
      const n = whorl ? (main ? (end === 1 ? 1 : 0) : 2) : max(1, round(run * 56 * min(1.65, density)))
      for (let i = 0; i < n; i++) {
        const t = whorl ? 1 - (n - i - 1) * 0.56 : (i + 0.48 + 0.2 * jitter()) / n
        let socket = a.clone().lerp(b, t)
        const count = whorl
          ? max(10, min(30, round(profile.pairs * 3.75 + 3 * jitter())))
          : 3 * (profile.tuft ?? 6)
        const roll = angle + i * swivel
        const centre = whorl
          ? axis
          : side
              .clone()
              .multiplyScalar(cos(roll))
              .addScaledVector(face, sin(roll))
              .addScaledVector(axis, 0.62)
              .normalize()
        if (larch) {
          // The rosette starts at the tip of a persistent woody spur.
          const peg = socket.clone().addScaledVector(centre, 0.0045 + 0.002 * rand())
          stems.push({ a: socket, b: peg, radius: 0.0016 })
          socket = peg
        }
        const u = centre.clone().cross(forward).normalize()
        const v = u.clone().cross(centre)
        for (let k = 0; k < count; k++) {
          const theta = roll + ((k + 0.19 * jitter()) * 2 * PI) / count
          const lean = (whorl ? 0.23 : 0.46) + rise + 0.14 * jitter() + 0.25 * (k % 2)
          const dir = u
            .clone()
            .multiplyScalar(cos(theta))
            .addScaledVector(v, sin(theta))
            .multiplyScalar(cos(lean))
            .addScaledVector(centre, sin(lean))
          const tip = socket.clone().addScaledVector(dir, size * (0.73 + 0.35 * rand()))
          const mid = whorl
            ? socket
                .clone()
                .lerp(tip, 0.46)
                .addScaledVector(axis, size * 0.09)
            : null
          needles.push({
            a: socket,
            mid,
            b: tip,
            radius: width,
            flat: whorl,
            light: 0.42 + 0.22 * dir.z + 0.24 * jitter(),
          })
        }
      }
      if (whorl) return
    }
    const step = ranks ? 0.006 : awl ? 0.0033 : spur ? 0.008 : fir ? 0.00265 : width * 1.07
    const sites = max(1, round((run * min(density, 1.6)) / step))
    const juvenile = (p.development ?? (p.habit === 'sapling' ? 0.15 : 1)) < 0.4
    for (let i = 0; i < sites; i++) {
      const t = (i + 0.55 + 0.23 * jitter()) / sites
      const age = start + (end - start) * t
      if (age < (ranks ? 0.03 : 0.065) || (spur && age < 0.68)) continue
      const socket = a.clone().lerp(b, t)
      const reach = size * (0.75 + 0.32 * rand()) * (1 - 0.18 * age ** 8)
      if (fir) {
        // Single flattened blades twist into two uneven ranks, leaving
        // the pointed terminal bud exposed.
        const bank = 0.15 + 0.52 * jitter() + 0.3 * age
        blade(socket, i % 2 ? PI - bank : bank, rise + 0.28 * age + 0.13 * jitter(), reach, age)
      } else if (ranks) {
        // Wollemi's adult leaves form two alternating pairs of upper ranks.
        const bank = (!juvenile && i % 2 ? 0.83 : 0.09) + 0.13 * jitter()
        for (const az of [bank, PI - bank])
          blade(
            socket,
            az,
            0.045 + rise + 0.25 * age + 0.057 * jitter(),
            reach * (0.81 + 0.15 * sin(3.14 * age) + 0.055 * jitter()),
            age,
          )
      } else {
        const sweep = sequoia ? 0.17 : awl ? 0.48 : spur ? 0.04 : 0.075
        blade(
          socket,
          angle + i * swivel + 0.12 * jitter(),
          sweep + rise + 0.22 * age + 0.13 * jitter(),
          reach,
          age,
        )
      }
    }
  }
  let a = new Vector3(),
    start = 0
  // Keep Wollemi sprays unbranched. A card groups three neighbouring
  // sprays at the same socket, each with a separate curved axis.
  if (ranks) {
    for (const row of [-1, 0, 1]) {
      let last = a
      const extent = row === 0 ? 1 : 0.67 + 0.19 * rand()
      const spread = 0.64 + 0.08 * jitter()
      const pitch = 0.19 * jitter()
      for (let i = 1; i <= 4; i++) {
        const t = i / 4
        const node = leader(t)
        node.y *= extent
        node.x += row * span * spread * t * (1.5 - 0.5 * t)
        node.z += span * t * (pitch - 0.37 * t)
        twig(last, node, row === 0, t - 0.25, t)
        last = node
      }
    }
  }
  const laterals = cypress && p.scaleRows != null ? p.scaleRows : forks
  const count = ranks ? -1 : opposite ? forks / 2 : laterals ? laterals + Math.floor(rand() * 2) : 0
  for (let i = 0; i <= count; i++) {
    const t = i === count ? 1 : 0.1 + (0.72 * (i + 0.42 + 0.17 * jitter())) / count
    const node = leader(t)
    twig(a, node, true, start, t)
    if (i < count) {
      const sign = (i + tile) % 2 ? -1 : 1
      const sideways = max(span * 0.12, span * 0.93 - size * (whorl ? 0.88 : 0.75))
      const tip = new Vector3(
        node.x * 0.62 + sign * sideways * (0.74 + 0.24 * rand()) * (1 - 0.31 * t * t),
        node.y + (peak - node.y) * (0.25 + 0.32 * rand()),
        node.z + span * (fan ? 0.09 * jitter() - 0.14 : 0.36 * jitter() + 0.08),
      )
      // The scale pairs wrap a rounded cypress spray. Alternate the side
      // shoots out of plane, keeping the flattened redcedar fan unchanged.
      if (cypress) tip.z += ((i % 3) - 1) * 0.56 * span
      // Short secondaries grow from actual points on the lateral. Split
      // the parent there so their origins remain attached at every scale.
      if (opposite) {
        const twin = tip.clone()
        twin.x = 2 * node.x - tip.x
        twin.y += (tip.y - node.y) * 0.11 * jitter()
        twin.z = 2 * node.z - tip.z
        twig(node, twin, false, 0, 1)
      }
      const twigs =
        whorl || opposite
          ? 0
          : feather
            ? layout === 'coastal'
              ? 2
              : 1
            : fan
              ? 6
              : awl
                ? 4
                : fir
                  ? 2
                  : spur
                    ? size < 0.03
                      ? 3
                      : 2
                    : 3
      let last = node,
        from = 0
      for (let k = 0; k <= twigs; k++) {
        const at = k === twigs ? 1 : 0.22 + (0.59 * (k + 0.35 + 0.14 * jitter())) / twigs
        const fork = at === 1 ? tip : node.clone().lerp(tip, at)
        twig(last, fork, false, from, at)
        if (at < 1) {
          const flank = sign * (k % 2 ? 1 : -1)
          const reach = fan ? 0.32 + 0.32 * rand() : 0.48 + 0.22 * rand()
          const end = fork.clone().lerp(tip, reach)
          end.x += flank * (tip.y - node.y) * (0.135 + 0.08 * rand())
          end.y -= flank * (tip.x - node.x) * 0.16
          end.z += (cypress ? 0.24 : fan ? 0.048 : 0.31) * span * jitter()
          if (sequoia) {
            // Short, thick sprays carry the overlapping awl leaves. Split
            // their support at each socket to avoid a detached outer tip.
            let base = fork
            for (let m = 0; m < 3; m++) {
              const socket = fork.clone().lerp(end, 0.21 + 0.24 * m)
              const tuft = socket.clone().lerp(end, 0.62)
              tuft.x += (m % 2 ? 1 : -1) * (0.024 + rand() * 0.035)
              tuft.y += 0.016 + rand() * 0.037
              tuft.z += 0.031 * jitter()
              twig(base, socket, false, 0, 0.5)
              twig(socket, tuft, false, 0, 1)
              base = socket
            }
            twig(base, end, false, 0.5, 1)
          } else if (fan) {
            // Divide again in the spray plane. The tips fork into short
            // fingers that keep the scale-covered fan legible at a distance.
            let base = fork
            const fingers = k < 4 ? 3 : 2
            for (let m = 0; m < fingers; m++) {
              const socket = fork.clone().lerp(end, 0.2 + 0.21 * m + 0.04 * jitter())
              const finger = socket.clone().lerp(end, 0.49 + 0.31 * rand())
              const spread = (m % 2 ? -1 : 1) * (0.15 + 0.075 * rand())
              finger.x += (end.y - fork.y) * spread
              finger.y -= (end.x - fork.x) * spread
              finger.z += span * 0.036 * jitter()
              twig(base, socket, false, 0, 0.5)
              twig(socket, finger, false, 0, 1)
              base = socket
            }
            twig(base, end, false, 0.5, 1)
          } else twig(fork, end, false, 0, 1)
        }
        last = fork
        from = at
      }
    }
    a = node
    start = t
  }
  // Fit all four seeded variants to their UV tiles without disconnecting
  // a branch node shared by several stems or a common whorl socket.
  const points = new Set()
  for (const { a, b, mid } of [...stems, ...needles]) {
    points.add(a)
    points.add(b)
    if (mid) points.add(mid)
  }
  let x = 0,
    y = 0
  for (const v of points) {
    x = max(x, Math.abs(v.x))
    y = max(y, v.y)
  }
  const sx = min(1, (span * 0.953) / x),
    sy = min(1, (length * 0.98) / y)
  for (const v of points) {
    v.x *= sx
    v.y = v === stems[0].a ? 0 : max(0.002 * length, v.y * sy)
  }
  // Bound extreme user edits to the same close-up budget as pine fascicles.
  const limit = spur ? 12000 : 4300
  if (needles.length > limit) {
    const n = needles.length
    // Keep both members of each opposite scale pair when thinning dense fans.
    const step = fan || opposite ? 2 : 1
    for (let i = 0; i < limit; i += step) {
      const j = step * Math.floor((i * n) / (limit * step))
      for (let k = 0; k < step; k++) needles[i + k] = needles[j + k]
    }
    needles.length = limit
  }
  const triangles = 8 * stems.length + 24 * buds.length + needles.length * (spur ? 4 : 12)
  return { stems, needles, buds, triangles, span, length, needleScale: shootLength(p, kind) / length }
}

// Stream-margin plants, in local meters. Each tier adds whole shoots.
// Seasonal growth pivots at the organ, distance fades at the parent shoot.
const pi = Math.PI
const goldenAngle = 2.39996323

// Broad sheathing ribbons retain their width well up the blade. A rolled
// cross-section lets an iris present the wide side of its flattened fan.
function ribbon(b, h, start, angle, reach, rise, arch, width, mat, tier, roll, twist, steps, folded) {
  const d = h.direction(angle), side = h.across(d)
  const stride = folded ? 3 : 2
  for (let i = 0; i <= steps; i++) {
    const fraction = i / steps
    // Put more rows at the shoulder where long, hanging tips reverse slope.
    const t = fraction + .073 * Math.min(1, 2 * arch / rise) * Math.sin(2 * pi * fraction)
    const wave = Math.sin(pi * t)
    const p = h.step(start, d, reach * t * (.34 + .66 * t), rise * t + arch * wave)
    const dx = reach * (.34 + 1.32 * t), dy = rise + pi * arch * Math.cos(pi * t)
    const up = h.vec(-dy * d.x, dx, -dy * d.z).normalize()
    const a = roll + twist * t
    const edge = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a))
    const face = up.multiplyScalar(Math.cos(a)).addScaledVector(side, -Math.sin(a))
    const radius = width * .5 * (.87 + .13 * wave) * (1 - .95 * t ** 3)
    let k
    for (let j = 0; j < stride; j++) {
      const s = 2 * j / (stride - 1) - 1
      const v = p.clone().addScaledVector(edge, s * radius)
      if (!s) v.addScaledVector(face, radius * .27)
      const normal = face.clone().addScaledVector(edge, .4 * s).normalize()
      const light = (.43 + .64 * Math.sqrt(t)) * (s === 0 ? 1.14 : .93 + .07 * s)
      k = b.point(v, normal, mat, t, s, light, start, tier, -.095)
    }
    if (i) b.strip(k - stride + 1, stride, tier)
  }
}

// Closed spikes have a dark basal neck, a lit shoulder and a single vertex
// at either end. Ring positions and widths describe the species' outline.
const spike = [[.22, .87], [.74, 1]]
const club = [[.025, .86], [.09, 1], [.91, .95], [.98, .78]]
const drop = [[.26, .76], [.74, 1]]
const floret = [[.51, 1]]
function spindle(b, h, base, tip, radius, mat, tier, birth, hinge, anchor, profile = spike, sides = 4) {
  const axis = tip.clone().sub(base).normalize()
  const u = h.vec(1, 0, 0)
  if (Math.abs(axis.x) > .9) u.set(0, 0, 1)
  u.addScaledVector(axis, -axis.dot(u)).normalize()
  const v = h.vec().crossVectors(axis, u)
  const vertex = (p, n, t, shade) => b.point(p, n, mat, t, 0, shade, hinge, tier, birth, anchor)
  // Bury the basal point just inside the stalk to close its open ring.
  const bottom = vertex(base.clone().addScaledVector(axis, -.28 * radius), axis.clone().negate(), 0, .54)
  let previous
  for (const [t, r] of profile) {
    const p = base.clone().lerp(tip, t)
    let last
    for (let i = 0; i < sides; i++) {
      const a = i * 2 * pi / sides
      const n = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a))
      const q = p.clone().addScaledVector(n, radius * r)
      n.addScaledVector(axis, (t - .5) * .55).normalize()
      last = vertex(q, n, t, .69 + .4 * t + .055 * Math.sin(i * 5 + t * 9))
    }
    const row = last + 1 - sides
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides
      if (previous === undefined) b.triangle(bottom, row + j, row + i, tier)
      else {
        b.triangle(previous + i, previous + j, row + i, tier)
        b.triangle(row + i, previous + j, row + j, tier)
      }
    }
    previous = row
  }
  const end = vertex(tip, axis, 1, 1.27)
  for (let i = 0; i < sides; i++) b.triangle(previous + i, previous + (i + 1) % sides, end, tier)
}

function sedge(b, rng, h, variant) {
  const { vec, direction, step, paint, leaf, grain } = h
  const base = vec(0, -.009, 0)
  const green = paint([0x4f883d, 0x3e8047, 0x769336][variant], 0x918949, .88, leaf)
  const pale = paint(0x9ebd4c, 0xd7b653, .94, leaf)
  const deep = paint(0x306c3c, 0x6a7642, .84, leaf)
  const stalk = paint(0x8eab41, 0xb79a48, .43)
  const grainTip = paint(0x9f6f31, 0xbe873a, .53, grain)
  const husk = paint(0x848538, 0x9f703b, .51, grain)
  const spikes = paint(0x633f2c, 0x835630, .43, grain)
  const phase = variant * .87 + rng() * .28

  // Interleave upright new growth and recurved outer leaves at all distances.
  for (let i = 0; i < 32; i++) {
    const tier = i < 9 ? 0 : i < 19 ? 1 : 2
    const a = phase + i * goldenAngle + (rng() - .5) * .46
    const splay = (.13 + .78 * ((i * 3) % 7) / 6) + (rng() - .5) * .16
    const start = step(base, direction(a), .007 + .029 * splay, 0)
    const reach = .055 + .249 * splay + .046 * rng()
    const rise = .393 - .34 * splay + .076 * rng()
    const arch = .087 + .115 * splay + rng() * .028
    const mat = i % 4 === 1 ? pale : i % 3 === 0 ? deep : green
    ribbon(b, h, start, a, reach, rise, arch, .014 + rng() * .01, mat, tier,
      rng() - .5, (rng() - .5) * 2.5, 5 + tier, tier > 0 && i % 3 !== 0)
  }

  // The terminal spike and nodding lateral spikes share actual culm nodes.
  for (let i = 0; i < 4; i++) {
    const tier = Math.min(2, i)
    const a = phase + i * goldenAngle + .34 * (rng() - .5), d = direction(a)
    const root = step(base, d, .014 + .005 * i, 0)
    const length = i === 0 ? .629 : .469 + .105 * rng()
    const lean = .077 + .07 * rng() + .015 * i
    const knee = step(root, d, lean * .3, length * .59)
    const upper = .055 + .016 * rng()
    const shoulder = step(root, d, lean, length - upper)
    const top = step(shoulder, d, .014 + .018 * rng(), upper)
    const bract = knee.clone().lerp(shoulder, .26)
    const middle = knee.clone().lerp(shoulder, .64)
    b.stalk([root, knee, bract, middle, shoulder], [.005, .0037, .0033, .0028, .0023], stalk, tier)
    spindle(b, h, shoulder, top, .0076, grainTip, tier, .36, shoulder, root)
    for (let j = 0; j < 3; j++) {
      const level = Math.max(tier, j)
      const p = j === 0 ? shoulder : j === 1 ? middle : bract
      const offset = direction(a + 1.37 + j * goldenAngle)
      const joint = step(p, offset, .021 + .012 * rng(), .005 + .009 * rng())
      const end = step(joint, offset, .017 + .024 * rng(), -.038 - .028 * rng())
      const anchor = level === tier ? root : p
      b.stalk([p, joint], [.0021, .0017], stalk, level, 3, .36, p, anchor)
      spindle(b, h, joint, end, .0078 + .0013 * rng(), j === 2 ? husk : spikes, level, .36, p, anchor, drop, j === 0 ? 4 : 3)
    }
    // The thin bract projects beyond the hanging spikes.
    if (tier < 2) b.blade(bract, a + .51, .115 + .051 * rng(), .037, .041, .014, pale,
      tier + 1, 4, .25, false, .65)
  }
}

function rush(b, rng, h, variant) {
  const { vec, direction, step, paint, leaf, grain } = h
  const base = vec(0, -.009, 0)
  const green = paint([0x39734c, 0x4e8141, 0x307758][variant], 0x727c44, .6)
  const light = paint(0x78a553, 0xb9a457, .7)
  const dark = paint(0x2a5c43, 0x6d6639, .55)
  const sheath = paint(0x63814b, 0xad8249, .82, leaf)
  const nut = paint(0x905330, 0xa26435, .43, grain)
  const straw = paint(0xc08a44, 0xd4ac62, .55, grain)
  const phase = variant * .67 + .24 * rng()
  const drift = direction(phase - 1.15)

  // Smooth round culms curve out from a tight, darker tussock. Older stems
  // open lower and farther out than the shoots at the heart of the clump.
  for (let i = 0; i < 24; i++) {
    const tier = i < 6 ? 0 : i < 14 ? 1 : 2
    const a = phase + i * goldenAngle + (rng() - .5) * .46
    const d = direction(a), outer = ((i * 7) % 13) / 12
    const root = step(base, d, .005 + .022 * outer, 0)
    const reach = .023 + .205 * outer + .064 * rng()
    const rise = i === 0 ? .809 : .735 - .285 * outer + (rng() - .5) * .124
    const lean = -.052 + .139 * rng()
    const at = t => step(root, d, reach * t * (.34 + .66 * t), rise * t)
      .addScaledVector(drift, t * t * lean)
    const joint = at(.66 + .14 * rng())
    const stem = i % 4 === 2 ? light : i % 3 === 1 ? dark : green
    b.stalk([root, at(.42), joint, at(1)], [.0071, .0057, .0043, .0009], stem, tier)

    // Each cyme forks near its tip, leaving a clear peduncle at the stem.
    if (i < 9) {
      const angle = a + (i % 2 ? -.74 : .83)
      const spray = i < 2 ? 0 : i < 5 ? 1 : 2
      const size = .82 + .28 * rng()
      for (let j = 0; j < (i < 4 ? 2 : 1); j++) {
        const level = j === 0 ? spray : 2
        const axis = direction(angle + j * 1.17)
        const branch = step(joint, axis, (.039 - j * .018) * size, (.016 + j * .014) * size)
        const anchor = level === tier ? root : joint
        b.stalk([joint, branch], [.0019, .0014], straw, level, 3, .4, joint, anchor)
        for (let k = 0; k < (j ? 3 : 5); k++) {
          const detail = Math.max(level, k === 0 ? 0 : k < 3 ? 1 : 2)
          const radial = direction(angle + j * 1.17 + (k % 2 ? -1 : 1) * k * .49)
          const end = step(branch, radial, (.028 - .003 * k) * size,
            (.01 + .02 * rng() - .004 * k) * size)
          spindle(b, h, branch, end, .0068 * size, k % 3 ? nut : straw,
            detail, .4, joint, detail === tier ? root : joint, floret, 3)
        }
      }
      const level = i < 3 ? 0 : i < 6 ? 1 : 2
      ribbon(b, h, root, a + .2, .14 + .09 * rng(), .056 + .19 * rng(),
        .097 + .04 * rng(), .015, sheath, level, .4, rng() - .5, 4 + level, level === 2)
    }
  }
}

function cattail(b, rng, h, variant) {
  const { vec, direction, step, paint, leaf, grain } = h
  const base = vec(0, -.01, 0)
  const stem = paint(0x72954f, 0xa08350, .44)
  const green = paint([0x2d7950, 0x49834b, 0x337950][variant], 0x8e8946, .9, leaf)
  const pale = paint(0x6b9b4a, 0xb7a05a, .91, leaf)
  const dark = paint(0x23614a, 0x647741, .82, leaf)
  const young = paint(0x81923c, 0x9a672d, .46, grain)
  const chocolate = paint([0x6e3522, 0x803e24, 0x5d3527][variant], 0x673e2a, .22, grain)
  const pollen = paint(0xc2904c, 0xb18a50, .52, grain)
  const phase = .33 * variant + (rng() - .5) * .37

  // Two staggered shoulders form the blunt velvet cylinder. Keep a distinct
  // short upper spike and the slender bare stretch of stalk below it.
  const shoots = variant === 1 ? 2 : 3
  for (let i = 0; i < shoots; i++) {
    const a = phase + 2.59 * i + (rng() - .5) * .32, d = direction(a)
    const root = step(base, d, .015 + .017 * i, 0)
    const rise = i === 0 ? 1.66 : 1.48 - .105 * (i - 1) + (rng() - .5) * .112
    const lean = .102 + .081 * i + .061 * rng()
    const top = step(root, d, lean, rise)
    const knee = step(root, d, lean * .22, rise * .49)
    const at = t => knee.clone().lerp(top, (t - .49) / .51)
    const neck = at(.746 - .028 * rng()), tip = at(.886 + .019 * rng())
    const male = at(.923 + .009 * rng())
    b.stalk([root, knee, neck, male, top], [.0118, .009, .0071, .0045, .0017], stem, i)
    const unripe = variant > 0 && i === shoots - 1
    const radius = (.026 - .0027 * i) * (unripe ? .72 : 1)
    spindle(b, h, neck, tip, radius, unripe ? young : chocolate, i, .39, neck, root, club, 6 + i)
    spindle(b, h, male, top, .0098 - .0009 * i, unripe ? young : pollen, i, .46, male, root)
  }

  for (let i = 0; i < 26; i++) {
    const tier = i < 7 ? 0 : i < 15 ? 1 : 2
    const a = phase + (i % 2) * pi + 1.04 * Math.sin(i * 1.71) + (rng() - .5) * .92
    const splay = .13 + .83 * ((i * 3) % 10) / 9
    const start = step(base, direction(a), .008 + .032 * splay, 0)
    const reach = .047 + .502 * splay + .109 * rng()
    const rise = 1.33 - .812 * splay + .22 * rng()
    const arch = .076 + .363 * splay + .068 * rng()
    const mat = i % 4 === 2 ? pale : i % 3 === 1 ? dark : green
    ribbon(b, h, start, a, reach, rise, arch, .032 + .014 * rng(), mat, tier,
      (rng() - .5) * 2.73, (i % 3 === 1 ? -1 : 1) * (.84 + 1.18 * rng()),
      5 + tier * 2, tier !== 0)
  }
}

// Distances along the radial axis, elevation, half breadth and curl in mm.
// The long falls turn through horizontal before they hang over the rim.
const fall = [[0, 0, 3, 0], [21, 14, 11, 4], [44, 13, 20, 5], [60, -4, 29, -5],
  [67, -29, 24, -6], [60, -44, 10, -1]]
const standard = [[0, 0, 3, 0], [9, 18, 13, 4], [15, 38, 17, 5], [25, 51, 7, 2]]
const crest = [[0, 0, 3, 0], [9, 23, 7, 2], [24, 26, 10, 4], [40, 20, 9, 2],
  [54, 9, 8, 2], [63, -6, 2, 0]]

function yellowIris(b, rng, h, variant) {
  const { vec, direction, step, paint, leaf, flower, pod } = h
  const base = vec(0, -.009, 0)
  const green = paint([0x387a50, 0x4c8249, 0x39785b][variant], 0x98884d, .87, leaf)
  const pale = paint(0x74a547, 0xc3a34f, .9, leaf)
  const dark = paint(0x286549, 0x7d8049, .8, leaf)
  const stem = paint(0x649143, 0x968044, .53)
  const gold = paint([0xffc420, 0xffc72a, 0xf8b721][variant], 0xcf8822, .92, flower)
  const light = paint(0xffe26b, 0xe9aa36, .95, flower)
  const throat = paint(0xaf4911, 0x984216, .68, flower)
  const seed = paint(0x768c40, 0x976e39, .53, pod)
  const phase = variant * .34 + (rng() - .5) * .32

  // Two flattened, interlocking fans of sword-shaped leaves.
  for (let i = 0; i < 20; i++) {
    const tier = i < 6 ? 0 : i < 12 ? 1 : 2
    const a = phase + pi * (i % 2) + (i % 3 === 1 ? 1.37 : 0) + (rng() - .5) * .31
    const outer = ((i * 3) % 8) / 7
    const start = step(base, direction(a), .011 + .043 * outer, 0, .026 * (rng() - .5))
    const reach = .027 + .269 * outer + .032 * rng()
    const rise = .727 - .35 * outer + .069 * rng()
    const mat = i % 4 === 1 ? pale : i % 3 === 2 ? dark : green
    ribbon(b, h, start, a, reach, rise, .024 + .136 * outer, .031 + .015 * rng(), mat,
      tier, 1.42 + (rng() - .5) * .78, (rng() - .5) * 1.78,
      tier === 0 && outer < .7 ? 4 : 5 + tier, tier === 2 || (tier === 1 && i % 4 === 0))
  }

  function petal(center, angle, scale, shape, level, anchor, columns, sweep) {
    const d = direction(angle), edge = h.across(d)
    for (let i = 0; i < shape.length; i++) {
      const t = i / (shape.length - 1), [r, y, w, curl] = shape[i]
      const prev = shape[Math.max(0, i - 1)], next = shape[Math.min(shape.length - 1, i + 1)]
      const dx = next[0] - prev[0], dy = next[1] - prev[1]
      const up = vec(-dy * d.x, dx, -dy * d.z).normalize()
      const middle = step(center, d, r * scale, y * scale, sweep * t * t * scale)
      let k
      for (let j = 0; j < columns; j++) {
        const s = j * 2 / (columns - 1) - 1
        const fold = curl * s * s + t * s * Math.sin(i + angle) * 2
        const p = middle.clone().addScaledVector(edge, s * w * scale).addScaledVector(up, fold * scale)
        const n = up.clone().addScaledVector(edge, -s * curl / w * 1.4).normalize()
        const groove = (shape === fall && i > 0 && i < 4 && s === 0) ||
          (shape === crest && i > 2 && s !== 0)
        const mat = groove ? throat : shape === crest || Math.abs(s) < .1 ? light : gold
        const tone = (.62 + .48 * Math.sqrt(t)) * (1 + .07 * Math.cos(i * 3 + angle + s))
        k = b.point(p, n, mat, t, s, tone, center, level, .24, anchor)
      }
      if (i) b.strip(k - columns + 1, columns, level)
    }
  }

  for (let i = 0; i < 3; i++) {
    const a = phase + [.08, 2.54, 1.39][i], d = direction(a)
    const root = step(base, d, .022 + .014 * i, 0)
    const rise = i === 0 ? .866 : .792 - .082 * (i - 1) + .032 * rng()
    const lean = .111 + .043 * i + .04 * rng()
    const knee = step(root, d, lean * .36, rise * .57)
    const center = step(root, d, lean, rise)
    const node = knee.clone().lerp(center, .57)
    b.stalk([root, knee, node, center], [.0086, .006, .0052, .0045], stem, i)
    const scale = .001067 - i * .000056
    for (let j = 0; j < 3; j++) {
      const angle = a + .93 + j * 2 * pi / 3 + (rng() - .5) * .14
      const size = scale * (.94 + .12 * rng()), sweep = (rng() - .5) * 11
      petal(center, angle, size, fall, i, root, 3, sweep)
      petal(center, angle + pi / 3, scale, standard, i, root, i ? 3 : 2, -sweep)
      // The arched style follows the same sweep as its own fall.
      const tier = i === 0 ? 1 : 2
      petal(center, angle, size, crest, tier, tier === i ? root : center, 3, sweep)
    }

    // As the petals shrink, the swelling ovary encloses their shared base.
    const ovary = center.clone().lerp(node, .11)
    const end = step(center, d, .005, .044)
    spindle(b, h, ovary, end, .013, seed, i, .57, center, root, spike, i ? 4 : 3)
    if (i < 2) {
      b.blade(node, a + 1.94, .098, .138, .008, .024, pale, i + 1, 4, .14, true, .71)
      const bud = step(node, direction(a + 2.01), .06, .105)
      spindle(b, h, node, bud, .011, stem, i + 1, .2, node, node, drop)
    }
  }
}

export function marshShape(kind, b, rng, h, variant = 0) {
  if (!Number.isInteger(variant) || variant < 0 || variant > 2) {
    throw new RangeError('Plant variant must be 0, 1 or 2')
  }
  if (kind === 'sedge') return sedge(b, rng, h, variant)
  if (kind === 'rush') return rush(b, rng, h, variant)
  if (kind === 'cattail') return cattail(b, rng, h, variant)
  if (kind === 'yellowIris') return yellowIris(b, rng, h, variant)
  throw new RangeError('Unknown marsh plant')
}

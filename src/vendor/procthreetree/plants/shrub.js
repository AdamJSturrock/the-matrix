import { Vector3 } from 'three'
import { shrubs } from './catalog.js'

const radial = (a) => new Vector3(Math.cos(a), 0, Math.sin(a))
const up = new Vector3(0, 1, 0)

// Hang bells from one arching spray or spread long trumpets from a
// common terminal bud. Each tube has two intersecting silhouettes.
function floweringSpray(kind, tip, a, scale, light, blade, j, spike) {
  const bells = kind === 'bells'
  const count = bells ? 10 : 6
  const outward = radial(a)
  let last = tip
  for (let i = 0; i < count; i++) {
    const t = (i + 1) / count
    const bearing = a + 2.4 * i
    const point = tip.clone()
    const dir = radial(bearing)
    if (bells) {
      if (spike) {
        point.addScaledVector(outward, scale * 0.48 * t)
        point.y += scale * 2.6 * t
      } else {
        point.addScaledVector(outward, scale * 1.8 * t)
        point.y += scale * (0.48 * Math.sin(Math.PI * t) - 0.98 * t * t)
      }
      const stalk = point.clone().sub(last)
      const length = stalk.length()
      blade(last, stalk.normalize(), radial(a + Math.PI / 2), length * 1.1, tip, light, 0.086, true, 1)
      last = point
      dir.y = spike ? -0.52 : -1.8
    } else {
      dir.y = 0.2 + 0.93 * t
      dir.addScaledVector(outward, 0.65)
    }
    dir.normalize()
    const cross = dir.clone().cross(up).normalize()
    const length = scale * (bells ? 0.84 - 0.28 * t : 1.6 + 0.32 * j())
    for (let plane = 0; plane < 2; plane++) {
      const side = cross.clone().applyAxisAngle(dir, (plane * Math.PI) / 2)
      blade(point, dir, side, length, tip, light * 1.26, bells ? 0.34 : 0.24, true, bells ? 0 : plane)
    }
  }
}
// Several woody canes emerge from the same root collar. The outer canes
// spread and arch, while the inner ones fill in the top of the mound.
export function shrubStem(p, trunk, i, a, { at, limb, spray, blade, r, j, leafRand }) {
  const h = p.height,
    profile = shrubs[p.species],
    kind = profile.bloom
  const pendant = kind === 'pendant'
  const u = (i + 0.45) / p.branches
  const habit = ['natural', 'sparse', 'compact', 'spreading'].includes(p.variant)
    ? profile.architecture
    : p.variant
  const low = habit === 'prostrate',
    arch = habit === 'fountain',
    upright = habit === 'columnar',
    vase = habit === 'vase'
  const hedge = p.variant === 'hedge'
  const ber = p.species === 'Ber'
  const pilu = p.species === 'Pilu'
  const gugal = p.species === 'Gugal'
  const kerda = kind === 'capparis'
  const aak = kind === 'calotropis'
  const box = p.species === 'Common Box' && !hedge
  const mound = box || kind === 'rays' || kind === 'single' || kind === 'flat' || kind === 'panicle'
  const spread = p.spread * (p.variant === 'compact' ? 0.7 : p.variant === 'spreading' ? 1.26 : 1)
  const radialDistance = Math.sqrt(u) * h * spread
  const origin = radial(a).multiplyScalar(
    radialDistance * (low ? 0.68 : vase ? 0.09 : arch ? 0.16 : hedge ? 0.53 : 0.28),
  )
  origin.y = -0.008 * h
  if (kerda || gugal || aak) origin.multiplyScalar(0.44)
  origin.x += p.lean * h * 0.12
  if (hedge) origin.z *= 0.46
  const step = radial(a).multiplyScalar(radialDistance * (0.58 + p.irregularity * r() * 0.17))
  step.y = h * (0.72 - (1 - p.lift) * u * 0.94 + 0.064 * r()) - origin.y
  if (mound) step.y = h * (0.74 - 0.41 * u + 0.035 * r())
  if (hedge) {
    step.x = 1.56 * radialDistance * Math.cos(a)
    step.z = 0.41 * radialDistance * Math.sin(a)
    step.y = h * (0.68 + 0.04 * r()) - origin.y
  }
  if (low) {
    step.multiplyScalar(1.94)
    step.y = h * (0.35 - 0.29 * u + 0.046 * r())
  } else if (arch) {
    step.multiplyScalar(1.34)
    step.y = h * (0.77 - 0.48 * u + 0.06 * r())
    if (pilu) step.y -= h * 0.071
  } else if (vase) {
    step.multiplyScalar(1.21)
    step.y = h * (0.71 - 0.11 * u + 0.09 * r())
  } else if (upright) {
    step.multiplyScalar(0.47)
    step.y = h * (0.78 - 0.21 * u + 0.08 * r())
  } else if (habit === 'cushion') {
    step.y = h * (0.63 * Math.sqrt(1 - 0.93 * u) + 0.024 * r())
  } else if (habit === 'layered') {
    step.multiplyScalar(1.12)
    step.y = h * (0.71 - 0.17 * Math.floor(3 * u) + 0.04 * r())
  }
  // Retain the user's trained hedge and explicit habit overrides.
  if (habit === profile.architecture && !hedge) {
    switch (p.species) {
      case 'Common Box':
        step.y = h * (0.73 - 0.21 * u * u + 0.055 * r()) - origin.y
        break
      case 'Rosemary':
        step.x *= 1.22
        step.z *= 1.22
        step.y = h * (0.86 - 0.36 * u + 0.128 * r()) - origin.y
        break
      case 'Big Sagebrush':
        step.x *= 1.18
        step.z *= 1.18
        step.y = h * (0.74 - 0.32 * u + 0.19 * r()) - origin.y
        break
      case 'Dwarf Birch':
        step.x *= 1.19
        step.z *= 1.19
        step.y = h * (0.39 - 0.28 * u + 0.083 * r()) - origin.y
        break
    }
  }
  if (ber && habit === 'cushion') {
    step.x *= 1.58
    step.z *= 1.58
  }
  if (kerda || gugal) {
    step.x *= 1.24
    step.z *= 1.24
    if (kerda) step.y *= 0.94
  }
  const radius = p.radius * ((gugal ? 0.72 : kerda ? 0.55 : 0.3) + 0.18 * r())
  if (profile.caudex) {
    // Cluster the canes on the shoulder of the swollen stem.
    origin.copy(at(trunk, 0.98 - 0.38 * u))
    step.y = Math.max(0.13 * h, step.y - origin.y)
  } else if (u > 0.24)
    limb(at(trunk, 0.16), origin.clone().sub(at(trunk, 0.16)), radius * 1.3, 4, 5, 1, 0.03, 0.6)
  const archHeight = arch ? (pilu ? 0.36 : 0.48) : vase ? -0.22 : low ? 0.04 : -0.046
  const cane = limb(origin, step, radius, 10, 7, 1, archHeight)
  for (let k = 0; k < p.forks; k++) {
    const v = (k + 0.72 + 0.2 * r()) / p.forks
    const start = at(cane, p.start + (1 - p.start) * v)
    const angle = a + (k % 2 ? 1 : -1) * (1.38 - 0.83 * v + 0.43 * r())
    const branch = radial(angle).multiplyScalar(h * spread * (0.67 - 0.5 * v + 0.15 * r()))
    if (hedge) branch.z *= 0.46
    branch.y = h * (0.012 + 0.23 * p.lift + 0.074 * r() - 0.115 * u + 0.08 * v)
    if (box) {
      // Clip the lateral tips to a rounded envelope, retaining the stem structure.
      const y = 0.5 + 0.39 * Math.cos(Math.PI * u) + 0.105 * (v - 0.5)
      const reach = spread * 0.86 * Math.sqrt(1 - ((y - 0.5) / 0.5) ** 2)
      const end = radial(a + (k % 2 ? 1 : -1) * (0.21 + 0.32 * u)).multiplyScalar(h * reach)
      end.y = y * h
      branch.copy(end).sub(start)
    }
    if (low) {
      branch.multiplyScalar(1.3)
      branch.y = h * (0.043 + 0.062 * v)
    } else if (arch) branch.y += h * (0.16 - 0.35 * v) * u
    else if (upright) {
      branch.multiplyScalar(0.57)
      branch.y += 0.126 * h
    } else if (vase) branch.y += h * 0.055
    else if (habit === 'layered') branch.y *= 0.47
    if (gugal) branch.y *= 0.73
    if (ber && habit === 'cushion') {
      branch.y = h * (0.36 - 0.38 * u + 0.058 * r())
      branch.x *= 1.23
      branch.z *= 1.23
    }
    if (pilu && arch) {
      branch.y -= h * (0.02 + 0.24 * u)
      branch.multiplyScalar(1.28)
    }
    if (kerda) branch.y += h * (0.023 + 0.067 * r())
    if (pilu || ber) branch.y = Math.max(branch.y, 0.085 * h - start.y)
    const fork = limb(
      start,
      branch,
      radius * (0.56 - 0.35 * v) * (kerda ? 0.65 : 1),
      6,
      5,
      2,
      arch ? (pilu ? 0.22 : 0.36) : pendant ? 0.29 : low ? 0.015 : 0.11,
    )
    if (ber || gugal || kerda) {
      // Woody spurs belong to the branch, even with all foliage removed.
      for (const t of [0.36, 0.72]) {
        const spur = radial(angle + (t < 0.5 ? 1.4 : -1.4)).multiplyScalar(h * (gugal ? 0.036 : 0.014))
        spur.y = h * 0.009 * r()
        limb(at(fork, t), spur, h * 0.0011, 2, 3, 3, ber ? -0.14 : 0)
      }
    }
    if (aak) {
      // Opposite, broad leaves sit in pairs below the terminal flower cluster.
      const light = 0.76 + 0.27 * v
      spray(fork, start, light, p.variant === 'sparse' ? 0.21 : 0.42)
      if (p.shape !== 'bloom' || leafRand() > p.density * 0.48) continue
      for (let n = 0; n < 8; n++) {
        const bearing = n * 2.4 + angle
        const dir = radial(bearing)
          .addScaledVector(up, 0.39 + n * 0.26)
          .normalize()
        blade(
          at(fork, 1 - n * 0.012),
          dir,
          radial(bearing + Math.PI / 2),
          h * p.leafSize * 0.064,
          start,
          light * 1.45,
          0.51,
          true,
        )
      }
      continue
    }
    const shoots = kerda ? 9 : gugal ? 3 : 5
    for (let m = 0; m < shoots; m++) {
      const base = at(fork, shoots === 5 ? 0.18 + 0.18 * m : (0.9 * (m + 1)) / shoots)
      const twig = radial(angle + m * 2.4).multiplyScalar(h * (0.092 + 0.048 * r()))
      twig.y = h * (0.066 + 0.082 * p.lift + 0.076 * r() - 0.063 * u)
      if (pendant) twig.y *= 1 - (1.75 * m) / 4
      if (profile.berries && m >= 3) twig.multiplyScalar(1.33)
      if (kind === 'bracts' && m === 4) twig.multiplyScalar(1.62)
      if (profile.bellScale && m >= 3) twig.multiplyScalar(1.28)
      if (box) twig.multiplyScalar(0.58)
      if (low) twig.y += 0.052 * h
      if (arch) twig.y -= 0.055 * h * v
      if (hedge) twig.z *= 0.55
      if (ber && habit === 'cushion') twig.y *= 0.68
      if (pilu) {
        twig.multiplyScalar(0.68)
        twig.y = Math.max(0.059 * h - base.y, -h * (0.19 + 0.29 * u + 0.11 * r()))
      }
      if (kerda) {
        twig.multiplyScalar(1.28)
        twig.y = h * (0.097 + 0.11 * r() - 0.094 * u)
      }
      const shoot = limb(
        base,
        twig,
        Math.max(0.0004, radius * (gugal ? 0.19 : 0.14)),
        pilu || kerda ? 6 : 3,
        3,
        kerda || gugal || pilu ? 2 : 3,
        pilu ? 0.21 : 0.04,
        kerda ? 0.42 : 0,
      )
      const light = 0.68 + 0.3 * v + 0.15 * r()
      const sparse = p.variant === 'sparse'
      if (kerda) {
        // Mature caper shoots photosynthesise without a leaf canopy.
        // Spring flowers are the only cards. Keep the fine green stems
        // on the wood stream so that turning flowers off leaves them intact.
        for (let n = 0; n < 3; n++) {
          const bearing = angle + n * 2.4 + m
          const joint = at(shoot, 0.26 + n * 0.28)
          const ray = radial(bearing).multiplyScalar(h * (0.064 + r() * 0.026))
          ray.y = h * (0.037 + 0.065 * r())
          const tip = limb(joint, ray, h * 0.00123, 3, 3, 3, 0.045, 0.35)
          if (!p.density || leafRand() > p.density * (sparse ? 0.035 : 0.137)) continue
          const dir = radial(bearing)
            .addScaledVector(up, 0.58 + j())
            .normalize()
          const side = radial(bearing + Math.PI / 2)
          for (let plane = 0; plane < 2; plane++)
            blade(
              at(tip, 0.76),
              dir,
              side.clone().applyAxisAngle(dir, (plane * Math.PI) / 2),
              h * p.leafSize * 0.111,
              joint,
              light * 1.49,
              0.49,
              true,
              plane,
            )
        }
        continue
      }
      if (gugal) {
        if (leafRand() < (sparse ? 0.26 : 0.64)) spray(shoot, base, light, 0.28)
        continue
      }
      if (kind === 'forsythia' && p.shape === 'bloom') {
        if (m === 0) spray(shoot, base, light, 0.24)
        for (let node = 1; node <= 5; node++) {
          if (leafRand() > p.density * (sparse ? 0.32 : 0.82)) continue
          const joint = at(shoot, node / 5)
          const bearing = angle + node * 2.4
          const axis = radial(bearing)
            .addScaledVector(up, 0.34 * j())
            .normalize()
          const side = radial(bearing + Math.PI / 2)
          const size = h * p.leafSize * 0.095
          for (let n = 0; n < 4; n++) {
            const ray = side.clone().applyAxisAngle(axis, (n * Math.PI) / 2)
            blade(
              joint,
              ray.addScaledVector(axis, 0.62).normalize(),
              axis.clone().cross(ray).normalize(),
              size,
              joint,
              light,
              0.31,
              true,
              n % 2,
            )
          }
        }
        continue
      }
      spray(
        shoot,
        base,
        light,
        (sparse ? 0.43 : 1) *
          (kind === 'globe' ? 0.6 : kind === 'bracts' ? (m === 4 ? 0.19 : 0.64) : 1.26),
      )
      if (m === 0) spray(fork, start, light, 0.97)
      const tip = shoot.at(-1)
      const unit = h * p.leafSize * 0.1 * (profile.flowerScale ?? 1)
      if (kind === 'rings' || kind === 'cylinder') {
        // Always grow the flower stalk on the same shoots. Foliage edits
        // must not advance the wood RNG or move subsequent branches.
        if (m < 3 || (i + 2 * k + m) % 4 === 0) continue
        const ring = kind === 'rings'
        const axis = radial(angle)
          .multiplyScalar(ring ? 0.22 : 0.79)
          .add(up)
          .normalize()
        const side = radial(angle + Math.PI / 2)
        const length = h * profile.leafSize * 0.1 * (ring ? 5.3 : 3.8)
        const spike = limb(tip, axis.clone().multiplyScalar(length), radius * 0.094, 4, 3, 3, 0)
        if (p.shape !== 'bloom' || !p.density || leafRand() > 0.83 * p.density * (sparse ? 0.46 : 1))
          continue
        for (let k = 0; k < (ring ? 36 : 64); k++) {
          const t = ring ? 0.2 + 0.34 * Math.floor(k / 12) : 0.09 + (0.9 * k) / 64
          const joint = at(spike, t)
          const ray = side
            .clone()
            .applyAxisAngle(axis, 2.4 * k)
            .addScaledVector(axis, ring ? 0.43 : 0.13)
            .normalize()
          blade(
            joint,
            ray,
            ray.clone().cross(axis).normalize(),
            unit * (ring ? 1.36 : 0.89) * (1 + 0.14 * j()),
            tip,
            1.38 * light,
            ring ? 0.16 : 0.096,
            true,
            0,
          )
        }
        continue
      }
      if (!kind || p.shape !== 'bloom' || !p.density) continue
      if (kind === 'lacecap') {
        if (m < 3 || leafRand() > 0.41 * p.density * (sparse ? 0.5 : 1)) continue
        // Guelder rose has a flat head with much larger marginal florets.
        for (let n = 0; n < 24; n++) {
          const rim = n >= 16
          const a = angle + (rim ? (n * Math.PI) / 4 : n * 2.4)
          const point = tip
            .clone()
            .addScaledVector(radial(a), unit * (rim ? 1.29 : 0.98 * Math.sqrt(n / 16)))
          point.y += (rim ? 0.48 : 0.82 - n * 0.016) * unit
          const reach = point.clone().sub(tip)
          const side = radial(a + Math.PI / 2)
          const length = reach.length()
          blade(tip, reach.normalize(), side, length * 1.04, tip, light, 0.037, true, 1)
          blade(point, up, side, unit * (rim ? 1.45 : 0.71), tip, light * 1.31, 0.52, true, 0)
        }
        continue
      }
      if (kind === 'pincushion') {
        if (m < 4 || leafRand() > 0.64 * p.density * (sparse ? 0.46 : 1)) continue
        // Long curved styles carry a small contrasting tip. Two segments
        // give each one a bend, with the outer row curving most strongly.
        for (let n = 0; n < 37; n++) {
          const t = Math.sqrt((n + 0.5) / 37)
          const bearing = n * 2.4 + angle
          const side = radial(bearing + Math.PI / 2)
          const ray = radial(bearing)
          const first = ray
            .clone()
            .multiplyScalar(1.63 * t)
            .add(up)
            .normalize()
          const joint = tip.clone().addScaledVector(first, unit * 0.89)
          blade(tip, first, side, unit * 0.934, tip, light, 0.134, true, 0)
          const second = ray
            .multiplyScalar(0.39 * t)
            .add(up)
            .normalize()
          const length = unit * (0.964 + 0.18 * j())
          blade(joint, second, side, length, tip, light * 1.23, 0.094, true, 0)
          const end = joint.addScaledVector(second, length * 0.89)
          blade(end, second, side, unit * 0.284, tip, light * 1.47, 0.424, true, 1)
        }
        continue
      }
      if (kind === 'bracts') {
        // Poinsettia colour comes from large leaves around a terminal bud.
        if (m < 4 || leafRand() > 0.89 * p.density) continue
        for (let n = 0; n < 10; n++) {
          const bearing = angle + 2.4 * n,
            dir = radial(bearing)
          dir.y = 0.04 + 0.083 * n
          blade(
            tip,
            dir.normalize(),
            radial(bearing + Math.PI / 2),
            unit * (2.24 - 0.138 * n),
            tip,
            light,
            0.314,
            true,
            n % 2,
          )
        }
        continue
      }
      if (profile.berries) {
        // Axillary whorls for beautyberries, or a single terminal corymb.
        if (m < 3 || leafRand() > 0.81 * p.density * (sparse ? 0.45 : 1)) continue
        for (let n = 0; n < profile.nodes; n++) {
          const joint = at(shoot, 1 - n * 0.205)
          for (let k = 0; k < profile.berries; k++) {
            const bearing = angle + 2.4 * k + n
            const dir = radial(bearing)
            dir.y = profile.nodes === 1 ? 0.78 - 0.087 * k : -0.36 + 0.22 * (k % 3)
            dir.normalize()
            const size = unit * (profile.berries < 4 ? 1.04 : 0.676) * (1 + 0.12 * j())
            const side = radial(bearing + Math.PI / 2)
            for (let plane = 0; plane < 2; plane++)
              blade(
                joint,
                dir,
                side.clone().applyAxisAngle(dir, (plane * Math.PI) / 2),
                size,
                tip,
                light * 1.29,
                0.415,
                true,
                k % 2,
              )
          }
        }
        continue
      }
      if (kind === 'bells' || kind === 'trumpets') {
        if (m >= 3 && leafRand() < 0.48 * p.density * (sparse ? 0.48 : 1))
          floweringSpray(
            kind,
            tip,
            angle,
            unit * (profile.bellScale ?? 1),
            light,
            blade,
            j,
            profile.bellSpike,
          )
        continue
      }
      if (kind === 'lantern') {
        if (m < 3 || leafRand() > 0.32 * p.density * (sparse ? 0.48 : 1)) continue
        // Pendant pink filaments above a shorter, yellow fertile half.
        const down = radial(angle).multiplyScalar(0.23).sub(up).normalize()
        for (let n = 0; n < 24; n++) {
          const t = n / 24
          const point = tip.clone().addScaledVector(down, unit * (0.44 + 2.5 * t))
          const dir = radial(n * 2.4 + angle)
            .addScaledVector(down, 0.46)
            .normalize()
          const side = dir.clone().cross(down).normalize()
          blade(
            point,
            dir,
            side,
            unit * (t < 0.62 ? 0.96 : 0.64),
            tip,
            light * 1.4,
            0.29,
            true,
            t < 0.62 ? 0 : 1,
          )
        }
        continue
      }
      if (kind === 'rays') {
        if (m >= 2 && leafRand() < 0.55 * p.density * (sparse ? 0.48 : 1)) {
          // Hold a single composite head above the silvery mound.
          const dir = radial(angle + j())
            .addScaledVector(up, 0.33 + j() * 0.6)
            .normalize()
          const side = dir.clone().cross(up).normalize()
          blade(tip, up, side, unit * 2.75, tip, light, 0.05, true, 1)
          const end = tip.clone().addScaledVector(up, unit * 2.39)
          blade(end, dir, side, unit * 1.57, tip, light * 1.44, 0.53, true, 0)
        }
        continue
      }
      const odds = pendant
        ? 0.78
        : kind === 'sphere'
          ? 0.18
          : kind === 'protea'
            ? 0.1
            : kind === 'candle'
              ? 0.085
              : kind === 'single'
                ? 0.87
                : kind === 'spire'
                  ? 0.88
                  : 0.26
      if (
        leafRand() >
        odds * (0.34 + v) * p.density * (sparse ? 0.48 : 1) * (profile.flowerFrequency ?? 1)
      )
        continue
      const scale =
        unit * (kind === 'single' ? 1.56 : kind === 'spire' ? 1.84 : kind === 'panicle' ? 1.32 : 1)
      // Flower heads use the second atlas row. Spiral florets make domes,
      // upright spikes, flat cymes and rings of bracts on the same stems.
      if (pendant) {
        const down = new Vector3(0.09 * j(), -1, 0.09 * j()).normalize()
        const side = radial(a + j())
        const length = (profile.tubeLength ?? 1.08) * scale
        if (profile.funnel) {
          for (let i = 0; i < 3; i++)
            blade(
              tip,
              down,
              radial(a + (i * Math.PI) / 3),
              length,
              tip,
              light * 1.37,
              profile.funnel,
              true,
              0,
            )
          continue
        }
        const base = tip.clone().addScaledVector(down, length)
        blade(tip, down, side, length + scale * 0.07, tip, light, 0.07, true, 0)
        if (profile.tubeLength) {
          blade(
            tip,
            down,
            side.clone().cross(down).normalize(),
            length + scale * 0.07,
            tip,
            light,
            0.07,
            true,
            0,
          )
        }
        for (let q = 0; q < 4; q++) {
          const out = radial(a + (q * Math.PI) / 2)
          const tangent = radial(a + ((q + 1) * Math.PI) / 2)
          blade(
            base,
            out.addScaledVector(down, 0.68).normalize(),
            tangent,
            scale * 1.17,
            tip,
            light * 1.42,
            0.22,
            true,
            0,
          )
          blade(
            base,
            down.clone().addScaledVector(out, 0.29).normalize(),
            tangent,
            scale * 1.25,
            tip,
            light * 1.58,
            0.32,
            true,
            1,
          )
        }
        continue
      }
      const spike = ['spire', 'panicle', 'candle'].includes(kind)
      const count = {
        sphere: 58,
        spire: 13,
        panicle: 14,
        candle: 34,
        globe: 23,
        flat: 21,
        protea: 56,
        single: 3,
        cluster: 5,
      }[kind]
      const drop = profile.flowerDrop ?? 0
      if (drop) blade(tip, up.clone().negate(), radial(a), scale * drop, tip, light, 0.036, true, 0)
      for (let f = 0; f < count; f++) {
        const t = (f + 0.5) / count,
          bearing = f * 2.4 + a + j() * 0.18
        const direction = radial(bearing),
          point = tip.clone()
        let size = 0.92
        let width = 0.55,
          tile
        if (kind === 'sphere') {
          const y = 2 * t - 1
          direction.multiplyScalar(Math.sqrt(1 - y * y))
          direction.y = y
          point.addScaledVector(up, (drop ? -drop : 0.88) * scale)
          size = 1.12
          width = drop ? 0.499 : 0.226
        } else if (spike) {
          point.y += scale * t * (kind === 'candle' ? 3.3 : 2.1)
          size = kind === 'candle' ? 1.04 : kind === 'spire' ? 0.62 : 1.45 - 0.68 * t
          direction.y = 0.34
        } else if (kind === 'protea') {
          // A pale domed brush inside a ring of overlapping pink bracts.
          const core = f < 30
          const radius = core ? Math.sqrt(f / 30) * 0.88 : 0.86 + (0.38 * (f - 30)) / 26
          point.addScaledVector(direction, scale * radius)
          direction.multiplyScalar(core ? 0.09 : 0.15 + (0.5 * (f - 30)) / 26)
          direction.y = 1
          size = core ? 2.1 - 0.52 * radius * radius : 1.83
          width = core ? 0.112 : 0.234
          tile = core ? 1 : 0
        } else {
          direction.y = kind === 'flat' ? 2 : 1.5 - t * 1.4
          if (kind !== 'single') {
            point.addScaledVector(
              direction,
              scale * Math.sqrt(t) * (kind === 'globe' || kind === 'flat' ? 1.37 : 0.96),
            )
            point.y += scale * (kind === 'flat' ? 0.69 - 0.34 * t : 1.16 * (1 - t))
          }
          size = kind === 'globe' ? 0.98 : kind === 'flat' ? 1.01 : kind === 'single' ? 1.42 : 1.24
        }
        const dir = direction.normalize()
        const side = radial(bearing + Math.PI / 2).applyAxisAngle(dir, 0.46 * j())
        const length = scale * size * (1 + 0.19 * j())
        point.addScaledVector(up, 0.08 * scale)
        blade(point, dir, side, length, tip, light * 1.24, width, true, tile)
      }
    }
  }
}

const { sin, cos, abs, PI, pow, exp, round, atan2, hypot, max, min } = Math
const clamp = (t) => max(0, min(1, t))
export function edgeOffset(style, phase, depth) {
  const x = phase - Math.floor(phase)
  switch (style) {
    case 'serrate':
      return depth * (x - 0.72)
    case 'double':
      return depth * (0.66 * x + 0.34 * ((x * 3) % 1) - 0.66)
    case 'scalloped':
      return depth * (sin(x * PI) - 0.84)
    case 'spiny':
      return depth * (pow(abs(2 * x - 1), 0.62) - 0.64 + pow(abs(2 * x - 1), 14) * 0.41)
    case 'wavy':
      return depth * sin(phase * PI * 2)
    default:
      return 0
  }
}
// Shape functions work in petiole-to-apex coordinates. The mixed profile
// keeps entire, left/right mitten and three-lobed leaves on the same shoot.
export function outlineWidth(form, f, x, side, variant, profile, p, outline) {
  const arch = sin(f * PI)
  if (form === 'mixed') form = ['ellipse', 'mitten', 'lobed', 'mitten'][variant]
  switch (form) {
    case 'fiddle':
      outline = pow(arch, 0.41) * (0.72 + 0.43 * f - 0.37 * exp(-((f - 0.44) ** 2) * 48))
      break
    case 'spoon':
      outline = 0.95 * pow(arch, 0.42) * (0.25 + 1.6 * f * f)
      break
    case 'bilobed':
      outline = 0.92 * pow(arch, 0.33)
      break
    case 'mitten':
      outline = pow(arch, 0.57) * (0.64 + 0.14 * f)
      if (side === (variant === 3 ? -1 : 1))
        outline += 0.38 * exp(-((f - 0.45) ** 2) * 93) - 0.27 * exp(-((f - 0.55) ** 2) * 137)
      break
    case 'lobed': {
      if (profile.form === 'mixed') {
        outline =
          0.61 * pow(arch, 0.56) +
          0.38 * exp(-((f - 0.46) ** 2) * 98) -
          0.22 * exp(-((f - 0.57) ** 2) * 111)
        break
      }
      const count = profile.lobes ?? 2
      const dip = pow(
        0.5 +
          0.5 *
            cos((f - 0.175 * x - 0.031 * side) * PI * 2 * count + 0.54 + 0.25 * sin(18 * f + variant)),
        2.65,
      )
      outline = 0.91 * pow(arch, 0.51) * (1 - (profile.depth ?? 0.49) * dip)
      break
    }
  }
  // Triangular and rhombic blades differ mainly in where their widest
  // point falls. Keep margin, taper and tip controls downstream.
  switch (profile.blade) {
    case 'Dwarf Birch':
      outline = 0.92 * pow(arch, 0.43) * (0.91 + 0.21 * f)
      break
    case 'Cork Oak':
      outline = 0.84 * pow(arch, 0.46) * (1.07 - 0.11 * f)
      break
    case 'European Beech':
    case 'American Beech':
    case 'European Hornbeam':
      outline = 0.9 * pow(arch, 0.57) * (1.13 - 0.26 * f) * (1 - 0.4 * pow(f, 7))
      break
    case 'Lenga Beech':
      outline = 0.91 * pow(arch, 0.46) * (1.09 - 0.15 * f)
      break
    case 'Black Alder':
      outline = 0.91 * pow(arch, 0.42) * (0.71 + 0.55 * f)
      break
    case 'Black Tupelo':
    case 'Common Box':
    case 'Argan Tree':
      outline = 0.9 * pow(arch, 0.46) * (0.76 + 0.45 * f)
      break
    case 'Eastern Cottonwood':
      outline = 0.94 * pow(min(f / 0.214, (1 - f) / 0.786), 0.86)
      break
    case 'Japanese Zelkova':
    case 'Apple Tree':
      outline = 0.87 * pow(arch, 0.59) * (1.2 - 0.42 * f) * (1 - 0.34 * pow(f, 6))
      break
    case 'Sweet Orange':
      // The two wings on either side of the stalk taper into the blade.
      outline =
        f < 0.134
          ? 0.157 * sin((f * PI) / 0.134) + 0.028
          : 0.88 * pow(sin(((f - 0.134) * PI) / 0.866), 0.57)
      break
    case 'Indian Banyan':
    case 'Southern Magnolia':
    case 'Moreton Bay Fig':
      outline = 0.87 * pow(arch, 0.44) * (0.86 + 0.24 * f) * (1 - 0.33 * pow(f, 10))
      break
    case 'Big Sagebrush': {
      // Three blunt teeth at the distal end of a narrow, wedge-shaped leaf.
      const tip = 0.934 + 0.058 * cos(7.5 * x + side * 0.22)
      outline = f > tip ? 0 : 0.91 * pow(arch, 0.26) * (0.21 + 1.15 * f)
      break
    }
    case 'Rosemary':
      outline = 0.84 * pow(arch, 0.19) * (0.8 + 0.3 * f)
      break
    case 'Coast Banksia':
    case 'Old Man Banksia':
      outline = 0.92 * pow(arch, 0.32) * (0.52 + 0.81 * f)
      break
    case 'Golden Wattle':
    case 'Himalayan Rhododendron':
      outline = 0.75 * pow(arch, 0.58) * (0.69 + 0.6 * f)
      break
    case 'Lilly Pilly':
    case 'Surinam Cherry':
    case 'Chilean Firebush':
      outline = 0.86 * pow(arch, 0.59) * (1.08 - 0.2 * f) * (1 - 0.53 * pow(f, 6))
      break
    case 'Orchid Tree':
      outline = 0.92 * pow(arch, 0.4) * (1.12 - 0.2 * f)
      break
    case 'Silver Birch':
      outline = 0.91 * pow(min(f / 0.27, (1 - f) / 0.73), 0.84)
      break
    case 'River Birch':
      outline = 0.92 * pow(min(f / 0.53, (1 - f) / 0.47), 0.75)
      break
    case 'Paper Birch':
      outline = 0.89 * pow(arch, 0.5) * (1.23 - 0.46 * f) * (1 - 0.32 * pow(f, 6))
      break
    case 'Himalayan Birch':
      outline = 0.86 * pow(arch, 0.62) * (1.13 - 0.27 * f) * (1 - 0.54 * pow(f, 8))
      break
    case 'Mountain Birch':
      outline = 0.92 * pow(arch, 0.48) * (1.07 - 0.17 * f)
      break
    case 'Quaking Aspen':
      outline = 0.91 * pow(arch, 0.45) * (1.16 - 0.38 * f) * (1 - 0.49 * pow(f, 6))
      break
  }
  if (profile.blade && form === 'lance') {
    // A narrow falcate blade follows its midrib without clipping the atlas.
    outline = (0.87 - abs(profile.bend || 0) * 0.49) * pow(arch, 0.72) * (1.25 - 0.56 * f)
  }
  switch (profile.blade) {
    case 'Coconut Palm':
    case 'Cuban Royal Palm':
    case 'Chilean Wine Palm': {
      const wine = profile.blade === 'Chilean Wine Palm'
      const taper = wine ? 3.83 : profile.blade === 'Cuban Royal Palm' ? 2.37 : 1.81
      outline = (wine ? 0.89 : 0.79) * pow(1 - f ** taper, 0.69) * (0.64 + 0.36 * (1 - (1 - f) ** 9))
      // Small terminal clefts on the longer coconut leaflets.
      if (profile.blade === 'Coconut Palm' && variant % 2 && f > 0.983 - 0.138 * exp(-x * 24))
        outline = 0
      break
    }
    case 'Canary Island Date Palm':
    case 'Date Palm':
      outline = (profile.blade === 'Date Palm' ? 0.87 : 0.94) * pow(1 - f, 0.64) * (0.67 + 1.04 * f)
      break
    case 'Kauri':
      outline = 0.906 * pow(arch, 0.26) * (0.69 + 0.58 * f) * (1 - 0.135 * pow(f, 12))
      break
    case 'Outeniqua Yellowwood':
      outline = 0.823 * pow(arch, 0.44) * (1.22 - 0.59 * f) * (1 - 0.55 * pow(f, 7))
      break
  }
  if (profile.oak) {
    // The lobes turn towards the apex. Offset the sinuses on opposite sides
    // without moving the midrib, retaining broad shoulders above the bur oak waist.
    const red = profile.oak === 'pointed',
      bur = profile.oak === 'waist'
    const lobes = profile.lobes ?? (red ? 5 : 4)
    const phase =
      (f - (red ? 0.182 : 0.12) * x) * lobes +
      0.17 * side +
      0.074 * sin(16 * f + variant) +
      0.083 * variant +
      0.053 * sin(f * 27 + 1.3 * side) +
      0.036 * side * sin(f * 11 + variant)
    const d = abs(phase - round(phase)) * 2
    const wave = red
      ? pow(1 - d, 0.79) + 0.176 * sin(3.9 * PI * d) * sin(PI * d)
      : pow(max(0, 1 - d * d), 0.65)
    const depth = profile.depth ?? (bur ? 0.54 : red ? 0.57 : 0.46)
    outline = pow(arch, 0.43) * (0.73 + 0.32 * f) * (1 - depth + depth * wave)
    outline *= 1 + 0.057 * sin(11 * f + side + variant) + 0.038 * sin(23 * f + side * 2)
    if (bur) outline += 0.16 * exp(-((f - 0.732) ** 2) * 63)
    if (red) outline *= 1 - 0.28 * pow(f, 7)
    if (bur) outline *= 0.89 + 0.13 * f - 0.59 * exp(-((f - 0.46) ** 2) * 162)
    if (!red && !bur) outline += 0.18 * exp(-((f - 0.064) ** 2) * 490)
  }
  const teeth = profile.teeth || 12
  if (p.margin !== 'native') outline += edgeOffset(p.margin, f * teeth + 0.19 * side, p.toothDepth)
  outline *= 1 + p.taper * (f - 0.5) + side * p.asymmetry * arch
  if (p.apex > 0) outline *= 1 - 0.91 * clamp(((f - 1 + p.apex) * 2) / p.apex)
  return min(0.974, outline)
}

export function veinPattern(p, signed, f, outline, ribs, noise) {
  const x = abs(signed)
  const mid = exp((-x * 64) / p.veinWidth)
  let q = f - 0.27 * x - 0.11 * x * x + 0.009 * noise
  switch (p.venation) {
    case 'parallel':
      q = x * (0.67 + 0.26 * f)
      break
    case 'palmate':
      q = atan2(signed, (f - 0.095) * 1.53) / PI
      break
    case 'arcuate':
      q = f - 0.64 * x * x - 0.14 * x
      break
    case 'forked': {
      const radius = hypot(x, f)
      const angle = atan2(x, f) * ribs
      return (
        0.8 * exp((-abs(sin(angle * (radius > 0.66 ? 4 : radius > 0.31 ? 2 : 1))) * 9) / p.veinWidth)
      )
    }
  }
  const rib = exp((-abs(q * ribs - round(q * ribs)) * 23) / p.veinWidth)
  const border = p.venation === 'marginal' ? exp((-abs(x - outline * 0.89) * 57) / p.veinWidth) : 0
  return (
    mid +
    0.72 * rib * (1 - 0.6 * x) +
    0.81 * border +
    0.137 * exp(-abs(sin(133 * q + 35 * x + noise)) * 8)
  )
}

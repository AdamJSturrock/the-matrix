import { evergreenBark } from './plants/evergreen-bark.js'
import { gumSkin, shedBark } from './plants/gum-bark.js'
import { structure } from './bark-patterns.js'
import { random } from './rules.js'

const { abs, floor, max, min } = Math
const clamp = (x) => max(0, min(1, x))
function smooth(x) {
  x = clamp(x)
  return x * x * (3 - 2 * x)
}

// Sparse healed branch sockets. Each scar fits inside its own cell, so the
// outward bend in the fibres and the raised rim both tile without seams.
function sockets(noise, amount) {
  const sites = []
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 4; i++) {
      const rand = (k) => noise((i + k * 5) / 89, (j + k * 7) / 67, 89, 67)
      const radius = (0.38 + 0.62 * rand(4)) * smooth((amount - rand(1)) * 6)
      sites.push({
        x: 0.36 + rand(2) * 0.28,
        y: 0.38 + rand(3) * 0.24,
        size: radius,
        slant: (rand(5) - 0.5) * 0.7,
        stretch: 0.81 + rand(6) * 0.34,
      })
    }
  return sites
}

// Several surfaces have species-specific grain, scars and colour patterns.
// Keep their identity local to bark generation, independent of the host crown.
export function barkSettings(p) {
  return p.barkSource && p.barkSource !== 'native' ? { ...p, species: p.barkSource } : p
}

// Evaluate the same periodic ridge field in trunk space and texture space.
// Reuse one sample per generator to avoid allocating objects for every texel.
export function barkField(type, { noise, cells }, scars, settings = {}) {
  const scale = settings.grooveScale ?? 1,
    depth = settings.grooveDepth ?? 1
  const period = (n) => max(2, Math.round(n / scale))
  const special =
    shedBark(gumSkin(type, settings.species), { noise }, settings) ??
    evergreenBark(type, settings, { noise, cells })
  const sculpt = special ?? structure(type, { noise, cells }, settings)
  const sample = {}
  const aspen = type === 'lenticel' && settings.species === 'Quaking Aspen'
  const sites = scars && type !== 'ringed' ? sockets(noise, scars) : null
  const plate = type === 'plate'
  const fissured = !special && (type === 'furrowed' || plate)
  return (u, v) => {
    const drift = noise(u, v, 5, 3) - 0.5
    const grain = noise(u, v, 15, 8) - 0.5
    const chip = noise(u, v, 47, 31) - 0.5
    const grit = noise(u, v, 133, 119) - 0.5
    let x = u + 0.061 * drift + 0.024 * grain + 0.009 * chip + 0.003 * grit
    x += ((settings.grainLean ?? 0) * Math.sin(2 * Math.PI * v)) / 6.283185
    let y = v + 0.058 * grain + 0.016 * chip + 0.005 * grit
    let wound = 0,
      rim = 0,
      rings = 0,
      core = 0
    if (sites) {
      const sx = (u - floor(u)) * (aspen ? 2 : 4),
        sy = (v - floor(v)) * 3
      const site = sites[floor(sy) * 4 + floor(sx)]
      if (site.size > 0) {
        const dy = (sy - floor(sy) - site.y) / site.size
        const dx = (sx - floor(sx) - site.x) / site.size + dy * site.slant
        // Healed aspen branch bases leave a horizontal eye with tapered ends.
        const d2 = aspen
          ? (0.94 * abs(dx) + 1.24 * abs(dy + 0.57 * dx * dx)) ** 2
          : 1.44 * dx * dx + site.stretch * dy * dy
        if (d2 < 0.105) {
          const bend = 1 - smooth(d2 / 0.105)
          x -= dx * bend * site.size * 0.188
          y += dy * bend * site.size * 0.054
          const d = max(0, Math.sqrt(d2) * 7.6 + chip * 0.29 + grit * 0.17)
          core = 1 - smooth((d - 0.27) * 2.6)
          wound = 1 - smooth(abs(d - 0.53) * 6)
          rim = (1 - smooth(abs(d - 0.86) * 2.75)) * (0.91 + grain)
          rings = Math.sin(d * 30 + 1.9 * grit) * (1 - smooth(d * 0.74))
        }
      }
    }
    const edge = fissured ? cells(x, y, period(plate ? 10 : 19), period(plate ? 8 : 4)) : 1
    const groove = 1 - smooth(edge * (plate ? 5.2 : 3.3) + 0.32 * chip)
    const face = noise(x, y, period(plate ? 11 : 24), period(plate ? 12 : 5))
    sample.x = x
    sample.y = y
    sample.edge = edge
    sample.face = face
    sample.groove = groove
    sample.drift = drift
    sample.grain = grain
    sample.chip = chip
    sample.grit = grit
    sample.wound = wound
    sample.core = core
    sample.rings = rings
    sample.collar = rim
    sample.scar = 0.41 * rim - 0.39 * wound - 0.32 * core
    sample.relief =
      depth * (fissured ? 0.52 * (face - 0.5) + 0.26 * chip - 0.62 * groove : 0) + sample.scar
    if (!fissured) sculpt(sample, u, v)
    return sample
  }
}

export function paintBark(p, field, tint, { albedo, orm, height, n }) {
  p = barkSettings(p)
  const { noise, cells } = field
  const type = p.barkType
  const plate = type === 'plate'
  const sample = barkField(type, field, p.scars, p)
  const skin = gumSkin(type, p.species)
  const fineSkin =
    ['smooth', 'satin', 'lenticel', 'lace', 'spotted', 'scribbly'].includes(type) ||
    (type === 'paper' &&
      ['Silver Birch', 'Paper Birch', 'Mountain Birch', 'River Birch'].includes(p.species)) ||
    (type === 'scroll' && p.species === 'Himalayan Birch')
  const randomGrain = random(p.seed)
  const weather = p.weathering
  const juvenile = 1 - smooth(p.barkDevelopment ?? 1)
  // Channel multipliers keep the chosen bark tint editable across peel stages.
  const layers = [
    [0.61, 0.56, 0.77],
    [0.88, 0.53, 0.36],
    [1.09, 0.84, 0.49],
    [0.81, 1.04, 0.57],
    [0.43, 0.86, 0.69],
    [0.68, 0.81, 0.82],
  ]
  for (let j = 0, i = 0; j < n; j++)
    for (let k = 0; k < n; k++, i++) {
      const u = (k + 0.5) / n,
        v = (j + 0.5) / n
      const {
        x,
        y,
        face,
        edge,
        drift,
        grain,
        chip,
        grit,
        groove,
        relief,
        stain,
        fleck: underLayer,
        scar: socket,
        core,
        collar,
        rings,
        wound,
      } = sample(u, v)
      const dust = randomGrain() - 0.5
      const fibre = noise(x, y, 98, 18) - 0.5
      const thread = noise(x + 0.002 * grit, y, 237, 48) - 0.5
      const flake = noise(x, y, 86, 93) - 0.5
      const pore = noise(x, y, 213, 237) - 0.5
      const streak = noise(x, y, 42, 7) - 0.5
      const mottling = noise(u, v, 7, 10) - 0.5
      let h,
        value,
        exposed = 0,
        cavity = 0,
        layerTint,
        ash = 0
      if (stain === undefined && (type === 'furrowed' || plate)) {
        // Split the raised strips into smaller scales. Thin undercuts are
        // narrower than the troughs around them and break up along the grain.
        const small = cells(x + 0.004 * flake, y + 0.008 * fibre, plate ? 27 : 44, plate ? 19 : 11)
        const fault = 1 - smooth((small + 0.028 * thread) * 6.8)
        const broken = fault * smooth(0.58 + 1.6 * grain + 0.9 * chip + 0.71 * flake)
        const cleft = 1 - smooth((edge + 0.045 * thread + 0.035 * pore) * 10)
        const splinter = 1 - smooth(abs(fibre + 0.16 * thread + 0.05 * grit) * 13)
        const cross = noise(x, y + 0.019 * thread, 29, 152)
        const cut = smooth((cross + 0.21 * pore + 0.41 * chip - 0.76) * 6)
        const bevel = 1 - smooth(abs(small - 0.146) * 12)
        const peeling = (0.5 + grain) * (0.43 + 0.71 * flake + 0.37 * thread)
        const chips = (bevel * 0.6 + cut * 0.4) * peeling
        const striation = 0.25 * fibre + 0.15 * thread + 0.16 * streak + 0.085 * grit
        h =
          0.62 +
          relief +
          striation -
          0.16 * cleft -
          0.34 * broken -
          0.124 * splinter -
          0.13 * cut +
          0.14 * chips
        cavity = clamp(0.46 * groove + 0.46 * cleft + 0.48 * broken + 0.23 * splinter + 0.18 * cut)
        exposed = clamp(0.45 * groove + 0.5 * cut + 0.33 * broken + 0.41 * streak - 0.24 * drift)
        ash = smooth(0.34 + 0.86 * drift + 0.58 * mottling + 0.93 * streak + 0.37 * flake) * (1 - cavity)
        value =
          1.02 + 0.38 * (face - 0.5) + 0.2 * grain + 0.2 * chip + striation + 0.13 * flake + 0.33 * chips
      } else if (skin) {
        // Pale new skin, grey older sheets and warm intermediate streaks.
        const warm = skin.warm * (1 - underLayer)
        const cool = skin.cool * smooth(underLayer)
        layerTint = [1 + warm - cool * 0.54, 1 - 0.4 * warm, 1 - warm + cool]
        h = 0.48 + relief - socket + 0.016 * fibre + 0.019 * streak + 0.017 * pore
        cavity = groove * 0.57
        exposed = 0.09 + 0.24 * groove
        value = 0.987 + stain + 0.11 * drift + 0.061 * grain + 0.052 * streak + 0.033 * chip
      } else if (stain !== undefined) {
        const roughness = fineSkin ? 0.24 : 1
        const fissure = smooth((groove - 0.36) * 2.4)
        const fibres = (0.21 * fibre + 0.16 * thread + 0.1 * streak) * roughness
        h = 0.46 + relief - socket + fibres + 0.07 * pore - 0.12 * fissure
        cavity = clamp(0.51 * groove + 0.39 * fissure + 0.1 * roughness * flake)
        exposed = clamp(0.48 * groove + 0.72 * underLayer + 0.11 * grain)
        ash =
          clamp(0.21 + 0.29 * grain + 0.27 * drift - 0.51 * cavity) * (type === 'ironbark' ? 0.2 : 0.74)
        value =
          0.94 +
          stain +
          0.16 * grain +
          0.11 * drift +
          fibres +
          0.11 * flake +
          0.12 * chip +
          0.32 * relief
        if (type === 'smooth' && p.species === 'Quiver Tree')
          layerTint = [1.02, 0.88 + 0.21 * underLayer, 0.74 + 0.52 * underLayer]
        if (type === 'fibrous' && p.species === 'English Yew')
          layerTint = [1.08 - 0.24 * underLayer, 0.96 + 0.14 * underLayer, 0.91 + 0.24 * underLayer]
        if (type === 'paper' && p.species === 'River Birch')
          layerTint = [0.95 - 0.09 * underLayer, 1.18 - 0.38 * underLayer, 1.43 - 0.61 * underLayer]
        if (type === 'lace' || type === 'spotted')
          layerTint = [0.98 + 0.13 * underLayer, 1, 0.98 - 0.22 * underLayer]
        if (type === 'lace' && p.species === 'Kauri')
          layerTint = [0.975 + 0.041 * underLayer, 1, 0.982 + 0.041 * underLayer]
        if (type === 'lace' && p.species === 'American Sycamore')
          layerTint = [1, 0.96 + 0.071 * underLayer, 0.86 + 0.29 * underLayer]
        if (type === 'satin' && p.species === 'Tibetan Cherry')
          layerTint = [1, 0.92 + 0.75 * underLayer, 0.89 + 0.93 * underLayer]
        if (type === 'scroll' && ['Paperbark Maple', 'Andean Polylepis'].includes(p.species))
          layerTint = [0.94 + 0.092 * underLayer, 0.81 + 0.36 * underLayer, 0.78 + 0.48 * underLayer]
      } else if (type === 'paper') {
        // Dark horizontal lenticels and torn edges in overlapping pale sheets.
        const yy = v + 0.022 * drift + 0.008 * grain + 0.002 * grit
        const slit = smooth(
          (noise(u + 0.01 * chip, yy, 22, 173) + 0.1 * dust + 0.16 * flake - 0.735) * 7,
        )
        const peel = noise(x, yy, 9, 18) + 0.31 * chip + 0.21 * grit + 0.14 * pore
        const scar = smooth((peel - 0.71) * 11)
        const crease = noise(u, yy + 0.002 * pore, 7, 89)
        const strip = smooth((crease + chip * 0.24 - 0.72) * 12)
        const curl = (1 - smooth(abs(crease - 0.77) * 19)) * smooth(0.47 + grain + chip)
        const lip = 1 - smooth(abs(peel - 0.69) * 22)
        h =
          0.48 +
          0.14 * grain -
          0.31 * slit -
          0.4 * scar +
          0.19 * lip +
          0.055 * fibre +
          0.17 * curl -
          0.11 * strip
        cavity = clamp(0.88 * scar + 0.63 * slit + 0.24 * strip)
        exposed = 0.52 * scar + 0.24 * slit + 0.18 * strip
        value = 1.01 + 0.26 * drift + 0.13 * chip + 0.17 * lip - 0.19 * scar + 0.19 * curl
      } else if (type === 'rainbow') {
        const age =
          0.64 * noise(x, y, 14, 3) +
          0.36 * noise(x, y, 41, 5) +
          0.18 * streak +
          0.09 * fibre +
          0.062 * flake
        const layer = clamp(1.2 * age - 0.1) * 5.999
        layerTint = layers[floor(layer)]
        const edge = 1 - smooth(abs(layer - Math.round(layer)) * 5.5)
        h = 0.57 - 0.035 * floor(layer) + 0.12 * edge + 0.084 * fibre + 0.047 * thread
        cavity = 0.18 * edge
        exposed = (0.24 * layer) / 6
        value = 0.94 + 0.16 * drift + 0.14 * grain + 0.19 * streak + 0.18 * edge
      } else if (type === 'mottled') {
        const patch = 0.61 * noise(x, y, 7, 5) + 0.29 * grain + 0.097 * chip + 0.037 * grit + 0.02 * pore
        const layer = patch * 8
        const rim = 1 - smooth(abs(layer - Math.round(layer)) * 7)
        h = 0.41 + 0.062 * floor(layer) - 0.105 * rim + 0.062 * fibre
        exposed = 0.81 * smooth(1.5 - layer * 0.52)
        ash = 0.49 * smooth(layer - 1.8)
        value = 0.61 + 0.15 * floor(layer) + 0.11 * rim + 0.1 * drift + 0.12 * flake
        cavity = 0.21 * rim
      } else if (type === 'ringed') {
        const ring =
          v * 13 +
          0.23 * Math.sin(v * 12 * Math.PI) +
          0.11 * Math.sin(v * 4 * Math.PI) +
          0.26 * drift +
          0.13 * grain +
          0.075 * chip +
          0.035 * grit
        const seam = ring - floor(ring)
        const scar = 1 - smooth(seam * 4.7)
        const tear = smooth((fibre + thread * 0.35 + 0.24 * chip - 0.27) * 8)
        h = 0.32 + 0.29 * seam - 0.37 * scar + 0.18 * fibre - 0.14 * tear
        cavity = 0.68 * scar + 0.24 * tear
        exposed = 0.39 * tear + 0.28 * scar
        value = 0.79 + 0.36 * seam + 0.31 * grain + 0.18 * thread + 0.26 * fibre + 0.24 * flake
      } else {
        const line = (1 - smooth(abs(fibre + 0.05 * thread) * 14)) * smooth(2 * chip + 0.57)
        const scar = smooth((noise(x, y, 14, 92) + 0.12 * grit - 0.77) * 7)
        h =
          0.44 + 0.16 * grain + 0.19 * streak + 0.09 * fibre + 0.09 * thread - 0.17 * line - 0.14 * scar
        cavity = 0.34 * line + 0.23 * scar
        ash = 0.31 + 0.43 * drift
        value = 0.97 + 0.36 * drift + 0.2 * chip + 0.19 * grain + 0.18 * streak + 0.12 * flake
      }
      if (stain !== undefined || (type !== 'furrowed' && !plate)) h += socket
      // Short chips follow the grain. Pores break through the dried outer scales.
      const fleck = noise(x * 2, y * 2, 223, 177) - 0.5
      const hair = noise((x + 0.0016 * pore) * 3, y, 227, 109) - 0.5
      const fine = 0.41 * fleck + 0.29 * hair + 0.3 * dust
      const pit = smooth((pore + 0.63 * fine + 0.22 * grit - 0.33) * 10)
      const crack =
        (1 - smooth(abs(thread + 0.46 * hair + 0.14 * dust) * 10)) * smooth((grain + fibre + 0.32) * 2)
      const worn = smooth(0.48 + 0.74 * mottling + 1.1 * chip + 0.97 * streak + 0.61 * fine)
      const scuff = smooth((flake + 0.6 * pore + 0.62 * grit + fine * 0.62 - 0.31) * 10) * worn
      const splinters =
        0.36 * hair + 0.28 * fleck + 0.18 * dust - 0.27 * crack - 0.39 * pit + 0.28 * scuff
      const mask = ['smooth', 'lenticel', 'satin', 'spotted', 'scribbly'].includes(type)
        ? 0.25
        : type === 'paper'
          ? 0.45
          : type === 'fine'
            ? 0.6
            : 1
      const weathered = mask * (0.48 + 0.54 * worn) * (1 - 0.55 * cavity)
      h += (0.26 * splinters + 0.11 * scuff) * weathered + 0.09 * rings
      value += (splinters + 0.13 * scuff) * weathered + 0.13 * rings + 0.17 * collar - 0.21 * core
      cavity = clamp(cavity + 0.42 * wound + 0.34 * core + 0.18 * pit * mask)
      exposed = clamp(exposed + 0.24 * scuff + 0.46 * core + 0.19 * collar)
      if (juvenile) {
        // Fine longitudinal fibres and small horizontal lenticels beneath
        // the outer plates. Fade colour, relief and occlusion together.
        const lenticel = smooth((noise(u, v, 24, 180) + 0.08 * grit - 0.73) * 8)
        const skin = 0.46 + 0.11 * grain + 0.07 * streak + 0.045 * hair + 0.057 * lenticel
        const mix = juvenile * (type === 'ringed' ? 0.42 : 0.92)
        h += (skin - h) * mix
        value += (0.88 + 0.23 * drift + 0.26 * grain + 0.24 * lenticel - value) * mix
        cavity *= 1 - mix
        exposed *= 1 - mix
        ash *= 1 - mix
      }
      // Pale crust around smaller islands of green growth. Their broken margins
      // are raised, with pores and cracks surviving in the exposed centre.
      const island = 0.61 * noise(u, v, 11, 13) + 0.24 * noise(u, v, 34, 39) + 0.15 * noise(u, v, 71, 85)
      const border = island + 0.14 * grit + 0.11 * fine + 0.05 * pore - (0.83 - p.lichen * 0.39)
      const spread = min(1, p.lichen * 4) * (1 - 0.78 * cavity)
      const colony = smooth(border * 28) * spread
      const margin = (1 - smooth(abs(border - 0.022) * 29)) * spread
      const chalk = clamp(0.41 + 0.9 * flake + 0.42 * pore + 0.6 * mottling + 0.43 * margin + 0.7 * fine)
      const texture = 0.115 * grit + 0.16 * pore + 0.09 * dust + 0.09 * flake
      const faded =
        weather * smooth(0.56 + 1.4 * drift + 0.85 * mottling + 0.66 * thread - 0.61 * cavity)
      const tone = (value + texture + 0.21 * ash + 0.17 * faded) * (1 - cavity * 0.58)
      const warmth = 0.19 * exposed - 0.115 * ash - 0.21 * faded
      const index = i * 4
      for (let c = 0; c < 3; c++) {
        const base = tint[c] * (1 + (1 - c) * warmth) * (layerTint ? layerTint[c] : 1)
        const lichen = (c === 0 ? 0.28 : c === 1 ? 0.34 : 0.18) + 0.43 * chalk
        const crust = (c === 2 ? 0.625 : 0.71) + 0.13 * fine
        const colour = tone * base * (1 - 0.89 * colony) + 0.89 * colony * (lichen + texture)
        albedo[index + c] = 255 * (colour + (crust - colour) * margin * 0.76)
      }
      albedo[index + 3] = 255
      const elevation = h + 0.14 * texture + 0.084 * margin + 0.138 * colony
      height[i] = elevation * p.ridges
      orm[index] = 255 * clamp(0.99 - 0.39 * cavity + 0.05 * grit)
      orm[index + 1] =
        255 *
        clamp(
          p.roughness +
            0.16 * cavity -
            0.19 * exposed +
            0.13 * ash +
            texture +
            0.12 * fine -
            0.12 * colony,
        )
      // The fourth byte is free in the packed occlusion/roughness/metallic map.
      orm[index + 3] = 255 * clamp(0.23 + 0.61 * elevation)
    }
}

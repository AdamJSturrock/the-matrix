// The leader height is a fraction of overall height. Reach is the fraction
// of the crown radius occupied by the scaffold before the lateral branches.
// Drop separates the outer leaders from the highest one. A mallee forks at
// the rootstock, even when the first leafy branches are well above it.
const form = (arms, height, reach, drop, bend, options) => ({
  arms,
  height,
  reach,
  drop,
  bend,
  ...options,
})
const woodland = form(4, 0.78, 0.49, 0.23, 0.8)
const forest = form(3, 0.825, 0.42, 0.21, 0.39)
const tall = form(3, 0.865, 0.38, 0.175, 0.24)
const spreading = form(5, 0.73, 0.55, 0.21, 1)
const crooked = form(4, 0.72, 0.5, 0.24, 1.19)
const dense = form(5, 0.74, 0.43, 0.22, 0.55, { fill: true })
const thicket = form(5, 0.71, 0.42, 0.18, 0.68, { basal: true, fill: true })

// The crown follows the host. The orientation of a gum leaf follows its
// foliage source so grafting branches or leaves remains independent.
export const eucalypts = {
  'River Red Gum': form(5, 0.78, 0.64, 0.28, 0.94),
  'Snow Gum': form(3, 0.69, 0.46, 0.14, 1.26, { basal: true }),
  Jarrah: forest,
  'Yellow Box': woodland,
  'Blakely’s Red Gum': woodland,
  'Sydney Red Gum': crooked,
  'Mountain Ash Eucalypt': tall,
  'Ghost Gum': form(3, 0.79, 0.51, 0.21, 0.66),
  'Red Mallee': form(7, 0.69, 0.72, 0.25, 0.66, { basal: true }),
  'Tasmanian Blue Gum': forest,
  'Mugga Ironbark': woodland,
  'Red Stringybark': forest,
  'Scribbly Gum': crooked,
  'Spotted Gum': tall,
  'Manna Gum': forest,
  'Alpine Ash': tall,
  Karri: tall,
  Messmate: woodland,
  Blackbutt: tall,
  Tallowwood: forest,
  'Sydney Blue Gum': tall,
  'Grey Ironbark': forest,
  'Broad-leaved Ironbark': woodland,
  'Yellow Gum': spreading,
  Candlebark: woodland,
  'Mountain Grey Gum': tall,
  'Swamp Gum': woodland,
  'Black Box': crooked,
  'White Box': woodland,
  'Grey Box': woodland,
  'Forest Red Gum': forest,
  'Rose Gum': tall,
  'Mountain Gum': forest,
  'Brown Stringybark': crooked,
  'Narrow-leaved Peppermint': woodland,
  'Broad-leaved Peppermint': woodland,
  'Red Tingle': forest,
  Wandoo: crooked,
  'Coral Gum': dense,
  'Salmon Gum': form(4, 0.8, 0.52, 0.13, 0.61),
  'Sugar Gum': forest,
  'Red Flowering Gum': form(5, 0.78, 0.41, 0.35, 0.76, { fill: true }),
  'Lemon-scented Gum': tall,
  'Red Bloodwood': woodland,
  Marri: spreading,
  'Dwarf Apple': thicket,
  'Rough-barked Apple': spreading,
  'Yellow Tingle': tall,
}
export function gumBlossom(p) {
  return p.organ === 'flower' && !!eucalypts[p.species]
}

export const australianCrowns = {
  ...eucalypts,
  'Moreton Bay Fig': form(6, 0.71, 0.55, 0.33, 0.69, { fill: true }),
  'Golden Wattle': dense,
  'Coast Banksia': dense,
  'Broad-leaved Paperbark': form(3, 0.82, 0.32, 0.13, 0.48, { fill: true }),
  'Illawarra Flame Tree': dense,
  Mulga: form(4, 0.7, 0.41, 0.15, 0.54, { fill: true }),
  'Desert Oak': woodland,
  'Australian Boab': form(4, 0.61, 0.48, 0.1, 0.94),
  'Old Man Banksia': form(4, 0.72, 0.47, 0.21, 1.14, { fill: true }),
  'Lilly Pilly': dense,
  'Silver Wattle': dense,
  'Coastal Tea Tree': form(4, 0.64, 0.51, 0.18, 1.4, { basal: true, fill: true }),
  'Swamp Paperbark': thicket,
  'Narrow-leaved Paperbark': thicket,
  'Silky Oak': forest,
  'Queensland Kauri': tall,
  Sheoak: woodland,
  'Firewood Banksia': dense,
  Blackwood: dense,
}

// Editable specimen settings. The form above controls the branching
// topology, while these values follow the ordinary preset and donor rules.
export const australianDefaults = {
  'River Red Gum': {
    surfaceRoots: 0.27,
    radius: 0.72,
    start: 0.217,
    spread: 0.69,
    branches: 23,
    forks: 8,
    bend: 0.68,
    twist: 0.88,
    density: 1.29,
    droop: 0.5,
    leafSize: 0.226,
    leaf: '#546f59',
    tips: '#91aa78',
    bark: '#cfc6b5',
    barkScale: 2.3,
    youngBark: '#e3ddca',
    flare: 0.72,
    twigSmooth: 0.49,
  },
  'Snow Gum': {
    surfaceRoots: 0.18,
    spread: 0.59,
    radius: 0.277,
    lean: 0.038,
    start: 0.215,
    density: 1.62,
    branches: 20,
    leaf: '#374f3c',
    tips: '#83985c',
    bark: '#d3c7ae',
    youngBark: '#d5c9b8',
    barkScale: 1.44,
    twigSmooth: 0.35,
    weathering: 0.097,
  },
  'Ghost Gum': {
    start: 0.33,
    bark: '#f2f0e7',
    youngBark: '#f0eedd',
    scars: 0.091,
    weathering: 0.055,
    lichen: 0.018,
    ridges: 0.26,
    barkScale: 1.92,
    twigSmooth: 0.88,
    leaf: '#536840',
    tips: '#839461',
    leafSize: 0.232,
    branches: 17,
    forks: 7,
  },
  'Red Mallee': {
    bend: 0.52,
    branches: 22,
    start: 0.09,
    spread: 0.775,
    radius: 0.111,
    droop: 0.42,
    leafSize: 0.246,
    density: 1.46,
    forks: 8,
    barkTransition: 0.26,
    youngBark: '#c2ae97',
    bark: '#766150',
    leaf: '#566853',
    tips: '#95a57c',
  },
  'Sydney Red Gum': {
    bark: '#c48365',
    youngBark: '#ce997d',
    barkScale: 2.14,
    density: 1.49,
    branches: 17,
    start: 0.255,
  },
  'Blakely’s Red Gum': { barkScale: 1.79, leaf: '#586f58', tips: '#a1aa78', branches: 18 },
  'Yellow Box': {
    bark: '#887465',
    youngBark: '#d9c8ae',
    barkTransition: 0.37,
    droop: 0.52,
    spread: 0.46,
  },
  'Mountain Ash Eucalypt': {
    start: 0.568,
    spread: 0.237,
    radius: 0.597,
    leafSize: 0.215,
    barkTransition: 0.185,
    density: 1.31,
    branches: 16,
  },
  'Spotted Gum': { start: 0.45, barkScale: 1.86, bark: '#bcb9ac', youngBark: '#dedacc', leafSize: 0.25 },
  'Tasmanian Blue Gum': { leaf: '#3d6052', tips: '#83a68e', youngBark: '#c9cebf', barkScale: 1.51 },
  'Lemon-scented Gum': {
    bark: '#e3dfd3',
    youngBark: '#ede7da',
    weathering: 0.1,
    lichen: 0.035,
    barkScale: 1.87,
    leafSize: 0.285,
    droop: 0.57,
    branches: 17,
    start: 0.43,
  },
  'Manna Gum': {
    youngBark: '#e1dbca',
    barkTransition: 0.17,
    droop: 0.58,
    leafSize: 0.269,
    spread: 0.43,
  },
  'Salmon Gum': {
    bark: '#c58260',
    youngBark: '#d39773',
    barkScale: 2.11,
    start: 0.406,
    spread: 0.47,
    lift: 0.67,
    droop: 0.39,
    density: 1.44,
  },
  'Red Flowering Gum': {
    start: 0.17,
    density: 1.52,
    forks: 9,
    leafSize: 0.336,
    organDensity: 0.24,
    organColour: '#f53120',
    lift: 0.51,
  },
  'Coral Gum': {
    organColour: '#f6698d',
    organSize: 0.75,
    organDensity: 0.147,
    density: 1.54,
    branches: 16,
    leafSize: 0.28,
    droop: 0.52,
  },
  'Red Tingle': {
    flare: 1.42,
    surfaceRoots: 0.23,
    barkScale: 1.85,
    bark: '#785445',
    radius: 0.9,
    bend: 0.21,
    start: 0.45,
  },
  'Yellow Tingle': { flare: 0.92, barkScale: 1.76, bark: '#786758', radius: 0.845, leafSize: 0.24 },
  'Rose Gum': { bark: '#886c59', barkTransition: 0.135, youngBark: '#e5d5c9', leafSize: 0.241 },
  Blackbutt: { barkTransition: 0.43, youngBark: '#c9b59d', weathering: 0.45 },
  'Sydney Blue Gum': { barkTransition: 0.16, youngBark: '#c0c9c0', leafSize: 0.255 },
  'Forest Red Gum': { barkScale: 2.05, youngBark: '#d1bcaa', bend: 0.32, start: 0.33 },
  'Mountain Grey Gum': { barkScale: 2.24, bark: '#bcbab1', youngBark: '#dfded1', leafSize: 0.256 },
  'Narrow-leaved Peppermint': { spread: 0.438, droop: 0.56, density: 1.3, forks: 8 },
  'Scribbly Gum': { barkScale: 1.72, radius: 0.406, spread: 0.532, droop: 0.52 },
  Karri: {
    barkScale: 2.28,
    youngBark: '#d9ccba',
    start: 0.52,
    spread: 0.28,
    bark: '#c5b7a7',
    radius: 0.75,
  },
  Jarrah: {
    start: 0.395,
    radius: 0.59,
    bend: 0.28,
    droop: 0.45,
    bark: '#624f40',
    leafSize: 0.265,
    spread: 0.423,
  },
  'Moreton Bay Fig': {
    start: 0.168,
    density: 1.73,
    branches: 26,
    forks: 10,
    leafSize: 0.305,
    flare: 0.69,
    surfaceRoots: 0.84,
    leaf: '#22492a',
    tips: '#74903e',
    bend: 0.32,
  },
  'Golden Wattle': {
    spread: 0.537,
    start: 0.119,
    droop: 0.51,
    leafSize: 0.273,
    density: 1.61,
    branches: 20,
    forks: 8,
  },
  'Silver Wattle': {
    organDensity: 0.151,
    organSize: 0.543,
    organColour: '#f9d252',
    leafSize: 0.341,
    density: 1.38,
  },
  'Coast Banksia': {
    start: 0.198,
    branches: 19,
    leafSize: 0.31,
    density: 1.41,
    bend: 0.61,
    tips: '#f4e4a6',
  },
  'Old Man Banksia': { spread: 0.529, density: 1.66, branches: 18, forks: 8, droop: 0.32 },
  'Firewood Banksia': { spread: 0.643, start: 0.149, leafSize: 0.393, density: 1.47, branches: 18 },
  Mulga: {
    leafSize: 0.28,
    spread: 0.62,
    forks: 8,
    density: 1.57,
    lift: 0.51,
    leaf: '#626f4b',
    tips: '#acaf76',
  },
  'Australian Boab': {
    start: 0.395,
    bend: 0.28,
    droop: 0.31,
    leafSize: 0.276,
    density: 0.89,
    bark: '#988578',
  },
  'Coastal Tea Tree': {
    leafSize: 0.246,
    density: 1.52,
    branches: 19,
    forks: 9,
    lean: 0.155,
    start: 0.096,
  },
  'Swamp Paperbark': { density: 1.65, leafSize: 0.258, branches: 21, droop: 0.4, surfaceRoots: 0.19 },
  'Narrow-leaved Paperbark': { leafSize: 0.279, density: 1.72, droop: 0.36, spread: 0.35, branches: 22 },
}

// Visible forks retain girth through the clear bole. Above the fork, more
// of the trunk's cross section is carried by the competing leaders.
export function boleRadius(form, start, t) {
  const split = Math.min(0.9, start / form.height)
  const crown = Math.max(0, (t - split) / (1 - split))
  return (0.99 - 0.26 * t) * (1 - 0.965 * crown ** 0.87)
}

export function scaffold(p, form, trunk, { at, limb, radial, r }) {
  const h = p.height,
    span = p.spread * h
  const phase = r() * Math.PI
  const leaders = [{ path: trunk, angle: phase, radius: 0.39 }]
  const count = Math.min(form.arms, p.branches - 1)
  const split = Math.min(0.85, p.start / form.height)
  for (let k = 0; k < count; k++) {
    // Stagger the branch unions vertically. The lowest are usually the
    // longest, with uneven gaps between neighbouring sectors of foliage.
    const rank = k / count
    const angle = phase + (k * 2 * Math.PI) / count + r() * (0.22 + 0.24 * p.irregularity)
    const fork = form.basal ? 0.012 + 0.041 * rank : split + (1 - split) * rank * 0.64
    const base = at(trunk, fork)
    const reach = span * form.reach * (1.09 - 0.29 * rank + r() * 0.19)
    const delta = radial(angle).multiplyScalar(reach)
    const top = form.height - form.drop * (1.14 - 0.87 * rank + 0.38 * r())
    delta.y = Math.max(0.052 * h, h * top - base.y)
    delta.x += p.lean * delta.y
    const radius = form.basal ? 0.67 + 0.14 * r() : 0.58 - 0.29 * rank + 0.053 * r()
    const arch = form.basal ? -0.118 : -0.056
    const path = limb(base, delta, p.radius * radius, 18, 16, 1, arch * form.bend, 0.095)
    leaders.push({ path, angle, radius: radius * 0.55 })
  }

  return (i, azimuth) => {
    const n = leaders.length
    const slot = i % n
    const { path, angle, radius } = leaders[slot]
    const count = Math.ceil((p.branches - slot) / n)
    const order = Math.floor(i / n)
    const u = (order + 0.53 + 0.18 * r()) / count
    const start = slot ? (form.fill ? 0.22 : 0.38) : split + 0.34 * (1 - split)
    const t = order === count - 1 ? 0.987 : start + (1 - start) * u
    const base = at(path, t)
    const sign = (order + slot) % 2 ? 1 : -1
    const direction = slot ? angle + sign * (1.42 - u + 0.42 * r()) : azimuth
    const reach = span * (slot ? 0.46 : 0.36) * (1.25 - 0.45 * u + r() * (0.16 + 0.21 * p.irregularity))
    // Keep the highest sprays near the middle. Allow a long, low lateral
    // to turn back up, but avoid a ring of equally tall terminal fans.
    const x = base.x - p.lean * base.y + 0.77 * reach * Math.cos(direction)
    const z = base.z + 0.77 * reach * Math.sin(direction)
    const edge = Math.min(1, Math.hypot(x, z) / span)
    const fall = form.fill ? 0.45 : form.basal ? 0.32 : 0.29
    const target = 0.93 - (1 - p.start) * (fall * edge ** 2 + 0.215 * (1 - u))
    const top = target + r() * (form.fill ? 0.068 : 0.108)
    const rise = (h * top - base.y) * (0.46 + 0.84 * p.lift) * (slot ? 0.66 + 0.27 * u : 1)
    return { base, direction, reach, rise, edge, radius: radius * (1.26 - 0.74 * t) }
  }
}

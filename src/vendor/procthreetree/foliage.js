import { evergreenPresets } from './plants/evergreens.js'
import { broadleaves } from './plants/broadleaves.js'
import { eucalypts } from './plants/australian-trees.js'
import { bushLeaves } from './plants/bushes.js'
import { countryLeaves } from './plants/countries/index.js'
import { colombiaLeaves } from './plants/colombia.js'
import { kutchLeaves } from './plants/kutch.js'
import { arboretumLeaves } from './plants/arboretum.js'
import { specimenLeaves } from './plants/specimens.js'
import { profileKeys } from './designer.js'
import { simple, spray, pinnate } from './plants/profiles.js'
import { floraLeaves } from './plants/field.js'
import { presets } from './rules.js'
import { branchletProfile } from './branchlet.js'
import { pineProfile } from './pine.js'
import { spruceProfile } from './spruce.js'

const fan = (width, fingers, split) => ({ width, fingers, split })
export const foliageProfiles = {
  ...kutchLeaves,
  ...colombiaLeaves,
  ...countryLeaves,
  ...floraLeaves,
  ...bushLeaves,
  ...specimenLeaves,
  ...arboretumLeaves,
  'Wollemi Pine': spray(0.391, 15, 0.09),
  'Bunya Pine': { width: 0.278, scales: true, rows: 14, rise: 0.65 },
  'Cedar of Lebanon': spray(0.354, 8, 0.36, 5),
  'Australian Boab': { width: 0.51, fingers: 5, fingerWidth: 0.45 },
  'Tasmanian Blue Gum': simple(0.088, 'lance', 23, 0, 0.28),
  'Horse Chestnut': { width: 0.532, fingers: 7, fingerWidth: 0.47 },
  'English Holly': simple(0.294, 'ellipse', 6, 5),
  'White Poplar': { width: 0.494, lobes: 5, depth: 0.26, tooth: 0.038 },
  Mulga: simple(0.071, 'lance', 5, 0, 0.095),
  'Ghost Gum': simple(0.107, 'lance', 19, 0, 0.19),
  'Red Mallee': simple(0.169, 'lance', 14, 0, 0.17),
  'Desert Oak': spray(0.263, 12, 0.68, 3),
  'Lemon Tree': simple(0.295, 'ellipse', 10, 14),
  'Peach Tree': simple(0.159, 'lance', 14, 22),
  'Pear Tree': simple(0.344, 'ovate', 10, 19),
  'Avocado Tree': simple(0.25, 'ellipse', 13),
  'Almond Tree': simple(0.147, 'lance', 12, 19),
  'Apricot Tree': simple(0.376, 'cordate', 9, 21),
  'Sweet Cherry Tree': simple(0.272, 'pointed', 11, 26),
  'Sitka Spruce': spray(0.38, 13, 0.25),
  'Western Hemlock': spray(0.32, 14, 0.14),
  Salal: simple(0.39, 'ovate', 9, 22),
  'White Oak': { width: 0.329, ribs: 5, rounded: true },
  'Shagbark Hickory': pinnate(0.44, 2),
  'Mountain Laurel': simple(0.211, 'ellipse', 11),
  'European Aspen': simple(0.51, 'round', 7, 15),
  'Downy Birch': simple(0.426, 'ovate', 7, 19),
  Lingonberry: simple(0.27, 'obovate', 6),
  'European Silver Fir': spray(0.38, 15, 0.17),
  'Sycamore Maple': { width: 0.565, lobes: 5, depth: 0.43, tooth: 0.029 },
  'Alpine Rose': simple(0.164, 'oblong', 8),
  'Holm Oak': simple(0.224, 'ellipse', 8, 6),
  'Aleppo Pine': spray(0.434, 8, 0.56, 2),
  'Gum Rockrose': simple(0.122, 'lance', 7),
  'Japanese Cedar': { width: 0.266, scales: true, rows: 12, rise: 0.52 },
  'Japanese Beech': simple(0.321, 'ovate', 9, 9),
  'Panicle Hydrangea': simple(0.34, 'pointed', 9, 16),
  'Yellow Box': simple(0.091, 'lance', 16, 0, 0.116),
  'Blakely’s Red Gum': simple(0.103, 'lance', 19, 0, 0.23),
  'Sweet Bursaria': simple(0.227, 'obovate', 7),
  'Sweet Thorn': pinnate(0.39, 4, 10),
  'White Karee': { ...pinnate(0.397, 1), leafletWidth: 0.112 },
  'Blue Guarri': simple(0.238, 'ellipse', 10),
  'Yellow Ipê': { width: 0.5, fingers: 5, fingerWidth: 0.49 },
  'Pau-terra': simple(0.28, 'oblong', 15),
  'Cerrado Powder Puff': { ...pinnate(0.44, 4, 12), compound: true },
  'Valley Oak': { width: 0.364, ribs: 5, rounded: true, waist: true },
  'Gray Pine': spray(0.46, 7, 0.57, 3),
  Chamise: simple(0.071, 'strap', 3),
  'Bur Oak': { width: 0.335, ribs: 6, waist: true },
  'Maritime Pine': spray(0.47, 7, 0.59, 2),
  'Coast Banksia': simple(0.152, 'obovate', 17),
  Mopane: { ...pinnate(0.58, 1, 0, false), bifoliate: true, rise: 0.47 },
  'Japanese Larch': spray(0.4, 6, 0.21, 5),
  'Humboldt Willow': simple(0.071, 'lance', 17, 26, 0.162),
  Leadplant: { ...pinnate(0.31, 11), compound: true },
  'Western Gorse': simple(0.079, 'lance', 3),
  'Coastal Rosemary': simple(0.079, 'strap', 7),
  'Sickle Bush': { ...pinnate(0.42, 6, 7), compound: true },
  'Japanese Kerria': simple(0.31, 'pointed', 9, 24),
  'Red Sesbania': { ...pinnate(0.32, 11, 0, false), compound: true },
  'American Elm': simple(0.318, 'elm', 15, 23),
  'Black Walnut': pinnate(0.32, 9, 0, false),
  'Eastern Cottonwood': simple(0.526, 'triangle', 7, 14),
  'Western Redcedar': { width: 0.43, scales: true, rows: 9, rise: 0.24 },
  'Giant Sequoia': { width: 0.284, scales: true, rows: 10, rise: 0.48 },
  'English Yew': spray(0.34, 12, 0.2),
  'Sweet Chestnut': simple(0.164, 'chestnut', 17, 17),
  'Small-leaved Lime': simple(0.51, 'cordate', 7, 24),
  'Japanese Zelkova': simple(0.246, 'ovate', 11, 12),
  'Dawn Redwood': spray(0.349, 17, 0.11),
  Neem: { ...pinnate(0.39, 6), leafletWidth: 0.225 },
  'African Mahogany': pinnate(0.42, 4, 0, false),
  'Outeniqua Yellowwood': simple(0.081, 'lance', 9, 0, 0.145),
  Jarrah: simple(0.094, 'lance', 19, 0, 0.235),
  'Rubber Tree': { width: 0.48, fingers: 3, fingerWidth: 0.72 },
  'Paper Birch': simple(0.395, 'ovate', 8, 26),
  'Black Tupelo': simple(0.3, 'obovate', 9),
  Mango: simple(0.121, 'lance', 21, 0, 0.058),
  Tawa: simple(0.147, 'pointed', 14, 0, 0.027),
  'Common Hazel': simple(0.464, 'ovate', 9, 23),
  'Sage-leaved Rockrose': simple(0.345, 'ovate', 6, 7),
  Brittlebush: simple(0.36, 'diamond', 7),
  'Japanese Pieris': simple(0.165, 'obovate', 11, 21),
  'Cape Honeysuckle': { ...pinnate(0.42, 3), compound: true },
  'Labrador Tea': simple(0.077, 'strap', 9),
  'Dwarf Birch': simple(0.51, 'round', 5, 15),
  Buttonbush: simple(0.286, 'ellipse', 9),
  'Magellan Fuchsia': simple(0.234, 'pointed', 9, 18),
  'Princess Flower': simple(0.347, 'ovate', 7),
  'Jungle Geranium': simple(0.273, 'oblong', 12),
  'Creosote Bush': simple(0.32, 'obovate', 5),
  'Blue Blossom': simple(0.37, 'ellipse', 6, 15),
  'Hairpin Banksia': simple(0.065, 'strap', 10, 8),
  'Common Box': simple(0.32, 'obovate', 7),
  'Common Heather': simple(0.12, 'scale', 5),
  'Satsuki Azalea': simple(0.28, 'ovate', 8),
  'Bigleaf Hydrangea': simple(0.41, 'ovate', 9, 19),
  Rosemary: simple(0.061, 'strap', 12),
  'Big Sagebrush': simple(0.19, 'obovate', 6, 4),
  Mānuka: simple(0.16, 'pointed', 6),
  Oleander: simple(0.11, 'lance', 17),
  'Japanese Spirea': simple(0.29, 'pointed', 12, 16),
  'King Protea': simple(0.34, 'obovate', 9),
  'Silver Birch': simple(0.4, 'diamond', 7, 19),
  'Himalayan Birch': simple(0.37, 'ovate', 10, 27),
  'Mountain Birch': simple(0.45, 'round', 7, 16),
  Lombardy: simple(0.49, 'triangle', 6, 22),
  'Quaking Aspen': simple(0.49, 'round', 6, 22),
  'European Beech': simple(0.36, 'ellipse', 8, 8),
  'European Hornbeam': simple(0.3, 'pointed', 13, 30),
  'Black Alder': simple(0.41, 'notched', 7, 20),
  'Lenga Beech': simple(0.38, 'round', 6, 12),
  'Cork Oak': simple(0.31, 'ellipse', 7, 7),
  'Indian Banyan': simple(0.38, 'ovate', 6),
  'Moreton Bay Fig': simple(0.28, 'ellipse', 12),
  'Brazil Nut Tree': simple(0.23, 'oblong', 15),
  'Red Mangrove': simple(0.28, 'obovate', 8),
  'Loop-root Mangrove': simple(0.32, 'mucronate', 9),
  'Argan Tree': simple(0.23, 'obovate', 6),
  'Southern Magnolia': simple(0.28, 'ellipse', 10),
  'Himalayan Rhododendron': simple(0.18, 'obovate', 14),
  'Chilean Firebush': simple(0.25, 'pointed', 7),
  Pōhutukawa: simple(0.24, 'oblong', 10),
  'Apple Tree': simple(0.34, 'ovate', 10, 25),
  'Sweet Orange': simple(0.29, 'ellipse', 9, 6),
  'Weeping Willow': simple(0.1, 'pointed', 18, 35, 0.08),
  'River Red Gum': simple(0.093, 'lance', 24, 0, 0.27),
  'Rainbow Eucalyptus': simple(0.16, 'pointed', 18, 0, 0.12),
  'Snow Gum': simple(0.125, 'lance', 16, 0, 0.21),
  'Golden Wattle': simple(0.12, 'obovate', 19, 0, 0.24),
  'Mediterranean Olive': simple(0.135, 'ellipse', 9, 0, 0.05),
  Kauri: simple(0.18, 'strap', 11),
  'Coconut Palm': simple(0.048, 'strap', 11, 0, 0.146),
  'Canary Island Date Palm': simple(0.058, 'lance', 8, 0, 0.065),
  'Cuban Royal Palm': simple(0.044, 'strap', 11, 0, 0.145),
  'Açaí Palm': simple(0.041, 'strap', 7, 0, 0.14),
  'Date Palm': simple(0.049, 'lance', 9, 0, 0.041),
  'Chilean Wine Palm': simple(0.067, 'strap', 12, 0, 0.058),
  "Dragon's Blood Tree": simple(0.065, 'sword', 9),
  'Joshua Tree': simple(0.063, 'sword', 8, 31),
  'Cabbage Tree': simple(0.057, 'strap', 11, 0, 0.06),
  'Monkey Puzzle': simple(0.285, 'scale', 8),
  'Paraná Pine': simple(0.15, 'scale', 9),
  'English Oak': { width: 0.35, rounded: true },
  'Northern Red Oak': { width: 0.37, pointed: true },
  'Red Maple': { width: 0.54, lobes: 5, depth: 0.47, tooth: 0.041 },
  'Japanese Maple': { width: 0.63, lobes: 7, depth: 0.78, tooth: 0.028 },
  'Sugar Maple': { width: 0.6, lobes: 5, depth: 0.52, tooth: 0.011 },
  'American Sycamore': { width: 0.61, lobes: 5, depth: 0.34, tooth: 0.023 },
  Sweetgum: { width: 0.57, lobes: 5, depth: 0.71, tooth: 0.023 },
  'Golden Ash': pinnate(0.36, 5),
  Marula: pinnate(0.41, 4),
  Tualang: pinnate(0.34, 5, 0, false),
  'Andean Polylepis': pinnate(0.51, 1),
  'Desert Ironwood': pinnate(0.39, 4, 0, false),
  'Blue Palo Verde': pinnate(0.39, 3, 3, false),
  'Flat-top Acacia': pinnate(0.42, 5, 8, false),
  'Fever Tree': pinnate(0.39, 4, 9, false),
  Guanacaste: pinnate(0.46, 8, 11, false),
  'Ghaf Tree': pinnate(0.44, 3, 11, false),
  'Royal Poinciana': pinnate(0.42, 9, 13, false),
  'Persian Silk Tree': pinnate(0.43, 7, 12, false),
  'Cherry Bloom': { ...simple(0.31, 'pointed', 9, 25), bloom: 0.72 },
  Jacaranda: { ...pinnate(0.42, 8, 13, false), bloom: 0.65 },
  'Golden Trumpet Tree': { fingers: 5, width: 0.54, bloom: 0.72 },
  'Blue Spruce': spray(0.39, 15, 0.22),
  'Black Spruce': spray(0.36, 17, 0.24),
  'Norway Spruce': spray(0.38, 16, 0.27),
  'Douglas Fir': spray(0.4, 13, 0.22),
  'Siberian Fir': spray(0.36, 15, 0.15),
  'Bald Cypress': spray(0.31, 14, 0.14),
  'Coast Redwood': spray(0.32, 15, 0.11),
  'Monterey Cypress': { width: 0.38, scales: true, rows: 8, rise: 0.28 },
  'Italian Cypress': { width: 0.26, scales: true },
  'Norfolk Island Pine': spray(0.31, 14, 0.34),
  'European Larch': spray(0.37, 5, 0.26, 6),
  Tamarack: spray(0.36, 6, 0.23, 5),
  'Atlas Cedar': spray(0.34, 5, 0.29, 6),
  'Deodar Cedar': spray(0.4, 5, 0.33, 6),
  'Scots Pine': spray(0.38, 8, 0.45, 2),
  'Italian Stone Pine': spray(0.42, 9, 0.54, 2),
  'Eastern White Pine': spray(0.37, 5, 0.47, 5),
  'Japanese Black Pine': spray(0.42, 8, 0.51, 2),
  'Jack Pine': spray(0.34, 9, 0.32, 2),
  'Great Basin Bristlecone Pine': spray(0.31, 6, 0.26, 5),
  'Swiss Stone Pine': spray(0.39, 5, 0.43, 5),
  'Mexican Weeping Pine': spray(0.31, 7, 0.61, 3),
  'Bismarck Palm': fan(0.76, 33, 0.36),
  'California Fan Palm': fan(0.79, 30, 0.43),
  'Windmill Palm': fan(0.76, 26, 0.63),
  'Doum Palm': fan(0.81, 21, 0.46),
  'African Baobab': { width: 0.58, fingers: 7 },
  'Grandidier’s Baobab': { width: 0.59, fingers: 9 },
  Kapok: { width: 0.57, fingers: 7 },
  'Silk Floss Tree': { width: 0.58, fingers: 5 },
  'Tasmanian Tree Fern': { width: 0.154, pairs: 17 },
  'Silver Tree Fern': { width: 0.126, pairs: 19 },
  'American Tulip Tree': { width: 0.55 },
  'Eastern Redbud': { width: 0.52 },
  'Golden Chain Tree': { width: 0.51 },
  'Sea Grape': { width: 0.55 },
  Ginkgo: { width: 0.62 },
  'Traveller’s Tree': { width: 0.143 },
  'Quiver Tree': { width: 0.141 },
}
// Use a complete reference for a user-selected family. Species sources
// keep their own geometry and finer botanical choices in both detail levels.
const familySources = {
  oak: 'English Oak',
  maple: 'Japanese Maple',
  oval: 'American Elm',
  pine: 'Scots Pine',
  needle: 'Norway Spruce',
  lance: 'Tasmanian Blue Gum',
  compound: 'Black Walnut',
  scale: 'Hinoki Cypress',
  palmate: 'Horse Chestnut',
  pleated: 'Bismarck Palm',
  fern: 'Silver Tree Fern',
  round: 'Quaking Aspen',
  star: 'Sweetgum',
  fan: 'Ginkgo',
  frond: 'Coconut Palm',
  bloom: 'Cherry Bloom',
  sword: "Dragon's Blood Tree",
  flame: 'Royal Poinciana',
  redbud: 'Eastern Redbud',
  magnolia: 'Southern Magnolia',
  floss: 'Silk Floss Tree',
  raceme: 'Golden Chain Tree',
  brush: 'Pōhutukawa',
  silk: 'Persian Silk Tree',
  tulip: 'American Tulip Tree',
  wattle: 'Golden Wattle',
  firebush: 'Chilean Firebush',
  succulent: 'Quiver Tree',
  paddle: 'Traveller’s Tree',
  seagrape: 'Sea Grape',
  rhododendron: 'Himalayan Rhododendron',
  apple: 'Apple Tree',
  citrus: 'Sweet Orange',
}
// Fractions of atlas length reserved for the petiole. Keep native outlines
// on explicit donor leaves, without changing the generic shape fallback.
const petioles = {
  'Silver Birch': 0.136,
  'River Birch': 0.121,
  'Paper Birch': 0.104,
  'Mountain Birch': 0.094,
  'Himalayan Birch': 0.117,
  'Quaking Aspen': 0.234,
  Ginkgo: 0.116,
}
export function foliageProfile(p) {
  const { species, shape } = p
  const donor =
    p.leafSource && p.leafSource !== 'native'
      ? p.leafSource
      : (presets[species]?.shape ?? 'oak') === shape
        ? species
        : familySources[shape]
  const profile = { ...foliageProfiles[donor] }
  const native = donor === species || p.leafSource === donor
  if (native && broadleaves[donor] && (!p.leafForm || p.leafForm === 'native')) {
    Object.assign(profile, broadleaves[donor].blade)
    profile.blade = donor
    if (p.margin === 'entire') profile.tooth = 0
  }
  if (native && evergreenPresets[donor] && (!p.leafForm || p.leafForm === 'native')) {
    profile.blade = donor
    if (shape === 'frond' || shape === 'lance') profile.petiole = 0.027
  }
  if (native && petioles[donor] && (!p.leafForm || p.leafForm === 'native')) {
    profile.blade = donor
    profile.petiole = petioles[donor]
  }
  if (native && eucalypts[donor] && shape === 'lance' && (!p.leafForm || p.leafForm === 'native')) {
    profile.blade = donor
    profile.petiole ??= 0.105
    profile.bend = Math.max(0.15, profile.bend ?? 0)
  }
  if (native && ['needle', 'pine', 'scale'].includes(shape)) {
    const shoot = branchletProfile(donor, presets[donor])
    if (shoot) profile.branchlet = shoot
  }
  if (shape === 'needle' && native) {
    const shoot = spruceProfile(donor)
    if (shoot) profile.spruce = { ...shoot, scale: shoot.length / presets[donor].leafSize }
  }
  if (shape === 'needle' || shape === 'pine') {
    if (native || shape === 'pine') {
      const pine = pineProfile(donor, presets[donor])
      if (pine) profile.pine = pine
    }
    profile.pairs ??= shape === 'pine' ? 7 : 14
    profile.rise ??= 0.37
  }
  if (shape === 'compound') {
    profile.pairs ??= 6
    profile.terminal ??= true
  }
  for (const [key, prop] of Object.entries(profileKeys)) {
    if (p[key] !== undefined && p[key] !== null) profile[prop] = p[key]
  }
  if (p.leafForm && p.leafForm !== 'native') profile.form = p.leafForm
  if (p.terminalLeaf && p.terminalLeaf !== 'native') profile.terminal = p.terminalLeaf === 'present'
  if (p.margin === 'entire') {
    profile.teeth = 0
    profile.tooth = 0
  }
  const maturity =
    (p.leafAge ?? 1) * (profile.juvenile ? (p.development ?? (p.habit === 'sapling' ? 0.15 : 1)) : 1)
  if (maturity < 1) {
    profile.youth = 1 - maturity
    if (profile.width) profile.width *= 1 - profile.youth * (profile.juvenile ? 0.68 : 0.24)
    if (profile.juvenile) {
      profile.form = 'strap'
      profile.teeth = 14
    }
  }
  return profile
}

const { abs, cos, exp, max, min, PI, pow, round, sin } = Math
const clamp = (x) => max(0, min(1, x))

// A compound leaf has a central rachis. A bipinnate leaf repeats that
// structure on every side branch. Work in row coordinates to keep each
// vein attached when the number of pairs changes.
function broadleafSpray(profile, x, v, side, variant, out) {
  const { pairs, terminal = true, pinnae = 0, stagger = 0, tooth = 0, butterfly } = profile
  const start = pairs === 1 ? 0.334 : 0.117
  const end = pairs === 1 ? start : terminal ? 0.671 : 0.799
  const pitch = pairs === 1 ? 0.45 : (end - start) / (pairs - 1)
  const rise = profile.rise ?? 0.145
  const along =
    (v - start - rise * x - 0.023 * x * x - 0.011 * x * sin(12 * v + variant + 2.4 * side)) / pitch -
    stagger * side * 0.5
  const i = min(pairs - 1, max(0, round(along)))
  const age = i / max(1, pairs - 1)
  const reach = (0.936 - 0.257 * age * age) * (0.976 + 0.024 * sin(4.8 * i + variant + side))
  const t = x / reach
  const d = abs(along - i)
  const axis = x < 0.024 && v > 0.003 && v < end + (terminal ? 0.15 : 0.023 + pitch * stagger * 0.5)
  const apex = clamp((v - end - 0.014) / (0.975 - end - 0.014))
  const edge = 1 - tooth * (1 - ((8 * t + 0.22 * variant) % 1))
  const terminalWidth = (pairs === 1 ? 0.309 : 0.176) * pow(sin(PI * apex), 0.64) * (0.87 + 0.24 * apex)
  const tip = terminal && x < terminalWidth * (1 - tooth * (1 - ((8 * apex) % 1)))
  let lateral = false,
    vein = 0
  if (t < 1 && d < 0.69) {
    if (pinnae) {
      // Narrow axes and separated leaflets replace a continuous sawtooth edge.
      const cell = t * (pinnae + 0.42) - 0.72 * d - 0.27
      const distance = abs(cell - round(cell))
      const fraction = d / (0.451 - 0.167 * t * t)
      const w = (0.35 + 0.042 * sin(4 * cell + i + variant)) * pow(sin(PI * clamp(fraction)), 0.53)
      lateral = d < 0.048 || (cell > -0.48 && cell < pinnae - 0.5 && fraction < 1 && distance < w)
      vein = 0.71 * exp(-d * 26) + 0.52 * exp(-distance * 19)
    } else {
      const width = (butterfly ? 0.62 : 0.427) * pow(sin(PI * t), butterfly ? 0.37 : 0.68)
      lateral = d < width * edge
      vein = 0.91 * exp(-d * 31) + 0.37 * exp(-abs(sin(22 * t - 6 * d + 0.3 * side)) * 9)
    }
  }
  out.alpha = axis || tip || lateral
  out.vein = axis || tip ? exp(-x * 54) + 0.32 * exp(-abs(sin(23 * apex - 13 * x)) * 9) : vein
}

// The paired leaflet and needle functions operate in card space. Test the
// closest row on the central rachis, then resolve the veins within it.
export function leaflet(profile, x, v, side, variant, out) {
  if (profile.blade && profile.pairs) return broadleafSpray(profile, x, v, side, variant, out)
  const { pairs = 6, pinnae = 0, terminal = true } = profile
  const last = terminal ? 0.69 : 0.745
  const start = pairs === 1 ? 0.37 : 0.13
  const step = pairs === 1 ? 0.46 : (last - start) / (pairs - 1)
  const row = (v - start - x * (pairs === 1 ? 0.28 : 0.141) - 0.015 * x * x) / step + 0.045 * side
  const id = min(pairs - 1, max(0, round(row)))
  const length =
    (0.91 - 0.28 * (id / max(1, pairs - 1)) ** 2) * (0.96 + 0.037 * sin(id * 29 + variant + side))
  const t = clamp((x - 0.01) / length)
  const secondary = t * pinnae + 0.14 * side
  const d = abs(row - id)
  const width =
    (profile.bifoliate ? 0.66 : pinnae ? 0.45 : 0.42) * pow(sin(t * PI), pinnae ? 0.34 : 0.61)
  const serration = pinnae ? 1 - 0.67 * pow(abs(sin(PI * secondary)), 6) : 1
  const tipStart = pairs === 1 ? 0.48 : last
  const tip = clamp((v - tipStart) / (0.97 - tipStart))
  const mid = terminal && x < (0.156 + (pairs === 1 ? 0.218 : 0)) * pow(sin(tip * PI), 0.65)
  const stalk =
    x < 0.028 && v > 0 && v < (profile.bifoliate ? start + 0.02 : terminal ? 0.82 : last + 0.026)
  out.alpha = stalk || mid || (x < length && d < width * serration)
  out.vein =
    mid || stalk ? exp(-x * 47) : 0.78 * exp(-d * 24) + 0.35 * exp(-abs(sin(PI * secondary + 3 * d)) * 8)
}

// Fan needles away from successive attachment points. Paired pine needles
// share a base, while fir and redwood shoots carry individual flat needles.
export function needles(profile, x, v, side, variant, out) {
  if (profile.scales) {
    // Overlapping scales follow the branchlets on a cypress spray.
    const rows = profile.rows ?? 7
    const phase = (v - (profile.rise ?? 0.37) * x) * rows + side * 0.26
    const row = round(phase)
    const reach = (0.76 + 0.09 * cos(row * 16 + variant)) * (1 - 0.036 * row)
    const overlap = abs(sin((x * 16 + v * 19) * PI))
    const width = (0.34 + 0.088 * overlap) * clamp((reach - x) * 4)
    out.alpha =
      (x < 0.095 * (1 - v * 0.64) && v < 0.97) ||
      (row >= 1 && row <= rows - 2 && abs(phase - row) < width)
    out.vein = 0.44 * overlap + 0.32 * exp(-abs(phase - row) * 12)
    return
  }
  const { pairs = 15, tuft = 1, rise = 0.32 } = profile
  const stem = 1 - rise * 0.96
  const pitch = (stem - 0.065) / pairs
  const row =
    (v - 0.065 - rise * x - 0.038 * x * x * side - 0.027 * x * (1 - x) * sin(7 * v + variant)) / pitch +
    0.16 * side
  const cap = clamp((v - stem + pitch) / (1 - stem + pitch))
  // Young needles continue the terminal bud instead of ending in a cut stem.
  const angle = Math.atan2(x, cap)
  const fan = angle * (tuft === 1 ? 21 : 26) + 0.56 * sin(5 * angle + variant + side) + 0.31 * cap
  const spike = round(fan / PI)
  const end = 0.82 + 0.125 * cos(4.9 * spike + variant + side) - 0.19 * x
  const crown =
    cap > 0 && angle < 0.64 && cap < end && abs(sin(fan)) * cap < 0.59 * clamp((end - cap) * 7)
  let alpha = crown || (x < 0.037 * (1 - 0.64 * cap) && v >= 0 && v < 0.961),
    vein = 0
  for (let j = 0; j < tuft; j++) {
    const k = (j + 0.5) / tuft - 0.5
    const local = row + k * x * (tuft > 2 ? 2.05 : 1.05) + 0.19 * sin(v * 15 + side + variant) * x
    const id = round(local)
    if (id < 0 || id >= pairs) continue
    const jitter = sin(13.53 * id + 22.7 * j + variant + side)
    const length = (0.792 + 0.158 * jitter) * (0.66 + 0.34 * sin((PI * (id + 0.5)) / pairs))
    if (x > length) continue
    const d = abs(local - id + 0.26 * jitter * x + 0.105 * sin(5.7 * id + variant))
    const width = (tuft === 1 ? 0.37 : tuft === 2 ? 0.237 : 0.12) * clamp((length - x) * 8 + 0.03)
    if (d < width) {
      alpha = true
      vein = max(vein, 0.59 * (1 - d / width))
    }
  }
  out.alpha = alpha
  out.vein = vein + 0.42 * exp(-x * 54)
}

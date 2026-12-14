// Bark transitions mark the upper extent of rough persistent bark on the trunk.
// Fine stems retain more of the smoother young surface than mature leaders.
const families = {
  smooth:
    'European Beech|European Hornbeam|African Baobab|Grandidier’s Baobab|Australian Boab|Kapok|Silk Floss Tree|Indian Banyan|Moreton Bay Fig|Rubber Tree|Fever Tree|Blue Palo Verde|Quiver Tree|Winter’s Bark|English Holly',
  lenticel:
    'Quaking Aspen|European Aspen|White Poplar|Katsura|Red Maple|Japanese Maple|Japanese Zelkova|Eastern Redbud|Southern Magnolia|Sweetbay Magnolia|Japanese Beech',
  satin: 'Cherry Bloom|Sweet Cherry Tree|Apricot Tree|Peach Tree|Wild Plum|Almond Tree',
  spotted: 'River Red Gum|Snow Gum|Sydney Red Gum|Blakely’s Red Gum|Pōhutukawa|Ghost Gum|Red Mallee',
  lace: 'American Sycamore|Oriental Plane|Sycamore Maple|Kauri|Coihue',
  ribbon: 'Tasmanian Blue Gum|Mountain Ash Eucalypt',
  box: 'Yellow Box|Jarrah|Ghaf Tree|Mulga|Desert Oak|Red Mangrove|Loop-root Mangrove',
  cork: 'Cork Oak|Coast Banksia|Pau-terra|Holm Oak|Bur Oak',
  block:
    'Black Tupelo|Black Alder|Flowering Dogwood|Valley Oak|Longleaf Pine|Ponderosa Pine|Jack Pine|Maritime Pine|Italian Stone Pine',
  scroll: 'Broad-leaved Paperbark|Andean Polylepis|Strawberry Tree|Himalayan Birch',
  shaggy: 'Shagbark Hickory|American Hophornbeam|Sugar Maple|White Oak',
  diamond:
    'Golden Ash|American Basswood|Small-leaved Lime|Kentucky Coffeetree|English Yew|Eastern Cottonwood|Lombardy|Boxelder',
  reticulate:
    'American Elm|Black Walnut|Northern Red Oak|Sweet Chestnut|White Willow|Humboldt Willow|Weeping Willow|Water Oak|Ginkgo|Sweetgum',
  fibrous:
    'Windmill Palm|Tasmanian Tree Fern|Silver Tree Fern|Joshua Tree|Giant Sequoia|Coast Redwood|Dawn Redwood|Bald Cypress|Japanese Cedar|Hinoki Cypress|Western Redcedar|Chilean Cedar|Patagonian Cypress|Rocky Mountain Juniper|Italian Cypress',
  scaly:
    'Blue Spruce|Norway Spruce|Sitka Spruce|Black Spruce|Western Hemlock|Eastern Hemlock|European Larch|Japanese Larch|Tamarack|Deodar Cedar|Atlas Cedar|West Himalayan Spruce|Bunya Pine|Wollemi Pine|Japanese Black Pine|Norfolk Island Pine|Monkey Puzzle|Paraná Pine',
}
const shrubGroups = [
  [
    'scroll',
    '#946648',
    'Mānuka|Satsuki Azalea|Bigleaf Hydrangea|Oakleaf Hydrangea|Panicle Hydrangea|Crimson Bottlebrush|Mountain Laurel|Japanese Pieris',
  ],
  [
    'lenticel',
    '#81604b',
    'Common Hazel|Dwarf Birch|Blackthorn|Japanese Quince|Japanese Kerria|American Beautyberry|Japanese Beautyberry|Highbush Blueberry|Japanese Spirea|Buttonbush',
  ],
  [
    'smooth',
    '#728042',
    'Creosote Bush|Spanish Broom|Western Gorse|Red Sesbania|Dog Rose|Sweet Bursaria',
  ],
  [
    'smooth',
    '#867869',
    'Oleander|Mountain Snowberry|Himalayan Honeysuckle|Chilean Guava|Myrtle|Common Box|Jungle Geranium|Princess Flower|Magellan Fuchsia',
  ],
  [
    'fibrous',
    '#795440',
    'Common Heather|Flaky Juniper|Rosemary|Big Sagebrush|Coastal Rosemary|Chamise|Antelope Bitterbrush',
  ],
  ['cork', '#53493c', 'Hairpin Banksia|King Protea|Cerrado Powder Puff|Golden Conebush'],
  [
    'reticulate',
    '#796447',
    'Coastal Wattle|Sickle Bush|Blue Guarri|Leadplant|Blue Blossom|Cape Honeysuckle|Wild Dagga|Darwin’s Barberry',
  ],
  [
    'scaly',
    '#91745c',
    'Salal|Lingonberry|Alpine Rose|Labrador Tea|Gum Rockrose|Brittlebush|Sage-leaved Rockrose',
  ],
  ['satin', '#a72828', 'Red Osier Dogwood'],
]
const names = (s) => s.split('|')
const surfaces = Object.fromEntries(
  Object.entries(families).flatMap(([barkType, s]) => names(s).map((n) => [n, { barkType }])),
)
for (const [barkType, bark, s] of shrubGroups) for (const n of names(s)) surfaces[n] = { barkType, bark }
// Roughness, weathering, scar frequency and young stem smoothing.
const finishes = {
  satin: [0.42, 0.19, 0.19, 0.62],
  smooth: [0.65, 0.21, 0.24, 0.58],
  lenticel: [0.63, 0.26, 0.2, 0.51],
  paper: [0.72, 0.26, 0.17, 0.61],
  spotted: [0.62, 0.22, 0.17, 0.64],
  scroll: [0.76, 0.41, 0.23, 0.43],
  shaggy: [0.91, 0.65, 0.36, 0.57],
  ringed: [0.74, 0.42, 0, 0.16],
  cork: [0.97, 0.58, 0.45, 0.33],
  fibrous: [0.91, 0.49, 0.16, 0.31],
  scaly: [0.83, 0.43, 0.28, 0.45],
  plate: [0.87, 0.4, 0.34, 0.38],
  block: [0.91, 0.52, 0.31, 0.47],
  diamond: [0.85, 0.52, 0.37, 0.54],
  box: [0.87, 0.5, 0.34, 0.4],
  reticulate: [0.89, 0.47, 0.41, 0.41],
  ribbon: [0.74, 0.39, 0.27, 0.78],
  lace: [0.7, 0.29, 0.21, 0.49],
  mottled: [0.66, 0.3, 0.24, 0.65],
  fine: [0.68, 0.25, 0.26, 0.51],
  furrowed: [0.88, 0.5, 0.43, 0.39],
}
const local = {
  Babul: { twigSmooth: 0.78, youngBark: '#806d50', spots: 0.06, irregularity: 0.22 },
  Ber: { underside: '#d8dcc8', undersideMix: 0.69, venation: 'arcuate', margin: 'serrate' },
  'Ber Tree': { underside: '#d2d8ae', undersideMix: 0.55, venation: 'arcuate' },
  Pilu: { arrangement: 'opposite', leafRoughness: 0.38, leafCup: 0.12, spots: 0.09, droop: 0.73 },
  Kerda: { barkTransition: 0.24, youngBark: '#6b8162', twigSmooth: 0.93, weathering: 0.08 },
  Gugal: { barkTransition: 0.49, youngBark: '#a29179', peelAmount: 0.73 },
  Aak: { arrangement: 'opposite', leafRoughness: 0.74, veins: 0.93, leafCup: 0.21 },
  'Grey Mangrove': {
    arrangement: 'opposite',
    underside: '#c5ccc3',
    undersideMix: 0.76,
    leafRoughness: 0.37,
  },
  'Mountain Ash Eucalypt': {
    barkTransition: 0.23,
    youngBark: '#e7d8bc',
    bark: '#80715c',
    peelAmount: 0.78,
  },
  'Tasmanian Blue Gum': { barkTransition: 0.31, youngBark: '#d7d1bc', bark: '#96816e' },
  'Yellow Box': { barkTransition: 0.53, youngBark: '#cdc0a2' },
  'Scots Pine': { barkTransition: 0.48, youngBark: '#bf7847' },
  'Quaking Aspen': {
    branches: 30,
    spread: 0.224,
    barkTransition: 0.21,
    youngBark: '#dfe2bd',
    bark: '#dddec6',
    margin: 'scalloped',
    toothDepth: 0.042,
    spots: 0.1,
    scars: 0.52,
    lichen: 0.045,
  },
  'Silver Maple': { underside: '#e3eedf', undersideMix: 0.81 },
  'White Poplar': { underside: '#eff1e9', undersideMix: 0.74 },
  'Mediterranean Olive': { underside: '#cbd0b0', undersideMix: 0.59 },
  'English Holly': { margin: 'spiny', toothDepth: 0.16, leafRoughness: 0.29 },
  'Silver Birch': {
    branches: 26,
    margin: 'double',
    toothDepth: 0.073,
    bark: '#e4e0d7',
    lichen: 0.085,
    scars: 0.26,
    peelAmount: 0.28,
    spots: 0.12,
    transmission: 1.23,
  },
  'Paper Birch': {
    margin: 'double',
    toothDepth: 0.054,
    peelAmount: 0.83,
    peelLift: 0.89,
    lichen: 0.065,
    scars: 0.19,
    spots: 0.15,
  },
  'River Birch': { margin: 'double', toothDepth: 0.091, peelLift: 1.04, scars: 0.25, spots: 0.16 },
  'Himalayan Birch': {
    margin: 'double',
    toothDepth: 0.05,
    bark: '#f2ecde',
    peelAmount: 0.6,
    scars: 0.12,
    spots: 0.14,
  },
  'Mountain Birch': { margin: 'double', toothDepth: 0.083, bark: '#c6bfab', lichen: 0.23, scars: 0.36 },
  Ginkgo: { spots: 0.083, veins: 0.93, lichen: 0.18, bark: '#706356' },
  'European Larch': { bark: '#78513d', grooveDepth: 1.26, lichen: 0.19 },
  'Japanese Larch': { bark: '#805141', grooveDepth: 0.84, lichen: 0.14 },
  Tamarack: { bark: '#816858', lichen: 0.21, grooveDepth: 0.92 },
  'Dawn Redwood': { branches: 48, bark: '#915641', lichen: 0.11, grooveDepth: 1.09 },
  'Bald Cypress': { bark: '#8c705b', lichen: 0.23, peelAmount: 0.59 },
  'Coast Redwood': { bark: '#8c4f3a', lichen: 0.13, grooveDepth: 1.32 },
  'Giant Sequoia': { bark: '#a25d3c', lichen: 0.08, grooveDepth: 1.47 },
  'Japanese Maple': { arrangement: 'opposite', leafTwist: 0.19, leafCup: 0.09 },
}
const glossy = new Set(
  names(
    'Southern Magnolia|English Holly|Lilly Pilly|Avocado Tree|Sweet Orange|Lemon Tree|Rubber Tree|Mango|Oleander|Common Box|Myrtle|Kauri|Fiddle-leaf Fig|Sacred Fig|Surinam Cherry',
  ),
)
const opposite = new Set(
  names(
    'Golden Ash|Horse Chestnut|Himalayan Horse Chestnut|Boxelder|Flowering Dogwood|Kousa Dogwood|Red Osier Dogwood|Japanese Beautyberry|American Beautyberry|Common Box|Lilly Pilly|Surinam Cherry|Myrtle|Bigleaf Hydrangea|Oakleaf Hydrangea|Panicle Hydrangea',
  ),
)
export function finish(name, p, shrub) {
  const surface = surfaces[name] ?? {}
  const type = surface.barkType ?? p.barkType ?? 'furrowed'
  const [roughness, weathering, scars, twigSmooth] = finishes[type] ?? [0.8, 0.32, 0.21, 0.46]
  const needle = ['needle', 'pine', 'scale', 'sword'].includes(p.shape)
  const gum =
    ['ribbon', 'scribbly', 'stringybark', 'ironbark', 'spotted'].includes(type) && p.shape === 'lance'
  const soft = ['maple', 'round', 'oak', 'compound', 'palmate'].includes(p.shape ?? 'oak')
  const gloss = glossy.has(name)
  return {
    ...surface,
    roughness,
    weathering: p.weathering ?? weathering,
    scars,
    twigSmooth,
    ...(shrub
      ? {
          ridges: 0.42 + weathering,
          barkScale: Math.round((0.45 + p.height * 0.09) * 100) / 100,
          lichen: weathering * 0.6,
        }
      : {}),
    leafRoughness: gloss ? 0.33 : needle ? 0.48 : gum ? 0.46 : soft ? 0.57 : 0.52,
    spots: gloss ? 0.085 : gum ? 0.29 : needle ? 0.12 : soft ? 0.34 : shrub ? 0.21 : 0.25,
    veins: needle ? 0.43 : gloss ? 0.83 : soft ? 0.8 : gum ? 0.59 : 0.68,
    transmission: needle ? 0.51 : gloss ? 0.72 : soft ? 1.26 : 1,
    ...(gum ? { venation: 'marginal', leafTwist: 0.32, leafCurl: 0.06 } : {}),
    ...(opposite.has(name) || name.endsWith('Maple') ? { arrangement: 'opposite' } : {}),
    ...local[name],
  }
}

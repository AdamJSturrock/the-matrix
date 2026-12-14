import { crown, tree } from './regions.js'
import { pinnate, shrub, simple } from './profiles.js'

// Keep the Ghaf recipe and its original seed. In Kutch the same species
// is called Khejri. Resolve that name before selecting a model or URL.
export const khejri = { name: 'Ghaf Tree', alias: 'Khejri' }
export const resolveSpecies = (name) => (name === khejri.alias ? khejri.name : name)
const region = 'asia india gujarat kutch'
const scrub = 'dry desert thorn-scrub scrub'

// IDs 975–985 follow the forty bushes. Thor (986) uses the succulent mesh pipeline.
// prettier-ignore
export const kutchRows = [
  ['Babul', 'Vachellia nilotica', 'Broadleaf', region, 'dry thorn-scrub savanna', 'rounded bipinnate thorny yellow flowering'],
  ['Ber', 'Ziziphus nummularia', 'Shrub', region, scrub, 'low thorny grey-green mounding jujube'],
  ['Ber Tree', 'Ziziphus mauritiana', 'Broadleaf', region, 'dry thorn-scrub orchard', 'spreading thorny fruit jujube'],
  ['Pilu', 'Salvadora persica', 'Shrub', region, 'dry saline coastal thorn-scrub', 'evergreen spreading drooping toothbrush'],
  ['Kerda', 'Capparis decidua', 'Shrub', region, scrub, 'leafless spiny green-stems red flowering spring'],
  ['Gugal', 'Commiphora wightii', 'Shrub', region, scrub, 'spiny crooked peeling sparse'],
  ['Aak', 'Calotropis procera', 'Shrub', region, scrub, 'upright grey-green purple white flowering'],
  ['Hingot', 'Balanites aegyptiaca', 'Broadleaf', region, 'dry desert savanna thorn-scrub', 'spiny bifoliate spreading desert-date'],
  ['Dhaman Grass', 'Cenchrus ciliaris', 'Grass', region, 'dry grassland pasture', 'buffel tufted bristly perennial'],
  ['Sevan', 'Lasiurus scindicus', 'Grass', region, 'dry grassland desert dunes', 'tufted perennial upright straw'],
  ['Grey Mangrove', 'Avicennia marina', 'Broadleaf', region, 'coastal wetland saline intertidal', 'evergreen spreading mangrove pneumatophores'],
]

export const thor = {
  id: 986,
  seed: 238019,
  name: 'Thor',
  latin: 'Euphorbia caducifolia',
  region,
  habitat: scrub,
  traits: 'leafless spiny ribbed candelabra',
  kind: 'succulent',
  type: 'Succulent',
  form: 'thor',
  height: 2.25,
  width: 0.018,
  count: 23,
  leaf: '#55703e',
  tips: '#a6b655',
}

// Five samples of horizontal reach from the lowest scaffold to the leader.
// Babul keeps rising above the widest part of the crown.
export const kutchCrowns = {
  Babul: crown(0.8, [0.61, 0.96, 1, 0.82, 0.17], 0.11, 0.84),
  'Ber Tree': crown(0.66, [0.94, 1, 0.95, 0.64, 0.24], 0.22, 0.69),
  Hingot: crown(0.76, [0.89, 1, 0.85, 0.61, 0.26], 0.12, 0.74),
  'Grey Mangrove': crown(0.64, [0.91, 1, 0.87, 0.61, 0.18], 0.081, 0.87),
}

// prettier-ignore
export const kutchTrees = {
  Babul: tree(231155, [8.5,.262,.25,.607,.5,25,8,.38,.7,.24], ['wattle',.228,1.47,'#628231','#ffca1e'], ['furrowed','#504436',1.76,.85,.08]),
  'Ber Tree': tree(231144, [4.7,.163,.18,.75,.54,21,7,.62,.89,.71], ['oval',.222,1.43,'#487531','#9eb35f'], ['plate','#695343',1.31,.65,.09]),
  Hingot: tree(231152, [7.1,.214,.27,.55,.55,19,8,.49,.83,.55], ['compound',.222,1.22,'#576c38','#9ca755'], ['furrowed','#615042',1.58,.8,.07]),
  'Grey Mangrove': tree(231151, [4.2,.168,.16,.63,.59,25,8,.83,.87,.22], ['oval',.248,1.51,'#486141','#97ab74'], ['lenticel','#948978',.56,.68,.11]),
}

// prettier-ignore
export const kutchShrubs = {
  Ber: { anchorShoots: true, ...shrub(1.04,.79,26,.187,'#657e5d','#a7b798','round',null,.45), architecture:'cushion', forks:8, bark:'#9a9486', barkType:'fine', twist:.91 },
  Pilu: { seed:231151, anchorShoots: true, ...shrub(3.1,.79,23,.198,'#678e41','#accc6b','oval',null,.65), architecture:'fountain', forks:8, bark:'#b5a38a', barkType:'lenticel' },
  Kerda: { seed:231153, anchorShoots: true, ...shrub(2.35,.69,19,.156,'#597058','#e53e16','bloom','capparis',.6), forks:8, bark:'#655846', barkType:'fine', twist:.96 },
  Gugal: { anchorShoots: true, ...shrub(1.62,.68,9,.164,'#73863d','#b4be72','compound',null,.55), forks:5, bark:'#ab7650', barkType:'scroll', twist:1 },
  Aak: { anchorShoots: true, ...shrub(1.74,.49,10,.397,'#809574','#853d79','bloom','calotropis',.82), forks:4, bark:'#b2a78f', barkType:'cork', twist:.43 },
}

export const kutchLeaves = {
  Babul: pinnate(0.42, 5, 10, false),
  Ber: simple(0.44, 'round', 4, 14),
  'Ber Tree': simple(0.34, 'ovate', 5, 20),
  Pilu: simple(0.29, 'ellipse', 6, 0, 0.04),
  Kerda: simple(0.091, 'lance', 3),
  Gugal: pinnate(0.49, 1),
  Aak: simple(0.34, 'obovate', 6),
  Hingot: { ...pinnate(0.54, 1, 0, false), bifoliate: true },
  'Grey Mangrove': simple(0.223, 'ellipse', 8),
}

// prettier-ignore
export const kutchGrasses = {
  'Dhaman Grass': { height:.71, spread:.75, leaf:'#60803d', tips:'#bd9b76', form:'buffel', count:92, size:.009, spikelets:24, length:.129, arch:.42 },
  Sevan: { height:1.07, spread:.56, leaf:'#808454', tips:'#cab781', form:'sevan', count:88, size:.007, spikelets:14, length:.15, arch:.07 },
}

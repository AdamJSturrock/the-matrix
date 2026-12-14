import { crown, tree } from './regions.js'
import { pinnate, simple } from './profiles.js'

// WCVP v16, area CLM. Accepted species with native, extant and
// non-doubtful distributions. See docs/colombia.md for the range audit.
const native = new Set([
  'Rhizophora mangle',
  'Ceiba pentandra',
  'Bertholletia excelsa',
  'Enterolobium cyclocarpum',
  'Euterpe oleracea',
  'Coccoloba uvifera',
  'Phragmites australis',
  'Oplismenus hirtellus',
  'Heliconia psittacorum',
  'Hevea brasiliensis',
  'Salix humboldtiana',
  'Paspalum repens',
  'Ludwigia peploides',
  'Handroanthus ochraceus',
  'Trachypogon spicatus',
  'Lobelia cardinalis',
  'Bouteloua curtipendula',
  'Nassella neesiana',
  'Phaseolus vulgaris',
  'Capsicum annuum',
  'Solanum tuberosum',
  'Nephrolepis exaltata',
  'Adiantum raddianum',
  'Rumohra adiantiformis',
  'Phlebodium aureum',
  'Cereus repandus',
  'Guzmania lingulata',
  'Anthurium andraeanum',
  'Caladium bicolor',
  'Spathiphyllum wallisii',
  'Theobroma cacao',
  'Gossypium hirsutum',
  'Pontederia crassipes',
  'Typha latifolia',
  'Ceratophyllum demersum',
  'Pistia stratiotes',
  'Entada gigas',
  'Tillandsia usneoides',
  'Juncus effusus',
  'Sesuvium portulacastrum',
  'Anacardium occidentale',
  'Annona muricata',
  'Annona squamosa',
  'Annona cherimola',
  'Manilkara zapota',
  'Diospyros nigra',
])

export function withColombia(botanicalName, regions) {
  if (!native.has(botanicalName)) return regions
  return (
    (regions.split(' ').includes('south-america') ? regions : regions + ' south-america') + ' colombia'
  )
}

const region = 'south-america colombia andes'
const forest = 'mountain-forest montane humid'
const grassland = 'paramo alpine grassland'

// prettier-ignore
export const colombiaRows = [
  ['Quindío Wax Palm', 'Ceroxylon quindiuense', 'Palm', region, forest + ' cloud-forest', 'evergreen pinnate slender waxy'],
  ['Andean Oak', 'Quercus humboldtii', 'Broadleaf', region, forest + ' woodland', 'evergreen leathery branching oak'],
  ['Polylepis', 'Polylepis quadrijuga', 'Broadleaf', region, forest + ' treeline', 'evergreen twisting peeling compound'],
  ['Páramo Grass', 'Calamagrostis effusa', 'Grass', region, grassland, 'perennial tufted bunchgrass panicle'],
]

// Keep the new palm within the standard editable tree height range.
// Frond length and crown attachment are independent of the trunk taper.
// prettier-ignore
export const colombiaTrees = {
 'Quindío Wax Palm': tree(241054, [29.4, .218, .56, .151, .55, 17, 8, .042, .067, .53], ['frond', .097, 1.22, '#405836', '#98a85c'], ['ringed', '#bbb8a8', .64, .68, .034]),
 'Andean Oak': tree(241088, [18.6, .566, .115, .518, .59, 31, 9, .42, .72, .275], ['oval', .216, 1.53, '#314729', '#849652'], ['furrowed', '#655543', 1.41, 1.16, .24]),
 'Polylepis': tree(241128, [6.4, .265, .33, .545, .61, 16, 8, .92, .95, .38], ['compound', .185, 1.25, '#384d36', '#86945f'], ['scroll', '#763f2b', 1.63, .81, .43]),
}
export const colombiaCrowns = {
  'Andean Oak': crown(0.81, [0.89, 1, 0.95, 0.82, 0.21], 0.069, 1.08),
  Polylepis: crown(0.68, [0.9, 0.92, 0.82, 0.7, 0.31], 0.027, 0.9),
}
export const colombiaLeaves = {
  'Quindío Wax Palm': simple(0.038, 'strap', 9, 0, 0.065),
  'Andean Oak': simple(0.243, 'lance', 10, 0, 0.04),
  Polylepis: pinnate(0.45, 4),
}
export const colombiaGrass = {
  'Páramo Grass': {
    seed: 241137,
    height: 0.97,
    spread: 0.698,
    leaf: '#77794b',
    tips: '#bfaf94',
    form: 'paramo',
    count: 1400,
    size: 0.0041,
  },
}

export const colombiaNature = [
  {
    name: 'Frailejón',
    latin: 'Espeletia grandiflora',
    id: 991,
    seed: 241134,
    type: 'Herb',
    kind: 'herb',
    form: 'espeletia',
    region,
    habitat: grassland,
    traits: 'rosette woolly yellow flowering perennial',
    height: 1.52,
    count: 74,
    width: 0.029,
    leaf: '#9aa98f',
    tips: '#faca2b',
  },
  {
    name: 'Páramo Bamboo',
    latin: 'Chusquea tessellata',
    id: 992,
    seed: 241141,
    type: 'Bamboo',
    kind: 'bamboo',
    form: 'chusquea',
    region,
    habitat: grassland,
    traits: 'evergreen clumping thicket',
    height: 2.12,
    count: 23,
    width: 0.0038,
    leaf: '#808948',
    tips: '#b7bc62',
  },
]

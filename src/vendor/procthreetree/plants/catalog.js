import {
  countryPlants,
  countryRows,
  countryTrees,
  countryShrubs,
  countryFlowers,
} from './countries/index.js'
import { bushRows, bushes } from './bushes.js'
import { meadowGrasses } from './meadow.js'
import { colombiaTrees, colombiaGrass, colombiaRows } from './colombia.js'
import { kutchRows, kutchTrees, kutchShrubs, kutchGrasses } from './kutch.js'
import { naturePresets, natureVariants, isScenery } from '../nature/catalog.js'
import { fernCover, fernRows } from './ferns.js'
import { cropRows, cropCover } from './crops.js'
import { shrub } from './profiles.js'
import { floraTrees, floraRows, floraCover, floraShrubs } from './field.js'
import { regionTrees, regionRows } from './regions.js'
import { landscapeRows, landscapeTrees } from './landscapes.js'
import { woodlandRows, woodlandPresets } from './woodlands.js'
import { canopyRows, canopyPresets } from './canopy.js'

// Scene tags are suggestions for planting, not distribution maps.
// prettier-ignore
export const plantRows = [
  ['Blue Blossom','Ceanothus thyrsiflorus','Shrub','north-america usa california','coastal chaparral','evergreen flowering blue rounded'],
  ['Hairpin Banksia','Banksia spinulosa','Shrub','australia oceania','coastal heathland','evergreen flowering yellow spreading'],
  ['Common Box','Buxus sempervirens','Shrub','europe asia','woodland temperate garden','evergreen hedge rounded'],
  ['Common Heather','Calluna vulgaris','Shrub','europe asia','heathland moorland','evergreen flowering purple low'],
  ['Satsuki Azalea','Rhododendron indicum','Shrub','asia japan','woodland garden','evergreen flowering pink rounded'],
  ['Bigleaf Hydrangea','Hydrangea macrophylla','Shrub','asia japan','temperate garden','deciduous flowering blue rounded'],
  ['Rosemary','Salvia rosmarinus','Shrub','europe africa','mediterranean dry','evergreen aromatic upright'],
  ['Big Sagebrush','Artemisia tridentata','Shrub','north-america usa','steppe desert dry','evergreen silver spreading'],
  ['Mānuka','Leptospermum scoparium','Shrub','new-zealand australia oceania','heathland coastal','evergreen flowering pink'],
  ['Oleander','Nerium oleander','Shrub','europe asia africa','mediterranean dry','evergreen flowering pink upright'],
  ['Japanese Spirea','Spiraea japonica','Shrub','asia japan china','temperate garden','deciduous flowering pink mounding'],
  ['King Protea','Protea cynaroides','Shrub','africa south-africa','fynbos mountain','evergreen flowering pink'],
  ['Blue Fescue','Festuca glauca','Grass','europe france','dry meadow','tufted blue fine'],
  ['Mexican Feather Grass','Nassella tenuissima','Grass','north-america mexico south-america','dry prairie','fine feathery golden'],
  ['Kangaroo Grass','Themeda triandra','Grass','australia oceania africa asia','grassland savanna','tufted copper'],
  ['Fountain Grass','Cenchrus alopecuroides','Grass','asia australia','grassland meadow','arching plumes'],
  ['Chinese Silver Grass','Miscanthus sinensis','Grass','asia china japan','grassland meadow','arching silver plumes tall'],
  ['Pink Muhly','Muhlenbergia capillaris','Grass','north-america usa','prairie coastal','pink fine plumes'],
  ['Marram Grass','Ammophila arenaria','Grass','europe africa','coastal dunes','upright silver tufted'],
  ['Cheatgrass','Bromus tectorum','Grass','europe asia','dry steppe','drooping golden annual'],
  ['Oxeye Daisy','Leucanthemum vulgare','Flower','europe asia','meadow temperate','white perennial'],
  ['Common Poppy','Papaver rhoeas','Flower','europe asia africa','meadow farmland','red annual'],
  ['Black-eyed Susan','Rudbeckia hirta','Flower','north-america usa canada','prairie meadow','yellow'],
  ['Cornflower','Centaurea cyanus','Flower','europe','meadow farmland','blue annual'],
  ['Large-leaved Lupine','Lupinus polyphyllus','Flower','north-america usa canada','meadow mountain','purple spires perennial'],
  ['California Poppy','Eschscholzia californica','Flower','north-america usa california mexico','dry grassland','orange'],
  ['Royal Bluebell','Wahlenbergia gloriosa','Flower','australia oceania','mountain woodland','blue perennial'],
  ['Garden Cosmos','Cosmos bipinnatus','Flower','north-america mexico','meadow garden','pink annual'],
  ['Purple Coneflower','Echinacea purpurea','Flower','north-america usa','prairie meadow','pink perennial'],
  ['Common Yarrow','Achillea millefolium','Flower','europe asia north-america','meadow grassland','white perennial clusters'],
  ...canopyRows,
  ['Labrador Tea','Rhododendron groenlandicum','Shrub','north-america canada usa alaska','boreal wetland bog','evergreen white flowering aromatic'],
  ['Dwarf Birch','Betula nana','Shrub','europe scandinavia asia siberia north-america alaska','alpine boreal tundra','deciduous low spreading'],
  ['Buttonbush','Cephalanthus occidentalis','Shrub','north-america usa canada mexico','wetland riparian temperate','deciduous flowering white rounded'],
  ['Magellan Fuchsia','Fuchsia magellanica','Shrub','south-america argentina chile patagonia','woodland riparian temperate','flowering red purple arching'],
  ['Princess Flower','Pleroma urvilleanum','Shrub','south-america brazil','subtropical rainforest garden','evergreen flowering purple'],
  ['Jungle Geranium','Ixora coccinea','Shrub','asia india sri-lanka','tropical rainforest garden','evergreen flowering red clusters'],
  ['Creosote Bush','Larrea tridentata','Shrub','north-america usa arizona california mexico','desert dry','evergreen yellow flowering spreading'],
  ['Common Reed','Phragmites australis','Grass','europe asia africa australia oceania north-america','wetland riparian marsh','tall plumes upright'],
  ['Tufted Hairgrass','Deschampsia cespitosa','Grass','europe asia north-america canada','alpine boreal wetland meadow','tufted golden fine'],
  ['Pampas Grass','Cortaderia selloana','Grass','south-america brazil argentina','grassland riparian subtropical','white plumes arching tall'],
  ['Hard Spinifex','Triodia basedowii','Grass','australia oceania','desert dry dunes','tufted needle-like golden'],
  ['Snow Tussock','Chionochloa rigida','Grass','new-zealand oceania','alpine mountain grassland','arching golden tufted'],
  ['Natal Grass','Melinis repens','Grass','africa south-africa','savanna grassland dry tropical','pink plumes feathery'],
  ['Basketgrass','Oplismenus hirtellus','Grass','asia africa australia oceania south-america','tropical rainforest woodland','low spreading shade'],
  ['Yellow Flag Iris','Iris pseudacorus','Flower','europe asia africa','wetland riparian marsh','yellow perennial upright'],
  ['Marsh Marigold','Caltha palustris','Flower','europe asia north-america canada','wetland boreal riparian','yellow low perennial'],
  ['Edelweiss','Leontopodium nivale','Flower','europe alps austria switzerland','alpine mountain meadow','white silver low perennial'],
  ['Fireweed','Chamaenerion angustifolium','Flower','north-america alaska canada europe asia','boreal woodland mountain','pink spires perennial'],
  ['Golden Peruvian Lily','Alstroemeria aurea','Flower','south-america chile argentina patagonia','woodland mountain temperate','orange clusters perennial'],
  ['Treasure Flower','Gazania rigens','Flower','africa south-africa','coastal dunes dry','orange low perennial'],
  ['Parrot Heliconia','Heliconia psittacorum','Flower','south-america brazil amazon central-america','tropical rainforest wetland','orange upright perennial'],
  ...woodlandRows,
  ['Common Hazel','Corylus avellana','Shrub','europe uk asia','woodland temperate hedgerow','deciduous rounded coppice'],
  ['Wood Millet','Milium effusum','Grass','europe uk asia north-america','woodland temperate shade','arching green perennial'],
  ['English Bluebell','Hyacinthoides non-scripta','Flower','europe uk','woodland temperate shade','blue bells spring perennial'],
  ['Sage-leaved Rockrose','Cistus salviifolius','Shrub','europe africa asia mediterranean spain italy','mediterranean dry scrub','evergreen white flowering low'],
  ['Esparto Grass','Macrochloa tenacissima','Grass','europe africa mediterranean spain morocco','mediterranean dry steppe','tufted golden awned'],
  ['Crown Anemone','Anemone coronaria','Flower','europe asia africa mediterranean italy','mediterranean meadow grassland','red spring perennial'],
  ['Brittlebush','Encelia farinosa','Shrub','north-america usa california arizona mexico','desert dry scrub','silver yellow flowering rounded'],
  ['Indian Ricegrass','Eriocoma hymenoides','Grass','north-america usa california arizona canada','desert dry steppe dunes','fine airy tufted'],
  ['Desert Five-spot','Eremalche rotundifolia','Flower','north-america usa california arizona mexico','desert dry','pink spotted annual'],
  ['Japanese Pieris','Pieris japonica','Shrub','asia japan china','woodland mountain temperate','evergreen white flowering bells'],
  ['Japanese Forest Grass','Hakonechloa macra','Grass','asia japan','woodland mountain temperate shade','arching green low'],
  ['Japanese Trout Lily','Erythronium japonicum','Flower','asia japan korea china','woodland mountain temperate shade','pink nodding spring perennial'],
  ['Cape Honeysuckle','Tecomaria capensis','Shrub','africa south-africa','subtropical woodland scrub garden','orange flowering arching'],
  ['Weeping Lovegrass','Eragrostis curvula','Grass','africa south-africa','grassland dry savanna','arching fine tufted'],
  ['Red Hot Poker','Kniphofia uvaria','Flower','africa south-africa','grassland wetland garden','orange yellow spires perennial'],
  ...landscapeRows,
  ...regionRows,
  ...floraRows,
  ...cropRows,
  ...fernRows,
]
export const plantVariants = {
  ...Object.fromEntries(Object.entries(natureVariants).filter(([kind]) => !isScenery(kind))),
  tree: [
    'natural',
    'sapling',
    'old',
    'windswept',
    'winter',
    'dead',
    'charred',
    'lightning',
    'storm',
    'snow',
    'moss',
    'pollarded',
    'pruned',
    'uprooted',
  ],
  shrub: [
    'natural',
    'compact',
    'spreading',
    'sparse',
    'hedge',
    'fountain',
    'columnar',
    'vase',
    'prostrate',
    'layered',
    'cushion',
  ],
  grass: ['natural', 'short', 'lush', 'dry', 'seeded', 'windswept'],
  fern: ['natural', 'unfurling', 'lush', 'sparse', 'dry'],
  crop: ['natural', 'young', 'ripe', 'dry', 'sparse'],
  flower: ['natural', 'buds', 'peak', 'sparse', 'faded', 'windswept'],
}
Object.values(plantVariants).forEach(Object.freeze)
Object.freeze(plantVariants)
export const cardLayouts = Object.freeze({ flat: 1, cross: 2, star: 3, hash: 4 })
// Keep release order across plant types so old recipe seeds and thumbnail IDs stay stable.
const trees = {
  ...canopyPresets,
  ...woodlandPresets,
  ...landscapeTrees,
  ...regionTrees,
  ...floraTrees,
  ...kutchTrees,
  ...colombiaTrees,
  ...countryTrees,
}
const allPlants = plantRows.concat(bushRows, kutchRows, colombiaRows, countryRows)
export const plantKind = Object.fromEntries(
  allPlants.filter(([name]) => !trees[name]).map(([name, , type]) => [name, type.toLowerCase()]),
)
export const hasPatchMesh = (name) =>
  ['flower', 'crop', 'fern'].includes(plantKind[name]) ||
  Object.hasOwn(colombiaGrass, name) ||
  Object.hasOwn(meadowGrasses, name)
export const isPatchMesh = (p) => p.detail === 'closeup' && hasPatchMesh(p.species)
export const isTreeMesh = (p) => !p.asset && p.detail === 'closeup' && !plantKind[p.species]
export const meshAtlas = (p) => isPatchMesh(p) || isTreeMesh(p)
export const fruitShape = (s) => s === 'apple' || s === 'citrus'
export const floweringShape = (s) =>
  [
    'bloom',
    'flame',
    'magnolia',
    'floss',
    'redbud',
    'raceme',
    'brush',
    'silk',
    'wattle',
    'firebush',
    'rhododendron',
  ].includes(s)
export const isCard = (name) => ['grass', 'flower', 'crop', 'fern'].includes(plantKind[name])

export const shrubs = {
  ...kutchShrubs,
  ...countryShrubs,
  ...floraShrubs,
  ...bushes,
  Salal: shrub(1.04, 0.71, 19, 0.383, '#254931', '#ffe1dd', 'bloom', 'bells', 0.58),
  'Mountain Laurel': shrub(2.35, 0.57, 17, 0.321, '#244e31', '#ffc5d0', 'bloom', 'flat', 0.71),
  Lingonberry: shrub(0.25, 0.8, 23, 0.21, '#356129', '#fff2ee', 'bloom', 'bells', 0.39),
  'Alpine Rose': shrub(0.82, 0.74, 21, 0.255, '#36512b', '#ef3d76', 'bloom', 'cluster', 0.47),
  'Gum Rockrose': shrub(1.68, 0.57, 22, 0.29, '#52613c', '#fffdf1', 'bloom', 'single', 0.76),
  'Panicle Hydrangea': shrub(2.47, 0.5, 16, 0.394, '#407034', '#fff6e9', 'bloom', 'panicle', 0.84),
  'Sweet Bursaria': shrub(2.62, 0.59, 19, 0.173, '#445d34', '#fff7d4', 'bloom', 'panicle', 0.72),
  'Blue Guarri': shrub(2.15, 0.63, 21, 0.256, '#506d5c', '#91ab79', 'oval', null, 0.63),
  'Cerrado Powder Puff': shrub(0.78, 0.72, 17, 0.375, '#3b5e30', '#f4333e', 'bloom', 'sphere', 0.67),
  Chamise: shrub(1.43, 0.61, 27, 0.137, '#45542a', '#fff4d3', 'bloom', 'spire', 0.71),
  Leadplant: shrub(0.83, 0.66, 16, 0.38, '#72816c', '#7541c8', 'bloom', 'spire', 0.85),
  'Western Gorse': shrub(0.76, 0.75, 26, 0.26, '#465823', '#ffbc06', 'bloom', 'cluster', 0.45),
  'Coastal Rosemary': shrub(1.42, 0.62, 23, 0.194, '#627863', '#fffafd', 'bloom', 'single', 0.65),
  'Sickle Bush': shrub(3.4, 0.67, 14, 0.388, '#456327', '#f6b8d4', 'bloom', 'lantern', 0.71),
  'Japanese Kerria': shrub(1.75, 0.68, 17, 0.285, '#548432', '#ffbd0a', 'bloom', 'single', 0.68),
  'Red Sesbania': shrub(2.55, 0.54, 15, 0.39, '#35643d', '#ff4218', 'bloom', 'panicle', 0.84),
  'Blue Blossom': shrub(2.2, 0.58, 21, 0.22, '#315429', '#899ae8', 'bloom', 'panicle'),
  'Hairpin Banksia': shrub(0.72, 0.8, 24, 0.39, '#456736', '#efa52e', 'bloom', 'candle', 0.44),
  'Common Box': shrub(1.35, 0.53, 24, 0.18, '#315120', '#93b759', 'oval', null),
  'Common Heather': shrub(0.48, 0.78, 29, 0.19, '#414b20', '#d258ad', 'bloom', 'spire', 0.46),
  'Satsuki Azalea': shrub(1.16, 0.72, 19, 0.33, '#2c5724', '#ff618d', 'bloom', 'single', 0.52),
  'Bigleaf Hydrangea': shrub(1.52, 0.62, 15, 0.4, '#387331', '#799df5', 'bloom', 'globe'),
  Rosemary: shrub(1.25, 0.52, 26, 0.26, '#446040', '#9ea989', 'lance', null, 0.88),
  'Big Sagebrush': shrub(1.28, 0.75, 16, 0.23, '#7b866c', '#bcc0a1', 'oval', null, 0.57),
  Mānuka: shrub(2.55, 0.49, 17, 0.13, '#374f28', '#fc72af', 'bloom', 'single', 0.81),
  Oleander: shrub(2.6, 0.49, 16, 0.39, '#21482a', '#f47c9c', 'bloom', 'cluster', 0.91),
  'Japanese Spirea': shrub(0.95, 0.72, 21, 0.27, '#578032', '#f595c6', 'bloom', 'flat', 0.51),
  'Labrador Tea': shrub(0.72, 0.66, 20, 0.3, '#395524', '#fff9ea', 'bloom', 'globe', 0.57),
  'Dwarf Birch': shrub(0.59, 0.8, 17, 0.25, '#67872c', '#b5c347', 'round', null, 0.35),
  Buttonbush: shrub(1.86, 0.57, 16, 0.35, '#41682b', '#fffbd9', 'bloom', 'sphere', 0.73),
  'Magellan Fuchsia': shrub(1.64, 0.69, 18, 0.235, '#365421', '#ec1957', 'bloom', 'pendant', 0.54),
  'Princess Flower': shrub(2.32, 0.52, 17, 0.35, '#466632', '#9c43ec', 'bloom', 'single', 0.74),
  'Jungle Geranium': shrub(1.16, 0.63, 18, 0.37, '#1a4928', '#ef2330', 'bloom', 'globe', 0.61),
  'Creosote Bush': shrub(1.24, 0.75, 16, 0.151, '#697836', '#ffcd17', 'bloom', 'single', 0.47),
  'King Protea': shrub(1.41, 0.64, 12, 0.4, '#456345', '#ea6686', 'bloom', 'protea', 0.7),
  'Common Hazel': shrub(3.8, 0.62, 13, 0.305, '#517b2b', '#aac558', 'oval', null, 0.87),
  'Sage-leaved Rockrose': shrub(0.78, 0.75, 19, 0.31, '#657442', '#fffdf0', 'bloom', 'single', 0.46),
  Brittlebush: shrub(1.07, 0.72, 18, 0.365, '#98a68e', '#ffca19', 'bloom', 'rays', 0.51),
  'Japanese Pieris': shrub(1.95, 0.55, 16, 0.32, '#264a28', '#fff6ea', 'bloom', 'bells', 0.8),
  'Cape Honeysuckle': shrub(2.1, 0.68, 18, 0.385, '#335c23', '#ff5315', 'bloom', 'trumpets', 0.7),
}
function card(height, spread, leaf, tips, form, count, size, core) {
  return { height, spread, leaf, tips, form, count, size, core }
}
export const cover = {
  ...kutchGrasses,
  ...colombiaGrass,
  ...countryFlowers,
  ...cropCover,
  ...fernCover,
  ...floraCover,
  'California Oatgrass': card(0.67, 0.52, '#698247', '#c4a15e', 'rice', 76, 0.013),
  'Bottlebrush Grass': card(1.19, 0.45, '#538043', '#a8b369', 'brush', 54, 0.018),
  'Wavy Hair-grass': card(0.65, 0.68, '#66893e', '#ceaa88', 'mist', 103, 0.007),
  'Alpine Timothy': card(0.37, 0.56, '#527645', '#64364a', 'spike', 68, 0.016),
  'Sheep Fescue': card(0.31, 0.69, '#637e53', '#ccb776', 'fine', 133, 0.007),
  'Amur Silvergrass': card(2.15, 0.44, '#517b36', '#f8f1df', 'fan', 71, 0.025),
  'Silky Browntop': card(1.26, 0.57, '#88863e', '#edc893', 'paired', 82, 0.014),
  'Bristle-leaved Redtop': card(0.69, 0.64, '#617748', '#e67894', 'natal', 81, 0.009),
  'Spear Beardgrass': card(1.47, 0.5, '#788047', '#d5a363', 'awn', 98, 0.012),
  'Purple Needlegrass': card(0.86, 0.57, '#7a8040', '#896078', 'silk', 107, 0.008),
  'Common Camas': card(0.66, 0.41, '#446f3a', '#6767ed', 'raceme', 6, 0.056, '#ffd95d'),
  'Woodland Sunflower': card(1.21, 0.45, '#45652f', '#ffd91a', 'daisy', 11, 0.069, '#9e5319'),
  'Wood Anemone': card(0.19, 0.75, '#3a6a2a', '#fffdfa', 'anemone', 6, 0.102, '#f8ce31'),
  'Alpine Aster': card(0.22, 0.68, '#497839', '#9166e2', 'daisy', 29, 0.12, '#f7ae15'),
  'Long-headed Poppy': card(0.46, 0.55, '#63823d', '#f84a28', 'cup', 4, 0.083, '#614223'),
  'Blood Iris': card(0.63, 0.52, '#427547', '#6951c9', 'iris', 6, 0.104, '#f4d976'),
  'Hoary Sunray': card(0.32, 0.66, '#8a977f', '#fffef1', 'gerbera', 39, 0.098, '#edb112'),
  'Krebs Gazania': card(0.18, 0.79, '#5c813e', '#f36e0a', 'eye', 19, 0.129, '#512b20'),
  'Sulphur Cosmos': card(0.97, 0.51, '#557533', '#ff8912', 'daisy', 8, 0.069, '#f8c837'),
  'Tidy Tips': {
    ...card(0.35, 0.64, '#648143', '#ffd32b', 'tickseed', 8, 0.082, '#ee9c16'),
    whiteTips: true,
  },
  'Big Bluestem': card(1.85, 0.38, '#527958', '#924533', 'turkeyFoot', 65, 0.017),
  'Purple Moor Grass': card(1.12, 0.49, '#678542', '#7d4d70', 'moor', 91, 0.012),
  'Beach Spinifex': card(0.51, 0.8, '#95a89c', '#ebd2a2', 'tumble', 62, 0.019),
  'Common Thatching Grass': card(1.22, 0.55, '#949449', '#e9bb76', 'paired', 76, 0.011),
  'Kuma Bamboo': card(1.16, 0.65, '#386432', '#e5d4a0', 'sasa', 17, 0.041),
  'Water Paspalum': card(0.62, 0.78, '#4f852c', '#a7b769', 'floating', 22, 0.019),
  'Prairie Coreopsis': card(0.58, 0.54, '#49733c', '#ffd625', 'tickseed', 8, 0.077, '#b47616'),
  Tormentil: card(0.24, 0.79, '#426928', '#ffd310', 'tormentil', 4, 0.063, '#ee8a0c'),
  Pigface: card(0.16, 0.8, '#50967c', '#e234b2', 'ice', 108, 0.148, '#f6ca29'),
  'Barberton Daisy': card(0.48, 0.6, '#436d32', '#ed4321', 'gerbera', 42, 0.103, '#542409'),
  'Japanese Wood Poppy': card(0.33, 0.69, '#48753d', '#ffcc11', 'woodPoppy', 4, 0.102, '#f19314'),
  'Floating Water Primrose': card(0.22, 0.8, '#3b7433', '#ffe22b', 'primrose', 5, 0.089, '#e59d10'),
  ...meadowGrasses,
  'Oxeye Daisy': card(0.58, 0.51, '#588131', '#fffdf5', 'daisy', 19, 0.066, '#efae19'),
  'Common Poppy': card(0.62, 0.54, '#607236', '#fe331e', 'cup', 4, 0.081, '#26172b'),
  'Black-eyed Susan': card(0.72, 0.56, '#496932', '#ffba09', 'daisy', 13, 0.081, '#40201a'),
  Cornflower: card(0.71, 0.5, '#627c54', '#4575ff', 'fringe', 14, 0.058, '#433985'),
  'Large-leaved Lupine': card(1.12, 0.46, '#4b723e', '#9559dd', 'spire', 16, 0.072, '#fff1fe'),
  'California Poppy': card(0.4, 0.65, '#558873', '#ff8b05', 'cup', 4, 0.082, '#fcbc21'),
  'Royal Bluebell': card(0.26, 0.57, '#506f37', '#7952e4', 'star', 5, 0.082, '#efe7ff'),
  'Garden Cosmos': card(0.88, 0.56, '#597431', '#f27eaf', 'daisy', 8, 0.085, '#ffc31f'),
  'Purple Coneflower': card(0.89, 0.57, '#426d31', '#e37ba2', 'cone', 14, 0.087, '#973e0e'),
  'Common Reed': card(2.36, 0.34, '#6e893d', '#ab8062', 'reed', 32, 0.026),
  'Tufted Hairgrass': card(0.94, 0.58, '#476427', '#c0b480', 'mist', 125, 0.007),
  'Pampas Grass': card(2.69, 0.62, '#67834e', '#fff0cf', 'plume', 108, 0.017),
  'Hard Spinifex': card(0.61, 0.8, '#827e3c', '#cbb66e', 'hummock', 163, 0.008),
  'Snow Tussock': card(1.13, 0.77, '#93743c', '#e8cb89', 'cascade', 122, 0.013),
  'Natal Grass': card(0.82, 0.59, '#718143', '#dc788b', 'natal', 64, 0.01),
  Basketgrass: card(0.28, 0.79, '#539442', '#9fac5d', 'basket', 24, 0.028),
  'Yellow Flag Iris': card(0.9, 0.44, '#578148', '#ffda20', 'iris', 6, 0.094, '#a66c22'),
  'Marsh Marigold': card(0.32, 0.69, '#467528', '#ffca0c', 'marsh', 5, 0.072, '#db8b09'),
  Edelweiss: card(0.2, 0.62, '#92a491', '#fbfaf0', 'wool', 9, 0.09, '#c8a649'),
  Fireweed: card(1.3, 0.36, '#567435', '#d858c1', 'raceme', 4, 0.04, '#ffeeae'),
  'Golden Peruvian Lily': card(0.79, 0.49, '#458331', '#ff9b0a', 'lily', 6, 0.064, '#783213'),
  'Treasure Flower': card(0.25, 0.75, '#78865b', '#ff9512', 'eye', 15, 0.091, '#6d341e'),
  'Parrot Heliconia': card(1.45, 0.51, '#286c2b', '#fd5410', 'bract', 5, 0.115, '#fabc0e'),
  'Common Yarrow': card(0.67, 0.48, '#608340', '#fffae5', 'umbel', 11, 0.093, '#e2cc88'),
  'Wood Millet': card(1.06, 0.43, '#65913c', '#c3bd73', 'millet', 42, 0.023),
  'Esparto Grass': card(1.17, 0.56, '#858447', '#efcd86', 'awn', 119, 0.008),
  'Indian Ricegrass': card(0.64, 0.64, '#88914c', '#eee0b6', 'rice', 84, 0.007),
  'Japanese Forest Grass': card(0.43, 0.8, '#73a439', '#b8ca68', 'hakone', 51, 0.031),
  'Weeping Lovegrass': card(1.04, 0.7, '#627c39', '#c7a76b', 'weeping', 148, 0.008),
  'English Bluebell': card(0.36, 0.52, '#386629', '#5552d9', 'bells', 9, 0.061, '#fff4d1'),
  'Crown Anemone': card(0.33, 0.66, '#49742e', '#ed2538', 'anemone', 7, 0.113, '#261834'),
  'Desert Five-spot': card(0.34, 0.63, '#829361', '#ff9ac7', 'fiveSpot', 5, 0.103, '#ffdc6c'),
  'Japanese Trout Lily': card(0.18, 0.76, '#58834a', '#da75d0', 'trout', 6, 0.141, '#49204e'),
  'Red Hot Poker': card(1.09, 0.47, '#426336', '#ff4012', 'torch', 112, 0.068, '#ffda3d'),
}
function plantPreset([name], id) {
  if (trees[name]) return [name, trees[name]]
  const preset = shrubs[name] ?? cover[name]
  const { height, spread, leaf, tips } = preset
  const common = {
    ...(fernCover[name] && { frondWidth: 1, frondArch: 1, unfurl: 1 }),
    seed: preset.seed ?? 31567 + id * 179,
    height,
    spread,
    leaf,
    tips,
    variant: 'natural',
  }
  if (shrubs[name]) {
    const { branches, leafSize, shape, lift } = preset
    return [
      name,
      {
        ...common,
        branches,
        leafSize,
        shape,
        lift,
        radius: height * 0.022,
        start: preset.start ?? 0.09,
        forks: preset.forks ?? 6,
        twist: preset.twist ?? 0.66,
        density: 1.15,
        bark: preset.bark ?? '#71624e',
        barkType: preset.barkType ?? 'fine',
        barkScale: 0.55,
      },
    ]
  }
  return [name, { ...common, planes: 'star', shape: 'lance', lean: 0, variation: 0.58, radius: 0.005 }]
}
export const countryPresets = Object.fromEntries(
  countryPlants.map(({ name, natureKind }, id) =>
    natureKind ? [name, naturePresets[name]] : plantPreset([name], id),
  ),
)
export const plantPresets = Object.fromEntries(plantRows.map(plantPreset))
export const bushPresets = Object.fromEntries(
  bushRows.map((row, i) => plantPreset(row, plantRows.length + i)),
)
export const colombiaPresets = Object.fromEntries(
  colombiaRows.map((row, i) =>
    plantPreset(row, plantRows.length + bushRows.length + kutchRows.length + i),
  ),
)
export const kutchPresets = Object.fromEntries(
  kutchRows.map((row, i) => plantPreset(row, plantRows.length + bushRows.length + i)),
)

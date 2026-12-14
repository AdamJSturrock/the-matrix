import { madagascarOnly, ecuadorAreas } from './plants/country-ranges.js'
import { brazilDomains } from './plants/brazil-domains.js'
import { countryRegular, countryRows } from './plants/countries/index.js'
import { countryPlans, countryRegions, nativeCountries } from './plants/countries.js'
import { bushRows } from './plants/bushes.js'
import { colombiaRows, withColombia } from './plants/colombia.js'
import { khejri, kutchRows } from './plants/kutch.js'
import { arboretumRows } from './plants/arboretum.js'
import { specimenRows } from './plants/specimens.js'
import { natureRows, natureVariants, isScenery } from './nature/catalog.js'
import { foodPlants } from './plants/crops.js'
import { modelDates } from './model-dates.js'
import { rockRecords, rockVariants } from './rocks/catalog.js'
import { plantRows, plantVariants, plantKind as nonTreeKind, isCard } from './plants/catalog.js'
import { rules, random } from './rules.js'

// Scene-building tags describe representative locations and looks, not range maps.
// Species names are stable recipe keys. The editor keeps the same thumbnail IDs.
// Name, botanical name, category, regions, habitats and visible traits.
const rows = [
  [
    'English Oak',
    'Quercus robur',
    'Broadleaf',
    'europe asia uk',
    'temperate woodland',
    'deciduous spreading',
  ],
  [
    'Silver Birch',
    'Betula pendula',
    'Broadleaf',
    'europe asia uk scandinavia',
    'temperate boreal woodland',
    'deciduous white-bark',
  ],
  [
    'Red Maple',
    'Acer rubrum',
    'Broadleaf',
    'north-america usa canada',
    'temperate wetland woodland',
    'deciduous red autumn',
  ],
  [
    'Blue Spruce',
    'Picea pungens',
    'Conifer',
    'north-america usa',
    'mountain temperate',
    'evergreen conical silver',
  ],
  [
    'Golden Ash',
    'Fraxinus excelsior',
    'Broadleaf',
    'europe uk',
    'temperate woodland',
    'deciduous autumn yellow',
  ],
  [
    'Scots Pine',
    'Pinus sylvestris',
    'Conifer',
    'europe asia uk scandinavia',
    'temperate boreal woodland',
    'evergreen spreading',
  ],
  ['Cherry Bloom', 'Prunus serrulata', 'Flowering', 'asia japan', 'temperate', 'deciduous pink spring'],
  ['Lombardy', 'Populus nigra', 'Broadleaf', 'europe italy', 'temperate riparian', 'deciduous columnar'],
  [
    'Weeping Willow',
    'Salix babylonica',
    'Broadleaf',
    'asia china',
    'temperate riparian wetland',
    'deciduous drooping',
  ],
  [
    'River Red Gum',
    'Eucalyptus camaldulensis',
    'Broadleaf',
    'oceania australia',
    'riparian dry woodland',
    'evergreen spreading',
  ],
  [
    'Flat-top Acacia',
    'Vachellia tortilis',
    'Broadleaf',
    'africa asia',
    'savanna dry desert',
    'deciduous umbrella',
  ],
  [
    'Japanese Maple',
    'Acer palmatum',
    'Broadleaf',
    'asia japan korea',
    'temperate woodland',
    'deciduous red autumn tiered',
  ],
  [
    'Coconut Palm',
    'Cocos nucifera',
    'Palm',
    'asia oceania pacific',
    'coastal tropical',
    'evergreen arching',
  ],
  [
    'Atlas Cedar',
    'Cedrus atlantica',
    'Conifer',
    'africa morocco',
    'mediterranean mountain',
    'evergreen tiered',
  ],
  [
    'Jacaranda',
    'Jacaranda mimosifolia',
    'Flowering',
    'south-america argentina',
    'subtropical tropical',
    'deciduous purple spreading',
  ],
  [
    'Italian Cypress',
    'Cupressus sempervirens',
    'Conifer',
    'europe asia italy',
    'mediterranean dry',
    'evergreen columnar',
  ],
  [
    'African Baobab',
    'Adansonia digitata',
    'Broadleaf',
    'africa madagascar',
    'dry savanna',
    'deciduous spreading',
  ],
  [
    'Coast Redwood',
    'Sequoia sempervirens',
    'Conifer',
    'north-america usa california',
    'temperate coastal rainforest',
    'evergreen conical',
  ],
  [
    'Ginkgo',
    'Ginkgo biloba',
    'Broadleaf',
    'asia china',
    'temperate woodland',
    'deciduous yellow autumn',
  ],
  [
    'Mediterranean Olive',
    'Olea europaea',
    'Broadleaf',
    'europe africa asia italy spain',
    'mediterranean dry',
    'evergreen spreading silver',
  ],
  [
    'Monkey Puzzle',
    'Araucaria araucana',
    'Conifer',
    'south-america chile argentina',
    'mountain temperate',
    'evergreen tiered',
  ],
  [
    "Dragon's Blood Tree",
    'Dracaena cinnabari',
    'Broadleaf',
    'asia yemen socotra',
    'dry desert mountain',
    'evergreen umbrella rosette',
  ],
  [
    'Indian Banyan',
    'Ficus benghalensis',
    'Broadleaf',
    'asia india',
    'tropical subtropical',
    'evergreen spreading aerial-roots',
  ],
  [
    'Royal Poinciana',
    'Delonix regia',
    'Flowering',
    'africa madagascar',
    'tropical dry',
    'deciduous red umbrella',
  ],
  [
    'Bald Cypress',
    'Taxodium distichum',
    'Conifer',
    'north-america usa',
    'temperate subtropical wetland riparian',
    'deciduous autumn orange conical',
  ],
  [
    'European Beech',
    'Fagus sylvatica',
    'Broadleaf',
    'europe uk',
    'temperate woodland',
    'deciduous rounded',
  ],
  [
    'Italian Stone Pine',
    'Pinus pinea',
    'Conifer',
    'europe italy spain',
    'mediterranean coastal',
    'evergreen umbrella',
  ],
  [
    'Eastern Redbud',
    'Cercis canadensis',
    'Flowering',
    'north-america usa',
    'temperate woodland',
    'deciduous pink spring',
  ],
  [
    'Joshua Tree',
    'Yucca brevifolia',
    'Broadleaf',
    'north-america usa california',
    'desert dry',
    'evergreen rosette',
  ],
  [
    'Red Mangrove',
    'Rhizophora mangle',
    'Broadleaf',
    'north-america south-america central-america usa brazil',
    'coastal tropical wetland',
    'evergreen prop-roots',
  ],
  [
    'Bismarck Palm',
    'Bismarckia nobilis',
    'Palm',
    'africa madagascar',
    'tropical savanna dry',
    'evergreen fan-shaped silver',
  ],
  [
    'European Larch',
    'Larix decidua',
    'Conifer',
    'europe alps',
    'temperate mountain',
    'deciduous autumn yellow conical',
  ],
  [
    'Rainbow Eucalyptus',
    'Eucalyptus deglupta',
    'Broadleaf',
    'asia oceania philippines indonesia',
    'tropical rainforest',
    'evergreen multicolour-bark',
  ],
  [
    'Quaking Aspen',
    'Populus tremuloides',
    'Broadleaf',
    'north-america usa canada',
    'temperate boreal mountain',
    'deciduous yellow autumn white-bark',
  ],
  [
    'Golden Chain Tree',
    'Laburnum anagyroides',
    'Flowering',
    'europe alps',
    'temperate woodland mountain',
    'deciduous yellow spring drooping',
  ],
  [
    'Kapok',
    'Ceiba pentandra',
    'Broadleaf',
    'south-america central-america africa brazil',
    'tropical rainforest',
    'deciduous buttressed spreading',
  ],
  [
    'Norway Spruce',
    'Picea abies',
    'Conifer',
    'europe scandinavia',
    'temperate boreal mountain',
    'evergreen conical drooping',
  ],
  [
    'Douglas Fir',
    'Pseudotsuga menziesii',
    'Conifer',
    'north-america usa canada',
    'temperate mountain coastal rainforest',
    'evergreen conical',
  ],
  [
    'Black Spruce',
    'Picea mariana',
    'Conifer',
    'north-america canada usa',
    'boreal wetland',
    'evergreen columnar',
  ],
  [
    'Eastern White Pine',
    'Pinus strobus',
    'Conifer',
    'north-america usa canada',
    'temperate mountain',
    'evergreen tiered',
  ],
  [
    'Japanese Black Pine',
    'Pinus thunbergii',
    'Conifer',
    'asia japan korea',
    'temperate coastal',
    'evergreen windswept tiered',
  ],
  [
    'Deodar Cedar',
    'Cedrus deodara',
    'Conifer',
    'asia himalayas india',
    'temperate mountain',
    'evergreen tiered drooping',
  ],
  [
    'Canary Island Date Palm',
    'Phoenix canariensis',
    'Palm',
    'africa canary-islands',
    'subtropical coastal dry',
    'evergreen arching',
  ],
  [
    'California Fan Palm',
    'Washingtonia filifera',
    'Palm',
    'north-america usa mexico',
    'desert dry riparian',
    'evergreen fan-shaped',
  ],
  [
    'Cabbage Tree',
    'Cordyline australis',
    'Broadleaf',
    'oceania new-zealand',
    'temperate coastal wetland',
    'evergreen rosette',
  ],
  [
    'Sugar Maple',
    'Acer saccharum',
    'Broadleaf',
    'north-america usa canada',
    'temperate woodland',
    'deciduous autumn orange rounded',
  ],
  [
    'American Sycamore',
    'Platanus occidentalis',
    'Broadleaf',
    'north-america usa',
    'temperate riparian woodland',
    'deciduous spreading',
  ],
  [
    'Northern Red Oak',
    'Quercus rubra',
    'Broadleaf',
    'north-america usa canada',
    'temperate woodland',
    'deciduous autumn red spreading',
  ],
  [
    'Sweetgum',
    'Liquidambar styraciflua',
    'Broadleaf',
    'north-america usa mexico central-america',
    'temperate subtropical wetland',
    'deciduous autumn red conical',
  ],
  [
    'European Hornbeam',
    'Carpinus betulus',
    'Broadleaf',
    'europe asia',
    'temperate woodland',
    'deciduous rounded',
  ],
  [
    'Southern Magnolia',
    'Magnolia grandiflora',
    'Flowering',
    'north-america usa',
    'temperate subtropical woodland',
    'evergreen white rounded',
  ],
  [
    'Golden Trumpet Tree',
    'Handroanthus chrysotrichus',
    'Flowering',
    'south-america brazil',
    'tropical subtropical woodland',
    'deciduous yellow spreading',
  ],
  [
    'Silk Floss Tree',
    'Ceiba speciosa',
    'Flowering',
    'south-america brazil argentina',
    'tropical subtropical dry',
    'deciduous pink spreading',
  ],
  [
    'Cork Oak',
    'Quercus suber',
    'Broadleaf',
    'europe africa portugal spain',
    'mediterranean dry woodland',
    'evergreen spreading',
  ],
  [
    'Marula',
    'Sclerocarya birrea',
    'Broadleaf',
    'africa south-africa',
    'savanna dry woodland',
    'deciduous spreading',
  ],
  [
    'Moreton Bay Fig',
    'Ficus macrophylla',
    'Broadleaf',
    'oceania australia',
    'subtropical rainforest coastal',
    'evergreen spreading buttressed',
  ],
  [
    'Pōhutukawa',
    'Metrosideros excelsa',
    'Flowering',
    'oceania new-zealand',
    'coastal temperate subtropical',
    'evergreen red spreading',
  ],
  [
    'Norfolk Island Pine',
    'Araucaria heterophylla',
    'Conifer',
    'oceania australia norfolk-island pacific',
    'coastal subtropical',
    'evergreen conical tiered',
  ],
  [
    'Grandidier’s Baobab',
    'Adansonia grandidieri',
    'Broadleaf',
    'africa madagascar',
    'dry tropical woodland',
    'deciduous columnar flat-top',
  ],
  [
    'Himalayan Birch',
    'Betula utilis',
    'Broadleaf',
    'asia himalayas india nepal',
    'mountain temperate',
    'deciduous white-bark multi-stem',
  ],
  [
    'Blue Palo Verde',
    'Parkinsonia florida',
    'Flowering',
    'north-america usa arizona mexico',
    'dry desert riparian',
    'deciduous yellow spreading green-bark',
  ],
  [
    'Paraná Pine',
    'Araucaria angustifolia',
    'Conifer',
    'south-america brazil argentina',
    'subtropical mountain rainforest',
    'evergreen umbrella tiered',
  ],
  [
    'Persian Silk Tree',
    'Albizia julibrissin',
    'Flowering',
    'asia iran china',
    'temperate subtropical woodland',
    'deciduous pink umbrella',
  ],
  [
    'Windmill Palm',
    'Trachycarpus fortunei',
    'Palm',
    'asia china',
    'mountain temperate subtropical',
    'evergreen fan-shaped',
  ],
  [
    'Fever Tree',
    'Vachellia xanthophloea',
    'Broadleaf',
    'africa south-africa kenya',
    'savanna riparian wetland',
    'deciduous green-bark spreading',
  ],
  [
    'American Tulip Tree',
    'Liriodendron tulipifera',
    'Broadleaf',
    'north-america usa canada',
    'temperate woodland',
    'deciduous autumn yellow',
  ],
  [
    'Cuban Royal Palm',
    'Roystonea regia',
    'Palm',
    'caribbean cuba north-america usa florida',
    'tropical coastal wetland',
    'evergreen arching',
  ],
  [
    'Tamarack',
    'Larix laricina',
    'Conifer',
    'north-america usa canada alaska',
    'boreal wetland',
    'deciduous conical yellow autumn',
  ],
  [
    'Golden Wattle',
    'Acacia pycnantha',
    'Flowering',
    'oceania australia',
    'dry mediterranean woodland',
    'evergreen yellow spreading',
  ],
  [
    'Quiver Tree',
    'Aloidendron dichotomum',
    'Broadleaf',
    'africa namibia south-africa',
    'desert dry savanna',
    'evergreen rosette forked',
  ],
  [
    'Brazil Nut Tree',
    'Bertholletia excelsa',
    'Broadleaf',
    'south-america brazil peru bolivia amazon',
    'tropical rainforest',
    'deciduous emergent rounded',
  ],
  [
    'Tasmanian Tree Fern',
    'Dicksonia antarctica',
    'Fern',
    'oceania australia tasmania',
    'temperate rainforest riparian',
    'evergreen arching',
  ],
  [
    'Chilean Firebush',
    'Embothrium coccineum',
    'Flowering',
    'south-america chile argentina patagonia',
    'temperate rainforest mountain',
    'evergreen red spring',
  ],
  [
    'Doum Palm',
    'Hyphaene thebaica',
    'Palm',
    'africa egypt sudan middle-east',
    'savanna desert riparian',
    'evergreen forked fan-shaped',
  ],
  [
    'Snow Gum',
    'Eucalyptus pauciflora',
    'Broadleaf',
    'oceania australia',
    'mountain alpine woodland',
    'evergreen multi-stem windswept',
  ],
  [
    'Siberian Fir',
    'Abies sibirica',
    'Conifer',
    'asia siberia russia',
    'boreal mountain',
    'evergreen conical columnar',
  ],
  [
    'Guanacaste',
    'Enterolobium cyclocarpum',
    'Broadleaf',
    'central-america costa-rica mexico south-america',
    'savanna tropical dry',
    'deciduous spreading umbrella',
  ],
  [
    'Açaí Palm',
    'Euterpe oleracea',
    'Palm',
    'south-america brazil amazon',
    'wetland tropical rainforest riparian',
    'evergreen multi-stem arching',
  ],
  [
    'Desert Ironwood',
    'Olneya tesota',
    'Flowering',
    'north-america usa mexico arizona',
    'desert dry',
    'evergreen purple spreading',
  ],
  [
    'Kauri',
    'Agathis australis',
    'Conifer',
    'oceania new-zealand',
    'temperate subtropical rainforest',
    'evergreen emergent rounded',
  ],
  [
    'Lenga Beech',
    'Nothofagus pumilio',
    'Broadleaf',
    'south-america chile argentina patagonia',
    'temperate mountain alpine',
    'deciduous red autumn windswept',
  ],
  [
    'Loop-root Mangrove',
    'Rhizophora mucronata',
    'Broadleaf',
    'africa asia india indonesia oceania australia',
    'wetland tropical coastal',
    'evergreen prop-roots',
  ],
  [
    'Date Palm',
    'Phoenix dactylifera',
    'Palm',
    'africa asia middle-east egypt iraq',
    'desert dry oasis',
    'evergreen arching silver',
  ],
  [
    'Jack Pine',
    'Pinus banksiana',
    'Conifer',
    'north-america canada usa',
    'boreal dry woodland',
    'evergreen irregular',
  ],
  [
    'Black Alder',
    'Alnus glutinosa',
    'Broadleaf',
    'europe uk africa asia',
    'wetland riparian temperate',
    'deciduous multi-stem',
  ],
  [
    'Tualang',
    'Koompassia excelsa',
    'Broadleaf',
    'asia malaysia indonesia borneo',
    'tropical rainforest',
    'deciduous emergent buttressed',
  ],
  [
    'Great Basin Bristlecone Pine',
    'Pinus longaeva',
    'Conifer',
    'north-america usa nevada california',
    'mountain alpine dry',
    'evergreen twisted windswept',
  ],
  [
    'Swiss Stone Pine',
    'Pinus cembra',
    'Conifer',
    'europe alps switzerland austria italy',
    'alpine mountain woodland',
    'evergreen conical',
  ],
  [
    'Himalayan Rhododendron',
    'Rhododendron arboreum',
    'Flowering',
    'asia himalayas india nepal bhutan',
    'mountain woodland subtropical',
    'evergreen spring red',
  ],
  [
    'Mountain Birch',
    'Betula pubescens subsp. czerepanovii',
    'Broadleaf',
    'europe scandinavia norway sweden finland',
    'alpine boreal mountain',
    'deciduous multi-stem windswept',
  ],
  [
    'Andean Polylepis',
    'Polylepis tarapacana',
    'Broadleaf',
    'south-america andes bolivia chile argentina peru',
    'alpine dry mountain',
    'evergreen twisted multi-stem',
  ],
  [
    'Silver Tree Fern',
    'Cyathea dealbata',
    'Fern',
    'oceania new-zealand',
    'temperate rainforest woodland',
    'evergreen arching silver',
  ],
  [
    'Chilean Wine Palm',
    'Jubaea chilensis',
    'Palm',
    'south-america chile',
    'mediterranean dry coastal',
    'evergreen arching',
  ],
  [
    'Traveller’s Tree',
    'Ravenala madagascariensis',
    'Broadleaf',
    'africa madagascar',
    'tropical wetland rainforest',
    'evergreen fan-shaped',
  ],
  [
    'Sea Grape',
    'Coccoloba uvifera',
    'Broadleaf',
    'caribbean cuba jamaica north-america usa florida central-america',
    'tropical coastal subtropical',
    'evergreen spreading round-leaf',
  ],
  [
    'Argan Tree',
    'Sideroxylon spinosum',
    'Broadleaf',
    'africa morocco algeria',
    'mediterranean dry woodland',
    'evergreen twisted spreading',
  ],
  [
    'Sweet Orange',
    'Citrus × sinensis',
    'Broadleaf',
    'asia china europe spain brazil south-america usa north-america',
    'orchard subtropical mediterranean',
    'evergreen fruit rounded',
  ],
  [
    'Apple Tree',
    'Malus domestica',
    'Broadleaf',
    'asia central-asia kazakhstan europe uk north-america usa oceania new-zealand',
    'orchard temperate',
    'deciduous fruit spreading',
  ],
  [
    'Ghaf Tree',
    'Prosopis cineraria',
    'Broadleaf',
    'asia middle-east uae oman india pakistan gujarat kutch',
    'desert oasis dry thorn-scrub',
    'evergreen weeping open drooping',
  ],
  [
    'Mexican Weeping Pine',
    'Pinus patula',
    'Conifer',
    'north-america mexico',
    'mountain subtropical woodland',
    'evergreen weeping',
  ],
  [
    'Monterey Cypress',
    'Hesperocyparis macrocarpa',
    'Conifer',
    'north-america usa california',
    'coastal mediterranean',
    'evergreen spreading windswept',
  ],
  ...plantRows,
]
// Rock IDs were issued between the first 210 species and the regional
// expansion. Preserve those IDs for thumbnails and seeded forest families.
const rockCatalogStart = 210
export const rockCatalog = Object.freeze(rockRecords(rockCatalogStart, modelDates, 563))
const freeze = Object.freeze
const words = (s) => freeze(s.split(' '))
function natureRecord(m) {
  const { id, name, latin: botanicalName, type, kind, height } = m
  const regions = words(countryRegions(botanicalName, withColombia(botanicalName, m.region))),
    habitats = words(m.habitat),
    traits = words(m.traits)
  const isTree = kind === 'tree'
  const p = rules({ species: name })
  const tags = freeze([
    ...new Set([
      kind,
      type.toLowerCase(),
      ...regions,
      ...habitats,
      ...traits,
      ...(isTree ? [p.shape + '-leaf', p.barkType + '-bark'] : []),
    ]),
  ])
  return freeze({
    id,
    name,
    botanicalName,
    type,
    kind,
    height,
    isTree,
    regions,
    habitats,
    traits,
    tags,
    shape: isTree ? p.shape : m.form,
    barkType: isTree ? p.barkType : null,
    createdAt: modelDates[name]?.[0],
    updatedAt: modelDates[name]?.[1],
    variants: isTree ? plantVariants.tree : natureVariants[kind],
  })
}
const specimens = [...specimenRows, ...arboretumRows].map(
  ([name, latin, type, region, habitat, traits], i) =>
    natureRecord({
      id: 640 + i,
      name,
      latin,
      type,
      region,
      habitat,
      traits,
      kind: 'tree',
      height: rules({ species: name }).height,
    }),
)
// Keep the thumbnail IDs of the rock, nature and specimen blocks when
// appending regional releases. Thor (986) precedes the Colombia rows.
function plantId(index) {
  if (index < rockCatalogStart) return index
  if (index < rows.length) return index + 20
  const offset = index - rows.length
  const firstColombia = bushRows.length + kutchRows.length
  const next = offset - firstColombia - colombiaRows.length
  if (next >= 0) return countryRegular[next].id
  return offset < firstColombia ? 935 + offset : 987 + offset - firstColombia
}

const added = [...natureRows.map(natureRecord), ...specimens]
export const sceneryCatalog = freeze(added.filter((s) => isScenery(s.kind)))
export const speciesCatalog = freeze(
  rows
    .concat(bushRows, kutchRows, colombiaRows, countryRows)
    .map(([name, botanicalName, type, locations, biomes, features], id) => {
      const { height, shape, barkType } = rules({ species: name })
      const regions = words(countryRegions(botanicalName, withColombia(botanicalName, locations))),
        habitats = words(biomes),
        traits = words(foodPlants.has(name) ? features + ' edible' : features)
      const kind = nonTreeKind[name] ?? 'tree'
      const variants = freeze([...plantVariants[kind]])
      const tags = freeze([
        ...new Set([
          type.toLowerCase(),
          kind,
          ...(kind === 'shrub'
            ? ['bush']
            : kind === 'flower'
              ? ['wildflower', 'groundcover']
              : kind === 'grass' || kind === 'fern'
                ? ['groundcover']
                : []),
          ...regions,
          ...habitats,
          ...traits,
          ...(isCard(name) ? ['cutout'] : [shape + '-leaf', barkType + '-bark']),
        ]),
      ])
      return freeze({
        id: plantId(id),
        name,
        ...(name === khejri.name && { alias: khejri.alias }),
        createdAt: modelDates[name]?.[0],
        updatedAt: modelDates[name]?.[1],
        botanicalName,
        kind,
        isTree: kind === 'tree',
        variants,
        type,
        regions,
        habitats,
        traits,
        height,
        shape: isCard(name) ? 'cutout' : shape,
        barkType: isCard(name) ? null : barkType,
        tags,
      })
    })
    .concat(added.filter((s) => !isScenery(s.kind)))
    .sort((a, b) => a.id - b.id),
)
// Keep the existing region tags for cultivated plants and habitat palettes.
// These collection counts always exclude rocks, litter and other scenery.
export const countryCatalog = freeze(
  Object.fromEntries(
    Object.entries(countryPlans).map(([key, [label, , target]]) => {
      const plants = speciesCatalog.filter((s) => s.regions.includes(key))
      const native = plants.filter((s) => nativeCountries(s.botanicalName).includes(key))
      return [key, freeze({ label, target, plants: freeze(plants), native: freeze(native) })]
    }),
  ),
)

// National totals count a species once, even when it occurs in both areas.
const ecuadorGroup = (label, code) =>
  freeze({
    label,
    plants: freeze(
      countryCatalog.ecuador.native.filter((p) =>
        ecuadorAreas[p.botanicalName]?.split(' ').includes(code),
      ),
    ),
  })
export const ecuadorCollections = freeze({
  'ecuador-mainland-native': ecuadorGroup('Mainland natives', 'ECU'),
  'ecuador-galapagos-native': ecuadorGroup('Galápagos natives', 'GAL'),
})

// "Only" is checked against all WCVP geographical areas, including those
// for which we don't yet offer a collection in the editor.
const madagascarGroup = (label, include) =>
  freeze({
    label,
    plants: freeze(countryCatalog.madagascar.native.filter((p) => include(p.botanicalName))),
  })
export const madagascarCollections = freeze({
  'madagascar-only': madagascarGroup('Madagascar only (Kew)', (name) => madagascarOnly.includes(name)),
  'madagascar-baobabs': madagascarGroup('Native baobabs', (name) => name.startsWith('Adansonia ')),
})

// Biome membership can overlap. Require a native national record in
// addition to the Kew country filter, including for pre-existing models.
const brazilLabels = {
  amazon: 'Amazon',
  'atlantic-forest': 'Atlantic Forest',
  cerrado: 'Cerrado',
  caatinga: 'Caatinga',
  pantanal: 'Pantanal',
  pampa: 'Pampa',
}
export const brazilBiomes = freeze(
  Object.fromEntries(
    Object.entries(brazilLabels).map(([key, label]) => {
      const plants = countryCatalog.brazil.native.filter((p) =>
        brazilDomains[p.botanicalName]?.[1].split(' ').includes(key),
      )
      return ['brazil-' + key, freeze({ label, plants: freeze(plants) })]
    }),
  ),
)
export function brazilSource(name) {
  if (!Object.hasOwn(brazilDomains, name)) return
  return 'https://floradobrasil.jbrj.gov.br/FB' + brazilDomains[name][0]
}

export const plantKind = freeze(Object.fromEntries(speciesCatalog.map(({ name, kind }) => [name, kind])))
const collect = (field) => freeze([...new Set(speciesCatalog.flatMap((item) => item[field]))].sort())
export const speciesTags = collect('tags')
export const tagGroups = freeze({
  Plants: freeze([
    'tree',
    'shrub',
    'bush',
    'grass',
    'flower',
    'crop',
    'fern',
    'wildflower',
    'groundcover',
    'cutout',
    ...Object.keys(natureVariants).filter((k) => !isScenery(k)),
  ]),
  Regions: collect('regions'),
  Habitats: collect('habitats'),
  Types: freeze(
    [...new Set(speciesCatalog.filter((s) => s.isTree).map((s) => s.type.toLowerCase()))].sort(),
  ),
  Traits: collect('traits'),
  Bark: freeze(speciesTags.filter((t) => t.endsWith('-bark'))),
  Foliage: freeze(speciesTags.filter((t) => t.endsWith('-leaf'))),
})
const normalise = (value) =>
  value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[’']/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
const asTags = (input = []) => (Array.isArray(input) ? input : [input]).map(normalise).filter(Boolean)
const alphabetic = (a, b) => a.name.localeCompare(b.name, 'en')
const orders = {
  default: (a, b) => a.id - b.id,
  created: (a, b) => a.createdAt.localeCompare(b.createdAt) || alphabetic(a, b),
  'created-desc': (a, b) => b.createdAt.localeCompare(a.createdAt) || alphabetic(a, b),
  updated: (a, b) => a.updatedAt.localeCompare(b.updatedAt) || alphabetic(a, b),
  'updated-desc': (a, b) => b.updatedAt.localeCompare(a.updatedAt) || alphabetic(a, b),
  name: alphabetic,
  'name-desc': (a, b) => alphabetic(b, a),
  height: (a, b) => a.height - b.height || alphabetic(a, b),
  'height-desc': (a, b) => b.height - a.height || alphabetic(a, b),
  kind: (a, b) => a.kind.localeCompare(b.kind) || alphabetic(a, b),
  type: (a, b) => a.type.localeCompare(b.type, 'en') || alphabetic(a, b),
}
export const speciesSorts = freeze(Object.keys(orders))

// Catalogue records are immutable and shared by the plant, rock and asset
// lists. Only index records that are actually searched, once per session.
const searchIndex = new WeakMap()
function searchFields(item) {
  let fields = searchIndex.get(item)
  if (!fields) {
    const name = normalise(item.name)
    const latin = normalise(item.botanicalName)
    const alias = item.alias ? normalise(item.alias) : ''
    fields = { name, latin, alias }
    searchIndex.set(item, fields)
  }
  return fields
}

// Return metadata only. No meshes, textures or Three.js context are needed.
function searchRecords(records, query = {}) {
  if (typeof query === 'string' || Array.isArray(query)) query = { tags: query }
  const { kind, variant, tags, anyTags, excludeTags, sort = 'default', search = '' } = query
  if (!Object.hasOwn(orders, sort)) throw new RangeError('Unknown species order ' + sort)
  const required = asTags(tags),
    any = asTags(anyTags),
    excluded = asTags(excludeTags)
  const text = normalise(search)
  const assetType = kind && normalise(kind)
  // Search combinations of common names, scientific names and tags. Single
  // terms still support infixes, including unaccented and hyphenated names.
  const terms = text.split('-').filter(Boolean)
  function matchesText(item) {
    if (!text) return true
    const fields = searchFields(item)
    const { name, latin, alias } = fields
    if (
      name.includes(text) ||
      alias.includes(text) ||
      latin.includes(text) ||
      item.tags.some((tag) => tag.includes(text))
    )
      return true
    if (terms.length < 2) return false
    fields.words ??= [name, alias, latin, ...item.tags].join('-').split('-')
    return terms.every((term) => fields.words.some((word) => word.startsWith(term)))
  }
  const matches = records.filter((item) => {
    const has = (tag) => item.tags.includes(tag)
    return (
      (!kind || item.kind === assetType || (kind === 'bush' && item.kind === 'shrub')) &&
      (!variant || item.variants.includes(variant)) &&
      required.every(has) &&
      (!any.length || any.some(has)) &&
      !excluded.some(has) &&
      matchesText(item)
    )
  })
  return sort === 'default' ? matches : matches.sort(orders[sort])
}

// Compile a tag query once and draw independent, reproducible recipe seeds.
export function createSpeciesPicker(query = {}, seed = 0) {
  if (!Number.isSafeInteger(seed)) throw new TypeError('Expected an integer forest seed')
  const pool = findSpecies(query)
  if (!pool.length) throw new RangeError('No plant species match this query')
  const rng = random(seed)
  return () => {
    const item = pool[Math.floor(rng() * pool.length)]
    return {
      species: item.name,
      seed: Math.floor(rng() * 1000000),
      ...variantRecipe(item, query.variant),
    }
  }
}

export function variantRecipe(item, variant) {
  if (!variant || !item?.variants.includes(variant)) return {}
  return item.isTree ? { habit: variant } : { variant }
}

// Keep plant-only queries stable when scene assets are added.
export const assetCatalog = freeze(
  [...speciesCatalog, ...sceneryCatalog, ...rockCatalog].sort(orders.default),
)
export const assetKind = freeze(Object.fromEntries(assetCatalog.map((s) => [s.name, s.kind])))
export const assetVariants = freeze({ ...plantVariants, ...natureVariants, rock: rockVariants })
export const assetTags = freeze([...new Set(assetCatalog.flatMap((s) => s.tags))].sort())
export const assetTagGroups = freeze({
  Scenery: freeze(Object.keys(natureVariants).filter(isScenery)),
  Stone: freeze([
    'formation',
    'rock',
    'boulder',
    'stone',
    'pebble',
    'igneous',
    'metamorphic',
    'sedimentary',
  ]),
  ...tagGroups,
  Regions: freeze([...new Set(assetCatalog.flatMap((s) => s.regions))].sort()),
  Habitats: freeze([...new Set(assetCatalog.flatMap((s) => s.habitats))].sort()),
  Traits: freeze(
    [...new Set(assetCatalog.flatMap((s) => s.traits))]
      .filter((t) => !['igneous', 'metamorphic', 'sedimentary'].includes(t))
      .sort(),
  ),
})
export const findSpecies = (query) => searchRecords(speciesCatalog, query)
export const findRocks = (query) => searchRecords(rockCatalog, query)
export const findAssets = (query) => searchRecords(assetCatalog, query)

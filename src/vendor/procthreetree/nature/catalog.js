import { addCollections } from './collections.js'
import { colombiaNature } from '../plants/colombia.js'
import { thor } from '../plants/kutch.js'
import { countryNature } from '../plants/countries/index.js'

// Append-only. Distances in metres. A collection suggests scene uses, not a range map.
// The first two groups span 24 arid plants, the next two span 24 bamboo and tropicals.
export const natureGroups = {}
export const nature = {}
export const extraTrees = {}
export const natureKinds = {
  cactus: 'Cacti',
  succulent: 'Succulents',
  bamboo: 'Bamboo',
  tropical: 'Tropical foliage',
  fungus: 'Fungi',
  debris: 'Forest debris',
  moss: 'Mosses',
  aquatic: 'Aquatic plants',
  climber: 'Climbers',
  scrub: 'Scrub',
  herb: 'Herbaceous plants',
  plantation: 'Plantation crops',
  ornamental: 'Ornamentals',
  landscaping: 'Landscaping',
  carnivorous: 'Carnivorous plants',
  marine: 'Marine flora',
  berry: 'Berry plants',
  epiphyte: 'Epiphytes',
  marsh: 'Marsh and dune plants',
  liverwort: 'Liverworts',
  lichen: 'Lichens',
  shore: 'Shoreline debris',
  reef: 'Reef scenery',
}
export const isScenery = (kind) =>
  ['debris', 'fungus', 'landscaping', 'lichen', 'shore', 'reef'].includes(kind)
export const isRigid = (p) =>
  p.asset === 'rock' ||
  (p.asset === 'nature' &&
    (isScenery(nature[p.species].kind) ||
      ['moss', 'liverwort', 'cactus', 'succulent'].includes(nature[p.species].kind)))
const entries = []
let nextId = 428
export const newGroups = {}
// name, botanical or material description, form, height, base, accent,
// count, width, regions, traits, habitat, kind and optional tree type.
function group(key, label, defaultKind, regions, habitats, rows, groups = natureGroups) {
  groups[key] = { label, names: rows.map((r) => r[0]) }
  for (const [
    name,
    latin,
    form,
    height,
    leaf,
    tips,
    count,
    width,
    region = regions,
    traits = '',
    habitat = habitats,
    kind = defaultKind,
    treeType = 'Broadleaf',
  ] of rows) {
    const tree = kind === 'tree'
    const type = tree ? treeType : kind[0].toUpperCase() + kind.slice(1)
    const meta = {
      name,
      latin,
      kind,
      type,
      form,
      height,
      leaf: '#' + leaf,
      tips: '#' + tips,
      count,
      width,
      region,
      habitat,
      traits: (key.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase()) + ' ' + traits).trim(),
      id: nextId++,
      seed: 103029 + entries.length * 1237,
    }
    if (groups === newGroups) meta.collection = key
    entries.push(meta)
    nature[name] = meta
  }
}
// prettier-ignore
group('cacti','Cacti','cactus','north-america mexico usa','desert dry',[
 ['Saguaro','Carnegiea gigantea','saguaro',9.3,'518352','f9edce',4,.050,undefined,'columnar ribbed'],
 ['Organ Pipe Cactus','Stenocereus thurberi','pipe',4.9,'497958','efbdc3',10,.040],
 ['Golden Barrel Cactus','Echinocactus grusonii','barrel',.78,'609732','ffdc72',24,.53,'north-america mexico','barrel golden'],
 ['Fishhook Barrel','Ferocactus wislizeni','fishhook',1.1,'558067','f07536',17,.36],
 ['Prickly Pear','Opuntia ficus-indica','pear',2.1,'699853','c23a41',7,.155,'north-america mexico','paddle fruit'],
 ['Bunny Ears Cactus','Opuntia microdasys','ears',.52,'638838','ffefaa',4,.17,'north-america mexico','paddle'],
 ['Beavertail Cactus','Opuntia basilaris','beavertail',.43,'77958c','ed398d',6,.24],
 ['Peruvian Apple Cactus','Cereus repandus','cereus',5.5,'5a9182','cd5d5a',6,.036,'south-america','blue fruit'],
 ['Old Man Cactus','Cephalocereus senilis','wool',2.4,'70906c','eee5cf',3,.083,'north-america mexico','hairy'],
 ['Silver Torch','Cleistocactus strausii','torch',1.76,'87a48a','e92e49',9,.036,'south-america bolivia','white flowering','mountain dry'],
 ['Mammillaria Cushion','Mammillaria elongata','finger',.18,'92a348','f2be62',17,.084,'north-america mexico','clustered'],
 ['Easter Lily Cactus','Echinopsis oxygona','globose',.31,'56844b','ffbacb',13,.46,'south-america','flowering','dry grassland'],
])
// prettier-ignore
group('succulents','Succulents','succulent','north-america mexico','dry garden',[
 ['Century Plant','Agave americana','agave',1.79,'59857b','c4d689',31,.081,undefined,'rosette spiny'],
 ['Queen Victoria Agave','Agave victoriae-reginae','victoria',.38,'376739','e1ecce',62,.060,undefined,'rosette white'],
 ['Blue Agave','Agave tequilana','blueAgave',1.33,'68969b','adcfbb',46,.049],
 ['Aloe Vera','Aloe vera','aloe',.61,'60955d','ed8135',23,.099,'asia arabia','spiny flowering'],
 ['Zebra Haworthia','Haworthiopsis fasciata','zebra',.14,'305f41','edf4cf',35,.087,'africa south-africa','striped'],
 ['Mexican Snowball','Echeveria elegans','echeveria',.12,'96bbb0','de918d',53,.149],
 ['Hens and Chicks','Sempervivum tectorum','chicks',.11,'7ba04e','902d44',42,.098,'europe','clustered','alpine garden'],
 ['Black Rose Aeonium','Aeonium arboreum Zwartkop','aeonium',.68,'512239','9cb834',43,.083,'africa canary-islands','dark'],
 ['Jade Plant','Crassula ovata','jade',.83,'447b3f','b97645',6,.044,'africa south-africa','rounded'],
 ['Burro’s Tail','Sedum morganianum','sedum',.59,'76a895','bed4ad',7,.033,undefined,'trailing'],
 ['String of Pearls','Curio rowleyanus','pearls',.73,'6e9d43','bbd77a',9,.022,'africa south-africa','trailing'],
 ['Living Stones','Lithops aucampiae','lithops',.046,'927356','ffdf44',8,.32,'africa south-africa','mottled','desert dry'],
])
// prettier-ignore
group('bamboos','Bamboo groves','bamboo','asia china japan','woodland garden',[
 ['Moso Bamboo','Phyllostachys edulis','moso',18,'5b8034','bdd16d',7,.006,undefined,'tall green'],
 ['Black Bamboo','Phyllostachys nigra','black',7.5,'352937','88b34e',8,.008],
 ['Golden Bamboo','Phyllostachys aurea','golden',6,'cea53c','87a645',9,.01],
 ['Giant Bamboo','Dendrocalamus giganteus','giant',28,'477662','78a04b',5,.009,'asia myanmar','tall tropical','tropical rainforest'],
 ['Japanese Timber Bamboo','Phyllostachys bambusoides','timber',15,'367044','8cb84c',6,.007],
 ['Buddha Belly Bamboo','Bambusa ventricosa','belly',3.5,'6f9439','b3d04b',6,.021,'asia china','swollen'],
 ['Striped Bamboo','Bambusa vulgaris Vittata','striped',9.8,'d1a733','6a9d45',7,.011,'asia','variegated','tropical garden'],
 ['Fountain Bamboo','Fargesia nitida','fountain',2.8,'785044','6f9941',13,.006,'asia china','arching','mountain garden'],
])
// prettier-ignore
group('tropicals','Tropical foliage','tropical','south-america','tropical rainforest',[
 ['Banana','Musa acuminata','banana',4.2,'488a39','a6bf44',13,.13,'asia oceania','paddle'],
 ['Monstera','Monstera deliciosa','monstera',1.66,'286843','75a555',10,.225,'north-america mexico','split fenestrated'],
 ['Elephant Ear','Alocasia macrorrhizos','ear',2.8,'387438','97be59',8,.235,'asia oceania','heart-shaped'],
 ['Bird of Paradise','Strelitzia reginae','paradise',1.45,'407a62','ff891e',15,.079,'africa south-africa','flowering','subtropical garden'],
 ['Scarlet Bromeliad','Guzmania lingulata','bromeliad',.49,'478338','da2335',29,.071,undefined,'epiphyte red'],
 ['Silver Vase Bromeliad','Aechmea fasciata','vase',.62,'83a793','ee77a9',24,.108,'south-america brazil','epiphyte pink'],
 ['Flamingo Lily','Anthurium andraeanum','anthurium',.54,'225735','cc273a',11,.142,undefined,'flowering spathe'],
 ['White Caladium','Caladium bicolor','caladium',.51,'4c873d','e8efcf',16,.147,undefined,'variegated'],
 ['Croton','Codiaeum variegatum','croton',1.28,'386334','e96923',38,.059,'asia oceania','variegated'],
 ['Giant Water Taro','Colocasia gigantea','taro',2.32,'709a4d','bccf83',7,.254,'asia','wetland'],
 ['Split Leaf Philodendron','Thaumatophyllum bipinnatifidum','split',1.74,'306e3c','7eb260',12,.2],
 ['Prayer Plant','Maranta leuconeura','prayer',.32,'327142','afc96c',21,.114,'south-america brazil','striped'],
 ['Red Ti Plant','Cordyline fruticosa','ti',1.83,'823046','df6884',32,.073,'asia oceania','red'],
 ['Torch Ginger','Etlingera elatior','ginger',2.3,'437f49','ff4c6d',11,.066,'asia','flowering'],
 ['Screw Pine','Pandanus tectorius','pandanus',3.3,'497d38','b2bf62',69,.028,'oceania pacific','strap','tropical coastal'],
 ['Peace Lily','Spathiphyllum wallisii','peace',.48,'336536','fff9e7',19,.097,undefined,'flowering spathe'],
])
// prettier-ignore
group('fungi','Fungi','fungus','europe asia north-america','woodland forest',[
 ['Fly Agaric','Amanita muscaria','agaric',.19,'e2d3ae','c82f1c',4,.42,undefined,'spotted red'],
 ['Porcini','Boletus edulis','bolete',.18,'eadbb9','865130',3,.45],
 ['Golden Chanterelle','Cantharellus cibarius','chanterelle',.12,'e8ad46','e38b23',6,.39],
 ['Common Morel','Morchella esculenta','morel',.153,'e6d4b3','9a7648',5,.19],
 ['Oyster Mushroom','Pleurotus ostreatus','oyster',.22,'d7cbb5','928373',9,.38,undefined,'shelf'],
 ['Turkey Tail','Trametes versicolor','shelf',.17,'e1ceaa','7c513a',10,.49,undefined,'shelf banded'],
 ['Shaggy Ink Cap','Coprinus comatus','ink',.21,'e9dfc0','cbc1a7',6,.14,undefined,'white','meadow woodland'],
 ['Common Puffball','Lycoperdon perlatum','puff',.085,'ded6b4','b6a680',8,.36],
])
// prettier-ignore
group('deadwood','Deadwood and roots','debris','global','forest woodland',[
 ['Fallen Oak Log','Oak · broken ends','log',.59,'5c402b','bf935e',5,5.8,undefined,'fallen timber'],
 ['Hollow Log','Weathered hardwood','hollow',.66,'65533b','967348',3,4.4,undefined,'fallen hollow'],
 ['Mossy Fallen Timber','Decaying timber','mossLog',.5,'564836','76933e',7,5.1,undefined,'fallen moss'],
 ['Saw Cut Stump','Pine · exposed rings','stump',.72,'76503c','d4a568',8,.56,undefined,'stump cut'],
 ['Splintered Stump','Storm damage','shattered',1.1,'544638','be9765',11,.36,undefined,'broken'],
 ['Exposed Root Fan','Windthrow · roots','roots',1.25,'594233','967c5c',12,1.0,undefined,'uprooted'],
])
// prettier-ignore
group('litter','Forest floor','debris','global','forest woodland',[
 ['Oak Leaf Litter','Lobed leaves','oakLitter',.045,'765029','d5913a',43,4.2,undefined,'autumn fallen'],
 ['Maple Leaf Litter','Palmate leaves','mapleLitter',.046,'bc4824','e6a444',31,4.6,undefined,'autumn fallen'],
 ['Fallen Pine Needles','Needle duff','needles',.005,'6c492e','c38b45',172,5.4,undefined,'boreal fallen'],
 ['Scattered Twigs','Forked twigs','twigs',.06,'594335','9c7753',17,4.6,undefined,'fallen'],
 ['Pinecone Cluster','Open pine cones','cones',.153,'704529','ad7a42',3,.39,undefined,'boreal'],
 ['Acorn Scatter','Acorns and cups','acorns',.047,'9b602b','76543b',11,2.1],
 ['Eucalypt Bark Ribbons','Peeling bark','ribbons',.101,'974e34','dabe8a',16,3.1,'australia oceania','fallen'],
 ['Beech Nut Husks','Beech mast','husks',.052,'865029','bd9463',7,1.7],
])
// prettier-ignore
group('mosses','Moss carpets','moss','europe north-america','woodland wetland',[
 ['Cushion Moss','Leucobryum glaucum','cushion',.094,'49652a','98b947',21,2.18,undefined,'carpet'],
 ['Haircap Moss','Polytrichum commune','haircap',.13,'375721','a1b455',15,1.6,undefined,'carpet spores'],
])
// prettier-ignore
group('outbackTrees','Outback trees','tree','australia oceania','outback desert dry',[
 ['Mulga','Acacia aneura','lance',6.7,'667e55','b6ba69',19,.49,undefined,'evergreen silver'],
 ['Ghost Gum','Corymbia aparrerinja','lance',15,'557446','a7be65',14,.57,undefined,'evergreen white-bark'],
 ['Desert Oak','Allocasuarina decaisneana','needle',12,'566439','9eaa5e',23,.36,undefined,'drooping'],
 ['Red Mallee','Eucalyptus socialis','lance',4.8,'627c65','b5bf80',13,.71,undefined,'multi-stem'],
])
// prettier-ignore
group('outbackFlora','Outback understorey','scrub','australia oceania','outback desert dry',[
 ['Old Man Saltbush','Atriplex nummularia','saltbush',1.34,'819281','bbc5aa',23,.035,undefined,'silver'],
 ['Grass Tree','Xanthorrhoea preissii','grasstree',2.6,'566331','c4b98c',290,.005,'australia oceania western-australia','spike','outback dry woodland'],
 ['Sturt’s Desert Pea','Swainsona formosa','desertPea',.32,'5f843e','e51b2d',8,.058,undefined,'flowering red'],
 ['Emu Bush','Eremophila maculata','emu',1.05,'536b37','cb4356',18,.029,undefined,'flowering'],
])
// prettier-ignore
group('tundra','Arctic tundra','herb','north-america alaska canada europe asia','tundra alpine',[
 ['Arctic Willow','Salix arctica','arctic',.15,'5f7f37','cbbda1',9,.063],
 ['Cotton Grass','Eriophorum angustifolium','cottonGrass',.41,'657f39','f7f2df',17,.011,undefined,'white','tundra bog wetland'],
 ['Mountain Avens','Dryas octopetala','avens',.119,'44662d','fff7df',7,.081,undefined,'white flowering'],
 ['Black Crowberry','Empetrum nigrum','crowberry',.18,'446136','292239',12,.023,undefined,'berry'],
 ['Purple Saxifrage','Saxifraga oppositifolia','saxifrage',.067,'4e663b','cf579e',13,.058,undefined,'pink flowering'],
])
// prettier-ignore
group('orchards','Orchard trees','tree','asia europe','orchard temperate farmland',[
 ['Lemon Tree','Citrus × limon','citrus',4.3,'3a6826','f4d143',16,.59,'asia europe australia','fruit edible evergreen','orchard subtropical mediterranean'],
 ['Peach Tree','Prunus persica','apple',4.6,'547632','f58b60',14,.67,undefined,'fruit edible deciduous'],
 ['Pear Tree','Pyrus communis','apple',6.2,'486927','abc14d',18,.44,undefined,'fruit edible deciduous'],
 ['Avocado Tree','Persea americana','citrus',7.6,'386332','43552b',15,.53,'north-america mexico','fruit edible evergreen','orchard subtropical'],
 ['Almond Tree','Prunus dulcis','apple',5.1,'687f40','a6aa65',17,.58,undefined,'nut edible deciduous','orchard dry mediterranean'],
 ['Apricot Tree','Prunus armeniaca','apple',4.8,'42702c','f39a2f',15,.66,undefined,'fruit edible deciduous'],
 ['Sweet Cherry Tree','Prunus avium','apple',5.7,'457131','9e1523',17,.54,undefined,'fruit edible deciduous'],
])
// prettier-ignore
group('plantations','Plantation crops','plantation','asia','farmland cultivated tropical',[
 ['Arabica Coffee','Coffea arabica','coffee',2.08,'256035','b52025',14,.055,'africa ethiopia','berry'],
 ['Cocoa Tree','Theobroma cacao','cocoa',4.25,'386b32','cb7726',10,.064,'south-america','pod'],
 ['Tea Bush','Camellia sinensis','tea',1.27,'487437','bbce54',23,.046,'asia china india','hedge'],
 ['Upland Cotton','Gossypium hirsutum','cotton',1.24,'4e7634','f7f2dc',12,.091,'north-america mexico','white fibre'],
 ['Sugarcane','Saccharum officinarum','cane',3.1,'759837','caca76',9,.017,'oceania asia','tall'],
 ['Tobacco','Nicotiana tabacum','tobacco',1.85,'6c9037','f4b9b7',21,.095,'south-america','flowering'],
])
// prettier-ignore
group('weeds','Common weeds','herb','europe asia north-america','meadow pasture urban',[
 ['Dandelion','Taraxacum officinale','dandelion',.27,'558129','ffcf21',5,.059,undefined,'yellow flowering'],
 ['Spear Thistle','Cirsium vulgare','thistle',1.13,'54734b','b84599',5,.049,undefined,'purple spiny'],
 ['Stinging Nettle','Urtica dioica','nettle',.94,'46732d','a7ae56',6,.046,undefined,'serrated'],
 ['White Clover','Trifolium repens','clover',.145,'437638','fff2e4',15,.057,undefined,'white flowering'],
 ['Broad-leaved Dock','Rumex obtusifolius','dock',.93,'658340','99542e',5,.092,undefined,'seeded'],
 ['Field Bindweed','Convolvulus arvensis','bindweed',.38,'437534','fff1eb',6,.072,undefined,'vine white flowering'],
])
// prettier-ignore
group('ornamentals','Garden ornamentals','ornamental','europe asia','garden urban',[
 ['Garden Rose','Rosa × hybrida','rose',.91,'336a3b','c31d3e',7,.054,undefined,'red flowering'],
 ['Garden Tulip','Tulipa gesneriana','tulip',.44,'568559','ed3741',9,.043,undefined,'spring flowering'],
 ['English Lavender','Lavandula angustifolia','lavender',.56,'728469','8665bd',35,.013,'europe mediterranean','purple flowering'],
 ['Chinese Peony','Paeonia lactiflora','peony',.72,'366a38','f598b4',5,.052,'asia china','pink flowering'],
 ['Garden Dahlia','Dahlia pinnata','dahlia',.84,'3b703c','d84266',6,.049,'north-america mexico','flowering'],
 ['African Marigold','Tagetes erecta','marigold',.53,'4d7729','ff9724',12,.042,'north-america mexico','orange flowering'],
])
// prettier-ignore
group('landscaping','Clipped landscaping','landscaping','global','garden urban',[
 ['Spiral Topiary','Clipped yew','spiral',2.34,'21432b','628341',4,.21],
 ['Sculpted Box Hedge','Boxwood · rectangular','hedge',1.24,'33551b','88a743',7,1.22],
 ['Ornamental Ball','Clipped boxwood','ball',1.38,'285124','76a136',1,.354],
 ['Manicured Lawn','Striped turf patch','lawn',.063,'41712c','87ae4a',10,6.9],
])
// prettier-ignore
group('carnivores','Carnivorous plants','carnivorous','north-america usa','bog wetland',[
 ['Venus Flytrap','Dionaea muscipula','flytrap',.114,'79a42e','b32d31',10,.084,undefined,'trap'],
 ['Trumpet Pitcher Plant','Sarracenia flava','pitcher',.72,'a6b836','933733',11,.064,undefined,'pitcher'],
 ['Round-leaved Sundew','Drosera rotundifolia','sundew',.064,'81a638','be3437',16,.087,'north-america europe asia','red'],
])
// prettier-ignore
group('marine','Marine flora','marine','pacific','coastal underwater marine',[
 ['Giant Kelp','Macrocystis pyrifera','kelp',6.6,'786227','b29b35',8,.024,'pacific california','kelp'],
 ['Eelgrass','Zostera marina','eelgrass',.86,'54813e','a9b958',86,.009,'north-america europe asia','seagrass'],
 ['Sea Lettuce','Ulva lactuca','lettuce',.36,'569436','98bd46',16,.207,'global','seaweed'],
 ['Bladderwrack','Fucus vesiculosus','wrack',.48,'706828','a38637',9,.037,'europe north-america','seaweed'],
])
// prettier-ignore
group('aquatics','Ponds and wetlands','aquatic','europe asia','aquatic wetland pond',[
 ['White Water Lily','Nymphaea alba','lily',.14,'366737','fff4e0',7,.88,undefined,'floating flowering'],
 ['Sacred Lotus','Nelumbo nucifera','lotus',.79,'508560','ee91af',6,.31,'asia australia','pink flowering'],
 ['Common Duckweed','Lemna minor','duckweed',.002,'649437','bedc6a',107,.48,'global','floating'],
 ['Water Hyacinth','Pontederia crassipes','hyacinth',.31,'528441','b59beb',13,.106,'south-america','floating flowering'],
 ['Broadleaf Cattail','Typha latifolia','cattail',1.84,'697f36','683c23',11,.011,'north-america europe asia','marsh'],
 ['Common Bulrush','Schoenoplectus lacustris','bulrush',1.57,'58803e','aa7240',32,.007,undefined,'marsh'],
 ['Hornwort','Ceratophyllum demersum','hornwort',.59,'477f37','90bd58',9,.032,'global','submerged'],
 ['Water Lettuce','Pistia stratiotes','waterLettuce',.134,'73a243','bed875',23,.197,'global','floating tropical'],
])
// prettier-ignore
group('climbers','Vines and climbers','climber','asia','garden woodland',[
 ['English Ivy','Hedera helix','ivy',2.34,'275334','8aa866',8,.038,'europe asia','evergreen vine'],
 ['Japanese Wisteria','Wisteria floribunda','wisteria',3.2,'437735','a78acb',6,.028,'asia japan','purple flowering vine'],
 ['Grapevine','Vitis vinifera','grape',1.9,'558137','533867',6,.055,'europe asia australia','fruit vine','farmland garden'],
 ['Rainforest Liana','Entada gigas','liana',5.6,'35602b','946441',5,.025,'south-america','woody vine','tropical rainforest'],
 ['Golden Pothos','Epipremnum aureum','pothos',1.83,'538136','decd61',6,.05,'oceania','trailing vine','tropical rainforest garden'],
 ['Climbing Rose','Rosa banksiae','climbingRose',2.55,'335f33','f9dd88',6,.031,'asia china','yellow flowering vine'],
])

// The original formation thumbnails occupy IDs 563–567.
nextId = 568
addCollections((...args) => group(...args, newGroups))

// Standalone nature meshes in the later regional collections.
for (const item of [thor, ...colombiaNature, ...countryNature]) {
  entries.push(item)
  nature[item.name] = item
}

// New woody trees use the established growth, collar, fruit and collision pipeline.
// start, lift, bend, droop, forks, radius, blade length, bark family, colour, density and ridges
// prettier-ignore
const habits = {
 'Wollemi Pine':[.22,.15,.13,.52,7,.52,.341,'plate','6c4430',1.34,1.68],
 'Bunya Pine':[.39,.26,.11,.22,8,.66,.316,'plate','684f41',1.49,1.28],
 'Cedar of Lebanon':[.19,.24,.28,.136,8,.74,.281,'furrowed','5c4d41',1.21,1.76],
 'Australian Boab':[.51,.654,.54,.38,9,.791,.343,'fine','9b8267',1.31,.51],
 'Tasmanian Blue Gum':[.43,.68,.43,.63,8,.65,.237,'mottled','c9bba0',1.15,.67],
 'Horse Chestnut':[.19,.63,.39,.38,9,.62,.357,'furrowed','6b5646',1.42,1.36],
 'English Holly':[.065,.56,.43,.16,7,.202,.175,'fine','827e68',1.65,.56],
 'White Poplar':[.28,.78,.35,.26,8,.524,.196,'paper','d8d2bd',1.37,.82],
 'Mulga':[.115,.75,.5,.12,6,.19,.19,'furrowed','645042'],
 'Ghost Gum':[.36,.49,.68,.43,6,.47,.245,'mottled','e2ddcb'],
 'Desert Oak':[.28,.41,.29,.76,7,.31,.243,'furrowed','564339'],
 'Red Mallee':[.051,.77,.88,.31,7,.122,.2,'plate','897365'],
 'Lemon Tree':[.22,.44,.58,.24,8,.146,.211,'fine','796850'],
 'Peach Tree':[.19,.49,.71,.31,8,.163,.202,'plate','704c37'],
 'Pear Tree':[.25,.77,.39,.14,6,.19,.197,'furrowed','675348'],
 'Avocado Tree':[.24,.54,.51,.28,7,.239,.26,'plate','68594b'],
 'Almond Tree':[.22,.63,.79,.18,6,.159,.168,'furrowed','6c5748'],
 'Apricot Tree':[.16,.51,.63,.24,7,.183,.194,'plate','815b4d'],
 'Sweet Cherry Tree':[.26,.64,.53,.21,8,.174,.169,'fine','6a4434'],
}
for (const [name, values] of Object.entries(habits)) {
  const { seed, height, width: spread, count: branches, form: shape, leaf, tips } = nature[name]
  const [start, lift, bend, droop, forks, radius, leafSize, barkType, bark, density, ridges] = values
  extraTrees[name] = {
    seed,
    height,
    spread,
    branches,
    shape,
    leaf,
    tips,
    start,
    lift,
    bend,
    droop,
    forks,
    radius,
    leafSize,
    barkType,
    bark: '#' + bark,
    density: density ?? 1.18,
    ...(ridges ? { ridges } : {}),
  }
}
export const natureRows = entries
export const isNature = (species) => Object.hasOwn(nature, species) && nature[species].kind !== 'tree'
export const natureVariants = Object.fromEntries(
  Object.keys(natureKinds).map((kind) => [kind, Object.freeze(['natural', 'compact', 'spreading'])]),
)
export const naturePresets = Object.fromEntries(
  entries.filter((m) => !isScenery(m.kind)).map((m) => [m.name, extraTrees[m.name] ?? makePreset(m)]),
)
export const props = Object.fromEntries(
  entries.filter((m) => isScenery(m.kind)).map((m) => [m.name, makePreset(m)]),
)
function makePreset(m) {
  return {
    species: m.name,
    asset: 'nature',
    seed: m.seed,
    detail: 'balanced',
    resolution: 512,
    height: m.height,
    spread: 1,
    lean: 0,
    variation: 0.62,
    leaf: m.leaf,
    tips: m.tips,
    roughness:
      m.kind === 'shore' && !['drift', 'wrackline', 'barnacle'].includes(m.form)
        ? 0.35
        : ['aquatic', 'marine', 'succulent', 'epiphyte', 'berry'].includes(m.kind) || m.form === 'bubble'
          ? 0.49
          : 0.76,
    veins: 0.74,
    variant: 'natural',
  }
}
export const natureLimits = {
  height: [0.002, 40],
  spread: [0.25, 2.5],
  lean: [-0.5, 0.5],
  variation: [0, 1],
  roughness: [0.18, 1],
  veins: [0, 1],
  seed: [0, 999999],
}
export function natureRecipe(input, options) {
  const p = { ...(naturePresets[input.species] ?? props[input.species]) }
  for (const key of Object.keys(p)) {
    if (key === 'species' || key === 'asset' || input[key] === undefined) continue
    const value = input[key],
      range = natureLimits[key]
    if (range) {
      if (!Number.isFinite(value)) throw Error('Invalid ' + key)
      p[key] = Math.min(range[1], Math.max(range[0], key === 'seed' ? Math.round(value) : value))
    } else {
      const choices = key === 'variant' ? natureVariants[nature[p.species].kind] : options[key]
      if (
        choices ? !choices.includes(value) : typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)
      )
        throw Error('Invalid ' + key)
      p[key] = value
    }
  }
  return p
}

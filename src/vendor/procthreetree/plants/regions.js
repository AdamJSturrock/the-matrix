// Five species per palette, from canopy to ground. These are scene groupings,
// including clearings and margins. Keep the order stable for preset seeds.
export const regions = [
  ['northwest', 'Pacific Northwest'],
  ['hardwoods', 'Eastern US hardwoods'],
  ['nordic', 'Northern Europe'],
  ['alps', 'European Alps'],
  ['iberia', 'Iberian scrub'],
  ['honshu', 'Honshu woodland'],
  ['boxGum', 'Australian box–gum'],
  ['highveld', 'South African Highveld'],
  ['cerrado', 'Brazilian Cerrado'],
  ['chaparral', 'California foothills'],
]
// prettier-ignore
export const regionRows = [
  ['Sitka Spruce','Picea sitchensis','Conifer','north-america usa canada alaska','coastal rainforest temperate','evergreen tall spire'],
  ['Western Hemlock','Tsuga heterophylla','Conifer','north-america usa canada','coastal rainforest mountain','evergreen drooping shade'],
  ['Salal','Gaultheria shallon','Shrub','north-america usa canada','coastal rainforest woodland','evergreen flowering pink shade'],
  ['California Oatgrass','Danthonia californica','Grass','north-america usa canada','prairie coastal grassland','tufted perennial'],
  ['Common Camas','Camassia quamash','Flower','north-america usa canada','prairie wetland meadow','blue spring perennial'],

  ['White Oak','Quercus alba','Broadleaf','north-america usa canada','temperate forest woodland','deciduous spreading lobed'],
  ['Shagbark Hickory','Carya ovata','Broadleaf','north-america usa canada','temperate forest woodland','deciduous compound peeling'],
  ['Mountain Laurel','Kalmia latifolia','Shrub','north-america usa','mountain woodland forest','evergreen flowering pink'],
  ['Bottlebrush Grass','Elymus hystrix','Grass','north-america usa canada','forest woodland meadow','shade perennial upright'],
  ['Woodland Sunflower','Helianthus divaricatus','Flower','north-america usa canada','woodland dry meadow','yellow perennial'],

  ['European Aspen','Populus tremula','Broadleaf','europe sweden finland asia','boreal woodland temperate','deciduous rounded'],
  ['Downy Birch','Betula pubescens','Broadleaf','europe norway sweden finland','boreal bog wetland','deciduous white-bark'],
  ['Lingonberry','Vaccinium vitis-idaea','Shrub','europe sweden finland asia north-america','boreal heathland forest','evergreen low white flowering'],
  ['Wavy Hair-grass','Avenella flexuosa','Grass','europe sweden norway','boreal heathland woodland','tufted fine perennial'],
  ['Wood Anemone','Anemone nemorosa','Flower','europe sweden finland uk','temperate woodland forest','white spring shade perennial'],

  ['European Silver Fir','Abies alba','Conifer','europe switzerland france austria','montane mountain forest','evergreen tall tiered'],
  ['Sycamore Maple','Acer pseudoplatanus','Broadleaf','europe switzerland italy austria','montane woodland mountain','deciduous lobed rounded'],
  ['Alpine Rose','Rhododendron ferrugineum','Shrub','europe switzerland italy austria','alpine mountain heathland','evergreen flowering pink'],
  ['Alpine Timothy','Phleum alpinum','Grass','europe switzerland austria asia north-america','alpine mountain meadow','purple tufted perennial'],
  ['Alpine Aster','Aster alpinus','Flower','europe switzerland italy asia','alpine mountain meadow','purple low perennial'],

  ['Holm Oak','Quercus ilex','Broadleaf','europe spain portugal africa','mediterranean dry woodland','evergreen rounded spreading'],
  ['Aleppo Pine','Pinus halepensis','Conifer','europe spain italy africa asia','mediterranean coastal dry','evergreen irregular'],
  ['Gum Rockrose','Cistus ladanifer','Shrub','europe spain portugal africa','mediterranean dry scrub','evergreen flowering white'],
  ['Sheep Fescue','Festuca ovina','Grass','europe spain uk asia','grassland dry mountain','tufted fine perennial'],
  ['Long-headed Poppy','Papaver dubium','Flower','europe spain portugal asia','meadow grassland dry','red annual'],

  ['Japanese Cedar','Cryptomeria japonica','Conifer','asia japan','montane forest temperate','evergreen spire tall'],
  ['Japanese Beech','Fagus crenata','Broadleaf','asia japan','montane forest woodland','deciduous spreading'],
  ['Panicle Hydrangea','Hydrangea paniculata','Shrub','asia japan china','woodland mountain garden','deciduous flowering white'],
  ['Amur Silvergrass','Miscanthus sacchariflorus','Grass','asia japan korea china','floodplain riparian wetland','silver spreading tall perennial'],
  ['Blood Iris','Iris sanguinea','Flower','asia japan korea china','meadow wetland riparian','violet perennial'],

  ['Yellow Box','Eucalyptus melliodora','Broadleaf','australia oceania','woodland grassland temperate','evergreen arching narrow-leaved'],
  ['Blakely’s Red Gum','Eucalyptus blakelyi','Broadleaf','australia oceania','woodland grassland dry','evergreen spreading mottled'],
  ['Sweet Bursaria','Bursaria spinosa','Shrub','australia oceania','woodland scrub grassland','spiny flowering white'],
  ['Silky Browntop','Eulalia aurea','Grass','australia oceania asia','woodland savanna grassland','tufted golden perennial'],
  ['Hoary Sunray','Leucochrysum albicans','Flower','australia oceania','woodland grassland meadow','white perennial silver'],

  ['Sweet Thorn','Vachellia karroo','Broadleaf','africa south-africa botswana','grassland savanna dry','spiny spreading compound'],
  ['White Karee','Searsia pendulina','Broadleaf','africa south-africa namibia','riparian dry woodland','evergreen weeping compound'],
  ['Blue Guarri','Euclea crispa','Shrub','africa south-africa zimbabwe','savanna scrub woodland','evergreen rounded blue-green'],
  ['Bristle-leaved Redtop','Melinis nerviglumis','Grass','africa south-africa','grassland mountain savanna','pink tufted perennial'],
  ['Krebs Gazania','Gazania krebsiana','Flower','africa south-africa','grassland dry savanna','orange low perennial'],

  ['Yellow Ipê','Handroanthus ochraceus','Flowering','south-america brazil bolivia','cerrado savanna woodland','deciduous flowering yellow'],
  ['Pau-terra','Qualea grandiflora','Broadleaf','south-america brazil','cerrado savanna woodland','deciduous spreading'],
  ['Cerrado Powder Puff','Calliandra dysantha','Shrub','south-america brazil','cerrado savanna scrub','flowering red compound'],
  ['Spear Beardgrass','Trachypogon spicatus','Grass','south-america brazil africa','cerrado grassland savanna','tufted perennial tall'],
  ['Sulphur Cosmos','Cosmos sulphureus','Flower','south-america brazil mexico central-america','meadow grassland garden','orange annual'],

  ['Valley Oak','Quercus lobata','Broadleaf','north-america usa california','savanna woodland floodplain','deciduous lobed spreading'],
  ['Gray Pine','Pinus sabiniana','Conifer','north-america usa california','chaparral woodland dry','evergreen irregular silver'],
  ['Chamise','Adenostoma fasciculatum','Shrub','north-america usa california mexico','chaparral dry scrub','evergreen flowering white'],
  ['Purple Needlegrass','Nassella pulchra','Grass','north-america usa california','prairie grassland woodland','tufted purple perennial'],
  ['Tidy Tips','Layia platyglossa','Flower','north-america usa california','grassland meadow coastal','yellow white annual'],
]

// Widths define the envelope at five
// heights. Shorter leaders leave more of the outline to the lateral limbs.
export function crown(stem, widths, arch, forkLift, spire = false, tiers = 0) {
  return { stem, widths, arch, forkLift, spire, ...(tiers ? { tiers } : {}) }
}
// prettier-ignore
export const regionCrowns = {
 'Sitka Spruce': crown(1,[.89,.96,.66,.35,.052],-.21,1.14,true),
 'Western Hemlock': crown(.99,[1,.84,.58,.38,.08],-.25,1.05,true),
 'White Oak': crown(.69,[.94,1,.93,.76,.36],.13,.61),
 'Shagbark Hickory': crown(.83,[.73,.94,1,.71,.21],.14,.92),
 'European Aspen': crown(.89,[.62,.9,.95,.69,.22],.09,1.17),
 'Downy Birch': crown(.86,[.88,.99,.78,.57,.21],.09,.79),
 'European Silver Fir': crown(1,[.95,.96,.76,.59,.26],-.09,1.28,true),
 'Sycamore Maple': crown(.72,[.81,1,.91,.68,.32],.07,.86),
 'Holm Oak': crown(.64,[.87,1,.95,.77,.45],.13,.66),
 'Aleppo Pine': crown(.77,[.92,.71,1,.76,.29],-.11,1.25),
 'Japanese Cedar': crown(1,[.99,.82,.56,.32,.045],-.08,1.35,true),
 'Japanese Beech': crown(.75,[.85,1,.94,.77,.3],.09,.82),
 'Yellow Box': crown(.74,[.79,.88,1,.74,.39],.19,.64),
 'Blakely’s Red Gum': crown(.68,[.89,1,.88,.72,.46],.15,.53),
 'Sweet Thorn': crown(.57,[.75,1,.96,.77,.48],.22,.42),
 'White Karee': crown(.61,[.9,1,.94,.74,.32],.25,.38),
 'Yellow Ipê': crown(.72,[.73,.92,1,.72,.29],.14,.91),
 'Pau-terra': crown(.68,[.88,.97,.9,.57,.34],.07,.63),
 'Valley Oak': crown(.6,[1,.96,.83,.76,.41],.23,.44),
 'Gray Pine': crown(.85,[.74,1,.78,.61,.25],-.18,1.04),
}

// Separate architecture, leaf and bark parameters so edits still flow
// through the shared tree generator, growth model and mesh simplifier.
export function tree(
  seed,
  [height, radius, start, spread, lift, branches, forks, bend, twist, droop],
  [shape, leafSize, density, leaf, tips],
  [barkType, bark, ridges, barkScale, lichen],
) {
  return {
    seed,
    height,
    radius,
    start,
    spread,
    lift,
    branches,
    forks,
    bend,
    twist,
    droop,
    shape,
    leafSize,
    density,
    leaf,
    tips,
    barkType,
    bark,
    ridges,
    barkScale,
    lichen,
  }
}
// prettier-ignore
export const regionTrees = {
 'Sitka Spruce':tree(81512,[29,.68,.115,.226,.31,52,7,.082,.17,.19],['needle',.182,1.12,'#285342','#7aa68a'],['plate','#6b5549',1.42,.94,.25]),
 'Western Hemlock':tree(81519,[25,.53,.096,.26,.34,45,8,.17,.25,.37],['needle',.168,1.21,'#2b5434','#88af61'],['furrowed','#614c3e',1.58,.82,.3]),
 'White Oak':tree(81535,[21,.72,.25,.59,.64,17,9,.27,.68,.22],['oak',.201,1.32,'#4d6f2f','#a4ba55'],['plate','#8e887a',1.31,1.09,.32]),
 'Shagbark Hickory':tree(81548,[24,.48,.37,.365,.81,19,8,.21,.46,.23],['compound',.34,1.16,'#41632a','#a4c052'],['plate','#776a59',1.96,1.68,.15]),
 'European Aspen':tree(81567,[18,.36,.31,.29,.84,21,7,.22,.28,.15],['round',.17,1.22,'#5d8036','#c4cd6c'],['fine','#a19f83',.86,.85,.18]),
 'Downy Birch':tree(81576,[14,.245,.23,.338,.73,18,8,.44,.49,.42],['oval',.148,1.3,'#52752e','#b5c655'],['paper','#d4cec2',.75,.97,.12]),
 'European Silver Fir':tree(81582,[28,.57,.17,.232,.39,50,7,.065,.19,.095],['needle',.202,1.05,'#234a3a','#81ab84'],['plate','#868173',1.13,1.21,.28]),
 'Sycamore Maple':tree(81596,[19,.57,.25,.495,.7,19,8,.31,.52,.26],['maple',.21,1.32,'#456d34','#b1c55c'],['mottled','#998a75',1.25,.82,.46]),
 'Holm Oak':tree(81611,[11,.5,.19,.61,.59,17,9,.42,.65,.19],['oval',.149,1.5,'#304e2d','#82954c'],['furrowed','#554e47',1.75,.9,.23]),
 'Aleppo Pine':tree(81623,[15,.41,.375,.43,.55,16,7,.61,.72,.23],['pine',.235,1.09,'#466526','#a5b853'],['plate','#855641',1.59,1.11,.14]),
 'Japanese Cedar':tree(81631,[27,.56,.13,.194,.43,49,7,.071,.13,.11],['scale',.213,1.24,'#244731','#608449'],['furrowed','#7b4c39',1.8,1.18,.2]),
 'Japanese Beech':tree(81640,[20,.51,.26,.479,.68,18,9,.29,.53,.31],['oval',.187,1.29,'#43722b','#b3c565'],['fine','#99938a',.69,1.25,.32]),
 'Yellow Box':tree(81654,[19,.53,.28,.516,.73,15,8,.47,.7,.46],['lance',.245,1.22,'#536e54','#a9b56f'],['furrowed','#897156',1.39,1.18,.14]),
 'Blakely’s Red Gum':tree(81669,[17,.61,.243,.57,.61,13,8,.59,.81,.62],['lance',.274,1.15,'#425f46','#98ac72'],['mottled','#b9aa97',.78,.83,.093]),
 'Sweet Thorn':tree(81678,[7.9,.344,.175,.73,.54,14,8,.49,.71,.18],['compound',.304,1.05,'#557230','#bec947'],['furrowed','#493c32',1.65,.83,.18]),
 'White Karee':tree(81681,[8.8,.315,.23,.61,.66,15,9,.4,.64,.76],['compound',.313,1.29,'#507846','#b8c66c'],['furrowed','#655644',1.29,.89,.13]),
 'Yellow Ipê':tree(81698,[9.7,.364,.32,.48,.71,14,7,.46,.54,.21],['bloom',.324,1.25,'#4a672c','#ffc716'],['furrowed','#64503c',1.63,.97,.13]),
 'Pau-terra':tree(81703,[9.2,.384,.24,.437,.68,13,7,.52,.66,.25],['oval',.256,1.16,'#66763a','#c9bc6b'],['plate','#635045',1.84,1.22,.26]),
 'Valley Oak':tree(81714,[19,.81,.185,.74,.57,16,9,.45,.89,.48],['oak',.175,1.25,'#536b2e','#a3b450'],['furrowed','#726253',1.81,1.52,.33]),
 'Gray Pine':tree(81728,[16,.47,.32,.384,.63,14,7,.52,.66,.44],['pine',.307,.99,'#5e775b','#b9bd83'],['plate','#604938',1.73,1.29,.12]),
}

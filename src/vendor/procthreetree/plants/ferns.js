// Heights are in metres. Spread and pinna length are fractions of height.
// The last columns control the crown, bare stipe and divisions of the frond.
// prettier-ignore
const profiles = [
  // Single rows of pinnae
  ['Western Sword Fern','Polystichum munitum','north-america usa canada pacific-northwest','temperate rainforest woodland','evergreen sword','sword',.93,1.12,'#315f28','#91b646',21,.18,33,.098],
  ['Boston Fern','Nephrolepis exaltata','north-america south-america caribbean','tropical rainforest garden','arching evergreen','boston',.54,1.36,'#54902b','#b4db58',31,.09,30,.089],
  ['Ostrich Fern','Matteuccia struthiopteris','north-america europe asia','temperate wetland woodland','vase deciduous','ostrich',1.25,.72,'#549632','#afdb61',16,.12,30,.126],
  ['Deer Fern','Blechnum spicant','europe north-america pacific-northwest','temperate woodland rainforest','evergreen fertile-fronds','deer',.51,1.09,'#325f2a','#8eae47',23,.15,27,.069],
  // Fine, coloured and fan-shaped foliage
  ['Delta Maidenhair','Adiantum raddianum','south-america central-america','rainforest tropical garden','maidenhair fan-shaped','delta',.41,1.03,'#589535','#b0d954',14,.28,7,.218],
  ['Northern Maidenhair','Adiantum pedatum','north-america great-lakes','temperate woodland','maidenhair fan-shaped deciduous','pedatum',.56,.97,'#679d38','#b6d363',9,.55,6,.31],
  ['Japanese Painted Fern','Athyrium niponicum','asia japan china korea','temperate woodland garden','silver burgundy deciduous','painted',.45,1.17,'#638175','#d4dfcc',13,.23,13,.171],
  ['Autumn Fern','Dryopteris erythrosora','asia japan china korea','temperate woodland garden','copper evergreen','copper',.69,1.07,'#365f2c','#de7b37',14,.25,13,.182],
  // Repeatedly divided foliage
  ['Lady Fern','Athyrium filix-femina','europe asia north-america','temperate woodland wetland','lacy deciduous','lady',.86,1.04,'#528333','#afd652',13,.2,18,.166],
  ['Bracken','Pteridium aquilinum','europe asia north-america','heathland woodland temperate','triangular deciduous','bracken',1.13,1.09,'#597c2c','#9ebb45',6,.47,8,.346],
  ['Leatherleaf Fern','Rumohra adiantiformis','australia africa south-america new-zealand','rainforest woodland garden','triangular evergreen glossy','leather',.63,1.02,'#205432','#6c9a44',11,.32,11,.214],
  ['Royal Fern','Osmunda regalis','europe asia africa','wetland woodland riverbank','fertile-fronds deciduous','royal',1.39,1.02,'#518032','#aeba58',10,.29,8,.227],
  // Undivided and deeply lobed blades
  ['Bird’s Nest Fern','Asplenium nidus','asia oceania australia','rainforest tropical','epiphyte strap evergreen','nest',.87,1.15,'#518b2a','#b9d94b',24,.044,0,.122],
  ['Hart’s Tongue Fern','Asplenium scolopendrium','europe asia','woodland temperate limestone','strap evergreen','tongue',.44,1.03,'#327528','#90bd36',19,.19,0,.09],
  ['Blue Star Fern','Phlebodium aureum','south-america north-america caribbean','rainforest tropical','epiphyte blue lobed','blue',.58,1.16,'#497f75','#9ebc9d',14,.34,5,.198],
  ['Kangaroo Paw Fern','Microsorum diversifolium','australia new-zealand oceania','rainforest temperate woodland','epiphyte lobed glossy','paw',.37,1.14,'#306732','#8ab645',18,.35,3,.16],
]
export const fernRows = profiles.map(([name, latin, regions, habitats, traits]) => [
  name,
  latin,
  'Fern',
  regions,
  habitats,
  'understorey shade ' + traits,
])
export const fernCover = Object.fromEntries(
  profiles.map(([name, , , , , form, height, spread, leaf, tips, count, stipe, pairs, width]) => [
    name,
    { form, height, spread, leaf, tips, count, stipe, pairs, width },
  ]),
)

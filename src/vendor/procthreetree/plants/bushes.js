import { shrub, simple, pinnate, spray } from './profiles.js'

// Catalogue, habit, leaf and reproductive structures travel together. The
// last two columns are fruit count and fruiting nodes on each fertile twig.
const au = 'australia oceania',
  us = 'north-america usa',
  ca = us + ' california'
const bushRows = [],
  bushes = {},
  bushLeaves = {}
export { bushRows, bushes, bushLeaves }
function bush(
  name,
  latin,
  regions,
  habitat,
  traits,
  architecture,
  height,
  spread,
  lift,
  stems,
  forks,
  size,
  blade,
  leaf,
  tips,
  wood,
  barkType,
  bloom,
  berries,
  nodes = 1,
) {
  bushRows.push([name, latin, 'Shrub', regions, habitat, traits + ' ' + architecture])
  const shape = bloom ? 'bloom' : blade.tuft ? 'needle' : blade.form === 'lance' ? 'lance' : 'oval'
  bushes[name] = {
    ...shrub(height, spread, stems, size, '#' + leaf, '#' + tips, shape, bloom, lift),
    architecture,
    forks,
    bark: '#' + wood,
    barkType,
    berries,
    nodes,
    start: architecture === 'vase' ? 0.25 : architecture === 'columnar' ? 0.045 : 0.095,
  }
  bushLeaves[name] = blade
}

// Australian scrub
// prettier-ignore
bush('Silky Emu Bush','Eremophila nivea',au,'arid scrub','evergreen flowering purple silver','vase',1.68,.54,.76,15,5,.261,simple(.085,'lance',6,0,.09),'9ca495','aa84e7','827164','fibrous','trumpets')
// prettier-ignore
bush('Native Fuchsia','Correa reflexa',au,'heathland woodland','evergreen flowering red','fountain',1.25,.61,.53,13,6,.295,simple(.31,'ovate',7),'465633','c04440','6b5845','fine','bells')
// prettier-ignore
bush('White Correa','Correa alba',au,'coastal dunes','evergreen flowering white hedge','cushion',1.18,.71,.48,21,7,.224,simple(.402,'round',5),'74836f','ffffeb','706254','lenticel','single')
// prettier-ignore
bush('Grey Spider Flower','Grevillea buxifolia',au,'heathland scrub','evergreen flowering grey','layered',1.42,.64,.72,17,5,.213,simple(.219,'ellipse',7,0,.045),'4f623c','c5b7af','655b51','scaly','rays')
// prettier-ignore
bush('Heath Banksia','Banksia ericifolia',au,'coastal heathland','evergreen flowering orange','columnar',3.4,.53,.9,13,7,.197,simple(.068,'notched',4),'314f2d','dc7524','574637','cork','cylinder')
// prettier-ignore
bush('Spiny Saltbush','Rhagodia spinescens',au,'arid saline scrub','evergreen silver spreading','layered',.93,.77,.36,18,6,.253,simple(.363,'ovate',5),'869386','bfc6ae','82725f','shaggy')
// prettier-ignore
bush('Showy Honey Myrtle','Melaleuca nesophila',au,'coastal sandy scrub','evergreen flowering pink','vase',2.68,.67,.71,16,6,.183,simple(.225,'obovate',6),'556b51','e08cbd','8d7864','paper','sphere')
// prettier-ignore
bush('Scarlet Honey Myrtle','Melaleuca fulgens',au,'rocky heathland','evergreen flowering scarlet','fountain',1.84,.54,.67,14,5,.255,simple(.061,'lance',4,0,.08),'607961','ee5130','806454','paper','cylinder')

// Garden and hedge
// prettier-ignore
bush('Sweet Mock Orange','Philadelphus coronarius','europe asia','garden woodland','deciduous flowering white fragrant','fountain',2.74,.62,.69,14,6,.284,simple(.28,'ovate',6,11),'497333','fffbea','765442','scroll','single')
// prettier-ignore
bush('Cape Jasmine','Gardenia jasminoides','asia china japan','garden subtropical','evergreen flowering white fragrant','cushion',1.32,.63,.58,15,5,.39,simple(.236,'ellipse',11),'1b4525','fff8db','80765f','smooth','single')
// prettier-ignore
bush('Japanese Holly','Ilex crenata','asia japan korea','garden woodland','evergreen hedge black berries','columnar',2.01,.42,.85,23,7,.158,simple(.26,'obovate',5,9),'27482a','262333','6e6455','fine','berries',2,2)
// prettier-ignore
bush('Japanese Skimmia','Skimmia japonica','asia japan','woodland garden shade','evergreen red berries','cushion',1.06,.72,.59,17,5,.377,simple(.179,'lance',10,0,.03),'254027','d62c25','675846','smooth','berries',9)
// prettier-ignore
bush('Glossy Abelia','Abelia × grandiflora','garden','garden temperate','flowering pink hedge','fountain',1.67,.68,.46,14,7,.198,simple(.27,'ovate',6,8),'3e5830','f6e3e9','884739','lenticel','trumpets')
// prettier-ignore
bush('Common Lilac','Syringa vulgaris','europe','woodland garden','deciduous fragrant flowering purple','vase',3.27,.45,.87,12,6,.327,simple(.375,'cordate',8),'436438','b48dd8','71685e','furrowed','panicle')
// prettier-ignore
bush('Japanese Camellia','Camellia japonica','asia japan china korea','garden woodland','evergreen flowering pink','columnar',2.64,.58,.83,17,6,.311,simple(.247,'ellipse',9,22),'17412a','e55169','786856','smooth','single')
// prettier-ignore
bush('Japanese Barberry','Berberis thunbergii','asia japan','garden woodland','deciduous hedge red berries thorny','fountain',1.39,.59,.56,22,5,.224,simple(.258,'obovate',4),'763845','ed4433','704b39','scaly','berries',2,3)

// Woodland margins
// prettier-ignore
bush('Common Snowberry','Symphoricarpos albus',us+' canada','woodland riparian','deciduous white berries','fountain',1.63,.58,.59,17,6,.242,simple(.36,'ellipse',6),'496144','fffdf5','77604a','fine','berries',5,2)
// prettier-ignore
bush('Red Elderberry','Sambucus racemosa','europe asia north-america','forest montane','deciduous red berries','vase',3.22,.71,.77,11,5,.393,pinnate(.39,3),'4e7237','d93620','786d58','lenticel','berries',15)
// prettier-ignore
bush('Arrowwood Viburnum','Viburnum dentatum',us,'woodland wetland','deciduous flowering white','vase',2.81,.62,.79,19,6,.321,simple(.396,'ovate',8,12),'34612e','fffceb','695c50','lenticel','flat')
// prettier-ignore
bush('Northern Spicebush','Lindera benzoin',us+' canada','riparian woodland','deciduous fragrant red berries','layered',2.38,.61,.66,12,5,.352,simple(.21,'obovate',9,0,.052),'527537','bf2927','725942','smooth','berries',1,3)
// prettier-ignore
bush('Northern Bayberry','Morella pensylvanica',us+' canada','coastal dunes','fragrant grey berries hedge','cushion',1.91,.65,.55,21,6,.251,simple(.195,'obovate',7,6),'435935','afb9bc','766f65','fine','berries',6,3)
// prettier-ignore
bush('Red Flowering Currant','Ribes sanguineum',ca+' canada','woodland coastal','deciduous flowering pink','vase',2.19,.6,.8,16,6,.268,{width:.43,lobes:5,teeth:12,ribs:5},'467436','cf426d','844735','scroll','pendant')
// prettier-ignore
bush('New Jersey Tea','Ceanothus americanus',us,'prairie woodland','deciduous flowering white','cushion',.96,.66,.51,18,5,.298,simple(.31,'ovate',5,15),'3f642f','fffde8','756344','fine','panicle')
// prettier-ignore
bush('Common Ninebark','Physocarpus opulifolius',us+' canada','woodland streams','deciduous flowering white arching','fountain',2.4,.7,.63,16,6,.309,{width:.376,lobes:3,teeth:16,ribs:6},'5f3541','ffe8df','755039','scroll','globe')

// Arid scrub
// prettier-ignore
bush('Arizona Rosewood','Vauquelinia californica',us+' mexico','desert rocky','evergreen flowering white','vase',3.3,.48,.79,13,6,.243,simple(.152,'lance',9,14),'44562d','fffae5','7d5742','plate','flat')
// prettier-ignore
bush('California Buckwheat','Eriogonum fasciculatum',ca,'chaparral desert','evergreen flowering cream','layered',.78,.76,.48,19,5,.188,simple(.106,'lance',4,0,.084),'706f45','e9c9b6','805b43','shaggy','flat')
// prettier-ignore
bush('Texas Sage','Leucophyllum frutescens',us+' mexico','arid desert','evergreen silver flowering purple','cushion',1.48,.66,.62,20,6,.208,simple(.28,'obovate',5),'929f8f','b664ba','897c6f','scaly','trumpets')
// prettier-ignore
bush('Apache Plume','Fallugia paradoxa',us+' mexico','arid rocky','flowering pink','fountain',1.64,.63,.76,16,6,.15,{width:.296,lobes:5,ribs:4},'58633b','f1c1cb','96745a','fibrous','rays')
// prettier-ignore
bush('Rubber Rabbitbrush','Ericameria nauseosa',us,'steppe desert','silver flowering yellow','vase',1.24,.67,.77,22,5,.306,simple(.042,'lance',4,0,.135),'85937c','e7ae24','76644b','fine','flat')
// prettier-ignore
bush('Black Sage','Salvia mellifera',ca+' mexico','chaparral coastal','fragrant flowering lavender','fountain',1.45,.72,.6,15,5,.276,simple(.142,'lance',13,21),'475635','d1cff2','695345','furrowed','rings')
// prettier-ignore
bush('Coyote Brush','Baccharis pilularis',ca,'coastal chaparral','evergreen hedge spreading','layered',1.13,.8,.49,21,6,.163,simple(.287,'obovate',5,5),'526037','bbbe79','715f44','shaggy')
// prettier-ignore
bush('California Flannelbush','Fremontodendron californicum',ca,'chaparral rocky','evergreen flowering yellow','vase',3.84,.58,.85,11,7,.254,{width:.394,lobes:3,ribs:5},'575f35','ffb415','84634b','furrowed','single')

// Dwarf and trailing shrubs
// prettier-ignore
bush('Bearberry','Arctostaphylos uva-ursi','europe asia north-america','alpine rocky groundcover','evergreen low red berries','prostrate',.27,.8,.22,16,5,.345,simple(.296,'obovate',6),'2e542b','d73524','a14a2d','smooth','berries',4)
// prettier-ignore
bush('Eastern Wintergreen','Gaultheria procumbens',us+' canada','forest shade groundcover','evergreen low red berries','prostrate',.19,.63,.35,12,4,.397,simple(.31,'ellipse',8,10),'285c33','ef2921','874930','fine','berries',1,2)
// prettier-ignore
bush('Bilberry','Vaccinium myrtillus','europe asia','heathland forest','deciduous edible low blue berries','cushion',.49,.74,.62,18,6,.259,simple(.32,'ovate',6,16),'46732f','394767','617543','smooth','berries',1,2)
// prettier-ignore
bush('Dwarf Stone Pine','Pinus pumila','asia japan russia','alpine montane','evergreen conifer low','layered',1.4,.77,.44,14,6,.395,spray(.39,11,.53,5),'37684c','90a167','624839','plate')
// prettier-ignore
bush('Creeping Juniper','Juniperus horizontalis',us+' canada','coastal rocky groundcover','evergreen conifer blue','prostrate',.39,.8,.19,19,6,.363,spray(.247,9,.49,2),'426159','88a89a','855d44','fibrous')
// prettier-ignore
bush('Winter Heath','Erica carnea','europe','alpine heathland groundcover','evergreen flowering pink low','cushion',.32,.78,.44,23,5,.299,simple(.128,'lance',4),'5d7534','f465a6','79503e','fine','bells')
// prettier-ignore
bush('Bog Rosemary','Andromeda polifolia','europe asia north-america','bog wetland','evergreen flowering pink low','columnar',.43,.72,.8,18,5,.357,simple(.083,'lance',7,0,.097),'587265','ffe0ea','96584c','smooth','bells')
// prettier-ignore
bush('Bearberry Cotoneaster','Cotoneaster dammeri','asia china','garden groundcover','evergreen red berries trailing','prostrate',.31,.74,.25,14,6,.306,simple(.278,'ellipse',6),'224425','de2f21','75402b','lenticel','berries',2,2)

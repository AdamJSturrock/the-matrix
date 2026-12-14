// IDs 568–639 follow the five formations. The order of the rows is the
// gallery order. Each group shares region and habitat defaults for browsing.
export function addCollections(group) {
  // prettier-ignore
  group('landmarkTrees', 'Landmark trees', 'tree', 'australia oceania', 'woodland', [
    ['Wollemi Pine','Wollemia nobilis','needle',22,'235338','9bc952',43,.196,'australia oceania eastern-australia','evergreen tiered','rainforest canyon','tree','Conifer'],
    ['Bunya Pine','Araucaria bidwillii','needle',28,'254d2d','86a035',38,.255,'australia oceania eastern-australia','evergreen dome whorled','rainforest subtropical','tree','Conifer'],
    ['Cedar of Lebanon','Cedrus libani','pine',21,'356451','9cbc78',27,.535,'asia lebanon turkey','evergreen tiered spreading','mountain mediterranean','tree','Conifer'],
    ['Australian Boab','Adansonia gregorii','palmate',11,'6e8126','b3bd49',13,.598,'australia oceania western-australia','deciduous swollen bottle-trunk','savanna outback dry'],
    ['Tasmanian Blue Gum','Eucalyptus globulus','lance',29,'3f665c','95ae91',18,.337,'australia oceania tasmania','evergreen peeling silver','temperate woodland'],
    ['Horse Chestnut','Aesculus hippocastanum','palmate',19,'477126','a4be4d',19,.556,'europe balkans uk','deciduous rounded palmate','temperate parkland urban'],
    ['English Holly','Ilex aquifolium','oval',7.6,'164831','7ca845',21,.341,'europe uk','evergreen spiny glossy','woodland hedgerow garden'],
    ['White Poplar','Populus alba','maple',23,'597344','b3c0a5',23,.429,'europe asia','deciduous white-bark silver','floodplain riparian temperate'],
  ])
  // prettier-ignore
  group('berries','Berries and brambles','berry','europe asia','woodland hedgerow garden',[
    ['Red Raspberry','Rubus idaeus','raspberry',1.48,'50752c','d12a43',7,.127,undefined,'fruit edible cane red'],
    ['Blackberry Bramble','Rubus fruticosus agg.','blackberry',1.18,'2f5c32','352039',6,.142,undefined,'fruit edible arching thorny'],
    ['Redcurrant','Ribes rubrum','redcurrant',1.25,'507e26','db1c26',11,.096,'europe','fruit edible red cluster'],
    ['Blackcurrant','Ribes nigrum','blackcurrant',1.36,'43672c','201c34',9,.116,undefined,'fruit edible black'],
    ['Gooseberry','Ribes uva-crispa','gooseberry',.94,'577b2d','bbcb60',12,.092,undefined,'fruit edible striped thorny'],
    ['American Cranberry','Vaccinium macrocarpon','cranberry',.135,'335625','ba192b',10,.041,'north-america usa canada','fruit edible trailing red','bog wetland'],
    ['Cloudberry','Rubus chamaemorus','cloudberry',.188,'5c8035','ed9425',7,.205,'europe scandinavia asia north-america','fruit edible amber','tundra bog boreal'],
    ['Wild Strawberry','Fragaria vesca','woodberry',.175,'43772f','dd2528',9,.157,'europe asia north-america','fruit edible red low-growing','meadow woodland'],
  ])
  // prettier-ignore
  group('kitchen','Kitchen herbs','herb','europe asia','garden cultivated',[
    ['Sweet Basil','Ocimum basilicum','basil',.48,'468324','b4d85c',7,.093,'asia','edible aromatic broad'],
    ['Spearmint','Mentha spicata','mint',.61,'39763b','d7b1da',9,.059,undefined,'edible serrated flowering'],
    ['Common Sage','Salvia officinalis','sage',.56,'709372','835fbb',10,.053,'europe','edible silver flowering','mediterranean garden'],
    ['Garden Thyme','Thymus vulgaris','thyme',.25,'516d2d','e1adcc',24,.024,'europe','edible pink low-growing','mediterranean garden'],
    ['Chives','Allium schoenoprasum','chives',.39,'3e793d','c18acf',71,.008,'europe asia north-america','edible purple flowering'],
    ['Dill','Anethum graveolens','dill',.91,'739347','e7cd31',6,.005,undefined,'edible yellow umbel'],
    ['Flat-leaf Parsley','Petroselinum crispum','parsley',.35,'30632b','7faa3b',18,.078,'europe','edible flat lobed'],
    ['Coriander','Coriandrum sativum','coriander',.49,'579231','fff1e1',11,.055,undefined,'edible cilantro flowering umbel'],
  ])
  // prettier-ignore
  group('epiphytes','Orchids and air plants','epiphyte','asia','tropical rainforest',[
    ['White Moth Orchid','Phalaenopsis amabilis','moth',.66,'296037','fff8ec',2,.137,'asia oceania','white flowering arching'],
    ['Cooktown Orchid','Dendrobium bigibbum','cooktown',.54,'356832','c645ae',5,.094,'australia oceania queensland','pink flowering cane'],
    ['Dancing Lady Orchid','Oncidium sphacelatum','oncidium',.92,'648234','ffcb28',4,.052,'central-america mexico','yellow flowering spray'],
    ['Corsage Orchid','Cattleya labiata','cattleya',.43,'486333','ec92ca',6,.201,'south-america brazil','pink flowering frilled'],
    ['Silver Air Plant','Tillandsia xerographica','xeric',.32,'94aaa6','d6dcb7',32,.045,'central-america mexico','silver curled rosette'],
    ['Blushing Air Plant','Tillandsia ionantha','blush',.119,'6b925e','ee4d66',59,.018,'central-america mexico','red rosette flowering'],
    ['Spanish Moss','Tillandsia usneoides','spanish',1.48,'708876','a4b59d',14,.005,'north-america south-america','silver hanging trailing'],
    ['Pink Quill','Wallisia cyanea','quill',.31,'33723a','f46d9e',33,.022,'south-america ecuador','pink flowering spike'],
  ])
  // prettier-ignore
  group('carpets','Mosses, liverworts and lichens','moss','europe north-america','woodland forest',[
    ['Red Bog Moss','Sphagnum capillifolium','sphagnum',.091,'762e35','c88060',31,.23,undefined,'red low-growing','wetland bog'],
    ['Silvergreen Bryum','Bryum argenteum','bryum',.032,'4f7333','c3d4a6',45,.145,'global','silver low-growing spores','urban rocky'],
    ['Fern Moss','Thuidium delicatulum','feather',.058,'45662b','acbc40',29,.142,undefined,'feathery low-growing'],
    ['Umbrella Liverwort','Marchantia polymorpha','marchantia',.064,'417638','acbe4a',15,.25,'global','umbrella low-growing','streambank wetland','liverwort'],
    ['Reindeer Lichen','Cladonia rangiferina','reindeer',.105,'898c7c','d5d8bd',22,.123,'europe asia north-america','branching pale','tundra boreal','lichen'],
    ['British Soldiers Lichen','Cladonia cristatella','soldiers',.034,'718966','db2419',27,.087,'north-america','red cups','forest woodland','lichen'],
    ['Golden Shield Lichen','Xanthoria parietina','shield',.011,'c47616','ffd750',7,.59,'global','orange rosette','coastal rocky','lichen'],
    ['Lungwort Lichen','Lobaria pulmonaria','lungwort',.041,'53613a','a0b05a',15,.29,'europe asia north-america','lobed veined','forest temperate','lichen'],
  ])
  // prettier-ignore
  group('woodlandFungi','Woodland fungi','fungus','europe asia north-america','forest woodland',[
    ['Scarlet Elf Cup','Sarcoscypha coccinea','elfcup',.048,'e0bba2','d62420',7,.46,undefined,'scarlet cup'],
    ['Collared Earthstar','Geastrum triplex','earthstar',.071,'a08a6d','74523d',3,.33,undefined,'star split spores'],
    ['Lion’s Mane','Hericium erinaceus','mane',.219,'e4d4ae','fff6e2',7,.35,undefined,'white icicle hanging'],
    ['Golden Spindles','Clavulinopsis fusiformis','spindle',.088,'d58213','ffd238',49,.039,undefined,'yellow cluster','meadow grassland'],
    ['Violet Coral Fungus','Clavaria zollingeri','violet',.091,'754487','de99ed',13,.057,'global','purple branching'],
    ['Amethyst Deceiver','Laccaria amethystina','deceiver',.109,'825897','8244a4',7,.318,undefined,'purple gills'],
    ['Bird’s Nest Fungus','Cyathus striatus','nest',.013,'75452c','d4b48c',11,.366,undefined,'cup fluted'],
    ['Sulphur Shelf','Laetiporus sulphureus','sulphur',.3,'e98119','ffea78',13,.646,undefined,'orange shelf bracket'],
  ])
  // prettier-ignore
  group('marshes','Sedges and saltmarsh','marsh','europe asia','marsh wetland',[
    ['Papyrus Sedge','Cyperus papyrus','papyrus',2.64,'518034','97aa3c',8,.277,'africa','umbrella sedge','swamp riverbank tropical'],
    ['Pendulous Sedge','Carex pendula','pendula',1.22,'427235','80522c',9,.017,undefined,'sedge drooping'],
    ['Soft Rush','Juncus effusus','rush',.81,'477840','a56c37',96,.005,'global','rush tufted'],
    ['Water Horsetail','Equisetum fluviatile','horsetail',.77,'54863a','4f3924',13,.009,'north-america europe asia','jointed whorled'],
    ['Sea Holly','Eryngium maritimum','eryngium',.49,'7f9b97','637fc6',6,.084,'europe','blue spiny flowering','dunes beach coastal'],
    ['Beaded Glasswort','Salicornia quinqueflora','glasswort',.33,'538342','bb5045',14,.023,'australia oceania new-zealand','succulent samphire jointed','saltmarsh coastal'],
    ['Sea Purslane','Sesuvium portulacastrum','purslane',.17,'6d933f','e45790',10,.055,'global','trailing pink flowering','saltmarsh beach coastal'],
    ['Sea Lavender','Limonium vulgare','limonium',.42,'49714c','9e77c4',8,.076,'europe','lilac flowering spray','saltmarsh coastal'],
  ])
  // prettier-ignore
  group('tideline','Shells and driftwood','shore','global','beach coastal',[
    ['Scallop Shells','Radial ribs · hinged fan','scallop',.035,'cc7250','ffe9ca',5,.67,undefined,'shell fan'],
    ['Cockle Shells','Paired valves · corrugated','cockle',.027,'e0c093','fff0d4',8,.5,undefined,'shell ridged'],
    ['Blue Mussel Bed','Dark valves · pearl rim','mussel',.091,'243043','8399bc',22,.23,undefined,'shell cluster'],
    ['Turritella Shells','High spiral · whorls','turret',.022,'bf8c61','ffe7b9',5,.164,undefined,'shell spiral'],
    ['Moon Snail Shell','Rounded whorl · aperture','snail',.049,'b48e5f','f9d8a4',1,.43,undefined,'shell spiral'],
    ['Barnacle Colony','Limestone plates · central opening','barnacle',.042,'a59d8e','efdebc',36,.365,undefined,'cluster intertidal'],
    ['Bleached Driftwood','Forked limb · salt worn','drift',.33,'948270','d5c5a8',8,.133,undefined,'timber fallen'],
    ['Storm Wrack','Tangled kelp · broken fronds','wrackline',.124,'6c481e','b08934',18,.058,undefined,'seaweed washed'],
  ])
  // prettier-ignore
  group('reef','Corals and sponges','reef','indo-pacific','marine underwater reef',[
    ['Staghorn Coral','Antler branches · pale tips','staghorn',1.1,'c08156','fff3cb',12,.051,undefined,'branching'],
    ['Table Coral','Horizontal shelf · branchlets','table',.68,'936582','ffc6d0',7,.049,undefined,'table tiered'],
    ['Brain Coral','Meandering twin ridges','brain',.72,'596c36','bdd960',11,.81,'caribbean','meandering dome'],
    ['Lettuce Coral','Curled foliose plates','lettuceCoral',.56,'6a7860','bfdb8c',17,.53,undefined,'ruffled plates'],
    ['Red Sea Fan','Planar network · branching','fan',.91,'8d1e33','eb674e',8,.025,'caribbean','red branching'],
    ['Blue Tube Sponge','Open chimneys · porous walls','tube',.47,'344387','7e9ad2',11,.104,'caribbean','blue tubular'],
    ['Giant Barrel Sponge','Fluted hollow body','barrelSponge',1.34,'8a3933','e39270',1,.512,'caribbean','red ridged'],
    ['Bubble Coral','Inflated vesicles · clustered','bubble',.31,'638f80','c0edcd',11,.15,undefined,'cluster pearl'],
  ])
}

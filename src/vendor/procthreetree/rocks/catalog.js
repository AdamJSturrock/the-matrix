// Dimensions in metres. Width and depth are ratios to height. Habitat tags
// describe useful scene settings, not the origin of a geological sample.
// prettier-ignore
const rows = [
// name, rock family, pattern, habitats, matrix, inclusion, height, width, depth,
// roundness, breakage, bedding, porosity, roughness, lichen
['Granite Boulder','Igneous','granite','mountain woodland alpine','#918b83','#e9d2c1',1.45,1.41,1.17,.52,.67,.04,0,.78,.31],
['Columnar Basalt','Igneous','column','volcanic cliffs coastal','#43454b','#9c9084',2.18,.6,.54,.08,.35,.16,0,.75,.13],
['Red Sandstone','Sedimentary','strata','desert canyon dry','#9e5f42','#dba576',1.32,1.83,1.16,.23,.63,.92,.04,.9,0],
['Limestone Outcrop','Sedimentary','karst','cliffs coastal woodland','#b0a998','#dfd7c3',1.58,1.26,1.06,.17,.89,.32,.51,.89,.26],
['Banded Gneiss','Metamorphic','folds','mountain alpine boreal','#67656a','#e3d6ba',1.16,1.54,1.09,.32,.62,.85,0,.71,.14],
['Glacial Erratic','Igneous','granite','tundra glacial alpine','#777979','#dddcd0',1.92,1.22,1.14,.74,.43,.07,0,.81,.67],
['Volcanic Scoria','Igneous','lava','volcanic desert dry','#693e32','#ab6744',.74,1.27,1.12,.33,.59,.08,.98,.96,0],
['Conglomerate Boulder','Sedimentary','clasts','riverbed canyon floodplain','#886c54','#e2c6a4',.96,1.56,1.28,.51,.32,.17,.16,.83,.19],
['Slate Slab','Metamorphic','slate','mountain stream woodland','#3c4854','#92a5af',.096,4.6,3.1,.12,.43,.94,0,.64,.12],
['White Marble','Metamorphic','marble','mountain cliffs garden','#dedcd4','#65616a',.31,1.36,1.14,.26,.24,.32,0,.38,0],
['Desert Ironstone','Sedimentary','iron','desert scrub dry','#692e1c','#d48739',.29,1.59,1.27,.22,.71,.54,.13,.72,0],
['Pumice Stone','Igneous','pumice','volcanic beach coastal','#c6bca4','#f4edd7',.128,1.46,1.27,.68,.27,.15,.96,.97,0],
['Obsidian Shard','Igneous','glass','volcanic mountain dry','#23222d','#69677b',.23,.83,.49,.045,.16,.018,0,.25,0],
['Quartz Vein Schist','Metamorphic','schist','mountain forest stream','#5a574e','#efe8d9',.156,2.16,1.46,.31,.48,.75,0,.55,.21],
['River Basalt','Igneous','river','riverbed stream riparian','#41484a','#d4cdbb',.035,1.87,1.56,.96,.05,.07,0,.42,0],
['Rose Quartzite','Metamorphic','quartz','riverbed stream glacial','#c39086','#ffead8',.048,1.49,1.22,.87,.11,.11,0,.48,0],
['Banded Chert','Sedimentary','chert','beach riverbed coastal','#855842','#e5b982',.032,2.27,1.52,.93,.08,.85,0,.45,0],
['Sea Flint','Sedimentary','flint','coastal beach dunes','#4a4543','#d9cec1',.041,1.54,1.32,.77,.29,.09,0,.47,0],
['Speckled Diorite','Igneous','diorite','stream riverbed mountain','#626569','#dedfda',.051,1.31,1.1,.91,.09,.04,0,.58,0],
['Green Serpentinite','Metamorphic','serpentine','riverbed beach mountain','#304c3e','#adca8a',.027,2.07,1.39,.95,.07,.26,0,.4,0],
['Sandstone Cliff Face','Sedimentary','strata','cliffs canyon dry','#a65f39','#ead4a8',8.6,2.2,.57,.17,.82,.87,.13,.82,.05],
['Desert Rock Arch','Sedimentary','strata','desert canyon cliffs','#bb673e','#f3c891',6.2,1.76,.45,.42,.39,.79,.08,.82,0],
['Calcite Stalagmites','Sedimentary','karst','cave limestone','#ba997b','#f2debb',1.83,.91,.68,.81,.13,.37,.085,.43,0],
['Limestone Stalactites','Sedimentary','karst','cave limestone','#998673','#d4caac',2.6,1.18,.76,.72,.16,.33,.093,.39,0],
['Alpine Scree','Metamorphic','slate','mountain alpine talus','#5e6062','#b9ac9d',.63,4.7,3.8,.13,.77,.63,.06,.88,.09],
]
export const formations = Object.freeze(rows.slice(20).map((r) => r[0]))
export const rockVariants = Object.freeze(['natural', 'fractured', 'worn', 'polished'])
export const rockLimits = {
  height: [0.005, 12],
  width: [0.3, 6],
  depth: [0.3, 6],
  roundness: [0, 1],
  fractures: [0, 1],
  layers: [0, 1],
  pores: [0, 1],
  lichen: [0, 1],
  roughness: [0.12, 1],
  grain: [0.3, 3],
  relief: [0, 2],
  seed: [0, 999999],
}
export const rockPresets = Object.freeze(
  Object.fromEntries(
    rows.map(
      (
        [
          species,
          family,
          pattern,
          habitats,
          matrix,
          mineral,
          height,
          width,
          depth,
          roundness,
          fractures,
          layers,
          pores,
          roughness,
          lichen,
        ],
        i,
      ) => [
        species,
        Object.freeze({
          species,
          asset: 'rock',
          seed: 35112 + 911 * i,
          pattern,
          variant: 'natural',
          matrix,
          mineral,
          height,
          width,
          depth,
          roundness,
          fractures,
          layers,
          pores,
          roughness,
          lichen,
          grain: 1,
          relief: 1,
          detail: 'balanced',
          resolution: 1024,
        }),
      ],
    ),
  ),
)
export const isRock = (name) => Object.hasOwn(rockPresets, name)
export function rockRecords(start, modelDates, formationStart) {
  return rows.map(([name, family, pattern, locations], i) => {
    const type = i < 8 ? 'Boulder' : i < 14 ? 'Stone' : i < 20 ? 'Pebble' : 'Formation'
    const { height, roundness, layers, pores, lichen } = rockPresets[name]
    const traits = Object.freeze([
      family.toLowerCase(),
      roundness > 0.7 ? 'rounded' : 'angular',
      ...(layers > 0.5 ? ['layered'] : []),
      ...(pores > 0.4 ? ['porous'] : []),
      ...(lichen > 0.2 ? ['lichen'] : []),
    ])
    const habitats = Object.freeze(locations.split(' '))
    const tags = Object.freeze(['global', 'rock', type.toLowerCase(), ...habitats, ...traits])
    return Object.freeze({
      id: i < 20 ? start + i : formationStart + i - 20,
      name,
      createdAt: modelDates[name]?.[0],
      updatedAt: modelDates[name]?.[1],
      kind: 'rock',
      isTree: false,
      type,
      botanicalName: family + ' · ' + type.toLowerCase(),
      family,
      regions: Object.freeze(['global']),
      habitats,
      traits,
      tags,
      height,
      variants: rockVariants,
      shape: pattern,
      barkType: null,
    })
  })
}
export function rockRules(input, options) {
  const result = { ...rockPresets[input.species] }
  for (const key of Object.keys(result)) {
    const value = input[key]
    if (value === undefined || ['asset', 'species', 'pattern'].includes(key)) continue
    if (Object.hasOwn(rockLimits, key)) {
      if (!Number.isFinite(value)) throw Error('Invalid ' + key)
      const [lo, hi] = rockLimits[key]
      result[key] = Math.max(lo, Math.min(hi, key === 'seed' ? Math.round(value) : value))
    } else {
      const choices = key === 'variant' ? rockVariants : options[key]
      if (
        choices ? !choices.includes(value) : typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)
      )
        throw Error('Invalid ' + key)
      result[key] = value
    }
  }
  return result
}

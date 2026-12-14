import { speciesCatalog } from './catalog.js'
import { random, rules } from './rules.js'
import { soils, terrain } from './growth-settings.js'

const byName = new Map(speciesCatalog.map((s) => [s.name, s]))
const clamp = (x, min = 0, max = 1) => Math.max(min, Math.min(max, x))
const mix = (a, b, t) => a + (b - a) * t
function tint(hex, target, amount) {
  let result = '#'
  for (const i of [1, 3, 5]) {
    const channel = (s) => parseInt(s.slice(i, i + 2), 16)
    result += Math.round(mix(channel(hex), channel(target), amount))
      .toString(16)
      .padStart(2, '0')
  }
  return result
}

// Artistic response curves. Habitat traits come from the same catalogue as the forest picker.
function response(name) {
  const { tags, height } = byName.get(name)
  const has = (...keys) => keys.some((key) => tags.includes(key))
  const dry = has('desert', 'dry', 'savanna', 'mediterranean')
  const wet = has('wetland', 'riparian', 'rainforest')
  const slow = has('alpine', 'boreal') || /Oak|Sequoia|Bristlecone|Baobab|Olive/.test(name)
  const fast = /Willow|Birch|Aspen|Poplar|Eucalyptus|Gum|Wattle/.test(name)
  return {
    maturity: (17 + 1.35 * height) * (slow ? 1.62 : fast ? 0.64 : 1),
    demand: dry ? 13 : wet ? 26 : 20,
    saturation: wet ? 0.99 : dry ? 0.65 : 0.8,
    shade: has('woodland', 'rainforest') ? 0.58 : 0.8,
  }
}

// Each step covers thirteen weeks. Water above capacity runs off. Drainage,
// transpiration and root reserves carry state between consecutive seasons.
const seasons = [
  { rain: 1.15, demand: 0.88, activity: 0.36 },
  { rain: 0.72, demand: 1.32, activity: 0.42 },
  { rain: 0.98, demand: 0.94, activity: 0.18 },
  { rain: 1.15, demand: 0.48, activity: 0.04 },
]
function integrate(p, history) {
  const g = p.growth
  const soil = soils[g.soil],
    land = terrain[g.terrain]
  const species = response(p.species)
  const climate = random(p.seed ^ 0x394fd1)
  const wind = clamp((g.wind / 100) * land.exposure)
  const sun = g.sunlight / 100
  const light = sun ** species.shade
  const nutrients = Math.sqrt((g.fertility / 100) * soil.nutrients)
  let moisture = 0.5,
    roots = 0.14,
    reserves = 0.42,
    mass = 0,
    leader = 0
  let damage = 0,
    drought = 0,
    saturation = 0,
    vigour = 0,
    increment = 0
  const height = () => p.height * (0.035 + 1.065 * (1 - Math.exp(-2.7 * leader)))
  for (let year = 1; year <= g.age; year++) {
    const previous = height()
    const rain = g.water * land.capture * (0.76 + climate() * 0.48)
    const capacity = soil.capacity * (0.34 + 0.66 * roots)
    let production = 0,
      dry = 0,
      wet = 0
    for (const season of seasons) {
      const supply = rain * season.rain * 13
      const demand = 13 * species.demand * season.demand * (0.58 + 0.5 * sun + 0.18 * wind)
      const available = moisture * capacity + supply * (1 - 0.28 * soil.drainage)
      const shortage = clamp(1 - available / demand)
      const full = clamp((available - demand) / capacity)
      moisture = full * (1 - soil.drainage)
      const flood = clamp((moisture - species.saturation) / 0.2)
      dry += shortage * season.activity
      wet += flood * season.activity
      production +=
        season.activity *
        light *
        (0.25 + 0.75 * nutrients) *
        (1 - shortage) *
        (1 - 0.85 * flood) *
        (1 - 0.18 * wind)
    }
    drought = mix(drought, dry, 0.36)
    saturation = mix(saturation, wet, 0.36)
    roots += (1 - roots) * (0.035 + 0.33 * production)
    damage = clamp(damage * 0.94 + 0.06 * (dry + wet + wind ** 2 * 0.48))
    reserves = mix(reserves, production, 0.34)
    vigour = (0.33 * production + 0.67 * reserves) * (1 - 0.45 * damage)
    const gain = (1.02 * vigour) / species.maturity
    leader += gain * (1 - 0.36 * wind) * (1 + 0.19 * (1 - sun))
    mass += gain * (0.54 + 0.46 * roots) * (0.8 + 0.2 * sun)
    increment = height() - previous
    if (history) history.push({ year, height: height(), vigour, increment })
  }
  const mature = 1 - Math.exp(-2.3 * mass)
  const age = g.age / species.maturity
  const old = clamp((age - 1.6) / 3.5)
  const stress = clamp(0.44 * damage + 0.48 * drought + 0.53 * saturation + 0.36 * (1 - nutrients))
  const angle = (g.sunAngle * Math.PI) / 180
  const reach = (0.015 + 0.16 * (1 - sun)) * (0.3 + 0.7 * mature)
  return {
    height: height(),
    radius: p.radius * (0.024 + 1.12 * mature ** 1.18 + 0.17 * Math.log1p(mass)),
    mature,
    old,
    stress,
    moisture,
    drought,
    vigour,
    increment,
    wind,
    leanX: Math.cos(angle) * reach + land.shelter + 0.14 * wind,
    leanZ: Math.sin(angle) * reach,
    stage:
      vigour < 0.01
        ? 'Dormant'
        : mature < 0.28
          ? 'Sapling'
          : mature < 0.76
            ? 'Young'
            : old < 0.35
              ? 'Mature'
              : 'Veteran',
  }
}

// Never feed the evaluated dimensions back into rules(). Small saplings may be
// below the editor's limits for an adult. Only the original recipe is saved.
export function growthParameters(p, report = p.growth && integrate(p)) {
  if (!report) return p
  const { height, radius, mature, old, stress, drought, wind, vigour, moisture } = report
  const shade = 1 - p.growth.sunlight / 100
  const barkAge = clamp(0.72 * mature + 0.4 * old + 0.18 * stress)
  return {
    ...p,
    height,
    radius,
    lean: p.lean + report.leanX,
    leanZ: report.leanZ,
    development: mature,
    barkDevelopment: clamp(mature * 1.55 + stress * 0.12),
    dieback: clamp(0.32 * old + 0.54 * stress - 0.18) * mature,
    exposure: wind,
    start: clamp(p.start * (0.67 + 0.33 * mature) + shade * 0.15 + old * 0.08, 0.04, 0.75),
    spread: p.spread * (0.62 + 0.43 * mature) * (1 - 0.29 * shade - 0.23 * stress),
    lift: clamp(p.lift + 0.19 * (1 - mature) + 0.09 * shade - 0.12 * old),
    twist: p.twist * (0.63 + 0.37 * mature + 0.2 * wind),
    bend: p.bend * (0.51 + 0.49 * mature + 0.21 * old),
    flare: p.flare * (0.4 + 0.6 * mature + 0.42 * wind + 0.32 * old),
    density:
      (vigour < 0.01 ? 0 : p.density) *
      (0.35 + 0.65 * Math.sqrt(vigour)) *
      (0.68 + 0.32 * mature) *
      (1 - 0.4 * old - 0.45 * stress),
    leafSize: p.leafSize * (1.34 - 0.34 * mature + 0.18 * shade - 0.23 * drought),
    droop: clamp(p.droop + 0.24 * drought + 0.09 * old),
    leaf: tint(tint(p.leaf, '#204428', shade * 0.38), '#b08a43', stress * 0.78),
    tips: tint(p.tips, '#b98943', stress * 0.59),
    spots: clamp(p.spots * (0.56 + mature * 0.44) + 0.34 * stress + 0.13 * old),
    variation: clamp(p.variation + 0.2 * stress),
    bark: tint(p.bark, '#aca27b', 0.25 * (1 - mature) + 0.15 * drought),
    ridges: p.ridges * (0.21 + 1.02 * barkAge),
    roughness: clamp(p.roughness * (0.81 + 0.23 * barkAge)),
    weathering: clamp(p.weathering * (0.15 + 1.34 * barkAge)),
    scars: clamp(p.scars * (0.12 + 1.05 * barkAge) + 0.15 * wind),
    lichen: clamp(p.lichen * mature * (0.36 + 1.2 * moisture + 0.53 * shade + old)),
  }
}
export function simulateGrowth(input = {}, { history = false } = {}) {
  const recipe = rules(input)
  if (!recipe.growth) return null
  const years = history ? [] : undefined
  const report = integrate(recipe, years)
  return { ...report, years, parameters: growthParameters(recipe, report) }
}

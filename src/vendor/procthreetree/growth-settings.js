// Inputs describe a repeating year at one site. Leave growth absent on legacy recipes.
export const growthDefaults = Object.freeze({
  age: 35,
  soil: 'loam',
  water: 24,
  sunlight: 85,
  sunAngle: 30,
  fertility: 80,
  terrain: 'level',
  wind: 15,
})
export const growthLimits = {
  age: [1, 500],
  water: [0, 80],
  sunlight: [0, 100],
  sunAngle: [0, 360],
  fertility: [0, 100],
  wind: [0, 100],
}
export const soils = {
  loam: { capacity: 135, drainage: 0.32, nutrients: 1 },
  sand: { capacity: 52, drainage: 0.75, nutrients: 0.6 },
  clay: { capacity: 170, drainage: 0.1, nutrients: 0.83 },
  peat: { capacity: 205, drainage: 0.06, nutrients: 0.69 },
  rocky: { capacity: 36, drainage: 0.81, nutrients: 0.45 },
}
export const terrain = {
  level: { capture: 1, exposure: 1, shelter: 0 },
  slope: { capture: 0.76, exposure: 1.2, shelter: 0.055 },
  ridge: { capture: 0.58, exposure: 1.65, shelter: 0.095 },
  valley: { capture: 1.32, exposure: 0.47, shelter: -0.025 },
}
export function growthSettings(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw TypeError('Invalid growth settings')
  const site = { ...growthDefaults }
  for (const [key, value] of Object.entries(input)) {
    if (key === 'soil' || key === 'terrain') {
      if (typeof value !== 'string' || !Object.hasOwn(key === 'soil' ? soils : terrain, value))
        throw RangeError('Invalid growth ' + key)
    } else {
      if (!Object.hasOwn(growthLimits, key)) throw TypeError('Unknown growth setting ' + key)
      const [lo, hi] = growthLimits[key]
      if (!Number.isInteger(value) || value < lo || value > hi) throw RangeError('Invalid growth ' + key)
    }
    site[key] = value
  }
  return Object.freeze(site)
}

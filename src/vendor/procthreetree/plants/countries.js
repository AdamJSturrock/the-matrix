import { ranges } from './country-ranges.js'

// Scene palette targets, not denominators for botanical completeness.
export const countryPlans = {
  usa: ['United States', 'north-america', 300],
  canada: ['Canada', 'north-america', 170],
  mexico: ['Mexico', 'north-america', 155],
  australia: ['Australia', 'oceania', 145],
  japan: ['Japan', 'asia', 125],
  china: ['China', 'asia', 190],
  colombia: ['Colombia', 'south-america', 60],
  india: ['India', 'asia', 90],
  'south-africa': ['South Africa', 'africa', 75],
  uk: ['United Kingdom', 'europe', 105],
  brazil: ['Brazil', 'south-america', 180],
  madagascar: ['Madagascar', 'africa', 130],
  ecuador: ['Ecuador', 'south-america', 190],
}

const lookup = (name) => (Object.hasOwn(ranges, name) ? ranges[name] : undefined)

export function countryRegions(botanicalName, locations) {
  const record = lookup(botanicalName)
  if (!record) return locations
  const tags = new Set(locations.split(' '))
  for (const key of record[1].split(' ')) {
    tags.add(countryPlans[key][1])
    tags.add(key)
  }
  return [...tags].join(' ')
}

export function nativeCountries(botanicalName) {
  return lookup(botanicalName)?.[1].split(' ') ?? []
}

export function countrySource(botanicalName) {
  const id = lookup(botanicalName)?.[0]
  return id ? 'https://powo.science.kew.org/taxon/urn:lsid:ipni.org:names:' + id : undefined
}

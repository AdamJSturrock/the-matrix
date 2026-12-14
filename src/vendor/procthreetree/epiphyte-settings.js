import { nature } from './nature/catalog.js'

// Only plants with an above-ground attachment point can grow on a host.
export const attachmentSpecies = Object.keys(nature).filter(
  (name) =>
    nature[name].kind === 'epiphyte' ||
    ['Cushion Moss', 'Scarlet Bromeliad', 'Silver Vase Bromeliad'].includes(name),
)
export const epiphyteDefaults = Object.freeze({
  species: 'Mixed',
  density: 0.5,
  minHeight: 0.2,
  maxAngle: 56,
  scale: 1,
})
export const epiphyteLimits = { density: [0, 1], minHeight: [0, 1], maxAngle: [0, 90], scale: [0.25, 3] }
export const epiphyteOptions = ['Mixed', 'Orchids', 'Bromeliads', 'Moss', ...attachmentSpecies]
export function epiphyteSettings(input) {
  if (input !== true && (!input || typeof input !== 'object' || Array.isArray(input)))
    throw TypeError('Invalid epiphyte settings')
  const settings = { ...epiphyteDefaults }
  for (const [k, v] of Object.entries(input)) {
    if (k === 'species' && epiphyteOptions.includes(v)) settings.species = v
    else if (Object.hasOwn(epiphyteLimits, k) && Number.isFinite(v)) {
      const [min, max] = epiphyteLimits[k]
      settings[k] = Math.max(min, Math.min(max, v))
    } else throw RangeError('Invalid epiphyte ' + k)
  }
  return settings
}

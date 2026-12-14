import { footprints } from '../nature/footprints.js'
import { epiphyteSettings } from '../epiphyte-settings.js'
import { growthSettings } from '../growth-settings.js'
import { cardLayouts } from '../plants/catalog.js'
import { findSpecies, findAssets, assetVariants, variantRecipe, assetCatalog } from '../catalog.js'
import { resolveSpecies } from '../plants/kutch.js'
import { random, rules } from '../rules.js'

export const forestDefaults = Object.freeze({
  seed: 734,
  variant: '',
  planes: '',
  count: 96,
  speciesLimit: 4,
  variants: 2,
  spacing: 1,
  grouping: 0.8,
  variation: 0.7,
  relief: 0.42,
  trail: true,
})
export const maxForestTrees = 100000
const ranges = {
  seed: [0, 999999],
  count: [1, maxForestTrees],
  speciesLimit: [1, assetCatalog.length],
  variants: [1, 8],
  spacing: [0.6, 2],
  grouping: [0, 1],
  variation: [0, 1],
  relief: [0, 1],
}
export function forestSettings(input) {
  const config = {}
  for (const [key, defaultValue] of Object.entries(forestDefaults)) {
    const value = input[key] === undefined ? defaultValue : input[key]
    if (key === 'planes') {
      if (value !== '' && !Object.hasOwn(cardLayouts, value)) throw RangeError('Invalid card layout')
    } else if (key === 'variant') {
      if (value !== '' && !Object.values(assetVariants).some((v) => v.includes(value)))
        throw RangeError('Invalid variant')
    } else if (key === 'trail') {
      if (typeof value !== 'boolean') throw TypeError('Expected a boolean trail option')
    } else {
      const [lo, hi] = ranges[key]
      if (!Number.isFinite(value) || value < lo || value > hi || (hi > 2 && !Number.isInteger(value)))
        throw RangeError('Invalid forest ' + key)
    }
    config[key] = value
  }
  if (input.epiphytes != null && input.epiphytes !== false)
    config.epiphytes = epiphyteSettings(input.epiphytes)
  if (input.growth != null && input.growth !== false) config.growth = growthSettings(input.growth)
  return config
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const signed = (rng) => rng() * 2 - 1
const choose = (items, rng) => items[Math.floor(rng() * items.length)]

// Match every required tag first. Within a broad query favour species with
// shared habitats and regions, keeping the result independent of UI ordering.
function palette(query, names, limit, rng, variant) {
  const allowed = names && new Set(Array.from(names, resolveSpecies))
  // Preserve the distribution of existing plant-only scenes unless a
  // list of assets or a geology filter explicitly requests rocks.
  const plants = names || query?.anyTags ? [] : findSpecies(query)
  const pool = (plants.length ? plants : findAssets(query))
    .filter((s) => (!allowed || allowed.has(s.name)) && (!variant || s.variants.includes(variant)))
    .sort((a, b) => a.id - b.id)
  if (!pool.length) throw RangeError('No species match the forest filters')
  // Keep broad forest presets anchored by a canopy when one is available.
  // Groundcover queries retain their full pool, including mixed meadows.
  const trees = pool.filter((item) => item.isTree)
  const anchor = choose(trees.length ? trees : pool, rng)
  const overlap = (a, b) => a.some((tag) => b.includes(tag))
  const ranked = pool.map((item) => ({
    item,
    score:
      item === anchor
        ? Infinity
        : 1.2 * overlap(item.regions, anchor.regions) +
          1.8 * overlap(item.habitats, anchor.habitats) +
          1.7 * Number(item.habitats.includes(anchor.habitats[0])) +
          0.5 * overlap(item.traits, anchor.traits) +
          (item.isTree && anchor.isTree ? 1.7 : 0) +
          rng(),
  }))
  return ranked
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.item)
}

// Ground and tree bases are evaluated from the same continuous height field.
export function forestHeight(site, x, z) {
  const { radius, phase, amplitude } = site
  const u = x / radius,
    v = z / radius
  return (
    amplitude *
    (0.6 * Math.sin(3.1 * u + phase) * Math.cos(3.7 * v - phase) +
      0.28 * Math.sin(5 * v + 2 * u + phase) +
      0.12 * Math.cos(7 * u - 5 * v + phase))
  )
}
export function trailCentre(site, z) {
  const v = z / site.radius
  return site.radius * (0.094 * Math.sin(v * 4 + site.phase) + 0.048 * Math.sin(v * 8 - site.phase))
}
export function trailDistance(site, x, z) {
  return site.trailWidth ? Math.abs(x - trailCentre(site, z)) : Infinity
}

function makeSite(species, config, rng) {
  const widths = species.map(({ name, kind, tags }) => {
    const p = rules({ species: name })
    // Prostrate shrubs extend laterally from long, low canes. Their
    // measured crown diameter is about three times the usual spacing.
    if (
      kind === 'shrub' &&
      (config.variant === 'prostrate' ||
        (tags.includes('prostrate') &&
          ['', 'natural', 'sparse', 'spreading', 'compact'].includes(config.variant)))
    )
      return p.height * p.spread * 3.45
    // Low carpets and fallen logs can span many times their height.
    if (p.asset === 'nature')
      return (
        (footprints[name] ?? p.height) *
        (config.variant === 'compact' ? 0.67 : config.variant === 'spreading' ? 1.42 : 1)
      )
    return p.height * (p.asset === 'rock' ? Math.max(p.width, p.depth) : p.spread)
  })
  const typical = widths.reduce((sum, n) => sum + n, 0) / widths.length
  const spacing = typical * config.spacing * 1.12
  const radius = Math.max(1.3, Math.sqrt(config.count / Math.PI) * 1.08) * spacing
  return {
    radius,
    spacing,
    plantHeight: Math.max(...species.map((item) => item.height)),
    rockOnly: species.every((item) => item.kind === 'rock'),
    phase: rng() * Math.PI * 2,
    amplitude: radius * 0.19 * config.relief,
    trailWidth: config.trail ? Math.min(radius * 0.08, spacing * 0.32) : 0,
  }
}

// Best-candidate sampling avoids rows and individual trunk intersections.
// Only the neighbouring grid cells can affect the capped separation score.
function scatter(site, config, groupCount, rng) {
  const { spacing, radius } = site
  // A dense grid with linked point indices avoids allocating buckets and
  // hashing keys for the millions of candidate checks in large forests.
  const cellSize = 1.25 * spacing
  const edge = Math.ceil(radius / cellSize) + 1
  const stride = edge * 2 + 1
  const heads = new Int32Array(stride * stride).fill(-1)
  const next = new Int32Array(config.count)
  const cell = ({ x, z }) => Math.floor(x / cellSize) + edge + stride * (Math.floor(z / cellSize) + edge)
  function clearance(point) {
    const index = cell(point)
    let closest = cellSize ** 2
    for (let row = index - stride; row <= index + stride; row += stride) {
      for (let k = row - 1; k <= row + 1; k++) {
        for (let id = heads[k]; id !== -1; id = next[id]) {
          const other = points[id]
          closest = Math.min(closest, (other.x - point.x) ** 2 + (other.z - point.z) ** 2)
        }
      }
    }
    return Math.sqrt(closest) / spacing
  }
  const points = []
  for (let i = 0; i < config.count; i++) {
    let best,
      score = -Infinity
    // Each group starts with a well separated mother tree. Later trees
    // compete for space near those centres and occasionally fill the gaps.
    const mother = i < groupCount
    const centre = mother ? null : points[Math.floor(rng() * groupCount)]
    for (let attempt = 0; attempt < 256; attempt++) {
      const local = !mother && rng() < config.grouping && attempt < 24
      const a = rng() * Math.PI * 2
      const r = local
        ? ((1 - Math.sqrt(rng())) * radius * 2.2) / Math.sqrt(groupCount)
        : Math.sqrt(rng()) * radius
      const point = {
        x: Math.cos(a) * r + (local ? centre.x : 0),
        z: Math.sin(a) * r + (local ? centre.z : 0),
      }
      if (
        Math.hypot(point.x, point.z) > radius ||
        trailDistance(site, point.x, point.z) < site.trailWidth + spacing * 0.21
      )
        continue
      const gap = mother
        ? points.reduce((d, p) => Math.min(d, distance(p, point) / spacing), Infinity)
        : clearance(point)
      if (gap < 0.52) continue
      const rank = gap + (local ? config.grouping * 0.54 : 0)
      if (rank > score) {
        best = point
        score = rank
      }
      if (attempt >= 12 && best) break
    }
    if (!best) throw Error('Could not place all trees with the requested spacing')
    const index = cell(best)
    next[i] = heads[index]
    heads[index] = i
    points.push(best)
  }
  return points
}

function nearestGroup(groups, point) {
  let best,
    nearest = Infinity
  for (const group of groups) {
    const d = (group.x - point.x) ** 2 + (group.z - point.z) ** 2
    if (d < nearest) {
      nearest = d
      best = group
    }
  }
  return best
}

function populate(points, groups, config, site, rng, species) {
  const { grouping, variation, variants } = config
  // A family owns 100 adjacent seeds. Continuous phase offsets produce
  // related specimens without changing the species map or consuming the
  // placement RNG when someone adjusts the variation slider.
  const phase = ((config.seed % 100) * 3 * Math.PI) / 50
  return points.map((point, i) => {
    const closest = nearestGroup(groups, point)
    const group = i < groups.length || rng() < grouping ? closest : choose(groups, rng)
    const sibling = rng() < grouping * 0.65 ? group.sibling : Math.floor(rng() * variants)
    const wave = Math.sin(phase + 6.28 * rng())
    const age = i >= groups.length && rng() < 0.19 ? 0.51 : 1
    const stature = age * (group.stature + 0.26 * signed(rng) + 0.095 * wave)
    const scale = 1 + variation * (stature - 1)
    const width = scale * (1 + variation * (0.21 * signed(rng) + 0.09 * wave))
    const warmth = variation * (group.warmth + 0.07 * signed(rng) + wave * 0.045)
    const value = 1 + variation * (0.2 * signed(rng) + 0.12 * wave)
    const { x, z } = point
    const rotation = rng()
    // Neighbouring windswept trees share a prevailing wind.
    const yaw = species[group.species].tags.includes('windswept')
      ? variation * (rotation - 0.5) * 0.48
      : Math.PI * 2 * rotation + variation * wave * 0.42
    return {
      group: group.id,
      model: group.species * variants + sibling,
      x,
      y:
        forestHeight(site, x, z) -
        (species[group.species].kind === 'rock' ? species[group.species].height * scale * 0.12 : 0),
      z,
      yaw,
      height: scale,
      width,
      depth: width * (1 + variation * 0.12 * signed(rng)),
      tint: [value * (1 + warmth), value, value * (1 - warmth * 0.78)],
    }
  })
}

export function planForest(query = {}, options = {}) {
  const config = forestSettings({ variant: query?.variant ?? '', ...options })
  const family = Math.floor(config.seed / 100)
  const rng = random(family + 38177)
  const species = palette(
    query,
    options.species,
    Math.min(config.count, config.speciesLimit),
    rng,
    config.variant,
  )
  const site = makeSite(species, config, rng)
  const groupCount = Math.max(species.length, Math.round(Math.sqrt(config.count) * 0.91))
  const points = scatter(site, config, groupCount, rng)
  const groups = points.slice(0, groupCount).map((centre, id) => ({
    ...centre,
    id,
    species: id % species.length,
    sibling: Math.floor(rng() * config.variants),
    warmth: signed(rng) * 0.23,
    stature: 0.95 + signed(rng) * 0.19,
  }))
  const models = species.flatMap((item) => {
    const genes = random(1000003 * family + item.id * 4729 + 983)
    return Array.from({ length: config.variants }, () => ({
      species: item.name,
      ...variantRecipe(item, config.variant),
      ...(item.isTree && config.epiphytes && { epiphytes: config.epiphytes }),
      ...(item.isTree && config.growth && { growth: config.growth }),
      ...(['grass', 'flower', 'crop', 'fern'].includes(item.kind) &&
        config.planes && { planes: config.planes }),
      seed: Math.floor(genes() * 1000000),
    }))
  })
  const instances = populate(points, groups, config, site, rng, species)
  return { config, site, models, instances }
}

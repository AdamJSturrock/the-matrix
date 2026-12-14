import { arboretum } from './tree-records.js'
import { tree, crown } from './regions.js'
import { simple, spray, pinnate } from './profiles.js'

// Stem fraction, relative reach at five levels, arch, fork lift, main
// branch lift, bend, droop, density, forks and number of branch tiers.
// prettier-ignore
const habits={
 tower:[.99,[.75,.98,.96,.67,.21],.067,.65,.53,.16,.32,1.16,8],
 open:[.85,[.87,.98,.79,.7,.34],.07,.75,.46,.59,.42,.97,7],
 vase:[.72,[.77,.91,1,.83,.45],.15,1.28,.83,.41,.35,1.24,9],
 dome:[.78,[.91,1,.95,.72,.34],.13,1.1,.64,.47,.21,1.39,8],
 oval:[.94,[.66,.93,1,.73,.25],.097,.91,.67,.26,.17,1.32,8],
 broad:[.75,[1,.97,.85,.64,.27],.1,.93,.48,.53,.25,1.23,9],
 column:[.98,[.65,.87,1,.81,.27],.049,1.05,.85,.13,.12,1.46,7],
 low:[.66,[.96,1,.91,.72,.4],.098,1.32,.77,.75,.26,1.22,7],
 twisted:[.75,[.73,1,.83,.91,.28],.121,.93,.55,.94,.35,1.02,7],
 weeping:[.79,[.81,1,.95,.66,.45],.235,1.08,.78,.48,.83,1.32,9],
 umbrella:[.79,[1,.96,.76,.52,.25],.074,.81,.39,.46,.16,1.32,8],
 layered:[.94,[.99,.83,.97,.71,.31],.048,.62,.41,.24,.17,1.17,8,6],
 cone:[.99,[1,.82,.61,.32,.04],-.049,.42,.26,.074,.21,1.35,8,11],
 spire:[1,[.9,1,.71,.41,.06],-.03,.33,.33,.045,.12,1.53,8,15],
 plume:[.97,[.82,1,.97,.69,.15],.062,.58,.42,.24,.34,1.22,8,8],
 windswept:[.84,[.91,.87,1,.67,.28],.08,.56,.41,.82,.18,1.02,7,5],
}
const conifers = new Set(['needle', 'pine', 'scale', 'cedar'])
const smooth = new Set(['fine', 'smooth', 'satin', 'spotted', 'scribbly', 'lenticel', 'lace'])
function leafProfile(form, w, n, m) {
  switch (form) {
    case 'maple':
    case 'star':
      return [form, { width: w, lobes: n, depth: m / 100, tooth: 0.023 }]
    case 'rounded':
    case 'pointedOak':
      return ['oak', { width: w, lobes: n, depth: m / 100, pointed: form === 'pointedOak', ribs: n }]
    case 'pine':
    case 'needle':
    case 'cedar':
      return [
        form === 'pine' ? 'pine' : 'needle',
        spray(w, n, form === 'pine' ? 0.55 - w * 0.23 : form === 'cedar' ? 0.3 : 0.14 + w * 0.28, m),
      ]
    case 'scale':
      return ['scale', { width: w, scales: true, rows: n, rise: m / 100 }]
    case 'compound':
    case 'even':
    case 'twice':
      return ['compound', pinnate(w, n, m, form === 'compound')]
    case 'palmate':
      return ['palmate', { width: w, fingers: n, fingerWidth: m / 100 }]
    case 'gum':
      return ['lance', simple(w, 'lance', n, 0, m / 100)]
    case 'strap':
    case 'lance':
      return ['lance', simple(w, form, n, m, 0.067)]
    case 'tulip':
      return ['tulip', { width: w, ribs: n }]
    case 'round':
      return ['round', simple(w, 'round', n, m)]
    default:
      return ['oval', simple(w, form, n, m)]
  }
}
export const arboretumRows = [],
  arboretumPresets = {},
  arboretumCrowns = {},
  arboretumLeaves = {}
for (const [index, row] of arboretum.entries()) {
  const [
    name,
    latin,
    region,
    habitat,
    habit,
    height,
    radius,
    start,
    spread,
    branches,
    bark,
    tint,
    form,
    width,
    n,
    m,
    size,
    leaf,
    features,
  ] = row
  const [stem, widths, arch, forkLift, lift, bend, droop, density, forks, tiers] = habits[habit]
  const [shape, profile] = leafProfile(form, width / 1000, n, m)
  const conifer = conifers.has(form)
  const spire = ['cone', 'spire', 'plume'].includes(habit)
  const flowering = features.split(' ').includes('flowering')
  const extra = {}
  if (form === 'gum') Object.assign(extra, { venation: 'marginal', leafTwist: 0.29 })
  if (features.includes('silver')) Object.assign(extra, { underside: '#e5eadc', undersideMix: 0.51 })
  if (features.includes('glossy')) extra.leafRoughness = 0.31
  if (features.includes('opposite')) extra.arrangement = 'opposite'
  if (features.includes('peeling')) extra.peelAmount = 0.71
  if (features.includes('pendant')) extra.leafCurl = 0.16
  if (features.includes('rough-base'))
    Object.assign(extra, { barkTransition: 0.27, youngBark: '#e6dac4' })
  if (features.includes('serrated')) extra.margin = 'serrate'
  if (features.includes('cone-bearing'))
    Object.assign(extra, { organ: 'cone', organDensity: 0.018, organSize: 0.63, organColour: '#835733' })
  if (flowering) {
    const tones = {
      yellow: '#f7c538',
      pink: '#f5a3b8',
      red: '#d74025',
      orange: '#f68927',
      purple: '#ad79ce',
    }
    const tone = features.split(' ').find((tag) => tones[tag])
    Object.assign(extra, {
      organ: 'flower',
      organDensity: features.includes('showy') ? 0.22 : 0.074,
      organSize: features.includes('showy') ? 0.87 : 0.43,
      organColour: tones[tone] ?? '#fff5de',
    })
  }
  const traits = features + ' ' + habit
  const relief = smooth.has(bark)
    ? 0.61
    : ['cork', 'ironbark', 'block'].includes(bark)
      ? 1.81
      : bark === 'paper'
        ? 0.73
        : 1.31
  // Crown taper depends on clearance and girth rather than the random seed.
  const reach = widths.map(
    (w, i) => w * (1 + (i - 2) * (0.003 * (start - 26) - 0.04 * (radius / height - 2))),
  )
  arboretumCrowns[name] = crown(stem, reach, arch, forkLift, spire, tiers)
  arboretumLeaves[name] = profile
  arboretumRows.push([
    name,
    latin,
    conifer ? 'Conifer' : flowering ? 'Flowering' : 'Broadleaf',
    region,
    habitat,
    traits,
  ])
  const tips = features.includes('silver')
    ? '#c3d4ba'
    : features.includes('bronze')
      ? '#c98457'
      : conifer
        ? '#8bb46a'
        : features.includes('evergreen')
          ? '#9eb85e'
          : '#bfd765'
  // Needle and narrow strap cards have less projected area than a broad
  // blade. Dense, short shoots need a second tier of fans to close the crown.
  const narrow = width < 170 && size <= 23 && !conifer
  const short = conifer && size <= 21
  const fill = short || narrow
  const recipe = tree(
    101421 + index * 131,
    [
      height,
      radius / 100,
      start / 100,
      spread / 100,
      lift,
      branches,
      fill ? Math.min(10, forks + 1) : forks,
      bend,
      0.27 + bend * 0.67,
      droop,
    ],
    [
      shape,
      (size + (short ? 4 : narrow ? 5 : 0)) / 100,
      fill ? Math.min(1.73, density * 1.23) : density,
      leaf,
      tips,
    ],
    [
      bark,
      tint,
      relief,
      Math.min(1.55, 0.54 + radius / 84),
      habitat.includes('dry') ? 0.12 : habitat.includes('rainforest') ? 0.48 : 0.26,
    ],
  )
  arboretumPresets[name] = { ...recipe, ...extra }
}

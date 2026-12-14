import { nature } from './catalog.js'
import { makeBrush } from './brush.js'
import { cactus, succulent } from './arid.js'
import { bamboo, tropical, climbers } from './canopy.js'
import { fungi, timber, litter, moss } from './forest-floor.js'
import { herbs, plantations, landscaping } from './garden.js'
import { water, carnivores } from './water.js'
import { berries, kitchen } from './edible.js'
import { epiphytes } from './epiphytes.js'
import { carpets } from './carpets.js'
import { woodlandFungi } from './woodland-fungi.js'
import { marshes } from './marsh.js'
import { tideline } from './tideline.js'
import { reef } from './reef.js'
import { frailejon, paramoBamboo } from './paramo.js'
import { brazilForms } from './brazil.js'
import { thicketForms } from './thicket.js'
import { outcropForms } from './outcrops.js'
import { flowerForms } from './madagascar-flowers.js'
import { wetlandForms } from './madagascar-water.js'
import { understoryForms } from './understory.js'
import { groundForms } from './ecuador-ground.js'
import { orchidForms } from './ecuador-orchids.js'
import { epiphyticForms } from './ecuador-epiphytes.js'
import { fernForms } from './ecuador-ferns.js'
const byForm = {
  ...fernForms,
  ...epiphyticForms,
  ...orchidForms,
  ...groundForms,
  ...understoryForms,
  ...wetlandForms,
  ...flowerForms,
  ...outcropForms,
  ...thicketForms,
  ...brazilForms,
  espeletia: frailejon,
  pycnophylla: frailejon,
  chusquea: paramoBamboo,
}
const special = { reef, tideline, marshes, woodlandFungi, carpets, epiphytes, berries, kitchen }
const generators = {
  cactus,
  succulent,
  bamboo,
  tropical,
  climber: climbers,
  fungus: fungi,
  moss,
  debris: (b) => (b.m.traits.startsWith('deadwood') ? timber(b) : litter(b)),
  herb: herbs,
  ornamental: herbs,
  scrub: herbs,
  plantation: plantations,
  landscaping,
  marine: water,
  aquatic: water,
  carnivorous: carnivores,
}
export function growNature(p, batch, rng) {
  const m = nature[p.species]
  const brush = makeBrush(batch, p, m, rng)
  const generate = byForm[m.form] ?? special[m.collection] ?? generators[m.kind]
  generate(brush)
  return brush.finish()
}

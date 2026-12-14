import { broadleaves } from './plants/broadleaves.js'

// The same low-frequency height field drives the mesh and the PBR maps.
// Integer periods and a sinusoidal bias keep both axes seamless.
const { abs, sin, cos, PI, round, max, min, floor } = Math
const clamp = (n) => min(1, max(0, n))
const ridge = (t) => abs(t - round(t)) * 2
const cut = (d, width) => {
  const t = clamp(1 - abs(d) / width)
  return t * t * (3 - 2 * t)
}
const shelled = new Set(['spotted', 'lace', 'scribbly', 'scroll', 'ribbon'])
// Only use a species treatment while its native bark is selected. A change
// in the designer to a different bark family always uses that family's field.
const nativeBark = {
  'European Beech': 'smooth',
  'American Beech': 'smooth',
  'European Hornbeam': 'smooth',
  'African Baobab': 'smooth',
  'Grandidier’s Baobab': 'smooth',
  'Indian Banyan': 'smooth',
  'Moreton Bay Fig': 'smooth',
  'Sacred Fig': 'smooth',
  'Silk Floss Tree': 'smooth',
  'Blue Palo Verde': 'smooth',
  'Fever Tree': 'smooth',
  'Common Box': 'smooth',
  'Sugar Maple': 'shaggy',
  'Silver Maple': 'shaggy',
  'Red Maple': 'lenticel',
  'Japanese Maple': 'lenticel',
  'Tibetan Cherry': 'satin',
  'Paperbark Maple': 'scroll',
  'Andean Polylepis': 'scroll',
  'Sweet Chestnut': 'reticulate',
  'American Elm': 'reticulate',
  'Black Walnut': 'reticulate',
  'Northern Red Oak': 'reticulate',
  'Weeping Willow': 'reticulate',
  'Eastern Cottonwood': 'diamond',
  'Small-leaved Lime': 'diamond',
  'Golden Ash': 'diamond',
  'American Sycamore': 'lace',
  'Scribbly Gum': 'scribbly',
  'Fiddle-leaf Fig': 'fine',
  Lancewood: 'fine',
  'Lilly Pilly': 'fine',
  'Sweet Orange': 'fine',
  Tawa: 'fine',
  'Chilean Firebush': 'fine',
  'Golden Wattle': 'fine',
  'Golden Chain Tree': 'fine',
  'Persian Silk Tree': 'fine',
  Tualang: 'fine',
  'Silver Birch': 'paper',
  'Paper Birch': 'paper',
  'River Birch': 'paper',
  'Mountain Birch': 'paper',
  'Himalayan Birch': 'scroll',
  'Quaking Aspen': 'lenticel',
  Ginkgo: 'reticulate',
  'European Larch': 'scaly',
  'Japanese Larch': 'scaly',
  Tamarack: 'scaly',
  'Bald Cypress': 'fibrous',
  'Dawn Redwood': 'fibrous',
  'Coast Redwood': 'fibrous',
  'Giant Sequoia': 'fibrous',
}

const nativeFinish = {
  smooth: 'fluted',
  lenticel: 'banded',
  satin: 'banded',
  scroll: 'curled',
  lace: 'patchy',
  spotted: 'patchy',
  scribbly: 'patchy',
  shaggy: 'ridged',
  reticulate: 'ridged',
  diamond: 'ridged',
  fine: 'fine-grain',
}
export function structure(type, field, settings) {
  const pattern = nativeBark[settings.species] === type ? settings.species : type
  const treatment = pattern !== type && broadleaves[pattern] ? nativeFinish[type] : pattern
  const { noise, cells } = field
  const scale = settings.grooveScale ?? 1
  const depth = settings.grooveDepth ?? 1
  const period = (n) => min(255, max(2, round(n / scale)))
  const w = period(13),
    h = period(9)
  return (sample, s, t) => {
    const { x, y, chip, grain, grit, face, drift } = sample
    const u = x * w,
      v = y * h
    let channel = 0,
      lift = 0,
      stain = 0,
      fleck = 0
    // Directional cracks, cross fractures and their raised shoulders.
    switch (treatment) {
      case 'fluted': {
        // Shallow vertical folds appear under a smooth outer skin.
        const horn = pattern === 'European Hornbeam'
        const flutes = noise(x, y, period(horn ? 13 : 8), period(horn ? 2 : 3))
        const wrinkle = noise(s, t + 0.012 * drift + 0.004 * grain, period(13), period(85))
        const fold = cut(flutes - 0.23, 0.22)
        const line = clamp((wrinkle + 0.065 * grit - 0.76) * 7)
        const mottling = noise(x, y, period(13), period(16))
        channel = 0.18 * line + (horn ? 0.28 : 0.104) * fold
        lift = (horn ? 0.39 : 0.14) * (flutes - 0.5) + 0.039 * wrinkle
        stain = 0.24 * (flutes - 0.5) + 0.153 * (mottling - 0.5) - 0.117 * line
        if (pattern === 'Fever Tree' || pattern === 'Blue Palo Verde')
          stain += 0.12 * cut(mottling - 0.68, 0.19)
        break
      }
      case 'banded': {
        const satin = pattern === 'Tibetan Cherry'
        const yy = t + 0.016 * drift + 0.006 * grain + 0.002 * grit
        const mark = noise(s, yy, period(satin ? 8 : 21), period(satin ? 73 : 109))
        const dash = clamp((mark + 0.039 * grit - 0.703) * 9)
        const lip = cut(mark - 0.694, 0.091)
        const stripe = noise(s, yy, period(3), period(31))
        const crack =
          pattern === 'Red Maple'
            ? cut(cells(x, y, period(15), period(4)), 0.25) * clamp(0.37 - 1.45 * drift)
            : 0
        channel = 0.38 * dash + crack
        lift = 0.13 * lip + 0.12 * (stripe - 0.5) + 0.06 * grain
        stain = (satin ? 0.55 : 0.136) * (stripe - 0.5) + lip * (satin ? 0.4 : 0.17) - 0.26 * dash
        fleck = lip
        break
      }
      case 'curled': {
        const maple = pattern === 'Paperbark Maple'
        const layer =
          noise(x, y, period(maple ? 11 : 18), period(maple ? 9 : 13)) + 0.17 * chip + 0.074 * grit
        const phase = layer * 2.92
        const seam = cut(ridge(phase), 0.26)
        const flap = cut(ridge(phase - 0.105), 0.21)
        channel = 0.61 * seam
        lift = 0.24 * (phase - floor(phase)) + 0.122 * flap
        stain = 0.63 * (layer - 0.5) + 0.21 * flap - 0.19 * seam
        fleck = clamp(1.6 * layer - 0.32)
        break
      }
      case 'patchy': {
        // Overlapping islands of shed bark. Use a separate low-frequency
        // field for the age of the exposed skin, so spots have several tones.
        const plane = pattern === 'American Sycamore'
        const track = pattern === 'Scribbly Gum'
        const patch =
          noise(x, y, period(plane ? 8 : 9), period(plane ? 11 : 5)) + 0.119 * chip + 0.042 * grit
        const stage = clamp(patch) * 3.99
        const lip = cut(ridge(stage), 0.22)
        const tone = floor(stage) / 3
        channel = 0.133 * lip
        lift = 0.129 * tone + 0.065 * lip
        stain = (tone - 0.5) * (track ? 0.29 : plane ? 0.64 : 0.57) + 0.12 * drift
        fleck = tone
        if (track) {
          // Sinuous, interrupted galleries wander across pale inner bark.
          const path =
            s * period(5) +
            0.42 * sin(12 * PI * t + 1.4 * drift) +
            0.128 * sin(36 * PI * t) +
            0.28 * grain
          const ink = cut(ridge(path), 0.095) * clamp((noise(s, t, period(9), period(7)) - 0.45) * 9)
          stain -= 0.68 * ink
          channel += 0.31 * ink
        }
        break
      }
      case 'ridged': {
        const shag = type === 'shaggy',
          oak = pattern === 'Northern Red Oak',
          diamond = pattern === 'Golden Ash'
        const seam = cells(
          x + 0.011 * chip,
          y,
          period(oak ? 14 : shag ? 20 : 17),
          period(shag ? 4 : diamond ? 9 : 5),
        )
        const cutout = noise(x, y, period(37), period(7)) + 0.11 * grit
        const stripe = clamp((cutout - 0.69) * 7)
        const rim = cut(seam - 0.26, 0.23)
        channel = clamp(0.89 * cut(seam, shag ? 0.24 : 0.32) + 0.26 * stripe)
        lift = 0.177 * rim + 0.15 * grain + 0.1 * (cutout - 0.5)
        stain = (oak ? 0.37 : 0.18) * (cutout - 0.45) + 0.15 * grain
        if (shag) {
          const split =
            cut(ridge(t * period(9) + 0.67 * grain + 0.14 * chip), 0.31) * clamp(1.18 * cutout)
          channel += 0.53 * split
          lift += 0.16 * split
        }
        // Interrupted pale ridges on Northern Red Oak.
        if (oak) stain += 0.24 * rim * clamp(1.3 * cutout)
        if (diamond) channel = max(channel, 0.41 * cut(ridge(u + 0.73 * grain + v), 0.26))
        break
      }
      case 'fine-grain': {
        const crack = cells(x, y, period(28), period(9))
        const slit = noise(s, t + 0.01 * grain, period(28), period(118))
        const dash = clamp((slit - 0.78) * 8)
        channel = 0.39 * cut(crack, 0.16) * clamp(0.58 + 0.93 * drift) + 0.19 * dash
        lift = 0.09 * grain + 0.051 * chip
        stain = -0.2 * dash + 0.12 * grain + 0.19 * (face - 0.5)
        break
      }
      case 'Silver Birch':
      case 'Paper Birch':
      case 'River Birch':
      case 'Mountain Birch':
      case 'Himalayan Birch':
      case 'Quaking Aspen': {
        // Fine pores follow the circumference, even where a knot bends the grain.
        const yy = t + 0.016 * drift + 0.006 * grain + 0.0018 * grit
        const aspen = pattern === 'Quaking Aspen',
          river = pattern === 'River Birch',
          smooth = pattern === 'Himalayan Birch'
        const lenticel = noise(s, yy, period(smooth ? 11 : aspen ? 28 : 17), period(134))
        const dash = clamp((lenticel + 0.078 * chip - (aspen ? 0.77 : 0.735)) * 9)
        lift = 0.047 * cut(lenticel - 0.71, 0.09) + 0.025 * chip
        if (aspen) {
          const eye = clamp(sample.wound + sample.core)
          channel = 0.26 * dash + 0.39 * eye
          stain = -0.29 * dash - 0.54 * eye - 0.21 * sample.collar
          break
        }
        // Staggered sheets expose cinnamon underbark on River Birch and
        // darker persistent patches on Silver and Mountain Birch.
        const silver = pattern === 'Silver Birch',
          mountain = pattern === 'Mountain Birch'
        const sheet =
          noise(
            x,
            yy + (river ? 0.039 : 0.013) * chip,
            period(river ? 11 : 6),
            period(smooth ? 9 : 15),
          ) +
          (river ? 0.33 : 0.122) * chip +
          0.096 * grit
        const tear = river ? 0.55 : mountain ? 0.64 : silver ? 0.73 : 0.775
        const peeled = clamp((sheet - tear) * 18)
        const edge = cut(sheet - tear, 0.053)
        const lip = cut(sheet - tear + 0.07, 0.086)
        const dark = smooth ? 0.12 : river ? 0.19 : mountain ? 0.55 : silver ? 0.51 : 0.19
        channel = 0.39 * dash + (river ? 0.62 : 0.3) * edge + dark * 0.53 * peeled
        lift += (river ? 0.22 : smooth ? 0.036 : 0.11) * lip - 0.067 * peeled
        stain = -dark * peeled - 0.3 * dash + 0.1 * lip - 0.047 + 0.12 * (sheet - 0.5)
        fleck = peeled
        break
      }
      case 'Ginkgo':
      case 'Coast Redwood':
      case 'Giant Sequoia':
      case 'Dawn Redwood':
      case 'Bald Cypress': {
        // Deep, long furrows divide into narrow stringy splinters. Ginkgo
        // breaks up into shorter, branching ridges with a less fibrous face.
        const giant = pattern === 'Giant Sequoia',
          dawn = pattern === 'Dawn Redwood'
        const bald = pattern === 'Bald Cypress',
          ginkgo = pattern === 'Ginkgo'
        const grooves = cells(
          x,
          y,
          period(giant ? 10 : dawn ? 19 : bald ? 22 : ginkgo ? 16 : 14),
          period(ginkgo ? 5 : bald ? 4 : 2),
        )
        const seam = cut(grooves, giant ? 0.43 : bald ? 0.24 : 0.32)
        const ribs = noise(
          x + 0.006 * chip,
          y,
          period(ginkgo ? 34 : giant ? 77 : 96),
          period(dawn ? 13 : 7),
        )
        const split = cut(ribs - 0.78, 0.17)
        channel = clamp(0.91 * seam + 0.33 * split)
        lift = 0.14 * cut(grooves - 0.31, 0.3) + (ginkgo ? 0.17 : 0.34) * (ribs - 0.5)
        stain = 0.18 * grain + 0.26 * (ribs - 0.5) - 0.08 * seam
        break
      }
      case 'European Larch':
      case 'Japanese Larch':
      case 'Tamarack': {
        const fine = pattern === 'Tamarack',
          flaky = pattern === 'Japanese Larch'
        const plate = cells(
          x + 0.008 * chip,
          y,
          period(fine ? 24 : flaky ? 19 : 14),
          period(fine ? 17 : flaky ? 10 : 6),
        )
        const scaleEdge = cut(plate, flaky ? 0.21 : 0.29)
        const flake = clamp((noise(x, y, period(14), period(21)) + 0.1 * grit - 0.61) * 7)
        channel = clamp(scaleEdge * 0.91 + 0.27 * flake)
        lift = 0.16 * face + 0.11 * chip + (flaky ? 0.21 : 0.09) * cut(plate - 0.24, 0.21)
        fleck = flake
        stain = 0.24 * grain + 0.16 * chip - 0.17 * flake
        break
      }
      case 'block': {
        const col = u + 0.21 * grain + 0.06 * chip
        const cross = v + 0.54 * noise(Math.floor(col) / w, y, w, 3) + 0.075 * chip
        channel = max(cut(ridge(col), 0.25), cut(ridge(cross), 0.21))
        lift = 0.18 * min(ridge(col), ridge(cross))
        break
      }
      case 'diamond': {
        const a = ridge(u + v + 0.49 * noise(x, y, w, h)),
          b = ridge(u - v + 0.45 * grain + 0.36 * noise(x, y, w, 4))
        channel = max(cut(a, 0.36) * clamp(1.1 + 1.14 * grain), cut(b, 0.31) * clamp(0.98 - 1.13 * chip))
        lift = 0.24 * a * b
        break
      }
      case 'cork': {
        const fissure = cells(x + 0.012 * chip, y, period(10), period(5))
        const fissure2 = cells(x, y, period(26), period(21))
        channel = min(1, cut(fissure, 0.31) + 0.54 * cut(fissure2, 0.2))
        lift = 0.19 * face + 0.22 * grain + 0.2 * chip
        fleck = 0.38 * cut(fissure2 - 0.14, 0.095)
        break
      }
      case 'reticulate': {
        const net = cells(x + 0.021 * sin(y * PI * 4), y, period(17), period(5))
        const fork = cells(x, y, period(28), period(8))
        channel = max(cut(net, 0.27), cut(fork, 0.17) * (0.53 + 0.65 * grain))
        lift = 0.2 * cut(net - 0.24, 0.26)
        break
      }
      case 'ironbark':
      case 'box':
      case 'stringybark':
      case 'fibrous':
      case 'shaggy': {
        const iron = type === 'ironbark',
          string = type === 'stringybark',
          shag = type === 'shaggy',
          box = type === 'box'
        const len = shag ? 2 : box ? 8 : iron ? 4 : 3
        const seam = cells(x, y, period(iron ? 17 : shag ? 10 : box ? 23 : 31), period(len))
        const fibres = noise(x + 0.002 * grit, y, period(string ? 118 : 64), period(string ? 4 : 9))
        const tear = cut(ridge((shag ? 1 : 3) * v + 0.5 * grain + 0.1 * chip), shag ? 0.29 : 0.18)
        channel = cut(seam, iron ? 0.38 : box ? 0.24 : 0.2)
        if (iron) {
          channel = clamp(channel + 0.3 * cut(fibres - 0.41, 0.18) + 0.26 * tear)
          lift = 0.26 * face + 0.12 * chip
          stain = -0.16 + 0.2 * grain
        } else if (box) {
          channel = max(channel, 0.65 * tear)
          lift = 0.16 * chip + 0.12 * fibres
          stain = 0.1 * grain + 0.11 * face
        } else if (shag) {
          channel = max(channel, tear * (0.65 + grain * 0.66))
          lift = 0.33 * (v + 0.5 * grain - floor(v + 0.5 * grain)) + 0.19 * face
          fleck = 0.64 * tear
        } else {
          const loose = cut(fibres - 0.53, string ? 0.12 : 0.24)
          lift = (string ? 0.49 : 0.29) * (fibres - 0.5) + 0.09 * face
          channel = clamp(channel * (string ? 0.62 : 0.35) + 0.37 * loose)
          stain = string ? 0.31 * grain + 0.22 * loose : 0.14 * face
        }
        break
      }
      case 'scaly': {
        const q = u + 0.26 * sin(v * 2 * PI)
        const lip = ridge(v + 0.39 * ridge(q) ** 2 + 0.22 * chip)
        channel = max(cut(lip, 0.26), 0.62 * cut(ridge(q), 0.23))
        lift = 0.19 * face + 0.17 * cut(lip - 0.32, 0.31)
        stain = 0.14 * cos(2 * PI * v)
        break
      }
      case 'satin':
      case 'lenticel':
      case 'smooth': {
        const yy = y - 0.048 * grain - 0.012 * chip + 0.01 * drift
        const lines = noise(x, yy, period(type === 'satin' ? 10 : 24), period(90))
        const pore = clamp((lines + 0.08 * grit - 0.7) * 8)
        const rim = cut(lines - 0.7, 0.092)
        const strength = type === 'smooth' ? 0.17 : type === 'satin' ? 0.68 : 1
        lift = strength * (0.1 * rim + 0.071 * noise(x, yy, 6, period(148))) + 0.065 * grain
        channel = pore * 0.46 * strength
        stain =
          type === 'satin'
            ? 0.23 * noise(x, yy, 3, period(92)) - 0.18 * pore
            : 0.12 * drift - 0.22 * pore * strength
        break
      }
      default: {
        if (!shelled.has(type)) return
        const sheet = type === 'scroll',
          long = type === 'ribbon',
          pale = type === 'scribbly'
        const pattern =
          type === 'lace'
            ? cells(x, y, w, h) * 0.48 + 0.3 * face + 0.14 * grain
            : noise(x, y, period(long ? 21 : sheet ? 6 : 8), period(long ? 3 : sheet ? 14 : 7)) +
              0.18 * chip +
              0.07 * grit
        const terrace = pattern * (type === 'lace' ? 6 : sheet ? 3 : 4)
        const boundary = cut(ridge(terrace), sheet ? 0.37 : 0.2)
        const layer = clamp((floor(terrace) + 0.5) / 4)
        channel = boundary * (sheet ? 0.54 : long ? 0.39 : 0.115)
        lift = (sheet ? 0.3 : long ? 0.18 : 0.062) * layer + 0.12 * cut(ridge(terrace) - 0.27, 0.2)
        stain = (layer - 0.45) * (pale ? 0.32 : long ? 0.87 : 1.12)
        fleck = 1 - layer
        if (pale) {
          // A wandering larval gallery doubles back in a narrow, broken band.
          const line = u + 0.32 * sin(2 * PI * v) + 0.085 * sin(6 * PI * v) + 0.4 * grain
          const track = cut(ridge(line), 0.1) * clamp((noise(x, y, w, 4) - 0.62) * 10)
          stain -= track * 0.73
          channel += track * 0.24
        }
      }
    }
    sample.groove = clamp(channel)
    sample.relief = sample.scar + depth * (lift - 0.56 * channel + 0.1 * (face - 0.5))
    sample.stain = stain
    sample.fleck = fleck
  }
}

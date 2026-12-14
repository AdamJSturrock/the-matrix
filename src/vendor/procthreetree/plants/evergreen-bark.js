import { evergreenPresets } from './evergreens.js'

const { abs, sin, cos, PI, round, max, min, floor } = Math
const clamp = (x) => max(0, min(1, x))
const band = (x, width) => {
  const f = clamp(1 - abs(x - round(x)) / width)
  return f * f * (3 - 2 * f)
}

// Coordinates wrap once along each UV axis. Keep the height used by the
// trunk vertices in sync with the colour, cavity and normal maps.
export function evergreenBark(type, settings, { noise, cells }) {
  const name = settings.species
  if (evergreenPresets[name]?.barkType !== type) return
  const period = (n) => min(253, max(2, round(n / (settings.grooveScale ?? 1))))
  const depth = settings.grooveDepth ?? 1
  const phoenix = name === 'Canary Island Date Palm' || name === 'Date Palm'
  const royal = name === 'Cuban Royal Palm'
  const washingtonia = name === 'California Fan Palm'
  const silver = name === 'Silver Tree Fern'
  const fern = silver || name === 'Tasmanian Tree Fern'
  const puzzle = name === 'Monkey Puzzle'
  const kauri = name === 'Kauri'
  const quiver = name === 'Quiver Tree'
  const yew = name === 'English Yew'
  const joshua = name === 'Joshua Tree'
  return (s, u, v) => {
    const { grain, chip, grit, drift, face, x, y } = s
    let cut = 0,
      lift = 0,
      colour = 0,
      flake = 0
    if (phoenix || name === 'Bismarck Palm' || name === 'Doum Palm' || fern) {
      // Staggered leaf bases. Two crossing families of diagonals give a
      // continuous spiral of sockets without a step at a texture boundary.
      const canary = name === 'Canary Island Date Palm'
      const rows = period(fern ? 4 : canary ? 6 : 8)
      const cols = period(fern ? 7 : canary ? 3 : 4)
      const across = cols * (u + 0.074 * grain + 0.037 * chip) + 0.06 * grit + 0.14 * drift
      const along = rows * (v + 0.034 * drift + 0.021 * grain + 0.011 * chip) + 0.05 * grit
      const bow = (canary ? 0.071 : 0.049) * cos(4 * PI * across) + 0.041 * sin(2 * PI * along)
      const a = across + along + bow,
        b = along - across + bow
      const outer = max(band(a, 0.14), band(b, 0.14))
      const bevel = max(band(a - 0.1, 0.18), band(b - 0.1, 0.18))
      const top = a - floor(a) + b - floor(b) - 1
      const fibres = noise(x + 0.015 * sin(4 * PI * y), y, period(85), period(7)) - 0.5
      if (fern) {
        const sheath = clamp(1.33 - abs(a - floor(a) - b + floor(b)) * 2.6)
        cut = 0.47 * outer + 0.22 * (1 - sheath)
        lift = 0.23 * bevel + 0.21 * sheath + 0.31 * fibres
        colour = 0.66 * fibres + 0.18 * top + (silver ? 0.39 : 0.24) * bevel - 0.21 * outer
        flake = bevel * sheath
      } else {
        cut = (phoenix ? 0.76 : 0.46) * outer
        lift = 0.186 * bevel + 0.194 * top + 0.19 * fibres
        colour = 0.27 * top + 0.31 * bevel - 0.24 * outer + 0.43 * fibres + 0.53 * drift
        flake = clamp(0.5 + 0.46 * top - outer)
      }
    } else if (type === 'ringed' || royal || name === 'Siberian Fir' || name === "Dragon's Blood Tree") {
      const fir = name === 'Siberian Fir'
      const dragon = name === "Dragon's Blood Tree"
      const wine = name === 'Chilean Wine Palm'
      const traveller = name === 'Traveller’s Tree'
      const rows = period(royal ? 9 : fir ? 16 : traveller ? 8 : wine ? 15 : 12)
      const interruption = noise(u, v, period(9), period(14))
      const lines =
        rows * v +
        0.31 * grain +
        0.096 * chip +
        0.042 * grit +
        0.23 * drift +
        (traveller ? 0.51 * cos(2 * PI * u) : 0)
      const coverage = dragon || fir ? clamp(6 * interruption - 3.51) : 0.67 + 0.46 * interruption
      const scar = band(lines, royal ? 0.079 : 0.14) * coverage
      const lip = band(lines - 0.105, 0.125) * coverage
      const checks =
        band(period(washingtonia ? 26 : 17) * x + 0.18 * chip, 0.119) * clamp(3 * drift + 0.22)
      cut = (royal ? 0.24 : 0.56) * scar + (royal || fir ? 0.03 : 0.28) * checks
      lift = (royal ? 0.032 : 0.106) * lip + 0.058 * grain + 0.075 * drift
      colour = 0.17 * lip - 0.22 * scar + 0.142 * drift + 0.19 * (interruption - 0.5) - 0.1 * checks
      if (dragon) {
        const fissure = cells(x, y, period(12), period(4))
        const seam = clamp(1 - 6 * fissure) * clamp(0.48 - 1.62 * drift)
        cut += 0.68 * seam
        colour -= 0.19 * seam
      }
      flake = lip
    } else if (puzzle || kauri || quiver || name === 'Outeniqua Yellowwood') {
      // Blocky persistent scales on Araucaria, thin exfoliating flakes on
      // kauri and dry, ochre sheets separating from the quiver tree trunk.
      const islands =
        noise(x, y, period(kauri ? 8 : quiver ? 9 : 8), period(quiver ? 7 : 8)) +
        0.12 * chip +
        0.049 * grit
      const plate = islands * (kauri ? 3.7 : 3.1)
      const seam = puzzle ? clamp(1 - 5.1 * cells(x, y, period(9), period(12))) : band(plate, 0.112)
      const lip = puzzle
        ? clamp(1 - abs(cells(x, y, period(9), period(12)) - 0.21) * 7)
        : band(plate - 0.09, 0.108)
      const age = puzzle ? face : floor(plate) / 3
      const scale = quiver ? 0.72 : puzzle ? 0.92 : kauri ? 0.34 : 0.56
      cut = scale * seam
      lift = 0.155 * lip + 0.14 * age + 0.09 * chip
      colour = (age - 0.5) * (kauri ? 0.33 : 0.46) + 0.23 * lip - 0.21 * seam
      flake = clamp(age + lip * 0.41)
    } else {
      const windmill = name === 'Windmill Palm'
      const cabbage = name === 'Cabbage Tree'
      const monterey = name === 'Monterey Cypress'
      const folds = period(yew ? 7 : monterey ? 12 : 18) * x + 0.43 * drift + 0.083 * chip
      const split = band(folds, 0.175) * clamp(0.93 + 1.15 * grain)
      const rim = band(folds - 0.136, 0.19)
      const fibre = noise(x + 0.013 * grain, y, period(82), period(6)) - 0.5
      if (windmill) {
        // Interlaced remnants of torn leaf sheaths.
        const locks =
          band(37 * x + 15 * y + 0.48 * drift, 0.22) + band(48 * x - 17 * y + 0.64 * grain, 0.18)
        cut = 0.34 * split + 0.13 * locks
        lift = 0.25 * fibre + 0.13 * locks
        colour = 0.52 * fibre + 0.19 * locks + 0.18 * grain - 0.15
      } else if (yew) {
        const skin = 2.67 * (noise(x, y, period(13), period(3)) + 0.088 * chip)
        const flap = band(skin - 0.105, 0.135)
        cut = 0.44 * band(skin, 0.14) + 0.33 * split
        lift = 0.21 * flap + 0.19 * rim
        flake = clamp(floor(skin) * 0.45)
        colour = 0.31 * flap + 0.46 * fibre + 0.41 * (flake - 0.48)
      } else {
        const cross =
          band(y * period(cabbage ? 19 : joshua ? 11 : 6) + 0.69 * grain + 0.26 * chip, 0.13) *
          clamp(0.59 - 1.27 * drift)
        cut = 0.67 * split + (cabbage ? 0.62 : 0.34) * cross
        lift = 0.17 * rim + 0.22 * fibre + 0.086 * (face - 0.5)
        colour = 0.16 * rim + 0.46 * fibre + 0.21 * drift - 0.21 * cross
        flake = rim
      }
    }
    s.groove = clamp(cut)
    s.relief = s.scar + depth * (lift - 0.57 * cut)
    s.stain = colour
    s.fleck = flake
  }
}

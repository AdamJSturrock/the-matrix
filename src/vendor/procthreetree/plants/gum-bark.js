// Scales are whole numbers of shedding patches around and along a tile.
// Contrast controls how far the exposed and retained layers differ in value.
// The editor's bark colour remains the base pigment for every layer.
const shed = (type, across, along, contrast, warm, cool) => ({
  type,
  across,
  along,
  contrast,
  warm,
  cool,
})
const pale = shed('smooth', 5, 3, 0.19, 0.065, 0.07)
const blue = shed('spotted', 6, 3, 0.42, 0.077, 0.136)
const skins = {
  'River Red Gum': shed('spotted', 6, 3, 0.55, 0.169, 0.148),
  'Blakely’s Red Gum': blue,
  'Snow Gum': shed('spotted', 7, 2, 0.57, 0.224, 0.22),
  'Sydney Red Gum': shed('spotted', 5, 4, 0.38, 0.143, 0.081),
  'Spotted Gum': shed('spotted', 13, 10, 0.65, 0.066, 0.145),
  'Ghost Gum': shed('spotted', 5, 2, 0.079, 0.023, 0.02),
  'Mountain Grey Gum': blue,
  Karri: shed('spotted', 4, 2, 0.42, 0.164, 0.14),
  'Salmon Gum': shed('satin', 5, 2, 0.26, 0.147, 0.065),
  'Lemon-scented Gum': pale,
  'Mountain Gum': pale,
  'Yellow Gum': pale,
  Wandoo: shed('smooth', 6, 3, 0.3, 0.095, 0.078),
  'Forest Red Gum': shed('mottled', 6, 3, 0.47, 0.115, 0.126),
}

export function gumSkin(type, species) {
  const skin = skins[species]
  return skin?.type === type ? skin : null
}

export function shedBark(skin, { noise }, settings) {
  if (!skin) return null
  const period = (n) => Math.max(2, Math.round(n / (settings.grooveScale ?? 1)))
  const nx = period(skin.across),
    ny = period(skin.along)
  const depth = settings.grooveDepth ?? 1
  return (sample, u, v) => {
    // Two spatial scales break up the edges of the larger flakes. Their
    // exposed rims drive both the relief field and the painted highlights.
    const { drift, grain, chip, grit, scar } = sample
    const x = u + 0.049 * drift + 0.014 * grain + 0.005 * chip
    const y = v + 0.083 * grain + 0.026 * chip
    const age =
      noise(x, y, nx, ny) * 0.76 + 0.24 * noise(x, y, nx * 3, ny * 3) + 0.037 * chip + 0.014 * grit
    const boundary = Math.min(Math.abs(age - 0.36), Math.abs(age - 0.58), Math.abs(age - 0.72))
    const edge = Math.max(0, 1 - 58 * boundary) ** 2
    const band = age < 0.36 ? 0 : age < 0.58 ? 0.46 : age < 0.72 ? 0.83 : 1
    sample.groove = edge * skin.contrast * 0.31
    sample.relief =
      scar + depth * (0.047 * drift + 0.016 * grain + skin.contrast * (0.133 * band - 0.09 * edge))
    sample.stain = skin.contrast * (band - 0.47 - 0.14 * edge)
    sample.fleck = band
  }
}

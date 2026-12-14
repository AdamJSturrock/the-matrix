import { meadowGrasses } from './meadow.js'
// Close flowers keep three whole-plant cutouts for distant LODs. The fourth
// quadrant is subdivided into opaque leaf, petal, marked petal and pollen
// surfaces. A single material can therefore serve both meshes and cards.
const { abs, sin, cos, exp, PI } = Math
export function flowerSurface(p, form, { n, height, albedo, orm }) {
  const size = n / 4
  const straight =
    ['iris', 'bract', 'torch', 'bells'].includes(form) || Object.hasOwn(meadowGrasses, p.species)
  for (let panel = 0; panel < 4; panel++)
    for (let j = 0; j < size; j++)
      for (let i = 0; i < size; i++) {
        const x = n / 2 + (panel % 2) * size + i,
          y = n / 2 + (panel >> 1) * size + j
        const k = y * n + x
        const u = ((i + 0.5) / size - 0.5) * 2.2,
          v = (j + 0.5) / size
        const grain = sin(i * 259.3 + j * 126.1 + p.seed) * sin(66 * i - 97 * j)
        const rib = exp(-abs(u) * 33)
        const veins = cos((u + 0.028 * sin(10 * v + u * 5)) * 44 + sin(u * 31))
        let shade = 0.91 + 0.041 * veins + 0.041 * grain + 0.032 * sin(12 * v + u * 6)
        let depth = 0.01 * veins + 0.01 * grain
        let mark = 0
        if (panel === 0) {
          const side = sin((straight ? u * 8 : v * 11 - abs(u) * 3) * PI) ** 10
          shade = 0.83 + 0.14 * rib + 0.11 * side + 0.05 * grain + 0.04 * veins
          depth = 0.13 * rib + 0.038 * side + 0.008 * grain
          if (form === 'trout' && sin(u * 9 + v * 7) * cos(v * 23 + sin(u * 13)) > 0.38) shade *= 0.65
        } else if (panel === 2) {
          if (p.species === 'Common Poppy') mark = 0.94 * exp(-((v - 0.21) ** 2 * 81 + u * u * 3.7))
          if (form === 'iris') {
            const line = abs(v - 0.32 - 0.18 * u * u - 0.015 * cos(u * 34))
            mark = Math.min(
              0.94,
              0.62 * exp(-line * 71) + 0.85 * exp(-line * 8) * Math.max(0, veins) ** 3,
            )
          } else if (form === 'lily') {
            const streak = sin(u * 19 + 1.3 * sin(6 * v + u * 2)) ** 12
            mark = v > 0.11 && v < 0.74 && sin(v * 27 + cos(u * 18) * 6) > 0.05 ? 0.95 * streak : 0
          } else if (form === 'fiveSpot') {
            const d = Math.hypot(u * 2.55, (v - 0.51) * 7.3)
            mark = Math.max(0, Math.min(1, (1 - d) * 13))
          } else if (form === 'trout') {
            mark = 0.82 * exp(-Math.abs(v - 0.21 - 0.09 * Math.abs(u)) * 43)
          } else if (form === 'eye') {
            mark = v < 0.42 + 0.04 * cos(u * 4) ? 0.95 : 0
            if (abs(u) < 0.3 && v > 0.29 && v < 0.4) mark = 0
          }
        } else if (panel === 3) {
          const bump =
            form === 'apple' || form === 'citrus'
              ? 0.35 + 0.48 * grain + 0.16 * sin(17 * u + sin(29 * u) + v * 3)
              : sin(u * 32) ** 2 * cos(v * 82) ** 2
          shade = 0.85 + 0.14 * bump + 0.055 * grain
          depth = 0.076 * bump
        }
        albedo[4 * k] = 255 * shade * (1 - 0.83 * mark)
        albedo[4 * k + 1] = 255 * shade * (1 - 0.98 * mark)
        albedo[4 * k + 2] = 255 * shade * (1 - 0.94 * mark)
        albedo[4 * k + 3] = 255
        height[k] = depth
        orm[4 * k] = 245
        orm[4 * k + 1] = 255 * ((p.leafRoughness ?? 0.25 + 0.55 * p.roughness) + 0.06 * grain)
        orm[4 * k + 3] = 255
      }
}

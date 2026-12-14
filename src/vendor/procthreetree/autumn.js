import { Color, MathUtils } from 'three'

const { clamp, smoothstep } = MathUtils
const otherForms = new Set([
  'pine',
  'needle',
  'scale',
  'frond',
  'pleated',
  'sword',
  'paddle',
  'succulent',
  'fern',
])

// Kerda uses its entire foliage mesh for flowers on bare green stems.
export const supportsAutumn = (p) =>
  !p.asset && !p.planes && p.species !== 'Kerda' && !otherForms.has(p.shape)

// A green texture multiplied by glTF vertex colours in [0, 1] cannot turn
// bright amber. Move the pigment into the mesh as autumn starts, leaving
// vein detail and blemishes on a pale, shared leaf texture.
export const autumnMix = (p) => (p.autumn && supportsAutumn(p) ? smoothstep(p.autumn, 0, 0.32) : 0)
export const parchment = [0.94, 0.88, 0.69]
const neutral = new Color().fromArray(parchment)

export function atlasColour(green, mix) {
  return green.convertLinearToSRGB().lerp(neutral, mix).convertSRGBToLinear()
}

export function autumnLeaves(p, noise, mixed) {
  const mix = autumnMix(p)
  if (!mix) return
  const mean = new Color(p.leaf).lerp(new Color(p.tips), mixed ? 0.015 : 0.3)
  const atlas = atlasColour(mean.clone(), mix)
  const gold = new Color('#e8b82e')
  const late = new Color(p.autumnColour)
  const colour = new Color()

  // Sample once at the petiole. Reuse the blade's existing random draw so a
  // colour edit cannot move a single twig or change the next leaf's wind phase.
  return (base, roll, tint, shade) => {
    const x = base.x / p.height,
      y = base.y / p.height,
      z = base.z / p.height
    const outer = Math.min(1, Math.hypot(x - p.lean * y, z - (p.leanZ ?? 0) * y) / p.spread)
    const high = clamp((y - p.start) / (1 - p.start), 0, 1)
    const patch = noise(x + z * 0.41, y + z * 0.57, 5, 5)
    const cluster = noise(z - x * 0.55, y + x * 0.3, 17, 15)
    const exposure = 0.32 * high + 0.16 * outer + 0.38 * patch + 0.2 * cluster
    const onset = clamp(0.99 - exposure - (roll - 0.5) * 0.13, 0.105, 0.77)
    const t = p.autumn - onset
    colour.copy(gold).lerp(late, smoothstep(t + (cluster - 0.5) * 0.18, 0.04, 0.37))
    const dry = smoothstep(t, 0.35, 0.76)
    colour.lerp(gold, 0.16 * (1 - dry) * (1 - roll * 0.7))
    colour.multiplyScalar(shade * (0.85 + 0.21 * roll) * (1 - dry * 0.41))
    tint.multiply(mean).lerp(colour, smoothstep(t, -0.09, 0.12))
    // Ease out the original highlights above 1 rather than clipping them
    // all on the first step of the slider.
    for (const c of ['r', 'g', 'b']) {
      const value = tint[c] / Math.max(0.001, atlas[c])
      tint[c] = value - mix * Math.max(0, value - 1)
    }
  }
}

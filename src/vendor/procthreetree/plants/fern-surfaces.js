// Three independent lamina samples plus one fibrous stipe share the fourth
// quadrant of the atlas. Card-only builds need that quadrant for another
// view, so use a bounded temporary swatch while projecting the plant.
const { abs, sin, cos, min, max, PI, exp } = Math
const clamp = (x) => min(1, max(0, x))
const ridge = (phase, power) => abs(cos(phase * PI)) ** power

export function fernSurfaces(out, p, { form }, { noise }, mesh) {
  const size = mesh ? out.n / 4 : min(64, out.n / 4)
  const stride = mesh ? out.n : 2 * size
  const origin = mesh ? out.n / 2 : 0
  const albedo = mesh ? out.albedo : new Uint8ClampedArray(stride * stride * 4)
  const orm = mesh ? out.orm : new Uint8ClampedArray(stride * stride * 4)
  const fan = form === 'delta' || form === 'pedatum'
  const strap = form === 'nest' || form === 'tongue'
  const broad = strap || form === 'blue' || form === 'paw'
  const wax = strap || form === 'paw' || form === 'leather'
  const dry = p.variant === 'dry'
  const roughness = 0.23 + 0.68 * p.roughness + (dry ? 0.12 : wax ? -0.074 : fan ? 0.05 : 0)
  const pairs = strap ? 39 : broad ? 24 : form === 'sword' ? 12 : 7
  for (let panel = 0; panel < 4; panel++) {
    const stem = panel === 2
    const ox = origin + (panel % 2) * size
    const oy = origin + (panel >> 1) * size
    for (let j = 0; j < size; j++) {
      // UVs include a 5% border. Continue the vein field through that
      // gutter so bilinear sampling at a panel boundary remains seamless.
      const longBlade = broad && !stem
      const y = (j + 0.5) / size
      const t = longBlade ? ((panel === 3 ? 2 : panel) + (y - 0.05) / 0.9) / 3 : y
      for (let i = 0; i < size; i++) {
        const u = (i + 0.5) / size
        const x = abs(2 * u - 1)
        const index = longBlade ? 0 : panel
        const a = u + 0.317 * index
        const b = longBlade ? 2.7 * t : t + 0.271 * index
        const pigment = noise(a, b, 5, 8) - 0.5
        const patches = noise(a, b, 14, 25) - 0.5
        const grain = noise(a, b, 73, 119) - 0.5
        const warp = 0.29 * pigment + 0.105 * patches
        const rib = stem || fan ? 0 : exp(-x * (broad ? 49 : 21)) * (1 - 0.68 * t)
        // Secondary veins leave the midrib at a shallow angle and fork
        // towards the margins. Maidenhair veins radiate from the petiole.
        const branch = stem
          ? 11 * u
          : fan
            ? 9 * u + 0.41 * sin(7 * u + panel) * t
            : t * (pairs + index * 0.63) -
              x * (broad ? 4.55 : 1.7) * (1.22 - 0.52 * x) +
              0.34 * sin(17 * t + index)
        const fork = fan ? t : x
        const vein =
          p.veins *
          (ridge(branch + warp, 14) * (0.87 - 0.36 * fork) +
            0.48 * ridge(2 * (branch + warp) + 0.42 * fork, 11) * fork)
        const edge = stem ? 0 : clamp((x - 0.73) * 4 + patches) * (0.6 + 0.37 * sin(18 * t + index))
        const speckle = noise(a, b, 37, 64)
        const fleck = clamp((speckle + 0.34 * patches + 0.19 * pigment - 0.88) * 9)
        const wear = stem ? 0 : p.spots * (fleck + edge * (0.54 + patches) + (dry ? 0.29 : 0))
        const lift = p.veins * rib
        const shade =
          0.87 +
          0.18 * pigment +
          0.12 * patches +
          0.056 * grain +
          (broad ? 0.21 : 0.14) * vein +
          (form === 'nest' ? -0.53 : 0.26) * lift -
          0.046 * edge
        const warmth = 0.074 * pigment + 0.056 * patches + 0.05 * vein
        const pixel = (oy + j) * stride + ox + i
        const k = 4 * pixel
        albedo[k] = 255 * (shade + warmth + 0.12 * wear)
        albedo[k + 1] = 255 * (shade - 0.34 * wear)
        albedo[k + 2] = 255 * (shade - warmth - 0.37 * wear)
        albedo[k + 3] = 255
        orm[k] = 255 * (0.96 + 0.04 * patches - 0.07 * wear)
        orm[k + 1] =
          255 * (roughness + 0.14 * pigment + 0.11 * patches + 0.09 * grain + 0.12 * wear - 0.042 * vein)
        orm[k + 3] = 255
        if (mesh)
          out.height[pixel] =
            0.009 * grain +
            (broad ? 0.04 : 0.023) * vein +
            0.11 * lift +
            0.027 * patches +
            0.035 * pigment -
            0.021 * wear
      }
    }
  }
  return { albedo, orm, stride, origin, scale: size * 4 }
}

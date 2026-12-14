// The same schema is used by the editor, the baker and the atlas loader.
// Keep the original hemisphere and single reprojection as the default.
export const impostorDefaults = Object.freeze({
  grid: 5,
  tile: 192,
  supersample: 2,
  viewsPerFrame: 2,
  padding: 2,
  pivot: 'bounds',
  yaw: 0,
  pitch: 0,
  captureCutoff: 0.43,
  normalStrength: 1,
  occlusion: 0.55,
  blend: 'triangle',
  parallax: 'single',
  iterations: 3,
  parallaxScale: 1,
  alphaMode: 'cutout',
  cutoff: 0.39,
  softness: 0.22,
  depthMode: 'surface',
  brightness: 1,
  saturation: 1,
  backlight: 0,
  specular: 1,
  roughnessBias: 0,
  fade: 1,
  channels: 'packed',
})
export const impostorLimits = {
  viewsPerFrame: [1, 12, 1],
  padding: [1, 12, 1],
  yaw: [-180, 180, 1],
  pitch: [-85, 85, 1],
  captureCutoff: [0.01, 0.99, 0.01],
  normalStrength: [0, 2, 0.01],
  occlusion: [0, 1, 0.01],
  iterations: [2, 6, 1],
  parallaxScale: [0, 1.5, 0.01],
  cutoff: [0.01, 0.99, 0.01],
  softness: [0.01, 1, 0.01],
  brightness: [0.1, 2, 0.01],
  saturation: [0, 2, 0.01],
  backlight: [0, 1, 0.01],
  specular: [0, 3, 0.01],
  roughnessBias: [-0.75, 0.75, 0.01],
  fade: [0, 1, 0.01],
}
export const impostorChoices = {
  supersample: [1, 2, 3, 4],
  pivot: ['bounds', 'trunk'],
  blend: ['nearest', 'triangle', 'bilinear', 'adaptive'],
  parallax: ['none', 'single', 'iterative'],
  alphaMode: ['cutout', 'dither'],
  depthMode: ['surface', 'plane'],
  channels: ['packed', 'separate'],
}
export const impostorSystems = Object.freeze([
  'depth',
  'nearest',
  'ring',
  'billboard',
  'sphere',
  'latitude',
  'ringBlend',
])
export const multiRow = (system) => ['depth', 'sphere', 'latitude'].includes(system)
export const ringView = (system) => system === 'ring' || system === 'ringBlend'
export function impostorSettings(options = {}) {
  const result = { ...impostorDefaults }
  for (const k of Object.keys(result)) {
    const value = options[k]
    if (value === undefined) continue
    if (impostorChoices[k] && !impostorChoices[k].includes(value))
      throw RangeError('Invalid impostor ' + k)
    const range = impostorLimits[k]
    if (
      range &&
      (!Number.isFinite(value) ||
        value < range[0] ||
        value > range[1] ||
        (range[2] === 1 && !Number.isInteger(value)))
    )
      throw RangeError('Invalid impostor ' + k)
    result[k] = value
  }
  return result
}
export const diagnosticViews = Object.freeze([
  'lit',
  'albedo',
  'coverage',
  'normal',
  'depth',
  'roughness',
  'weights',
])
// Live values affect reconstruction only. Baked textures stay valid.
export function displayParameters(
  system,
  settings,
  { fast = false, adaptive = false, debug = 'lit' } = {},
) {
  const s = impostorSettings(settings)
  const view = diagnosticViews.indexOf(debug)
  if (view < 0) throw RangeError('Invalid impostor diagnostic')
  const single = system === 'billboard',
    ring = ringView(system)
  const nearest =
    fast ||
    system === 'nearest' ||
    system === 'ring' ||
    single ||
    (multiRow(system) && s.blend === 'nearest')
  const correction = nearest || s.parallax === 'none' ? 0 : s.parallax === 'single' ? 1 : s.iterations
  const defines = {
    ...(nearest && { FAST_VIEW: 1 }),
    ...(!nearest && multiRow(system) && (adaptive || s.blend === 'adaptive') && { ADAPTIVE_VIEW: 1 }),
    ...(!nearest && multiRow(system) && !adaptive && s.blend === 'bilinear' && { BILINEAR_VIEW: 1 }),
    ...(single && { SINGLE_VIEW: 1 }),
    ...(ring && { RING_VIEW: 1 }),
    ...(system === 'sphere' && { OCT_VIEW: 1 }),
    ...(system === 'latitude' && { LAT_VIEW: 1 }),
    ...(s.alphaMode === 'dither' && { DITHER_VIEW: 1 }),
    ...(s.depthMode === 'plane' && { PLANE_DEPTH: 1 }),
    PARALLAX_STEPS: correction,
  }
  const uniforms = {
    yaw: (s.yaw * Math.PI) / 180,
    pitch: (s.pitch * Math.PI) / 180,
    parallaxScale: s.parallaxScale,
    cutoff: s.cutoff,
    softness: s.softness,
    brightness: s.brightness,
    saturation: s.saturation,
    backlight: s.backlight,
    specularScale: s.specular,
    roughnessBias: s.roughnessBias,
    fade: s.fade,
    diagnostic: view,
  }
  return { defines, uniforms }
}

import { impostorSystems, impostorSettings, ringView, displayParameters } from './impostor-settings.js'
export {
  impostorSystems,
  impostorSettings,
  impostorDefaults,
  diagnosticViews,
} from './impostor-settings.js'
import * as T from 'three'
import { bc3ByteLength, encodeBC3 } from './bc3.js'
import { captureVertex, captureFragment, resolveFragment, viewVertex, viewFragment } from './shaders.js'

const up = new T.Vector3(0, 1, 0)
export function captureDirection(i, j, grid, system = 'depth', { yaw = 0, pitch = 0 } = {}) {
  const turn = (yaw * Math.PI) / 180
  if (system === 'billboard' || grid === 1 || ringView(system) || system === 'latitude') {
    const latitude = system === 'latitude'
    const a =
      turn +
      (system === 'billboard' || grid === 1
        ? 0
        : 2 * Math.PI * (latitude ? i / grid : (i + grid * j) / (grid * grid)))
    const e = latitude && grid > 1 ? Math.PI * (j / (grid - 1) - 0.5) : (pitch * Math.PI) / 180
    return new T.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e))
  }
  let x = (i + j) / (grid - 1) - 1,
    z = (i - j) / (grid - 1)
  if (system === 'sphere') {
    x = (2 * i) / (grid - 1) - 1
    z = (2 * j) / (grid - 1) - 1
  }
  const y = 1 - Math.abs(x) - Math.abs(z)
  // Unfold the four corner triangles onto the lower hemisphere.
  if (system === 'sphere' && y < 0) {
    x += Math.sign(x) * y
    z += Math.sign(z) * y
  }
  const d = new T.Vector3(x, system === 'sphere' ? y : Math.max(0, y), z).normalize()
  return turn ? d.applyAxisAngle(up, turn) : d
}
export function atlasInfo(options = {}) {
  const { system = 'depth' } = options
  const settings = impostorSettings(options)
  let { grid, tile, supersample } = settings
  if (!impostorSystems.includes(system)) throw RangeError('Unknown impostor system')
  if (system === 'billboard') grid = 1
  if (
    !Number.isInteger(grid) ||
    (grid < 3 && system !== 'billboard') ||
    grid > 13 ||
    !Number.isInteger(tile) ||
    tile < 32 ||
    tile > 1024
  )
    throw RangeError('Choose 3–13 views per axis and 32–1024 pixels per tile')
  const size = grid * tile,
    bytes = size * size * 8
  // Temporary colour, surface and depth buffers are reused between views.
  const scratchBytes = 12 * (tile * supersample) ** 2
  return {
    grid,
    tile,
    size,
    system,
    views: grid * grid,
    bytes,
    scratchBytes,
    peakBytes: bytes + scratchBytes,
  }
}
function captureMaterial(mesh, settings) {
  const m = mesh.material
  return new T.ShaderMaterial({
    glslVersion: T.GLSL3,
    side: T.DoubleSide,
    vertexColors: true,
    uniforms: {
      albedo: { value: m.map },
      normals: { value: m.normalMap },
      orm: { value: m.aoMap },
      leaf: { value: mesh.name === 'leaf' },
      leafOpacity: { value: m.opacity },
      captureCutoff: { value: settings.captureCutoff },
      normalStrength: { value: settings.normalStrength },
      occlusion: { value: settings.occlusion },
    },
    vertexShader: captureVertex,
    fragmentShader: captureFragment,
  })
}
// Render into one reusable supersampled tile. The persistent MRT has no depth attachment.
function beginBake(renderer, tree, options) {
  if (renderer.capabilities.logarithmicDepthBuffer)
    throw Error('Logarithmic depth buffer is not supported')
  const info = atlasInfo(options),
    { grid, tile, size, bytes } = info
  const settings = impostorSettings(options)
  const ss = settings.supersample
  if (
    tile * ss > renderer.capabilities.maxTextureSize ||
    info.peakBytes > (options.maxPeakBytes ?? 256 * 1024 * 1024)
  )
    throw RangeError('Impostor scratch buffer exceeds memory or GPU size limit')
  if (size > renderer.capabilities.maxTextureSize || bytes > (options.maxBytes ?? 128 * 1024 * 1024))
    throw RangeError('Atlas exceeds memory or GPU size limit')
  const center = tree.bounds.getCenter(new T.Vector3())
  if (settings.pivot === 'trunk') center.set(0, center.y, 0)
  const pos = new T.Vector3()
  let radius = 0
  const capture = new T.Scene()
  for (const mesh of tree.children) {
    if (!mesh.geometry.index.count) continue
    const attr = mesh.geometry.attributes.position
    for (let i = 0; i < attr.count; i++)
      radius = Math.max(radius, center.distanceToSquared(pos.fromBufferAttribute(attr, i)))
    capture.add(new T.Mesh(mesh.geometry, captureMaterial(mesh, settings)))
  }
  radius = (Math.sqrt(radius) * tile) / (tile - 2 * settings.padding)
  const camera = new T.OrthographicCamera(-radius, radius, radius, -radius, radius, 3 * radius)
  const temp = new T.WebGLRenderTarget(tile * ss, tile * ss, {
    count: 2,
    minFilter: T.NearestFilter,
    magFilter: T.NearestFilter,
  })
  const target = new T.WebGLRenderTarget(size, size, { depthBuffer: false, count: 2 })
  const resolve = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      glslVersion: T.GLSL3,
      defines: { SS: ss },
      depthTest: false,
      depthWrite: false,
      uniforms: { base: { value: temp.textures[0] }, surface: { value: temp.textures[1] } },
      vertexShader: 'out vec2 tex;void main(){tex=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: resolveFragment,
    }),
  )
  resolve.frustumCulled = false
  let cursor = 0
  function draw(count) {
    const end = Math.min(info.views, cursor + count)
    const oldTarget = renderer.getRenderTarget(),
      oldFace = renderer.getActiveCubeFace(),
      oldLevel = renderer.getActiveMipmapLevel()
    const auto = renderer.autoClear,
      clear = renderer.getClearColor(new T.Color()),
      alpha = renderer.getClearAlpha(),
      xr = renderer.xr.enabled
    try {
      renderer.xr.enabled = false
      renderer.autoClear = false
      renderer.setClearColor(0, 0)
      for (; cursor < end; cursor++) {
        const i = cursor % grid,
          j = Math.floor(cursor / grid)
        const d = captureDirection(i, j, grid, info.system, settings)
        camera.position.copy(center).addScaledVector(d, 2 * radius)
        camera.up.copy(Math.abs(d.y) > 0.99999 ? new T.Vector3(0, 0, -Math.sign(d.y)) : up)
        camera.lookAt(center)
        renderer.setRenderTarget(temp)
        renderer.clear()
        renderer.render(capture, camera)
        target.viewport.set(i * tile, j * tile, tile, tile)
        renderer.setRenderTarget(target)
        renderer.render(resolve, camera)
      }
    } finally {
      renderer.setRenderTarget(oldTarget, oldFace, oldLevel)
      renderer.autoClear = auto
      renderer.setClearColor(clear, alpha)
      renderer.xr.enabled = xr
    }

    return cursor
  }
  function release(complete) {
    for (const mesh of capture.children) mesh.material.dispose()
    resolve.geometry.dispose()
    resolve.material.dispose()
    temp.dispose()
    if (!complete) target.dispose()
  }
  function finish() {
    target.viewport.set(0, 0, size, size)
    return { target, center, radius, ...info, settings, dispose: () => target.dispose() }
  }
  return { draw, release, finish, views: info.views }
}

export function bakeImpostor(renderer, tree, options = {}) {
  const job = beginBake(renderer, tree, options)
  let result
  try {
    job.draw(job.views)
    return (result = job.finish())
  } finally {
    job.release(!!result)
  }
}

// Restore all renderer state before yielding. A cancelled or failed bake frees
// both the scratch target and the partially drawn atlas.
export async function bakeImpostorAsync(renderer, tree, options = {}) {
  const job = beginBake(renderer, tree, options)
  const batch = Math.max(1, Math.min(job.views, Math.floor(options.viewsPerFrame) || 2))
  let result
  try {
    let done = 0
    while (done < job.views) {
      options.signal?.throwIfAborted()
      done = job.draw(batch)
      options.onProgress?.(done, job.views)
      if (done < job.views) await new Promise((resolve) => requestAnimationFrame(resolve))
    }
    options.signal?.throwIfAborted()
    return (result = job.finish())
  } finally {
    job.release(!!result)
  }
}

// The same textures serve every placement. Transforms may use different scale factors along each axis.
export function createImpostor(
  atlas,
  {
    matrices,
    fast = false,
    castShadow = false,
    receiveShadow = false,
    adaptive = false,
    debug = 'lit',
  } = {},
) {
  const { center, radius, target, grid, tile } = atlas
  const geometry = new T.PlaneGeometry(2 * radius, 2 * radius)
  geometry.boundingSphere = new T.Sphere(center.clone(), radius * 1.08)
  geometry.boundingBox = geometry.boundingSphere.getBoundingBox(new T.Box3())
  const { defines, uniforms } = displayParameters(atlas.system ?? 'depth', atlas.settings, {
    fast,
    adaptive,
    debug,
  })
  const material = new T.ShaderMaterial({
    lights: true,
    fog: true,
    defines,
    uniforms: {
      ...Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])),
      ...T.UniformsUtils.clone(T.UniformsLib.lights),
      ...T.UniformsUtils.clone(T.UniformsLib.fog),
      pigment: { value: target.textures[0] },
      details: { value: target.textures[1] },
      center: { value: center },
      radius: { value: radius },
      grid: { value: grid },
      tile: { value: tile },
    },
    vertexShader: viewVertex,
    fragmentShader: viewFragment,
  })
  const packed = matrices instanceof Float32Array
  const mesh = matrices
    ? new T.InstancedMesh(geometry, material, packed ? matrices.length / 16 : matrices.length)
    : new T.Mesh(geometry, material)
  if (matrices) {
    if (packed) mesh.instanceMatrix.array = matrices
    else matrices.forEach((m, i) => mesh.setMatrixAt(i, m))
    mesh.instanceMatrix.needsUpdate = true
  }
  mesh.name = 'Tree impostor'
  material.shadowSide = T.DoubleSide
  mesh.castShadow = castShadow
  mesh.receiveShadow = receiveShadow
  mesh.setFade = (value) => {
    if (!Number.isFinite(value)) throw RangeError('Invalid impostor fade')
    material.uniforms.fade.value = T.MathUtils.clamp(value, 0, 1)
  }
  mesh.customDepthMaterial = new T.ShaderMaterial({
    uniforms: material.uniforms,
    defines: { ...material.defines, DEPTH_ONLY: 1 },
    vertexShader: viewVertex,
    fragmentShader: viewFragment,
  })
  // Change the reconstruction for this placement without recapturing the source.
  // Shadow and colour passes always share the same coverage and depth settings.
  mesh.updateImpostor = (values, view = 'lit') => {
    const next = displayParameters(
      atlas.system ?? 'depth',
      { ...atlas.settings, ...values },
      { fast, adaptive, debug: view },
    )
    if (JSON.stringify(material.defines) !== JSON.stringify(next.defines)) {
      material.defines = next.defines
      mesh.customDepthMaterial.defines = { ...next.defines, DEPTH_ONLY: 1 }
      material.needsUpdate = mesh.customDepthMaterial.needsUpdate = true
    }
    for (const [key, value] of Object.entries(next.uniforms)) material.uniforms[key].value = value
  }
  const release = mesh.dispose?.bind(mesh)
  mesh.dispose = () => {
    geometry.dispose()
    material.dispose()
    mesh.customDepthMaterial.dispose()
    release?.()
  }
  return mesh
}
export function createTreeLOD(
  tree,
  atlas,
  distance = (tree.parameters ?? tree.recipe).height * 6,
  options = {},
) {
  const lod = new T.LOD()
  lod.addLevel(tree, 0)
  lod.addLevel(createImpostor(atlas, options), distance, 0.1)
  return lod
}

function makeBC3Texture(data, size) {
  const texture = new T.CompressedTexture(
    [{ data, width: size, height: size }],
    size,
    size,
    T.RGBA_S3TC_DXT5_Format,
  )
  texture.minFilter = texture.magFilter = T.LinearFilter
  texture.generateMipmaps = false
  texture.flipY = false
  texture.needsUpdate = true
  return texture
}

export function supportsBC3(renderer) {
  if (!renderer) return false
  if (renderer.extensions?.has?.('WEBGL_compressed_texture_s3tc')) return true
  if (renderer.backend?.hasFeature?.('texture-compression-bc')) return true
  return false
}

// Read back a baked impostor and BC3-compress its colour+coverage texture (4x
// smaller in VRAM and downloads), keeping the surface map RGBA8 so depth and
// octahedral normal precision stay lossless.
export function compressImpostorAtlas(renderer, atlas) {
  const { size } = atlas
  if (size % 4 !== 0) throw RangeError('BC3 compression requires atlas dimensions divisible by 4')
  const rawBytes = size * size * 4
  const colourRGBA = new Uint8Array(rawBytes)
  const surfaceRGBA = new Uint8Array(rawBytes)
  renderer.readRenderTargetPixels(atlas.target, 0, 0, size, size, colourRGBA, 0, 0)
  renderer.readRenderTargetPixels(atlas.target, 0, 0, size, size, surfaceRGBA, 0, 1)
  const colourBC3 = encodeBC3(colourRGBA, size, size, { premultiplied: true })
  const useBC3 = supportsBC3(renderer)
  const colourTex = useBC3 ? makeBC3Texture(colourBC3, size) : new T.DataTexture(colourRGBA, size, size)
  if (!useBC3) {
    colourTex.minFilter = colourTex.magFilter = T.LinearFilter
    colourTex.needsUpdate = true
  }
  const surfaceTex = new T.DataTexture(surfaceRGBA, size, size)
  surfaceTex.minFilter = surfaceTex.magFilter = T.LinearFilter
  surfaceTex.needsUpdate = true
  const textures = [colourTex, surfaceTex]
  const colourBytes = useBC3 ? colourBC3.byteLength : rawBytes
  return {
    ...atlas,
    colourFormat: useBC3 ? 'bc3' : 'rgba8',
    colourBytes,
    rawColourBytes: rawBytes,
    bytes: colourBytes + rawBytes,
    encodedColour: colourBC3,
    encodedSurface: surfaceRGBA,
    target: { textures },
    dispose: () => textures.forEach((t) => t.dispose()),
  }
}

// Reuse editor exports in a forest without generating or retaining the source mesh.
export function loadAtlas(metadata, colour, surface) {
  const settings = impostorSettings({ ...metadata.settings, grid: metadata.grid, tile: metadata.tile })
  const info = atlasInfo({ ...settings, system: metadata.system })
  if (
    metadata.version !== 1 ||
    !Number.isFinite(metadata.radius) ||
    metadata.radius <= 0 ||
    !Array.isArray(metadata.center) ||
    metadata.center.length !== 3 ||
    !metadata.center.every(Number.isFinite)
  )
    throw Error('Invalid atlas metadata')
  const colourFormat = metadata.colourFormat ?? 'rgba8'
  if (colourFormat !== 'rgba8' && colourFormat !== 'bc3') throw Error('Unsupported atlas colour format')
  const expectedColour = colourFormat === 'bc3' ? bc3ByteLength(info.size, info.size) : info.bytes / 2
  if (!(colour instanceof Uint8Array) || colour.byteLength !== expectedColour)
    throw Error('Invalid atlas byte length')
  if (!(surface instanceof Uint8Array) || surface.byteLength !== info.bytes / 2)
    throw Error('Invalid atlas byte length')
  const colourTex =
    colourFormat === 'bc3'
      ? makeBC3Texture(colour, info.size)
      : new T.DataTexture(colour, info.size, info.size)
  if (colourFormat !== 'bc3') {
    colourTex.minFilter = colourTex.magFilter = T.LinearFilter
    colourTex.needsUpdate = true
  }
  const surfaceTex = new T.DataTexture(surface, info.size, info.size)
  surfaceTex.minFilter = surfaceTex.magFilter = T.LinearFilter
  surfaceTex.needsUpdate = true
  const textures = [colourTex, surfaceTex]
  return {
    ...info,
    colourFormat,
    bytes: expectedColour + info.bytes / 2,
    settings,
    target: { textures },
    center: new T.Vector3().fromArray(metadata.center),
    radius: metadata.radius,
    dispose: () => textures.forEach((t) => t.dispose()),
  }
}

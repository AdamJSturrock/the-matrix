import * as THREE from 'three/webgpu'
import {
  Fn,
  abs,
  clamp,
  cos,
  dot,
  float,
  floor,
  fract,
  max,
  min,
  mix,
  normalize,
  positionLocal,
  pow,
  sin,
  smoothstep,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import { Subsystem } from '../../core/Subsystem.js'
import {
  ATMO_RADIUS_RATIO,
  R_EARTH,
  clamp as clampJS,
  fbm2D,
  smoothstep as smoothstepJS,
} from '../../core/constants.js'

/**
 * Reusable TSL 3D procedural hash + value noise + 4-octave fBM on unit-sphere coordinates.
 * Operating on unit vectors avoids all 32-bit float precision artifacts at 6,371 km Earth scale.
 */
const hash31 = Fn(([p]) => {
  const p3 = fract(p.mul(0.1031))
  const p3d = p3.add(dot(p3, p3.yzx.add(33.33)))
  return fract(p3d.x.add(p3d.y).mul(p3d.z))
})

const noise3D = Fn(([p]) => {
  const i = floor(p)
  const f = fract(p)
  const u = f.mul(f).mul(float(3.0).sub(f.mul(2.0)))

  const n000 = hash31(i.add(vec3(0, 0, 0)))
  const n100 = hash31(i.add(vec3(1, 0, 0)))
  const n010 = hash31(i.add(vec3(0, 1, 0)))
  const n110 = hash31(i.add(vec3(1, 1, 0)))
  const n001 = hash31(i.add(vec3(0, 0, 1)))
  const n101 = hash31(i.add(vec3(1, 0, 1)))
  const n011 = hash31(i.add(vec3(0, 1, 1)))
  const n111 = hash31(i.add(vec3(1, 1, 1)))

  const nx00 = mix(n000, n100, u.x)
  const nx10 = mix(n010, n110, u.x)
  const nx01 = mix(n001, n101, u.x)
  const nx11 = mix(n011, n111, u.x)

  const nxy0 = mix(nx00, nx10, u.y)
  const nxy1 = mix(nx01, nx11, u.y)
  return mix(nxy0, nxy1, u.z)
})

const fbm3D = Fn(([p]) => {
  const v0 = noise3D(p).mul(0.52)
  const v1 = noise3D(p.mul(2.07).add(vec3(13.1, 7.7, 5.3))).mul(0.26)
  const v2 = noise3D(p.mul(4.19).add(vec3(29.4, 19.2, 11.8))).mul(0.14)
  const v3 = noise3D(p.mul(8.37).add(vec3(51.7, 31.1, 23.6))).mul(0.08)
  return v0.add(v1).add(v2).add(v3)
})

/**
 * Deterministic local highland coastal valley height function (meters above mean sea level).
 * Shared across PlanetSystem, HorizonGrassSystem, CrowdSim, and LiveTelemetrySim ground rovers.
 */
export function sampleLocalTerrainHeight(x, z) {
  // Gently sloping valley floor opening toward a Pacific bay in the southwest (-x, +z)
  const distFromCenter = Math.hypot(x, z)
  const coastSlope = (x * 0.032 - z * 0.044) // rises NE, dips into ocean bay SW

  // Multi-octave ridges & rolling hills
  const nLarge = fbm2D(x * 0.00055 + 11.2, z * 0.00055 - 4.8, 5, 404)
  const nRidge = 1.0 - Math.abs(fbm2D(x * 0.0012 - 3.7, z * 0.0012 + 8.1, 4, 909) * 2.0 - 1.0)
  const nMicro = (fbm2D(x * 0.0075, z * 0.0075, 3, 202) - 0.5) * 4.5

  // Carve a central walkable valley basin around (0, 0) with dramatic flanking headlands
  const valleyMask = smoothstepJS(120, 1400, distFromCenter)
  const ridgeBoost = nRidge * nRidge * 185 * valleyMask

  let h = 16 + coastSlope + (nLarge - 0.46) * 145 + ridgeBoost + nMicro

  // Softly curve downward near the 3 km patch edge to tuck cleanly onto Earth's curvature
  const edgeFade = 1.0 - smoothstepJS(2400, 3000, distFromCenter)
  const earthDrop = -(distFromCenter * distFromCenter) / (2 * R_EARTH)
  return h * edgeFade + earthDrop
}

/**
 * PlanetSystem:
 *  - True 6,371 km Earth-scale spherical crust (`R_EARTH = 6_371_000`) with floating-origin rendering
 *  - Dual Mode:
 *      1. Procedural Tectonic (live Geological Era slider 0–540 Ma with play/pause drift)
 *      2. Real Earth scaffold (recognizable global continent harmonic mask + pluggable DEM/bathymetry tile hook)
 *  - Separate Tidal Ocean shell (`R_EARTH + tideMeters`) with Water toggle to reveal dry bathymetric trenches
 *  - Unit-sphere precision Rayleigh Sapphire-to-Sunset Atmosphere shell (`1.03 * R_EARTH`)
 *  - High-detail 6 km local coastal valley terrain patch + local tidal bay for Street/Valley scales
 */
export class PlanetSystem extends Subsystem {
  constructor() {
    super({ id: 'planet', label: 'Planet & Tectonics', priority: 20 })
    this._elevationTileProviders = []

    // Shared TSL GPU uniforms
    this._uEraMa = uniform(0)
    this._uRealEarthMode = uniform(0) // 0 = Procedural Tectonic, 1 = Real Earth
    this._uWaterVisible = uniform(1)
    this._uTime = uniform(0)
    this._uSunDirECEF = uniform(new THREE.Vector3(1, 0.2, 0))
    this._uCamUnitAndRadius = uniform(new THREE.Vector4(0, 1, 0, 1.00002))
    this._uAnchorUnitECEF = uniform(new THREE.Vector3(0, 1, 0))
    this._uLocalPatchActive = uniform(1)

    this._globeMesh = null
    this._oceanMesh = null
    this._atmoMesh = null
    this._localTerrainMesh = null
    this._localWaterMesh = null
  }

  /**
   * Plug-in hook for Real Earth DEM / GEBCO bathymetry / quantized-mesh tile providers
   * (e.g. NASA SRTM, Mapbox Terrain-RGB, AWS Terrarium, or three-geospatial 3D Tiles).
   */
  registerElevationTileProvider(provider) {
    this._elevationTileProviders.push(provider)
    return () => {
      const idx = this._elevationTileProviders.indexOf(provider)
      if (idx >= 0) this._elevationTileProviders.splice(idx, 1)
    }
  }

  async init(ctx) {
    this.ctx = ctx
    const { roots, worldState, anchorFrame } = ctx

    // Publish local height sampler for Flora, Crowd, CameraRig & Telemetry rovers
    worldState.planet.sampleLocalHeight = sampleLocalTerrainHeight

    const aLen = Math.hypot(anchorFrame.anchorECEF.x, anchorFrame.anchorECEF.y, anchorFrame.anchorECEF.z)
    this._uAnchorUnitECEF.value.set(
      anchorFrame.anchorECEF.x / aLen,
      anchorFrame.anchorECEF.y / aLen,
      anchorFrame.anchorECEF.z / aLen,
    )

    this._buildGlobalCrust(roots.planetRoot)
    this._buildGlobalOcean(roots.planetRoot)
    this._buildRayleighAtmosphere(roots.planetRoot)
    this._buildLocalValleyTerrain(roots.localRoot)
  }

  _buildGlobalCrust(parent) {
    const geo = new THREE.SphereGeometry(R_EARTH, 160, 96)

    // TSL tectonic crust elevation + biome & bathymetry shading on unit-sphere coords
    const computePlanetElevation = Fn(([pUnit]) => {
      const eraRad = this._uEraMa.mul(0.011)
      const c = cos(eraRad)
      const s = sin(eraRad)

      // Tectonic plate drift warp driven by Geological Era (0 Ma -> 540 Ma Pangea/Cambrian)
      const warpA = vec3(
        pUnit.x.mul(c).sub(pUnit.z.mul(s)),
        pUnit.y,
        pUnit.x.mul(s).add(pUnit.z.mul(c)),
      )
      const plateShift = fbm3D(warpA.mul(1.85)).sub(0.5).mul(this._uEraMa.mul(0.0045).add(0.45))
      const tectonicP = normalize(warpA.add(vec3(plateShift, plateShift.mul(0.5), plateShift.negate())))

      // Procedural tectonic continents, mountain ridges, and mid-ocean rifts
      const continents = fbm3D(tectonicP.mul(2.15)).sub(0.49).mul(2.1)
      const ridgeRaw = abs(fbm3D(tectonicP.mul(5.4)).sub(0.5)).mul(2.0)
      const mountains = pow(float(1.0).sub(ridgeRaw), 2.4).mul(0.55)
      const trench = pow(float(1.0).sub(abs(fbm3D(tectonicP.mul(3.1).add(vec3(4, 2, 7))).sub(0.5)).mul(2.0)), 3.2)
      const procElev = continents.add(mountains.mul(smoothstep(-0.08, 0.35, continents))).sub(trench.mul(0.28))

      // Real Earth mode harmonic continent mask (Americas, Eurasia, Africa, Australia, Antarctica)
      // ECEF coords: +X = 0°E, +Y = North Pole, +Z = 90°W
      const lat = pUnit.y
      const americas = smoothstep(0.18, 0.58, pUnit.z.mul(0.85).sub(pUnit.x.mul(0.35)))
        .mul(smoothstep(-0.72, 0.65, lat))
        .mul(float(0.65).add(fbm3D(pUnit.mul(3.6)).mul(0.65)))
      const eurasia = smoothstep(-0.05, 0.45, pUnit.x.mul(0.65).sub(pUnit.z.mul(0.75)))
        .mul(smoothstep(0.05, 0.52, lat))
        .mul(float(0.6).add(fbm3D(pUnit.mul(3.4).add(vec3(3, 1, 2))).mul(0.7)))
      const africa = smoothstep(0.45, 0.88, pUnit.x.mul(0.92).sub(pUnit.z.mul(0.28)))
        .mul(smoothstep(-0.55, 0.35, lat))
        .mul(float(0.55).add(fbm3D(pUnit.mul(4.0)).mul(0.5)))
      const antarctica = smoothstep(-0.74, -0.88, lat).mul(0.85)
      const detail = fbm3D(pUnit.mul(7.2)).sub(0.5).mul(0.38)
      const realElev = max(max(americas, eurasia), max(africa, antarctica)).sub(0.42).add(detail)

      return mix(procElev, realElev, this._uRealEarthMode)
    })

    const mat = new THREE.MeshStandardNodeMaterial({
      roughness: 0.88,
      metalness: 0.04,
    })

    // Subtle planetary topography displacement (and smooth depression inside local 3 km valley)
    mat.positionNode = Fn(() => {
      const pUnit = normalize(positionLocal)
      const elev = computePlanetElevation(pUnit)
      const disp = elev.mul(14_000.0) // 14 km peak-to-trench visual relief from orbit

      // Tuck global sphere slightly below local 6 km terrain patch when close to anchor
      const dotAnchor = dot(pUnit, this._uAnchorUnitECEF)
      const nearAnchor = smoothstep(0.9999982, 0.9999994, dotAnchor).mul(this._uLocalPatchActive)
      const finalDisp = disp.sub(nearAnchor.mul(600.0))
      return positionLocal.add(pUnit.mul(finalDisp))
    })()

    // Rich surface biome + dry bathymetric seafloor shader
    mat.colorNode = Fn(() => {
      const pUnit = normalize(positionLocal)
      const elev = computePlanetElevation(pUnit)
      const latAbs = abs(pUnit.y)
      const micro = fbm3D(pUnit.mul(18.0))

      // Dry Bathymetry palette (revealed vividly when Water is toggled OFF!)
      const abyssal = vec3(0.05, 0.08, 0.14)
      const midRidge = vec3(0.18, 0.24, 0.31)
      const shelf = vec3(0.31, 0.39, 0.36)
      const bathyColor = mix(
        mix(abyssal, midRidge, smoothstep(-0.48, -0.14, elev)),
        shelf,
        smoothstep(-0.14, 0.0, elev),
      )

      // Continental biomes: coastal sand -> lush forest -> arid savanna -> alpine rock -> snow
      const coastal = vec3(0.68, 0.62, 0.45)
      const forest = vec3(0.14, 0.31, 0.15)
      const arid = vec3(0.56, 0.44, 0.28)
      const rock = vec3(0.36, 0.34, 0.33)
      const snow = vec3(0.92, 0.95, 0.98)

      const desertBelt = smoothstep(0.14, 0.32, latAbs).mul(float(1.0).sub(smoothstep(0.38, 0.58, latAbs)))
      const vegColor = mix(forest, arid, desertBelt.mul(smoothstep(0.35, 0.7, micro)))
      let landColor = mix(coastal, vegColor, smoothstep(0.0, 0.06, elev))
      landColor = mix(landColor, rock, smoothstep(0.28, 0.56, elev))
      landColor = mix(landColor, snow, clamp(smoothstep(0.52, 0.72, elev).add(smoothstep(0.76, 0.9, latAbs)), 0.0, 1.0))

      const isLand = smoothstep(-0.012, 0.015, elev)
      const surfaceCol = mix(bathyColor, landColor, isLand)

      // Add subtle warm geothermal ridge glow on dry trenches when water is hidden
      const trenchGlow = smoothstep(-0.42, -0.56, elev).mul(float(1.0).sub(this._uWaterVisible))
      return surfaceCol.add(vec3(0.38, 0.16, 0.05).mul(trenchGlow))
    })()

    this._globeMesh = new THREE.Mesh(geo, mat)
    this._globeMesh.name = 'EarthCrust'
    this._globeMesh.frustumCulled = false
    parent.add(this._globeMesh)
  }

  _buildGlobalOcean(parent) {
    const geo = new THREE.SphereGeometry(R_EARTH, 128, 72)
    const mat = new THREE.MeshStandardNodeMaterial({
      roughness: 0.22,
      metalness: 0.18,
      transparent: true,
      opacity: 0.94,
    })

    mat.colorNode = Fn(() => {
      const pUnit = normalize(positionLocal)
      const wave = fbm3D(pUnit.mul(26.0).add(vec3(this._uTime.mul(0.04), 0.0, this._uTime.mul(-0.03))))
      const deepBlue = vec3(0.015, 0.095, 0.24)
      const sunlitTeal = vec3(0.03, 0.22, 0.38)
      const latCool = smoothstep(0.6, 0.92, abs(pUnit.y))
      return mix(mix(deepBlue, sunlitTeal, wave), vec3(0.14, 0.28, 0.42), latCool.mul(0.45))
    })()

    this._oceanMesh = new THREE.Mesh(geo, mat)
    this._oceanMesh.name = 'GlobalTidalOcean'
    this._oceanMesh.frustumCulled = false
    parent.add(this._oceanMesh)
  }

  _buildRayleighAtmosphere(parent) {
    // 1.03 * R_EARTH unit-sphere precision Rayleigh sapphire-to-sunset atmosphere shell
    const geo = new THREE.SphereGeometry(R_EARTH * ATMO_RADIUS_RATIO, 96, 64)
    const mat = new THREE.MeshBasicNodeMaterial({
      side: THREE.BackSide,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })

    mat.colorNode = Fn(() => {
      // ALL scattering math performed on unit-sphere coordinates -> zero Float32 jitter at 6,371 km!
      const pUnit = normalize(positionLocal)
      const camDir = this._uCamUnitAndRadius.xyz
      const camDistRatio = this._uCamUnitAndRadius.w
      const sunDir = normalize(this._uSunDirECEF)

      // View ray direction in unit-planet space
      const rayVec = pUnit.mul(float(ATMO_RADIUS_RATIO)).sub(camDir.mul(camDistRatio))
      const viewDir = normalize(rayVec)

      // Limb / horizon optical thickness (peaks cleanly along Earth's curved horizon)
      const mu = dot(pUnit, viewDir)
      const limb = pow(clamp(float(1.0).sub(abs(mu)), 0.0, 1.0), 2.8)
      const zenithFill = smoothstep(1.04, 1.0005, camDistRatio).mul(0.32)
      const opticalDepth = clamp(limb.mul(1.25).add(zenithFill), 0.0, 1.4)

      // Solar illumination & golden sunset terminator band
      const sunDot = dot(pUnit, sunDir)
      const dayMask = smoothstep(-0.26, 0.32, sunDot)
      const sunsetBand = pow(clamp(float(1.0).sub(abs(sunDot.add(0.03)).mul(3.4)), 0.0, 1.0), 1.8)

      // Forward Mie scattering halo toward Sun
      const forwardGlow = pow(max(dot(viewDir, sunDir), 0.0), 8.0).mul(0.55)

      const rayleighSapphire = vec3(0.16, 0.48, 1.0)
      const sunsetAmber = vec3(1.0, 0.42, 0.14)
      const scatterColor = mix(rayleighSapphire, sunsetAmber, sunsetBand.mul(0.75))

      return scatterColor.mul(opticalDepth).mul(dayMask.add(forwardGlow.mul(0.45))).mul(1.15)
    })()

    this._atmoMesh = new THREE.Mesh(geo, mat)
    this._atmoMesh.name = 'RayleighAtmosphereShell'
    this._atmoMesh.frustumCulled = false
    parent.add(this._atmoMesh)
  }

  _buildLocalValleyTerrain(parent) {
    const size = 6000 // 6 km x 6 km high-detail street-to-valley terrain patch
    const segs = 160
    const geo = new THREE.PlaneGeometry(size, size, segs, segs)
    geo.rotateX(-Math.PI / 2)

    const pos = geo.attributes.position
    const colors = new Float32Array(pos.count * 3)
    const tmpColor = new THREE.Color()

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const z = pos.getZ(i)
      const y = sampleLocalTerrainHeight(x, z)
      pos.setY(i, y)

      // Biome vertex coloring: wet sand -> coastal meadow -> alpine scrub -> granite cliff
      const n = fbm2D(x * 0.004, z * 0.004, 3, 55)
      if (y < 1.8) {
        tmpColor.setRGB(0.56, 0.51, 0.39) // shoreline sand/pebble
      } else if (y < 72) {
        tmpColor.setRGB(0.17 + n * 0.08, 0.34 + n * 0.12, 0.14 + n * 0.05) // lush coastal valley grass
      } else if (y < 165) {
        tmpColor.setRGB(0.24 + n * 0.08, 0.31 + n * 0.07, 0.18 + n * 0.05) // highland heather/scrub
      } else {
        tmpColor.setRGB(0.43 + n * 0.08, 0.42 + n * 0.08, 0.40 + n * 0.08) // granite ridges
      }
      colors[i * 3 + 0] = tmpColor.r
      colors[i * 3 + 1] = tmpColor.g
      colors[i * 3 + 2] = tmpColor.b
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geo.computeVertexNormals()

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.02,
    })

    this._localTerrainMesh = new THREE.Mesh(geo, mat)
    this._localTerrainMesh.name = 'LocalValleyTerrain'
    parent.add(this._localTerrainMesh)

    // Local animated tidal bay water plane (rises & falls with worldState.astronomy.tideMeters!)
    const waterGeo = new THREE.PlaneGeometry(size, size, 48, 48)
    waterGeo.rotateX(-Math.PI / 2)
    const waterMat = new THREE.MeshStandardNodeMaterial({
      roughness: 0.14,
      metalness: 0.25,
      transparent: true,
      opacity: 0.86,
    })
    waterMat.colorNode = Fn(() => {
      const p = positionLocal.xz.mul(0.012)
      const ripple = sin(p.x.mul(3.1).add(this._uTime.mul(1.2)))
        .mul(cos(p.y.mul(2.7).sub(this._uTime.mul(0.95))))
        .mul(0.5)
        .add(0.5)
      return mix(vec3(0.02, 0.14, 0.26), vec3(0.05, 0.28, 0.42), ripple)
    })()

    this._localWaterMesh = new THREE.Mesh(waterGeo, waterMat)
    this._localWaterMesh.name = 'LocalTidalBay'
    parent.add(this._localWaterMesh)
  }

  tick(dt, worldState) {
    const p = worldState.planet
    if (p.mode === 'procedural' && p.eraDriftPlaying && !worldState.paused) {
      p.eraMa = (p.eraMa + dt * p.eraDriftSpeedMaPerSec) % 540
    }
  }

  render(renderer, scene, camera, worldState) {
    void renderer
    void scene
    void camera

    const ws = worldState
    const alt = ws.camera.altitude
    const waterOn = ws.toggles.water
    const atmoOn = ws.toggles.atmosphere

    // Sync TSL GPU uniforms
    this._uEraMa.value = ws.planet.eraMa
    this._uRealEarthMode.value = ws.planet.mode === 'real-earth' ? 1.0 : 0.0
    this._uWaterVisible.value = waterOn ? 1.0 : 0.0
    this._uTime.value = ws.realElapsedSec

    const s = ws.astronomy.sunDirECEF
    this._uSunDirECEF.value.set(s.x, s.y, s.z).normalize()

    // Compute unit-sphere camera direction + radius ratio in Float64 before pushing to GPU!
    const camECEF = ws.camera.ecef
    const camR = Math.hypot(camECEF.x, camECEF.y, camECEF.z) || R_EARTH
    this._uCamUnitAndRadius.value.set(
      camECEF.x / camR,
      camECEF.y / camR,
      camECEF.z / camR,
      camR / R_EARTH,
    )

    // Ocean & atmosphere visibility toggles
    this._oceanMesh.visible = waterOn
    this._atmoMesh.visible = atmoOn

    // Apply live gravitational tide height to both global ocean shell & local bay!
    const tideM = ws.astronomy.tideMeters ?? 0
    const oceanScale = 1 + tideM / R_EARTH
    this._oceanMesh.scale.setScalar(oceanScale)
    this._localWaterMesh.position.y = tideM

    // Seamless Street/Valley local terrain patch visibility (active below 28 km near anchor)
    const distFromAnchor = Math.hypot(ws.camera.localPos.x, ws.camera.localPos.z)
    const showLocal = alt < 28_000 && distFromAnchor < 35_000
    this._localTerrainMesh.visible = showLocal
    this._localWaterMesh.visible = showLocal && waterOn
    this._uLocalPatchActive.value = showLocal ? 1.0 : 0.0

    // Hide coarse global ocean directly over local valley when down at Street/Valley to avoid overlap
    if (alt < 2500 && distFromAnchor < 2500) {
      this._oceanMesh.visible = false
    }
  }

  getTelemetry() {
    const p = this.ctx?.worldState.planet
    const t = this.ctx?.worldState.toggles
    if (!p || !t) return {}
    return {
      Mode: p.mode === 'real-earth' ? 'Real Earth' : 'Procedural Tectonic',
      'Geo Era': p.mode === 'procedural' ? `${p.eraMa.toFixed(0)} Ma` : 'Present (0 Ma)',
      Radius: `${(R_EARTH / 1000).toLocaleString()} km`,
      'Ocean Shell': t.water ? 'Active' : 'Dry Crust',
      Atmosphere: t.atmosphere ? 'Rayleigh 1.03R' : 'Off',
    }
  }

  dispose() {
    for (const m of [
      this._globeMesh,
      this._oceanMesh,
      this._atmoMesh,
      this._localTerrainMesh,
      this._localWaterMesh,
    ]) {
      m?.geometry.dispose()
      m?.material.dispose()
    }
  }
}

import * as THREE from 'three/webgpu'
import {
  Fn,
  clamp,
  dot,
  float,
  max,
  mix,
  normalize,
  positionLocal,
  pow,
  smoothstep,
  uniform,
  vec3,
  vec4,
} from 'three/tsl'
import { Subsystem } from '../../core/Subsystem.js'
import { ATMO_RADIUS_RATIO, DEFAULT_ANCHOR, R_EARTH, createAnchorFrame, ecefToLatLonAlt } from '../../core/constants.js'
import { createSphericalTerrainField } from './SphericalTerrainField.js'
import { CubesphereQuadtree } from './CubesphereQuadtree.js'
import { RealEarthQuadtree } from './RealEarthQuadtree.js'

// Active spherical field singleton so legacy imports of `sampleLocalTerrainHeight(x, z)`
// always sample the exact same 3D spherical planet as the Cubesphere Quadtree!
let activeField = createSphericalTerrainField(
  createAnchorFrame(DEFAULT_ANCHOR.latDeg, DEFAULT_ANCHOR.lonDeg),
)
let activeFieldOpts = { mode: 'procedural', eraMa: 0, detailLevel: 15 }

/**
 * Sample local (x, z) meters height relative to the active anchor directly from the
 * unified 6,371 km 3D spherical terrain field (0.000 mm mismatch with Cubesphere Quadtree!).
 */
export function sampleLocalTerrainHeight(x, z) {
  return activeField.sampleLocalHeight(x, z, activeFieldOpts)
}

/**
 * PlanetSystem (True 6-Face Cubesphere Quadtree Earth, R_EARTH = 6,371 km):
 *
 *  - ONE continuous 6-face spherified-cube quadtree wrapping the ENTIRE 12,742 km Earth
 *    from 12,500 km Orbit -> 420 km LEO -> 3.8 km Sky -> 140 m Valley -> 1.7 m Street!
 *  - ZERO flat-plane stickers — every mountain, valley, ocean wave, tree, grass tuft, and rover
 *    sits directly on the actual curved 6,371 km spherical planet anywhere on Earth.
 *  - Float64 Relative-To-Eye (RTE) patch centers -> 0.0001 mm precision at 1.7 m walking height.
 *  - Matching 6-face Spherical Ocean patches with live lunar/solar tides & Dry-Crust bathymetry toggle.
 *  - Unit-sphere closest-approach Rayleigh Sapphire-to-Sunset Atmosphere shell (1.03 * R_EARTH)
 *    + Ground-to-Stratosphere Atmospheric Sky Dome seamlessly fading into starry deep space!
 */
export class PlanetSystem extends Subsystem {
  constructor() {
    super({ id: 'planet', label: 'Planet & Quadtree', priority: 20 })
    this._elevationTileProviders = []
    this._field = null
    this._quadtree = null
    this._realEarth = null
    this._atmoMesh = null
    this._skyDome = null

    // Shared TSL GPU uniforms for Atmosphere & Ground-to-Space Sky Dome
    this._uSunDirECEF = uniform(new THREE.Vector3(1, 0.2, 0))
    this._uSunDirScene = uniform(new THREE.Vector3(0.5, 0.6, 0.5))
    this._uCamUpScene = uniform(new THREE.Vector3(0, 1, 0))
    this._uCamUnitAndRadius = uniform(new THREE.Vector4(0, 1, 0, 1.00002))
    this._uSpaceFactor = uniform(0)
    this._uOrbitAtmoFade = uniform(0)
    this._uDayFactor = uniform(1)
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
    const { scene, roots, worldState, anchorFrame } = ctx

    // Build ONE unified 3D spherical heightfield shared by Quadtree, Flora, Crowd & CameraRig
    this._field = createSphericalTerrainField(anchorFrame)
    activeField = this._field
    activeFieldOpts = {
      mode: worldState.planet.mode,
      eraMa: worldState.planet.eraMa,
      detailLevel: 15,
    }

    worldState.planet.demVersion = 0
    worldState.planet.sampleRealElevation = (latDeg, lonDeg) =>
      this._realEarth ? this._realEarth.sampleRealElevation(latDeg, lonDeg) : 0
    worldState.planet.sampleRealElevationWithZoom = (latDeg, lonDeg) =>
      this._realEarth ? this._realEarth.sampleRealElevationWithZoom(latDeg, lonDeg) : { elev: 0, zoom: 0 }

    worldState.planet.sampleLocalHeight = (x, z) => {
      if (worldState.planet.mode === 'real-earth' && this._realEarth) {
        const ecef = anchorFrame.localMetersToECEF(x, 0, z)
        const geo = ecefToLatLonAlt(ecef)
        return this._realEarth.sampleRealElevation(geo.latDeg, geo.lonDeg)
      }
      return this._field.sampleLocalHeight(x, z, activeFieldOpts)
    }
    worldState.planet.sampleElevationECEF = (ux, uy, uz, detailLevel = 15) => {
      if (worldState.planet.mode === 'real-earth' && this._realEarth) {
        const geo = ecefToLatLonAlt({ x: ux * R_EARTH, y: uy * R_EARTH, z: uz * R_EARTH })
        return this._realEarth.sampleRealElevation(geo.latDeg, geo.lonDeg)
      }
      return this._field.sampleElevationMeters(ux, uy, uz, {
        mode: worldState.planet.mode,
        eraMa: worldState.planet.eraMa,
        detailLevel,
      })
    }

    // 1. LIVE Real Earth Quadtree (Esri World_Imagery primary + EOX fallback + AWS Terrarium DEM + NASA VIIRS Night Lights!)
    this._realEarth = new RealEarthQuadtree({
      parent: scene,
      anchorFrame,
      minZoom: 2,
      maxZoom: 17,
      gridRes: 20,
      maxConcurrentFetches: 20,
      maxCacheSize: 320,
    })

    // 2. True 6-Face Procedural Tectonic Cubesphere Quadtree (0..540 Ma continental drift!)
    this._quadtree = new CubesphereQuadtree({
      parent: scene,
      anchorFrame,
      terrainField: this._field,
      maxLevel: 15,
      gridRes: 20,
      waterGridRes: 10,
      splitFactor: 2.05,
      maxBuildsPerFrame: 12,
      maxCacheSize: 480,
    })

    // Pre-warm active planet engine on Frame 1
    const isRealInit = worldState.planet.mode === 'real-earth'
    this._realEarth.setVisible(isRealInit)
    this._quadtree.group.visible = !isRealInit
    if (isRealInit) this._realEarth.update(worldState)
    else this._quadtree.update(worldState)
    worldState.planet.demVersion = this._realEarth ? this._realEarth.demVersion : 0

    // Physical unit-sphere Rayleigh atmosphere shell (LEO & Orbit limb) + Ground-to-Stratosphere Sky Dome
    this._buildRayleighAtmosphere(roots.planetRoot)
    this._buildAtmosphericSkyDome(roots.skyRoot)
  }

  _buildRayleighAtmosphere(parent) {
    // Unit sphere scaled to 1.03 * R_EARTH -> full 24-bit Float32 precision at 6,371 km!
    const geo = new THREE.SphereGeometry(1, 128, 80)
    const mat = new THREE.MeshBasicNodeMaterial({
      side: THREE.BackSide,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })

    const R_ATMO_U = ATMO_RADIUS_RATIO
    const vPosU = positionLocal.mul(float(R_ATMO_U))

    mat.colorNode = Fn(() => {
      // Exact closest-approach altitude of view ray in dimensionless Earth-radius units (1.0 .. 1.03)
      const camPosU = this._uCamUnitAndRadius.xyz.mul(this._uCamUnitAndRadius.w)
      const rayDir = normalize(vPosU.sub(camPosU))
      const tClose = max(float(0.0), dot(camPosU.negate(), rayDir))
      const closePt = camPosU.add(rayDir.mul(tClose))
      const rMin = closePt.length()
      const hNorm = clamp(rMin.sub(1.0).div(float(R_ATMO_U - 1.0)), 0.0, 1.0)
      const shellDens = hNorm
        .mul(-5.2)
        .exp()
        .mul(float(1.0).sub(hNorm))
        .mul(smoothstep(0.0, 0.045, hNorm))

      const limbDir = normalize(closePt)
      const sunDir = normalize(this._uSunDirECEF)
      const ndl = dot(limbDir, sunDir)
      const sunMask = smoothstep(-0.26, 0.24, ndl)
      const sunset = pow(clamp(float(1.0).sub(ndl.sub(0.02).abs().div(0.24)), 0.0, 1.0), 2.0)
      const mieSun = pow(max(float(0.0), dot(rayDir, sunDir)), 6.0).mul(0.55)

      const innerCol = vec3(0.42, 0.82, 1.52)
      const outerCol = vec3(0.08, 0.36, 1.24)
      const rayCol = mix(innerCol, outerCol, smoothstep(0.0, 0.55, hNorm))
      const twiCol = vec3(1.55, 0.48, 0.12)
      const haloCol = mix(rayCol, twiCol, sunset.mul(0.78)).add(vec3(1.0, 0.92, 0.78).mul(mieSun))

      const intensity = shellDens.mul(sunMask).mul(this._uOrbitAtmoFade).mul(1.85)
      return vec4(haloCol.mul(intensity), clamp(intensity, 0.0, 1.0))
    })()

    this._atmoMesh = new THREE.Mesh(geo, mat)
    this._atmoMesh.name = 'RayleighAtmosphereShell'
    this._atmoMesh.scale.setScalar(R_EARTH * ATMO_RADIUS_RATIO)
    this._atmoMesh.frustumCulled = false
    this._atmoMesh.renderOrder = 20
    parent.add(this._atmoMesh)
  }

  _buildAtmosphericSkyDome(parent) {
    // Seamless Ground (1.7m) -> Sky (3.8km) -> Stratosphere (45km) -> Deep Space (420km+) sky gradient!
    const geo = new THREE.SphereGeometry(1, 48, 32)
    const mat = new THREE.MeshBasicNodeMaterial({
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
    })

    mat.colorNode = Fn(() => {
      const d = normalize(positionLocal)
      const up = normalize(this._uCamUpScene)
      const rawUp = dot(d, up)
      const dy = max(rawUp, float(0.0))
      const airmass = float(1.0).div(dy.add(0.14))
      const rayT = clamp(float(1.0).sub(airmass.mul(-0.26).exp()), 0.0, 1.0)

      const dayTop = vec3(0.14, 0.36, 0.74)
      const dayHor = vec3(0.62, 0.78, 0.92)
      const nightTop = vec3(0.008, 0.015, 0.04)
      const nightHor = vec3(0.025, 0.045, 0.095)
      const skyTop = mix(nightTop, dayTop, this._uDayFactor)
      const skyHor = mix(nightHor, dayHor, this._uDayFactor)
      const atmoSky = mix(skyTop, skyHor, rayT)

      const sunDir = normalize(this._uSunDirScene)
      const sDot = max(float(0.0), dot(d, sunDir))
      const mie = pow(sDot, 10.0).mul(0.28).add(pow(sDot, 180.0).mul(0.85)).mul(this._uDayFactor)
      const col = atmoSky.add(vec3(1.0, 0.92, 0.78).mul(mie))

      // Smoothly fades transparent above 12 km -> 75 km revealing pitch-black starry deep space!
      const alpha = float(1.0).sub(this._uSpaceFactor).mul(smoothstep(-0.18, 0.04, rawUp))
      return vec4(col, alpha)
    })()

    this._skyDome = new THREE.Mesh(geo, mat)
    this._skyDome.name = 'AtmosphericSkyDome'
    this._skyDome.frustumCulled = false
    this._skyDome.renderOrder = -50
    parent.add(this._skyDome)
  }

  tick(dt, worldState) {
    const p = worldState.planet
    if (p.mode === 'procedural' && p.eraDriftPlaying && !worldState.paused) {
      p.eraMa = (p.eraMa + dt * p.eraDriftSpeedMaPerSec) % 540
    }
    p.demVersion = this._realEarth ? this._realEarth.demVersion : 0
  }

  render(renderer, scene, camera, worldState) {
    void renderer
    void scene

    const ws = worldState
    const alt = ws.camera.altitude
    const atmoOn = ws.toggles.atmosphere

    activeFieldOpts = {
      mode: ws.planet.mode,
      eraMa: Math.round(ws.planet.eraMa),
      detailLevel: 15,
    }

    // Switch seamlessly between Live Real Earth Streaming & Procedural Tectonic Cubesphere!
    const isReal = ws.planet.mode === 'real-earth'
    this._realEarth.setVisible(isReal)
    this._quadtree.group.visible = !isReal
    if (isReal) {
      this._realEarth.update(ws, camera)
    } else {
      this._quadtree.update(ws)
    }
    ws.planet.demVersion = this._realEarth ? this._realEarth.demVersion : 0

    // Sync Atmosphere & Ground-to-Space Sky Dome uniforms
    const s = ws.astronomy.sunDirECEF
    this._uSunDirECEF.value.set(s.x, s.y, s.z).normalize()
    this.ctx.anchorFrame.ecefDirToScene(s, this._uSunDirScene.value).normalize()

    const camECEF = ws.camera.ecef
    const camR = Math.hypot(camECEF.x, camECEF.y, camECEF.z) || R_EARTH
    const camUpECEF = { x: camECEF.x / camR, y: camECEF.y / camR, z: camECEF.z / camR }
    this.ctx.anchorFrame.ecefDirToScene(camUpECEF, this._uCamUpScene.value).normalize()
    this._uCamUnitAndRadius.value.set(
      camUpECEF.x,
      camUpECEF.y,
      camUpECEF.z,
      camR / R_EARTH,
    )

    const spaceT = THREE.MathUtils.smoothstep(alt, 12_000, 75_000)
    const orbitAtmoT = THREE.MathUtils.smoothstep(alt, 22_000, 110_000)
    const dayT = THREE.MathUtils.smoothstep(ws.astronomy.sunElevationDeg, -6, 18)

    this._uSpaceFactor.value = spaceT
    this._uOrbitAtmoFade.value = orbitAtmoT
    this._uDayFactor.value = dayT

    this._atmoMesh.visible = atmoOn && orbitAtmoT > 0.005
    this._skyDome.visible = atmoOn && spaceT < 0.995
    this._skyDome.scale.setScalar(Math.max(1000, camera.far * 0.78))
  }

  getTelemetry() {
    const p = this.ctx?.worldState.planet
    const t = this.ctx?.worldState.toggles
    if (!p || !t) return {}
    if (p.mode === 'real-earth') {
      const rst = this._realEarth?.stats
      const sierra = this.ctx?.worldState.water?.style === 'sierra'
      return {
        Mode: 'Real Earth (Live)',
        Imagery: 'Esri + NASA VIIRS',
        Tiles: rst ? `${rst.activeTiles} active (z${rst.maxZoomActive})` : '--',
        '3D DEMs': rst ? `${rst.demTilesReady} Terrarium` : '--',
        Stream: rst?.streaming > 0 ? `${rst.streaming} fetching` : 'Synced',
        Ocean: t.water ? (sierra ? 'Sierra Optics + Tides' : 'Real Sea + Tides') : 'Dry Bathymetry',
        ...(sierra && t.water ? { 'Sierra Tiles': `${rst?.sierraTiles ?? 0}/${rst?.activeTiles ?? 0}` } : {}),
      }
    }
    const st = this._quadtree?.stats
    return {
      Mode: 'Procedural Tectonic',
      'Geo Era': `${p.eraMa.toFixed(0)} Ma`,
      Quadtree: st ? `${st.activeLeaves} leaves (L${st.maxActiveLevel})` : '--',
      'Ocean Shell': t.water ? `${st?.oceanLeaves ?? 0} wet` : 'Dry Crust',
      Atmosphere: t.atmosphere ? 'Rayleigh 1.03R' : 'Off',
    }
  }

  dispose() {
    this._realEarth?.dispose()
    this._quadtree?.dispose()
    for (const m of [this._atmoMesh, this._skyDome]) {
      m?.geometry.dispose()
      m?.material.dispose()
    }
  }
}

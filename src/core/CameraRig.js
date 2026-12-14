import * as THREE from 'three/webgpu'
import {
  DEG2RAD,
  R_EARTH,
  clamp,
  computeENUBasis,
  ecefToLatLonAlt,
  latLonAltToECEF,
  lerp,
} from './constants.js'

const SIDEREAL_DEG_PER_SEC = 360.985647 / 86400

function wrapLonDeg(deg) {
  return ((((deg + 180) % 360) + 360) % 360) - 180
}

/**
 * Iconic Real Earth destinations with live satellite imagery, 3D Terrarium DEMs, & OpenFreeMap 3D Cities!
 */
export const REAL_EARTH_DESTINATIONS = [
  {
    id: 'san-francisco',
    label: 'San Francisco',
    latDeg: 37.785,
    lonDeg: -122.392,
    altitude: 1_250,
    yaw: 0.72,
    pitch: -0.34,
    utcHours: 19.5,
  },
  {
    id: 'manhattan',
    label: 'Manhattan NYC',
    latDeg: 40.706,
    lonDeg: -74.022,
    altitude: 1_150,
    yaw: -0.58,
    pitch: -0.32,
    utcHours: 16.5,
  },
  {
    id: 'swiss-alps',
    label: 'Swiss Alps',
    latDeg: 45.955,
    lonDeg: 7.725,
    altitude: 5_200,
    yaw: 1.05,
    pitch: -0.28,
    utcHours: 11.5,
  },
  {
    id: 'grand-canyon',
    label: 'Grand Canyon',
    latDeg: 36.065,
    lonDeg: -112.142,
    altitude: 3_400,
    yaw: -0.32,
    pitch: -0.32,
    utcHours: 18.5,
  },
  {
    id: 'tokyo',
    label: 'Tokyo',
    latDeg: 35.652,
    lonDeg: 139.756,
    altitude: 1_100,
    yaw: 0.28,
    pitch: -0.34,
    utcHours: 3.0,
  },
  {
    id: 'london',
    label: 'London',
    latDeg: 51.503,
    lonDeg: -0.098,
    altitude: 980,
    yaw: -1.15,
    pitch: -0.32,
    utcHours: 12.0,
  },
  {
    id: 'everest',
    label: 'Mt. Everest',
    latDeg: 27.935,
    lonDeg: 86.905,
    altitude: 10_600,
    yaw: -0.22,
    pitch: -0.24,
    utcHours: 6.0,
  },
]

/**
 * Seamless Earth-to-Street camera presets spanning 7 orders of magnitude:
 *   1.7 m Street -> 140 m Valley -> 3.8 km Sky -> 420 km LEO -> 12,500 km Orbit
 */
export const CAMERA_PRESETS = {
  street: {
    id: 'street',
    label: 'Street',
    sublabel: '1.7 m',
    altitude: 1.7, // meters above local ground
    aboveTerrain: true,
    localX: 40,
    localZ: 120,
    yaw: -0.35,
    pitch: 0.04,
  },
  valley: {
    id: 'valley',
    label: 'Valley',
    sublabel: '140 m',
    altitude: 140,
    aboveTerrain: true,
    localX: -180,
    localZ: 340,
    yaw: 0.35,
    pitch: -0.18,
  },
  sky: {
    id: 'sky',
    label: 'Sky',
    sublabel: '3.8 km',
    altitude: 3_800,
    aboveTerrain: false,
    localX: -1_200,
    localZ: 2_600,
    yaw: 0.42,
    pitch: -0.38,
  },
  leo: {
    id: 'leo',
    label: 'LEO',
    sublabel: '420 km',
    altitude: 420_000,
    aboveTerrain: false,
    latOffsetDeg: -4.5,
    lonOffsetDeg: 6.5,
    yaw: 0.35,
    pitch: -0.52,
  },
  orbit: {
    id: 'orbit',
    label: 'Orbit',
    sublabel: '12.5 Mm',
    altitude: 12_500_000,
    aboveTerrain: false,
    latOffsetDeg: 10,
    lonOffsetDeg: 24,
    yaw: 0.0,
    pitch: -1.56,
  },
}

/**
 * Floating-Origin Geodetic CameraRig.
 *
 * Maintains exact Float64 geodetic/ECEF camera state across 1.7 m -> 20,000 km altitude,
 * with logarithmic zoom, drag-to-look, WASD/QE free-flight, smooth preset transitions,
 * and live Ride-Along tracking onto any entity from `LiveTelemetrySim`.
 */
export class CameraRig {
  constructor(camera, domElement, kernel) {
    this.camera = camera
    this.domElement = domElement
    this.kernel = kernel
    this.anchorFrame = kernel.anchorFrame

    // Current geodetic state
    this.latDeg = kernel.worldState.anchor.latDeg
    this.lonDeg = kernel.worldState.anchor.lonDeg
    this.altitude = 140
    this.yaw = 0.35
    this.pitch = -0.18

    // Smooth target state for preset / zoom / drag interpolation
    this.targetLatDeg = this.latDeg
    this.targetLonDeg = this.lonDeg
    this.targetAltitude = this.altitude
    this.targetYaw = this.yaw
    this.targetPitch = this.pitch

    this.activePreset = 'sky'
    this.activeDestination = 'san-francisco'
    this.rideAlongId = null
    this.rideAlongYawOffset = 0.45
    this.rideAlongPitchOffset = -0.22
    this.rideAlongZoom = 1.0

    this._dragging = false
    this._panning = false
    this._lastX = 0
    this._lastY = 0
    this._keys = new Set()
    this._lookVec = new THREE.Vector3()
    this._upVec = new THREE.Vector3()

    this._bindEvents()
    if (kernel.worldState.planet.mode === 'real-earth') {
      this.flyToDestination('san-francisco', true)
    } else {
      this.applyPreset('valley', true)
    }
  }

  _bindEvents() {
    const el = this.domElement

    this._onPointerDown = (e) => {
      if (e.button === 0) this._dragging = true
      if (e.button === 2 || e.button === 1) this._panning = true
      this._lastX = e.clientX
      this._lastY = e.clientY
      el.setPointerCapture?.(e.pointerId)
    }

    this._onPointerMove = (e) => {
      if (!this._dragging && !this._panning) return
      const dx = e.clientX - this._lastX
      const dy = e.clientY - this._lastY
      this._lastX = e.clientX
      this._lastY = e.clientY

      if (this.rideAlongId) {
        this.rideAlongYawOffset -= dx * 0.0055
        this.rideAlongPitchOffset = clamp(this.rideAlongPitchOffset - dy * 0.0045, -1.25, 0.75)
        return
      }

      if (this._dragging && !e.shiftKey) {
        // Look around (or orbit planet when at orbital altitude)
        if (this.altitude > 600_000) {
          const degScale = clamp(this.altitude / 55_000, 0.02, 0.28)
          this.targetLonDeg = wrapLonDeg(this.targetLonDeg - dx * degScale * 0.55)
          this.targetLatDeg = clamp(this.targetLatDeg + dy * degScale * 0.55, -82, 82)
        } else {
          this.targetYaw -= dx * 0.0042
          this.targetPitch = clamp(this.targetPitch - dy * 0.0038, -1.5, 1.35)
        }
      } else {
        // Pan laterally across Earth's surface proportional to altitude
        this._panByPixels(dx, dy)
      }
    }

    this._onPointerUp = (e) => {
      this._dragging = false
      this._panning = false
      el.releasePointerCapture?.(e.pointerId)
    }

    this._onWheel = (e) => {
      e.preventDefault()
      if (this.rideAlongId) {
        this.rideAlongZoom = clamp(this.rideAlongZoom * Math.exp(e.deltaY * 0.0012), 0.3, 8.0)
        return
      }
      // Logarithmic zoom: effortless continuous cruise from 1.7 m to 24,000 km!
      const factor = Math.exp(e.deltaY * 0.0016)
      this.targetAltitude = clamp(this.targetAltitude * factor, 1.2, 24_000_000)

      // Gently tilt camera down toward planet center as user zooms into space
      if (this.targetAltitude > 120_000) {
        const spaceT = clamp(Math.log10(this.targetAltitude / 120_000) / 2.1, 0, 1)
        const orbitalPitch = lerp(-0.55, -1.5, spaceT)
        if (this.targetPitch > orbitalPitch) {
          this.targetPitch = lerp(this.targetPitch, orbitalPitch, 0.25)
        }
      }
    }

    this._onContextMenu = (e) => e.preventDefault()

    this._onKeyDown = (e) => {
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return
      const code = e.code
      this._keys.add(code)

      // Number keys 1..5 switch presets, 6 toggles Ride-Along
      if (code === 'Digit1') this.applyPreset('street')
      if (code === 'Digit2') this.applyPreset('valley')
      if (code === 'Digit3') this.applyPreset('sky')
      if (code === 'Digit4') this.applyPreset('leo')
      if (code === 'Digit5') this.applyPreset('orbit')
      if (code === 'Escape' && this.rideAlongId) this.setRideAlong(null)
    }

    this._onKeyUp = (e) => {
      this._keys.delete(e.code)
    }

    el.addEventListener('pointerdown', this._onPointerDown)
    window.addEventListener('pointermove', this._onPointerMove)
    window.addEventListener('pointerup', this._onPointerUp)
    el.addEventListener('wheel', this._onWheel, { passive: false })
    el.addEventListener('contextmenu', this._onContextMenu)
    window.addEventListener('keydown', this._onKeyDown)
    window.addEventListener('keyup', this._onKeyUp)
  }

  _panByPixels(dx, dy) {
    const metersPerPixel = Math.max(0.25, this.altitude * 0.0022)
    const eastMeters = (-dx * Math.cos(this.yaw) + dy * Math.sin(this.yaw)) * metersPerPixel
    const northMeters = (-dx * Math.sin(this.yaw) - dy * Math.cos(this.yaw)) * metersPerPixel
    this._offsetGeodeticMeters(eastMeters, northMeters)
  }

  _offsetGeodeticMeters(eastMeters, northMeters) {
    const dLat = (northMeters / R_EARTH) * (180 / Math.PI)
    const cosLat = Math.max(0.15, Math.cos(this.targetLatDeg * DEG2RAD))
    const dLon = (eastMeters / (R_EARTH * cosLat)) * (180 / Math.PI)
    this.targetLatDeg = clamp(this.targetLatDeg + dLat, -85, 85)
    this.targetLonDeg = wrapLonDeg(this.targetLonDeg + dLon)
  }

  /**
   * Search ANY real place on Earth (Open-Meteo Geocoding API, zero API keys!) and fly directly to it.
   */
  async searchPlaces(query) {
    const q = String(query || '').trim()
    if (q.length < 2) return []
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`
    const res = await fetch(url, { mode: 'cors', credentials: 'omit' })
    if (!res.ok) return []
    const json = await res.json()
    return (json?.results || []).map((r) => ({
      name: r.name,
      admin1: r.admin1 || '',
      country: r.country || r.country_code || '',
      latDeg: Number(r.latitude),
      lonDeg: Number(r.longitude),
      elevation: Number(r.elevation) || 0,
      population: Number(r.population) || 0,
    }))
  }

  flyToPlace(place, immediate = false) {
    if (!place || !Number.isFinite(place.latDeg) || !Number.isFinite(place.lonDeg)) return
    const ws = this.kernel.worldState
    ws.planet.mode = 'real-earth'
    this.setRideAlong(null, false)
    this.activeDestination = `place:${place.name}`
    this.activePreset = 'sky'

    // Preserve real-time UTC when in live clock mode; otherwise jump to sunlit local midday
    if (ws.timeMode !== 'live') {
      const middayUtc = ((12.5 - place.lonDeg / 15) % 24 + 24) % 24
      const d = new Date(ws.simDate.getTime())
      d.setUTCHours(Math.floor(middayUtc), Math.round((middayUtc % 1) * 60), 0, 0)
      ws.simDate = d
    }

    const groundElev = Math.max(0, place.elevation || 0)
    const viewAlt = groundElev > 1200 ? groundElev + 1_900 : groundElev + 1_150

    this.targetLatDeg = clamp(place.latDeg, -85, 85)
    this.targetLonDeg = wrapLonDeg(place.lonDeg)
    this.targetAltitude = clamp(viewAlt, 120, 24_000_000)
    this.targetYaw = 0.35
    this.targetPitch = -0.34

    if (immediate) {
      this.latDeg = this.targetLatDeg
      this.lonDeg = this.targetLonDeg
      this.altitude = this.targetAltitude
      this.yaw = this.targetYaw
      this.pitch = this.targetPitch
    }

    // Automatically refresh live real-world Open-Meteo weather for the new location!
    const weatherSim = this.kernel.getSubsystem('weather')
    if (weatherSim && weatherSim.getWeatherPreset?.() === 'live') {
      weatherSim.fetchLiveWeather(this.targetLatDeg, this.targetLonDeg).catch(() => {})
    }
    this.kernel.events.emit('camera:destinationChanged', { destId: this.activeDestination, place })
  }

  flyToDestination(destId, immediate = false) {
    const dest = REAL_EARTH_DESTINATIONS.find((d) => d.id === destId)
    if (!dest) return
    this.setRideAlong(null, false)
    this.activeDestination = dest.id
    this.activePreset = 'sky'

    // Preserve real-time UTC when in live clock mode; otherwise jump to sunlit local midday
    if (dest.utcHours !== undefined && this.kernel.worldState.timeMode !== 'live') {
      const ws = this.kernel.worldState
      const d = new Date(ws.simDate.getTime())
      const wholeHr = Math.floor(dest.utcHours)
      const mins = Math.round((dest.utcHours - wholeHr) * 60)
      d.setUTCHours(wholeHr, mins, 0, 0)
      ws.simDate = d
    }

    this.targetLatDeg = dest.latDeg
    this.targetLonDeg = dest.lonDeg
    this.targetAltitude = dest.altitude
    this.targetYaw = dest.yaw
    this.targetPitch = dest.pitch

    if (immediate) {
      this.latDeg = dest.latDeg
      this.lonDeg = dest.lonDeg
      this.altitude = dest.altitude
      this.yaw = dest.yaw
      this.pitch = dest.pitch
    }
    this.kernel.events.emit('camera:destinationChanged', { destId: dest.id })
  }

  applyPreset(presetId, immediate = false) {
    const preset = CAMERA_PRESETS[presetId]
    if (!preset) return
    this.setRideAlong(null, false)
    this.activePreset = presetId

    const ws = this.kernel.worldState
    const isReal = ws.planet.mode === 'real-earth'
    const anchor = ws.anchor
    const dest = REAL_EARTH_DESTINATIONS.find((d) => d.id === this.activeDestination)
    let latDeg = isReal && dest ? dest.latDeg : anchor.latDeg
    let lonDeg = isReal && dest ? dest.lonDeg : anchor.lonDeg
    let altitude = preset.altitude

    if (!isReal && (preset.localX !== undefined || preset.localZ !== undefined)) {
      const lx = preset.localX ?? 0
      const lz = preset.localZ ?? 0
      const groundH = preset.aboveTerrain
        ? Math.max(0, ws.planet.sampleLocalHeight(lx, lz))
        : 0
      altitude = groundH + preset.altitude
      const ecef = this.anchorFrame.localMetersToECEF(lx, altitude, lz)
      const geo = ecefToLatLonAlt(ecef)
      latDeg = geo.latDeg
      lonDeg = geo.lonDeg
    } else if (isReal && preset.aboveTerrain) {
      const surfH = Math.max(0, ws.planet.sampleRealElevation ? ws.planet.sampleRealElevation(latDeg, lonDeg) : 0)
      altitude = surfH + Math.max(preset.altitude, presetId === 'street' ? 12 : preset.altitude)
    } else {
      latDeg = latDeg + (preset.latOffsetDeg ?? 0)
      lonDeg = lonDeg + (preset.lonOffsetDeg ?? 0)
    }

    this.targetLatDeg = latDeg
    this.targetLonDeg = lonDeg
    this.targetAltitude = altitude
    this.targetYaw = preset.yaw
    this.targetPitch = preset.pitch

    if (immediate) {
      this.latDeg = latDeg
      this.lonDeg = lonDeg
      this.altitude = altitude
      this.yaw = preset.yaw
      this.pitch = preset.pitch
    }

    this.kernel.events.emit('camera:presetChanged', { presetId })
  }

  setRideAlong(entityId, emit = true) {
    this.rideAlongId = entityId || null
    this.rideAlongZoom = 1.0
    if (this.rideAlongId) {
      this.activePreset = 'ride-along'
    }
    this.kernel.worldState.camera.rideAlongId = this.rideAlongId
    if (emit) {
      this.kernel.events.emit('camera:rideAlongChanged', { entityId: this.rideAlongId })
    }
  }

  /**
   * Programmatic camera flight for scripting / MCP control.
   * Accepts a preset name (`street`, `valley`, `sky`, `leo`, `orbit`), geodetic coordinates
   * (`latDeg`, `lonDeg`, `altitude`), or anchor-local meters (`localX`, `localZ`, `altitude`).
   */
  flyTo(target = {}) {
    if (typeof target === 'string') {
      this.applyPreset(target)
      return
    }
    if (target.preset) {
      this.applyPreset(target.preset, Boolean(target.immediate))
      return
    }

    this.setRideAlong(null, false)
    this.activePreset = 'custom'

    let latDeg = target.latDeg ?? this.targetLatDeg
    let lonDeg = target.lonDeg ?? this.targetLonDeg
    let altitude = target.altitude ?? this.targetAltitude

    if (target.localX !== undefined || target.localZ !== undefined) {
      const lx = target.localX ?? 0
      const lz = target.localZ ?? 0
      const groundH = target.aboveTerrain
        ? Math.max(0, this.kernel.worldState.planet.sampleLocalHeight(lx, lz))
        : 0
      altitude = groundH + (target.altitude ?? 80)
      const ecef = this.anchorFrame.localMetersToECEF(lx, altitude, lz)
      const geo = ecefToLatLonAlt(ecef)
      latDeg = geo.latDeg
      lonDeg = geo.lonDeg
    }

    this.targetLatDeg = clamp(latDeg, -85, 85)
    this.targetLonDeg = wrapLonDeg(lonDeg)
    this.targetAltitude = clamp(altitude, 1.2, 24_000_000)
    if (target.yaw !== undefined) this.targetYaw = target.yaw
    if (target.pitch !== undefined) this.targetPitch = clamp(target.pitch, -1.5, 1.35)

    if (target.immediate) {
      this.latDeg = this.targetLatDeg
      this.lonDeg = this.targetLonDeg
      this.altitude = this.targetAltitude
      this.yaw = this.targetYaw
      this.pitch = this.targetPitch
    }
  }

  update(dt) {
    const ws = this.kernel.worldState

    // Keyboard WASD / QE movement (auto-releases Ride-Along if user steers away)
    if (!this.rideAlongId) {
      const forward = (this._keys.has('KeyW') ? 1 : 0) - (this._keys.has('KeyS') ? 1 : 0)
      const right = (this._keys.has('KeyD') ? 1 : 0) - (this._keys.has('KeyA') ? 1 : 0)
      const vertical = (this._keys.has('KeyE') || this._keys.has('Space') ? 1 : 0) - (this._keys.has('KeyQ') ? 1 : 0)
      const boost = this._keys.has('ShiftLeft') || this._keys.has('ShiftRight') ? 3.5 : 1.0

      if (forward !== 0 || right !== 0 || vertical !== 0) {
        const horizSpeed = clamp(this.altitude * 0.85, 8, 2_500_000) * boost
        const east = (-Math.sin(this.yaw) * forward + Math.cos(this.yaw) * right) * horizSpeed * dt
        const north = (Math.cos(this.yaw) * forward + Math.sin(this.yaw) * right) * horizSpeed * dt
        this._offsetGeodeticMeters(east, north)

        if (vertical !== 0) {
          this.targetAltitude = clamp(
            this.targetAltitude * Math.exp(vertical * dt * 1.45 * boost),
            1.2,
            24_000_000,
          )
        }
      }
    }

    let camECEF
    let lookDirECEF
    let upDirECEF

    // Ride-Along camera lock onto live aircraft / ship / satellite / ground rover
    const entity = this.rideAlongId ? ws.telemetry.getEntityById(this.rideAlongId) : null
    if (entity && entity.ecef) {
      const baseDist =
        entity.kind === 'satellite'
          ? 240
          : entity.kind === 'aircraft'
            ? 160
            : entity.kind === 'ship'
              ? 190
              : 28
      const chaseDist = baseDist * this.rideAlongZoom

      const enu = computeENUBasis(entity.latDeg, entity.lonDeg)
      const hdg = (entity.headingDeg ?? 0) * DEG2RAD
      const yaw = hdg + Math.PI + this.rideAlongYawOffset
      const pitch = this.rideAlongPitchOffset

      const cosP = Math.cos(pitch)
      const sinP = Math.sin(pitch)
      // Offset vector in ENU from entity to camera
      const eOff = Math.sin(yaw) * cosP * chaseDist
      const nOff = Math.cos(yaw) * cosP * chaseDist
      const uOff = Math.max(-sinP, 0.12) * chaseDist

      camECEF = {
        x: entity.ecef.x + enu.east.x * eOff + enu.north.x * nOff + enu.up.x * uOff,
        y: entity.ecef.y + enu.east.y * eOff + enu.north.y * nOff + enu.up.y * uOff,
        z: entity.ecef.z + enu.east.z * eOff + enu.north.z * nOff + enu.up.z * uOff,
      }

      const geo = ecefToLatLonAlt(camECEF)
      this.latDeg = this.targetLatDeg = geo.latDeg
      this.lonDeg = this.targetLonDeg = geo.lonDeg
      this.altitude = this.targetAltitude = Math.max(1.5, geo.altMeters)

      // Look directly at the entity
      const dx = entity.ecef.x - camECEF.x
      const dy = entity.ecef.y - camECEF.y
      const dz = entity.ecef.z - camECEF.z
      const len = Math.hypot(dx, dy, dz) || 1
      lookDirECEF = { x: dx / len, y: dy / len, z: dz / len }
      upDirECEF = enu.up
    } else {
      if (this.rideAlongId && !entity) {
        this.setRideAlong(null)
      }

      // Inertial / Sun-locked Orbit mode: drift camera westward at Earth's sidereal spin rate
      // so the orbital camera stays inertial relative to the Sun & stars while Earth rotates Eastward!
      if (
        ws.toggles?.inertialOrbit &&
        this.altitude > 2_000_000 &&
        !ws.paused &&
        !this.rideAlongId &&
        !ws.camera.rideAlongId
      ) {
        const simDt = dt * ws.timeScale
        const dLon = -SIDEREAL_DEG_PER_SEC * simDt
        this.lonDeg = wrapLonDeg(this.lonDeg + dLon)
        this.targetLonDeg = wrapLonDeg(this.targetLonDeg + dLon)
      }

      // Smooth exponential damping across both spatial & log-altitude axes (shortest-arc longitude)
      const smooth = 1 - Math.exp(-dt * 6.5)
      this.latDeg = lerp(this.latDeg, this.targetLatDeg, smooth)
      const lonDiff = wrapLonDeg(this.targetLonDeg - this.lonDeg)
      this.lonDeg = wrapLonDeg(this.lonDeg + lonDiff * smooth)

      const logAlt = lerp(Math.log(Math.max(1, this.altitude)), Math.log(Math.max(1, this.targetAltitude)), smooth)
      this.altitude = Math.exp(logAlt)

      this.yaw = lerp(this.yaw, this.targetYaw, smooth)
      this.pitch = lerp(this.pitch, this.targetPitch, smooth)

      // Keep camera above the REAL 6,371 km spherical terrain ANYWHERE on Earth!
      const rawECEF = latLonAltToECEF(this.latDeg, this.lonDeg, this.altitude)
      if (this.altitude < 12_000) {
        const rawR = Math.hypot(rawECEF.x, rawECEF.y, rawECEF.z) || R_EARTH
        const surfElev = ws.planet.sampleElevationECEF
          ? ws.planet.sampleElevationECEF(rawECEF.x / rawR, rawECEF.y / rawR, rawECEF.z / rawR, 15)
          : 0
        const minAlt = Math.max(ws.astronomy.tideMeters ?? 0, surfElev) + 1.6
        if (this.altitude < minAlt) {
          this.altitude = minAlt
          this.targetAltitude = Math.max(this.targetAltitude, minAlt)
        }
      }

      camECEF = latLonAltToECEF(this.latDeg, this.lonDeg, this.altitude)

      // Build camera orientation in local planetary ENU basis at (latDeg, lonDeg)
      const enu = computeENUBasis(this.latDeg, this.lonDeg)
      const cosP = Math.cos(this.pitch)
      const sinP = Math.sin(this.pitch)
      const fwdE = -Math.sin(this.yaw) * cosP
      const fwdN = Math.cos(this.yaw) * cosP
      const fwdU = sinP

      lookDirECEF = {
        x: enu.east.x * fwdE + enu.north.x * fwdN + enu.up.x * fwdU,
        y: enu.east.y * fwdE + enu.north.y * fwdN + enu.up.y * fwdU,
        z: enu.east.z * fwdE + enu.north.z * fwdN + enu.up.z * fwdU,
      }
      upDirECEF = enu.up
    }

    // Apply orientation in Scene space (camera stays at (0,0,0)!)
    this.anchorFrame.ecefDirToScene(lookDirECEF, this._lookVec).normalize()
    this.anchorFrame.ecefDirToScene(upDirECEF, this._upVec).normalize()

    this.camera.position.set(0, 0, 0)
    this.camera.up.copy(this._upVec)
    this.camera.lookAt(this._lookVec)

    // Dynamic near/far planes tailored to current altitude (paired with logarithmicDepthBuffer)
    const near = clamp(this.altitude * 0.015, 0.25, 25_000)
    const far = Math.max(8_000_000, this.altitude * 16 + R_EARTH * 5)
    if (Math.abs(this.camera.near - near) / near > 0.05 || Math.abs(this.camera.far - far) / far > 0.05) {
      this.camera.near = near
      this.camera.far = far
      this.camera.updateProjectionMatrix()
    }

    // Publish camera state to shared worldState blackboard
    const localPos = this.anchorFrame.ecefToLocalMeters(camECEF)
    ws.camera.latDeg = this.latDeg
    ws.camera.lonDeg = this.lonDeg
    ws.camera.altitude = this.altitude
    ws.camera.ecef = camECEF
    ws.camera.lookDirECEF = lookDirECEF
    ws.camera.localPos = localPos
    ws.camera.preset = this.activePreset
    ws.camera.rideAlongId = this.rideAlongId
    ws.camera.near = near
    ws.camera.far = far
  }

  dispose() {
    const el = this.domElement
    el.removeEventListener('pointerdown', this._onPointerDown)
    window.removeEventListener('pointermove', this._onPointerMove)
    window.removeEventListener('pointerup', this._onPointerUp)
    el.removeEventListener('wheel', this._onWheel)
    el.removeEventListener('contextmenu', this._onContextMenu)
    window.removeEventListener('keydown', this._onKeyDown)
    window.removeEventListener('keyup', this._onKeyUp)
  }
}

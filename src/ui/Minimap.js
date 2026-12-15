const R_EARTH = 6_371_000
const DEG2RAD = Math.PI / 180
const RAD2DEG = 180 / Math.PI
const CITY_TILE_ZOOM = 14

export const MINIMAP_SIZE_PX = 172
export const MINIMAP_INTERVAL_MS = 83 // ~12 Hz redraw cadence
export const ORBIT_SWITCH_ALT_M = 25_000

const SCALE_STEPS_METERS = [20, 50, 100, 200, 250, 500, 1000, 2000, 5000]

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v
}

function wrapLonDeg(deg) {
  return ((((deg + 180) % 360) + 360) % 360) - 180
}

/**
 * Convert Slippy tile (z, tx, ty) + local tile UV [0..1] to WGS84 (latDeg, lonDeg).
 */
export function tileUVToLatLon(z, tx, ty, u, v) {
  const n = 1 << z
  const lonDeg = ((tx + u) / n) * 360 - 180
  const mercY = Math.PI * (1 - (2 * (ty + v)) / n)
  const latDeg = Math.atan(Math.sinh(mercY)) * RAD2DEG
  return { latDeg, lonDeg }
}

/**
 * Local tactical minimap ground span in meters as a function of camera altitude.
 * Clamped to [220 m, 4500 m] so street-level views show individual city blocks
 * while valley/sky views expand cleanly to multi-kilometer sectors.
 */
export function computeMinimapSpanMeters(altitudeMeters) {
  const alt = Number.isFinite(altitudeMeters) ? Math.max(0, altitudeMeters) : 0
  return clamp(alt * 2.2, 220, 4500)
}

/**
 * Format a clean metric scale bar length targeting ~28% of the minimap width.
 * Returns { meters, label, fraction }.
 */
export function formatScaleBar(spanMeters) {
  const span = Number.isFinite(spanMeters) && spanMeters > 0 ? spanMeters : 220
  const target = span * 0.28
  let best = SCALE_STEPS_METERS[0]
  let bestErr = Infinity
  for (let i = 0; i < SCALE_STEPS_METERS.length; i++) {
    const step = SCALE_STEPS_METERS[i]
    const err = Math.abs(step - target)
    if (err < bestErr) {
      bestErr = err
      best = step
    }
  }
  const label =
    best >= 1000
      ? `${best % 1000 === 0 ? best / 1000 : (best / 1000).toFixed(1)} km`
      : `${best} m`
  return {
    meters: best,
    label,
    fraction: clamp(best / span, 0.08, 0.55),
  }
}

/**
 * Project a WGS84 point (latDeg, lonDeg) into heading-up local minimap canvas coordinates.
 *
 * headingDeg = compass heading clockwise from True North (0° = N, 90° = E, 180° = S, 270° = W).
 * Forward (camera look direction) maps to -Y (up); Right maps to +X (right).
 */
export function projectLocalToMinimap(
  latDeg,
  lonDeg,
  camLatDeg,
  camLonDeg,
  headingDeg = 0,
  spanMeters = 500,
  sizePx = MINIMAP_SIZE_PX,
) {
  if (
    !Number.isFinite(latDeg) ||
    !Number.isFinite(lonDeg) ||
    !Number.isFinite(camLatDeg) ||
    !Number.isFinite(camLonDeg)
  ) {
    return { x: sizePx * 0.5, y: sizePx * 0.5, eastMeters: 0, northMeters: 0, distMeters: 0, inBounds: false }
  }

  const dLatRad = (latDeg - camLatDeg) * DEG2RAD
  const dLonRad = wrapLonDeg(lonDeg - camLonDeg) * DEG2RAD
  const cosLat = Math.max(0.05, Math.cos(camLatDeg * DEG2RAD))

  const northMeters = dLatRad * R_EARTH
  const eastMeters = dLonRad * R_EARTH * cosLat
  const distMeters = Math.hypot(eastMeters, northMeters)

  const hdgRad = (Number.isFinite(headingDeg) ? headingDeg : 0) * DEG2RAD
  const cosH = Math.cos(hdgRad)
  const sinH = Math.sin(hdgRad)

  // Rotate ENU -> camera-heading-up (fwd = up on screen, right = right on screen)
  const fwdMeters = northMeters * cosH + eastMeters * sinH
  const rightMeters = eastMeters * cosH - northMeters * sinH

  const safeSpan = Number.isFinite(spanMeters) && spanMeters > 1 ? spanMeters : 220
  const pxPerMeter = sizePx / safeSpan
  const half = sizePx * 0.5
  const x = half + rightMeters * pxPerMeter
  const y = half - fwdMeters * pxPerMeter
  const inBounds = x >= -16 && x <= sizePx + 16 && y >= -16 && y <= sizePx + 16

  return { x, y, eastMeters, northMeters, distMeters, inBounds }
}

/**
 * Project a WGS84 point onto an orthographic tactical world radar centered at (camLatDeg, camLonDeg).
 * Used at LEO & Orbit altitudes (alt >= 25 km).
 */
export function projectGlobalToRadar(latDeg, lonDeg, camLatDeg, camLonDeg, sizePx = MINIMAP_SIZE_PX) {
  const half = sizePx * 0.5
  const radius = half - 14
  if (
    !Number.isFinite(latDeg) ||
    !Number.isFinite(lonDeg) ||
    !Number.isFinite(camLatDeg) ||
    !Number.isFinite(camLonDeg)
  ) {
    return { x: half, y: half, visible: false, cosC: -1 }
  }

  const lat = latDeg * DEG2RAD
  const camLat = camLatDeg * DEG2RAD
  const dLon = wrapLonDeg(lonDeg - camLonDeg) * DEG2RAD

  const sinLat = Math.sin(lat)
  const cosLat = Math.cos(lat)
  const sinCam = Math.sin(camLat)
  const cosCam = Math.cos(camLat)
  const cosDLon = Math.cos(dLon)

  const cosC = sinCam * sinLat + cosCam * cosLat * cosDLon
  const nx = cosLat * Math.sin(dLon)
  const ny = cosCam * sinLat - sinCam * cosLat * cosDLon

  return {
    x: half + nx * radius,
    y: half - ny * radius,
    visible: cosC >= 0,
    cosC,
  }
}

/**
 * Compute rotating True North ('N') compass pip position on the minimap rim for a heading-up display.
 */
export function computeNorthPipPosition(headingDeg = 0, sizePx = MINIMAP_SIZE_PX, rimRadius = sizePx * 0.5 - 11) {
  const half = sizePx * 0.5
  const hdgRad = (Number.isFinite(headingDeg) ? headingDeg : 0) * DEG2RAD
  return {
    x: half - Math.sin(hdgRad) * rimRadius,
    y: half - Math.cos(hdgRad) * rimRadius,
  }
}

/**
 * Format compact traversal speed badge string (e.g. 'WALK 6 km/h', 'DRIVE 72 km/h', 'FLIGHT 180 kt').
 */
export function formatTraversalSpeedBadge(traversalMode = 'free', speedMs = 0, altitudeMeters = 0) {
  const spd = Number.isFinite(speedMs) ? Math.max(0, speedMs) : 0
  if (traversalMode === 'walk') {
    return `WALK ${Math.round(spd * 3.6)} km/h`
  }
  if (traversalMode === 'drive') {
    return `DRIVE ${Math.round(spd * 3.6)} km/h`
  }
  if (traversalMode === 'flight') {
    return `FLIGHT ${Math.round(spd * 1.943844)} kt`
  }
  if (altitudeMeters >= ORBIT_SWITCH_ALT_M) {
    return altitudeMeters >= 1_500_000 ? 'ORBIT RADAR' : 'LEO RADAR'
  }
  return 'FREE CAM'
}

/**
 * Normalize road entries from `worldState.cities?.minimapData?.roads` into [lat0, lon0, lat1, lon1, weight] segments.
 */
function collectMinimapDataRoads(roads, out) {
  if (!Array.isArray(roads)) return
  for (let i = 0; i < roads.length && out.length < 1500; i++) {
    const r = roads[i]
    if (!r) continue
    if (
      Number.isFinite(r.lat0) &&
      Number.isFinite(r.lon0) &&
      Number.isFinite(r.lat1) &&
      Number.isFinite(r.lon1)
    ) {
      out.push([r.lat0, r.lon0, r.lat1, r.lon1, Number(r.width) || Number(r.tier) || 1])
      continue
    }
    if (
      Number.isFinite(r.lat1) &&
      Number.isFinite(r.lon1) &&
      Number.isFinite(r.lat2) &&
      Number.isFinite(r.lon2)
    ) {
      out.push([r.lat1, r.lon1, r.lat2, r.lon2, Number(r.width) || Number(r.tier) || 1])
      continue
    }
    const pts = Array.isArray(r) ? r : Array.isArray(r.points) ? r.points : Array.isArray(r.coords) ? r.coords : null
    if (!pts || pts.length < 2) continue
    const w = Number(r.width) || Number(r.tier) || 1
    for (let k = 0; k < pts.length - 1 && out.length < 1500; k++) {
      const a = pts[k]
      const b = pts[k + 1]
      const lat0 = Array.isArray(a) ? a[0] : a?.latDeg ?? a?.lat
      const lon0 = Array.isArray(a) ? a[1] : a?.lonDeg ?? a?.lon
      const lat1 = Array.isArray(b) ? b[0] : b?.latDeg ?? b?.lat
      const lon1 = Array.isArray(b) ? b[1] : b?.lonDeg ?? b?.lon
      if (Number.isFinite(lat0) && Number.isFinite(lon0) && Number.isFinite(lat1) && Number.isFinite(lon1)) {
        out.push([lat0, lon0, lat1, lon1, w])
      }
    }
  }
}

/**
 * Lightweight 12 Hz HTML5 Canvas Tactical Corner Minimap.
 * - Below 25 km altitude: Heading-up local map with live street vector lines (from minimapData or
 *   OpenFreeMap tileMasks), terrain contour fallback, nearby telemetry contacts, rotating 'N' rim pip,
 *   scale bar, and traversal speed badge.
 * - At/above 25 km altitude: Orthographic world radar centered on camera (lat, lon) with ISS ground
 *   track, USGS earthquakes, NASA EONET hazards, flights, and satellites.
 */
export class Minimap {
  constructor(canvas, options = {}) {
    this.canvas = canvas || null
    this.sizePx = options.sizePx || MINIMAP_SIZE_PX
    this.intervalMs = options.intervalMs || MINIMAP_INTERVAL_MS
    this._visible = options.visible !== false
    this._lastDrawMs = -Infinity
    this._ctx = null
    this._dpr = 1

    if (this.canvas && typeof this.canvas.getContext === 'function') {
      try {
        this._ctx = this.canvas.getContext('2d')
      } catch {
        this._ctx = null
      }
      this._resizeCanvas()
    }
  }

  _resizeCanvas() {
    if (!this.canvas) return
    const rawDpr = typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio) ? window.devicePixelRatio : 1
    this._dpr = Math.min(2, Math.max(1, rawDpr))
    const px = Math.round(this.sizePx * this._dpr)
    if (this.canvas.width !== px) this.canvas.width = px
    if (this.canvas.height !== px) this.canvas.height = px
  }

  isVisible() {
    return this._visible
  }

  setVisible(visible) {
    this._visible = Boolean(visible)
    if (this._visible) {
      this._lastDrawMs = -Infinity
    }
    return this._visible
  }

  toggle() {
    return this.setVisible(!this._visible)
  }

  /**
   * Redraw the minimap at 12 Hz (every ~83 ms) unless `force` is true.
   * Safe against null canvas, null context, or partial/empty worldState.
   */
  render(worldState, nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now(), force = false) {
    if (!this._visible || !this._ctx || !this.canvas) return false
    if (!force && nowMs - this._lastDrawMs < this.intervalMs) return false
    this._lastDrawMs = nowMs

    const ws = worldState && typeof worldState === 'object' ? worldState : {}
    const cam = ws.camera || {}
    const latDeg = Number.isFinite(cam.latDeg) ? cam.latDeg : 0
    const lonDeg = Number.isFinite(cam.lonDeg) ? cam.lonDeg : 0
    const altitude = Number.isFinite(cam.altitude) ? cam.altitude : 0
    const headingDeg = Number.isFinite(cam.headingDeg) ? cam.headingDeg : 0
    const traversalMode = cam.traversalMode || 'free'
    const speedMs = Number.isFinite(cam.speedMs) ? cam.speedMs : 0

    const ctx = this._ctx
    const size = this.sizePx
    ctx.save()
    ctx.setTransform(this._dpr, 0, 0, this._dpr, 0, 0)
    ctx.clearRect(0, 0, size, size)

    if (altitude >= ORBIT_SWITCH_ALT_M) {
      this._drawOrbitalRadar(ctx, ws, latDeg, lonDeg, altitude, traversalMode, speedMs, nowMs)
    } else {
      this._drawLocalMap(ctx, ws, latDeg, lonDeg, altitude, headingDeg, traversalMode, speedMs, nowMs)
    }

    ctx.restore()
    return true
  }

  _drawBackdrop(ctx, size, isOrbit) {
    const half = size * 0.5
    const grad = ctx.createRadialGradient(half, half, 6, half, half, half)
    if (isOrbit) {
      grad.addColorStop(0, '#071828')
      grad.addColorStop(0.75, '#040e19')
      grad.addColorStop(1, '#02070d')
    } else {
      grad.addColorStop(0, '#091521')
      grad.addColorStop(0.72, '#060e16')
      grad.addColorStop(1, '#03080e')
    }
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
  }

  _drawLocalMap(ctx, ws, camLat, camLon, altitude, headingDeg, traversalMode, speedMs, nowMs) {
    const size = this.sizePx
    const half = size * 0.5
    const spanMeters = computeMinimapSpanMeters(altitude)
    const maxRadiusM = spanMeters * 0.68

    this._drawBackdrop(ctx, size, false)

    // 1. Real street lines (cities.minimapData.roads OR OpenFreeMap tileMasks.roadSegs)
    const drawnRoads = this._drawCityRoads(ctx, ws, camLat, camLon, headingDeg, spanMeters, size)

    // 2. Fallback lat/lon grid + terrain elevation contour dots when outside city tiles
    if (!drawnRoads) {
      this._drawTerrainAndGridFallback(ctx, ws, camLat, camLon, headingDeg, spanMeters, size)
    } else {
      this._drawSubtleLocalCrosshair(ctx, size)
    }

    // 3. Concentric tactical range rings
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)'
    ctx.lineWidth = 1
    for (const frac of [0.24, 0.46]) {
      ctx.beginPath()
      ctx.arc(half, half, size * frac, 0, Math.PI * 2)
      ctx.stroke()
    }

    // 4. Nearby live telemetry contacts
    const entities = Array.isArray(ws.telemetry?.entities) ? ws.telemetry.entities : []
    const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.006)
    for (let i = 0; i < entities.length; i++) {
      const e = entities[i]
      if (!e || !Number.isFinite(e.latDeg) || !Number.isFinite(e.lonDeg)) continue
      const p = projectLocalToMinimap(e.latDeg, e.lonDeg, camLat, camLon, headingDeg, spanMeters, size)
      if (!p.inBounds || p.distMeters > maxRadiusM * 1.15) continue
      this._drawLocalEntity(ctx, e, p.x, p.y, headingDeg, pulse)
    }

    // 5. Rotating True North 'N' rim compass pip
    const northPip = computeNorthPipPosition(headingDeg, size, half - 11)
    ctx.save()
    ctx.fillStyle = 'rgba(4, 12, 20, 0.85)'
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(northPip.x, northPip.y, 7.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#38bdf8'
    ctx.font = 'bold 8.5px ui-monospace, SFMono-Regular, Menlo, monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('N', northPip.x, northPip.y + 0.5)
    ctx.restore()

    // 6. Centered player heading arrow (pointing UP)
    ctx.save()
    ctx.translate(half, half)
    ctx.fillStyle = traversalMode === 'free' ? '#34d399' : '#38bdf8'
    ctx.shadowColor = traversalMode === 'free' ? 'rgba(52, 211, 153, 0.75)' : 'rgba(56, 189, 248, 0.85)'
    ctx.shadowBlur = 7
    ctx.beginPath()
    ctx.moveTo(0, -6.5)
    ctx.lineTo(4.6, 5.2)
    ctx.lineTo(0, 2.4)
    ctx.lineTo(-4.6, 5.2)
    ctx.closePath()
    ctx.fill()
    ctx.restore()

    // 7. Heading readout (top-left) + metric scale bar (bottom-left) + speed badge (bottom-right)
    const hdgStr = String(Math.round(headingDeg) % 360).padStart(3, '0')
    ctx.fillStyle = 'rgba(148, 226, 200, 0.72)'
    ctx.font = '600 8.5px ui-monospace, SFMono-Regular, Menlo, monospace'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillText(`${hdgStr}°`, 7, 6)

    const scale = formatScaleBar(spanMeters)
    const barPx = Math.max(18, Math.round(scale.fraction * size))
    const bx = 8
    const by = size - 10
    ctx.strokeStyle = 'rgba(148, 226, 200, 0.8)'
    ctx.lineWidth = 1.25
    ctx.beginPath()
    ctx.moveTo(bx, by - 3)
    ctx.lineTo(bx, by)
    ctx.lineTo(bx + barPx, by)
    ctx.lineTo(bx + barPx, by - 3)
    ctx.stroke()
    ctx.fillStyle = 'rgba(232, 245, 240, 0.82)'
    ctx.font = '600 8px ui-monospace, SFMono-Regular, Menlo, monospace'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'bottom'
    ctx.fillText(scale.label, bx, by - 3.5)

    this._drawSpeedBadge(ctx, size, formatTraversalSpeedBadge(traversalMode, speedMs, altitude), traversalMode !== 'free')
  }

  _drawCityRoads(ctx, ws, camLat, camLon, headingDeg, spanMeters, size) {
    const cities = ws.cities
    if (!cities) return false

    const segs = []
    if (cities.minimapData?.roads) {
      collectMinimapDataRoads(cities.minimapData.roads, segs)
    }

    let drewAny = false
    const buildings = cities.minimapData?.buildings
    if (Array.isArray(buildings) && buildings.length > 0) {
      for (let i = 0; i < buildings.length && i < 400; i++) {
        const b = buildings[i]
        if (!b) continue
        const bLat = b.latDeg ?? b.lat
        const bLon = b.lonDeg ?? b.lon
        if (!Number.isFinite(bLat) || !Number.isFinite(bLon)) continue
        const p = projectLocalToMinimap(bLat, bLon, camLat, camLon, headingDeg, spanMeters, size)
        if (!p.inBounds) continue
        const h = Number(b.h) || 12
        const s = h > 80 ? 3.2 : h > 30 ? 2.4 : 1.7
        ctx.fillStyle = h > 80 ? 'rgba(56, 189, 248, 0.44)' : 'rgba(148, 226, 200, 0.28)'
        ctx.fillRect(p.x - s * 0.5, p.y - s * 0.5, s, s)
      }
    }

    if (segs.length > 0) {
      ctx.lineCap = 'round'
      for (let i = 0; i < segs.length; i++) {
        const [lat0, lon0, lat1, lon1, weight] = segs[i]
        const p0 = projectLocalToMinimap(lat0, lon0, camLat, camLon, headingDeg, spanMeters, size)
        const p1 = projectLocalToMinimap(lat1, lon1, camLat, camLon, headingDeg, spanMeters, size)
        if (!p0.inBounds && !p1.inBounds) continue
        ctx.strokeStyle = weight > 1.5 ? 'rgba(56, 189, 248, 0.86)' : 'rgba(148, 226, 200, 0.54)'
        ctx.lineWidth = weight > 1.5 ? 1.65 : 1.05
        ctx.beginPath()
        ctx.moveTo(p0.x, p0.y)
        ctx.lineTo(p1.x, p1.y)
        ctx.stroke()
        drewAny = true
      }
      return drewAny
    }

    // Live OpenFreeMap vector tileMasks fallback (zero extra network requests!)
    const tileMasks = cities.tileMasks
    if (!(tileMasks instanceof Map) || tileMasks.size === 0) return false

    const maxDegLat = (spanMeters * 0.75) / 111_320
    const cosLat = Math.max(0.15, Math.cos(camLat * DEG2RAD))
    const maxDegLon = maxDegLat / cosLat

    ctx.lineCap = 'round'
    let drawnSegs = 0
    for (const mask of tileMasks.values()) {
      if (!mask || !Array.isArray(mask.roadSegs) || mask.roadSegs.length === 0) continue
      const nw = tileUVToLatLon(CITY_TILE_ZOOM, mask.tx, mask.ty, 0, 0)
      const se = tileUVToLatLon(CITY_TILE_ZOOM, mask.tx, mask.ty, 1, 1)
      if (
        se.latDeg > camLat + maxDegLat ||
        nw.latDeg < camLat - maxDegLat ||
        se.lonDeg < camLon - maxDegLon ||
        nw.lonDeg > camLon + maxDegLon
      ) {
        continue
      }

      const arr = mask.roadSegs
      const stride = arr.length > 2500 ? 10 : 5
      for (let i = 0; i + 4 < arr.length && drawnSegs < 900; i += stride) {
        const g0 = tileUVToLatLon(CITY_TILE_ZOOM, mask.tx, mask.ty, arr[i], arr[i + 1])
        const g1 = tileUVToLatLon(CITY_TILE_ZOOM, mask.tx, mask.ty, arr[i + 2], arr[i + 3])
        const p0 = projectLocalToMinimap(g0.latDeg, g0.lonDeg, camLat, camLon, headingDeg, spanMeters, size)
        const p1 = projectLocalToMinimap(g1.latDeg, g1.lonDeg, camLat, camLon, headingDeg, spanMeters, size)
        if (!p0.inBounds && !p1.inBounds) continue
        const halfW = arr[i + 4]
        const isMajor = halfW > 0.0045
        ctx.strokeStyle = isMajor ? 'rgba(56, 189, 248, 0.84)' : 'rgba(148, 226, 200, 0.50)'
        ctx.lineWidth = isMajor ? 1.6 : 1.0
        ctx.beginPath()
        ctx.moveTo(p0.x, p0.y)
        ctx.lineTo(p1.x, p1.y)
        ctx.stroke()
        drawnSegs++
        drewAny = true
      }
    }

    return drewAny
  }

  _drawTerrainAndGridFallback(ctx, ws, camLat, camLon, headingDeg, spanMeters, size) {
    // 1. Clean rotated lat/lon grid lines
    const degStep = spanMeters > 2000 ? 0.01 : spanMeters > 700 ? 0.005 : 0.002
    const halfDegLat = (spanMeters * 0.72) / 111_320
    const cosLat = Math.max(0.15, Math.cos(camLat * DEG2RAD))
    const halfDegLon = halfDegLat / cosLat

    const latStart = Math.floor((camLat - halfDegLat) / degStep) * degStep
    const lonStart = Math.floor((camLon - halfDegLon) / degStep) * degStep

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.11)'
    ctx.lineWidth = 0.8
    for (let lat = latStart; lat <= camLat + halfDegLat + degStep; lat += degStep) {
      const a = projectLocalToMinimap(lat, camLon - halfDegLon * 1.4, camLat, camLon, headingDeg, spanMeters, size)
      const b = projectLocalToMinimap(lat, camLon + halfDegLon * 1.4, camLat, camLon, headingDeg, spanMeters, size)
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
      ctx.stroke()
    }
    for (let lon = lonStart; lon <= camLon + halfDegLon + degStep; lon += degStep) {
      const a = projectLocalToMinimap(camLat - halfDegLat * 1.4, lon, camLat, camLon, headingDeg, spanMeters, size)
      const b = projectLocalToMinimap(camLat + halfDegLat * 1.4, lon, camLat, camLon, headingDeg, spanMeters, size)
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
      ctx.stroke()
    }

    // 2. Terrain elevation contour dots (9x9 sample grid)
    const sampleElev =
      ws.planet?.mode === 'real-earth' && typeof ws.planet?.sampleRealElevation === 'function'
        ? (la, lo) => ws.planet.sampleRealElevation(la, lo)
        : null
    if (!sampleElev) return

    const tide = ws.astronomy?.tideMeters ?? 0
    const gridN = 9
    const stepM = (spanMeters * 0.82) / (gridN - 1)
    const hdgRad = headingDeg * DEG2RAD
    const cosH = Math.cos(hdgRad)
    const sinH = Math.sin(hdgRad)
    const half = size * 0.5
    const pxPerM = size / spanMeters

    for (let gy = 0; gy < gridN; gy++) {
      const fwd = (gy - (gridN - 1) * 0.5) * stepM
      for (let gx = 0; gx < gridN; gx++) {
        const right = (gx - (gridN - 1) * 0.5) * stepM
        const north = fwd * cosH - right * sinH
        const east = fwd * sinH + right * cosH
        const sLat = camLat + (north / R_EARTH) * RAD2DEG
        const sLon = wrapLonDeg(camLon + (east / (R_EARTH * cosLat)) * RAD2DEG)
        const elev = sampleElev(sLat, sLon)
        if (!Number.isFinite(elev)) continue

        const px = half + right * pxPerM
        const py = half - fwd * pxPerM
        if (elev <= tide + 0.3) {
          ctx.fillStyle = 'rgba(56, 189, 248, 0.28)'
          ctx.fillRect(px - 1.2, py - 1.2, 2.4, 2.4)
        } else {
          const t = clamp(elev / 600, 0, 1)
          const r = Math.round(52 + t * 180)
          const g = Math.round(180 + t * 40)
          const b = Math.round(145 - t * 65)
          const alpha = 0.22 + t * 0.38
          ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(2)})`
          ctx.beginPath()
          ctx.arc(px, py, 1.3 + t * 1.1, 0, Math.PI * 2)
          ctx.fill()
        }
      }
    }
  }

  _drawSubtleLocalCrosshair(ctx, size) {
    const half = size * 0.5
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(half, 10)
    ctx.lineTo(half, size - 10)
    ctx.moveTo(10, half)
    ctx.lineTo(size - 10, half)
    ctx.stroke()
  }

  _drawLocalEntity(ctx, entity, x, y, camHeadingDeg, pulse) {
    const kind = entity.kind
    ctx.save()
    ctx.translate(x, y)

    if (kind === 'aircraft') {
      const relHdg = ((entity.headingDeg ?? 0) - camHeadingDeg) * DEG2RAD
      ctx.rotate(relHdg)
      ctx.strokeStyle = '#38bdf8'
      ctx.fillStyle = 'rgba(56, 189, 248, 0.9)'
      ctx.lineWidth = 1.2
      ctx.beginPath()
      ctx.moveTo(0, -4.5)
      ctx.lineTo(3.4, 3.2)
      ctx.lineTo(0, 1.4)
      ctx.lineTo(-3.4, 3.2)
      ctx.closePath()
      ctx.fill()
    } else if (kind === 'ship') {
      ctx.fillStyle = '#34d399'
      ctx.beginPath()
      ctx.moveTo(0, -3.5)
      ctx.lineTo(3, 2.8)
      ctx.lineTo(-3, 2.8)
      ctx.closePath()
      ctx.fill()
    } else if (kind === 'quake') {
      const r = 3.5 + pulse * 4.5
      ctx.strokeStyle = 'rgba(251, 113, 133, 0.85)'
      ctx.lineWidth = 1.2
      ctx.beginPath()
      ctx.arc(0, 0, r, 0, Math.PI * 2)
      ctx.stroke()
      ctx.fillStyle = '#fb7185'
      ctx.beginPath()
      ctx.arc(0, 0, 2, 0, Math.PI * 2)
      ctx.fill()
    } else if (kind === 'hazard') {
      ctx.fillStyle = '#fb923c'
      ctx.beginPath()
      ctx.moveTo(0, -4.2)
      ctx.lineTo(4.2, 0)
      ctx.lineTo(0, 4.2)
      ctx.lineTo(-4.2, 0)
      ctx.closePath()
      ctx.fill()
    } else if (kind === 'satellite') {
      ctx.fillStyle = '#fbbf24'
      ctx.beginPath()
      ctx.arc(0, 0, 2.6, 0, Math.PI * 2)
      ctx.fill()
    } else {
      ctx.fillStyle = '#f472b6'
      ctx.beginPath()
      ctx.arc(0, 0, 2.2, 0, Math.PI * 2)
      ctx.fill()
    }

    ctx.restore()
  }

  _drawOrbitalRadar(ctx, ws, camLat, camLon, altitude, traversalMode, speedMs, nowMs) {
    const size = this.sizePx
    const half = size * 0.5
    const globeR = half - 14

    this._drawBackdrop(ctx, size, true)

    // Globe silhouette + subtle cyan atmosphere rim
    ctx.save()
    ctx.beginPath()
    ctx.arc(half, half, globeR, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(8, 28, 46, 0.72)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)'
    ctx.lineWidth = 1.25
    ctx.stroke()
    ctx.clip()

    // Lat/lon graticule parallels & meridians
    for (let lat = -60; lat <= 60; lat += 30) {
      ctx.strokeStyle = lat === 0 ? 'rgba(56, 189, 248, 0.28)' : 'rgba(56, 189, 248, 0.12)'
      ctx.lineWidth = lat === 0 ? 1 : 0.75
      ctx.beginPath()
      let started = false
      for (let lon = -180; lon <= 180; lon += 10) {
        const p = projectGlobalToRadar(lat, lon, camLat, camLon, size)
        if (p.visible) {
          if (!started) {
            ctx.moveTo(p.x, p.y)
            started = true
          } else {
            ctx.lineTo(p.x, p.y)
          }
        } else {
          started = false
        }
      }
      ctx.stroke()
    }

    for (let lon = -180; lon < 180; lon += 30) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.11)'
      ctx.lineWidth = 0.75
      ctx.beginPath()
      let started = false
      for (let lat = -85; lat <= 85; lat += 10) {
        const p = projectGlobalToRadar(lat, lon, camLat, camLon, size)
        if (p.visible) {
          if (!started) {
            ctx.moveTo(p.x, p.y)
            started = true
          } else {
            ctx.lineTo(p.x, p.y)
          }
        } else {
          started = false
        }
      }
      ctx.stroke()
    }

    // Live telemetry entities + ISS orbital ground track
    const entities = Array.isArray(ws.telemetry?.entities) ? ws.telemetry.entities : []
    const iss = entities.find((e) => e && e.id === 'sat-iss')
    if (iss && Number.isFinite(iss.latDeg) && Number.isFinite(iss.lonDeg)) {
      this._drawIssGroundTrack(ctx, iss, camLat, camLon, size)
    }

    const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.0055)
    for (let i = 0; i < entities.length; i++) {
      const e = entities[i]
      if (!e || e.kind === 'ground' || !Number.isFinite(e.latDeg) || !Number.isFinite(e.lonDeg)) continue
      const p = projectGlobalToRadar(e.latDeg, e.lonDeg, camLat, camLon, size)
      if (!p.visible) continue

      if (e.kind === 'quake') {
        const magScale = clamp(((e.mag ?? 3.5) - 2) * 0.9, 1, 4)
        ctx.strokeStyle = 'rgba(251, 113, 133, 0.85)'
        ctx.lineWidth = 1.1
        ctx.beginPath()
        ctx.arc(p.x, p.y, 2.2 + magScale + pulse * 2.4, 0, Math.PI * 2)
        ctx.stroke()
        ctx.fillStyle = '#fb7185'
        ctx.beginPath()
        ctx.arc(p.x, p.y, 1.8, 0, Math.PI * 2)
        ctx.fill()
      } else if (e.kind === 'hazard') {
        ctx.fillStyle = '#fb923c'
        ctx.beginPath()
        ctx.moveTo(p.x, p.y - 3.4)
        ctx.lineTo(p.x + 3.4, p.y)
        ctx.lineTo(p.x, p.y + 3.4)
        ctx.lineTo(p.x - 3.4, p.y)
        ctx.closePath()
        ctx.fill()
      } else if (e.kind === 'satellite') {
        const isIss = e.id === 'sat-iss'
        ctx.fillStyle = isIss ? '#fde047' : '#fbbf24'
        ctx.beginPath()
        ctx.arc(p.x, p.y, isIss ? 3.2 : 2.1, 0, Math.PI * 2)
        ctx.fill()
        if (isIss) {
          ctx.strokeStyle = 'rgba(253, 224, 71, 0.65)'
          ctx.lineWidth = 1
          ctx.beginPath()
          ctx.arc(p.x, p.y, 5.5 + pulse * 2, 0, Math.PI * 2)
          ctx.stroke()
        }
      } else if (e.kind === 'aircraft') {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.88)'
        ctx.fillRect(p.x - 1.4, p.y - 1.4, 2.8, 2.8)
      } else if (e.kind === 'ship') {
        ctx.fillStyle = 'rgba(52, 211, 153, 0.82)'
        ctx.beginPath()
        ctx.arc(p.x, p.y, 1.5, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    ctx.restore()

    // Center camera sub-point reticle
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.78)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(half - 6, half)
    ctx.lineTo(half - 2, half)
    ctx.moveTo(half + 2, half)
    ctx.lineTo(half + 6, half)
    ctx.moveTo(half, half - 6)
    ctx.lineTo(half, half - 2)
    ctx.moveTo(half, half + 2)
    ctx.lineTo(half, half + 6)
    ctx.stroke()

    // Fixed North marker on orbital radar
    ctx.fillStyle = '#38bdf8'
    ctx.font = 'bold 8.5px ui-monospace, SFMono-Regular, Menlo, monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    ctx.fillText('N', half, 3)

    this._drawSpeedBadge(ctx, size, formatTraversalSpeedBadge(traversalMode, speedMs, altitude), false)
  }

  _drawIssGroundTrack(ctx, iss, camLat, camLon, size) {
    // Reconstruct approximate 51.6° inclined sinusoidal ISS ground track passing through current (lat, lon)
    const incDeg = Number.isFinite(iss.inclinationDeg) ? iss.inclinationDeg : 51.64
    const ratio = clamp(iss.latDeg / incDeg, -0.999, 0.999)
    let phase0 = Math.asin(ratio)
    const hdg = Number.isFinite(iss.headingDeg) ? iss.headingDeg : 45
    const goingSouth = hdg > 90 && hdg < 270
    if (goingSouth) phase0 = Math.PI - phase0

    ctx.save()
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.58)'
    ctx.lineWidth = 1.15
    ctx.setLineDash([3, 2.5])
    ctx.beginPath()
    let started = false
    for (let step = -32; step <= 32; step++) {
      const dPhase = (step / 32) * Math.PI
      const tLat = Math.sin(phase0 + dPhase) * incDeg
      // Earth rotates ~22.5° westward per 90-min orbit -> ~11.25° per half-orbit
      const tLon = wrapLonDeg(iss.lonDeg + (dPhase * RAD2DEG) - (step / 32) * 11.25)
      const p = projectGlobalToRadar(tLat, tLon, camLat, camLon, size)
      if (p.visible) {
        if (!started) {
          ctx.moveTo(p.x, p.y)
          started = true
        } else {
          ctx.lineTo(p.x, p.y)
        }
      } else {
        started = false
      }
    }
    ctx.stroke()
    ctx.restore()
  }

  _drawSpeedBadge(ctx, size, text, accent) {
    if (!text) return
    ctx.save()
    ctx.font = '700 8px ui-monospace, SFMono-Regular, Menlo, monospace'
    const padX = 5
    const w = ctx.measureText(text).width + padX * 2
    const h = 14
    const x = size - w - 6
    const y = size - h - 6
    ctx.fillStyle = accent ? 'rgba(14, 116, 144, 0.55)' : 'rgba(6, 13, 22, 0.78)'
    ctx.strokeStyle = accent ? 'rgba(56, 189, 248, 0.65)' : 'rgba(148, 226, 200, 0.24)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.rect(x, y, w, h)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = accent ? '#e0f2fe' : '#a7f3d0'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, x + w * 0.5, y + h * 0.5 + 0.5)
    ctx.restore()
  }

  dispose() {
    this._ctx = null
    this.canvas = null
  }
}

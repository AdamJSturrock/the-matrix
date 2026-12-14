import { clamp } from '../../../core/constants.js'

const FETCH_TIMEOUT_MS = 5_000
const EONET_FETCH_TIMEOUT_MS = 6_000
const USGS_POLL_INTERVAL_MS = 120_000
const ISS_POLL_INTERVAL_MS = 30_000
const EONET_POLL_INTERVAL_MS = 300_000
const OPENSKY_POLL_INTERVAL_MS = 30_000
const OPENSKY_DEBOUNCE_MS = 1_500
const OPENSKY_BOX_HALF_DEG = 4.0
const OPENSKY_MAX_AIRCRAFT = 24
const USGS_MAX_QUAKES = 20
const EONET_MAX_HAZARDS = 20

const USGS_URL = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson'
const ISS_URL = 'https://api.wheretheiss.at/v1/satellites/25544'
const EONET_URL = 'https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=25'

const OFFLINE_FALLBACK_HAZARDS = [
  {
    id: 'eonet-fallback-kilauea',
    title: 'Kilauea Thermal Hotspot, Hawaii',
    shortLabel: 'VOLC · Kilauea',
    category: 'Volcanoes',
    latDeg: 19.4069,
    lonDeg: -155.2834,
  },
  {
    id: 'eonet-fallback-etna',
    title: 'Mount Etna Volcanic Activity, Sicily',
    shortLabel: 'VOLC · Etna',
    category: 'Volcanoes',
    latDeg: 37.751,
    lonDeg: 14.9934,
  },
  {
    id: 'eonet-fallback-stromboli',
    title: 'Stromboli Persistent Eruption, Italy',
    shortLabel: 'VOLC · Stromboli',
    category: 'Volcanoes',
    latDeg: 38.789,
    lonDeg: 15.213,
  },
  {
    id: 'eonet-fallback-sakurajima',
    title: 'Sakurajima Volcanic Plume, Japan',
    shortLabel: 'VOLC · Sakurajima',
    category: 'Volcanoes',
    latDeg: 31.585,
    lonDeg: 130.657,
  },
]

function resolveAdsbProxyUrl(options = {}, callbacks = {}) {
  const explicit = options?.adsbProxy ?? callbacks?.adsbProxy
  if (typeof explicit === 'string' && explicit.trim()) {
    return explicit.trim()
  }
  if (typeof window !== 'undefined' && window.location?.search) {
    try {
      const params = new URLSearchParams(window.location.search)
      const queryProxy = params.get('adsbProxy')
      if (queryProxy && queryProxy.trim()) return queryProxy.trim()
    } catch {
      // ignore malformed URLSearchParams
    }
  }
  return null
}

function categoryTag(category) {
  const lower = String(category || '').toLowerCase()
  if (lower.includes('wildfire') || lower.includes('fire')) return 'FIRE'
  if (lower.includes('volcan')) return 'VOLC'
  if (lower.includes('storm') || lower.includes('cyclone')) return 'STORM'
  if (lower.includes('ice')) return 'ICE'
  return 'HAZARD'
}

function compactHazardLabel(category, title) {
  const tag = categoryTag(category)
  const cleaned = String(title || category || 'Hazard')
    .replace(/^(Wildfire|Volcano|Severe Storm|Tropical Cyclone|RX|Prescribed Burn)\s*[-–:]\s*/i, '')
    .trim()
  const shortTitle = cleaned.length <= 18 ? cleaned : `${cleaned.slice(0, 17)}…`
  return `${tag} · ${shortTitle}`
}

function extractLatestEonetPoint(geometryList) {
  if (!Array.isArray(geometryList) || geometryList.length === 0) return null
  // Scan from newest entry backwards to find the latest valid Point (or Polygon centroid)
  for (let i = geometryList.length - 1; i >= 0; i--) {
    const g = geometryList[i]
    if (!g || !Array.isArray(g.coordinates)) continue
    if (g.type === 'Point' && g.coordinates.length >= 2) {
      const lon = Number(g.coordinates[0])
      const lat = Number(g.coordinates[1])
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        return { lat, lon, date: typeof g.date === 'string' ? g.date : null }
      }
    } else if (g.type === 'Polygon' && Array.isArray(g.coordinates[0]) && g.coordinates[0].length > 0) {
      const ring = g.coordinates[0]
      let sumLon = 0
      let sumLat = 0
      let count = 0
      for (const pt of ring) {
        if (!Array.isArray(pt) || pt.length < 2) continue
        const lon = Number(pt[0])
        const lat = Number(pt[1])
        if (Number.isFinite(lat) && Number.isFinite(lon)) {
          sumLon += lon
          sumLat += lat
          count++
        }
      }
      if (count > 0) {
        return { lat: sumLat / count, lon: sumLon / count, date: typeof g.date === 'string' ? g.date : null }
      }
    }
  }
  return null
}

function buildFallbackHazards() {
  const iso = new Date().toISOString()
  const now = Date.now()
  return OFFLINE_FALLBACK_HAZARDS.map((h) => ({
    id: h.id,
    kind: 'hazard',
    domain: 'hazard',
    source: 'fallback',
    isLive: false,
    category: h.category,
    title: h.title,
    name: h.shortLabel,
    callsign: h.shortLabel,
    subtitle: `${h.category} · ${h.title}`,
    place: `${h.category}: ${h.title}`,
    latDeg: clamp(h.latDeg, -85, 85),
    lonDeg: ((h.lonDeg + 540) % 360) - 180,
    altitude: 500,
    date: iso,
    time: now,
    speedMs: 0,
    headingDeg: 0,
  }))
}

/**
 * Fetch JSON with a hard AbortController timeout and silent offline/CORS fallback.
 * Never throws; returns `null` when offline, rate-limited, timed out, or CORS-blocked.
 */
async function fetchJsonWithTimeout(url, timeoutMs = FETCH_TIMEOUT_MS, controllers = null) {
  const controller = new AbortController()
  controllers?.add(controller)
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    })
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  } finally {
    clearTimeout(timer)
    controllers?.delete(controller)
  }
}

function compactPlaceName(place) {
  if (!place || typeof place !== 'string') return 'Unknown Region'
  // Shorten verbose "42 km WNW of Anchor Point, Alaska" -> "Anchor Point, Alaska" if very long
  const cleaned = place.trim()
  if (cleaned.length <= 28) return cleaned
  const ofIdx = cleaned.indexOf(' of ')
  if (ofIdx !== -1 && cleaned.length - (ofIdx + 4) >= 6) {
    return cleaned.slice(ofIdx + 4).trim()
  }
  return cleaned.slice(0, 27) + '…'
}

/**
 * LivePublicFeedsAdapter:
 *  Zero-API-key, zero-CORS-error, offline-resilient live telemetry adapter combining:
 *   1. USGS Live M2.5+ Earthquakes (top 20 recent global quakes)
 *   2. Real Live ISS Position (WhereTheISS.at, polled every 30 s)
 *   3. NASA EONET v3 Live Natural Hazards (Wildfires, Volcanoes, Severe Storms, Sea & Lake Ice; every 5 min)
 *   4. Optional ADS-B Aircraft via explicit `?adsbProxy=<url>` or `options.adsbProxy` (skipped cleanly when unset)
 */
export class LivePublicFeedsAdapter {
  constructor(callbacks = {}, options = {}) {
    this.id = 'live-public-feeds'
    this._onQuakes = callbacks.onQuakes ?? null
    this._onIss = callbacks.onIss ?? null
    this._onHazards = callbacks.onHazards ?? null
    this._onAircraft = callbacks.onAircraft ?? null

    this._adsbProxyUrl = resolveAdsbProxyUrl(options, callbacks)
    this._disposed = false
    this._controllers = new Set()

    // Feed status tracking
    this.status = {
      iss: { live: false, lastSuccessMs: 0, inFlight: false },
      usgs: { live: false, count: 0, lastSuccessMs: 0, inFlight: false },
      eonet: { live: false, count: 0, lastSuccessMs: 0, inFlight: false },
      opensky: { live: false, count: 0, lastSuccessMs: 0, inFlight: false },
    }

    this._lastUsgsAttemptMs = -Infinity
    this._lastIssAttemptMs = -Infinity
    this._lastEonetAttemptMs = -Infinity
    this._lastOpenSkyAttemptMs = -Infinity
    this._lastOpenSkyCenter = null

    // Camera motion debounce state for optional ADS-B proxy fly-to
    this._lastCamLat = null
    this._lastCamLon = null
    this._lastCamMoveMs = 0

    // Latest parsed payloads
    this.quakes = []
    this.hazards = []
    this.liveAircraft = []
    this.issFix = null
    this._prevIssLat = null
    this._fallbackHazardsApplied = false
  }

  /**
   * Called from LiveTelemetrySim.tick(dt, worldState).
   * Non-blocking: schedules rate-limited background fetches with AbortController timeouts.
   */
  poll(dt, worldState) {
    void dt
    if (this._disposed) return
    if (typeof fetch !== 'function') {
      if (!this._fallbackHazardsApplied && this.hazards.length === 0) {
        this._applyOfflineHazardFallback()
      }
      return
    }

    const nowMs = performance.now()
    const camLat = worldState.camera?.latDeg ?? worldState.anchor?.latDeg ?? 37.8
    const camLon = worldState.camera?.lonDeg ?? worldState.anchor?.lonDeg ?? -122.4

    // Track camera movement to debounce optional ADS-B proxy requests during fly-to transitions
    if (this._adsbProxyUrl) {
      if (this._lastCamLat === null || this._lastCamLon === null) {
        this._lastCamLat = camLat
        this._lastCamLon = camLon
        this._lastCamMoveMs = nowMs - OPENSKY_DEBOUNCE_MS // allow initial fetch right away
      } else {
        const movedDeg = Math.hypot(camLat - this._lastCamLat, camLon - this._lastCamLon)
        if (movedDeg > 0.35) {
          this._lastCamLat = camLat
          this._lastCamLon = camLon
          this._lastCamMoveMs = nowMs
        }
      }
    }

    // 1. USGS Live M2.5+ Earthquakes (every 120 s)
    if (!this.status.usgs.inFlight && nowMs - this._lastUsgsAttemptMs >= USGS_POLL_INTERVAL_MS) {
      this._lastUsgsAttemptMs = nowMs
      this._fetchUsgsQuakes()
    }

    // 2. Real Live ISS Position (every 30 s)
    if (!this.status.iss.inFlight && nowMs - this._lastIssAttemptMs >= ISS_POLL_INTERVAL_MS) {
      this._lastIssAttemptMs = nowMs
      this._fetchIssPosition()
    }

    // 3. NASA EONET v3 Live Natural Hazards (on init + every 5 minutes)
    if (!this.status.eonet.inFlight && nowMs - this._lastEonetAttemptMs >= EONET_POLL_INTERVAL_MS) {
      this._lastEonetAttemptMs = nowMs
      this._fetchEonetHazards()
    }

    // 4. Optional ADS-B Aircraft — ONLY runs when `?adsbProxy=<url>` or `options.adsbProxy` is configured
    //    (prevents OpenSky browser CORS AllowOriginMismatch console errors)
    if (this._adsbProxyUrl) {
      const camSettled = nowMs - this._lastCamMoveMs >= OPENSKY_DEBOUNCE_MS
      const openSkyReady = nowMs - this._lastOpenSkyAttemptMs >= OPENSKY_POLL_INTERVAL_MS
      if (!this.status.opensky.inFlight && openSkyReady && camSettled) {
        this._lastOpenSkyAttemptMs = nowMs
        this._fetchOpenSkyAircraft(camLat, camLon)
      }
    }
  }

  async _fetchUsgsQuakes() {
    this.status.usgs.inFlight = true
    try {
      const data = await fetchJsonWithTimeout(USGS_URL, FETCH_TIMEOUT_MS, this._controllers)
      if (this._disposed || !data || !Array.isArray(data.features)) return

      const parsed = []
      for (const feat of data.features) {
        const coords = feat?.geometry?.coordinates
        const props = feat?.properties
        if (!Array.isArray(coords) || coords.length < 2 || !props) continue

        const lon = Number(coords[0])
        const lat = Number(coords[1])
        const depthKm = Number.isFinite(Number(coords[2])) ? Number(coords[2]) : 10
        const mag = Number(props.mag)
        const time = Number(props.time) || Date.now()
        if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(mag)) continue

        const place = String(props.place || 'Seismic Event')
        parsed.push({
          id: `quake-${feat.id || `${lat.toFixed(2)}-${lon.toFixed(2)}`}`,
          kind: 'quake',
          domain: 'quake',
          source: 'usgs',
          isLive: true,
          mag,
          place,
          name: `M${mag.toFixed(1)} ${compactPlaceName(place)}`,
          callsign: `M${mag.toFixed(1)} · ${Math.max(0, depthKm).toFixed(0)} km`,
          latDeg: clamp(lat, -85, 85),
          lonDeg: ((lon + 540) % 360) - 180,
          depthKm: Math.max(0, depthKm),
          time,
          altitude: 250,
          speedMs: 0,
          headingDeg: 0,
        })
      }

      parsed.sort((a, b) => b.time - a.time)
      const top20 = parsed.slice(0, USGS_MAX_QUAKES)
      if (top20.length > 0) {
        this.quakes = top20
        this.status.usgs.live = true
        this.status.usgs.count = top20.length
        this.status.usgs.lastSuccessMs = performance.now()
        this._onQuakes?.(top20)
      }
    } finally {
      this.status.usgs.inFlight = false
    }
  }

  async _fetchIssPosition() {
    this.status.iss.inFlight = true
    try {
      const data = await fetchJsonWithTimeout(ISS_URL, FETCH_TIMEOUT_MS, this._controllers)
      if (this._disposed || !data) return

      const latDeg = Number(data.latitude)
      const lonDeg = Number(data.longitude)
      const altKm = Number(data.altitude)
      const velKmh = Number(data.velocity)
      if (!Number.isFinite(latDeg) || !Number.isFinite(lonDeg) || !Number.isFinite(altKm)) return

      const ascending = this._prevIssLat === null ? true : latDeg >= this._prevIssLat
      this._prevIssLat = latDeg

      const fix = {
        latDeg: clamp(latDeg, -51.64, 51.64),
        lonDeg: ((lonDeg + 540) % 360) - 180,
        altMeters: clamp(altKm * 1000, 350_000, 460_000),
        speedMs: Number.isFinite(velKmh) && velKmh > 1000 ? velKmh / 3.6 : 7660,
        ascending,
        fetchedAtMs: performance.now(),
        timestamp: Number(data.timestamp) || Math.floor(Date.now() / 1000),
      }

      this.issFix = fix
      this.status.iss.live = true
      this.status.iss.lastSuccessMs = fix.fetchedAtMs
      this._onIss?.(fix)
    } finally {
      this.status.iss.inFlight = false
    }
  }

  _applyOfflineHazardFallback() {
    this._fallbackHazardsApplied = true
    const fallback = buildFallbackHazards()
    this.hazards = fallback
    this._onHazards?.(fallback)
  }

  async _fetchEonetHazards() {
    this.status.eonet.inFlight = true
    try {
      const data = await fetchJsonWithTimeout(EONET_URL, EONET_FETCH_TIMEOUT_MS, this._controllers)
      if (this._disposed) return

      if (!data || !Array.isArray(data.events)) {
        if (!this.status.eonet.live && !this._fallbackHazardsApplied) {
          this._applyOfflineHazardFallback()
        }
        return
      }

      const parsed = []
      for (const ev of data.events) {
        const pt = extractLatestEonetPoint(ev?.geometry)
        if (!pt) continue

        const category = String(ev?.categories?.[0]?.title || 'Natural Hazard').trim()
        const title = String(ev?.title || category).trim()
        const rawId = String(ev?.id || `${pt.lat.toFixed(2)}-${pt.lon.toFixed(2)}`)
          .replace(/^eonet[-_]/i, '')
          .trim()
        const shortLabel = compactHazardLabel(category, title)
        const parsedTime = pt.date ? Date.parse(pt.date) : NaN
        const time = Number.isFinite(parsedTime) ? parsedTime : Date.now()

        parsed.push({
          id: `eonet-${rawId}`,
          kind: 'hazard',
          domain: 'hazard',
          source: 'eonet',
          isLive: true,
          category,
          title,
          name: shortLabel,
          callsign: shortLabel,
          subtitle: `${category} · ${title}`,
          place: `${category}: ${title}`,
          latDeg: clamp(pt.lat, -85, 85),
          lonDeg: ((pt.lon + 540) % 360) - 180,
          altitude: 500,
          date: pt.date || new Date(time).toISOString(),
          time,
          speedMs: 0,
          headingDeg: 0,
        })
      }

      parsed.sort((a, b) => b.time - a.time)
      const top20 = parsed.slice(0, EONET_MAX_HAZARDS)
      if (top20.length > 0) {
        this._fallbackHazardsApplied = false
        this.hazards = top20
        this.status.eonet.live = true
        this.status.eonet.count = top20.length
        this.status.eonet.lastSuccessMs = performance.now()
        this._onHazards?.(top20)
      } else if (!this.status.eonet.live && !this._fallbackHazardsApplied) {
        this._applyOfflineHazardFallback()
      }
    } finally {
      this.status.eonet.inFlight = false
    }
  }

  async _fetchOpenSkyAircraft(camLat, camLon) {
    if (!this._adsbProxyUrl) return
    this.status.opensky.inFlight = true
    try {
      const lamin = clamp(camLat - OPENSKY_BOX_HALF_DEG, -85, 85)
      const lamax = clamp(camLat + OPENSKY_BOX_HALF_DEG, -85, 85)
      const lomin = clamp(camLon - OPENSKY_BOX_HALF_DEG, -180, 180)
      const lomax = clamp(camLon + OPENSKY_BOX_HALF_DEG, -180, 180)

      const sep = this._adsbProxyUrl.includes('?') ? '&' : '?'
      const url = `${this._adsbProxyUrl}${sep}lamin=${lamin.toFixed(3)}&lomin=${lomin.toFixed(3)}&lamax=${lamax.toFixed(3)}&lomax=${lomax.toFixed(3)}`
      const data = await fetchJsonWithTimeout(url, FETCH_TIMEOUT_MS, this._controllers)
      if (this._disposed || !data || !Array.isArray(data.states)) return

      const nowMs = performance.now()
      const parsed = []
      for (const s of data.states) {
        if (!Array.isArray(s) || s.length < 11) continue
        const lon = Number(s[5])
        const lat = Number(s[6])
        const onGround = Boolean(s[8])
        if (!Number.isFinite(lat) || !Number.isFinite(lon) || onGround) continue

        const icao24 = String(s[0] || '').trim()
        if (!icao24) continue
        const rawCallsign = typeof s[1] === 'string' ? s[1].trim() : ''
        const callsign = rawCallsign || icao24.toUpperCase()
        const originCountry = typeof s[2] === 'string' ? s[2].trim() : ''

        const geoAlt = Number(s[13])
        const baroAlt = Number(s[7])
        const altitude = clamp(
          Number.isFinite(geoAlt) && geoAlt > 100
            ? geoAlt
            : Number.isFinite(baroAlt) && baroAlt > 100
              ? baroAlt
              : 9_800,
          200,
          18_000,
        )
        const rawVel = Number(s[9])
        const speedMs = Number.isFinite(rawVel) && rawVel > 20 ? clamp(rawVel, 35, 360) : 220
        const rawTrack = Number(s[10])
        const headingDeg = Number.isFinite(rawTrack) ? ((rawTrack % 360) + 360) % 360 : 0

        const d2 = (lat - camLat) * (lat - camLat) + (lon - camLon) * (lon - camLon)
        parsed.push({
          id: `osky-${icao24}`,
          kind: 'aircraft',
          domain: 'aircraft',
          source: 'opensky',
          isLive: true,
          name: `${callsign}${originCountry ? ` · ${originCountry.slice(0, 3).toUpperCase()}` : ''}`,
          callsign,
          latDeg: clamp(lat, -85, 85),
          lonDeg: ((lon + 540) % 360) - 180,
          altitude,
          speedMs,
          headingDeg,
          liveFixLat: clamp(lat, -85, 85),
          liveFixLon: ((lon + 540) % 360) - 180,
          liveFixAlt: altitude,
          liveFixTimeMs: nowMs,
          _dist2: d2,
        })
      }

      parsed.sort((a, b) => a._dist2 - b._dist2)
      const top24 = parsed.slice(0, OPENSKY_MAX_AIRCRAFT)
      this._lastOpenSkyCenter = { lat: camLat, lon: camLon }
      this.liveAircraft = top24
      this.status.opensky.live = true
      this.status.opensky.count = top24.length
      this.status.opensky.lastSuccessMs = nowMs
      this._onAircraft?.(top24)
    } finally {
      this.status.opensky.inFlight = false
    }
  }

  /**
   * Compact connection status string for HUD telemetry:
   * e.g. "Live: ISS · USGS (20) · EONET (20)" or "Offline Sim".
   */
  getStatusLabel() {
    const parts = []
    if (this.status.iss.live) parts.push('ISS')
    if (this.status.usgs.live) parts.push(`USGS (${this.status.usgs.count})`)
    if (this.status.eonet.live) parts.push(`EONET (${this.status.eonet.count})`)
    if (this.status.opensky.live) parts.push(`OpenSky (${this.status.opensky.count})`)
    return parts.length > 0 ? `Live: ${parts.join(' · ')}` : 'Offline Sim'
  }

  dispose() {
    this._disposed = true
    for (const c of this._controllers) {
      try {
        c.abort()
      } catch {
        // ignore
      }
    }
    this._controllers.clear()
  }
}

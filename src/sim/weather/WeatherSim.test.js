import test from 'node:test'
import assert from 'node:assert/strict'
import {
  WeatherSim,
  computeActiveClusterCount,
  parseOpenMeteoCurrent,
  windFromDegToAdvection,
} from './WeatherSim.js'

const EPS = 1e-9

test('parseOpenMeteoCurrent preserves zero values without falsy clobbering', () => {
  const parsed = parseOpenMeteoCurrent({
    temperature_2m: 0,
    pressure_msl: 1018,
    cloud_cover: 0,
    cloud_cover_low: 0,
    cloud_cover_mid: 0,
    cloud_cover_high: 0,
    wind_speed_10m: 0,
    wind_direction_10m: 0,
    precipitation: 0,
    rain: 0,
    snowfall: 0,
    weather_code: 0,
  })

  assert.equal(parsed.temperatureC, 0)
  assert.equal(parsed.cloudCover, 0)
  assert.equal(parsed.cloudLow, 0)
  assert.equal(parsed.cloudMid, 0)
  assert.equal(parsed.cloudHigh, 0)
  assert.equal(parsed.windSpeedMs, 0)
  assert.equal(parsed.windDirDeg, 0)
  assert.equal(parsed.precipMm, 0)
  assert.equal(parsed.snowfallCm, 0)
  assert.equal(parsed.weatherCode, 0)
  assert.equal(parsed.weatherLabel, 'Clear Sky')
  assert.equal(parsed.stormIndex, 0)
})

test('parseOpenMeteoCurrent falls back missing cloud layer fields to cloudCover', () => {
  const parsed = parseOpenMeteoCurrent({
    cloud_cover: 40,
    temperature_2m: 12,
    pressure_msl: 1016,
    wind_speed_10m: 18,
    wind_direction_10m: 180,
    precipitation: 0,
    weather_code: 2,
  })

  assert.ok(Math.abs(parsed.cloudCover - 0.4) < EPS)
  assert.ok(Math.abs(parsed.cloudLow - 0.4) < EPS)
  assert.ok(Math.abs(parsed.cloudMid - 0.4) < EPS)
  assert.ok(Math.abs(parsed.cloudHigh - 0.4) < EPS)
})

test('parseOpenMeteoCurrent clamps dry 995 hPa breezy day stormIndex <= 0.25 (no fake lightning)', () => {
  const breezyDry = parseOpenMeteoCurrent({
    temperature_2m: 14,
    pressure_msl: 995,
    cloud_cover: 75,
    cloud_cover_low: 60,
    cloud_cover_mid: 40,
    cloud_cover_high: 85,
    wind_speed_10m: 48,
    wind_direction_10m: 260,
    precipitation: 0,
    rain: 0,
    snowfall: 0,
    weather_code: 3,
  })

  assert.equal(breezyDry.precipMm, 0)
  assert.ok(breezyDry.stormIndex <= 0.25, `Expected dry stormIndex <= 0.25, got ${breezyDry.stormIndex}`)

  const extremeDryGale = parseOpenMeteoCurrent({
    pressure_msl: 970,
    wind_speed_10m: 95,
    precipitation: 0,
    weather_code: 2,
  })
  assert.ok(extremeDryGale.stormIndex <= 0.25, `Expected extreme dry gale stormIndex <= 0.25, got ${extremeDryGale.stormIndex}`)
})

test('parseOpenMeteoCurrent maps WMO thunderstorms (95, 96, 99) to stormIndex >= 0.78', () => {
  for (const code of [95, 96, 99]) {
    const storm = parseOpenMeteoCurrent({
      temperature_2m: 22,
      pressure_msl: 1004,
      cloud_cover: 96,
      cloud_cover_low: 90,
      cloud_cover_mid: 95,
      cloud_cover_high: 100,
      wind_speed_10m: 36,
      wind_direction_10m: 220,
      precipitation: 7.5,
      weather_code: code,
    })

    assert.equal(storm.weatherCode, code)
    assert.ok(storm.stormIndex >= 0.78, `Expected stormIndex >= 0.78 for WMO ${code}, got ${storm.stormIndex}`)
    assert.ok(storm.stormIndex <= 1.0)
  }
})

test('parseOpenMeteoCurrent maps heavy rain/showers (63, 65, 81, 82) or precip >= 2.5mm to 0.35..0.68', () => {
  for (const code of [63, 65, 81, 82]) {
    const rainy = parseOpenMeteoCurrent({
      pressure_msl: 1003,
      wind_speed_10m: 28,
      cloud_cover: 95,
      precipitation: 4.2,
      weather_code: code,
    })
    assert.ok(
      rainy.stormIndex >= 0.35 && rainy.stormIndex <= 0.68,
      `Expected stormIndex in [0.35, 0.68] for WMO ${code}, got ${rainy.stormIndex}`,
    )
  }

  const heavyPrecipNonStormCode = parseOpenMeteoCurrent({
    pressure_msl: 1009,
    wind_speed_10m: 15,
    cloud_cover: 85,
    precipitation: 3.0,
    weather_code: 61,
  })
  assert.ok(
    heavyPrecipNonStormCode.stormIndex >= 0.35 && heavyPrecipNonStormCode.stormIndex <= 0.68,
    `Expected stormIndex in [0.35, 0.68] for precip 3.0 mm, got ${heavyPrecipNonStormCode.stormIndex}`,
  )
})

test('windFromDegToAdvection converts meteorological FROM direction into (+X East, +Z South) advection', () => {
  const fromWest = windFromDegToAdvection(270, 10)
  assert.ok(Math.abs(fromWest.x - 10) < 1e-6, `270° should blow East (+X): got x=${fromWest.x}`)
  assert.ok(Math.abs(fromWest.z) < 1e-6, `270° should have z≈0: got z=${fromWest.z}`)

  const fromNorth = windFromDegToAdvection(0, 10)
  assert.ok(Math.abs(fromNorth.x) < 1e-6, `0° should have x≈0: got x=${fromNorth.x}`)
  assert.ok(Math.abs(fromNorth.z - 10) < 1e-6, `0° should blow South (+Z): got z=${fromNorth.z}`)

  const fromEast = windFromDegToAdvection(90, 10)
  assert.ok(Math.abs(fromEast.x + 10) < 1e-6, `90° should blow West (-X): got x=${fromEast.x}`)
  assert.ok(Math.abs(fromEast.z) < 1e-6, `90° should have z≈0: got z=${fromEast.z}`)

  const fromSouth = windFromDegToAdvection(180, 10)
  assert.ok(Math.abs(fromSouth.x) < 1e-6, `180° should have x≈0: got x=${fromSouth.x}`)
  assert.ok(Math.abs(fromSouth.z + 10) < 1e-6, `180° should blow North (-Z): got z=${fromSouth.z}`)
})

test('computeActiveClusterCount returns 0 for clear low/mid skies and scales with layered cover', () => {
  assert.equal(computeActiveClusterCount(0, 0, 0, 0, 140), 0)
  // High cirrus overcast (cloudCover=0.9) with clear low/mid layers should spawn 0 low cumulus clusters
  assert.equal(computeActiveClusterCount(0.01, 0.02, 0.9, 0.0, 140), 0)

  const partlyCloudy = computeActiveClusterCount(0.5, 0.5, 0.5, 0, 140)
  assert.ok(partlyCloudy > 50 && partlyCloudy < 90, `Expected mid count, got ${partlyCloudy}`)

  // Low clouds weighted heavier (0.65) than mid clouds (0.35)
  const lowDominated = computeActiveClusterCount(0.8, 0.1, 0.8, 0, 140)
  const midDominated = computeActiveClusterCount(0.1, 0.8, 0.8, 0, 140)
  assert.ok(lowDominated > midDominated, `Expected low-dominated (${lowDominated}) > mid-dominated (${midDominated})`)

  // Falls back to cloudCover if low/mid omitted
  assert.equal(computeActiveClusterCount(undefined, undefined, 0, 0, 140), 0)
  assert.equal(computeActiveClusterCount(1, 1, 1, 0.9, 140), 140)
})

test('WeatherSim auto-refreshes live weather after teleport debounce and respects lightning threshold > 0.55', async () => {
  const sim = new WeatherSim()
  const fetchUrls = []
  const origFetch = globalThis.fetch

  globalThis.fetch = async (url) => {
    fetchUrls.push(String(url))
    return {
      ok: true,
      async json() {
        return {
          current: {
            temperature_2m: 29,
            pressure_msl: 1014,
            cloud_cover: 0,
            cloud_cover_low: 0,
            cloud_cover_mid: 0,
            cloud_cover_high: 0,
            wind_speed_10m: 14.4,
            wind_direction_10m: 270,
            precipitation: 0,
            rain: 0,
            snowfall: 0,
            weather_code: 0,
          },
        }
      },
    }
  }

  try {
    const worldState = {
      elapsedSimSec: 0,
      realElapsedSec: 0,
      camera: { latDeg: 51.5074, lonDeg: -0.1278, altitude: 500 },
      astronomy: { sunElevationDeg: 35 },
      toggles: { clouds: true },
      weather: {
        source: 'procedural',
        windSpeedMs: 5,
        windDirDeg: 240,
        windVector: { x: 0, z: 0 },
        pressureHpa: 1013,
        temperatureC: 15,
        cloudCover: 0.4,
        stormIndex: 0.1,
      },
    }

    sim.ctx = { worldState, events: { emit() {} } }
    // Seed live override in London (dry low-pressure breezy day -> stormIndex <= 0.25)
    sim._liveOverride = {
      fetchedAt: Date.now(),
      latDeg: 51.5074,
      lonDeg: -0.1278,
      ...parseOpenMeteoCurrent({
        pressure_msl: 995,
        wind_speed_10m: 45,
        wind_direction_10m: 270,
        cloud_cover: 80,
        cloud_cover_low: 60,
        cloud_cover_mid: 50,
        cloud_cover_high: 70,
        precipitation: 0,
        weather_code: 3,
      }),
    }

    // Tick at London: no fetch triggered, no fake lightning even with cooldown expired
    sim._lightningCooldown = 0
    sim.tick(0.5, worldState)
    assert.equal(fetchUrls.length, 0)
    assert.equal(worldState.weather.lightningFlash, 0)
    assert.ok(worldState.weather.windVector.x > 0, '270° wind should advect East (+X)')

    // Teleport to Cairo (> 0.35° away)
    worldState.camera.latDeg = 30.0444
    worldState.camera.lonDeg = 31.2357

    // First tick arms the 1.2s debounce without immediately fetching
    sim.tick(0.1, worldState)
    assert.equal(fetchUrls.length, 0)

    // Advance past 1.2s debounce
    sim.tick(0.7, worldState)
    assert.equal(fetchUrls.length, 0)
    sim.tick(0.6, worldState)
    await new Promise((r) => setTimeout(r, 15))

    assert.equal(fetchUrls.length, 1)
    assert.match(fetchUrls[0], /latitude=30\.044&longitude=31\.236/)
    assert.match(fetchUrls[0], /cloud_cover_low,cloud_cover_mid,cloud_cover_high/)
    assert.match(fetchUrls[0], /weather_code/)

    // Next tick applies Cairo's clear 0% weather
    sim.tick(0.1, worldState)
    assert.equal(worldState.weather.cloudCover, 0)
    assert.equal(worldState.weather.cloudLow, 0)
    assert.equal(worldState.weather.weatherLabel, 'Clear Sky')

    const telemetry = sim.getTelemetry()
    assert.equal(telemetry.Condition, 'Clear Sky')
    assert.equal(telemetry['Layers L/M/H'], '0% / 0% / 0%')
  } finally {
    globalThis.fetch = origFetch
  }
})

import { Subsystem } from '../../core/Subsystem.js'
import { clamp, lerp, smoothstep } from '../../core/constants.js'

const WIND_MAX_ALT_M = 18_000
const SURF_MAX_ALT_M = 1_200
const VACUUM_ALT_M = 25_000
const LIGHTNING_THRESHOLD = 0.65
const THUNDER_COOLDOWN_SEC = 2.8
const THUNDER_ACTIVE_TAIL_SEC = 3.6
const SURF_LFO_HZ = 0.11

/**
 * Generate a seamlessly looping stereo Pink Noise AudioBuffer using Paul Kellet's
 * 7-stage filter with an equal-power tail crossfade (zero loop click, zero external assets).
 */
function createPinkNoiseBuffer(audioCtx, durationSec = 4.0) {
  const sampleRate = audioCtx.sampleRate
  const length = Math.max(2048, Math.floor(sampleRate * durationSec))
  const fadeLen = Math.min(Math.floor(sampleRate * 0.2), Math.floor(length * 0.25))
  const buffer = audioCtx.createBuffer(2, length, sampleRate)

  for (let ch = 0; ch < 2; ch++) {
    const raw = new Float32Array(length + fadeLen)
    let b0 = 0
    let b1 = 0
    let b2 = 0
    let b3 = 0
    let b4 = 0
    let b5 = 0
    let b6 = 0
    for (let i = 0; i < raw.length; i++) {
      const white = Math.random() * 2 - 1
      b0 = 0.99886 * b0 + white * 0.0555179
      b1 = 0.99332 * b1 + white * 0.0750759
      b2 = 0.96900 * b2 + white * 0.1538520
      b3 = 0.86650 * b3 + white * 0.3104856
      b4 = 0.55000 * b4 + white * 0.5329522
      b5 = -0.7616 * b5 - white * 0.0168980
      const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362
      b6 = white * 0.115926
      raw[i] = pink * 0.11
    }

    const out = buffer.getChannelData(ch)
    for (let i = 0; i < length; i++) {
      out[i] = raw[i]
    }
    for (let i = 0; i < fadeLen; i++) {
      const t = i / fadeLen
      const fadeIn = Math.sin(t * Math.PI * 0.5)
      const fadeOut = Math.cos(t * Math.PI * 0.5)
      out[i] = out[i] * fadeIn + raw[length + i] * fadeOut
    }
  }

  return buffer
}

/**
 * Generate a deep stereo Brown/Red Noise AudioBuffer for sub-bass thunder rumbles.
 */
function createBrownNoiseBuffer(audioCtx, durationSec = 3.5) {
  const sampleRate = audioCtx.sampleRate
  const length = Math.max(2048, Math.floor(sampleRate * durationSec))
  const buffer = audioCtx.createBuffer(2, length, sampleRate)

  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch)
    let last = 0
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1
      last = (last + 0.028 * white) / 1.028
      out[i] = clamp(last * 3.2, -1, 1)
    }
  }

  return buffer
}

/**
 * Generate a short stereo White Noise AudioBuffer for lightning crackle bursts.
 */
function createWhiteNoiseBuffer(audioCtx, durationSec = 1.2) {
  const sampleRate = audioCtx.sampleRate
  const length = Math.max(1024, Math.floor(sampleRate * durationSec))
  const buffer = audioCtx.createBuffer(2, length, sampleRate)

  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch)
    for (let i = 0; i < length; i++) {
      out[i] = Math.random() * 2 - 1
    }
  }

  return buffer
}

/**
 * AudioSim — 100% Procedural Spatial WebAudio Ambience Subsystem (zero external audio files).
 *
 * Muted by default (`worldState.toggles.audio = false`) and lazily creates/resumes its
 * `AudioContext` strictly on explicit user opt-in (compliant with browser autoplay policies).
 *
 * Synthesizes 4 live environmental layers driven smoothly by `worldState`:
 *  1. Wind bed       — dual low-pass + band-pass pink noise scaled by `weather.windSpeedMs` (0 m -> 18 km)
 *  2. Coastal surf   — 0.11 Hz ocean-swell LFO modulating low-pass noise (< 1,200 m, tide-boosted)
 *  3. Thunder rumble — rising-edge trigger on `weather.lightningFlash > 0.65` with cooldown (sub-bass + crackle)
 *  4. Vacuum fade    — smooth stratospheric attenuation to pure atmospheric silence above 25 km
 */
export class AudioSim extends Subsystem {
  constructor() {
    super({ id: 'audio', label: 'Spatial WebAudio', priority: 70 })

    this.ctx = null
    this._audioEnabled = false
    this._audioCtx = null
    this._graphBuilt = false
    this._disposed = false

    // Shared noise buffers
    this._pinkBuf = null
    this._brownBuf = null
    this._whiteBuf = null

    // Core WebAudio graph nodes
    this._masterGain = null
    this._compressor = null
    this._atmoGain = null

    // Wind bed nodes
    this._windSrc = null
    this._windLp = null
    this._windBp = null
    this._windBpGain = null
    this._windLfo = null
    this._windLfoGain = null
    this._windGain = null

    // Coastal ocean surf nodes
    this._surfSrc = null
    this._surfLp = null
    this._surfWaveGain = null
    this._surfLfo = null
    this._surfLfoFilterGain = null
    this._surfLfoAmpGain = null
    this._surfGain = null

    // Active one-shot thunder voices for clean disposal
    this._activeShots = new Set()

    // Reactive state & telemetry cache
    this._prevLightningFlash = 0
    this._thunderCooldownSec = 0
    this._thunderActiveSec = 0
    this._pendingSuspend = false
    this._suspendTimerSec = 0

    this._lastAltM = 0
    this._lastWindGain = 0
    this._lastSurfGain = 0
    this._lastAtmoFactor = 1
  }

  async init(ctx) {
    this.ctx = ctx
    if (ctx?.worldState?.toggles && ctx.worldState.toggles.audio === undefined) {
      ctx.worldState.toggles.audio = false
    }
    this._audioEnabled = Boolean(ctx?.worldState?.toggles?.audio)
    this._lastAltM = ctx?.worldState?.camera?.altitude ?? 0
  }

  /**
   * Enable or mute procedural WebAudio ambience.
   * Syncs cleanly to `worldState.toggles.audio` and creates/resumes `AudioContext` only when enabled.
   */
  setEnabled(enabled) {
    if (this._disposed) return false
    const next = Boolean(enabled)
    this._audioEnabled = next
    if (this.ctx?.worldState?.toggles) {
      this.ctx.worldState.toggles.audio = next
    }

    if (next) {
      this._pendingSuspend = false
      this._suspendTimerSec = 0
      if (this._ensureAudioGraph()) {
        if (this._audioCtx.state === 'suspended') {
          this._audioCtx.resume().catch(() => {})
        }
        const now = this._audioCtx.currentTime
        this._masterGain.gain.cancelScheduledValues(now)
        this._masterGain.gain.setTargetAtTime(1.0, now, 0.14)
      }
    } else if (this._audioCtx && this._masterGain) {
      const now = this._audioCtx.currentTime
      this._masterGain.gain.cancelScheduledValues(now)
      this._masterGain.gain.setTargetAtTime(0.0, now, 0.08)
      this._pendingSuspend = true
      this._suspendTimerSec = 0.28
    }

    this.ctx?.events?.emit('audio:changed', { enabled: next })
    return next
  }

  isEnabled() {
    return this._audioEnabled
  }

  toggle() {
    return this.setEnabled(!this._audioEnabled)
  }

  _ensureAudioGraph() {
    if (this._graphBuilt && this._audioCtx) return true
    if (this._disposed) return false

    const AudioCtx =
      typeof globalThis !== 'undefined'
        ? globalThis.AudioContext || globalThis.webkitAudioContext
        : null
    if (!AudioCtx) return false

    try {
      const ac = new AudioCtx()
      this._audioCtx = ac

      // Build procedural noise buffers once
      this._pinkBuf = createPinkNoiseBuffer(ac, 4.0)
      this._brownBuf = createBrownNoiseBuffer(ac, 3.5)
      this._whiteBuf = createWhiteNoiseBuffer(ac, 1.2)

      // Master bus: soft DynamicsCompressor limiter prevents clipping during peak storms
      this._compressor = ac.createDynamicsCompressor()
      this._compressor.threshold.value = -12
      this._compressor.knee.value = 18
      this._compressor.ratio.value = 4
      this._compressor.attack.value = 0.005
      this._compressor.release.value = 0.16

      this._masterGain = ac.createGain()
      this._masterGain.gain.value = 0.0

      // Atmospheric bus: fades smoothly to pure 0.0 silence above 25 km (vacuum of space)
      this._atmoGain = ac.createGain()
      this._atmoGain.gain.value = 1.0

      this._atmoGain.connect(this._masterGain)
      this._masterGain.connect(this._compressor)
      this._compressor.connect(ac.destination)

      // --- Layer 1: Wind Bed (low-pass air mass + band-pass gust whistle from pink noise) ---
      this._windSrc = ac.createBufferSource()
      this._windSrc.buffer = this._pinkBuf
      this._windSrc.loop = true

      this._windLp = ac.createBiquadFilter()
      this._windLp.type = 'lowpass'
      this._windLp.frequency.value = 340
      this._windLp.Q.value = 0.85

      this._windBp = ac.createBiquadFilter()
      this._windBp.type = 'bandpass'
      this._windBp.frequency.value = 520
      this._windBp.Q.value = 2.4

      this._windBpGain = ac.createGain()
      this._windBpGain.gain.value = 0.55

      // Slow organic wind-gust sweep LFO (~0.17 Hz) modulating band-pass center frequency
      this._windLfo = ac.createOscillator()
      this._windLfo.type = 'sine'
      this._windLfo.frequency.value = 0.17

      this._windLfoGain = ac.createGain()
      this._windLfoGain.gain.value = 95

      this._windGain = ac.createGain()
      this._windGain.gain.value = 0.0

      this._windLfo.connect(this._windLfoGain)
      this._windLfoGain.connect(this._windBp.frequency)

      this._windSrc.connect(this._windLp)
      this._windSrc.connect(this._windBp)
      this._windLp.connect(this._windGain)
      this._windBp.connect(this._windBpGain)
      this._windBpGain.connect(this._windGain)
      this._windGain.connect(this._atmoGain)

      // --- Layer 2: Coastal Ocean Surf (0.11 Hz wave-surge LFO modulating low-pass noise) ---
      this._surfSrc = ac.createBufferSource()
      this._surfSrc.buffer = this._pinkBuf
      this._surfSrc.loop = true

      this._surfLp = ac.createBiquadFilter()
      this._surfLp.type = 'lowpass'
      this._surfLp.frequency.value = 340
      this._surfLp.Q.value = 0.8

      this._surfWaveGain = ac.createGain()
      this._surfWaveGain.gain.value = 0.62

      this._surfLfo = ac.createOscillator()
      this._surfLfo.type = 'sine'
      this._surfLfo.frequency.value = SURF_LFO_HZ

      this._surfLfoFilterGain = ac.createGain()
      this._surfLfoFilterGain.gain.value = 185

      this._surfLfoAmpGain = ac.createGain()
      this._surfLfoAmpGain.gain.value = 0.34

      this._surfGain = ac.createGain()
      this._surfGain.gain.value = 0.0

      this._surfLfo.connect(this._surfLfoFilterGain)
      this._surfLfoFilterGain.connect(this._surfLp.frequency)
      this._surfLfo.connect(this._surfLfoAmpGain)
      this._surfLfoAmpGain.connect(this._surfWaveGain.gain)

      this._surfSrc.connect(this._surfLp)
      this._surfLp.connect(this._surfWaveGain)
      this._surfWaveGain.connect(this._surfGain)
      this._surfGain.connect(this._atmoGain)

      // Start continuous sources (staggered pink-noise phase so wind & surf are decorrelated)
      const t0 = ac.currentTime
      this._windSrc.start(t0, 0.0)
      this._surfSrc.start(t0, 1.73)
      this._windLfo.start(t0)
      this._surfLfo.start(t0)

      this._graphBuilt = true
      return true
    } catch {
      this._audioCtx = null
      this._graphBuilt = false
      return false
    }
  }

  /**
   * Synthesize a one-shot thunderclap + rolling sub-bass rumble (no external audio assets).
   */
  _triggerThunder(intensity = 1.0, altitudeM = 0) {
    if (!this._audioCtx || !this._atmoGain || this._audioCtx.state !== 'running') return
    if (altitudeM >= VACUUM_ALT_M) return

    const ac = this._audioCtx
    const now = ac.currentTime
    const altScale = 1.0 - smoothstep(2_500, VACUUM_ALT_M, altitudeM)
    const level = clamp(intensity, 0.45, 1.35) * altScale
    if (level <= 0.02) return

    const shotNodes = []
    const registerNode = (node) => {
      shotNodes.push(node)
      return node
    }

    // 1. Deep filtered brown-noise sub-bass thunder roll (185 Hz -> 38 Hz sweep)
    const rumbleSrc = registerNode(ac.createBufferSource())
    rumbleSrc.buffer = this._brownBuf
    rumbleSrc.loop = false

    const rumbleFilter = registerNode(ac.createBiquadFilter())
    rumbleFilter.type = 'lowpass'
    rumbleFilter.Q.value = 1.15
    rumbleFilter.frequency.setValueAtTime(190 + Math.random() * 55, now)
    rumbleFilter.frequency.exponentialRampToValueAtTime(38, now + 3.2)

    const rumbleGain = registerNode(ac.createGain())
    rumbleGain.gain.setValueAtTime(0.0001, now)
    rumbleGain.gain.linearRampToValueAtTime(0.55 * level, now + 0.07)
    rumbleGain.gain.exponentialRampToValueAtTime(0.18 * level, now + 0.85)
    rumbleGain.gain.exponentialRampToValueAtTime(0.0001, now + 3.45)

    rumbleSrc.connect(rumbleFilter)
    rumbleFilter.connect(rumbleGain)
    rumbleGain.connect(this._atmoGain)

    // 2. Sub-bass pressure-wave boom oscillator (56 Hz -> 25 Hz pitch drop)
    const subOsc = registerNode(ac.createOscillator())
    subOsc.type = 'sine'
    subOsc.frequency.setValueAtTime(54 + Math.random() * 12, now)
    subOsc.frequency.exponentialRampToValueAtTime(24, now + 1.85)

    const subGain = registerNode(ac.createGain())
    subGain.gain.setValueAtTime(0.0001, now)
    subGain.gain.linearRampToValueAtTime(0.28 * level, now + 0.045)
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 2.0)

    subOsc.connect(subGain)
    subGain.connect(this._atmoGain)

    // 3. Crisp atmospheric crackle decay (band-passed white noise snap)
    const crackleSrc = registerNode(ac.createBufferSource())
    crackleSrc.buffer = this._whiteBuf
    crackleSrc.loop = false

    const crackleFilter = registerNode(ac.createBiquadFilter())
    crackleFilter.type = 'bandpass'
    crackleFilter.frequency.setValueAtTime(920 + Math.random() * 340, now)
    crackleFilter.frequency.exponentialRampToValueAtTime(260, now + 0.55)
    crackleFilter.Q.value = 1.35

    const crackleGain = registerNode(ac.createGain())
    crackleGain.gain.setValueAtTime(0.0001, now)
    crackleGain.gain.linearRampToValueAtTime(0.14 * level, now + 0.015)
    crackleGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.62)

    crackleSrc.connect(crackleFilter)
    crackleFilter.connect(crackleGain)
    crackleGain.connect(this._atmoGain)

    const entry = {
      sources: [rumbleSrc, subOsc, crackleSrc],
      nodes: shotNodes,
    }
    this._activeShots.add(entry)

    rumbleSrc.onended = () => {
      for (const n of shotNodes) {
        try {
          n.disconnect()
        } catch {
          // ignore disconnect errors during teardown
        }
      }
      this._activeShots.delete(entry)
    }

    rumbleSrc.start(now)
    rumbleSrc.stop(now + 3.5)
    subOsc.start(now)
    subOsc.stop(now + 2.05)
    crackleSrc.start(now)
    crackleSrc.stop(now + 0.65)

    this._thunderCooldownSec = THUNDER_COOLDOWN_SEC
    this._thunderActiveSec = THUNDER_ACTIVE_TAIL_SEC
  }

  tick(dt, worldState) {
    if (this._disposed) return

    // Keep timers ticking smoothly
    if (this._thunderCooldownSec > 0) {
      this._thunderCooldownSec = Math.max(0, this._thunderCooldownSec - dt)
    }
    if (this._thunderActiveSec > 0) {
      this._thunderActiveSec = Math.max(0, this._thunderActiveSec - dt)
    }

    // Rising-edge thunder trigger on lightningFlash > 0.65 (with cooldown so it never spams)
    const flash = worldState.weather?.lightningFlash ?? 0
    const alt = Math.max(0, worldState.camera?.altitude ?? 0)
    const risingEdge = flash > LIGHTNING_THRESHOLD && this._prevLightningFlash <= LIGHTNING_THRESHOLD
    this._prevLightningFlash = flash

    if (risingEdge && this._audioEnabled && this._thunderCooldownSec <= 0 && alt < VACUUM_ALT_M) {
      const stormIntensity = clamp(0.65 + (worldState.weather?.stormIndex ?? 0.5) * 0.5, 0.55, 1.25)
      this._triggerThunder(stormIntensity, alt)
    }
  }

  render(renderer, scene, camera, worldState, frameDt) {
    void renderer
    void scene
    void camera
    if (this._disposed) return

    // Honor direct mutations of `worldState.toggles.audio` from HUD or console scripts
    const toggleAudio = Boolean(worldState.toggles?.audio)
    if (toggleAudio !== this._audioEnabled) {
      this.setEnabled(toggleAudio)
    }

    // Complete smooth fade-out before suspending AudioContext to avoid mute click
    if (this._pendingSuspend && !this._audioEnabled && this._audioCtx) {
      this._suspendTimerSec -= frameDt
      if (this._suspendTimerSec <= 0) {
        this._pendingSuspend = false
        if (this._audioCtx.state === 'running') {
          this._audioCtx.suspend().catch(() => {})
        }
      }
    }

    const alt = Math.max(0, worldState.camera?.altitude ?? 0)
    const windSpeedMs = Math.max(0, worldState.weather?.windSpeedMs ?? 0)
    const tideMeters = worldState.astronomy?.tideMeters ?? 0
    const waterOn = worldState.toggles?.water !== false

    // 4. Stratosphere / Orbital transition -> pure atmospheric silence above 25 km
    const atmoFactor = alt >= VACUUM_ALT_M ? 0 : 1.0 - smoothstep(14_000, VACUUM_ALT_M, alt)

    // 1. Wind bed: cutoff & gain scale with windSpeedMs, attenuate cleanly 0 m -> 18 km
    const windAlt = alt >= WIND_MAX_ALT_M ? 0 : 1.0 - smoothstep(450, WIND_MAX_ALT_M, alt)
    const windNorm = clamp(windSpeedMs / 22.0, 0, 1)
    const windGainTarget = (0.04 + Math.pow(windNorm, 1.35) * 0.28) * windAlt
    const windLpFreq = lerp(175, 940, windNorm)
    const windBpFreq = lerp(280, 1480, windNorm)
    const windGustDepth = lerp(45, 240, windNorm)

    // 2. Coastal ocean surf: audible below 1,200 m, boosted near high tide, muted if water OFF
    const surfAlt = alt >= SURF_MAX_ALT_M ? 0 : 1.0 - smoothstep(90, SURF_MAX_ALT_M, alt)
    const tideBoost = 1.0 + clamp(tideMeters, -1.5, 1.5) * 0.18
    const surfGainTarget = waterOn ? 0.19 * surfAlt * tideBoost : 0.0
    const surfBaseFreq = lerp(290, 420, clamp((tideMeters + 1.2) / 2.4, 0, 1))

    this._lastAltM = alt
    this._lastAtmoFactor = atmoFactor
    this._lastWindGain = windGainTarget * atmoFactor
    this._lastSurfGain = surfGainTarget * atmoFactor

    if (!this._audioEnabled || !this._graphBuilt || !this._audioCtx) return
    if (this._audioCtx.state !== 'running') return

    const now = this._audioCtx.currentTime
    const tc = 0.12

    this._atmoGain.gain.setTargetAtTime(atmoFactor, now, 0.15)
    this._windGain.gain.setTargetAtTime(windGainTarget, now, tc)
    this._windLp.frequency.setTargetAtTime(windLpFreq, now, tc)
    this._windBp.frequency.setTargetAtTime(windBpFreq, now, tc)
    this._windLfoGain.gain.setTargetAtTime(windGustDepth, now, tc)

    this._surfGain.gain.setTargetAtTime(surfGainTarget, now, tc)
    this._surfLp.frequency.setTargetAtTime(surfBaseFreq, now, 0.2)
  }

  getTelemetry() {
    if (!this._audioEnabled) {
      return {
        State: 'Muted',
        Layers: 'Standby',
      }
    }

    const stateLabel =
      !this._audioCtx || this._audioCtx.state === 'running' ? 'Active' : 'Resuming'

    if (this._lastAltM >= VACUUM_ALT_M || this._lastAtmoFactor <= 0.005) {
      return {
        State: stateLabel,
        Layers: 'Vacuum (>25 km)',
      }
    }

    const activeLayers = []
    if (this._lastWindGain > 0.005) activeLayers.push('Wind')
    if (this._lastSurfGain > 0.005) activeLayers.push('Surf')
    if (this._thunderActiveSec > 0) activeLayers.push('Thunder')

    return {
      State: stateLabel,
      Layers: activeLayers.length > 0 ? activeLayers.join(' · ') : 'Stratosphere',
    }
  }

  dispose() {
    this._disposed = true
    this._audioEnabled = false
    this._pendingSuspend = false

    for (const entry of this._activeShots) {
      for (const src of entry.sources) {
        try {
          src.stop()
        } catch {
          // ignore already-stopped sources
        }
      }
      for (const n of entry.nodes) {
        try {
          n.disconnect()
        } catch {
          // ignore disconnect errors
        }
      }
    }
    this._activeShots.clear()

    const stoppable = [this._windSrc, this._windLfo, this._surfSrc, this._surfLfo]
    for (const src of stoppable) {
      if (!src) continue
      try {
        src.stop()
      } catch {
        // ignore already-stopped sources
      }
    }

    const nodes = [
      this._windSrc,
      this._windLp,
      this._windBp,
      this._windBpGain,
      this._windLfo,
      this._windLfoGain,
      this._windGain,
      this._surfSrc,
      this._surfLp,
      this._surfWaveGain,
      this._surfLfo,
      this._surfLfoFilterGain,
      this._surfLfoAmpGain,
      this._surfGain,
      this._atmoGain,
      this._masterGain,
      this._compressor,
    ]
    for (const node of nodes) {
      if (!node) continue
      try {
        node.disconnect()
      } catch {
        // ignore disconnect errors
      }
    }

    if (this._audioCtx) {
      const ac = this._audioCtx
      this._audioCtx = null
      if (ac.state !== 'closed') {
        ac.close().catch(() => {})
      }
    }

    this._pinkBuf = null
    this._brownBuf = null
    this._whiteBuf = null
    this._masterGain = null
    this._compressor = null
    this._atmoGain = null
    this._windSrc = null
    this._windLp = null
    this._windBp = null
    this._windBpGain = null
    this._windLfo = null
    this._windLfoGain = null
    this._windGain = null
    this._surfSrc = null
    this._surfLp = null
    this._surfWaveGain = null
    this._surfLfo = null
    this._surfLfoFilterGain = null
    this._surfLfoAmpGain = null
    this._surfGain = null
    this._graphBuilt = false
  }
}

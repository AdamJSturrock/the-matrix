import * as THREE from 'three/webgpu'
import { Subsystem } from '../../core/Subsystem.js'
import { TAU, clamp, pcgHash } from '../../core/constants.js'

/**
 * CrowdSim:
 *  - Instanced living agents & wildlife boids/herds foundation:
 *      1. Aerial Wildlife Flocks (3D Reynolds Boids: separation, alignment, cohesion + terrain clearance)
 *      2. Valley Wildlife Herds (grazing/roaming deer/elk groups following terrain slope)
 *      3. Walking Human Agents (strolling coastal paths, sheltering when WeatherSim stormIndex rises)
 *  - Designed with clean SoA typed arrays ready for drop-in WebGPU Compute Shader acceleration!
 */
export class CrowdSim extends Subsystem {
  constructor() {
    super({ id: 'agents', label: 'Agents & Wildlife Boids', priority: 60 })
    this.birdCount = 96
    this.herdCount = 48
    this.walkerCount = 64

    this._birds = []
    this._herd = []
    this._walkers = []

    this._birdMesh = null
    this._herdMesh = null
    this._walkerMesh = null
    this._dummy = new THREE.Object3D()
  }

  async init(ctx) {
    this.ctx = ctx
    const { roots, worldState } = ctx
    const sampleH = worldState.planet.sampleLocalHeight

    // 1. Seed 3D aerial bird flock over the valley
    for (let i = 0; i < this.birdCount; i++) {
      const ang = pcgHash(i, 1, 505) * TAU
      const rad = 30 + pcgHash(i, 2, 505) * 190
      const x = Math.cos(ang) * rad
      const z = Math.sin(ang) * rad + 40
      const y = Math.max(25, sampleH(x, z) + 28 + pcgHash(i, 3, 505) * 55)
      this._birds.push({
        x,
        y,
        z,
        vx: -Math.sin(ang) * 12,
        vy: 0,
        vz: Math.cos(ang) * 12,
        phase: pcgHash(i, 4, 505) * TAU,
      })
    }

    // 2. Seed grazing valley wildlife herd
    for (let i = 0; i < this.herdCount; i++) {
      const x = -60 + (pcgHash(i, 5, 505) - 0.5) * 260
      const z = 90 + (pcgHash(i, 6, 505) - 0.5) * 220
      this._herd.push({
        x,
        z,
        vx: (pcgHash(i, 7, 505) - 0.5) * 2,
        vz: (pcgHash(i, 8, 505) - 0.5) * 2,
        goalX: x,
        goalZ: z,
        phase: pcgHash(i, 9, 505) * TAU,
      })
    }

    // 3. Seed walking human agents near coastal overlook & valley paths
    for (let i = 0; i < this.walkerCount; i++) {
      const x = 35 + (pcgHash(i, 11, 505) - 0.5) * 200
      const z = 110 + (pcgHash(i, 12, 505) - 0.5) * 180
      this._walkers.push({
        x,
        z,
        homeX: x,
        homeZ: z,
        goalX: x + (pcgHash(i, 13, 505) - 0.5) * 90,
        goalZ: z + (pcgHash(i, 14, 505) - 0.5) * 90,
        speed: 1.3 + pcgHash(i, 15, 505) * 0.7,
        phase: pcgHash(i, 16, 505) * TAU,
      })
    }

    // Bird V-wing instanced mesh
    const birdGeo = new THREE.ConeGeometry(0.42, 1.35, 3)
    birdGeo.rotateX(Math.PI / 2)
    birdGeo.scale(2.1, 0.25, 1.0)
    const birdMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.7 })
    this._birdMesh = new THREE.InstancedMesh(birdGeo, birdMat, this.birdCount)
    this._birdMesh.name = 'AerialBirdBoids'
    this._birdMesh.frustumCulled = false

    // Wildlife herd instanced mesh
    const herdGeo = new THREE.CapsuleGeometry(0.36, 0.7, 4, 6)
    herdGeo.rotateX(Math.PI / 2)
    herdGeo.translate(0, 0.85, 0)
    const herdMat = new THREE.MeshStandardMaterial({ color: 0x8f6642, roughness: 0.9 })
    this._herdMesh = new THREE.InstancedMesh(herdGeo, herdMat, this.herdCount)
    this._herdMesh.name = 'ValleyWildlifeHerd'
    this._herdMesh.frustumCulled = false

    // Walking human agent instanced mesh
    const walkerGeo = new THREE.CapsuleGeometry(0.28, 1.15, 4, 6)
    walkerGeo.translate(0, 0.88, 0)
    const walkerMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.65 })
    this._walkerMesh = new THREE.InstancedMesh(walkerGeo, walkerMat, this.walkerCount)
    this._walkerMesh.name = 'WalkingHumanAgents'
    this._walkerMesh.frustumCulled = false

    const tint = new THREE.Color()
    for (let i = 0; i < this.walkerCount; i++) {
      tint.setHSL(pcgHash(i, 21, 505), 0.55, 0.58)
      this._walkerMesh.setColorAt(i, tint)
    }
    if (this._walkerMesh.instanceColor) this._walkerMesh.instanceColor.needsUpdate = true

    roots.localRoot.add(this._birdMesh, this._herdMesh, this._walkerMesh)

    worldState.agents.birds = this.birdCount
    worldState.agents.herd = this.herdCount
    worldState.agents.walkers = this.walkerCount
  }

  tick(dt, worldState) {
    if (!worldState.toggles.agents || worldState.paused) return
    const sampleH = worldState.planet.sampleLocalHeight
    const wind = worldState.weather.windVector
    const storm = worldState.weather.stormIndex ?? 0
    const tideM = worldState.astronomy.tideMeters ?? 0

    // 1. Update 3D Reynolds Bird Boids (separation, alignment, cohesion + home tether + wind)
    const birds = this._birds
    const n = birds.length
    for (let i = 0; i < n; i++) {
      const b = birds[i]
      let sepX = 0, sepY = 0, sepZ = 0
      let aliX = 0, aliY = 0, aliZ = 0
      let cohX = 0, cohY = 0, cohZ = 0
      let neighbors = 0

      for (let j = 0; j < n; j++) {
        if (i === j) continue
        const o = birds[j]
        const dx = o.x - b.x
        const dy = o.y - b.y
        const dz = o.z - b.z
        const d2 = dx * dx + dy * dy + dz * dz
        if (d2 < 900 && d2 > 0.001) {
          neighbors++
          aliX += o.vx
          aliY += o.vy
          aliZ += o.vz
          cohX += o.x
          cohY += o.y
          cohZ += o.z
          if (d2 < 85) {
            const inv = 1 / Math.sqrt(d2)
            sepX -= dx * inv
            sepY -= dy * inv
            sepZ -= dz * inv
          }
        }
      }

      if (neighbors > 0) {
        b.vx += ((aliX / neighbors - b.vx) * 0.45 + (cohX / neighbors - b.x) * 0.09 + sepX * 3.2) * dt
        b.vy += ((aliY / neighbors - b.vy) * 0.45 + (cohY / neighbors - b.y) * 0.09 + sepY * 2.4) * dt
        b.vz += ((aliZ / neighbors - b.vz) * 0.45 + (cohZ / neighbors - b.z) * 0.09 + sepZ * 3.2) * dt
      }

      // Soft valley boundary & terrain clearance
      const groundH = Math.max(tideM, sampleH(b.x, b.z))
      if (b.y < groundH + 18) b.vy += 12 * dt
      if (b.y > groundH + 95) b.vy -= 8 * dt
      const distHome = Math.hypot(b.x, b.z - 40)
      if (distHome > 290) {
        b.vx -= (b.x / distHome) * 9 * dt
        b.vz -= ((b.z - 40) / distHome) * 9 * dt
      }

      // Gentle ambient wind drift
      b.vx += wind.x * 0.08 * dt
      b.vz += wind.z * 0.08 * dt

      const spd = Math.hypot(b.vx, b.vy, b.vz) || 1
      const clampedSpd = clamp(spd, 9, 17)
      b.vx = (b.vx / spd) * clampedSpd
      b.vy = (b.vy / spd) * clampedSpd
      b.vz = (b.vz / spd) * clampedSpd

      b.x += b.vx * dt
      b.y += b.vy * dt
      b.z += b.vz * dt
    }

    // 2. Update Valley Wildlife Herd (gentle roaming + terrain avoidance of deep water)
    for (let i = 0; i < this._herd.length; i++) {
      const h = this._herd[i]
      const dx = h.goalX - h.x
      const dz = h.goalZ - h.z
      const d = Math.hypot(dx, dz)
      if (d < 4 || pcgHash(i, Math.floor(worldState.realElapsedSec * 0.2), 99) > 0.996) {
        const ang = pcgHash(i, Math.floor(worldState.realElapsedSec * 10), 77) * TAU
        h.goalX = clamp(h.x + Math.cos(ang) * 45, -240, 240)
        h.goalZ = clamp(h.z + Math.sin(ang) * 45, -160, 260)
      } else {
        const speed = 2.4 * (1 - storm * 0.4)
        const nx = h.x + (dx / d) * speed * dt
        const nz = h.z + (dz / d) * speed * dt
        if (sampleH(nx, nz) > tideM + 1.5) {
          h.vx = (dx / d) * speed
          h.vz = (dz / d) * speed
          h.x = nx
          h.z = nz
        } else {
          h.goalX = 40
          h.goalZ = 40
        }
      }
    }

    // 3. Update Walking Human Agents (retreat toward shelter/home when stormIndex > 0.65)
    for (let i = 0; i < this._walkers.length; i++) {
      const w = this._walkers[i]
      const tx = storm > 0.65 ? w.homeX : w.goalX
      const tz = storm > 0.65 ? w.homeZ : w.goalZ
      const dx = tx - w.x
      const dz = tz - w.z
      const d = Math.hypot(dx, dz)
      if (d < 2.2) {
        const ang = pcgHash(i, Math.floor(worldState.realElapsedSec * 5), 123) * TAU
        w.goalX = w.homeX + Math.cos(ang) * 65
        w.goalZ = w.homeZ + Math.sin(ang) * 65
      } else {
        const nx = w.x + (dx / d) * w.speed * dt
        const nz = w.z + (dz / d) * w.speed * dt
        if (sampleH(nx, nz) > tideM + 1.2) {
          w.x = nx
          w.z = nz
        } else {
          w.goalX = w.homeX
          w.goalZ = w.homeZ
        }
      }
    }
  }

  render(renderer, scene, camera, worldState) {
    void renderer
    void scene
    void camera

    const visible =
      worldState.toggles.agents &&
      worldState.camera.altitude < 4500 &&
      Math.hypot(worldState.camera.localPos.x, worldState.camera.localPos.z) < 5500

    this._birdMesh.visible = visible
    this._herdMesh.visible = visible
    this._walkerMesh.visible = visible
    const totalAgents = this._birds.length + this._herd.length + this._walkers.length
    if (!visible) {
      worldState.flora.culling.agents = { visible: 0, total: totalAgents, culled: 0 }
      return
    }

    const t = worldState.realElapsedSec
    const sampleH = worldState.planet.sampleLocalHeight
    const cullOn = Boolean(worldState.toggles.horizonCulling)
    const isOccluded = worldState.flora.isHorizonOccluded
    let visibleAgents = 0

    // Update bird matrices with subtle wing-beat scale pulse + horizon culling
    for (let i = 0; i < this._birds.length; i++) {
      const b = this._birds[i]
      if (cullOn && isOccluded(b.x, b.z, b.y + 1.2)) {
        this._dummy.position.set(b.x, b.y - 20, b.z)
        this._dummy.scale.set(0, 0, 0)
      } else {
        visibleAgents++
        const yaw = Math.atan2(b.vx, b.vz)
        const pitch = -Math.atan2(b.vy, Math.hypot(b.vx, b.vz) || 1)
        const flap = 0.65 + 0.35 * Math.sin(t * 11 + b.phase)
        this._dummy.position.set(b.x, b.y, b.z)
        this._dummy.rotation.set(pitch, yaw, 0)
        this._dummy.scale.set(1.0, flap, 1.0)
      }
      this._dummy.updateMatrix()
      this._birdMesh.setMatrixAt(i, this._dummy.matrix)
    }
    this._birdMesh.instanceMatrix.needsUpdate = true

    // Update wildlife herd matrices + horizon culling
    for (let i = 0; i < this._herd.length; i++) {
      const h = this._herd[i]
      const y = sampleH(h.x, h.z)
      if (cullOn && isOccluded(h.x, h.z, y + 1.8)) {
        this._dummy.position.set(h.x, y - 10, h.z)
        this._dummy.scale.set(0, 0, 0)
      } else {
        visibleAgents++
        const stride = Math.abs(Math.sin(t * 4.5 + h.phase)) * 0.14
        this._dummy.position.set(h.x, y + stride, h.z)
        this._dummy.rotation.set(0, Math.atan2(h.vx, h.vz), 0)
        this._dummy.scale.setScalar(1.0)
      }
      this._dummy.updateMatrix()
      this._herdMesh.setMatrixAt(i, this._dummy.matrix)
    }
    this._herdMesh.instanceMatrix.needsUpdate = true

    // Update walking human agent matrices + horizon culling
    for (let i = 0; i < this._walkers.length; i++) {
      const w = this._walkers[i]
      const y = sampleH(w.x, w.z)
      if (cullOn && isOccluded(w.x, w.z, y + 2.0)) {
        this._dummy.position.set(w.x, y - 10, w.z)
        this._dummy.scale.set(0, 0, 0)
      } else {
        visibleAgents++
        const bob = Math.abs(Math.sin(t * 6.2 + w.phase)) * 0.08
        this._dummy.position.set(w.x, y + bob, w.z)
        this._dummy.rotation.set(0, Math.atan2(w.goalX - w.x, w.goalZ - w.z), 0)
        this._dummy.scale.setScalar(1.0)
      }
      this._dummy.updateMatrix()
      this._walkerMesh.setMatrixAt(i, this._dummy.matrix)
    }
    this._walkerMesh.instanceMatrix.needsUpdate = true

    worldState.flora.culling.agents = {
      visible: visibleAgents,
      total: totalAgents,
      culled: totalAgents - visibleAgents,
    }
  }

  getTelemetry() {
    const a = this.ctx?.worldState.agents
    const on = this.ctx?.worldState.toggles.agents
    const ac = this.ctx?.worldState.flora.culling.agents
    if (!a) return {}
    return {
      Status: on ? 'Active' : 'Paused',
      'Bird Boids': `${a.birds} flocking`,
      'Herd / Humans': `${a.herd} wildlife · ${a.walkers} agents`,
      'Horizon Culled': ac ? `${ac.culled} / ${ac.total}` : '0',
    }
  }

  dispose() {
    for (const m of [this._birdMesh, this._herdMesh, this._walkerMesh]) {
      m?.geometry.dispose()
      m?.material.dispose()
    }
  }
}

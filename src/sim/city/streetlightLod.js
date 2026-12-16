import * as THREE from 'three/webgpu'
import { attribute, cameraProjectionMatrix, exp, uv, varying, vec3, viewportSize } from 'three/tsl'
import { clamp, computeENUBasis, smoothstep } from '../../core/constants.js'

export const HALO_START_M = 300
export const HALO_FULL_M = 680
export const VIIRS_HANDOFF_M = 3000

// World-fixed cells, independent of the floating origin. A district contains
// 3 x 3 x 3 blocks, including on the negative side of each ECEF axis.
function groupFor(groups, position, pitch) {
  const key = [position.x, position.y, position.z].map(v => Math.floor(v / pitch)).join('/')
  let group = groups.get(key)
  if (!group) {
    group = { x: 0, y: 0, z: 0, power: 0 }
    groups.set(key, group)
  }
  return group
}

function accumulate(group, p, power) {
  group.x += p.x * power
  group.y += p.y * power
  group.z += p.z * power
  group.power += power
}

/** The bulb is 1.56 m along the cantilever, 6.03 m above the base. */
function bulbPosition(site) {
  const { east, north, up } = computeENUBasis(site.latDeg, site.lonDeg)
  const yaw = site.rotY || 0
  const e = 1.56 * Math.cos(yaw)
  const n = 1.56 * Math.sin(yaw)
  const p = {}
  for (const k of ['x', 'y', 'z']) p[k] = site.ecef[k] + 6.03 * up[k] + e * east[k] + n * north[k]
  return p
}

/**
 * A bounded, additive halo layer for the currently streamed city tiles.
 * The city has at most 572 sites, so we can compact the visible groups on
 * the CPU in one pass and upload one vec4 per glow without GPU readbacks.
 */
export class StreetlightLod {
  constructor(maxSites, night) {
    this.sources = []
    this.blocks = []
    this.districts = []
    this.signature = null
    this.relative = new THREE.Vector3()
    this.stats = { singles: 0, blocks: 0, districts: 0 }
    // Only adjacent levels overlap. A source contributes to at most two slots.
    this.lights = new THREE.InstancedBufferAttribute(new Float32Array(2 * maxSites * 4), 4)
      .setUsage(THREE.DynamicDrawUsage)
    const geometry = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry())
    geometry.setAttribute('aLamp', this.lights)
    geometry.instanceCount = 0
    const mat = new THREE.SpriteNodeMaterial({
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: false,
    })
    const lamp = attribute('aLamp', 'vec4')
    const area = lamp.w.max(1)
    // Larger groups spread their light over more pixels. Scale peak intensity
    // inversely with area so crossfading cannot add a second copy of the flux.
    mat.positionNode = lamp.xyz
    mat.scaleNode = area.sqrt().mul(20).div(viewportSize.y.mul(cameraProjectionMatrix[1][1]))
    const r2 = uv().sub(0.5).lengthSq()
    const halo = exp(r2.mul(-108)).add(exp(r2.mul(-21)).mul(0.14))
    mat.colorNode = vec3(0.85, 0.58, 0.25).mul(varying(lamp.w.div(area))).mul(night)
    mat.opacityNode = halo.mul(night)
    this.mesh = new THREE.Mesh(geometry, mat)
    this.mesh.name = 'RealCityStreetlightClusters'
    this.mesh.frustumCulled = false
    this.mesh.visible = false
  }

  sync(tiles, signature) {
    if (this.signature === signature) return
    this.signature = signature
    this.sources.length = 0
    const blocks = new Map()
    const districts = new Map()
    for (const tile of tiles) {
      for (const site of tile.lampSites ?? []) {
        const bulb = bulbPosition(site)
        this.sources.push({
          bulb,
          block: groupFor(blocks, bulb, 96),
          district: groupFor(districts, bulb, 288),
        })
      }
    }
    this.blocks = [...blocks.values()]
    this.districts = [...districts.values()]
  }

  hide() {
    this.mesh.visible = false
    this.mesh.geometry.instanceCount = 0
    this.stats.singles = this.stats.blocks = this.stats.districts = 0
  }

  flush(groups, count) {
    for (const g of groups) {
      if (g.power <= 0) continue
      this.lights.setXYZW(count++, g.x / g.power, g.y / g.power, g.z / g.power, g.power)
      g.x = g.y = g.z = g.power = 0
    }
    return count
  }

  update(frame, eye, altitude, camera) {
    // Use angular size for the two grouping transitions. Clamp their ranges
    // to keep the nearby model fade and final satellite fade independent.
    const zoom = clamp((camera?.projectionMatrix.elements[5] ?? 1.7) / 1.7, 0.65, 1.8)
    const blockStart = Math.max(680, 780 * zoom)
    const districtStart = Math.min(1760, Math.max(blockStart + 410, 1490 * zoom))
    const altitudeFade = 1 - smoothstep(2300, VIIRS_HANDOFF_M, altitude)
    let count = 0
    for (const s of this.sources) {
      const p = frame.ecefToCameraRel(s.bulb, eye, this.relative)
      const distance = p.length()
      if (distance <= HALO_START_M || distance >= VIIRS_HANDOFF_M) continue
      const power = smoothstep(HALO_START_M, HALO_FULL_M, distance) * altitudeFade *
        (1 - smoothstep(2150, VIIRS_HANDOFF_M, distance))
      const grouped = smoothstep(blockStart, blockStart + 350, distance)
      const far = smoothstep(districtStart, districtStart + 380, distance)
      if (grouped < 1) this.lights.setXYZW(count++, p.x, p.y, p.z, power * (1 - grouped))
      if (grouped > far) accumulate(s.block, p, power * (grouped - far))
      if (far > 0) accumulate(s.district, p, power * far)
    }
    this.stats.singles = count
    count = this.flush(this.blocks, count)
    this.stats.blocks = count - this.stats.singles
    count = this.flush(this.districts, count)
    this.stats.districts = count - this.stats.blocks - this.stats.singles
    this.mesh.geometry.instanceCount = count
    this.mesh.visible = count > 0
    if (count > 0) {
      this.lights.clearUpdateRanges()
      this.lights.addUpdateRange(0, 4 * count)
      this.lights.needsUpdate = true
    }
  }

  dispose() {
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}

// WebGPU / TSL materials, wind node and MeshletDrawingPipeline forest helpers
// for stock Three.js >= 0.187.0. Imported via `threejs-tree-gen/webgpu` so
// WebGL2-only bundles never pull in `three/webgpu` or `three/tsl`.
import * as T from 'three/webgpu'
import {
  Fn,
  If,
  attribute,
  clamp,
  cos,
  dot,
  float,
  fract,
  frontFacing,
  length,
  max,
  min,
  mix,
  modelWorldMatrix,
  normalLocal,
  positionLocal,
  sin,
  sqrt,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import { planForest } from './forest/plan.js'
import { createForestModel } from './forest/model.js'
import { isRigid } from './nature/catalog.js'

const TAU = Math.PI * 2

export function createWebGPUWindUniforms() {
  const clock = uniform(0)
  const period = uniform(0)
  const strength = uniform(0)
  const breeze = uniform(new T.Vector2(1, 0))
  const flutter = uniform(1)
  const flutterHz = uniform(0)
  return {
    clock,
    period,
    strength,
    breeze,
    flutter,
    flutterHz,
    update(
      seconds,
      amount = 0.5,
      { direction = 0, speed = 1, flutter: flutterAmt = 1, flutterHz: hz = 0, loopSeconds = 0 } = {},
    ) {
      if (
        ![seconds, amount, direction, speed, flutterAmt, hz, loopSeconds].every(Number.isFinite) ||
        loopSeconds < 0 ||
        hz < 0 ||
        hz > 12 ||
        amount < 0 ||
        amount > 2 ||
        flutterAmt < 0 ||
        flutterAmt > 2 ||
        speed < 0 ||
        speed > 4
      )
        throw RangeError('Invalid wind settings')
      const a = (direction * Math.PI) / 180
      clock.value = seconds * speed
      period.value = loopSeconds * speed
      strength.value = amount
      breeze.value.set(Math.cos(a), Math.sin(a))
      flutter.value = flutterAmt
      flutterHz.value = hz
    },
  }
}

// World-space TSL wind positionNode. Works identically across colour and shadow
// passes without customDepthMaterial/customDistanceMaterial duplication.
// When `useWindAttribute` is false (recommended for MeshletDrawingPipeline),
// the node reads only positionLocal + normalLocal + modelWorldMatrix so the
// GPU cluster pipeline keeps accurate deformed bounds and frustum culling.
export function createTreeWindNode(
  state,
  { height = 10, sway = true, flutter = false, useWindAttribute = false, meshlet = false } = {},
) {
  const hUniform = uniform(Math.max(0.001, height))
  const tgAngle = (rate) => {
    const cycles = max(float(1), state.period.mul(rate).div(TAU).add(0.5).floor())
    const looped = fract(state.clock.div(max(state.period, 1e-5)))
      .mul(TAU)
      .mul(cycles)
    return state.period.lessThanEqual(0).select(state.clock.mul(rate), looped)
  }

  if (meshlet) {
    // Inside Three.js MeshletDrawingPipeline, `positionLocal` is already
    // post-instanceMatrix (forest space) while `attribute('position')` is the
    // un-transformed local vertex (y = 0 at trunk base). Reading only those two
    // plus `normalLocal` avoids `modelWorldMatrix` in the bounds-fitting compute
    // pass and keeps GPU frustum culling bounded.
    const positionNode = Fn(() => {
      const pos = positionLocal.toVar()
      If(state.strength.greaterThan(0), () => {
        const localPos = attribute('position', 'vec3')
        const offset = dot(vec2(pos.x, pos.z), vec2(0.21, 0.33))
        const gust = sin(tgAngle(float(1.72)).add(offset))
        const w = clamp(localPos.y.div(hUniform), 0, 1)
        if (sway) {
          const swayAmp = state.strength
            .mul(w)
            .mul(w)
            .mul(min(float(1), hUniform.mul(0.55)))
          const wave = float(0.084)
            .add(gust.mul(0.112))
            .add(sin(tgAngle(float(2.45)).add(localPos.y).add(offset)).mul(0.047))
          pos.x.addAssign(state.breeze.x.mul(swayAmp).mul(wave))
          pos.z.addAssign(state.breeze.y.mul(swayAmp).mul(wave))
        }
        if (flutter) {
          const phase = dot(localPos, vec3(3.7, 2.3, 4.1)).add(offset)
          const rate = state.flutterHz.greaterThan(0).select(state.flutterHz.mul(TAU), float(9.5))
          const t = tgAngle(rate).add(phase)
          const tip = w.mul(w).mul(state.strength).mul(state.flutter).mul(0.032)
          const gustScale = float(0.78).add(gust.mul(0.27))
          pos.addAssign(normalLocal.mul(sin(t)).mul(tip).mul(gustScale))
        }
      })
      return pos
    })()
    return { positionNode, height: hUniform }
  }

  const positionNode = Fn(() => {
    const pos = positionLocal.toVar()
    If(state.strength.greaterThan(0), () => {
      const col0 = modelWorldMatrix.element(0)
      const col2 = modelWorldMatrix.element(2)
      const col3 = modelWorldMatrix.element(3)
      const offset = dot(vec2(col3.x, col3.z), vec2(0.21, 0.33))
      const xAxis = vec2(col0.x, col0.z)
      const zAxis = vec2(col2.x, col2.z)
      const xLen = length(xAxis)
      const zLen = length(zAxis)
      const wx = xLen
        .greaterThan(1e-5)
        .select(dot(state.breeze, xAxis.div(max(xLen, 1e-5))), state.breeze.x)
      const wz = zLen
        .greaterThan(1e-5)
        .select(dot(state.breeze, zAxis.div(max(zLen, 1e-5))), state.breeze.y)
      const localWind = vec2(wx, wz)
      const gust = sin(
        tgAngle(float(1.72))
          .add(offset)
          .add(dot(vec2(pos.x, pos.z), vec2(0.35, 0.22))),
      )

      if (sway) {
        const w = clamp(pos.y.div(hUniform), 0, 1)
        const swayAmp = state.strength
          .mul(w)
          .mul(w)
          .mul(min(float(1), hUniform.mul(0.55)))
        const wave = float(0.084)
          .add(gust.mul(0.112))
          .add(sin(tgAngle(float(2.45)).add(pos.y).add(offset)).mul(0.047))
        pos.x.addAssign(localWind.x.mul(swayAmp).mul(wave))
        pos.z.addAssign(localWind.y.mul(swayAmp).mul(wave))
      }

      if (flutter && useWindAttribute) {
        const leafAttr = attribute('wind', 'vec4')
        const phase = leafAttr.y.mul(TAU).add(offset)
        const rate = state.flutterHz
          .greaterThan(0)
          .select(state.flutterHz.mul(TAU), float(8).add(leafAttr.z.mul(7)))
        const t = tgAngle(rate).add(phase)
        const tip = leafAttr.x
          .mul(leafAttr.x)
          .mul(leafAttr.w)
          .mul(state.strength)
          .mul(state.flutter)
          .mul(float(0.055).add(leafAttr.z.mul(0.13)))
        const wave = sin(t).add(sin(tgAngle(rate.mul(1.71)).add(phase.mul(2.71))).mul(0.34))
        const gustScale = float(0.78).add(gust.mul(0.27))
        const disp = normalLocal
          .mul(wave)
          .add(vec3(localWind.x, 0.35, localWind.y).mul(cos(t).mul(0.48)))
          .mul(tip)
          .mul(gustScale)
        pos.addAssign(disp)
      } else if (flutter) {
        // Position-derived leaf rustle keeps MeshletDrawingPipeline culling bounded.
        const w = clamp(pos.y.div(hUniform), 0, 1)
        const phase = dot(pos, vec3(3.7, 2.3, 4.1)).add(offset)
        const rate = state.flutterHz.greaterThan(0).select(state.flutterHz.mul(TAU), float(9.5))
        const t = tgAngle(rate).add(phase)
        const tip = w.mul(w).mul(state.strength).mul(state.flutter).mul(0.032)
        const gustScale = float(0.78).add(gust.mul(0.27))
        pos.addAssign(normalLocal.mul(sin(t)).mul(tip).mul(gustScale))
      }
    })
    return pos
  })()

  return { positionNode, height: hUniform }
}

// Convert a DoubleSide leaf geometry into a FrontSide double-faced geometry
// (duplicated back-face vertices with negated normals and reversed winding)
// so Three.js r187's MeshletDrawingPipeline (which requires FrontSide) draws
// both sides of every foliage card with accurate lighting.
export function makeDoubleFacedGeometry(source) {
  const index = source.getIndex()
  const pos = source.getAttribute('position')
  if (!index || !pos) throw TypeError('Expected indexed BufferGeometry with position attribute')
  const vCount = pos.count
  const iCount = index.count
  const out = new T.BufferGeometry()
  for (const [name, attr] of Object.entries(source.attributes)) {
    const arr = new attr.array.constructor(attr.array.length * 2)
    arr.set(attr.array, 0)
    arr.set(attr.array, attr.array.length)
    if (name === 'normal') {
      const half = attr.array.length
      for (let i = half; i < arr.length; i++) arr[i] = -arr[i]
    }
    out.setAttribute(name, new T.BufferAttribute(arr, attr.itemSize, attr.normalized))
  }
  const srcIdx = index.array
  const dstIdx = vCount * 2 > 65535 ? new Uint32Array(iCount * 2) : new Uint16Array(iCount * 2)
  dstIdx.set(srcIdx, 0)
  for (let i = 0; i < iCount; i += 3) {
    dstIdx[iCount + i] = srcIdx[i] + vCount
    dstIdx[iCount + i + 1] = srcIdx[i + 2] + vCount
    dstIdx[iCount + i + 2] = srcIdx[i + 1] + vCount
  }
  out.setIndex(new T.BufferAttribute(dstIdx, 1))
  out.computeBoundingBox()
  out.computeBoundingSphere()
  return out
}

export function createWebGPUTreeMaterial(
  source,
  { kind = 'bark', recipe = {}, windNode = null, meshlet = false } = {},
) {
  const isLeaf = kind === 'leaf'
  const material = new T.MeshStandardNodeMaterial({
    name: source.name || kind,
    normalMap: source.normalMap ?? null,
    roughnessMap: source.roughnessMap ?? null,
    aoMap: source.aoMap ?? null,
    roughness: source.roughness ?? 1,
    metalness: source.metalness ?? 0,
    alphaTest: isLeaf ? source.alphaTest || 0.43 : 0,
    side: meshlet || !isLeaf ? T.FrontSide : T.DoubleSide,
    // Keep vertexColors false so MeshletDrawingPipeline accepts the material;
    // vertex colour is multiplied explicitly in colorNode via attribute('color').
    vertexColors: false,
  })

  if (source.map) {
    const tex = texture(source.map, uv())
    const vCol = attribute('color', 'vec3')
    if (isLeaf && !meshlet && (recipe.undersideMix ?? 0) > 0) {
      const underCol = uniform(new T.Color(recipe.underside ?? '#ffffff'))
      const underMix = uniform(recipe.undersideMix ?? 0)
      material.colorNode = Fn(() => {
        const base = tex.rgb.mul(vCol).toVar()
        const luma = dot(base, vec3(0.2126, 0.7152, 0.0722))
        const under = mix(base, underCol.mul(sqrt(max(float(0), luma))), underMix)
        return vec4(frontFacing.select(base, under), tex.a)
      })()
    } else {
      material.colorNode = vec4(tex.rgb.mul(vCol), tex.a)
    }
  } else {
    material.colorNode = vec4(attribute('color', 'vec3'), 1)
  }

  if (windNode) material.positionNode = windNode
  return material
}

// Upgrade a ThreeJSTreeGen or createForestModel tree to WebGPU TSL materials
// and wind. When `meshlet: true`, prepares FrontSide geometries and bounded
// wind so Three.js r187's MeshletDrawingPipeline draws both bark and foliage.
export function upgradeTreeToWebGPU(tree, { meshlet = false, wind = true } = {}) {
  const p = tree.parameters ?? tree.recipe ?? {}
  const windState = wind ? createWebGPUWindUniforms() : null
  const createdGeometries = []
  const createdMaterials = []

  for (const mesh of tree.children) {
    if (!mesh.isMesh || !mesh.geometry.index?.count) continue
    const isLeaf = mesh.name === 'leaf'
    if (meshlet && isLeaf) {
      const doubled = makeDoubleFacedGeometry(mesh.geometry)
      mesh.geometry.dispose()
      mesh.geometry = doubled
      createdGeometries.push(doubled)
    }
    const windNode =
      windState && p.asset !== 'rock'
        ? createTreeWindNode(windState, {
            height: p.height ?? 10,
            sway: true,
            flutter: isLeaf,
            useWindAttribute: !meshlet && Boolean(mesh.geometry.hasAttribute('wind')),
            meshlet,
          }).positionNode
        : null
    const mat = createWebGPUTreeMaterial(mesh.material, {
      kind: isLeaf ? 'leaf' : 'bark',
      recipe: p,
      windNode,
      meshlet,
    })
    mesh.material.dispose()
    mesh.material = mat
    mesh.customDepthMaterial?.dispose()
    mesh.customDistanceMaterial?.dispose()
    mesh.customDepthMaterial = undefined
    mesh.customDistanceMaterial = undefined
    createdMaterials.push(mat)
  }

  if (windState) {
    tree.updateWind = (seconds, amount = 0.5, options) =>
      windState.update(
        seconds,
        isRigid(p) ? 0 : amount * (p.asset === 'nature' ? Math.min(1, (p.height ?? 10) * 0.55) : 1),
        options,
      )
  }

  return { tree, wind: windState, geometries: createdGeometries, materials: createdMaterials }
}

// Assemble a full-3D WebGPU forest (one InstancedMesh per model x part, shared
// instanceMatrix across parts) ready for WebGPURenderer + MeshletDrawingPipeline.
export function assembleWebGPUForest(plan, models, { meshlet = true, castShadow = true } = {}) {
  const forest = new T.Group()
  forest.name = 'WebGPUForest'
  forest.plan = plan
  forest.models = models
  forest.batches = []
  forest.bounds = new T.Box3()
  const stats = (forest.stats = {
    trees: plan.instances.length,
    triangles: 0,
    drawCalls: 0,
    meshlets: 0,
  })

  const byModel = new Map()
  for (const instance of plan.instances) {
    if (!byModel.has(instance.model)) byModel.set(instance.model, [])
    byModel.get(instance.model).push(instance)
  }

  const matrix = new T.Matrix4()
  const scale = new T.Vector3()
  const tint = new T.Color()

  for (const [modelId, instances] of byModel.entries()) {
    const tree = models[modelId]
    const matrices = new Float32Array(instances.length * 16)
    const colours = new Float32Array(instances.length * 4)
    for (const [i, item] of instances.entries()) {
      matrix
        .makeRotationY(item.yaw)
        .scale(scale.set(item.width, item.height, item.depth))
        .setPosition(item.x, item.y, item.z)
        .toArray(matrices, i * 16)
      colours.set(item.tint, 4 * i)
      colours[4 * i + 3] = 1
    }
    const sharedMatrix = new T.InstancedBufferAttribute(matrices, 16)
    const draws = []
    for (const part of tree.children) {
      if (!part.isMesh || !part.geometry.index?.count) continue
      const mesh = new T.InstancedMesh(part.geometry, part.material, instances.length)
      mesh.instanceMatrix = sharedMatrix
      mesh.name = `${tree.name} ${part.name}`
      mesh.castShadow = castShadow
      mesh.receiveShadow = true
      if (part.name === 'leaf' || tree.recipe.asset === 'rock') {
        for (const [i, item] of instances.entries()) mesh.setColorAt(i, tint.fromArray(item.tint))
      }
      mesh.computeBoundingBox()
      mesh.computeBoundingSphere()
      forest.add(mesh)
      forest.bounds.union(mesh.boundingBox)
      draws.push(mesh)
      stats.drawCalls++
      stats.triangles += (mesh.count * part.geometry.index.count) / 3
    }
    forest.batches.push({ model: modelId, matrices, colours, draws, meshlet })
  }

  forest.updateWind = (time, strength, options) =>
    models.forEach((tree) => tree?.updateWind?.(time, strength, options))
  forest.dispose = () => {
    for (const mesh of forest.children) mesh.dispose()
    forest.clear()
  }
  return forest
}

export function createWebGPUForest(query = {}, options = {}) {
  const { meshlet = true, wind = true, castShadow = true, ...forestOpts } = options
  const plan = planForest(query, forestOpts)
  const models = []
  const release = () => models.forEach((tree) => tree?.dispose())
  try {
    for (const id of new Set(plan.instances.map((item) => item.model))) {
      const tree = createForestModel(plan.models[id], {
        detail: forestOpts.detail ?? 0.12,
        resolution: forestOpts.resolution ?? 256,
        meshlets: false,
      })
      upgradeTreeToWebGPU(tree, { meshlet, wind })
      models[id] = tree
    }
    const forest = assembleWebGPUForest(plan, models, { meshlet, castShadow })
    const disposeInstances = forest.dispose
    forest.dispose = () => {
      disposeInstances()
      release()
    }
    return forest
  } catch (error) {
    release()
    throw error
  }
}

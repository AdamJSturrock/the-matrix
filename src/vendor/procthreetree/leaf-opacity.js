import * as T from 'three'

// Three sorts meshes, but all of TreeGen's leaves share one mesh. Sort a second
// index buffer, keeping both the reference and exported indices camera-independent.
export function sortedFaces(source) {
  const geometry = new T.BufferGeometry()
  for (const [key, attribute] of Object.entries(source.attributes)) geometry.setAttribute(key, attribute)
  const indices = source.index.array
  const result = source.index.clone().setUsage(T.DynamicDrawUsage)
  geometry.setIndex(result)
  const position = source.attributes.position
  const centers = new Float32Array(indices.length)
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i],
      b = indices[i + 1],
      c = indices[i + 2]
    centers[i] = (position.getX(a) + position.getX(b) + position.getX(c)) / 3
    centers[i + 1] = (position.getY(a) + position.getY(b) + position.getY(c)) / 3
    centers[i + 2] = (position.getZ(a) + position.getZ(b) + position.getZ(c)) / 3
  }
  const offsets = new Uint32Array(4096)
  const depths = new Float32Array(indices.length / 3)
  const last = new T.Vector3()
  const view = new T.Matrix4()
  function update(mesh, camera) {
    camera.updateWorldMatrix(true, false)
    mesh.updateWorldMatrix(true, false)
    const m = view.multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld).elements
    // Translation adds a constant to all depths, so a pan needs no reordering.
    const x = m[2],
      y = m[6],
      z = m[10]
    if (last.x === x && last.y === y && last.z === z) return
    last.set(x, y, z)
    let low = Infinity,
      high = -Infinity
    for (let i = 0; i < centers.length; i += 3) {
      const d = Math.fround(x * centers[i] + y * centers[i + 1] + z * centers[i + 2])
      depths[i / 3] = d
      low = Math.min(d, low)
      high = Math.max(d, high)
    }
    offsets.fill(0)
    const scale = (offsets.length - 1) / (high - low || 1)
    for (let i = 0; i < depths.length; i++) {
      const bucket = Math.floor((depths[i] - low) * scale)
      depths[i] = bucket
      offsets[bucket]++
    }
    let cursor = 0
    for (let i = 0; i < offsets.length; i++) {
      const n = offsets[i]
      offsets[i] = cursor
      cursor += n * 3
    }
    // More negative view-space Z is farther from the camera.
    const dst = result.array
    for (let i = 0; i < depths.length; i++) {
      const bucket = depths[i]
      const j = offsets[bucket]
      dst[j] = indices[3 * i]
      dst[j + 1] = indices[3 * i + 1]
      dst[j + 2] = indices[3 * i + 2]
      offsets[bucket] += 3
    }
    result.needsUpdate = true
  }
  return { geometry, update }
}

// Only the colour draw needs a camera-dependent order. Keep card offsets
// intact for wind, the rig, selected-leaf ranges, LOD generation and export.
const orders = new WeakMap()
export function sortLeafDraw(mesh) {
  let original
  mesh.onBeforeRender = function (renderer, scene, camera, geometry, material) {
    if (
      !material.transparent ||
      material.wireframe ||
      !geometry.index?.count ||
      geometry.drawRange.start ||
      geometry.drawRange.count < geometry.index.count
    )
      return
    let order = orders.get(geometry)
    if (!order) {
      order = sortedFaces(geometry)
      orders.set(geometry, order)
    }
    order.update(this, camera)
    original = geometry.index
    geometry.setIndex(order.geometry.index)
  }
  mesh.onAfterRender = (renderer, scene, camera, geometry) => {
    if (original) geometry.setIndex(original)
    original = undefined
  }
}

export function setLeafOpacity(material, opacity = 1) {
  const blend = opacity < 1
  if (blend !== material.transparent) material.needsUpdate = true
  material.visible = opacity > 0
  material.transparent = blend
  material.depthWrite = !blend
  material.forceSinglePass = blend
  material.opacity = opacity
  // Three multiplies map alpha by opacity before the cutout test.
  material.alphaTest = 0.43 * opacity
}

// For shadows and supersampled impostor captures, choose coverage per
// fragment and depth. A stack of leaves should cast a denser shadow.
export const leafCoverage = `if(leafOpacity<1.){
   vec3 p=fract(vec3(gl_FragCoord.xy,gl_FragCoord.z*8192.)*.1031);
   p+=dot(p,p.yzx+33.33);
   if(fract((p.x+p.y)*p.z)>=leafOpacity)discard;
 }`

export function leafShadow(material, parameters) {
  material.customProgramCacheKey = () => 'leaf-shadow'
  material.onBeforeCompile = (shader) => {
    shader.uniforms.leafOpacity = {
      get value() {
        return parameters.leafOpacity ?? 1
      },
    }
    shader.fragmentShader =
      'uniform float leafOpacity;\n' +
      shader.fragmentShader.replace(
        '#include <alphatest_fragment>',
        `if (diffuseColor.a < .43) discard;
       ${leafCoverage}`,
      )
  }
}

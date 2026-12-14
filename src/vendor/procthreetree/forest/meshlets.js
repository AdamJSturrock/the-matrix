// Interleave 10 bits per axis. Sorting triangle centres on this curve keeps
// leaf cards and bark fragments near one another in local space.
function spreadBits(v) {
  let x = v & 1023
  x = (x | (x << 16)) & 0x030000ff
  x = (x | (x << 8)) & 0x0300f00f
  x = (x | (x << 4)) & 0x030c30c3
  return (x | (x << 2)) & 0x09249249
}

function spatialOrder(position, index) {
  const count = index.length / 3
  const keys = new Uint32Array(count),
    order = new Uint32Array(count)
  for (let axis = 0; axis < 3; axis++) {
    let min = Infinity,
      max = -Infinity
    for (let i = axis; i < position.length; i += 3) {
      min = Math.min(min, position[i])
      max = Math.max(max, position[i])
    }
    const scale = 1023 / (max - min || 1)
    for (let i = 0; i < count; i++) {
      const j = i * 3
      const center =
        (position[3 * index[j] + axis] +
          position[3 * index[j + 1] + axis] +
          position[3 * index[j + 2] + axis]) /
        3
      keys[i] |= spreadBits((center - min) * scale) << axis
      order[i] = i
    }
  }
  return order.sort((a, b) => keys[a] - keys[b])
}

// Four aligned words per descriptor, four floats per local bounding sphere.
// Triangle words hold three 8-bit local indices in the low 24 bits.
export function buildMeshlets(geometry, { maxVertices = 64, maxTriangles = 124 } = {}) {
  const position = geometry.attributes.position,
    index = geometry.index?.array
  if (!index || index.length % 3 || position?.itemSize !== 3 || position.isInterleavedBufferAttribute)
    throw TypeError('Meshlets require indexed triangles and a packed vec3 position attribute')
  if (
    !Number.isInteger(maxVertices) ||
    maxVertices < 3 ||
    maxVertices > 256 ||
    !Number.isInteger(maxTriangles) ||
    maxTriangles < 1
  )
    throw RangeError('Invalid meshlet limits')

  const positions = position.array,
    order = spatialOrder(positions, index)
  const descriptors = [],
    bounds = [],
    vertices = new Uint32Array(index.length)
  const triangles = new Uint32Array(order.length)
  const local = new Int32Array(position.count).fill(-1)
  let firstVertex = 0,
    vertexEnd = 0,
    firstTriangle = 0,
    triangleEnd = 0
  function finish() {
    if (firstTriangle === triangleEnd) return
    descriptors.push(firstVertex, vertexEnd - firstVertex, firstTriangle, triangleEnd - firstTriangle)
    let x = 0,
      y = 0,
      z = 0
    for (let i = firstVertex; i < vertexEnd; i++) {
      const base = 3 * vertices[i]
      x += positions[base]
      y += positions[base + 1]
      z += positions[base + 2]
      local[vertices[i]] = -1
    }
    const n = vertexEnd - firstVertex
    x = Math.fround(x / n)
    y = Math.fround(y / n)
    z = Math.fround(z / n)
    let radiusSq = 0
    for (let i = firstVertex; i < vertexEnd; i++) {
      const base = 3 * vertices[i]
      radiusSq = Math.max(
        radiusSq,
        (positions[base] - x) ** 2 + (positions[base + 1] - y) ** 2 + (positions[base + 2] - z) ** 2,
      )
    }
    bounds.push(x, y, z, Math.sqrt(radiusSq) * 1.000001)
    firstVertex = vertexEnd
    firstTriangle = triangleEnd
  }
  function add(id) {
    if (local[id] < 0) {
      local[id] = vertexEnd - firstVertex
      vertices[vertexEnd++] = id
    }
    return local[id]
  }
  for (const face of order) {
    const i = face * 3,
      a = index[i],
      b = index[i + 1],
      c = index[i + 2]
    if (Math.max(a, b, c) >= position.count) throw RangeError('Triangle index outside vertex buffer')
    const extra = Number(local[a] < 0) + Number(local[b] < 0) + Number(local[c] < 0)
    if (vertexEnd - firstVertex + extra > maxVertices || triangleEnd - firstTriangle === maxTriangles)
      finish()
    triangles[triangleEnd++] = add(a) | (add(b) << 8) | (add(c) << 16)
  }
  finish()
  return {
    descriptors: Uint32Array.from(descriptors),
    bounds: Float32Array.from(bounds),
    vertices: vertices.slice(0, vertexEnd),
    triangles,
  }
}

// Conventional indexed draw path for renderers without mesh shaders.
export function expandMeshlets(
  { descriptors, vertices, triangles },
  output = new Uint32Array(triangles.length * 3),
) {
  for (let i = 0; i < descriptors.length; i += 4) {
    const base = descriptors[i],
      start = descriptors[i + 2],
      end = start + descriptors[i + 3]
    for (let j = start; j < end; j++) {
      const packed = triangles[j]
      for (let k = 0; k < 3; k++) output[3 * j + k] = vertices[base + ((packed >>> (8 * k)) & 255)]
    }
  }
  return output
}

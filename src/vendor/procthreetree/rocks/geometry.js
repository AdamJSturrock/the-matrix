import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { random } from '../rules.js'
import { formations } from './catalog.js'
import { BufferAttribute, BufferGeometry, Vector3 } from 'three'
import { inset, project, stoneField, clamp } from './field.js'

export function rockGeometry(p) {
  if (formations.includes(p.species)) return formation(p)
  return fragment(p, p.detail === 'closeup' ? 96 : 44)
}
function fragment(p, n, deform) {
  const count = 6 * (n + 1) ** 2
  const pos = new Float32Array(count * 3),
    color = new Float32Array(count * 3),
    uv = new Float32Array(count * 2)
  const index = new Uint16Array(36 * n * n)
  const { sample } = stoneField(p)
  const direction = new Vector3(),
    s = {},
    edges = new Map()
  let vertex = 0,
    offset = 0
  for (let face = 0; face < 6; face++) {
    for (let row = 0; row <= n; row++)
      for (let col = 0; col <= n; col++) {
        const u = (2 * col - n) / n,
          v = (2 * row - n) / n
        project(face, u, v, direction)
        sample(direction, s)
        const id = vertex++
        if (!col || !row || col === n || row === n) {
          const key = direction
            .toArray()
            .map((c) => Math.round(c * 1e6))
            .join()
          if (!edges.has(key)) edges.set(key, [])
          edges.get(key).push(id)
        }
        direction.multiplyScalar(s.radius).toArray(pos, id * 3)
        const shade =
          1 - 0.18 * s.cut - 0.08 * s.lip - 0.21 * s.pit - 0.28 * clamp(-direction.y * 1.42 - 0.43)
        color.fill(shade, id * 3, id * 3 + 3)
        uv[id * 2] = ((face % 3) + 0.5 + u * (0.5 - inset)) / 3
        uv[id * 2 + 1] = (Math.floor(face / 3) + 0.5 + v * (0.5 - inset)) / 2
        if (row && col) {
          const a = id - n - 2
          index[offset++] = a
          index[offset++] = a + 1
          index[offset++] = id
          index[offset++] = a
          index[offset++] = id
          index[offset++] = id - 1
        }
      }
  }
  const wood = new BufferGeometry()
  wood.setAttribute('position', new BufferAttribute(pos, 3))
  wood.setAttribute('color', new BufferAttribute(color, 3))
  wood.setAttribute('uv', new BufferAttribute(uv, 2))
  wood.setIndex(new BufferAttribute(index, 1))
  wood.computeBoundingBox()
  const size = wood.boundingBox.getSize(new Vector3()),
    center = wood.boundingBox.getCenter(new Vector3())
  wood.translate(-center.x, -wood.boundingBox.min.y, -center.z)
  wood.scale((p.height * p.width) / size.x, p.height / size.y, (p.height * p.depth) / size.z)
  if (deform) deform(wood.attributes.position)
  wood.computeVertexNormals()
  // Split UVs only. Average the normals of two or three incident faces.
  const normals = wood.attributes.normal,
    total = new Vector3()
  for (const ids of edges.values()) {
    total.set(0, 0, 0)
    for (const id of ids) total.add(direction.fromBufferAttribute(normals, id))
    total.normalize()
    for (const id of ids) normals.setXYZ(id, total.x, total.y, total.z)
  }
  wood.lodGrids = Uint16Array.from(Array(6).fill([n, n, 2]).flat())
  return wood
}

// Keep each closed six-chart surface, including the UV twins around its
// edges, so all existing stone maps and LOD sampling remain usable.
function formation(p) {
  const rng = random(p.seed + 211)
  const [cliff, arch, stalagmites, stalactites, scree] = formations.map((name) => p.species === name)
  const count = arch ? 1 : cliff ? 12 : scree ? 55 : 9
  const pieces = []
  for (let i = 0; i < count; i++) {
    const amp = 0.59 + 0.43 * rng()
    const n = (arch ? 36 : scree ? 6 : cliff ? 11 : 13) * (p.detail === 'closeup' ? 2 : 1)
    const part = fragment({ ...p, height: 1, width: 1, depth: 1 }, n, (pos) => {
      const phase = rng() * Math.PI * 2,
        angle = i * 2.399963,
        dist = Math.sqrt(i / count)
      const { sin, cos } = Math
      for (let k = 0; k < pos.count; k++) {
        const x = pos.getX(k),
          y = pos.getY(k),
          z = pos.getZ(k)
        if (arch) {
          const t = x * Math.PI * 1.19,
            rad = 0.715 + y * 0.495 + 0.047 * cos(11 * t)
          pos.setXYZ(k, sin(t) * rad, Math.max(0.015, cos(t) * rad), z * (1 + 0.71 * Math.abs(x)))
        } else if (cliff) {
          const ledge = 0.055 * Math.sin(29 * y + 0.43 * x + phase) * p.layers
          pos.setXYZ(
            k,
            (i % 6) + (1.47 + 0.32 * sin(phase)) * x + 0.14 * sin(9 * y + phase),
            y * amp * (i >= 6 ? 0.61 : 1),
            z + ledge + Math.floor(i / 6) * 0.55 - 0.31 * y + 0.21 * sin(phase),
          )
        } else if (stalagmites || stalactites) {
          const radius =
            (0.021 + (1 - y) ** (stalactites ? 1.34 : 0.73)) * (1 + 0.067 * sin(63 * y + phase)) * 0.265
          pos.setXYZ(
            k,
            cos(angle) * dist * 0.41 + x * radius + 0.023 * sin(5 * y + phase),
            Math.max(0, y - 0.11) * (i ? amp * 0.76 : 1) * (stalactites ? -1 : 1),
            sin(angle) * dist * 0.39 + z * radius,
          )
        } else {
          const scale = (1.31 - dist) * amp
          pos.setXYZ(
            k,
            cos(angle) * dist + (x * cos(phase) - z * sin(phase)) * 0.58 * scale,
            (0.043 * y + 0.021 * x) * scale + 0.16 * (1 - dist),
            sin(angle) * dist + (x * sin(phase) + z * cos(phase)) * 0.43 * scale,
          )
        }
      }
    })
    const colors = part.attributes.color
    for (let k = 0; k < colors.array.length; k++) colors.array[k] *= amp
    pieces.push(part)
  }
  const mesh = mergeGeometries(pieces)
  mesh.lodGrids = Uint16Array.from(pieces.flatMap((g) => [...g.lodGrids]))
  for (const g of pieces) g.dispose()
  mesh.computeBoundingBox()
  const size = mesh.boundingBox.getSize(new Vector3()),
    center = mesh.boundingBox.getCenter(new Vector3())
  mesh.translate(-center.x, -mesh.boundingBox.min.y, -center.z)
  mesh.scale((p.height * p.width) / size.x, p.height / size.y, (p.height * p.depth) / size.z)
  return mesh
}

import { InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three'

// Private CPU data, separate from draw indices, shader attributes and glTF
// extras. Each row holds the original slot, pivot, rotation, width, length and kind.
const stride = 11
const kinds = ['leaf', 'shoot', 'organ']

export function leafRecorder() {
  let rows = new Float32Array(512 * stride)
  let cursor = 0
  const x = new Vector3(),
    y = new Vector3(),
    z = new Vector3()
  const basis = new Matrix4(),
    rotation = new Quaternion()
  function add(base, direction, side, width, length, kind = 'leaf') {
    if (cursor === rows.length) {
      const next = new Float32Array(rows.length * 2)
      next.set(rows)
      rows = next
    }
    // Preserve the blade's roll while removing shear from the growth frame.
    y.copy(direction).normalize()
    if (!y.lengthSq()) y.set(0, 1, 0)
    z.crossVectors(side, y)
    if (z.lengthSq() < 1e-12) {
      if (Math.abs(y.x) < 0.9) x.set(1, 0, 0)
      else x.set(0, 0, 1)
      z.crossVectors(x, y)
    }
    z.normalize()
    x.crossVectors(y, z)
    rotation.setFromRotationMatrix(basis.makeBasis(x, y, z)).normalize()
    rows[cursor] = cursor / stride
    base.toArray(rows, cursor + 1)
    rotation.toArray(rows, cursor + 4)
    rows[cursor + 8] = width
    rows[cursor + 9] = length
    rows[cursor + 10] = kinds.indexOf(kind)
    cursor += stride
  }
  return { add, finish: () => rows.slice(0, cursor) }
}

export function toppleLeaves(rows, place, angle) {
  const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), angle)
  const q = new Quaternion()
  for (let i = 0; i < rows.length; i += stride) {
    place(rows[i + 1], rows[i + 2], rows[i + 3]).toArray(rows, i + 1)
    q.fromArray(rows, i + 4)
      .premultiply(turn)
      .toArray(rows, i + 4)
  }
}

// Called in the same pass that emits the reduced vertex grids. IDs are
// copied verbatim even when earlier leaves disappear from the draw list.
export function reducedLeafWriter(source, geometry, count) {
  const target = new Float32Array(count * stride)
  geometry.leafFrames = target
  let cursor = 0
  return (index, scale, support) => {
    const start = index * stride
    for (let k = 0; k < stride; k++) target[cursor + k] = source[start + k]
    if (support) support.toArray(target, cursor + 1)
    target[cursor + 8] *= scale
    target[cursor + 9] *= scale
    cursor += stride
  }
}

function frames(model) {
  return (
    model.foliage?.leafFrames ?? model.children?.find((m) => m.name === 'leaf')?.geometry?.leafFrames
  )
}

/** Snapshot of tree-local attachments in metres. The original slot ID is
 * scoped to a generated tree. Orientation is a Three.js XYZW quaternion. */
export function getLeafTransforms(model, { includeOrgans = false } = {}) {
  const rows = frames(model)
  const result = []
  if (!rows) return result
  for (let i = 0; i < rows.length; i += stride) {
    const kind = kinds[rows[i + 10]]
    if (kind === 'organ' && !includeOrgans) continue
    result.push({
      id: rows[i],
      kind,
      position: [rows[i + 1], rows[i + 2], rows[i + 3]],
      quaternion: [rows[i + 4], rows[i + 5], rows[i + 6], rows[i + 7]],
      size: [rows[i + 8], rows[i + 9]],
    })
  }
  return result
}

/** Instance a caller-owned unit leaf. Its base is the origin, +Y points
 * to the tip and X spans -0.5 to 0.5. The caller owns the returned mesh. */
export function createLeafInstances(model, geometry, material) {
  const rows = frames(model)
  if (!rows) throw new TypeError('Choose a procedural tree or shrub with leaf attachments')
  let count = 0
  for (let i = 0; i < rows.length; i += stride) if (kinds[rows[i + 10]] !== 'organ') count++
  const mesh = new InstancedMesh(geometry, material, count)
  mesh.leafIds = new Uint32Array(count)
  const position = new Vector3(),
    rotation = new Quaternion(),
    size = new Vector3()
  const matrix = new Matrix4()
  let slot = 0
  for (let i = 0; i < rows.length; i += stride) {
    if (kinds[rows[i + 10]] === 'organ') continue
    position.fromArray(rows, i + 1)
    rotation.fromArray(rows, i + 4)
    size.set(rows[i + 8], rows[i + 9], rows[i + 9])
    mesh.leafIds[slot] = rows[i]
    mesh.setMatrixAt(slot++, matrix.compose(position, rotation, size))
  }
  mesh.instanceMatrix.needsUpdate = true
  mesh.castShadow = mesh.receiveShadow = true
  return mesh
}

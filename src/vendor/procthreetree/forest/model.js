import { ThreeJSTreeGen } from '../tree.js'
import { rules } from '../rules.js'
import { createMeshLOD } from '../lod.js'
import { buildMeshlets, expandMeshlets } from './meshlets.js'

// Spend detail on the silhouette. Reducing fork count before growth avoids
// allocating thousands of tiny shoots that will never cover a pixel.
export function createForestModel(input, { detail = 0.12, resolution = 256, meshlets = true } = {}) {
  if (!Number.isFinite(detail) || detail <= 0 || detail > 1)
    throw RangeError('Expected forest detail in (0, 1]')
  const p = rules(input)
  const recipe =
    detail === 1 || p.planes || p.asset
      ? p
      : {
          ...p,
          branches: Math.round(p.branches * 0.84),
          forks: Math.min(p.forks, 6),
          leafSize: p.leafSize * 1.13,
          density: p.density * 1.09,
        }
  const tree = new ThreeJSTreeGen({ ...recipe, resolution })
  try {
    if (detail < 1 && !p.planes) {
      const reduced = createMeshLOD(tree, detail)
      for (const [i, mesh] of tree.children.entries()) {
        mesh.geometry.dispose()
        mesh.geometry = reduced.children[i].geometry
      }
      tree.stats = reduced.stats
      tree.bounds.setFromObject(tree, true)
    }
    if (meshlets)
      for (const { geometry } of tree.children) {
        const buffers = buildMeshlets(geometry, meshlets === true ? {} : meshlets)
        expandMeshlets(buffers, geometry.index.array)
        geometry.meshlets = buffers
      }
    return tree
  } catch (error) {
    tree.dispose()
    throw error
  }
}

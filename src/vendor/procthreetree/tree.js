import { setLeafOpacity, sortLeafDraw, leafShadow } from './leaf-opacity.js'
import { leafWind } from './leaf-wind.js'
import { windUniforms, windShader, windShadows } from './wind.js'
import { leafMapKeys, barkMapKeys } from './designer.js'
import { isRigid } from './nature/catalog.js'
import { conditionMaterial } from './conditions.js'
import { isRock } from './rocks/catalog.js'
import { growthParameters } from './growth.js'
import * as T from 'three'
import { meshAtlas } from './plants/catalog.js'
import { createSpeciesPicker } from './catalog.js'
import { applyBarkShader } from './bark-shader.js'
import { grow } from './grow.js'
import { rules } from './rules.js'
import { generateMaps } from './maps.js'
// Apply the key's shadow visibility before adding transmitted light.
const leafLight = T.ShaderChunk.lights_fragment_begin.replace(
  /(getDirectionalLightInfo\([\s\S]*?)(RE_Direct\()/,
  `$1
  reflectedLight.directDiffuse += leafTransmission * directLight.color * mix(diffuseColor.rgb,sqrt(max(vec3(0.),diffuseColor.rgb)),.33)
    * (.098 * max(0.,-dot(geometryNormal,directLight.direction))
      + .024 * pow(max(0.,-dot(geometryViewDir,directLight.direction)),4.));
  $2`,
)

export class ThreeJSTreeGen extends T.Group {
  constructor(input = {}, prepared = {}) {
    super()
    this.recipe = rules(input)
    // Shaders retain this object across editor builds. The serialised recipe
    // stays at the user's unscaled dimensions for subsequent edits.
    const p = (this.parameters = { ...growthParameters(this.recipe) })
    this.name = p.species
    const { wood, foliage, leaves } = prepared.geometry ?? grow(this.recipe)
    this.stats = { leaves, triangles: (wood.index.count + foliage.index.count) / 3 }
    leafWind(foliage, leaves, p)
    const wind = windUniforms()
    const height = {
      get value() {
        return p.height
      },
    }
    this.updateWind = (seconds, amount = 0.5, options) =>
      wind.update(
        seconds,
        isRigid(p) ? 0 : amount * (p.asset === 'nature' ? Math.min(1, p.height * 0.55) : 1),
        options,
      )
    this.maps = {}
    this.rebuildGeometry = (next) => {
      const spec = rules({ ...this.recipe, ...next })
      const effective = growthParameters(spec)
      if (
        p.asset === 'rock' &&
        Object.keys(p).some(
          (key) => !['height', 'depth', 'width', 'detail'].includes(key) && effective[key] !== p[key],
        )
      )
        throw Error('Material changes require a new rock')
      if (
        [
          ...(Boolean(spec.epiphytes) !== Boolean(this.recipe.epiphytes) ? ['epiphytes'] : []),
          ...(meshAtlas(spec) !== meshAtlas(this.recipe) ? ['detail'] : []),
          ...leafMapKeys,
          ...barkMapKeys,
          'seed',
          ...(conditionMaterial(effective) !== effective || conditionMaterial(p) !== p ? ['habit'] : []),
          'species',
          'shape',
          'variant',
          ...(this.recipe.frondWidth ? ['frondWidth', 'frondArch', 'unfurl'] : []),
          ...(this.recipe.planes ? ['density', 'variation'] : []),
          'leaf',
          'tips',
          'bark',
          'ridges',
          'barkDevelopment',
          'scars',
          'lichen',
          'barkType',
          'weathering',
          'spots',
          'roughness',
          'veins',
          'resolution',
          'barkResolution',
        ].some((k) => effective[k] !== p[k])
      )
        throw Error('Material changes require a new tree')
      const result = grow(spec)
      leafWind(result.foliage, result.leaves, effective)
      for (const mesh of this.children) {
        mesh.geometry.dispose()
        mesh.geometry = mesh.name === 'bark' ? result.wood : result.foliage
        mesh.visible = mesh.geometry.index.count > 0
      }
      this.syncRecipe(spec)
      this.stats = {
        leaves: result.leaves,
        triangles: (result.wood.index.count + result.foliage.index.count) / 3,
      }
      this.bounds.setFromObject(this, true)
    }
    for (const [kind, geo] of [
      ['bark', wood],
      ['leaf', foliage],
    ]) {
      const isLeaf = kind === 'leaf'
      const maps = (this.maps[kind] = prepared[kind] ?? generateMaps(this.recipe, kind))
      const material = new T.MeshStandardMaterial({
        name: kind,
        map: maps.albedo,
        normalMap: maps.normal,
        roughnessMap: maps.orm,
        aoMap: maps.orm,
        side: T.DoubleSide,
        alphaTest: isLeaf ? 0.43 : 0,
        vertexColors: true,
      })
      material.onBeforeCompile = (shader) => {
        if (p.asset === 'rock') return
        if (!isLeaf) {
          if (!p.asset) applyBarkShader(shader, p)
        } else {
          shader.uniforms.leafTransmission = {
            get value() {
              return p.transmission ?? 1
            },
          }
          shader.uniforms.undersideMix = {
            get value() {
              return p.undersideMix ?? 0
            },
          }
          const under = new T.Color()
          shader.uniforms.underColour = {
            get value() {
              return under.set(p.underside ?? '#ffffff')
            },
          }
          shader.fragmentShader =
            'uniform float leafTransmission, undersideMix; uniform vec3 underColour;\n' +
            shader.fragmentShader
              .replace(
                '#include <map_fragment>',
                `#include <map_fragment>
           if(!gl_FrontFacing && undersideMix>0.) {
             float brightness=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
             diffuseColor.rgb=mix(diffuseColor.rgb,underColour*sqrt(max(0.,brightness)),undersideMix);
           }`,
              )
              .replace('#include <lights_fragment_begin>', leafLight)
              // Smoothed crown normals can point past the viewer even after
              // Three flips the back face. Fade only the direct highlight
              // as it crosses that horizon, leaving transmitted light intact.
              .replace(
                '#include <lights_fragment_end>',
                `#include <lights_fragment_end>
                reflectedLight.directSpecular *= smoothstep(0., .5, dot(geometryNormal, geometryViewDir));`,
              )
              .replace(
                '#include <alphatest_fragment>',
                `#include <alphatest_fragment>
                #ifdef USE_ALPHATEST
                  diffuseColor.a = opacity;
                #endif`,
              )
        }
      }
      material.customProgramCacheKey = () => (p.asset === 'rock' ? 'stone' : (p.asset ?? '') + kind)
      if (p.asset === 'rock' && !isLeaf) material.name = 'stone'
      const mesh = new T.Mesh(geo, material)
      mesh.name = kind
      mesh.castShadow = true
      mesh.receiveShadow = true
      mesh.visible = geo.index.count > 0
      if (p.asset !== 'rock') {
        if (isLeaf) {
          setLeafOpacity(material, p.leafOpacity)
          sortLeafDraw(mesh)
        }
        const install = (mat) => {
          if (isLeaf && mat !== material) leafShadow(mat, p)
          windShader(mat, wind, height, isLeaf ? 'wind' : '')
        }
        install(material)
        windShadows(mesh, install)
      }
      this.add(mesh)
    }
    this.bounds = prepared.geometry?.bounds ?? new T.Box3().setFromObject(this, true)
  }
  syncRecipe(recipe) {
    const effective = growthParameters(recipe)
    for (const [target, source] of [
      [this.recipe, recipe],
      [this.parameters, effective],
    ]) {
      for (const key of Object.keys(target)) if (!(key in source)) delete target[key]
      Object.assign(target, source)
    }
    this.name = recipe.species
    if (recipe.asset !== 'rock') setLeafOpacity(this.children[1].material, effective.leafOpacity)
  }
  dispose() {
    for (const mesh of this.children) {
      mesh.geometry.dispose()
      mesh.material.dispose()
      mesh.customDepthMaterial?.dispose()
      mesh.customDistanceMaterial?.dispose()
    }
    for (const maps of Object.values(this.maps)) for (const map of Object.values(maps)) map.dispose()
  }
}
export function createTree(input) {
  return new ThreeJSTreeGen(input)
}

export function createTreeByTag(query, options = {}) {
  const next = createSpeciesPicker(query, options.seed ?? 0)
  const { species, habit, variant } = next()
  return createTree({ habit, variant, ...options, species })
}

export function createRock(input = {}) {
  const recipe = { species: 'Granite Boulder', ...input }
  if (!isRock(recipe.species)) throw new RangeError('Unknown rock preset')
  return new ThreeJSTreeGen(recipe)
}

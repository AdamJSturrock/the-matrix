// Standalone Three.js WebGL shader adapter. Also shipped in the studio ZIP.
// _WIND (normalised RGBA8) = base-to-tip weight, phase, flexibility, span in metres.
import * as T from 'three'

export function windUniforms() {
  const clock = { value: 0 },
    force = { value: 0 },
    breeze = { value: new T.Vector2(1, 0) },
    flutter = { value: 1 },
    flutterHz = { value: 0 },
    period = { value: 0 }
  return {
    clock,
    force,
    breeze,
    flutter,
    flutterHz,
    period,
    update(
      seconds,
      strength = 0.5,
      { direction = 0, speed = 1, flutter: amount = 1, flutterHz: hz = 0, loopSeconds = 0 } = {},
    ) {
      if (
        ![seconds, strength, direction, speed, amount, hz, loopSeconds].every(Number.isFinite) ||
        loopSeconds < 0 ||
        hz < 0 ||
        hz > 12 ||
        strength < 0 ||
        strength > 2 ||
        amount < 0 ||
        amount > 2 ||
        speed < 0 ||
        speed > 4
      )
        throw RangeError('Invalid wind settings')
      const a = (direction * Math.PI) / 180
      clock.value = seconds * speed
      period.value = loopSeconds * speed
      force.value = strength
      breeze.value.set(Math.cos(a), Math.sin(a))
      flutter.value = amount
      flutterHz.value = hz
    },
  }
}

export function windShader(material, state, height, attribute = '', sway = true) {
  const original = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.customProgramCacheKey = () => key + '-treewind-' + attribute + '-' + sway
  material.onBeforeCompile = function (shader, renderer) {
    original.call(this, shader, renderer)
    Object.assign(shader.uniforms, {
      tgTime: state.clock,
      tgPeriod: state.period,
      tgStrength: state.force,
      tgFlutter: state.flutter,
      tgFlutterHz: state.flutterHz,
      tgBreeze: state.breeze,
      tgHeight: height,
    })
    shader.vertexShader =
      `
      uniform float tgTime,tgStrength,tgFlutter,tgHeight,tgFlutterHz;
      uniform vec2 tgBreeze;
      uniform float tgPeriod;
      // A sprite loop needs whole cycles of each oscillator, including the
      // secondary flutter harmonic. Ordinary viewport wind stays continuous.
      float tgAngle(float rate){
        if(tgPeriod <= 0.)return tgTime*rate;
        float cycles=max(1.,floor(.5+tgPeriod*rate/6.28318530718));
        return fract(tgTime/tgPeriod)*6.28318530718*cycles;
      }
      ${attribute ? 'attribute vec4 ' + attribute + ';' : ''}
    ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      if(tgStrength>0.){
        mat4 tgMat=modelMatrix;
        #ifdef USE_INSTANCING
          tgMat=tgMat*instanceMatrix;
        #endif
        float tgOffset=dot(tgMat[3].xz,vec2(.21,.33));
        vec2 tgX=tgMat[0].xz,tgZ=tgMat[2].xz;
        float tgXL=length(tgX),tgZL=length(tgZ);
        vec2 tgWind=vec2(
          tgXL>1e-5?dot(tgBreeze,tgX/tgXL):tgBreeze.x,
          tgZL>1e-5?dot(tgBreeze,tgZ/tgZL):tgBreeze.y
        );
        float tgGust=sin(tgAngle(1.72)+tgOffset+dot(position.xz,vec2(.35,.22)));
        ${
          sway
            ? `
          float tgWeight=clamp(position.y/max(.001,tgHeight),0.,1.);
          float tgSway=tgStrength*tgWeight*tgWeight*min(1.,tgHeight*.55);
          transformed.xz+=tgWind*tgSway*(.084+.112*tgGust+.047*sin(tgAngle(2.45)+position.y+tgOffset));
        `
            : ''
        }
        ${
          attribute
            ? `
          vec4 tgLeaf=${attribute};
          float tgPhase=6.283185*tgLeaf.y+tgOffset;
          float tgRate=tgFlutterHz>0.?6.283185*tgFlutterHz:(8.+tgLeaf.z*7.);
          float tgT=tgAngle(tgRate)+tgPhase;
          float tgTip=tgLeaf.x*tgLeaf.x*tgLeaf.w*tgStrength*tgFlutter*(.055+.13*tgLeaf.z);
          float tgWave=sin(tgT)+.34*sin(tgAngle(tgRate*1.71)+2.71*tgPhase);
          transformed+=tgTip*(.78+.27*tgGust)*(normal*tgWave+vec3(tgWind.x,.35,tgWind.y)*.48*cos(tgT));
        `
            : ''
        }
      }
    `,
      )
  }
  material.needsUpdate = true
  return () => {
    material.onBeforeCompile = original
    material.customProgramCacheKey = () => key
    material.needsUpdate = true
  }
}

export function windShadows(mesh, install) {
  mesh.customDepthMaterial = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })
  mesh.customDistanceMaterial = new T.MeshDistanceMaterial()
  for (const mat of [mesh.customDepthMaterial, mesh.customDistanceMaterial]) {
    mat.map = mesh.material.map
    mat.alphaTest = mesh.material.alphaTest
    mat.side = mesh.material.side
    install(mat)
  }
}

// Use on a freshly loaded GLB. Skeletal meshes keep their own branch motion.
export function attachTreeWind(
  root,
  { height = new T.Box3().setFromObject(root).getSize(new T.Vector3()).y } = {},
) {
  const state = windUniforms(),
    undo = []
  root.traverse((mesh) => {
    if (!mesh.isMesh || Array.isArray(mesh.material)) return
    const attributes = mesh.geometry.attributes
    const attribute = attributes._wind ? '_wind' : attributes.wind ? 'wind' : ''
    if (mesh.isSkinnedMesh && !attribute) return
    const original = mesh.material,
      depth = mesh.customDepthMaterial,
      distance = mesh.customDistanceMaterial
    const material = (mesh.material = original.clone())
    const install = (m) => windShader(m, state, { value: height }, attribute, !mesh.isSkinnedMesh)
    install(material)
    windShadows(mesh, install)
    undo.push(() => {
      material.dispose()
      mesh.customDepthMaterial.dispose()
      mesh.customDistanceMaterial.dispose()
      mesh.material = original
      mesh.customDepthMaterial = depth
      mesh.customDistanceMaterial = distance
    })
  })
  return {
    update: state.update,
    dispose() {
      for (const restore of undo.splice(0)) restore()
    },
  }
}

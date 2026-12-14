import { coarse } from './designer.js'
import { ShaderChunk } from 'three'

// Keep the normal frame and mip gradients from the undisplaced UV. Differencing
// the ray hits themselves would blur the texture where one lip hides another.
const trace = /* glsl */ `
vec2 barkUV = vMapUv;
vec2 barkDx = dFdx(barkUV), barkDy = dFdy(barkUV);
float barkShadow = 1.0;
float footprint = max(length(barkDx),length(barkDy));
float detail = (1.0-vSkin) * (1.0 - smoothstep(0.0025, 0.009, footprint));
if (detail > 0.0 && barkDepth > 0.0 && gl_FrontFacing) {
  vec3 viewRay = (isOrthographic ? vec3(0.,0.,1.) : normalize(vViewPosition)) * tbn;
  float depth = barkDepth * detail * smoothstep(0.08,0.38,viewRay.z);
  vec2 slope = viewRay.xy * depth / max(viewRay.z,0.32);
  // Trace from the crest down, then interpolate the last two samples.
  vec2 start = barkUV + 0.45 * slope;
  float prev = 1.0 - textureGrad(aoMap,start,barkDx,barkDy).a;
  float hit = 1.0;
  for(int i = 1; i <= 12; ++i) {
    float layer = float(i) / 12.0;
    float gap = 1.0 - layer - textureGrad(aoMap,start-slope*layer,barkDx,barkDy).a;
    if(gap <= 0.0) {
      hit = layer + (gap / max(prev - gap, 0.0001)) / 12.0;
      break;
    }
    prev = gap;
  }
  barkUV = start - slope * hit;
  #if NUM_DIR_LIGHTS > 0
    // Walk toward the key light to catch overhanging scales and fissure walls.
    vec3 lightRay = directionalLights[0].direction * tbn;
    if (lightRay.z > 0.0) {
      float blocked = 0.0;
      for (int j = 1; j <= 5; ++j) {
        float d = float(j*j) * 0.052;
        vec2 uv = barkUV + lightRay.xy * (depth*d);
        float blocker = textureGrad(aoMap,uv,barkDx,barkDy).a;
        blocked = max(blocked, (blocker - (1.0-hit) - lightRay.z*d - 0.045)/(d+0.08));
      }
      barkShadow = 1.0 - 0.78 * detail * smoothstep(0.0,0.48,blocked);
    }
  #endif
}
vec4 barkPacked = textureGrad(aoMap,barkUV,barkDx,barkDy);
vec4 albedo = textureGrad(map,barkUV,barkDx,barkDy);
vec4 barkN = textureGrad(normalMap,barkUV,barkDx,barkDy);
vec2 dx = dFdx(vJoint.xy), dy = dFdy(vJoint.xy);
vec3 dpdx = dFdx(-vViewPosition), dpdy = dFdy(-vViewPosition);
if(vJoint.z > 0.0) {
  float blend = smoothstep(0.,1.,vJoint.z + (barkPacked.a-0.5)*vJoint.z*(1.0-vJoint.z)*2.5);
  vec2 parentUV = vJoint.xy;
  albedo = mix(albedo, textureGrad(map,parentUV,dx,dy),blend);
  barkPacked = mix(barkPacked,textureGrad(aoMap,parentUV,dx,dy),blend);
  vec3 mapped = textureGrad(normalMap,parentUV,dx,dy).xyz * 2.0 - 1.0;
  vec3 axis = cross(dpdy,normal)*dx.x + cross(normal,dpdx)*dy.x;
  if(dot(axis,axis)>1e-20) {
    vec3 x = normalize(axis);
    mapped = (mat3(x,cross(normal,x),normal) * mapped) * tbn;
  }
  barkN.xyz = mix(barkN.xyz, mapped*0.5+0.5,blend);
  barkShadow = mix(barkShadow,1.0,blend);
}
if(vSkin>0.0) {
 // Coarser mips suppress mature fissures on the softer, younger bark.
 vec4 soft = textureGrad(map,barkUV,barkDx*12.0,barkDy*12.0);
 albedo = mix(albedo,soft,vSkin);
 barkN.xyz = mix(barkN.xyz,vec3(.5,.5,1.),.93*vSkin);
 barkPacked.rg = mix(barkPacked.rg,vec2(.97,.58),.8*vSkin);
}
diffuseColor *= albedo;
`

export function applyBarkShader(shader, recipe) {
  shader.uniforms.barkDepth = {
    get value() {
      const rough = coarse.has(recipe.barkType)
      return (rough ? 0.022 : 0.011) * recipe.ridges
    },
  }
  const normal = ShaderChunk.normal_fragment_maps.replaceAll(
    'texture2D( normalMap, vNormalMapUv )',
    'barkN',
  )
  const ao = ShaderChunk.aomap_fragment.replace('texture2D( aoMap, vAoMapUv )', 'barkPacked')
  const key = 'getDirectionalLightInfo( directionalLight, directLight );'
  const lights = ShaderChunk.lights_fragment_begin.replace(
    key,
    key + '\n#if UNROLLED_LOOP_INDEX == 0\ndirectLight.color *= barkShadow;\n#endif\n',
  )
  shader.vertexShader =
    'attribute vec3 joint; attribute float youngSkin; varying float vSkin; varying vec3 vJoint;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvJoint = joint; vSkin=youngSkin;',
    )
  shader.fragmentShader =
    'varying float vSkin; varying vec3 vJoint; uniform float barkDepth;\n' +
    shader.fragmentShader
      .replace('#include <normal_fragment_begin>', '')
      .replace('#include <map_fragment>', '#include <normal_fragment_begin>\n' + trace)
      .replace('#include <normal_fragment_maps>', normal)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * barkPacked.g;')
      .replace('#include <lights_fragment_begin>', lights)
      .replace('#include <aomap_fragment>', ao)
}

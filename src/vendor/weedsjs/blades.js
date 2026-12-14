import * as T from 'three'

export const grassProfiles=Object.freeze({
  meadow: Object.freeze({height:.51,width:.016,root:0x1b3c27,fresh:0x5f9738,dry:0xcdaf57,
    heightVariation:.46,widthVariation:.47,clumping:.66,seedHeads:.083,cutHeight:.065}),
  painterly: Object.freeze({height:.44,width:.028,root:0x123f2d,fresh:0x43a04c,dry:0xffc344,
    heightVariation:.37,widthVariation:.47,clumping:.77,seedHeads:.05,cutHeight:.065}),
  lawn: Object.freeze({height:.088,width:.014,root:0x183f19,fresh:0x478529,dry:0xa2bd46,
    heightVariation:.11,widthVariation:.33,clumping:.055,seedHeads:0,cutHeight:.032})
})

// A fixed buffer with four index ranges. The inner rings slide into the retained
// rings before switching ranges. This also keeps WebGPU bindings stable.
export function ribbons(){
  const pos=[], shape=[], full=[], reduced=[], distant=[]
  const leaf=[[0,0],[.26,.24],[.5,0],[.80,.20],[1,0]]
  // The seventh ribbon can form an ear. Give its upper quarter two rings
  // by moving one from the straighter lower stem. The index budget is fixed.
  const panicle=[[0,0],[.5,0],[.74,-.24],[.865,.135],[1,0]]
  for(let i=0;i<7;i++){
    const a=i*2.39996, stalk=i===6
    const rings=stalk?panicle:leaf
    const start=pos.length/3
    let retained=start
    for(let j=0;j<rings.length;j++){
      const [t,collapse]=rings[j], k=pos.length/3
      for(const side of [-1,1]){
        pos.push(side,t,collapse)
        shape.push(Math.cos(a),Math.sin(a),i,stalk?1:0)
      }
      if(j) full.push(k-2,k-1,k,k,k-1,k+1)
      if(j&&collapse===0){
        reduced.push(retained,retained+1,k,k,retained+1,k+1)
        retained=k
        if(t===1)distant.push(start,start+1,k,k,start+1,k+1)
      }
    }
  }
  // At close range a freshly cut tuft needs coverage more than curvature.
  // Seven two-segment leaves and seven one-segment basal shoots use the
  // same 70 vertices and fewer triangles than the four-segment mature tuft.
  const cropped=reduced.slice()
  for(let i=7;i<14;i++){
    const a=i*2.39996, k=pos.length/3
    for(const t of [0,1])for(const side of [-1,1]){
      pos.push(side,t,0)
      shape.push(Math.cos(a),Math.sin(a),i,-1)
    }
    cropped.push(k,k+1,k+2,k+2,k+1,k+3)
  }
  return {
    position:new T.Float32BufferAttribute(pos,3),
    shape:new T.Float32BufferAttribute(shape,4),
    index:new T.Uint16BufferAttribute([...full,...reduced,...distant,...cropped],1),
    full:full.length, reduced:reduced.length, distant:distant.length, cropped:cropped.length
  }
}

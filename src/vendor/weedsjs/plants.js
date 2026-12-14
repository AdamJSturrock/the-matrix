import * as T from 'three'
import {random} from './seed.js'
import {sunflower,sunflowerProfile} from './sunflower.js'
import {tallGrassShape} from './stems.js'
import {thicketShape} from './brambles.js'
import {bloomCropShape} from './bloom-crops.js'
import {rootCropShape} from './roots.js'
import {wildPlantProfiles,climberProfiles} from './species.js'
import {groundShape} from './groundcover.js'
import {vergeShape} from './verge.js'
import {fernShape} from './ferns.js'
import {marshShape} from './marsh.js'
import {perennialShape} from './perennials.js'

// Plant dimensions are artistic defaults in local meters. Spacing refers to
// planted stalks or rosettes, independent of the model's leaf and grain count.
export const cropProfiles=Object.freeze({
  maize:Object.freeze({height:2.28,rowSpacing:.74,spacing:.225,flex:.24,detail:4.7,mid:10.4,
    earth:0x493622,green:0x42642d,gold:0x9b7a39}),
  wheat:Object.freeze({height:.98,rowSpacing:.16,spacing:.063,flex:.42,detail:2.85,mid:6.7,
    earth:0x493a24,green:0x647c38,gold:0xc29848}),
  barley:Object.freeze({height:.92,rowSpacing:.16,spacing:.071,flex:.48,detail:2.95,mid:6.9,
    earth:0x503b26,green:0x749247,gold:0xd9b063}),
  rapeseed:Object.freeze({height:1.24,rowSpacing:.285,spacing:.155,flex:.34,detail:3.45,mid:7.6,
    earth:0x443620,green:0x577837,gold:0x947b3d}),
  sunflower:sunflowerProfile,
  potato:Object.freeze({height:.65,rowSpacing:.75,spacing:.32,flex:.195,detail:3.3,mid:7.9,
    earth:0x49311f,green:0x477f37,gold:0x916a3d,spread:.25,floor:.59,thin:.056,branched:true}),
  beet:Object.freeze({height:.47,rowSpacing:.50,spacing:.22,flex:.164,detail:3.08,mid:7.6,
    earth:0x49311f,green:0x579332,gold:0x9a833f,spread:.35,floor:.53,thin:.067,branched:true}),
  oats:Object.freeze({height:1.04,rowSpacing:.16,spacing:.085,flex:.49,detail:2.9,mid:6.25,
    earth:0x493a24,green:0x71924a,gold:0xcfa45e,spread:1.04,floor:.155,thin:.21}),
  rye:Object.freeze({height:1.41,rowSpacing:.15,spacing:.072,flex:.45,detail:3,mid:6.42,
    earth:0x493a24,green:0x5d8055,gold:0xb18a43}),
  flax:Object.freeze({height:.82,rowSpacing:.16,spacing:.09,flex:.43,detail:2.8,mid:6.41,
    earth:0x443621,green:0x5c8546,gold:0xac864d,spread:.91,floor:.229,thin:.158,branched:true}),
  buckwheat:Object.freeze({height:1.02,rowSpacing:.25,spacing:.15,flex:.36,detail:3.31,mid:7.34,
    earth:0x493521,green:0x638d41,gold:0xa37647,spread:.66,floor:.29,thin:.137,branched:true})
})

// Rooted groups use the same material, streaming pages and layout masks as
// the field crops. Low-density canes retain more of their silhouette at range.
export const understoryProfiles=Object.freeze({
  bramble:Object.freeze({height:1.18,rowSpacing:.69,spacing:.64,flex:.115,detail:3.3,mid:8.45,
    spread:.19,retention:.90,floor:.75,thin:.034,earth:0x493621,green:0x40662e,gold:0x946735}),
  nettle:Object.freeze({height:1.04,rowSpacing:.305,spacing:.28,flex:.26,detail:2.55,mid:6.42,
    spread:.32,retention:.74,floor:.43,thin:.087,earth:0x3c341b,green:0x527e28,gold:0x989143}),
  hollyhock:Object.freeze({height:1.90,rowSpacing:.57,spacing:.54,flex:.155,detail:3.45,mid:8.25,
    spread:.13,retention:.91,floor:.76,thin:.035,earth:0x40321f,green:0x427636,gold:0x9a7849}),
  sage:Object.freeze({height:.66,rowSpacing:.39,spacing:.36,flex:.28,detail:2.95,mid:7.1,
    spread:.24,retention:.82,floor:.54,thin:.072,earth:0x42351e,green:0x526d3e,gold:0xa49768})
})

const pi=Math.PI, turn=2*pi
const vec=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
const direction=a=>vec(Math.cos(a),0,Math.sin(a))
const across=d=>vec(-d.z,0,d.x)
const step=(p,d,length,rise,sway=0)=>vec(p.x+d.x*length-d.z*sway,p.y+rise,p.z+d.z*length+d.x*sway)
const paint=(fresh,ripe,thin,kind=0)=>({a:new T.Color(fresh),b:new T.Color(ripe),thin,kind})
const leaf=1, grain=2, flower=3, pod=4, awn=5

// Ensure the front face agrees with the authored lighting normals. This
// matters on a double-sided material because the GPU flips backface normals.
export function orientFaces(index,p,n){
  for(let i=0;i<index.length;i+=3){
    const a=3*index[i],b=3*index[i+1],c=3*index[i+2]
    const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2]
    const u=p[c]-p[a],v=p[c+1]-p[a+1],w=p[c+2]-p[a+2]
    const dot=(y*w-z*v)*(n[a]+n[b]+n[c])+
      (z*u-x*w)*(n[a+1]+n[b+1]+n[c+1])+(x*v-y*u)*(n[a+2]+n[b+2]+n[c+2])
    if(dot<0){const t=index[i+1];index[i+1]=index[i+2];index[i+2]=t}
  }
}

// Each detail range is a prefix of one indexed mesh.
// Extra organs grow from their attachment points as the camera approaches.
export function plantBuilder(species){
  const hasBranches=cropProfiles[species]?.branched||species==='rapeseed'||species==='wildflowers'||Object.hasOwn(understoryProfiles,species)||
    Object.hasOwn(wildPlantProfiles,species)||Object.hasOwn(climberProfiles,species)
  const hasHusks=species==='maize',morphs=hasHusks||species==='sunflower'
  const positions=[],normals=[],tints=[],mature=[],traits=[],joints=[],anchors=[]
  const curl=[],curlNormal=[]
  const indices=hasHusks||species==='bramble'?[[],[],[],[]]:[[],[],[]]
  function point(p,n,mat,t,edge,shade,joint,level,birth,anchor=joint,delta,normalDelta){
    positions.push(p.x,p.y,p.z)
    normals.push(n.x,n.y,n.z)
    tints.push(mat.a.r*shade,mat.a.g*shade,mat.a.b*shade,mat.thin)
    mature.push(mat.b.r*shade,mat.b.g*shade,mat.b.b*shade)
    traits.push(mat.kind,t,edge,birth)
    if(hasBranches)anchors.push(anchor.x,anchor.y,anchor.z)
    if(morphs){
      curl.push(delta?.x??0,delta?.y??0,delta?.z??0)
      curlNormal.push(normalDelta?.x??0,normalDelta?.y??0,normalDelta?.z??0)
    }
    joints.push(joint.x,joint.y,joint.z,level)
    return positions.length/3-1
  }
  function triangle(a,b,c,level){indices[level].push(a,b,c)}
  function fan(k,n,level){
    for(let i=0;i<n;i++)indices[level].push(k,k+1+i,k+1+(i+1)%n)
  }
  function strip(k,n,level){
    for(let i=0;i<n-1;i++){
      const j=k+i
      indices[level].push(j-n,j-n+1,j,j,j-n+1,j+1)
    }
  }
  // Ring frames are transported along the stem. Reuse the last valid
  // transverse direction so a bent ear cannot rotate at an axis crossing.
  function stalk(path,radii,mat,level=0,sides=3,birth=-.2,base=path[0],anchor=base){
    const x=vec(1,0,0),y=vec()
    for(let j=0;j<path.length;j++){
      const p=path[j],lo=Math.max(0,j-1),hi=Math.min(j+1,path.length-1)
      const dir=path[hi].clone().sub(path[lo]).normalize()
      if(Math.abs(x.dot(dir))>.98)x.set(0,0,1)
      x.addScaledVector(dir,-x.dot(dir)).normalize()
      y.crossVectors(dir,x)
      const t=j/(path.length-1)
      const rim=positions.length/3
      for(let i=0;i<sides;i++){
        const a=i*turn/sides
        const n=x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y,Math.sin(a))
        const v=p.clone().addScaledVector(n,radii[j])
        n.y+=.21
        point(v,n.normalize(),mat,t,0,.79+.21*t,base,level,birth,anchor)
        if(j){
          const k=rim+i,l=rim+(i+1)%sides
          indices[level].push(k-sides,l-sides,k,k,l-sides,l)
        }
      }
    }
  }
  // A leaf starts at a real node, lifts, rolls into a shallow fold and
  // turns down at the extremity. Both edges share their basal hinge.
  function blade(base,azimuth,span,rise,arch,width,mat,level,segments,birth,fold=false,bow=0,lobed=false){
    const d=direction(azimuth),n=across(d)
    const stride=fold?3:2
    for(let j=0;j<=segments;j++){
      const t=j/segments, crown=Math.sin(t*pi)
      const ripple=width>.07&&!lobed?.13*Math.sin(t*13+azimuth*3)*crown:0
      const roll=bow*Math.sin(t*2.35)+.18*t+ripple
      const breadth=(.19+.81*Math.sin((.16+t*.84)*pi))*(1-.82*t**5)
      const lobe=lobed&&j>0&&j<segments?(j%2?.61:1.18):1
      const w=width*.5*breadth*lobe
      const p=step(base,d,span*(t*.52+.48*t*t),rise*t+arch*crown,bow*span*.15*t*crown)
      const dy=rise+pi*arch*Math.cos(pi*t),dx=span*(.52+.96*t)
      const up=vec(-dy*d.x,dx,-dy*d.z).normalize()
      const edge=n.clone().multiplyScalar(Math.cos(roll)).addScaledVector(up,Math.sin(roll))
      const face=up.clone().multiplyScalar(Math.cos(roll)).addScaledVector(n,-Math.sin(roll))
      const k=positions.length/3
      for(let i=0;i<stride;i++){
        const s=i*2/(stride-1)-1
        const v=p.clone().addScaledVector(edge,w*s).addScaledVector(face,w*(.19*(1-Math.abs(s))+ripple*s*s*.85))
        const normal=face.clone().addScaledVector(edge,s*(.29-ripple)).normalize()
        const tone=(.65+.35*t)*(.93+.11*(1-Math.abs(s)))*
          (1+Math.sin(t*10+azimuth)*.045)
        point(v,normal,mat,t,s,tone,base,level,birth)
      }
      if(j)strip(k,stride,level)
    }
  }
  // Narrow silhouettes have finite tip coverage. Each blade, whisker
  // or silk is opaque, with no alpha sorting or stochastic cutouts.
  function thread(base,end,width,azimuth,mat,level,birth,tip=.23,hinge=base,anchor=hinge){
    const e=direction(azimuth),up=across(e)
    up.y=.48;up.normalize()
    const k=positions.length/3
    const arch=mat.kind===awn&&end.distanceToSquared(base)>.01&&level!==0
    for(const t of arch?[0,.52,1]:[0,1])for(const side of [-1,1]){
      const v=base.clone().lerp(end,t).addScaledVector(e,side*width*(1+(tip-1)*t)*.5)
      if(arch&&t===.52)v.y+=.011
      point(v,up,mat,t,side,.79+.21*t,hinge,level,birth,anchor)
    }
    strip(k+2,2,level)
    if(arch)strip(k+4,2,level)
  }
  function petal(center,d,n,r,mat,level,birth,anchor=center,simple=false){
    const edge=vec().crossVectors(n,d).normalize(),k=positions.length/3
    const outline=simple?[[0,0],[.61,-.48],[1,-.28],[1.04,.34],[.54,.48]]:[[0,0],[.51,-.42],[.83,-.47],[1.05,-.27],[1.09,.12],[.92,.41],[.57,.48]]
    for(const [t,s] of outline){
      const p=center.clone().addScaledVector(d,r*t).addScaledVector(edge,r*s).addScaledVector(n,r*(t*t*.22+s*s*.19))
      const face=n.clone().addScaledVector(d,-.36*t).addScaledVector(edge,-.45*s).normalize()
      point(p,face,mat,t,s*2,.47+.6*t,center,level,birth,anchor)
    }
    for(let i=2;i<outline.length;i++)indices[level].push(k,k+i-1,k+i)
  }
  function finish(){
    // Bind one static vertex buffer and one instance buffer. The extra
    // maize channels fit the same WebGPU limits as a plain wheat stalk.
    const fields={position:[positions,3],normal:[normals,3],tint:[tints,4],
      ripeTint:[mature,3],organ:[traits,4],hinge:[joints,4]}
    if(hasBranches)fields.anchor=[anchors,3]
    if(morphs){fields.curl=[curl,3];fields.curlNormal=[curlNormal,3]}
    const stride=Object.values(fields).reduce((sum,[,n])=>sum+n,0)
    const data=new T.InterleavedBuffer(new Float32Array(positions.length/3*stride),stride)
    const attributes={}
    let offset=0
    for(const [name,[values,size]] of Object.entries(fields)){
      for(let j=0;j<data.count;j++)for(let k=0;k<size;k++){
        data.array[j*stride+offset+k]=values[j*size+k]
      }
      attributes[name]=new T.InterleavedBufferAttribute(data,size,offset)
      offset+=size
    }
    let count=0
    const ranges=indices.map(a=>count+=a.length)
    if(wildPlantProfiles[species]?.basal||Object.hasOwn(climberProfiles,species)){
      for(const range of indices)orientFaces(range,positions,normals)
    }
    const Index=data.count>65535?T.Uint32BufferAttribute:T.Uint16BufferAttribute
    return {attributes,index:new Index(indices.flat(),1),ranges}
  }
  // A rounded shoulder, raised central keel and a shaded pocket where the
  // next paired bract overlaps. Keep the pointed top, soften the flanks.
  function scale(base,n,tangent,edge,mat,level,birth,size,slender){
    const k=positions.length/3, W=slender?.0080:.0095
    const L=slender?.032:.029
    const outline=[[0,.002,0,.39],[.28,.010,-.86,.68],[.61,.013,-1,.91],
      [.83,.015,-.68,1.02],[1,.018,0,1.14],[.83,.015,.68,1.04],[.61,.013,1,.91],[.28,.010,.86,.72]]
    const pos=(t,r,s)=>base.clone().addScaledVector(tangent,L*t*size)
      .addScaledVector(n,r*size).addScaledVector(edge,W*s*size)
    const center=pos(.61,slender?.017:.0187,0)
    point(center,n,mat,.61,0,1.1,base,level,birth)
    let tip
    for(const [t,r,s,shade] of outline){
      const p=pos(t,r,s)
      const normal=n.clone().addScaledVector(edge,s*1.14).addScaledVector(tangent,t*1.4-.71).normalize()
      point(p,normal,mat,t,s,shade,base,level,birth)
      if(t===1)tip=p
    }
    fan(k,8,level)
    return tip
  }
  function heart(center,x,y,up,r,mat,level,birth,anchor){
    const k=positions.length/3
    const peak=center.clone().addScaledVector(up,r*.32)
    point(peak,up,mat,0,0,1.17,center,level,birth,anchor)
    for(let i=0;i<5;i++){
      const a=i*turn/5
      const dir=x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y,Math.sin(a))
      const q=center.clone().addScaledVector(dir,r*.31).addScaledVector(up,r*.088)
      point(q,up.clone().addScaledVector(dir,.72).normalize(),mat,.32,0,.69,center,level,birth,anchor)
      indices[level].push(k,k+i+1,k+1+(i+1)%5)
    }
  }
  return {point,strip,fan,triangle,stalk,blade,thread,petal,heart,scale,finish}
}

function cereal(b,barley,rng){
  const straw=paint(barley?0x89a64c:0x7d9940,barley?0xd4a35a:0xc79546,.35)
  const flag=paint(barley?0x7da64a:0x64933c,barley?0xd1a65c:0xc7994e,.85,leaf)
  const glume=paint(barley?0xbed167:0xadc44f,barley?0xefca7a:0xe9b24f,.58,grain)
  const chaff=paint(0xb3c26c,barley?0xdec285:0xf2c671,.53,grain)
  const bristle=paint(0x9ca85a,barley?0xb0945e:0xc99b56,.24,awn)
  const rachis=paint(0x9aa34a,barley?0xcfaa6a:0xd9a154,.50,grain)
  const start=vec(0,-.008,0),d=direction(.07+rng()*.49)
  const bend=barley?.077+.019*rng():.049
  const head=step(start,d,bend,barley?.82:.855)
  const knee=step(start,d,bend*.21,.48)
  b.stalk([start,knee,head],[.006,.0044,.0032],straw)
  for(let i=0;i<4;i++){
    const t=[.26,.49,.65,.83][i]
    const anchor=t<.56?start.clone().lerp(knee,t/.56):knee.clone().lerp(head,(t-.56)/.44)
    const a=pi*i+.25+rng()*.66
    b.blade(anchor,a,(.24-.027*i)*(.9+.25*rng()),-.035+.045*i,.11-.015*i,
      barley?.025:.023,flag,[2,1,0,0][i],i===2?4:i===3?5:6,.06+i*.095,i<2,rng()-.5)
  }
  // Wheat holds a plump upright spike. Barley arcs out over the flag leaf.
  const at=t=>step(head,d,barley?.035*t+.071*t*t:.023*t+.018*t*t,
    barley?.138*t-.047*t*t:.133*t-.018*t*t)
  b.stalk([head,at(.22),at(.70),at(1)],[.004,.010,barley?.0095:.0115,.0035],rachis,0,4,.45)
  for(let i=0;i<10;i++){
    const t=.03+i*.091,p=at(t)
    const tangent=at(t+.075).sub(p).normalize()
    const right=across(d)
    const front=vec().crossVectors(right,tangent).normalize()
    for(const s of [-1,1]){
      const normal=right.clone().multiplyScalar(s).addScaledVector(front,(i%2?.61:-.61)).normalize()
      const size=(1-.34*t*t)*(.93+rng()*.14)
      const edge=vec().crossVectors(normal,tangent).normalize()
      const k=i%3===0||barley&&i===4?1:2
      const tip=b.scale(p,normal,tangent,edge,i%3===0?chaff:glume,k,.65,size,barley)
      if(barley?i%3!==1:i%3!==0)continue
      const length=(barley?.124:.031)*(.85+.30*rng())
      const whisker=step(tip,d,length*(barley?.81:.39),length*(.70+.18*rng()),s*length*(barley?.11:.14))
      b.thread(tip,whisker,barley?.0044:.0021,Math.atan2(edge.z,edge.x),bristle,k,.65,.52,p)
    }
  }
  if(barley)for(let i=0;i<3;i++){
    const a=i*2.39,p=at(.59+.10*i),q=step(at(1),d,.092,.101+Math.cos(a)*.015,Math.sin(a)*.017)
    b.thread(p,q,.0042,a+.4,bristle,0,.65,.49)
  }
}

// The long flag leaf and two bends in the culm are common to rye and
// oats. Keep their ears distinct even in the outermost geometry tier.
function longGrain(b,oats,rng,variant){
  const straw=paint(oats?0x71a44a:0x578065,oats?0xc19751:0xbb9558,.33)
  const flag=paint(oats?0x649541:0x48795d,oats?0xc19f60:0xb69b58,.83,leaf)
  const hull=paint(oats?0xaac661:0x6d9752,oats?0xe9c579:0xbc8847,.54,grain)
  const husk=paint(oats?0xc8d982:0x8db172,oats?0xefd291:0xd9ae6b,.56,grain)
  const whisker=paint(0x87a966,oats?0xd4b172:0xb89258,.27,awn)
  const start=vec(0,-.006,0),d=direction(.51*rng()+.34*variant)
  const knee=step(start,d,.016,oats?.49:.67)
  const head=step(knee,d,.038+rng()*.042,oats?.294:.54)
  b.stalk([start,knee,head],[.006,.0044,.0032],straw)
  for(let i=0;i<4;i++){
    const a=pi*i+.13+.5*rng(),t=i*.255+.15
    const base=t<.57?start.clone().lerp(knee,t/.57):knee.clone().lerp(head,(t-.57)/.43)
    b.blade(base,a,(oats?.24:.28)-.028*i,-.058+.049*i,.108-.013*i,
      (oats?.028:.024)-.002*i,flag,[2,1,0,0][i],i<2?5:3,.08+i*.1,i<2,rng()-.5)
  }
  if(!oats){
    // Slender, slightly drooping spike, with paired grains alternating
    // left and right and a short comb above each glume.
    const lean=.067+.028*variant
    const at=t=>step(head,d,.021*t+lean*t*t,.221*t-.048*t*t,-.008*t*t)
    b.stalk([head,at(.18),at(.68),at(1)],[.003,.0091,.0081,.0026],hull,0,3,.43)
    const right=across(d)
    for(let i=0;i<15;i++){
      const t=.019+i*.063,base=at(t)
      const tangent=at(t+.075).sub(base).normalize()
      const s=i%2?1:-1
      const n=right.clone().multiplyScalar(s).addScaledVector(d,Math.cos(i*1.52)*.58)
      n.addScaledVector(tangent,-n.dot(tangent)).normalize()
      const edge=vec().crossVectors(n,tangent)
      const k=i%3===0?1:2
      const tip=b.scale(base,n,tangent,edge,i%4===0?hull:husk,k,.59,.78-.21*t*t,true)
      const out=tip.clone().addScaledVector(tangent,.052+.021*rng()).addScaledVector(n,.013)
      b.thread(tip,out,.0027,Math.atan2(edge.z,edge.x),whisker,k,.59,.41,base)
      if(i===4||i===9||i===13){
        const q=at(t+.24).addScaledVector(n,.015)
        b.thread(base,q,.0039,.58+i*.54,whisker,0,.60,.42)
      }
    }
    return
  }
  // An open panicle. Secondary branches, hulls and individual points use
  // the same hinge so a whole spray fades in without detached spikelets.
  const at=t=>step(head,d,.027*t+.044*t*t,.278*t-.026*t*t)
  b.stalk([head,at(.53),at(1)],[.0032,.0023,.0013],straw,0,3,.39)
  for(let i=0;i<13;i++){
    const t=.025+.078*i,p=at(t),angle=variant*.67+i*2.39+.32*rng()
    const l=(.094-.064*t)*(.8+.34*rng())
    const level=i%3===0?0:i%3===1?1:2
    const dir=direction(angle),q=step(p,dir,l,.027+.034*rng())
    const a=angle+.35
    b.thread(p,q,.0049,a+1.49,straw,level,.50,.53,p)
    function oat(point,phase,size,tier){
      const down=vec(.29*Math.cos(phase),-.94,.29*Math.sin(phase)).normalize()
      const wide=across(direction(phase)),normal=vec().crossVectors(wide,down).normalize()
      // The hull is narrow at the base, round at its shoulders and
      // drawn out into a point. Use a dark keel and a lighter lower lip.
      const k=b.point(point,normal,hull,0,0,.58,p,tier,.50)
      const tip=point.clone().addScaledVector(down,.039*size)
      const width=(tier===0?.0061:.0053)*size
      for(const s of [-1,1]){
        const v=point.clone().addScaledVector(down,.014*size).addScaledVector(wide,width*s)
        const n=normal.clone().addScaledVector(wide,s*.74).normalize()
        b.point(v,n,s<0?hull:husk,.39,s,.85,p,tier,.50)
      }
      b.point(tip,normal,husk,1,0,.99,p,tier,.50)
      const crest=point.clone().addScaledVector(down,.016*size).addScaledVector(normal,-width*.88)
      b.point(crest,normal.clone().negate(),hull,.47,0,.7,p,tier,.50)
      b.triangle(k,k+2,k+1,tier)
      b.triangle(k+2,k+3,k+1,tier)
      b.triangle(k,k+4,k+2,tier)
      b.triangle(k+4,k+3,k+2,tier)
      if(tier){
        // A second pendant husk only when the spikelet covers several pixels.
        const twin=tip.clone().addScaledVector(wide,-width*1.49).addScaledVector(down,-.009)
        const l=b.point(twin,normal,husk,.91,-1,.91,p,tier,.50)
        b.triangle(k,k+1,l,tier)
        b.triangle(l,k+1,k+3,tier)
        b.triangle(k,l,k+4,tier)
        b.triangle(l,k+3,k+4,tier)
      }
    }
    oat(q,a,1-.21*t,level)
    if(i>10)continue
    const fork=p.clone().lerp(q,.58),r=step(fork,dir,l*.44,.0045,.031)
    const extra=i%2===0?1:2
    // A fork cannot precede its supporting branch.
    const tier=Math.max(level,extra)
    b.thread(fork,r,.0033,a,straw,tier,.50,.46,p)
    oat(r,a+.95,.78,tier)
  }
}

// The ear is a small tapered cylinder in an oblique frame. Only the sector
// revealed by the drying bracts needs individual kernels.
function cornEar(b,base,angle,secondary,rng){
  const level=secondary?2:1,scale=secondary?.79:1
  const cob=paint(0xa6b642,0xda8b26,.42,8)
  const husk=paint(0x87b43a,0xe3bd6c,.72,6)
  const back=paint(0x65932a,0xbb9344,.63,6)
  const silk=paint(0xe4cc73,0x85401d,.4,8)
  const kernels=[paint(0xffdc83,0xffb91b,.28,7),paint(0xffe594,0xffc833,.29,7),paint(0xffd964,0xf4a31b,.27,7)]
  const d=direction(angle),side=across(d)
  const axis=vec(d.x*.110,.246,d.z*.110).normalize()
  const front=vec().crossVectors(axis,side).normalize()
  const center=t=>step(base,d,(.051+.110*t)*scale,(.054+.246*t)*scale)
  const radial=a=>front.clone().multiplyScalar(Math.cos(a)).addScaledVector(side,Math.sin(a))
  const radius=t=>scale*(.028+.007*Math.sin(pi*(t+.11))-.003*t*t
    -.015*Math.max(0,(t-.82)/.18)**2-.016*(1-T.MathUtils.smoothstep(t,0,.18)))
  const on=(t,a,r=0)=>center(t).addScaledVector(radial(a),radius(Math.min(1,t))+r*scale)
  const rim=t=>Math.max(0,(t-.79)/.21)
  const shape=[0,.09,.18,.48,.76,.88,.96,1]
  b.stalk([base,center(.03)],[.014,.021],back,level,4,.43)
  b.stalk(shape.map(center),shape.map(t=>radius(t)*.98),cob,level,10,.43,base)
  // Two overlapping tips roll away from the seam. Their free edges
  // separate first. The base and back of the husk stay on the shank.
  for(const sign of [-1,1]){
    const length=sign<0?1.153:1.093
    const bands=[0,.09,.2,.35,.49,.64,.78,.885,.96,1.012,length]
    const columns=7
    for(const [j,t] of bands.entries()){
      let start
      for(let i=0;i<=columns;i++){
        const s=i/columns
        const tip=T.MathUtils.smoothstep(t,.935,length)
        const grip=1-T.MathUtils.smoothstep(s,.03,.69)
        const lift=T.MathUtils.smoothstep(t,secondary?.49:sign>0?.359:.412,.94)*grip
        const seam=-.102+.067*Math.sin(5.85*t+sign)-.108*(1-t)
        const phi=sign*(seam+(pi+.145-seam)*s)
        const a=T.MathUtils.lerp(phi,sign*.74,tip*.94)
        const wrap=(.009+.00092*sign+.0006*Math.sin(8.7*i+2*t))*(1-.62*tip)*(.46+.54*T.MathUtils.smoothstep(t,0,.20))
        const p=on(t,a,wrap)
        const opening=lift*(secondary?.86:sign>0?1.06:1.14)
        const theta=a+sign*opening
        const q=on(t,theta,wrap+lift*(.014+.031*tip))
        q.addScaledVector(axis,-lift*scale*(.017+.055*tip))
        q.addScaledVector(front,.025*tip*lift*scale)
        const flute=.092*Math.sin(i*2.7+.66*t)
        const n=radial(a+flute).addScaledVector(axis,-.08+.39*tip+.11*t).normalize()
        const normal=radial(theta+flute).addScaledVector(axis,-.08+.29*tip+lift*.51+.11*t).normalize()
        const shade=(.45+.53*t+.069*Math.cos(4*i))*(i===0?1.24:1)
        const k=b.point(p,n,sign<0?back:husk,t,s*2-1,shade,base,2,.43,base,q.sub(p),normal.sub(n))
        if(!i)start=k
      }
      if(j)b.strip(start,columns+1,2)
    }
  }
  // Internal rows taper towards the nose. A low lip around each grain
  // shades the seam. Detail tier 3 collapses into the core at a distance.
  const columns=secondary?4:6,rows=secondary?11:15
  const start=secondary?.50:.373
  const dy=(.981-start)/rows,da=.354
  const outline=[[-.34,-.5],[.34,-.5],[.5,-.29],[.5,.30],[.33,.5],[-.34,.5],[-.5,.31],[-.5,-.29]]
  for(let i=0;i<columns;i++)for(let j=0;j<rows;j++){
    const t=start+dy*(j+.5+(i%2)*.078+.079*Math.cos(i*2.8+j*.9))
    const a=da*(i-(columns-1)*.5)+.058*Math.sin(t*5)+.018*(rng()-.5)
    const mat=kernels[rng()<.24?1:rng()<.28?2:0]
    const n=radial(a).addScaledVector(axis,rim(t)*.55).normalize()
    const shade=(.89+rng()*.15)*(.79+.23*Math.sin((t-.35)*pi*1.35))
    const p=on(t,a,.00255+.00045*rng())
    const k=b.point(p,n,mat,t,0,shade,on(t,a,-.004),3,.64)
    for(const [sx,sy] of outline){
      const u=t+dy*.967*sy,v=a+da*.964*sx
      const dir=radial(v).addScaledVector(radial(v+pi*.5),sx*.98)
        .addScaledVector(axis,sy*1.04+rim(u)*.55).normalize()
      const vtx=on(u,v,.00026)
      b.point(vtx,dir,mat,u,sx*2,shade*(.61+.28*sy),on(u,v,-.004),3,.64)
    }
    b.fan(k,8,3)
  }
  // Silk bundles curve and droop towards the tips.
  const cap=center(1.004)
  for(let i=0;i<10;i++){
    const a=angle+i*2.39996,u=direction(a)
    const length=.035+.038*rng(),curl=.028+.041*rng()
    let last=cap
    for(let j=1;j<=4;j++){
      const t=j/4
      const next=step(cap,u,curl*t**1.55*scale,(length*t-.87*curl*t**3)*scale,.008*Math.sin(4*t+i*.83)*t)
      const width=.0029*(1-.73*(t-.25))
      b.thread(last,next,width,a+1.23,silk,2,.43,j===4?.24:.81,base)
      last=next
    }
  }
}

function maize(b,rng){
  const stalk=paint(0x66933c,0xbd913d,.36)
  const blade=paint(0x347831,0xc0a052,.90,leaf)
  const young=paint(0x559d36,0xc7ab50,.88,leaf)
  const pollen=paint(0xb7a750,0xca9347,.47,grain)
  const foot=vec(0,-.012,0),d=direction(.31)
  const stemAt=t=>step(foot,d,.057*t,2.025*t)
  b.stalk([foot,stemAt(.44),stemAt(.78),stemAt(1)],[.027,.023,.017,.007],stalk,0,6)
  // Two ranks of broad arching blades, shorter and more upright at the crown.
  for(let i=0;i<11;i++){
    const t=.105+.081*i,p=stemAt(t)
    const a=pi*(i%2)+.32*Math.sin(i*.72)+(rng()-.5)*.51
    const width=.108*Math.sin(.28+t*2.35)+.021
    const span=(.47+.40*Math.sin(t*3.7))*(.96+rng()*.11)
    const rise=-.251+.73*t,arch=.23+.13*Math.sin(t*pi)
    const level=[2,1,0,1,0,0,1,0,0,1,0][i]
    b.blade(p,a,span,rise,arch,width,i>7?young:blade,level,level===0?10:12,t*.54,true,(rng()-.5)*1.25)
    b.stalk([p,step(p,d,.002,.048)],[.032-t*.014,.031-t*.014],young,2,5,t*.54)
  }
  cornEar(b,stemAt(.51),2.16,false,rng)
  cornEar(b,stemAt(.348),2.16+pi,true,rng)
  const p=stemAt(1)
  b.stalk([p,step(p,d,.015,.27)],[.006,.003],pollen,0,3,.54)
  for(let i=0;i<12;i++){
    const a=i*2.4,base=step(p,d,.003,.008*i),s=direction(a)
    const q=step(base,s,.135*(1-i*.045),.14+rng()*.085)
    b.thread(base,q,.0105,a+1.1,pollen,i%3===0?0:1,.54,.31,p)
    for(let j=0;j<4;j++){
      const u=base.clone().lerp(q,.15+j*.195)
      b.thread(u,step(u,s,.014,.026,(j%2-.5)*.035),.006,a-.55,pollen,2,.74)
    }
  }
}

function rape(b,rng){
  const stalk=paint(0x609343,0xa18a41,.44)
  const blade=paint(0x397a47,0xab8b48,.66,leaf)
  const flowerGold=paint(0xffd806,0xffc91b,.63,flower)
  const heart=paint(0xe98e00,0xd78f13,.28,flower)
  const flowerLemon=paint(0xffec43,0xffd324,.67,flower)
  const fruit=paint(0x89b344,0x927131,.44,pod)
  const bud=paint(0xb5c938,0xa58737,.53,grain)
  const stemAt=t=>vec(.046*t,1.22*t-.008,-.014*t)
  b.stalk([stemAt(0),stemAt(.47),stemAt(1)],[.01,.006,.003],stalk)
  for(let i=0;i<6;i++){
    const t=.14+i*.095
    b.blade(stemAt(t),i*2.39,.245-.016*i,-.04+.032*i,.098,.125-.012*i,blade,
      i===3?0:i%2?1:2,i===3?4:8,.045+i*.053,i!==3,(rng()-.5)*.8,true)
  }
  for(let j=0;j<6;j++){
    const a=2.39996*j+.2,stem=stemAt(.49+.063*j),d=direction(a)
    const v=j===0?stemAt(1):step(stem,d,.11+.14*rng(),1.05-stem.y+rng()*.151)
    const branch=j<=2?0:j<=4?1:2
    const mid=j?step(stem,d,.099,(v.y-stem.y)*.45):stemAt(.70)
    if(j){
      b.stalk([stem,mid,v],[.0045,.0033,.0021],stalk,branch,3,.20)
    }
    for(let i=0;i<5;i++){
      const angle=a+i*2.4,axis=direction(angle)
      const p=v.clone().lerp(mid,Math.min(.92,(.087-.015*i)/Math.max(.09,v.y-mid.y)))
      const end=step(p,axis,.035+.036*rng(),.041+.015*rng())
      const level=i===0||i===2?branch:Math.max(branch,i===1?1:2)
      const up=vec(axis.x*.68,.78+rng()*.25,axis.z*.68).normalize()
      const x=across(axis),y=vec().crossVectors(up,x).normalize()
      const r=.0195+.010*rng()
      // Dry pods, pedicels and petals collapse with their supporting branch.
      const anchor=level===branch?stem:p
      b.thread(p,end,.003,angle+.6,stalk,level,.40,.72,p,anchor)
      for(let k=0;k<4;k++){
        const theta=pi*.5*k+.26*i
        const u=x.clone().multiplyScalar(Math.cos(theta)).addScaledVector(y,Math.sin(theta))
        b.petal(end,u,up,r*(1+.07*Math.sin(2.4*k+i)),(i+k)%3===0?flowerLemon:flowerGold,level,.60,anchor,level<2)
      }
      if(level>=1)b.heart(end,x,y,up,r,heart,level,.60,anchor)
      b.thread(p,step(p,axis,.06,.105+rng()*.037),.0058,angle+.57,fruit,level,.60,.58,p,anchor)
    }
    for(let i=0;i<4;i++){
      const q=step(v,direction(i*2.4),.012,.013+.016*rng())
      const level=Math.max(i%2+1,branch)
      b.thread(v,q,.0105,1.1+i,bud,level,.41,.46,v,level===branch?stem:v)
    }
  }
}

// Three field-margin silhouettes share one material and one bent stem rig.
// Petal folds, not alpha cutouts, define the outline at the closest distance.
function wildflower(b,family,rng){
  const poppy=family===0,blue=family===1
  const stem=paint(blue?0x50876d:0x648936,0xaa8950,.52)
  const foliage=paint(blue?0x477f67:0x52822e,0xb99751,.82,leaf)
  const petals=poppy?[0xe9291b,0xcd1117]:blue?[0x3852eb,0x597ffe]:[0xfff9dd,0xfcf5ed]
  const petal=petals.map(c=>paint(c,poppy?0xd13b20:blue?0x765db2:0xe9cc90,.85,flower))
  const disk=paint(poppy?0x21142b:blue?0x382478:0xffb514,poppy?0x281422:blue?0x35286e:0xf7990a,.24,flower)
  const podMat=paint(0x71924b,0x95682c,.31,pod)
  const height=poppy?.735:blue?.685:.551
  const foot=vec(0,-.008,0),elbow=vec(-.024,height*.55,.014),top=vec(.052,height,.026)
  b.stalk([foot,elbow,top],[.004,.003,.0019],stem)
  for(let i=0;i<5;i++){
    const anchor=i<3?foot.clone().lerp(elbow,.24+.26*i):elbow.clone().lerp(top,.2+.22*(i-3))
    b.blade(anchor,i*2.39,.14-i*.014,.031+.011*i,.039,(poppy?.046:.022)*(1-i*.11),
      foliage,i===3?0:i%2?1:2,poppy?8:4,.06+i*.058,false,rng()-.5,poppy)
  }
  // Broad, overlapping pairs. A dark blotch near the throat, a cupped
  // shoulder and a thin ruffled rim are baked into the template once.
  function poppyCup(p,u,v,n,r){
    for(let i=0;i<4;i++){
      const a=i*pi*.5+.09*Math.sin(i*4.3)
      const inner=i%2,span=inner?.96:1.08
      const root=b.point(p,n,disk,0,0,.92,p,0,.57)
      // More segments on the silhouette, fewer below the stamens.
      // Each inner sector fans out into three folds along the rim.
      const edge=[]
      let last
      for(let j=0;j<=27;j++){
        const s=j/13.5-1,theta=a+s*span
        const d=u.clone().multiplyScalar(Math.cos(theta)).addScaledVector(v,Math.sin(theta))
        const lateral=u.clone().multiplyScalar(-Math.sin(theta)).addScaledVector(v,Math.cos(theta))
        const ripple=Math.sin(6.7*s+i*3.1),pleat=Math.cos(17.9*s+1.6*i)
        const reach=(inner?.954:1.074)-.208*s*s+.034*ripple+.016*pleat+.016*rng()
        const depth=.315+.122*inner+.077*Math.sin(1.43*i)+.071*ripple+.103*s*s
        const normal=n.clone().addScaledVector(d,-.58-.24*inner-.38*ripple)
          .addScaledVector(lateral,.57*Math.cos(6.7*s+i*3.1)+.46*Math.sin(17.9*s+1.6*i)).normalize()
        const rim=p.clone().addScaledVector(d,r*reach).addScaledVector(n,r*(depth+.032*pleat))
        edge.push(b.point(rim,normal,petal[inner],reach,s,1.012+.25*ripple+.21*pleat-.183*s*s,p,0,.57))
        if(j%3)continue
        const mark=.256+.071*Math.cos(3.1*s+i)+.021*pleat
        const k=b.point(p.clone().addScaledVector(d,r*mark).addScaledVector(n,r*mark*.123),
          n,disk,mark,s,.43,p,0,.57)
        const fold=p.clone().addScaledVector(d,r*reach*.66).addScaledVector(n,r*(.42*depth+.016*pleat))
        const f=b.point(fold,normal.clone().lerp(n,.38).normalize(),petal[inner],.66,s,.44+.154*ripple+.14*pleat,p,0,.57)
        if(j){
          b.triangle(root,last,k,0)
          b.triangle(last,last+1,k,0)
          b.triangle(k,last+1,f,0)
          b.triangle(last+1,edge[j-3],edge[j-2],0)
          b.triangle(last+1,edge[j-2],f,0)
          b.triangle(f,edge[j-2],edge[j-1],0)
          b.triangle(f,edge[j-1],edge[j],0)
        }
        last=k
      }
    }
  }
  function bloom(base,p,r,level,j){
    const phi=2.4*j+.46
    const n=vec(Math.cos(phi)*.54,.94,Math.sin(phi)*.54).normalize()
    const u=across(direction(phi)),v=vec().crossVectors(n,u).normalize()
    const ray=a=>u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v,Math.sin(a))
    const count=blue?10:12
    if(poppy)poppyCup(p,u,v,n,r)
    else for(let i=0;i<count;i++){
      const a=i*turn/count+.13*j
      const d=ray(a),side=ray(a+pi*.5),size=r*(.92+.19*rng())
      const shape=blue?[[0,0],[.57,-.19],[.94,-.32],[.80,-.13],[1.09,-.04],[.79,.084],[.96,.29],[.52,.17]]
        :[[0,0],[.46,-.142],[.86,-.18],[1.01,-.086],[1.018,.06],[.89,.155],[.49,.14]]
      let first
      for(const [t,s] of shape){
        const lift=blue?.64*t-.35*t*t+.12*Math.sin(3.5*i)*t:
          .3*t-.58*t*t+.086*Math.sin(i*8)*t
        const tip=p.clone().addScaledVector(d,t*size).addScaledVector(side,s*size).addScaledVector(n,lift*r)
        const normal=n.clone().addScaledVector(d,blue?-.64+.7*t:-.30+1.16*t).addScaledVector(side,-1.3*s).normalize()
        const k=b.point(tip,normal,petal[i%2],t,s,.31+.81*t,p,level,.57,base)
        if(!t)first=k
        if(k>=first+2)b.triangle(first,k-1,k,level)
      }
    }
    const peak=p.clone().addScaledVector(n,r*(poppy?.158:blue?.33:.31))
    let k=b.point(peak,n,disk,0,0,1.25,p,level,.57,base)
    for(let i=0;i<10;i++){
      const d=ray(i*turn/10)
      const q=p.clone().addScaledVector(d,r*(poppy?.28:blue?.384:.344)).addScaledVector(n,.055*r)
      b.point(q,n.clone().addScaledVector(d,.81).normalize(),disk,.29,0,.57,p,level,.57,base)
    }
    b.fan(k,10,level)
    if(poppy||blue){
      const centerMat=paint(poppy?0x9aaa5c:0x937ef2,poppy?0x8c7843:0x6759a1,.38,flower)
      const center=p.clone().addScaledVector(n,r*(poppy?.148:.24))
      const hinge=level?base:p
      b.stalk([center,center.clone().addScaledVector(n,.1*r),center.clone().addScaledVector(n,.13*r)],
        [.085*r,.116*r,.0004],centerMat,1,9,.57,p,hinge)
      const stamens=poppy?25:14
      for(let i=0;i<stamens;i++){
        const a=i*turn/stamens,d=ray(a)
        const q=p.clone().addScaledVector(d,(poppy?.185+.088*rng():.36)*r)
          .addScaledVector(n,(poppy?.202:.49)*r+.0027*rng())
        b.thread(p,q,r*(poppy?.037:.076),a+.68,i%3||poppy?disk:centerMat,2,.57,poppy?.74:1.33,p)
        if(poppy){
          const dot=q.clone().addScaledVector(n,r*.021)
          const apex=b.point(dot,n,disk,.8,0,3.8,p,2,.57)
          for(const [x,y] of [[-.037,0],[0,.025],[.037,0],[0,-.025]]){
            b.point(q.clone().addScaledVector(d,y*r).addScaledVector(ray(a+pi/2),x*r),n,disk,.71,0,1.32,p,2,.57)
          }
          b.fan(apex,4,2)
        }
      }
    }
    if(poppy){
      const stigma=paint(0xbdbe69,0xb29956,.35,flower)
      const apex=p.clone().addScaledVector(n,r*.284)
      const tip=b.point(apex,n,stigma,.26,0,.38,p,2,.57)
      for(let i=0;i<20;i++){
        const d=ray(i*turn/20)
        const q=apex.clone().addScaledVector(d,(i%2?.103:.124)*r).addScaledVector(n,-r*.018)
        b.point(q,n,stigma,.26,0,i%2?.29:1.16,p,2,.57)
      }
      b.fan(tip,20,2)
      // A fine nodding pedicel carries an unopened bud.
      const along=direction(3.43)
      const arch=[[0,0],[.047,.082],[.076,.177],[.095,.214],[.108,.225],[.12,.227],[.132,.219],[.138,.204]]
      const path=arch.map(([x,y])=>step(elbow,along,x,y))
      const end=path.at(-1)
      b.stalk(path,[.0024,.0022,.002,.0019,.0019,.0017,.00165,.0016],stem,1,3,.26)
      b.stalk([end,step(end,along,.001,-.007),step(end,along,.002,-.018),step(end,along,.003,-.029)],
        [.002,.009,.0095,.001],stem,1,6,.26,elbow)
    }
    const limit=p.clone().addScaledVector(n,poppy?.026:.014)
    b.stalk([p,p.clone().lerp(limit,.4),p.clone().lerp(limit,.77),limit],
      [.003,poppy?.011:.0065,poppy?.0108:.006,poppy?.006:.0001],podMat,level,poppy?9:6,.63,p,base)
    if(poppy){
      // The dry capsule ends in a shallow, scalloped stigma disk.
      const cap=paint(0xb9a160,0xd6ac60,.2,pod)
      const start=b.point(limit.clone().addScaledVector(n,.002),n,cap,0,0,.89,p,0,.63)
      for(let i=0;i<18;i++){
        const d=ray(i*turn/18),tip=limit.clone().addScaledVector(d,i%2?.0076:.0096)
        b.point(tip,n,cap,1,0,i%2?.50:1.04,p,0,.63)
      }
      b.fan(start,18,0)
    }
  }
  bloom(top,top,poppy?.043:blue?.029:.026,0,0)
  if(!poppy)for(let i=1;i<=(blue?1:2);i++){
    const branch=step(elbow,direction(i*2.4),.117,height*(.26+.066*i))
    b.stalk([elbow,branch],[.0024,.0016],stem,i,3,.27)
    bloom(elbow,branch,blue?.024:.021,i,i)
  }
}

export const helpers={vec,direction,across,step,paint,leaf,grain,flower,pod,awn,pi,turn}
export function plantShape(kind,variant=0,seed=0){
  const b=plantBuilder(kind),rng=random(0x1e8615+variant*17389+seed*65537)
  const habitat=wildPlantProfiles[kind]?.habitat
  if(kind==='maize')maize(b,rng)
  else if(kind==='rapeseed')rape(b,rng)
  else if(kind==='sunflower')sunflower(b,rng,helpers,variant)
  else if(kind==='wildflowers')wildflower(b,variant,rng)
  else if(kind==='hay'||kind==='reeds')tallGrassShape(kind,b,rng,helpers,variant)
  else if(kind==='bramble'||kind==='nettle')thicketShape(kind,b,rng,helpers,variant)
  else if(kind==='hollyhock'||kind==='sage')perennialShape(kind,b,rng,helpers,variant)
  else if(kind==='potato'||kind==='beet')rootCropShape(kind,b,rng,helpers,variant)
  else if(kind==='flax'||kind==='buckwheat')bloomCropShape(kind,b,rng,helpers,variant)
  else if(kind==='oats'||kind==='rye')longGrain(b,kind==='oats',rng,variant)
  else if(kind==='wheat'||kind==='barley')cereal(b,kind==='barley',rng)
  else if(habitat==='pasture')groundShape(kind,b,rng,helpers,variant)
  else if(habitat==='wall'||habitat==='woodland')fernShape(kind,b,rng,helpers,variant)
  else if(habitat==='verge')vergeShape(kind,b,rng,helpers,variant)
  else if(habitat==='water')marshShape(kind,b,rng,helpers,variant)
  else throw new RangeError('Unknown crop')
  return b.finish()
}

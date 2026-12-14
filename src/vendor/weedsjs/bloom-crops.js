// Compact geometry for two classic flowering crops. These templates keep
// their long stems and flower-to-seed heads in the first silhouette prefix;
// denser leaves and branching arrive only as the camera gets closer.

const TAU=Math.PI*2

function roundPod(b,center,r,mat,level,birth,anchor,h,phase=0){
  const {vec,direction}=h
  const up=vec(0,1,0),side=direction(phase),front=vec().crossVectors(up,side).normalize()
  const top=center.clone().addScaledVector(up,r*.72)
  const bottom=center.clone().addScaledVector(up,-r*.76)
  const ring=[]
  for(let i=0;i<4;i++){
    const a=phase+i*TAU/4,radial=side.clone().multiplyScalar(Math.cos(a))
      .addScaledVector(front,Math.sin(a))
    ring.push(center.clone().addScaledVector(radial,r*.74).addScaledVector(up,r*.015))
  }
  const ids=[b.point(top,up,mat,.84,0,1.12,anchor,level,birth,anchor)]
  for(let i=0;i<4;i++){
    const a=phase+i*TAU/4,radial=side.clone().multiplyScalar(Math.cos(a))
      .addScaledVector(front,Math.sin(a))
    ids.push(b.point(ring[i],radial.clone().multiplyScalar(.92).addScaledVector(up,.16).normalize(),
      mat,.54+i*.05,Math.cos(a),.91,anchor,level,birth,anchor))
  }
  ids.push(b.point(bottom,up.clone().negate(),mat,.15,0,.66,anchor,level,birth,anchor))
  for(let i=0;i<4;i++){
    const j=(i+1)%4
    b.triangle(ids[0],ids[j+1],ids[i+1],level)
    b.triangle(ids[5],ids[i+1],ids[j+1],level)
  }
}

function flaxHead(b,center,level,birth,anchor,size,materials,rng,h){
  const {vec,direction,across,pi}=h
  const phase=rng()*TAU
  const up=direction(phase).multiplyScalar(.20+.29*rng())
  up.y=1
  up.normalize()
  const x=across(direction(phase)),y=vec().crossVectors(up,x),petalRadius=.0248*size
  for(let i=0;i<5;i++){
    const a=phase+i*TAU/5+(rng()-.5)*.11
    const d=x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y,Math.sin(a)).addScaledVector(up,.16).normalize()
    b.petal(center,d,up,petalRadius*(.94+.12*rng()),materials.petals[i%2],
      level,birth,anchor,true)
  }
  b.heart(center,x,y,up,.0056*size,materials.center,level,birth,anchor)
  roundPod(b,center,.0108*size,materials.pod,level,birth+.08,anchor,h,phase+pi*.1)
}

function flax(b,rng,h,variant){
  const {vec,direction,step,paint,leaf}=h
  const stem=paint(0x5f8051,0x977448,.26)
  const blade=paint(0x668759,0x9b7745,.79,leaf)
  const pod=paint(0x799751,0x79502c,.35,4)
  const petals=[
    paint(0x648bf1,0xb7a6ce,.88,3),
    paint(0x8ebafe,0xd0bad5,.93,3)
  ]
  const center=paint(0xf0ebd7,0xd8c58f,.72,3)
  const root=vec(0,-.01,0),form=variant%3,heading=rng()*TAU
  const lean=(rng()-.5)*.042,sideLean=(rng()-.5)*.03
  const d=direction(heading)
  const at=t=>step(root,d,lean*t+sideLean*Math.sin(Math.PI*t),.82*t)
  const foot=at(0),middle=at(.46),top=at(1)
  b.stalk([foot,middle,top],[.0047,.0030,.00165],stem,0,3,-.08,foot,foot)

  const leaves=[.51,.71]
  for(let i=0;i<leaves.length;i++){
    const t=leaves[i],p=at(t),az=heading+(i%2?Math.PI:0)+.72+(rng()-.5)*.34
    b.blade(p,az,.118+.018*rng(),.025+.021*rng(),.028,.0185+.002*rng(),blade,
      0,2,.07+i*.15,false,(rng()-.5)*.32,false)
  }

  // The first blue flower and round capsule occupy exactly the same head.
  // CropMaterial uses their shared anchor to trade petals for the ripe pod.
  flaxHead(b,top,0,.43,top,1,{petals,center,pod},rng,h)

  // Two lateral heads widen the middle prefix without hiding the fine main
  // stems. Each attached flower and capsule keeps its own shared head point.
  for(let i=0;i<2;i++){
    const t=.72+.108*i,p=at(t),az=heading+(i===0?-1:1)*(.85+.12*rng())
    const lateral=direction(az),tip=step(p,lateral,.085+.025*rng(),.096+.038*rng())
    b.stalk([p,tip],[.0021,.00095],stem,1,3,.24+i*.04,p,p)
    const leafBase=p.clone().lerp(tip,.47)
    for(let s=0;s<2;s++){
      const a=az+(s?Math.PI:-Math.PI*.42)+(rng()-.5)*.18
      b.blade(leafBase,a,.098+.018*rng(),.014+.022*rng(),.022,.016,blade,1,3,
        .18+i*.06,false,(rng()-.5)*.28,false)
    }
    flaxHead(b,tip,1,.40+i*.035,tip,.84,{petals,center,pod},rng,h)
  }

  // Mature plants add four fine upper shoots, small leaves and additional
  // shared blossom/capsule heads. The narrow, sparse flax habit stays clear.
  for(let i=0;i<4;i++){
    const t=.51+i*.098,p=at(t),az=heading+i*2.39996+(form-1)*.11+(rng()-.5)*.28
    const lateral=direction(az),tip=step(p,lateral,.095+.04*rng(),.082+.055*rng())
    b.stalk([p,tip],[.0018,.00072],stem,2,3,.32+i*.035,p,p)
    const leafBase=p.clone().lerp(tip,.48)
    for(const s of [-1,1]){
      const a=az+s*(.94+.15*rng())
      b.blade(leafBase,a,.097+.016*rng(),.018+.018*rng(),.025,.016,blade,2,4,
        .22+i*.035,true,(rng()-.5)*.28,false)
    }
    flaxHead(b,tip,2,.48+i*.025,tip,.72,{petals,center,pod},rng,h)
  }
}

function angularSeed(b,center,r,mat,level,birth,anchor,h,phase=0){
  const {vec,direction}=h
  const up=vec(0,1,0),side=direction(phase),front=vec().crossVectors(up,side).normalize()
  const top=center.clone().addScaledVector(up,r*1.12)
  const bottom=center.clone().addScaledVector(up,-r*.88)
  const ids=[b.point(top,up,mat,.9,0,1.12,anchor,level,birth,anchor)]
  for(let i=0;i<3;i++){
    const a=phase+i*TAU/3,radial=side.clone().multiplyScalar(Math.cos(a))
      .addScaledVector(front,Math.sin(a))
    ids.push(b.point(center.clone().addScaledVector(radial,r).addScaledVector(up,-r*.02),
      radial.clone().multiplyScalar(.88).addScaledVector(up,.24).normalize(),mat,.53+i*.06,
      Math.cos(a),.9,anchor,level,birth,anchor))
  }
  ids.push(b.point(bottom,up.clone().negate(),mat,.1,0,.62,anchor,level,birth,anchor))
  for(let i=0;i<3;i++){
    const j=(i+1)%3
    b.triangle(ids[0],ids[j+1],ids[i+1],level)
    b.triangle(ids[4],ids[i+1],ids[j+1],level)
  }
}

function buckHead(b,center,level,birth,anchor,size,materials,rng,h){
  const {vec,direction,across}=h
  const phase=rng()*TAU
  // A spray of pale cups carried by one red branchlet. The four facets
  // of each small floret stand in for its petals at field distance.
  for(let i=0;i<5;i++){
    const a=phase+i*2.39996323
    const d=direction(a)
    const radius=(.0162+.003*rng())*size
    const p=center.clone().addScaledVector(d,radius*(i===0?.08:.87+.38*(i%2)))
    p.y+=radius*(i===0?1.64:.21+.63*(i%2))
    const n=d.clone().multiplyScalar(.34+.68*(i%2))
    n.y=.94;n.normalize()
    const x=across(d),y=vec().crossVectors(n,x)
    const sides=level===2?6:4,mat=materials.petals[i%2]
    const k=b.point(p,n,materials.center,0,0,.7,center,level,birth,anchor)
    for(let v=0;v<sides;v++){
      const angle=TAU*v/sides+phase
      const ray=x.clone().multiplyScalar(Math.cos(angle)).addScaledVector(y,Math.sin(angle))
      const q=p.clone().addScaledVector(ray,radius).addScaledVector(n,radius*(.44+.18*(v%2)))
      b.point(q,n.clone().addScaledVector(ray,-.33).normalize(),mat,1,0,.91+.11*(v%2),center,level,birth,anchor)
    }
    b.fan(k,sides,level)
  }
  angularSeed(b,center,.0072*size,materials.seed,level,birth+.07,anchor,h,phase)
}

// A broad cordate-triangular leaf. The basal notch and shoulders are built
// into a small folded strip; no alpha texture or noisy serration is needed.
function buckLeaf(b,base,azimuth,span,rise,width,mat,level,segments,birth,h,fold=true){
  const {vec,direction,across,step,pi}=h
  const d=direction(azimuth),n=across(d),stride=fold?3:2
  const smooth=(a,b,t)=>{const u=Math.max(0,Math.min(1,(t-a)/(b-a)));return u*u*(3-2*u)}
  for(let j=0;j<=segments;j++){
    const t=j/segments
    const profile=t<.30?.12+.88*Math.sin(t/.30*pi*.5):
      .025+.975*Math.pow(Math.max(0,1-(t-.30)/.70),1.22)
    const breadth=width*profile
    const p=step(base,d,span*(.58*t+.42*t*t),rise*t+.036*Math.sin(pi*t),.005*Math.sin(pi*t*1.2))
    const dx=span*(.58+.84*t),dy=rise+.036*pi*Math.cos(pi*t)
    const up=vec(-dy*d.x,dx,-dy*d.z).normalize()
    const edge=n.clone().multiplyScalar(.97).addScaledVector(up,.16).normalize()
    const face=up.clone().multiplyScalar(.97).addScaledVector(n,-.16).normalize()
    const first=b.point(p.clone().addScaledVector(edge,-breadth*.5),face.clone().addScaledVector(edge,-.22).normalize(),
      mat,t,-1,.78,base,level,birth,base)
    if(stride===3){
      const notch=(1-smooth(0,.24,t))*.20
      const center=p.clone().addScaledVector(face,-breadth*notch)
      b.point(center,face,mat,t,0,1.12,base,level,birth,base)
      b.point(p.clone().addScaledVector(edge,breadth*.5),face.clone().addScaledVector(edge,.22).normalize(),
        mat,t,1,.78,base,level,birth,base)
    }else{
      b.point(p.clone().addScaledVector(edge,breadth*.5),face.clone().addScaledVector(edge,.22).normalize(),
        mat,t,1,.78,base,level,birth,base)
    }
    if(j)b.strip(first,stride,level)
  }
}

function buckwheat(b,rng,h,variant){
  const {vec,direction,step,paint,leaf}=h
  const stem=paint(0x806344,0x915a40,.28)
  const leafMat=paint(0x62883b,0x8e7441,.84,leaf)
  const petals=[paint(0xf2eee4,0xe9d2c7,.92,3),paint(0xeedfd6,0xe3c4ba,.88,3)]
  const center=paint(0xe5d0c3,0xc4a08c,.66,3)
  const seed=paint(0x93603b,0x57351f,.28,4)
  const root=vec(0,-.012,0),form=variant%3,heading=rng()*TAU
  const lean=(rng()-.5)*.085,sideLean=(rng()-.5)*.05
  const d=direction(heading)
  const at=t=>step(root,d,lean*t+sideLean*Math.sin(Math.PI*t),1.02*t)
  const foot=at(0),middle=at(.47),top=at(1)
  b.stalk([foot,middle,top],[.0072,.0048,.0022],stem,0,3,-.08,foot,foot)

  const farLeaves=[.56,.79]
  for(let i=0;i<farLeaves.length;i++){
    const p=at(farLeaves[i]),az=heading+(i?Math.PI:0)+.82+(rng()-.5)*.25
    buckLeaf(b,p,az,.177+.012*rng(),.033+.022*rng(),.115+.012*rng(),leafMat,0,3,
      .07+i*.13,h,false)
  }

  buckHead(b,top,0,.42,top,1,{petals,center,seed},rng,h)
  const farBranch=at(.80),farDirection=direction(heading+1.12)
  const farTip=step(farBranch,farDirection,.112,.105)
  b.thread(farBranch,farTip,.00185,heading+1.12,stem,0,.31,.34,farBranch,farBranch)
  buckHead(b,farTip,0,.48,farTip,.88,{petals,center,seed},rng,h)

  for(let i=0;i<2;i++){
    const t=.67+.14*i,p=at(t),az=heading+(i===0?-1:1)*(.82+.22*rng()),axis=direction(az)
    const tip=step(p,axis,.14+.025*rng(),.12+.05*rng())
    b.stalk([p,tip],[.0034,.0014],stem,1,3,.22+i*.04,p,p)
    for(let s=0;s<2;s++){
      const a=az+(s?Math.PI:-Math.PI*.42)+(rng()-.5)*.2
      buckLeaf(b,p,a,.164+.023*rng(),.032+.018*rng(),.111+.014*rng(),leafMat,1,2,
        .18+i*.055,h,false)
    }
    buckHead(b,tip,1,.40+i*.035,tip,.91,{petals,center,seed},rng,h)
  }

  // The mature panicle opens into loose branchlets. Small paired leaves and
  // spaced blooms keep the seed crop airy instead of becoming a white cloud.
  for(let i=0;i<4;i++){
    const t=.46+i*.107,p=at(t),az=heading+i*1.91+(form-1)*.17+(rng()-.5)*.24
    const axis=direction(az),tip=step(p,axis,.12+.04*rng(),.11+.045*rng())
    b.stalk([p,tip],[.0029,.00105],stem,2,3,.28+i*.025,p,p)
    const mid=p.clone().lerp(tip,.56)
    for(const s of [-1,1]){
      const a=az+s*(.86+.18*rng())
      buckLeaf(b,mid,a,.138+.025*rng(),.025+.025*rng(),.098+.012*rng(),leafMat,2,4,
        .20+i*.04,h,false)
    }
    buckHead(b,tip,2,.46+i*.025,tip,.86,{petals,center,seed},rng,h)
    const second=step(mid,direction(az+(rng()-.5)*1.0),.052+.02*rng(),.036+.035*rng())
    b.thread(mid,second,.002,az+1.57,stem,2,.34,.69,tip,tip)
    buckHead(b,second,2,.49+i*.025,second,.65,{petals,center,seed},rng,h)
  }
  // Close-only folds sharpen the basal notch and raise the midrib on the two
  // largest leaves without adding a field of tiny veins.
  for(let i=0;i<2;i++){
    const p=at(.20+i*.22),az=heading+i*Math.PI+.72
    buckLeaf(b,p,az,.18,.04,.128,leafMat,2,5,.075+i*.09,h,true)
  }
}

export function bloomCropShape(kind,b,rng,helpers,variant=0){
  if(kind==='flax')flax(b,rng,helpers,variant)
  else if(kind==='buckwheat')buckwheat(b,rng,helpers,variant)
  else throw new RangeError(`Unknown flowering crop: ${kind}`)
}

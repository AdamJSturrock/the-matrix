// Root crops use the same point-and-organ contract as field plants. Each
// level adds a few authored organs to the rooted silhouette without changing it.
// Wide heart-shaped leaves need most of their width near the shoulder.
// The outer rows remain intact when extra foliage emerges in the near field.
function broadLeaf(b,h,base,angle,length,rise,bow,width,mat,level,birth,curl,beet=false){
  const {vec,direction,across,step,pi}=h
  const forward=direction(angle),right=across(forward)
  const segments=beet?[5,7,10][level]:[2,3,5][level]
  const count=level===0||!beet&&level===1?2:3
  const ribs=beet?1:.45
  for(let i=0;i<=segments;i++){
    const t=i/segments,s=Math.sin(pi*t)
    const phase=t*3.1+angle
    const widthCurve=beet&&level===0?
      [.094,.46,.91,1,.76,.14][i]:
      (.08+.94*Math.pow(Math.max(0,s),.56))*(1+.18*t)
    const w=width*.5*(beet&&level>0?
      .07+.95*Math.max(0,Math.sin(t*pi-.32*s))**.61:widthCurve)
    const p=step(base,forward,length*(.63*t+.37*t*t),rise*t+bow*s,curl*length*.17*t*s)
    const dy=rise+bow*pi*Math.cos(pi*t),dx=length*(.63+.74*t)
    const up=vec(-dy*forward.x,dx,-dy*forward.z).normalize()
    const roll=curl*Math.sin(phase)+.10*t
    const lateral=right.clone().multiplyScalar(Math.cos(roll)).addScaledVector(up,Math.sin(roll))
    const face=up.multiplyScalar(Math.cos(roll)).addScaledVector(right,-Math.sin(roll))
    let start
    for(let k=0;k<count;k++){
      const side=2*k/(count-1)-1
      const wave=ribs*Math.sin(t*16+1.6*side+angle*3)*s
      const lip=beet?.11*Math.abs(side)+.16*wave:-.17*Math.abs(side)+.09*wave
      const q=p.clone().addScaledVector(lateral,w*side*(1+.096*wave)).addScaledVector(face,w*lip)
      const normal=face.clone().addScaledVector(lateral,side*(beet?-.24:.34)-.19*wave).normalize()
      const light=(beet?.81:.86)+.21*t+.105*(1-Math.abs(side))+.067*wave
      const j=b.point(q,normal,mat,t,side,light,base,level,birth)
      if(!k)start=j
    }
    if(i)b.strip(start,count,level)
  }
}

function potato(b,rng,h,variant){
  const {vec,direction,across,step,paint,leaf,grain,flower,pod,turn}=h
  const palettes=[
    {flower:0xf0ebdc,flowerRipe:0xc9bca9},
    {flower:0xd9c8ea,flowerRipe:0x9e8eaa},
    {flower:0xf2e5d7,flowerRipe:0xc9a883}
  ]
  const colors=palettes[((variant%3)+3)%3]
  const stem=paint(0x4a7940,0x927947,.43)
  const leafMat=paint(0x548643,0x96814b,.82,leaf)
  const leafLight=paint(0x77a24c,0xb09a5a,.76,leaf)
  const bloomMat=paint(colors.flower,colors.flowerRipe,.91,flower)
  const bloomLight=paint(variant===1?0xf0e3fa:0xffffff,colors.flowerRipe,.9,flower)
  const anther=paint(0xe8c24d,0xb48036,.27,flower)
  const crownMat=paint(0x788b4d,0x887249,.36,grain)
  const berryMat=paint(0x80a34b,0x72583b,.22,pod)
  const root=vec(0,0,0),stems=[],leaves=[],heads=[]
  const angles=[]
  for(let i=0;i<4;i++)angles.push(i*turn/4+.13*Math.sin(i*2.4)+(rng()-.5)*.12)

  function makeStem(i,level){
    const angle=angles[i],d=direction(angle),offset=.014+.01*(i%3),height=[.604,.626,.586,.572][i]
    const knee=step(root,d,offset+.028,.24+.018*(i%2))
    const tip=step(root,d,offset+.058+.012*(i%2),height)
    b.stalk([root,knee,tip],[.0075,.0051,.0027],stem,level,3,.015,root,root)
    const item={i,angle,d,root,knee,tip,level,height}
    item.at=t=>t<.42?root.clone().lerp(knee,t/.42):knee.clone().lerp(tip,(t-.42)/.58)
    stems.push(item)
    return item
  }
  function leafBase(spec){return spec.stem.at(spec.t)}
  function makeCompoundLeaf(spec,level){
    const parent=leafBase(spec),angle=spec.angle,d=direction(angle)
    const start=parent
    const span=.21+.031*(spec.id%3),rise=.038+.021*(spec.id%2)
    const end=step(start,d,span,rise)
    const birth=.025+.075*spec.t
    b.thread(start,end,.0055,angle+Math.PI*.5,leafMat,level,birth,.24,parent,parent)
    const at=t=>step(start,d,span*t,rise*t)
    function leaflet(t,side,terminal,detailLevel){
      const p=at(t),azimuth=terminal?angle:angle+side*(.91+.06*Math.sin(spec.id+t*4))
      const size=terminal?.135:.116+.019*t
      const width=terminal?.114:.092+.023*t
      const lean=terminal?-.026:.012+.016*t
      broadLeaf(b,h,p,azimuth,size,lean,.028+.013*rng(),width,spec.id%3===0?leafLight:leafMat,
        detailLevel,birth,(rng()-.5)*.51)
    }
    for(const side of [-1,1])leaflet(.53,side,false,level)
    leaflet(.94,0,true,level)
    const meta={...spec,base:start,angle,span,rise,birth,at,leaflet,level}
    leaves.push(meta)
    return meta
  }
  function bloom(center,angle,radius,level,birth,anchor,detail){
    const n=vec(Math.cos(angle)*.50,.86,Math.sin(angle)*.50).normalize()
    const u=across(direction(angle)),v=vec().crossVectors(n,u).normalize()
    const radial=a=>u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v,Math.sin(a))
    const head={center,angle,radius,n,u,v,radial,birth,anchor,level}
    for(let i=0;i<5;i++){
      const a=i*turn/5+.14*(variant%2),dir=radial(a)
      b.petal(center,dir,n,radius*(.94+.08*Math.sin(i*2.1)),i%2?bloomMat:bloomLight,
        level,birth,anchor,level<2)
      if(detail===2){
        const inner=center.clone().addScaledVector(n,.005)
        b.petal(inner,dir,n,radius*.43,i%2?bloomLight:bloomMat,2,birth,anchor,false)
      }
    }
    const gold=center.clone().addScaledVector(n,.004)
    const core=b.point(gold,n,anther,.76,0,1.28,center,level,birth,anchor)
    for(let i=0;i<5;i++){
      const a=i*turn/5+.37,tip=gold.clone().addScaledVector(radial(a),radius*.255).addScaledVector(n,.002)
      b.point(tip,n.clone().addScaledVector(radial(a),.34).normalize(),anther,.88,0,1.11,center,level,birth,anchor)
    }
    b.fan(core,5,level)
    b.heart(center.clone().addScaledVector(n,-.003),u,v,n,radius*.22,crownMat,level,birth,anchor)
    heads.push(head)
    return head
  }
  function addBerry(head,index,level){
    const a=head.angle+(index%2?1:-1)*(.46+.12*index),d=direction(a)
    const center=head.center.clone().addScaledVector(d,.014+.005*(index%2)).addScaledVector(head.n,-.012)
    b.thread(head.center,center,.0026,a+.76,stem,level,head.birth,.48,head.center,head.anchor)
    const path=[center.clone().addScaledVector(head.n,-.007),center,center.clone().addScaledVector(head.n,.007)]
    b.stalk(path,[.0015,.0063,.0015],berryMat,level,4,head.birth,center,head.anchor)
  }

  // Two arching stems and four compound leaves carry the distant silhouette.
  makeStem(0,0);makeStem(1,0)
  const specs=[
    {id:0,stem:stems[0],t:.55,angle:angles[0]+Math.PI*1.04},
    {id:1,stem:stems[0],t:.86,angle:angles[0]-Math.PI*.13},
    {id:2,stem:stems[1],t:.82,angle:angles[1]+.04},
    {id:6,stem:stems[1],t:.66,angle:angles[1]+Math.PI*.94}
  ]
  for(const spec of specs)makeCompoundLeaf(spec,0)
  const farCenter=step(stems[0].tip,direction(stems[0].angle+.28),.018,.006)
  b.thread(stems[0].tip,farCenter,.004,angles[0]+1.85,stem,0,.22,.71)
  bloom(farCenter,stems[0].angle+.42,.030,0,.41,farCenter,0)

  // Middle detail fills the compound blades and opens two flowering heads.
  const third=makeStem(2,1)
  for(const leafMeta of leaves.filter(item=>item.level===0)){
    for(const t of [.22,.77])for(const side of [-1,1])leafMeta.leaflet(t,side,false,1)
  }
  for(const [id,stemIndex,t,delta] of [[3,2,.76,-.64],[4,1,.40,1.08],[7,2,.49,2.32]]){
    makeCompoundLeaf({id,stem:stemIndex===2?third:stems[stemIndex],t,angle:angles[stemIndex]+delta},1)
  }
  const middleCenters=[
    step(stems[0].at(.82),direction(stems[0].angle+1.63),.025,.006),
    step(third.tip,direction(third.angle-1.42),.023,.008)
  ]
  for(let i=0;i<middleCenters.length;i++){
    const support=i?third.tip:stems[0].at(.82)
    b.thread(support,middleCenters[i],.004,angles[i]+.37,stem,1,.24,.77)
    bloom(middleCenters[i],stems[i===0?0:2].angle+(i?-.95:1.04),.028,1,.44+.07*i,middleCenters[i],1)
  }
  for(const head of heads)addBerry(head,0,1)

  // Close plants expose the remaining leaflet pairs, pollen cups and a second
  // small berry on each inflorescence. Fruit shares its flower's attachment.
  for(const leafMeta of leaves)if(leafMeta.level===1){
    for(const t of [.21,.78])for(const side of [-1,1])leafMeta.leaflet(t,side,false,2)
  }
  const fourth=makeStem(3,2)
  makeCompoundLeaf({id:5,stem:fourth,t:.51,angle:angles[3]+Math.PI*.66},2)
  makeCompoundLeaf({id:8,stem:fourth,t:.84,angle:angles[3]+.36},2)
  makeCompoundLeaf({id:9,stem:third,t:.88,angle:angles[2]+.63},2)
  for(const head of heads){
    for(let i=0;i<5;i++){
      const a=i*turn/5+.2,dir=head.radial(a)
      b.petal(head.center.clone().addScaledVector(head.n,.009),dir,head.n,
        head.radius*.56,i%2?bloomLight:bloomMat,2,head.birth,head.anchor,false)
    }
    const gold=head.center.clone().addScaledVector(head.n,.012)
    const core=b.point(gold,head.n,anther,.92,0,1.25,head.center,2,head.birth,head.anchor)
    for(let i=0;i<5;i++){
      const tip=gold.clone().addScaledVector(head.radial(i*turn/5),head.radius*.22)
      b.point(tip,head.n.clone().addScaledVector(head.radial(i*turn/5),.3).normalize(),
        anther,.96,0,1.18,head.center,2,head.birth,head.anchor)
    }
    b.fan(core,5,2)
    addBerry(head,1,2)
  }
}

function beet(b,rng,h,variant){
  const {vec,direction,across,step,paint,leaf,grain,turn,pi}=h
  const stem=paint(0x6c8246,0xa18a58,.32)
  const foliage=[
    paint(0x4b793d,0x9a8b5a,.78,leaf),
    paint(0x5b8948,0xb0a16c,.76,leaf),
    paint(0x416d39,0x8e8558,.82,leaf)
  ]
  const neck=paint(0x9aa56a,0xa48d68,.34,grain)
  const root=vec(0,-.008,0)
  const rotation=.23+variant*.19+(rng()-.5)*.26
  // Five broad spoon-like outside leaves close the row. Inner leaves
  // gradually stand more upright, with scalloped lips and a pale midrib.
  b.stalk([root,vec(0,.043,0)],[.044,.026],neck,0,5,.01)
  for(let i=0;i<14;i++){
    const level=i<5?0:i<9?1:2
    const a=rotation+i*2.39996323+.3*(rng()-.5),d=direction(a)
    const t=i===3?1:(i%4)*.23
    const base=level===0?vec(0,.041,0):step(root,d,.016+rng()*.022,.051+.027*rng())
    const arch=.147-.049*t+.036*rng()
    const rise=.07+.331*t
    const size=.337-.19*t+(rng()-.5)*.054
    const width=.238-.077*t+.028*rng()
    const birth=.01+.018*i
    if(level>0)b.stalk([root,base],[.008,.005],stem,level,3,birth)
    broadLeaf(b,h,base,a,size,rise,arch,width,foliage[i%3],level,birth,(rng()-.5)*.64,true)
  }
}

export function rootCropShape(kind,b,rng,helpers,variant=0){
  if(kind==='potato')return potato(b,rng,helpers,variant)
  if(kind==='beet')return beet(b,rng,helpers,variant)
  throw new RangeError(`Unknown root crop: ${kind}`)
}

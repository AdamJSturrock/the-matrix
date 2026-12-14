// Authored courtyard perennials. Each LOD is an additive prefix: the far tier
// keeps the plant's defining silhouette, then flower structure and finishing
// folds arrive as the camera gets closer.

const pi=Math.PI

function hollyhock(b,rng,h,variant){
  const {vec,direction,across,step,paint,leaf,grain,flower,pod,turn}=h
  const palettes=[
    {petal:0xd95d75,light:0xf18a9a,ripe:0xb84d66,throat:0x592c43,heart:0x7d394d},
    {petal:0xe9c99a,light:0xf8e5c4,ripe:0xd69c72,throat:0x744337,heart:0xa45b3c},
    {petal:0x7d344d,light:0xa4485e,ripe:0x56273e,throat:0x361a32,heart:0x51243c}
  ]
  const colors=palettes[((variant%3)+3)%3]
  const stem=paint(0x557c3e,0x927c43,.46)
  const leafMat=paint(0x548549,0x9b8050,.82,leaf)
  const leafLight=paint(0x699653,0xb3935b,.78,leaf)
  const calyx=paint(0x3e713e,0x867646,.72,leaf)
  const petalMats=[paint(colors.petal,colors.ripe,.94,flower),paint(colors.light,colors.ripe,.91,flower)]
  const throat=paint(colors.throat,colors.heart,.25,flower)
  const filament=paint(0xffe6ad,0xe5bd81,.38,flower)
  const pollen=[paint(0xffc355,0xd78e33,.32,flower),paint(0xffde81,0xdca344,.32,flower)]
  const bud=paint(0x739448,0x9b7541,.45,grain)
  const podMat=paint(0x81914b,0x8c6240,.24,pod)
  const root=vec(0,0,0),heading=direction(.24+(rng()-.5)*.24)
  const stemAt=t=>step(root,heading,.048*t+.012*Math.sin(t*pi),1.78*t,.012*Math.sin(t*pi*1.4))
  const path=[0,.25,.53,.78,1].map(stemAt)
  b.stalk(path,[.0105,.0085,.0067,.0049,.0028],stem,0,3,-.08,root,root)

  // A low, broad fan of palmate leaves gives the tall raceme a planted base.
  const leafBases=[.055,.115,.20,.285,.37,.45]
  const leafAngles=[]
  for(let i=0;i<6;i++){
    const t=leafBases[i],base=stemAt(t)
    const angle=i*turn/6+.19*Math.sin(i*2.7)+(rng()-.5)*.22
    leafAngles.push(angle)
    const size=.96+.12*rng(),level=i<4?0:i===4?1:2
    b.blade(base,angle,(.36+.02*Math.sin(i*1.7))*size,-.012+.022*(i%3),.105+.018*(i%2),
      .19+.015*(i%3),i%3===0?leafLight:leafMat,level,level===0?3:7,.035+.052*i,true,
      (rng()-.5)*.34,true)
  }
  // The youngest crown leaves fill in only at the two closer prefixes.
  for(let i=0;i<2;i++){
    const angle=leafAngles[i]+pi+.34+(rng()-.5)*.3
    b.blade(stemAt(.48+.035*i),angle,.215,-.012,.12,.105,leafLight,2,8,.35+.06*i,true,(rng()-.5)*.28,true)
  }

  function faceFor(angle){
    return vec(Math.cos(angle)*.82,.48,Math.sin(angle)*.82).normalize()
  }
  function flowerHead(node,angle,center,radius,level,birth,anchor){
    const n=faceFor(angle),u=across(direction(angle)),v=vec().crossVectors(n,u).normalize()
    const radial=a=>u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v,Math.sin(a))
    const offset=(rng()-.5)*.18
    const count=5
    for(let i=0;i<count;i++){
      const a=i*turn/count+offset,dir=radial(a)
      const scale=radius*(.91+.14*rng())
      b.petal(center,dir,n,scale,petalMats[(i+level)%2],level,birth,anchor,true)
    }
    b.heart(center.clone().addScaledVector(n,.018),u,v,n,radius*.51,throat,level,birth,anchor)
    return {node,angle,center,radius,n,u,v,radial,anchor,birth}
  }
  function ruffledPetal(center,d,n,r,mat,level,birth,anchor,phase){
    const edge=vec().crossVectors(n,d).normalize()
    const origin=center.clone().addScaledVector(n,Math.min(.004,r*.045))
    const first=b.point(origin,n,mat,0,0,1.08,center,level,birth,anchor)
    const rows=[]
    for(let row=0;row<3;row++){
      const t=[.34,.61,1][row],width=[.44,.82,1][row],ids=[]
      for(let j=0;j<5;j++){
        const s=(j-2)*.5
        const rimT=[.86,.95,.98,.96,.88],rimW=[.62,.90,1,.90,.64]
        const rt=row===2?rimT[j]:t,rw=row===2?rimW[j]:width
        const wave=row===2?.021*Math.sin(j*pi+phase):.009*Math.sin(j*2.1+phase)
        const p=origin.clone().addScaledVector(d,r*rt).addScaledVector(edge,r*s*rw)
          .addScaledVector(n,r*(.045+.105*rt*rt+wave))
        const normal=n.clone().addScaledVector(edge,s*.38).addScaledVector(d,.08+.17*rt).normalize()
        ids.push(b.point(p,normal,mat,rt,s*2,.77+.26*rt+.08*Math.cos(j*pi+phase),center,level,birth,anchor))
      }
      rows.push(ids)
    }
    for(let j=0;j<4;j++)b.triangle(first,rows[0][j],rows[0][j+1],level)
    for(let row=0;row<2;row++)for(let j=0;j<4;j++){
      const a=rows[row][j],b0=rows[row+1][j],c=rows[row+1][j+1],d0=rows[row][j+1]
      b.triangle(a,b0,c,level)
      b.triangle(a,c,d0,level)
    }
  }
  function pedicel(node,angle,center,level,birth){
    const d=direction(angle),joint=step(node,d,.024,.009)
    b.stalk([node,joint,center],[.0036,.0025,.0012],stem,level,3,birth,node,node)
  }
  const headY=[1.035,1.245,1.445,1.615,1.735]
  const heads=[]
  for(let i=0;i<headY.length;i++){
    if(i%2!==0)continue
    const t=headY[i]/1.78,node=stemAt(t),angle=Math.atan2(heading.z,heading.x)+i*2.39996323+.16*Math.sin(i*2.1)
    const center=step(node,direction(angle),.047+.006*(i%2),.014)
    const radius=.094+.006*(i%3)+.008*(rng()-.5)
    const birth=.19+.055*i
    pedicel(node,angle,center,0,birth)
    heads.push(flowerHead(node,angle,center,radius,0,birth,center))
  }
  // A terminal green bud closes the spire and fixes the one-stalk silhouette.
  const tip=stemAt(1),budTip=step(tip,heading,.008,.115)
  b.stalk([step(tip,heading,.004,0),budTip],[.007,.0016],bud,0,3,.16,tip,tip)
  for(let i=0;i<2;i++){
    const a=i*pi+Math.atan2(heading.z,heading.x)+pi*.5,d=direction(a)
    b.petal(tip,d,heading.clone().multiplyScalar(-1),.027,calyx,0,.12,tip,true)
  }

  // Mid LOD adds the two intervening flowers, buds and calyxes. All organs
  // on a bloom share its attachment point so age changes never split a head.
  for(const i of [1,3]){
    const t=headY[i]/1.78,node=stemAt(t),angle=Math.atan2(heading.z,heading.x)+i*2.39996323+.16*Math.sin(i*2.1)
    const center=step(node,direction(angle),.048,.014),birth=.19+.055*i
    pedicel(node,angle,center,1,birth)
    heads.push(flowerHead(node,angle,center,.095+.004*(i%2),1,birth,center))
  }
  for(const i of [0,2]){
    const node=stemAt((headY[i]+.095)/1.78),a=(i%2?pi:0)+Math.atan2(heading.z,heading.x)+.78
    const end=step(node,direction(a),.037,.048)
    b.stalk([node,step(node,direction(a),.018,.027),end],[.0028,.0068,.0012],bud,1,3,.25,node,node)
  }

  // Ruffled outer petals are a second, slightly lifted ring. They leave the
  // low-poly cup intact at distance and never sit coplanar with its silhouette.
  for(const head of heads){
    const {center,radius,n,radial,anchor,birth}=head
    for(let i=0;i<5;i++){
      const dir=radial(i*turn/5+.12),outer=center.clone().addScaledVector(n,.012)
      const mat=petalMats[(i+1)%2]
      b.petal(outer,dir,n,radius*(.88+.08*Math.sin(i*2.3)),mat,1,birth,anchor,false)
    }
    const sepNormal=n.clone().multiplyScalar(-.58).add(vec(0,.82,0)).normalize()
    const sepBase=center.clone().addScaledVector(n,-.018)
    for(let i=0;i<5;i++)b.petal(sepBase,radial(i*turn/5+.31),sepNormal,
      radius*.48,calyx,1,birth,anchor,true)
    const podCenter=center.clone().addScaledVector(n,-radius*.48)
    b.heart(podCenter,radial(.21).cross(n).normalize(),radial(.21),n,
      radius*.25,podMat,1,birth,anchor)
  }

  // Near detail adds a folded lip, a green star of sepals and the fine
  // staminal column. These all use the same bloom anchor as its cup and pod.
  for(const head of heads){
    const {center,radius,n,radial,anchor,birth}=head
    for(let i=0;i<5;i++){
      const a=i*turn/5+.12,dir=radial(a)
      const rim=center.clone().addScaledVector(n,.016+.002*(i%2))
      ruffledPetal(rim,dir,n,radius*(.91+.055*(i%3)),petalMats[i%2],2,birth,anchor,a)
      const sep=center.clone().addScaledVector(n,-.026)
      b.petal(sep,radial(a+.18),n.clone().multiplyScalar(-1),radius*.40,calyx,2,birth,anchor,true)
    }
    // A hollow column of pale filaments carries an irregular, tapered
    // collar of honey-coloured anthers. It is only built into the near tier.
    const tip=center.clone().addScaledVector(n,.078)
    const elbow=center.clone().addScaledVector(n,.051)
    b.stalk([center,elbow,tip],[.007,.0036,.0023],filament,2,6,birth,center,anchor)
    const start=rng()*turn
    for(let i=0;i<12;i++){
      const t=i/11,a=i*2.39996323+start
      const d=radial(a),v=radial(a+turn*.25)
      const r=(.0034+.00084*rng())*(1-.23*t)
      const p=elbow.clone().addScaledVector(n,.027*t).addScaledVector(d,.0056-.0031*t+.0005*rng())
      const mat=pollen[i%2]
      const point=(axis,size,light)=>b.point(p.clone().addScaledVector(axis,r*size),axis,mat,.84,0,light,center,2,birth,anchor)
      const top=point(n,1.08,1.36),base=point(n.clone().negate(),1.1,.70)
      const ring=[point(d,1,1.12),point(v,.88,.94),point(d.negate(),1,.81),point(v.negate(),.88,1.04)]
      for(let j=0;j<4;j++){
        const next=(j+1)%4
        b.triangle(top,ring[j],ring[next],2)
        b.triangle(base,ring[next],ring[j],2)
      }
    }
  }
}

function sage(b,rng,h,variant){
  const {vec,direction,step,paint,leaf,flower,pod,turn}=h
  const palettes=[
    {blue:0x5148ad,high:0x817bd5,ripe:0x55477c},
    {blue:0x7187ca,high:0xa2afe0,ripe:0x68718b},
    {blue:0x394ba8,high:0x6a78d0,ripe:0x454674}
  ]
  const colors=palettes[((variant%3)+3)%3]
  const stem=paint(0x4a793f,0x8a7544,.38)
  const leafMat=paint(0x547c48,0x938250,.76,leaf)
  const leafLight=paint(0x668b52,0xa18b55,.72,leaf)
  const calyx=paint(0x4c7045,0x756447,.58,leaf)
  const flowerMats=[paint(colors.blue,colors.ripe,.86,flower),paint(colors.high,colors.ripe,.89,flower)]
  const podMat=paint(0x71824e,0x876142,.24,pod)
  const root=vec(0,0,0),angles=[],spikes=[]
  for(let i=0;i<6;i++)angles.push(i*turn/6+.22*Math.sin(i*2.1)+(rng()-.5)*.18)

  function spike(i,level){
    const angle=angles[i],d=direction(angle),offset=.045+.025*(i%3),lean=.031+.018*(i%2)
    const knee=step(root,d,offset+lean*.42,.198+.012*(i%2))
    const bloomBase=step(root,d,offset+lean,.413+.012*(i%3))
    const tip=step(bloomBase,d,lean*.38,.66-bloomBase.y)
    b.stalk([root,knee,bloomBase],[.0062,.0041,.0026],stem,level,3,.03,root,root)
    // A slender violet rachis leaves room for the whorls to break its outline.
    b.thread(bloomBase,tip,.0035,angle,flowerMats[i%2],level,.22,.31,bloomBase,bloomBase)
    const item={i,angle,d,bloomBase,tip,level}
    spikes.push(item)
    return item
  }
  function crownLeaves(tier,ids){
    for(const id of ids){
      const angle=angles[id%6]+Math.PI+.28*Math.sin(id*1.7),d=direction(angle)
      const base=step(root,d,.045+.022*(id%3),.035+.014*(id%2))
      b.blade(base,angle,.218+.018*(id%3),-.006+.015*(id%3),.112+.015*(id%2),
        .072+.006*(id%3),id%3===0?leafLight:leafMat,tier,tier===0?4:6,.02+.12*tier,true,
        (rng()-.5)*.30,true)
    }
  }
  function at(item,t){return item.bloomBase.clone().lerp(item.tip,t)}
  function whorl(item,t,tier,base=true){
    const anchor=at(item,t),birth=.24+.27*t+.018*(item.i%3),radius=.028+.004*(item.i%2)
    const faceAt=(angle)=>vec(Math.cos(angle)*.77,.57,Math.sin(angle)*.77).normalize()
    const pair=[]
    for(let side=0;side<2;side++){
      const angle=item.angle+(side?Math.PI*.56:-Math.PI*.56),rad=direction(angle)
      const n=faceAt(angle),up=vec(0,1,0).addScaledVector(n,-n.y).normalize()
      const center=step(anchor,rad,radius*.64,.003+.003*side)
      const lower=up.clone().multiplyScalar(-1),upper=up.clone().multiplyScalar(.78).addScaledVector(n,.22).normalize()
      const mat=flowerMats[(item.i+side+tier)%2]
      if(base)b.petal(center,lower,n,radius,mat,tier,birth,anchor,true)
      if(tier===1&&base){
        const hood=center.clone().addScaledVector(n,.005).addScaledVector(up,.004)
        b.petal(hood,upper,n,radius*.58,flowerMats[(item.i+side+1)%2],tier,birth,anchor,true)
      }
      if(tier===2){
        const fold=center.clone().addScaledVector(n,.012)
        b.petal(fold,lower,n,radius*.64,mat,tier,birth,anchor,false)
        const hood=center.clone().addScaledVector(n,.010).addScaledVector(up,.014)
        b.petal(hood,upper,n,radius*.48,flowerMats[(item.i+side+1)%2],tier,birth,anchor,false)
        const sep=center.clone().addScaledVector(n,-.015)
        b.petal(sep,upper.clone().multiplyScalar(-1),n.clone().multiplyScalar(-1),
          radius*.46,calyx,tier,birth,anchor,true)
      }
      pair.push({center,n,up,anchor,birth,side,angle})
    }
    if(tier===2){
      const n=faceAt(item.angle),u=direction(item.angle+Math.PI*.5),v=vec().crossVectors(n,u).normalize()
      const center=anchor.clone().addScaledVector(n,-.008)
      b.heart(center,u,v,n,radius*.43,podMat,tier,birth,anchor)
    }
    return pair
  }

  // Three open, separately leaning axes make the far silhouette legible while
  // keeping its purple mass under a small triangle budget.
  const farSpikes=[spike(0,0),spike(2,0),spike(4,0)]
  crownLeaves(0,[0,1,2,3])
  for(const item of farSpikes)for(const t of [.34,.70])whorl(item,t,0)

  // Middle distance fills each spire with staggered flowers, then opens two
  // more axes around the center of the mound.
  const middleSpikes=farSpikes.concat([spike(1,1),spike(3,1)])
  crownLeaves(1,[4,5])
  for(const item of middleSpikes)for(const t of [.20,.49,.79])whorl(item,t,1)

  // Close detail folds the lips, adds green calyxes and developing seed cups.
  for(const item of middleSpikes)for(const t of [.20,.49,.79])whorl(item,t,2,false)
  const nearSpike=spike(5,2)
  crownLeaves(2,[6,7])
  for(const t of [.19,.39,.61,.81])whorl(nearSpike,t,2,true)

  // A few clean raised ribs keep the basal rosette from reading as flat cards.
  for(let id=0;id<6;id++){
    const angle=angles[id]+Math.PI+.28*Math.sin(id*1.7),d=direction(angle)
    const base=step(root,d,.045+.022*(id%3),.035+.014*(id%2))
    const end=step(base,d,.174,.054)
    b.thread(base,end,.0016,angle+.6,leafLight,2,.12,.35,base,base)
  }
}
export function perennialShape(kind,b,rng,helpers,variant=0){
  if(kind==='hollyhock')return hollyhock(b,rng,helpers,variant)
  if(kind==='sage')return sage(b,rng,helpers,variant)
  throw new RangeError(`Unknown perennial: ${kind}`)
}

import {MathUtils} from 'three'
import {random,finite,positive} from './seed.js'
import {plantBuilder,helpers} from './plants.js'
import {climberProfiles} from './species.js'

const {paint,vec}=helpers
const {lerp,clamp}=MathUtils
const tau=2*Math.PI
const normal=vec(0,0,1)
const cross=d=>vec(-d.y,d.x,0)
const along=(p,d,s)=>p.clone().addScaledVector(d,s)

function guideFor(kind){
  if(kind==='houseVine')return [[0,0],[-.045,.64],[.08,1.56],[.19,2.1],[.62,2.24],[2.43,2.24]]
  if(kind==='virginiaCreeper')return [[0,0],[.12,.52],[-.21,1.22],[-.17,1.68],[.24,2.38]]
  return [[0,0],[-.07,.46],[.13,1.05],[.02,1.72],[.17,2.1]]
}

// Keep the supplied corners within a short, bounded turning radius. Resample
// by distance so a long lintel and a short jamb share the same internode pitch.
export function sampleClimberPath(path,spacing=.09){
  positive(spacing,'spacing')
  if(!Array.isArray(path)||path.length<2)throw new TypeError('path needs at least two [x, y] points')
  const points=[]
  for(const p of path){
    if(!Array.isArray(p)||p.length!==2)throw new TypeError('path points must be [x, y] in wall meters')
    const v=vec(finite(p[0],'path.x'),finite(p[1],'path.y'),0)
    if(!points.length||v.distanceToSquared(points.at(-1))>1e-10)points.push(v)
  }
  if(points.length<2)throw new RangeError('path must have nonzero length')
  const line=[points[0]]
  for(let i=1;i<points.length-1;i++){
    const p=points[i],a=points[i-1].clone().sub(p),b=points[i+1].clone().sub(p)
    const r=Math.min(.23,.36*a.length(),.36*b.length())
    a.normalize();b.normalize()
    if(a.dot(b)>.9995)throw new RangeError('path may not double back at a single point')
    const left=along(p,a,r),right=along(p,b,r)
    for(let n=0;n<=6;n++){
      const t=n/6
      line.push(left.clone().lerp(p,t).lerp(p.clone().lerp(right,t),t))
    }
  }
  line.push(points.at(-1))
  const arc=[0]
  for(let i=1;i<line.length;i++)arc.push(arc.at(-1)+line[i].distanceTo(line[i-1]))
  const length=arc.at(-1),count=Math.max(2,Math.ceil(length/spacing))
  if(count>768)throw new RangeError('Split long climbing paths into shorter plants')
  const samples=[]
  for(let i=0,k=1;i<=count;i++){
    const s=i*length/count
    while(k<arc.length-1&&arc[k]<s)k++
    samples.push(line[k-1].clone().lerp(line[k],(s-arc[k-1])/(arc[k]-arc[k-1])))
  }
  samples[0].copy(points[0]);samples[count].copy(points.at(-1))
  return {length,samples}
}

// The plan is independent of the requested mesh resolution. Repeated leaf
// roots, tendrils, branch nodes and fruit remain registered across tiers.
function trainingPlan(name,profile,options){
  const grape=name==='houseVine',ivy=name==='ivy'
  const {path=guideFor(name),depthAt,allowAt}=options
  for(const [key,fn] of Object.entries({depthAt,allowAt})){
    if(fn!=null&&typeof fn!=='function')throw new TypeError(key+' must be a function')
  }
  const project=(x,y)=>depthAt?finite(depthAt(x,y),'depthAt result'):0
  const allowed=p=>(options.path!==undefined||p.y>=0)&&(!allowAt||!!allowAt(p.x,p.y))
  const spacing=positive(options.internode??profile.internode,'internode')
  const {length,samples}=sampleClimberPath(path,spacing)
  const rng=random((options.seed??0)+9139+431*(options.variant??0))
  const {leaf,fan,girth}=profile
  const branches=[],leaves=[],bunches=[],n=samples.length-1
  const main=samples.map((p,i)=>{
    const t=i/n,axis=samples[Math.min(n,i+1)].clone().sub(samples[Math.max(0,i-1)]).normalize()
    const jitter=i&&i<n?Math.sin(i*.87)*.012+(rng()-.5)*.021:0
    const base=along(p,cross(axis),jitter)
    const radius=girth*(.16+.84*(1-t)**1.43)
    base.z=project(base.x,base.y)+radius+.004+Math.sin(t*Math.PI)*.009
    return {p:base,t:.76*t,r:radius,axis}
  })
  branches.push(main)

  function bud(at,dir,ratio,rank,hang){
    const phi=Math.atan2(dir.y,dir.x)+.72*(rng()-.5)
    const size=leaf*ratio*(.8+.36*rng())
    const aim=vec(Math.cos(phi),Math.sin(phi)-.24-rng()*.46,.16+rng()*.36).normalize()
    if(hang)aim.y-=.53
    aim.normalize()
    const tip=along(at.p,aim,size*.31)
    tip.z=Math.max(project(tip.x,tip.y)+.018,tip.z+size*(.15+rng()*.42))
    const end=along(tip,aim,size*.86)
    if(!allowed(tip)||!allowed(end))return
    const tone=rng(),twist=(rng()-.5)*1.02
    leaves.push({base:at.p,tip,aim,size,twist,rank,tone,birth:Math.min(.934,at.t+.034)})
  }

  for(let i=1;i<=n;i++){
    const joint=main[i],t=i/n,side=i%2?1:-1
    const limit=grape?Math.min(.41,.94/length):.035
    if(t<limit&&n>4)continue
    const off=cross(joint.axis).multiplyScalar(side)
    if(!grape||i%2===0||n<8)bud(joint,off,.89,i,false)
    if(i===n||!grape&&i%3===0)continue
    const span=fan*(.57+.75*rng())*(.58+.42*Math.sin(Math.PI*t))
    const nodes=clamp(Math.ceil(span/(spacing*.95)),2,9)
    let dir=off.clone().multiplyScalar(.79).addScaledVector(joint.axis,.28+rng()*.65)
    dir.y+=grape?.41:.16
    dir.normalize()
    const shoot=[{...joint,r:Math.min(joint.r,girth*(grape?.31:.57))}]
    for(let j=1;j<=nodes;j++){
      const f=j/nodes
      const turn=.54*(rng()-.5)+.19*side*Math.cos(i)
      dir.applyAxisAngle(normal,turn)
      const p=along(shoot.at(-1).p,dir,span/nodes)
      if(!allowed(p))break
      p.z=project(p.x,p.y)+lerp(joint.p.z-project(joint.p.x,joint.p.y),grape?.089:.039,f)+.013*Math.sin(i+j*2)
      const node={p,t:joint.t+.115*f,r:girth*(grape?.28:.52)*(1-.76*f)}
      p.z=Math.max(p.z,project(p.x,p.y)+node.r+.004)
      shoot.push(node)
      const orientation=cross(dir).multiplyScalar((j+i)%2?1:-1).addScaledVector(dir,.52)
      bud(node,orientation,1.14-.36*f,j*3+i,false)
      if(j===nodes)bud(node,dir,.64,i+1,true)
      if(grape&&j===1&&i%3!==1&&p.y>.34){
        const top=p.clone().add(vec(.038*(rng()-.5),-.048,.067))
        const size=.79+.35*rng()
        if(allowed(top)&&allowed(top.clone().add(vec(0,-.196*size,0)))){
          bunches.push({base:p,top,size,birth:Math.min(.92,node.t+.10),spin:rng()*tau})
        }
      }
    }
    if(shoot.length>1)branches.push(shoot)
  }
  return {branches,leaves,bunches,length,project}
}

function stem(b,branch,sides,material,main){
  let x=normal.clone()
  for(let j=0;j<branch.length;j++){
    const {p,r,t}=branch[j]
    const axis=branch[Math.min(j+1,branch.length-1)].p.clone().sub(branch[Math.max(0,j-1)].p).normalize()
    if(Math.abs(x.dot(axis))>.96)x=vec(1,0,0)
    x.addScaledVector(axis,-x.dot(axis)).normalize()
    const y=vec().crossVectors(axis,x)
    let k
    for(let i=0;i<sides;i++){
      const a=i*tau/sides
      const n=x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y,Math.sin(a))
      const q=along(p,n,r*(1+.065*Math.cos(3*a+j*.2)))
      const id=b.point(q,n,material,t,Math.cos(a),.83+.14*Math.sin(a*3+1),p,0,main&&j===0?-.1:t,p)
      k??=id
    }
    if(j)for(let i=0;i<sides;i++){
      const a=k+i,c=k+(i+1)%sides
      b.triangle(a-sides,c-sides,a,0)
      b.triangle(a,c-sides,c,0)
    }
  }
}

function leafFrame(leaf){
  const {tip,aim,twist}=leaf
  const x=cross(aim).normalize().applyAxisAngle(aim,twist)
  const face=vec().crossVectors(aim,x).normalize()
  return {tip,x,face}
}

// Both sides of the sinus share a raised midrib. Smaller serrations use
// the same fold as the outline and disappear before the silhouette does.
function palmate(b,node,level,palette,grape,project){
  const {aim,size,birth}=node,{tip,x,face}=leafFrame(node)
  const outline=grape?
    [[.26,-.13],[.52,.04],[.52,.27],[.28,.29],[.615,.51],[.48,.67],[.255,.575],[.185,.826],[0,1]]:
    [[.26,-.095],[.42,.09],[.28,.23],[.55,.47],[.186,.415],[0,1]]
  const rim=level===0?(grape?[[.46,0],[.58,.46],[.25,.62],[0,1]]:[[.4,.02],[.49,.47],[.2,.43],[0,1]]):outline
  const emit=(v,t,mat,light,bias=0)=>{
    const p=tip.clone().addScaledVector(aim,t*size).addScaledVector(x,v*size)
      .addScaledVector(face,size*(.21*t*(1-t)-.19*Math.abs(v)-.067*t*t)+bias)
    p.z=Math.max(p.z,project(p.x,p.y)+.0045)
    const n=face.clone().addScaledVector(x,.52*v).addScaledVector(aim,.44*t-.16).normalize()
    return b.point(p,n,mat,t,v*1.6,light,tip,0,birth,node.base)
  }
  const center=emit(0,.35,palette.blade,1.12)
  const loop=[[0,0],...rim,...rim.slice(0,-1).reverse().map(([x,y])=>[-x,y])]
  const edge=[]
  for(let i=0;i<loop.length;i++){
    const [v,t]=loop[i],next=loop[(i+1)%loop.length]
    edge.push(emit(v,t,palette.blade,.81+.19*t))
    if(level===2&&grape&&Math.hypot(next[0]-v,next[1]-t)>.18){
      edge.push(emit(.5*(v+next[0])+.024*Math.sign(v),.5*(t+next[1])+.026,palette.blade,.95))
    }
  }
  for(let i=0;i<edge.length;i++)b.triangle(center,edge[(i+1)%edge.length],edge[i],0)
  if(level>0){
    for(const [v,t] of (level===1?[[0,1]]:grape?[[0,1],[.615,.51],[-.615,.51],[.47,.05],[-.47,.05]]:[[0,1],[.55,.47],[-.55,.47]])){
      // Match the exact triangles of the folded blade so no rib is suspended.
      const id=emit(-.012,.35,palette.vein,.96,size*.006)
      emit(.012,.35+(v===0?0:.027),palette.vein,.96,size*.006)
      emit(v,t,palette.vein,.95,size*.006)
      b.triangle(id,id+1,id+2,0)
    }
  }
}

function compound(b,node,level,palette,project){
  const {tip,x,face}=leafFrame(node)
  const {size,aim,birth}=node
  for(let i=-2;i<=2;i++){
    const shift=i*.62
    const d=aim.clone().multiplyScalar(Math.cos(shift)).addScaledVector(x,Math.sin(shift))
    const across=vec().crossVectors(face,d)
    const length=size*(1-.158*Math.abs(i))
    const steps=level===0?2:level===1?4:8
    for(let j=0;j<=steps;j++){
      const t=j/steps
      const w=.013+Math.sin(Math.PI*t**1.18)*.183*(steps===8&&j%2?.84:1)
      const cols=level?3:2
      let k
      for(let m=0;m<cols;m++){
        const s=m*2/(cols-1)-1
        const p=along(tip,d,length*t).addScaledVector(across,w*length*s)
          .addScaledVector(face,length*(.124*Math.sin(t*Math.PI)-w*Math.abs(s)*.27-.13*t*t))
        p.z=Math.max(p.z,project(p.x,p.y)+.0045)
        const n=face.clone().addScaledVector(across,.29*s).addScaledVector(d,.57*t-.18).normalize()
        const id=b.point(p,n,palette.blade,t,s,(.76+.31*t)*(s===0?1.18:.91),tip,0,birth,node.base)
        k??=id
      }
      if(j)for(let m=0;m<cols-1;m++){
        const v=k+m
        b.triangle(v-cols,v,v-cols+1,0)
        b.triangle(v,v+1,v-cols+1,0)
      }
    }
  }
}


function grapes(b,cluster,level){
  const {base,top,size,birth,spin}=cluster
  const neck=along(top,vec(0,-1,0),size*.145)
  const stem=paint(0x617b31,0x775024,.33,2)
  b.stalk([base,top,neck],[.0042,.0038,.0016],stem,0,3,birth,base)
  const violet=[paint(0x9abb45,0x37233e,.06,4),paint(0xb4be45,0x51436f,.076,4),
    paint(0x85a536,0x432440,.074,4)]
  if(!level){
    b.stalk([top,along(top,vec(0,-1,0),.052*size),neck],
      [.031,.047,.009].map(v=>v*size),violet[1],0,6,birth,base)
    return
  }
  const rings=level===2?[[7,.03],[7,.029],[6,.027],[5,.022],[4,.015],[2,.009],[1,0]]:
    [[6,.027],[5,.024],[4,.019],[2,.012],[1,0]]
  for(let j=0;j<rings.length;j++){
    const [count,r]=rings[j]
    const f=j/(rings.length-1)
    for(let i=0;i<count;i++){
      const a=i*tau/count+spin+j*2.39
      const center=top.clone().addScaledVector(vec(r*Math.cos(a),-.014-.133*f+.005*Math.cos(a*2.2),r*Math.sin(a)),size)
      const berry=violet[(i+2*j)%3],radius=(level===2?.016:.021)*size*(1+.11*Math.cos(a*6))
      const q=level===2?6:4,steps=level===2?4:2
      const emit=d=>b.point(along(center,d,radius),d,berry,f,d.x,.83+.17*d.y,base,0,birth)
      const north=emit(vec(0,1,0)),south=emit(vec(0,-1,0))
      for(let r=1;r<steps;r++){
        const lat=Math.PI*r/steps
        let first
        for(let l=0;l<q;l++){
          const lon=l*tau/q+a
          const id=emit(vec(Math.cos(lon)*Math.sin(lat),Math.cos(lat),Math.sin(lon)*Math.sin(lat)))
          first??=id
        }
        for(let l=0;l<q;l++){
          const v=first+l,w=first+(l+1)%q
          if(r===1)b.triangle(north,w,v,0)
          else {b.triangle(v-q,w-q,v,0);b.triangle(v,w-q,w,0)}
          if(r===steps-1)b.triangle(south,v,w,0)
        }
      }
    }
  }
}

export function climberShape(name,level,options){
  const profile=climberProfiles[name]
  const {branches,leaves,bunches,length,project}=trainingPlan(name,profile,options)
  const b=plantBuilder(name)
  const grape=name==='houseVine',creeper=name==='virginiaCreeper'
  const trunk=paint(grape?0x5c4231:0x685236,0x725440,.06,6)
  const stemMat=paint(creeper?0x9b4332:0x62843e,grape?0x825025:0x983722,.33,2)
  for(const [i,nodes] of branches.entries()){
    stem(b,nodes,i?[3,3,4][level]:[4,6,9][level],i?stemMat:trunk,!i)
  }
  const vein=paint(grape?0xa9bf58:0x95b177,creeper?0xe58142:0xb4a159,.46,5)
  const palettes=Array.from({length:6},(_,i)=>{
    const t=i/5,blade=paint(profile.green,profile.ripe,.76,1)
    blade.a.lerp(paint(profile.tips,0,0).a,t*t*.81)
    blade.b.multiplyScalar(.71+.46*t)
    return {blade,vein}
  })
  for(const node of leaves){
    if(level===0&&node.rank%4===0)continue
    const {base,tip,birth,size,tone}=node
    const palette=palettes[Math.min(5,Math.floor(tone*6))]
    const r=size*(grape?.018:.013)
    b.stalk([base,tip],[r,r*.71],stemMat,0,3,birth,base,base)
    if(creeper)compound(b,node,level,palette,project)
    else palmate(b,node,level,palette,grape,project)
  }
  for(const cluster of bunches)grapes(b,cluster,level)
  return {...b.finish(),pathLength:length,shootCount:branches.length,leafCount:leaves.length,bunchCount:bunches.length}
}

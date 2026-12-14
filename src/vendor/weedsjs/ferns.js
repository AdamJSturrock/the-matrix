// The two wall species root at the XY plane and open towards +Z.
const pi=Math.PI, turn=pi*2, golden=2.39996323

// Azimuth, arc length, base/tip elevations, half spread, pairs, first tier.
// The outside leaves flatten with age while new fronds rise through the crown.
const fronds=[
  [ .06,.77,1.15,-1.03,.132,9,0], [1.50,.79,1.30,-.57,.133,9,0],
  [2.91,.73,1.04,-.96,.122,8,0], [4.36,.81,1.33,-.77,.135,9,0],
  [5.66,.92,1.48, .63,.112,10,0],
  [ .75,.74,1.06,-.95,.123,12,1], [2.31,.86,1.46, .10,.126,14,1],
  [3.65,.81,1.38,-.22,.124,9,0], [5.23,.75,1.13,-1.02,.131,13,1],
  [1.28,.80,1.53, .42,.094,12,2], [3.42,.64, .99,-.75,.108,10,2],
  [4.47,.76,1.49, .19,.114,12,2],
  [6.11,.84,1.36,-.35,.122,13,2]
]

function woodFern(b,rng,h,variant){
  const {vec,direction,across,paint,leaf}=h
  const root=vec(),up=vec(0,1,0)
  const colors=[
    [0x186c3a,0x228d47,0x52ac46],
    [0x136850,0x248753,0x6bae47],
    [0x206639,0x37883a,0x6ea63d]
  ][variant]
  const greens=colors.map((c,i)=>paint(c,[0x71632d,0x8c7c34,0xaea74e][i],.79,leaf))
  const rib=paint(0x74974d,0xaa8041,.46),stipe=paint(0x436930,0x775024,.35)
  const phase=variant*golden+.24*(rng()-.5)

  function frond([angle,length,start,end,width,pairs,level]){
    const a=angle+phase+.22*(rng()-.5)
    const lengthScale=.94+.10*rng()
    const curl=.19*(rng()-.5),twist=1.09*(rng()-.5)
    const mat=greens[end<-.85?0:end<.2?1:2]
    const exposure=(end<-.85?1.33:end<.2?1.14:1)*(.89+.25*rng())
    // Integrate a turning tangent along the rachis. The last pinnae are
    // closer together, with an undivided spear continuing past the last pair.
    const bare=length<.7?.21:.175
    const nodes=[]
    let p=root,t=0
    for(let i=-1;i<=pairs;i++){
      const u=i/pairs,next=i<0?0:bare+(.94-bare)*u*(1.24-.24*u)
      const mid=(t+next)*.5
      const elevation=start+(end-start)*mid**1.36
      const forward=direction(a+curl*mid*mid)
      const tangent=forward.clone().multiplyScalar(Math.cos(elevation)).addScaledVector(up,Math.sin(elevation))
      p=p.clone().addScaledVector(tangent,length*lengthScale*(next-t))
      const side=across(forward).applyAxisAngle(tangent,twist*(next-.23)+.23*Math.sin(next*5.2+a))
      const normal=vec().crossVectors(side,tangent)
      const radius=.0062-.0051*next
      const left=p.clone().addScaledVector(side,-radius)
      const right=p.clone().addScaledVector(side,radius)
      const k=b.point(left,normal,rib,0,-1,.45+.6*next,root,level,-.2)
      b.point(right,normal,rib,0,1,.59+.6*next,root,level,-.2)
      if(nodes.length)b.strip(k,2,level)
      nodes.push({p,left,right,normal,tangent,side})
      t=next
    }
    // A round stalk remains visible from the edge of the frond.
    const stalk=nodes.slice(0,3).map(n=>n.p)
    b.stalk(stalk,[.0065,.0052,.0038],stipe,Math.max(1,level),3,-.2)
    for(let i=0;i<pairs;i++){
      const lo=nodes[i+1],hi=nodes[i+2],u=(i+.5)/pairs
      const span=1.24*width*(.47+.53*Math.sin(Math.min(1,u*3.1)*pi/2))*(1-.89*u**1.76)
      const pitch=lo.p.distanceTo(hi.p)
      for(const sign of [-1,1]){
        const edge=sign===1?'right':'left'
        const skew=sign*.071
        const base=lo[edge].clone().lerp(hi[edge],.089+skew)
        const top=lo[edge].clone().lerp(hi[edge],.9+skew)
        const joint=base.clone().lerp(top,.5)
        const reach=span*(.89+.19*rng())
        const axis=hi.side.clone().multiplyScalar(sign)
        const tangent=hi.tangent,normal=hi.normal
        const sweep=.21+.47*u+.16*rng()
        const droop=.071+.068*Math.sin(6*u)+.17*rng()
        const tip=joint.clone().addScaledVector(axis,reach)
          .addScaledVector(tangent,reach*sweep).addScaledVector(normal,-reach*droop)
        const shade=exposure*(.88+.20*u+.11*rng())
        const face=normal.clone().addScaledVector(axis,droop)
        const near=face.clone().addScaledVector(tangent,-.22).normalize()
        const far=face.clone().addScaledVector(tangent,.22).normalize()
        const l=b.point(base,near,mat,0,-1,shade*.62,joint,level,-.2,root)
        const r=b.point(top,far,mat,0,1,shade*.69,joint,level,-.2,root)
        const k=b.point(tip,face.clone().addScaledVector(axis,.23).normalize(),
          mat,1,0,shade*1.14,joint,level,-.2,root)
        if(sign>0)b.triangle(l,k,r,level)
        else b.triangle(l,r,k,level)
        // Each tooth is stitched to a long edge of the distant triangle.
        // On approach the margin unfolds from the attached basal corner.
        for(const slope of [-1,1]){
          const margin=slope<0?base:top,corner=slope<0?l:r
          const tier=level===0&&slope<0?1:2
          const anchor=level===tier?root:margin
          const point=(s,spread)=>{
            const q=margin.clone().lerp(tip,s).addScaledVector(tangent,pitch*slope*spread)
              .addScaledVector(normal,.024*reach*Math.sin(pi*s))
            const n=face.clone().addScaledVector(tangent,slope*(.13+spread))
              .addScaledVector(axis,.51*(s-.5)).normalize()
            return b.point(q,n,mat,s,slope*(1-.34*s),shade*(.78+.34*s),joint,tier,-.2,anchor)
          }
          const tooth=(x,y,z)=>{
            if(sign*slope<0)b.triangle(x,y,z,tier)
            else b.triangle(x,z,y,tier)
          }
          const valley=point(.386,.054),broad=point(.246,.242)
          tooth(corner,valley,k)
          tooth(corner,broad,valley)
          if(!level&&slope>0&&u<.79){
            const notch=point(.65,.053)
            tooth(valley,notch,k)
            tooth(valley,point(.55,.21),notch)
            tooth(notch,point(.822,.129),k)
          }else tooth(valley,point(.678,.189),k)
        }
      }
    }
    const node=nodes.at(-1),d=node.tangent
    const leading=node.p.clone().addScaledVector(d,.072*lengthScale).addScaledVector(node.normal,-.009)
    const k=b.point(leading,node.normal,mat,1,0,1.21,node.p,level,-.2,root)
    for(const s of [-1,1]){
      const q=node.p.clone().addScaledVector(node.side,.012*s).addScaledVector(d,.017)
      b.point(q,node.normal,mat,.24,s,.95,node.p,level,-.2,root)
    }
    b.point(node.p,node.normal,mat,0,0,.73,node.p,level,-.2,root)
    b.triangle(k,k+1,k+3,level)
    b.triangle(k,k+3,k+2,level)
  }
  for(const spec of fronds)frond(spec)

  // A young, unfurling blade coils in a vertical plane above its own stipe.
  const out=direction(phase+[.24,-.76,1.4][variant])
  const stand=[.64,.396,.533][variant]+.074*rng(),size=[1,.69,.89][variant]
  const lean=[.072,.157,.111][variant]
  const path=[root,vec(0,stand*.40,0).addScaledVector(out,lean*.41),
    vec(0,stand*.73,0).addScaledVector(out,lean*.85)]
  for(let i=0;i<=20;i++){
    const t=i/20,theta=t*turn*1.31,r=(.037-.031*t)*size
    path.push(vec(0,stand+r*Math.sin(theta),0).addScaledVector(out,lean+.037*size-r*Math.cos(theta)))
  }
  // Folded basal pinnae diminish as they approach the roll.
  for(let i=0;i<6;i++)for(const s of [-1,1]){
    const p=path[2].clone().lerp(path[3],.08+.149*i+.025*s)
    const w=(.051-.0065*i)*size,d=across(out).multiplyScalar(s)
    const n=out.clone().addScaledVector(d,.27).normalize()
    const k=b.point(p,n,greens[2],0,0,.62,p,2,-.2,root)
    const toe=p.clone().addScaledVector(d,w*.84).addScaledVector(up,w*.83)
    const tip=p.clone().addScaledVector(d,w).addScaledVector(up,w*1.35)
    const shoulder=p.clone().addScaledVector(d,w*.44).addScaledVector(up,w*.93)
    b.point(toe,n,greens[2],.32,-1,.87,p,2,-.2,root)
    b.point(tip,n,greens[2],.55,0,1.26,p,2,-.2,root)
    b.point(shoulder,n,greens[2],.35,1,.96,p,2,-.2,root)
    if(s<0){b.triangle(k,k+1,k+3,2);b.triangle(k+1,k+2,k+3,2)}
    else{b.triangle(k,k+3,k+1,2);b.triangle(k+1,k+3,k+2,2)}
  }
  const curl=paint([0x8db747,0x67963b,0x7da64b][variant],0xbb994a,.56)
  b.stalk(path,path.map((_,i)=>size*(.0062-.0031*i/22)),curl,2,4,-.2)
}

function wallFern(b,rng,h,variant){
  const {vec,paint,leaf}=h
  const root=vec(),crown=vec(0,0,.007)
  const stem=paint(0x30271e,0x523828,.22)
  const greens=[
    [0x1d6b49,0x38985c,0x6bbd69],
    [0x256349,0x429261,0x7cc471],
    [0x1d6850,0x388566,0x6ab67c]
  ][variant].map((c,i)=>paint(c,[0x635734,0x877b45,0xa1974e][i],.73,leaf))
  b.stalk([root,crown],[.0036,.0032],stem)
  const simple=[[0,0],[.22,-.334],[.61,-.43],[.91,-.273],[1,.03],[.84,.308],[.49,.429],[.18,.27]]
  const rounded=[[0,0],[.18,-.27],[.49,-.41],[.76,-.38],[.952,-.217],
    [1,.062],[.85,.29],[.57,.411],[.31,.385],[.16,.27]]

  function pinna(base,direction,size,level,tone){
    const edge=vec(-direction.y,direction.x,0).normalize()
      .applyAxisAngle(direction,.67*(rng()-.5))
    const face=vec().crossVectors(direction,edge)
    const width=.89+.23*rng(),light=.89+.19*rng()
    const point=(u,s,fold,shade)=>{
      const p=base.clone().addScaledVector(direction,size*u).addScaledVector(edge,size*s*width)
        .addScaledVector(face,size*fold)
      const n=face.clone().addScaledVector(direction,.51*(u-.42)).addScaledVector(edge,s*.85).normalize()
      return b.point(p,n,greens[tone],u,s*2,shade*light,base,level,-.2,crown)
    }
    const outline=level?rounded:simple
    const k=level?point(.53,0,.143,1.24):undefined
    let first
    for(const [u,s] of outline){
      const index=point(u,s,.06*Math.sin(pi*u),.58+.52*u)
      first??=index
      if(!level&&index>first+1)b.triangle(first,index-1,index,level)
    }
    if(level)b.fan(k,outline.length,level)
  }

  // The dark rachis bends up from a crevice before drooping out over the wall.
  // Place the pinnae on the actual stem segments, including along the bend.
  function frond(angle,length,arch,depth,pairs,level){
    const a=angle+.18*(rng()-.5),scale=length*(.934+.094*rng())
    const sway=.036*(rng()-.5)
    const dx=Math.cos(a)*scale,dy=Math.sin(a)*scale
    const count=4+level
    const path=Array.from({length:count+1},(_,i)=>{
      const t=i/count,bend=Math.sin(t*pi)
      return vec(dx*t+sway*bend,dy*t+arch*bend,crown.z+depth*t*(.64+.36*t))
    })
    b.stalk(path,path.map((_,i)=>.00121-.00074*i/count),stem,level)
    for(let i=0;i<pairs;i++){
      const u=i/(pairs-1),tone=u>.75?2:(u>.18?1:0)
      for(const sign of [-1,1]){
        const v=(.22+.665*u+.028*sign)*count,j=Math.floor(v)
        const p=path[j].clone().lerp(path[j+1],v-j)
        const axis=path[j+1].clone().sub(path[j])
        const theta=Math.atan2(axis.y,axis.x)+sign*(1.15+.12*rng()-.20*u)
        const d=vec(Math.cos(theta),Math.sin(theta),.05+.28*rng()).normalize()
        const size=(.021+.004*rng())*(1-.28*u)*(1-.065*level)
        pinna(p,d,size,level,tone)
      }
    }
    const end=path[count]
    pinna(end,end.clone().sub(path[count-1]).normalize(),.016,level,2)
  }
  frond(.34,.125,.027,.039,4,0)
  frond(1.37,.137,.007,.033,5,0)
  frond(2.83,.121,.023,.042,4,0)
  frond(.87,.133,.017,.053,6,1)
  frond(2.08,.134,.015,.045,6,1)
  frond(.28,.088,.015,.066,5,2)
  frond(1.76,.106,.015,.068,6,2)
  frond(2.55,.101,.017,.064,5,2)
}

// Creeping shoots carry overlapping rosettes. The lowest, spreading whorl
// keeps its full silhouette even after the inner ranks have folded away.
function stonecrop(b,rng,h,variant){
  const {vec,paint,leaf,flower,pod}=h
  const root=vec(),up=vec(0,1,0),neck=vec(0,.018,.019)
  const stem=paint(0x709541,0x96602e,.42)
  const foliage=[
    [0x548637,0x86ac37,0xbace42],
    [0x43813a,0x68a743,0xa9d552],
    [0x68852c,0x8eb23a,0xcac449]
  ][variant].map((c,i)=>paint(c,[0x916337,0xb58a34,0xd3a844][i],.44,leaf))
  const blush=paint(0xe69738,0xc04f23,.52,leaf)
  const gold=paint(0xffd21c,0xf4a621,.78,flower),lemon=paint(0xffea58,0xffcb37,.72,flower)
  const orange=paint(0xe98d0d,0xc66a1e,.43,flower),seed=paint(0x9e6831,0x93492b,.38,pod)
  const phase=variant*golden
  b.stalk([root,vec(0,0,.009),neck],[.0042,.004,.003],stem)

  function rosette(center,normal,radius,level){
    const x=vec().crossVectors(up,normal).normalize(),y=vec().crossVectors(normal,x)
    const start=phase+rng()*turn
    const outer=[[0,0],[.54,-1],[.86,-.84],[1,0],[.86,.84],[.54,1]]
    function whorl(rank,count,scale,lift){
      const tier=Math.max(level,rank)
      for(let j=0;j<count;j++){
        const a=start+rank*golden+(j+.23*rng())*turn/count
        const radial=x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y,Math.sin(a))
        const edge=vec().crossVectors(normal,radial)
        const tilt=lift+.21*rng()
        const direction=radial.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(normal,Math.sin(tilt))
        const face=vec().crossVectors(direction,edge)
        const length=radius*scale*(.91+.18*rng()),w=length*((rank?.273:.365)+.062*rng())
        const mat=foliage[rank],intensity=.86+.25*rng()
        const anchor=level===tier?neck:center
        const point=(u,s,d,shade,tint=mat)=>{
          const p=center.clone().addScaledVector(direction,length*u).addScaledVector(edge,w*s)
            .addScaledVector(face,w*d)
          const n=direction.clone().multiplyScalar(u===1?1:(u-.58)*1.59)
            .addScaledVector(edge,s).addScaledVector(face,d+.22).normalize()
          return b.point(p,n,tint,u,s,intensity*shade,center,tier,-.2,anchor)
        }
        // The shaded outside whorl uses one convex cap per leaf. The younger,
        // upturned leaves are closed around their axis, including from the side.
        if(!rank){
          const k=point(.59,0,.77,1.24,foliage[1])
          for(const [u,s] of outer)point(u,s,0,.48+.97*u,u>.75?foliage[1]:mat)
          b.fan(k,outer.length,tier)
        }else{
          const n=rank===1?4:5
          const k=point(0,0,0,.28)
          // Stagger the two rings to soften the outline at the blunt tip.
          for(const [u,r,offset] of [[.43,.88,0],[.764,.91,.5]]){
            for(let i=0;i<n;i++){
              const theta=turn*(i+offset)/n+a*1.7
              point(u,r*Math.cos(theta),r*Math.sin(theta),.4+.68*u+.16*Math.sin(theta))
            }
          }
          const end=point(1,0,0,1.27,rng()<.16?blush:foliage[2])
          for(let i=0;i<n;i++){
            const l=k+1+i,r=k+1+(i+1)%n
            b.triangle(k,r,l,tier)
            b.triangle(l,r,l+n,tier)
            b.triangle(l+n,r,r+n,tier)
            b.triangle(l+n,r+n,end,tier)
          }
        }
      }
    }
    whorl(0,5,1.04,.13)
    whorl(1,5,.89,.49)
    whorl(2,4,.79,.92)
  }

  function bloom(base,center,radius,level){
    const normal=vec(.50*(rng()-.5),.20+.51*rng(),1).normalize()
    const x=vec().crossVectors(up,normal).normalize(),y=vec().crossVectors(normal,x)
    const ray=a=>x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y,Math.sin(a))
    const spin=phase+rng()*turn
    b.stalk([base,center],[.0015,.0011],stem,level,3,-.2,base)
    for(let i=0;i<5;i++){
      const d=ray(spin+i*turn/5),edge=vec().crossVectors(normal,d)
      const reach=radius*(.89+.19*rng())
      const petal=i%2?lemon:gold
      const point=(u,s,depth,tint,shade)=>{
        const p=center.clone().addScaledVector(d,reach*u).addScaledVector(edge,reach*s)
          .addScaledVector(normal,depth*reach)
        const n=normal.clone().addScaledVector(edge,-s).addScaledVector(d,.24-.54*u).normalize()
        return b.point(p,n,tint,u,s*2,shade,center,level,.31,base)
      }
      const k=point(0,0,0,orange,.67)
      point(.42,-.215,.125,petal,1.1)
      point(1,0,.24,lemon,1.22)
      point(.45,.22,.106,petal,1.08)
      if(!level){
        b.triangle(k,k+1,k+2,level)
        b.triangle(k,k+2,k+3,level)
        continue
      }
      const ridge=point(.5,0,.035,gold,.92)
      b.triangle(k,k+1,ridge,level)
      b.triangle(k+1,k+2,ridge,level)
      b.triangle(k+2,k+3,ridge,level)
      b.triangle(k+3,k,ridge,level)
    }
    // The persistent green calyx carries petals in summer and a dry fruit
    // later on. Each phase retracts to the very same pedicel tip.
    for(const [tint,rise,birth] of [[stem,.087,-.2],[orange,.24,.31],[seed,.31,.45]]){
      const k=b.point(center.clone().addScaledVector(normal,radius*rise),normal,tint,
        .21,0,1.16,center,level,birth,base)
      for(let j=0;j<5;j++){
        const d=ray(spin+(j+.50)*turn/5)
        const q=center.clone().addScaledVector(d,radius*(tint===stem?.26:.219))
        const n=normal.clone().addScaledVector(d,.78).normalize()
        b.point(q,n,tint,.24,0,.79,center,level,birth,base)
      }
      b.fan(k,5,level)
    }
  }

  const shoots=[
    [-.048,.033,.027,.031,0],[.042,.034,.029,.034,0],[.001,.032,.042,.034,0],
    [-.021,.052,.028,.032,0],[.017,.055,.024,.030,0],
    [-.029,.024,.051,.022,1],[.032,.024,.053,.019,1],
    [.061,.053,.019,.018,2],[-.056,.053,.021,.017,2]
  ]
  const shift=.009*(rng()-.5)
  for(const [i,[x,y,z,r,level]] of shoots.entries()){
    const center=vec(x+shift+.007*(rng()-.5),y+.008*(rng()-.5),z+.006*(rng()-.5))
    const normal=vec(x*8.6,.19+.42*rng(),1).normalize()
    b.stalk([neck,center],[.0029,.002],stem,level)
    rosette(center,normal,r,level)
    if(i===3)bloom(center,center.clone().add(vec(-.006,.030,.034)),.014,0)
    if(i===1)bloom(center,center.clone().add(vec(.004,.032,.033)),.013,0)
    if(i===4)bloom(center,center.clone().add(vec(-.012,.020,.035)),.011,1)
    if(i===0)bloom(center,center.clone().add(vec(.005,.031,.034)),.010,2)
  }
}

export function fernShape(kind,b,rng,h,variant=0){
  if(kind==='woodFern')return woodFern(b,rng,h,variant)
  if(kind==='wallFern')return wallFern(b,rng,h,variant)
  if(kind==='stonecrop')return stonecrop(b,rng,h,variant)
  throw new RangeError(`Unknown fern or stonecrop: ${kind}`)
}

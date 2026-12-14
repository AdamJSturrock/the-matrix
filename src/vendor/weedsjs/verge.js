// Field-margin herbs. Each branch starts on a sampled edge of its parent.
// The growth hinge is the organ's own seat. Anchor it one node further down
// when the supporting branch and the organ fade in at the same detail tier.
const pi=Math.PI,turn=2*pi,golden=2.39996323

export function vergeShape(kind,b,rng,h,variant=0){
  const g={...b,...h,rng,variant,root:h.vec(),phase:.12+variant*.84+.48*rng()}
  if(kind==='wildCarrot'||kind==='yarrow')return lace(g,kind==='wildCarrot')
  if(kind==='chicory')return chicory(g)
  if(kind==='bugloss')return bugloss(g)
  if(kind==='mullein')return mullein(g)
  throw new RangeError(`Unknown verge plant: ${kind}`)
}

// Interpolate the actual polyline, including between the bends.
function along(path,t){
  const u=t*(path.length-1),i=Math.min(Math.floor(u),path.length-2)
  return path[i].clone().lerp(path[i+1],u-i)
}

function face(g,a,slope){
  const d=g.direction(a),x=g.across(d)
  const n=g.vec(d.x*slope,1,d.z*slope).normalize(),y=g.vec().crossVectors(n,x)
  return {n,x,y,ray:t=>x.clone().multiplyScalar(Math.cos(t)).addScaledVector(y,Math.sin(t))}
}

// The bud, the open corolla and its seed all hinge on the pedicel.
function bud(g,p,f,r,length,mat,level,birth,anchor=p){
  const {n,ray}=f
  const k=g.point(p,n.clone().negate(),mat,0,0,.58,p,level,birth,anchor)
  const top=p.clone().addScaledVector(n,length)
  g.point(top,n,mat,1,0,1.11,p,level,birth,anchor)
  for(let i=0;i<3;i++){
    const d=ray(i*turn/3),q=p.clone().addScaledVector(d,r).addScaledVector(n,length*.45)
    g.point(q,d,mat,.45,0,.88,p,level,birth,anchor)
    const a=k+2+i,b=k+2+(i+1)%3
    g.triangle(k,b,a,level)
    g.triangle(k+1,a,b,level)
  }
}

// A curved feather of pinnae. The rachis and the cut edges share one
// hinge, including for wilting, wind and the transition between tiers.
function frond(g,base,a,span,rise,breadth,level,carrot,mat){
  const {vec,direction,step,point,rng}=g
  const d=direction(a),arch=span*(.16+.1*rng()),twist=(rng()-.5)*.81
  const birth=base.y<.05?-.21:.015+base.y*.20
  const pairs=[4,5,carrot?7:6][level],segments=level?3:2
  const spine=Array.from({length:segments+1},(_,j)=>{
    const t=j/segments
    return step(base,d,span*t,rise*t+arch*Math.sin(pi*t),twist*span*.27*t*t)
  })
  const vertex=(t,s,lift,shade)=>{
    const p=along(spine,t),w=breadth*s
    const roll=twist*Math.sin(pi*t)
    p.x-=d.z*w;p.z+=d.x*w;p.y+=w*roll+breadth*lift
    const slope=(rise+arch*pi*Math.cos(pi*t))/span
    const n=vec(-d.x*slope+d.z*(roll+s*.51),1,-d.z*slope-d.x*(roll+s*.51)).normalize()
    // The shader displaces a leaf by the square of its distance along
    // the blade. Interpolate that displacement on the sampled rib.
    const u=t*segments,i=Math.floor(u),flex=Math.min(1,span*3.26)
    const bend=Math.sqrt(i*i+(u-i)*(2*i+1))*flex/segments
    return point(p,n,mat,bend,s,(.68+.46*t)*shade,base,level,birth)
  }
  for(let j=0;j<=segments;j++){
    const t=j/segments,w=(.12-.086*t)*(level?.72:1)
    const k=vertex(t,-w,0,.91)
    vertex(t,w,0,1.1)
    if(j)g.strip(k,2,level)
  }
  const cuts=level===0?[[1,.21,.17],[.15,.152,.025]]:
    level===1?[[.63,.036,.16],[1,.217,.09],[.22,.13,.04]]:
      [[.44,-.069,.074],[.79,-.025,.114],[.57,.044,.103],[1,.213,.082],[.37,.139,.064]]
  for(let j=0;j<pairs;j++)for(const s of [-1,1]){
    const t=.131+j*.69/pairs+rng()*.024
    const size=(.86+.25*rng())*(carrot?(1.05-t)**.65:.56+.28*Math.sin(t*5))
    const k=vertex(t,0,0,.82)
    for(const [w,u,lift] of cuts){
      const id=vertex(t+u*size,s*w*size,lift*size,.85+.3*w)
      if(id>k+1){
        if(s>0)g.triangle(k,id-1,id,level)
        else g.triangle(k,id,id-1,level)
      }
    }
  }
}

// In wild carrot the rays all leave one joint and form a dome. Yarrow
// branches progressively higher up the stem to make a nearly level table.
function lace(g,carrot){
  const {root,phase,rng,variant,direction,step,paint,leaf,grain,flower,pod}=g
  const stalk=paint(carrot?0x739139:0x688639,0xaf8b42,.47)
  const leaves=[paint(carrot?0x4e802e:0x49783b,0x998044,.82,leaf),
    paint(carrot?0x77a439:0x74974d,0xc0a052,.84,leaf)]
  const white=paint(carrot?0xfffdf1:variant===1?0xffe6df:0xfff7dc,0xd1ae7c,.81,flower)
  const blush=paint(carrot?0xe7eca9:0xf3cb8c,0xb28b5b,.77,flower)
  const middle=paint(carrot?0xb7bd60:0xe3aa42,0x9a6e31,.47,flower)
  const eye=paint(0x632438,0x62322c,.41,flower)
  const calyx=paint(0x92a944,0x927039,.44,grain),seed=paint(0x9b9342,0xa37a44,.36,pod)
  const d=direction(phase)
  const main=[root,step(root,d,-.018,.31),step(root,d,.019,.55),step(root,d,.04,.859+.024*rng(),-.033)]
  const stems=[]
  for(let i=0;i<3;i++){
    const angle=phase+[1.31,pi+.43,-.33][i]+(rng()-.5)*.37
    const u=direction(angle)
    let path
    if(carrot){
      const base=along(main,i===1?.37:.56)
      const reach=.185+.069*rng(),tip=step(base,u,reach,(i===1?.645:.724)+.026*rng()-base.y)
      path=i===0?main:[base,step(base,u,reach*.72,(tip.y-base.y)*.46,.017),tip]
    }else{
      const reach=[.047,.17,.163][i]*(.95+.19*rng())
      const h=[.64,.516,.554][i]+.027*rng()
      path=[root,step(root,u,reach*.48,h*.49,.015),step(root,u,reach,h)]
    }
    const r=carrot?(i?.0049:.008):.0053
    g.stalk(path,path.map((p,j)=>r*(1-.55*j/(path.length-1))),stalk)
    stems.push({path,angle})
  }

  function head(path,a,r,big){
    const f=face(g,a,carrot?.19+.18*rng():.09+.13*rng())
    const joint=path.at(-1),node=carrot?joint:along(path,.85)
    const ring=big?10:7
    const total=ring+(big?5:1)
    for(let i=0;i<total;i++){
      const center=i===total-1,inner=i>=ring
      const angle=i*turn/(inner?4:ring)+a+(rng()-.5)*.16
      const distance=center?0:(inner?.345:.73)*(.91+.15*rng())
      const level=center||!inner&&i%2===0?0:1
      const size=r*(big?(level?.295:.372):(level?.358:.421))*(.926+.177*rng())
      const origin=carrot?node:center?joint:along(path,.82+.119*rng())
      const ray=f.ray(angle)
      const tip=joint.clone().addScaledVector(ray,r*distance)
        .addScaledVector(f.n,r*(carrot?.792-.58*distance*distance:.19-.23*distance*distance)+(rng()-.5)*.017)
      const normal=f.n.clone().addScaledVector(ray,distance*(carrot?.85:.22)).normalize()
      const x=g.vec().crossVectors(normal,ray).normalize(),y=g.vec().crossVectors(normal,x)
      const radial=t=>x.clone().multiplyScalar(Math.cos(t)).addScaledVector(y,Math.sin(t))
      const anchor=level?origin:tip,birth=.35+.05*rng()+(big?.025:0)
      const axis=Math.atan2(tip.z-origin.z,tip.x-origin.x)+pi/2
      g.thread(origin,tip,big?.0042:.0035,axis,stalk,level,.10,.46,origin,origin)
      // A low bed carries a pinwheel of small domed florets. The inner
      // vertex of every floret is exactly on the same living ray.
      const k=g.point(tip,normal,blush,0,0,.75,tip,level,birth,anchor)
      for(let j=0;j<5;j++){
        const d=radial(turn*j/5+angle)
        const q=tip.clone().addScaledVector(d,size*(.85+.22*rng()))
          .addScaledVector(normal,size*(.024+.104*rng()))
        const n=normal.clone().addScaledVector(d,.57).normalize()
        g.point(q,n,white,1,j%2?1:-1,.86+.18*rng(),tip,level,birth,anchor)
      }
      g.fan(k,5,level)
      const count=big?5:4
      for(let j=0;j<count;j++){
        const theta=angle+j*turn/count,u=radial(theta)
        const radius=size*(.481+.094*rng())
        const base=tip.clone().addScaledVector(u,radius)
        const peak=base.clone().addScaledVector(normal,radius*(.73+.24*rng()))
        const l=g.point(peak,normal,j%3===0?blush:white,.11,0,1.1,tip,2,birth)
        for(let m=0;m<5;m++){
          const v=radial(theta+pi+m*turn/5)
          const p=m===0?tip:base.clone().addScaledVector(v,radius*(.88+.20*rng()))
            .addScaledVector(normal,radius*(.29+.21*rng()))
          const n=normal.clone().addScaledVector(v,.71).normalize()
          g.point(p,n,white,1,m%2?-1:1,1.04,tip,2,birth)
        }
        g.fan(l,5,2)
      }
      const frame={n:normal,ray:radial}
      if(center||!inner&&i%3===0)bud(g,tip,frame,size*.24,size*.28,calyx,1,.30,anchor)
      if(center||!carrot&&level===0)bud(g,tip,frame,size*.24,size*.39,carrot?eye:middle,2,birth)
      bud(g,tip,frame,size*.67,size*.79,seed,2,.55)
    }
    for(let j=0;j<(carrot?5:2);j++){
      const angle=a+j*golden
      g.blade(node,angle,r*(carrot?.51:.34),-r*.27,r*.12,r*.108,leaves[j%2],2,2,.14)
    }
  }

  for(const [i,{path,angle}] of stems.entries()){
    head(path,angle,(carrot?[.139,.093,.104]:[.104,.094,.084])[i],i===0)
    const count=carrot?(i?3:6):(i?4:5)
    for(let j=0;j<count;j++){
      const q=j/count,base=along(path,.145+.706*q)
      const level=j===0?0:j%2?1:2
      const span=(carrot?(i?.149:.243):.156)*(1-.48*q)*(.9+.2*rng())
      frond(g,base,angle+j*golden+.29,span,span*(.071+.39*rng()),span*(carrot?.32:.228),
        level,carrot,leaves[(i+j)%2])
    }
  }
  for(let j=0;j<6;j++){
    const span=(carrot?.259:.201)*(.84+.25*rng())
    frond(g,root,phase+j*golden,span,span*(.21+.53*rng()),span*(carrot?.33:.20),
      j<2?0:j===3?1:2,carrot,leaves[j%2])
  }
}

// Chicory opens along the elbows of a branching, almost leafless upper stem.
// Every ray has a narrow violet throat and a lobed, sky-blue end.
function chicory(g){
  const {root,phase,rng,variant,direction,step,paint,leaf,grain,flower,pod}=g
  const stalk=paint(0x608241,0x927c49,.45)
  const greens=[paint(0x467539,0x978043,.78,leaf),paint(0x6a963a,0xb99d50,.83,leaf)]
  const sky=paint([0x64b5ff,0x8acbff,0x789aff][variant],0x8e88bc,.82,flower)
  const blue=paint([0x4288ff,0x629eff,0x5577f5][variant],0x7867a9,.84,flower)
  const ink=paint(0x383091,0x594479,.52,flower),style=paint(0xcfdfff,0xc0ad99,.48,flower)
  const cup=paint(0x5c8839,0x947b35,.57,grain),seed=paint(0x8e934a,0x9e7235,.31,pod)
  const a=phase-.15,d=direction(a)
  const main=[root,step(root,d,-.026,.321),step(root,d,.037,.532,-.022),
    step(root,d,.018,.699,.012),step(root,d,.082,.85,.047),step(root,d,.063,.982+.021*rng(),.077)]
  g.stalk(main,[.0089,.0076,.0062,.0052,.0042,.0033],stalk)
  const paths=[main]
  for(let i=0;i<3;i++){
    const angle=a+[3.11,.07,-1.96][i]+(rng()-.5)*.49
    const base=along(main,[.17,.23,.46][i]),u=direction(angle)
    const length=[.276,.263,.173][i]*(.88+.20*rng()),height=[.831,.694,.895][i]+.043*rng()-base.y
    const path=[base,step(base,u,length*.53,height*.34,-.03),
      step(base,u,length*.64,height*.75,.007),step(base,u,length,height,.02)]
    g.stalk(path,[.0059,.0046,.0036,.0027],stalk)
    paths.push(path)
  }

  function bloom(node,a,r,start){
    const f=face(g,a,(start?1.52:.92)+rng()*1.16),{n,ray}=f
    const p=node.clone().addScaledVector(n,r*.71)
    g.thread(node,p,r*.131,a+pi/2,stalk,0,.098,2.1,node)
    bud(g,node,f,r*.223,r*.81,cup,2,.105)
    const birth=.36+.085*rng()
    bud(g,p,f,r*.264,r*.49,seed,2,.56)
    const layers=[
      [[.84,-.36],[.84,.36]],
      [[1,-.221],[.86,0],[1.01,.231]],
      [[.971,-.173],[1.14,-.143],[1.01,-.065],[1.17,0],[.975,.066],[1.117,.143],[.981,.18]]
    ]
    for(let j=0;j<3;j++){
      const level=Math.max(start,j)
      for(let i=0;i<8;i++){
        const angle=i*turn/8+j*.397+(rng()-.5)*.081
        const d=ray(angle),side=ray(angle+pi/2),rad=r*(.9+.154*rng())
        const lift=.11+j*.061+rng()*.171
        const k=g.point(p,n,ink,0,0,.61,p,level,birth)
        for(const [t,s] of layers[j]){
          const q=p.clone().addScaledVector(d,rad*t).addScaledVector(side,rad*s)
            .addScaledVector(n,rad*(lift*t+.37*s*s))
          const normal=n.clone().addScaledVector(d,-lift*.41).addScaledVector(side,-s*.95).normalize()
          const l=g.point(q,normal,(i+j)%3?sky:blue,Math.min(t,1),s*2.5,1.03+.20*s,p,level,birth)
          if(l>k+1)g.triangle(k,l-1,l,level)
        }
      }
    }
    const level=Math.max(start,1)
    g.heart(p,f.x,f.y,n,r*.86,ink,level,birth,p)
    for(let j=0;j<10;j++){
      const angle=j*turn/10,rad=ray(angle)
      const tip=p.clone().addScaledVector(rad,r*(.11+.132*rng())).addScaledVector(n,r*(.35+.091*rng()))
      const edge=ray(angle+pi/2)
      const k=g.point(p,n,blue,.11,0,.52,p,2,birth)
      for(const s of [-1,1])g.point(tip.clone().addScaledVector(edge,r*.031*s),n,style,1,s,1,p,2,birth)
      g.triangle(k,k+1,k+2,2)
    }
  }

  for(const [i,path] of paths.entries()){
    const angle=a+[1.18,2.52,.46,-1.86][i]
    bloom(path.at(-1),angle,.068-.0033*i,0)
    bloom(path.at(-2),angle+1.23*i+.47,.058-.003*i,i<2?0:1)
    if(i===0||i===2)bloom(path.at(-3),angle+1.72,.046,2)
    for(let j=1;j<path.length;j++){
      const p=path[j].clone().lerp(path[j-1],j===1?.06:.22),u=angle+j*golden,size=.185-.124*p.y
      const level=j===1?0:j===2?1:2
      g.blade(p,u,size,.035,.034,size*.33,greens[j%2],level,level?4:2,.04+.15*p.y,
        level===2,.41*(rng()-.5),j===1)
      if(j>1)bud(g,p,face(g,u,1.26),.0095,.041,cup,2,.18)
    }
  }
  for(let i=0;i<4;i++){
    const p=along(main,.047+i*.042)
    g.blade(p,phase+i*golden+.61,.213-.026*i,.061,.071,.056,greens[i%2],
      i===1?0:i%2?1:2,i===1?4:7,.021,i%2===0,.29,true)
  }
  for(let i=0;i<12;i++){
    const level=i<4?0:i<8?1:2,a=phase+i*golden
    const length=(.31-i*.009)*(.88+.21*rng())
    g.blade(root,a,length,.027+.01*i,.059+.045*rng(),length*.29,greens[i%2],
      level,level===0?5:level===1?7:9,-.21,level===2,(rng()-.5)*.84,true)
  }
}

// A scorpioid tip bends out of each blue spike. Older, open tubes sit
// lower down, paired with shorter neighbours and rose-coloured buds.
function bugloss(g){
  const {root,phase,rng,variant,direction,step,paint,leaf,grain,flower,pod}=g
  const stalk=paint(0x6d7350,0x92703f,.42),calyx=paint(0x73925d,0x9c7d52,.59,grain)
  const greens=[paint(0x417449,0x90723f,.78,leaf),paint(0x6a935f,0xae9158,.79,leaf)]
  const ink=paint(0x251479,0x68479f,.54,flower),anther=paint(0xfca6b7,0xb37468,.48,flower)
  const blue=paint([0x354fff,0x4d53f5,0x2946e9][variant],0x725491,.82,flower)
  const azure=paint(0x638dff,0xa284c8,.83,flower),violet=paint(0x8637c6,0x9d6994,.79,flower)
  const pink=paint(0xf365a2,0xa16077,.78,flower),seed=paint(0x799147,0x8c6339,.31,pod)
  function trumpet(p,a,len,birth,level,young){
    const f=face(g,a,young?.72:1.04+1.5*rng()),{n,ray}=f
    const radius=len*(young?.281:.49)
    const rim=young?pink:rng()>.57?azure:blue
    const body=young?violet:ink
    const k=g.point(p,n,body,0,0,.54,p,level,birth)
    for(let i=0;i<5;i++){
      const d=ray(i*turn/5),edge=p.clone().addScaledVector(n,len*(.91+.119*d.y))
        .addScaledVector(d,radius*.92)
      const normal=d.clone().addScaledVector(n,-.21).normalize()
      g.point(edge,normal,rim,1,i%2?1:-1,1.14,p,level,birth)
      g.triangle(k,k+1+(i+1)%5,k+1+i,level)
    }
    // Each petal grows all the way from the throat. The tube stays
    // rooted while the brighter, reflexed lobes appear over its rim.
    for(let j=0;j<5;j++){
      const detail=level===0&&j%2===0?1:2
      const k=g.point(p,n,body,0,0,.53,p,detail,birth)
      for(const s of [-1,0,1]){
        const d=ray((j+.5+s*.46)*turn/5)
        const q=p.clone().addScaledVector(n,len*(1.1-.134*s*s+.131*d.y))
          .addScaledVector(d,radius*(1.16-s*s*.34))
        const face=n.clone().addScaledVector(d,-.45).normalize()
        g.point(q,face,young?pink:!s?azure:rim,1,s,1.15,p,detail,birth)
      }
      g.triangle(k,k+1,k+2,detail)
      g.triangle(k,k+2,k+3,detail)
      if(!young&&j<2){
        const d=ray((j+.5)*turn/5)
        const q=p.clone().addScaledVector(n,len*(1.38+.10*j)).addScaledVector(d,radius*.58)
        const side=ray(j*turn/5+pi/2)
        const l=g.point(p,n,ink,.12,0,.79,p,2,birth)
        for(const s of [-1,1])g.point(q.clone().addScaledVector(side,s*radius*.061),n,anther,1,s,1.14,p,2,birth)
        g.triangle(l,l+1,l+2,2)
      }
    }
    if(level<2){
      bud(g,p,f,radius*.69,len*.46,calyx,2,.14)
      bud(g,p,f,radius*.81,len*.76,seed,2,.58)
    }
  }
  for(let i=0;i<3;i++){
    const a=phase+[1.44,2.95,-.22][i]+(rng()-.5)*.24,d=direction(a)
    const reach=[.064,.19,.218][i]+.04*rng(),h=[.815,.661,.574][i]+.028*rng()
    const base=step(root,d,.02*i,.018*i)
    const path=[root,step(base,d,reach*.74,h*.422,-.025),step(root,d,reach*.95,h*.849,-.006),
      step(root,d,reach+.061,h,.065)]
    g.stalk(path,[.0077,.0068,.0048,.0028],stalk)
    const count=12-i*2
    for(let j=0;j<count;j++){
      const t=(j+.37)/count,angle=a+j*golden+(rng()-.5)*.41
      const p=along(path,.349+.654*t)
      const size=(.065-.004*i)*(1-.32*t*t)*(.89+.18*rng())
      const young=j>=count-2,level=j%3===1?1:0
      trumpet(p,angle,size,.29+.154*t,level,young)
      trumpet(p,angle+1.92,size*(.74+.19*rng()),.325+.15*t,j%3===0?1:2,young||j%4===2)
      const len=size*(1.39-.81*t)
      g.blade(p,angle-.61,len,len*.59,.012,len*.27,
        greens[j%3===0?1:0],j===0?0:j%4===1?1:2,2,.11+.13*t,false,.27)
    }
    for(let j=0;j<4;j++){
      const p=along(path,.091+.058*j),angle=a+j*golden+.94
      const level=j===1?0:j===3?1:2
      g.blade(p,angle,.181-.019*j,.018+j*.017,.057,.044-.004*j,greens[j%2],
        level,level?4:2,.035+.037*j,level>0,rng()-.5)
    }
  }
  for(let j=0;j<12;j++){
    const level=j<5?0:j<9?1:2
    const length=.273+.045*rng()-.006*j
    g.blade(root,phase+j*golden,length,.026+.116*rng(),.053+.04*rng(),length*.247,greens[j%2],
      level,level?5:3,-.21,level>0,(rng()-.5)*.81)
  }
}

// Felted, spoon-shaped leaves clasp a stout stem. Their breadth and
// angle diminish up the stalk until a narrow, budded raceme takes over.
function mullein(g){
  const {root,phase,rng,variant,direction,step,paint,leaf,grain,flower,pod}=g
  const stalk=paint(0x809952,0xa18b47,.51)
  const greens=[paint(0x799456,0x958045,.75,leaf),paint(0x95ab73,0xb8a36a,.72,leaf),
    paint(0xadc18d,0xc0ad76,.65,leaf)]
  const down=paint(0x99a442,0x99713e,.42,grain),cap=paint(0xc8bf53,0xa48d47,.41,grain)
  const yellow=paint(0xffcb14,0xd39827,.81,flower),light=paint(0xffe751,0xeab148,.84,flower)
  const amber=paint(0xe57c07,0xad6e24,.43,flower),seed=paint(0x8c893c,0x845d29,.35,pod)
  const axis=direction(phase),lean=[.041,.086,-.072][variant]
  const at=t=>step(root,axis,lean*t*t,1.605*t,.036*Math.sin(t*pi))
  const stem=[root,at(.26),at(.52)],spike=[stem[2],at(.57),at(.81),at(.96),at(1)]
  g.stalk(stem,[.026,.018,.014],stalk,0,4)
  g.stalk(spike,[.015,.032,.031,.023,.004],down,0,4)

  function velvet(p,a,l,rise,arch,w,level,tone){
    const d=direction(a),edge=g.across(d),twist=(rng()-.5)*.8
    const stations=level?[[0,.079],[.147,.34],[.32,.63],[.49,.89],[.62,1],
      [.76,.958],[.871,.74],[.958,.4],[1,.047]]:[[0,.09],[.35,.67],[.68,1],[.89,.71],[1,.052]]
    const grid=level===2?[-1,0,1]:[-1,1]
    for(const [t,breadth] of stations){
      const theta=t*pi,sweep=l*(.68*t+.32*t*t),slope=(rise+arch*pi*Math.cos(theta))/(l*(.68+.64*t))
      const q=step(p,d,sweep,t*rise+arch*Math.sin(theta),twist*l*t*t*.37)
      const normal=g.vec(-d.x*slope,1,-d.z*slope).normalize()
      let k
      for(const s of grid){
        const roll=twist*Math.sin(theta)+s*(.22+.104*Math.sin(13*t+a))
        const v=q.clone().addScaledVector(edge,w*breadth*s).addScaledVector(normal,w*breadth*s*roll)
        const n=normal.clone().addScaledVector(edge,-roll-.18*s).normalize()
        const id=g.point(v,n,s===0?greens[2]:greens[tone],p.y<.085?t*.49:t,s,(.54+.49*t)*(s===0?1.18:1),
          p,level,p.y*.19-.21)
        k??=id
      }
      if(t)g.strip(k,grid.length,level)
    }
  }
  for(let i=0;i<15;i++){
    const t=i/15,level=i<5?0:i%3===0?1:2
    const p=along(stem,.006+t*.261),a=phase+i*golden+(rng()-.5)*.29
    velvet(p,a,(.482-.204*t)*(.871+.203*rng()),.046+.202*t,.11+.053*rng(),.115-.027*t,
      level,i%2)
  }
  for(let i=0;i<13;i++){
    const t=i/13,p=along(stem,.29+t*.71),a=phase+i*golden+1.52
    velvet(p,a,.322-.243*t,.118+.039*rng(),.083-.039*t,.094-.065*t,
      i%3===1?0:i%3===2?1:2,i%2)
  }

  for(let i=0;i<50;i++){
    const t=(i+.41)/50
    const a=phase+i*golden+(rng()-.5)*.49,f=face(g,a,1.66+2.09*rng())
    const {n,ray}=f,level=i%2===0&&i%10?0:i%2===0||i%5===1?1:2
    // Seat the corolla at the surface of the spike so the calyx cannot
    // obscure the flower's throat as it opens.
    const y=.534+t*.426
    const pos=y<.57?(y-.52)/.05: y<.81?1+(y-.57)/.24:2+(y-.81)/.15
    const p=along(spike,pos*.25).addScaledVector(direction(a),.0135+.0045*Math.min(1,t*8)-.003*t**4)
    const size=(.037+.007*rng())*(1-.38*t**3),birth=.23+.22*t
    const k=g.point(p,n,amber,0,0,.81,p,level,birth)
    const count=[5,10,20][level]
    const outline=[[.66,.91],[1.04,1.03],[1.13,.91],[1.01,.99]]
    for(let j=0;j<count;j++){
      const d=ray((j+.11)*turn/count)
      const [radius,depth]=level?outline[j*20/count%4]:[1.13,.92]
      const v=p.clone().addScaledVector(n,size*(depth+.11*rng()))
        .addScaledVector(d,radius*size*(.92+.19*rng()))
      const face=n.clone().addScaledVector(d,-.36).normalize()
      g.point(v,face,(i+j)%3?yellow:light,1,j%2?-1:1,1.15,p,level,birth)
    }
    g.fan(k,count,level)
    if(level===0)for(let j=0;j<5;j++){
      const d=ray((j+.61)*turn/5),side=ray((j+.61)*turn/5+pi/2)
      const q=p.clone().addScaledVector(d,size*1.09).addScaledVector(n,size*1.09)
      const l=g.point(p,n,amber,0,0,.75,p,2,birth)
      for(const s of [-1,1])g.point(q.clone().addScaledVector(side,s*size*.29),n,
        j%2?light:yellow,1,s,1.17,p,2,birth)
      g.triangle(l,l+1,l+2,2)
    }
    bud(g,p,f,size*.23,size*.81,amber,2,birth)
    if(level!==2)bud(g,p,f,size*.56,size*.98,seed,2,.53)
  }
  for(let j=0;j<31;j++){
    const t=(j+.37)/31,p=along(spike,.068+t*.922),a=phase+j*golden+2.4
    const r=(.052+.008*rng())*(1-.66*t**5)
    bud(g,p,face(g,a,1.06),r*.255,r,t>.61?cap:down,j%3?2:1,.17)
  }
}

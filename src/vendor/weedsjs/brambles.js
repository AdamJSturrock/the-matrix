// Blackberry and stinging nettle share the crop mesh builder, but keep
// separate growth habits: blackberry canes bow from a crown while nettle
// stems rise almost vertically with opposite leaf pairs.

const TAU=Math.PI*2

function blackberry(b,rng,h,variant){
  const {vec,direction,step,paint,leaf,flower,pod}=h
  const cane=paint(0x4c6037,0x665036,.28)
  const caneLight=paint(0x647941,0x735436,.31)
  const foliage=[
    paint(0x566e39,0x73713c,.87,leaf),
    paint(0x637b42,0x7d7740,.89,leaf),
    paint(0x4e6636,0x6f6f3a,.84,leaf)
  ]
  const petal=paint(0xf1eddd,0xfff8e9,.96,flower)
  const center=paint(0xd7b16e,0xc09853,.62,flower)
  const berry=paint(0xd23a30,0x251331,.18,pod)
  const berryLight=paint(0xea4b3b,0x41172d,.19,pod)
  const blush=paint(0xec7247,0x9e2735,.25,pod)
  const thorn=paint(0x58683a,0x5c4c30,.22)
  const base=vec(0,-.013,0)
  const form=variant%3
  const reachScale=form===1?1.04:form===2?.95:1
  const crownLift=form===1?.98:form===2?1.02:1
  const azimuth=(rng()-.5)*.24
  const canes=[]
  const leafNodes=[]
  const crownNodes=[]
  const archNodes=[]
  const count=4
  const cubic=(a,c1,c2,d,t)=>{
    const u=1-t
    return u*u*u*a+3*u*u*t*c1+3*u*t*t*c2+t*t*t*d
  }

  // Four broad, bowed primocanes rise from the same crown, crest, and then
  // travel out and down. Sampling one smooth cubic keeps the cane itself
  // readable instead of joining an upright stalk to a single falling arm.
  for(let i=0;i<count;i++){
    const a=azimuth+i*TAU/count+(rng()-.5)*.36
    const d=direction(a),side=vec(-d.z,0,d.x)
    const reach=reachScale*(.50+.065*rng())
    const lateral=(rng()-.5)*.09
    const root=base.clone().addScaledVector(d,(rng()-.5)*.043)
      .addScaledVector(side,(rng()-.5)*.044)
    const startLift=.68+.12*rng(),bowLift=1.90+.10*rng(),tipHeight=.10+.14*rng()
    const innerReach=reach*(.15+.09*rng()),outerReach=reach*(.72+.12*rng())
    const path=Array.from({length:5},(_,j)=>{
      const t=j/4
      return step(root,d,cubic(0,innerReach,outerReach,reach,t),
        cubic(0,startLift*crownLift,bowLift*crownLift,tipHeight,t),lateral*Math.sin(Math.PI*t))
    })
    const radii=[.0122,.0092,.0063,.0040,.0021]
    b.stalk(path,radii,i%3===0?caneLight:cane,0,3,-.08,root,root)
    canes.push({path,root,a,d,reach})
    leafNodes.push({p:path[3],a,root,level:0,birth:.035+i*.013,down:true})
    if(i===0)crownNodes.push({p:path[2],a,root,level:0,birth:.07,down:true})
    if(i<2)archNodes.push({p:path[4],a,root,level:1,birth:.18+i*.016,down:true})
  }

  function leafFan(node,level,mode=0,birth=.09){
    const a=node.a,root=node.root
    const angles=[a+.04,a+1.00,a-1.02]
    const spans=[.225,.178,.174]
    const rises=node.down?[-.035,-.018,-.024]:[.075,.118,.10]
    if(mode===0){
      for(let i=0;i<3;i++){
        const az=angles[i]+(rng()-.5)*.18
        const color=(i+Math.round(a*2)+variant)%foliage.length
        b.blade(node.p,az,spans[i]*(.94+.12*rng()),rises[i]+(rng()-.5)*.045,
          (node.down?.057:.075)+.014*rng(),.073+.009*rng(),foliage[(color+foliage.length)%foliage.length],
          level,level===0?4:level===1?3:5,birth+i*.006,level>1,(rng()-.5)*.40,true)
      }
    }
    if(mode===1){
      // The paired lateral leaflets reveal the familiar palmate leaflet fan
      // as the camera approaches, all hinged at the same petiole node.
      for(const sign of [-1,1]){
        const az=a+sign*1.83+(rng()-.5)*.12
        const rise=node.down?-.024+.018*rng():.055+.065*rng()
        const arch=node.down?.046:.064
        b.blade(node.p,az,.144+.025*rng(),rise,arch,.060,
          foliage[(iColor(node,sign,variant))%foliage.length],level,
          mode===2?5:level===0?3:level===1?4:5,birth+.01,level>1,(rng()-.5)*.32,true)
      }
    }
    if(mode===2){
      // Tiny basal leaflets fill the center of the compound leaf without
      // adding a layer of scattered noise to the far silhouette.
      for(const sign of [-1,1]){
        const az=a+sign*2.47+(rng()-.5)*.15
        b.blade(node.p,az,.105+.018*rng(),.027,.043,.043,foliage[(variant+sign+3)%3],
          level,5,birth+.022,true,(rng()-.5)*.2,true)
      }
    }
  }

  // Keep the broad central leaflet and two side leaflets in the first
  // silhouette; the paired outer leaflets belong to the mid prefix.
  for(const node of leafNodes)leafFan(node,0,0,node.birth)
  for(const node of leafNodes)leafFan(node,0,1,node.birth+.008)
  for(const node of crownNodes)leafFan(node,0,0,node.birth)

  function clusterStem(from,to,level,birth,anchor){
    b.thread(from,to,.0032,Math.atan2(to.z-from.z,to.x-from.x)+Math.PI*.5,cane,
      level,birth,.48,anchor,anchor)
  }
  function blossom(at,level,birth,anchor,scale=1){
    const up=vec(0,1,0),x=direction(.22+rng()*TAU),y=direction(Math.atan2(x.z,x.x)+Math.PI*.5)
    const r=.024*scale
    for(let i=0;i<5;i++){
      const a=i*TAU/5+(rng()-.5)*.13
      const d=direction(a).addScaledVector(up,.17).normalize()
      b.petal(at,d,up,r*(.91+.16*rng()),petal,level,birth,anchor,true)
    }
    b.heart(at,x,y,up,.0083*scale,center,level,birth,anchor)
    if(level===2){
      const stamen=paint(0xd8bc79,0xb39352,.56,flower)
      for(let i=0;i<3;i++){
        const a=i*TAU/3+.21,axis=direction(a)
        const tip=at.clone().addScaledVector(axis,.009).addScaledVector(up,.010)
        b.thread(at,tip,.00135,a,stamen,level,birth,.28,anchor,anchor)
      }
    }
  }
  function bulb(at,r,level,birth,anchor,mat,around=TAU*.5){
    // A compact, rounded octahedral berry stays legible at field distance.
    // Near-only drupelets add blackberry texture to this same fruit anchor.
    const up=vec(0,1,0),side=vec(1,0,0),front=vec(0,0,1)
    const top=at.clone().addScaledVector(up,r*.78)
    const bottom=at.clone().addScaledVector(up,-r*.80)
    const ring=[],sides=5
    for(let i=0;i<sides;i++){
      const a=around+i*TAU/sides
      const radial=side.clone().multiplyScalar(Math.cos(a)).addScaledVector(front,Math.sin(a))
      ring.push(at.clone().addScaledVector(radial,r*.74).addScaledVector(up,r*.02))
    }
    const topIndex=b.point(top,up,mat,.84,0,1.12,at,level,birth,anchor)
    const ringStart=[]
    for(let i=0;i<sides;i++){
      const a=around+i*TAU/sides,radial=side.clone().multiplyScalar(Math.cos(a))
        .addScaledVector(front,Math.sin(a))
      const normal=radial.clone().multiplyScalar(.91).addScaledVector(up,.18).normalize()
      ringStart.push(b.point(ring[i],normal,mat,.54+i*.045,Math.cos(a),.90,at,level,birth,anchor))
    }
    const bottomIndex=b.point(bottom,up.clone().negate(),mat,.16,0,.68,at,level,birth,anchor)
    for(let i=0;i<sides;i++){
      const j=(i+1)%sides
      b.triangle(topIndex,ringStart[j],ringStart[i],level)
      b.triangle(bottomIndex,ringStart[i],ringStart[j],level)
    }
  }
  function fruitCluster(at,level,birth,anchor,count=4,detail=false,includeStem=true){
    // Closely set ovoid berries share a short pedicel and anchor.
    const stemEnd=includeStem?at.clone().add(vec(.009,-.035,.004)):at
    if(includeStem)clusterStem(at,stemEnd,level,birth,anchor)
    const offsets=detail?[[-.014,-.021,.001],[.016,-.024,.004],[.002,-.009,-.020],[-.005,-.047,-.013]]:
      [[-.014,.004,0],[.014,.004,.002],[0,.015,-.009],[-.006,-.013,-.012],[.009,-.013,.009],[0,-.014,.012]]
    const colors=[berry,berryLight,blush,berry,berryLight,berry]
    for(let i=0;i<count;i++){
      const [x,y,z]=offsets[i]
      const c=stemEnd.clone().add(vec(x,y,z))
      const radius=(detail?.0169:.0144)*(.91+.15*rng())
      if(detail){
        b.stalk([stemEnd,c],[.0016,.001],cane,1,3,.42,stemEnd,stemEnd)
        const cap=c.clone().add(vec(0,radius*.92,0))
        for(let l=0;l<5;l++){
          const a=TAU*l/5+.16*i
          b.blade(cap,a,radius*.82,-radius*.24,radius*.19,.007,foliage[l%3],2,2,.41,false,.06)
        }
      }else b.thread(stemEnd,c,.00155,Math.atan2(c.z-stemEnd.z,c.x-stemEnd.x)+Math.PI*.5,cane,
        level,birth,.48,anchor,anchor)
      bulb(c,radius,level,birth,anchor,colors[i],rng()*TAU)
      if(detail){
        // Only the primary, exposed truss carries individually lit drupelets.
        // A staggered spiral hugs the core. Collapse towards its centre with
        // ripening and range, so no individual bead floats outside the fruit.
        for(let j=0;j<20;j++){
          const a=j*2.39996323+i*.51,v=(j+.5)/10-1
          const radial=direction(a)
          const pos=c.clone().addScaledVector(radial,radius*.65*Math.sqrt(1-v*v))
            .add(vec(0,v*radius*.84,0))
          const shade=j%5===1&&i!==2?berryLight:colors[i]
          drupelet(pos,radius*(.335+(j%3)*.026),birth,c,shade,a)
        }
      }
    }
  }
  // Rounded shoulders and a sunken seam between drupelets. This fourth
  // index range is submitted only near an actual ripening cane.
  function drupelet(at,r,birth,root,mat,phase){
    const sample=(n,light)=>{
      const p=at.clone().addScaledVector(n,r)
      return b.point(p,n,mat,.47+.19*n.y,0,light,root,3,birth,root)
    }
    const a=sample(vec(0,1,0),1.24),b0=sample(vec(0,-1,0),.55)
    for(let i=0;i<6;i++){
      const n=direction(phase+TAU*i/6).multiplyScalar(.8660254)
      n.y=.5
      sample(n,1.10)
      const m=direction(phase+TAU*(i+.5)/6).multiplyScalar(.8660254)
      m.y=-.5
      sample(m,.76)
    }
    for(let i=0;i<6;i++){
      const k=a+2+i*2,l=a+2+((i+1)%6)*2
      b.triangle(a,l,k,3)
      b.triangle(k,l,k+1,3)
      b.triangle(l,l+1,k+1,3)
      b.triangle(b0,k+1,l+1,3)
    }
  }

  function inflorescence(cane,level,birth,asFruit,anchor,count=4,detail=false){
    const at=cane.p,tip=at.clone().addScaledVector(cane.d,.23).add(vec(0,.022,0))
    clusterStem(at,tip,level,birth,anchor)
    if(asFruit)fruitCluster(tip,level,birth,anchor,count,detail,false)
    else blossom(tip,level,birth,anchor,1)
  }

  // The primary late-spring blossom and summer berry crop share one pedicel,
  // so age replaces the flower with fruit in place rather than jumping canes.
  const sharedHead={p:canes[2].path[3],d:canes[2].d},sharedAnchor=canes[2].path[3]
  const sharedTip=step(sharedHead.p,sharedHead.d,.225,.060,.062)
  const crook=step(sharedHead.p,sharedHead.d,.136,.126,-.035)
  b.stalk([sharedAnchor,crook,sharedTip],[.0042,.0033,.0025],caneLight,0,4,.18,sharedAnchor)
  blossom(sharedTip,0,.42,sharedAnchor,1.14)
  for(let i=0;i<3;i++){
    const a=i*TAU/3+.23
    b.blade(crook,a,.089,-.018,.013,.046,foliage[i],2,4,.15,true,.15,true)
  }
  for(let i=0;i<12;i++){
    const a=TAU*i/12
    const tip=step(sharedTip,direction(a),.007,.008+.002*(i%2))
    b.thread(sharedTip,tip,.00142,a+1.57,center,2,.42,.71,sharedTip,sharedTip)
    b.heart(tip,direction(a),direction(a-Math.PI*.5),vec(0,1,0),.003,center,2,.42,sharedTip)
  }
  fruitCluster(sharedTip,0,.53,sharedAnchor,4,true,false)

  const laterals=[]
  for(let i=0;i<4;i++){
    const caneInfo=canes[i],p=caneInfo.path[2].clone().lerp(caneInfo.path[3],.66)
    const side=direction(caneInfo.a+(i%2?1:-1)*(.76+.08*rng()))
    const tip=step(p,side,.185+.035*rng(),.035+.055*rng(),(rng()-.5)*.08)
    const mid=p.clone().lerp(tip,.52).add(vec(0,.018,0))
    const path=[p,mid,tip]
    const anchor=p
    b.stalk(path,[.0045,.0031,.00165],i%2?cane:caneLight,1,3,.22,anchor,anchor)
    laterals.push({p:tip,a:Math.atan2(side.z,side.x),root:anchor,d:side,down:true})
    leafFan({p:mid,a:Math.atan2(side.z,side.x),root:anchor,down:true},1,0,.24+i*.012)
  }
  for(let i=0;i<2;i++){
    const parent=canes[i*2],p=parent.path[2].clone().lerp(parent.path[3],.24)
    const side=direction(parent.a+(i===0?1:-1)*1.26)
    const tip=step(p,side,.13+.025*rng(),.025+.055*rng())
    const mid=p.clone().lerp(tip,.54).add(vec(0,.018,0))
    b.stalk([p,mid,tip],[.0038,.0027,.00135],cane,1,3,.24,p,p)
    leafFan({p:mid,a:Math.atan2(side.z,side.x),root:p,down:true},1,0,.27)
  }
  for(const node of leafNodes)leafFan(node,2,2,node.birth+.024)
  for(const node of crownNodes)leafFan(node,1,1,node.birth+.015)
  for(const node of archNodes)leafFan(node,1,0,node.birth)
  for(const twig of laterals)leafFan(twig,2,1,.29)
  for(let i=0;i<2;i++){
    const twig=laterals[(i*2+1)%laterals.length]
    inflorescence(twig,1,.48+i*.035,i===1,twig.root,4,false)
  }

  // Fine side canes are attached to a real laterals node, never floated over
  // the leaf mass. They fill the near silhouette and bring the patch's age in.
  for(let i=0;i<4;i++){
    const parent=canes[i],p=parent.path[3].clone().lerp(parent.path[4],.42)
    const side=direction(parent.a+(i%2?-.9:.9))
    const tip=step(p,side,.16+.035*rng(),.075+.055*rng())
    const mid=p.clone().lerp(tip,.58).add(vec(0,.02,0))
    b.stalk([p,mid,tip],[.0035,.00245,.0011],cane,2,3,.30,p,p)
    leafFan({p:mid,a:Math.atan2(side.z,side.x),root:p,down:true},2,0,.31+i*.014)
  }
  // Thorns are restrained to the near prefix: enough to reward inspection,
  // without turning the field silhouette into a spiky noise pattern.
  for(let i=0;i<4;i++){
    const c=canes[i]
    for(let j=0;j<4;j++){
      const t=.18+j*.19,along=t*(c.path.length-1),index=Math.floor(along)
      const p=c.path[index].clone().lerp(c.path[Math.min(c.path.length-1,index+1)],along-index)
      const side=direction(c.a+(j%2?1:-1)*.92)
      const tip=p.clone().addScaledVector(side,.026+.007*rng()).add(vec(0,.018+.009*rng(),0))
      b.thread(p,tip,.0021,c.a,thorn,2,.19+j*.12,.10,c.root,c.root)
    }
  }
  for(let i=0;i<2;i++){
    const c=canes[i===0?1:3],p=c.path[3]
    inflorescence({p,d:c.d},2,.56+i*.025,true,p,6,false)
  }
}

function iColor(node,sign,variant){
  return Math.abs(Math.round(node.a*3)+sign+variant*2)
}

function nettle(b,rng,h,variant){
  const {vec,direction,step,paint,leaf,grain}=h
  const stem=paint(0x587340,0x7b6840,.35)
  const stemLight=paint(0x6c8747,0x90764a,.39)
  const leafMats=[
    paint(0x4e7544,0x727443,.90,leaf),
    paint(0x5c8247,0x7b7a46,.90,leaf),
    paint(0x426b40,0x6d7040,.86,leaf)
  ]
  const raceme=paint(0x87964e,0xb5a168,.67,grain)
  const flowerlets=paint(0xb4b68a,0xc0ad76,.64,grain)
  const root=vec(0,-.014,0)
  const form=variant%3
  const lean=(form===1?.075:form===2?-.035:.015)+(rng()-.5)*.045
  const leanZ=(rng()-.5)*.055
  const pathAt=t=>vec(lean*t+.018*Math.sin(t*Math.PI*1.35),1.046*t-.014,
    leanZ*t+.014*Math.sin(t*Math.PI*1.1))
  const points=[0,.32,.68,1].map(pathAt)
  b.stalk(points,[.0083,.0070,.0056,.00405,.0024],stem,0,3,-.07,root,root)

  const nodes=[.22,.42,.62,.80]
  const mainLeaves=[]
  const heading=Math.atan2(leanZ,lean)
  for(let i=0;i<nodes.length;i++){
    const t=nodes[i],p=pathAt(t),a=heading+i*2.26+(rng()-.5)*.25
    for(const sign of [-1,1]){
      const az=a+(sign<0?Math.PI:0)+(rng()-.5)*.14
      const span=(.19+.03*rng())*(i===0?.91:i===3?.84:1)
      const rise=.038+.057*rng(),arch=.065+.025*rng()
      const leafNode={p,a:az,span,rise,arch,index:i,sign}
      mainLeaves.push(leafNode)
      b.blade(p,az,span,rise,arch,.070+.012*rng(),
        leafMats[(i+variant+(sign>0?1:0))%leafMats.length],0,4,.055+i*.061,
        false,(rng()-.5)*.30,true)
    }
  }

  function racemeAt(base,az,level,birth,anchor,details=2){
    const d=direction(az),side=vec(-d.z,0,d.x)
    const end=step(base,d,.032+.014*rng(),-.115-.035*rng(),.016)
    const mid=base.clone().lerp(end,.53).addScaledVector(d,.008)
    const rmat=level===0?raceme:stemLight
    b.stalk(level===0?[base,end]:[base,mid,end],level===0?[.0028,.00095]:[.0028,.0020,.00095],
      rmat,level,3,birth,anchor,anchor)
    for(let i=0;i<details;i++){
      const t=.23+i*.24,p=base.clone().lerp(end,t)
      for(const sign of [-1,1]){
        const q=p.clone().addScaledVector(side,sign*(.008+.004*rng())).add(vec(0,-.006-.004*rng(),0))
        b.thread(p,q,.0019,az+sign*.7,flowerlets,level,birth,.38,anchor,anchor)
      }
    }
  }

  // A dangling terminal raceme makes the spear-like outline visible even
  // when the lower leaf pairs overlap neighboring nettles in a group.
  racemeAt(pathAt(.91),heading+.18,0,.28,root,1)

  const sideBranches=[]
  for(let i=0;i<2;i++){
    const t=i===0?.28:.47,p=pathAt(t),az=heading+(i===0?-1:1)*(.94+.12*rng())
    const d=direction(az),tip=step(p,d,.205+.025*rng(),.38+.05*rng())
    const mid=p.clone().lerp(tip,.55).add(vec(0,.055,0))
    b.stalk([p,mid,tip],[.0046,.0030,.00155],stemLight,1,3,.18,p,p)
    const leafBase=mid.clone().lerp(tip,.58)
    for(const sign of [-1,1]){
      const angle=az+(sign<0?Math.PI:0)+(rng()-.5)*.13
      b.blade(leafBase,angle,.159+.02*rng(),.065+.025*rng(),.055,.058,
        leafMats[(i+sign+3)%leafMats.length],1,4,.24+i*.03,false,(rng()-.5)*.24,true)
    }
    sideBranches.push({p:leafBase,az,anchor:p})
    racemeAt(leafBase.clone().addScaledVector(d,.012),az+1.21,1,.34,p,2)
  }

  // Late foliage fills gaps between opposite pairs, while short secondary
  // veins give the large serrated leaves a firm center near the camera.
  for(let i=0;i<2;i++){
    const t=i===0?.33:.68,p=pathAt(t),a=heading+i*2.31+.93
    for(const sign of [-1,1]){
      const az=a+(sign<0?Math.PI:0)
      b.blade(p,az,.133+.018*rng(),.025+.055*rng(),.052,.052,
        leafMats[(i+variant+1)%3],2,5,.095+i*.11,true,(rng()-.5)*.20,true)
    }
  }
  for(let i=0;i<4;i++){
    const p=pathAt(.31+i*.15),a=heading+i*2.31+.47
    for(const sign of [-1,1]){
      const az=a+(sign<0?Math.PI:0)
      b.blade(p,az,.11+.022*rng(),.045,.040,.045,leafMats[i%3],2,5,.075+i*.036,
        true,(rng()-.5)*.22,true)
    }
  }
  for(const node of mainLeaves){
    const tip=step(node.p,direction(node.a),node.span*.93,node.rise)
    b.thread(node.p,tip,.0017,node.a+Math.PI*.5,leafMats[(node.index+1)%3],2,
      .055+node.index*.061,.88,node.p,node.p)
  }
  // Extra lower side shoots make an established nettle clump wider at its
  // base while its center wand still rises cleanly above neighboring plants.
  for(let i=0;i<2;i++){
    const t=.17+i*.12,p=pathAt(t),az=heading+Math.PI*(.72+i*.85),d=direction(az)
    const mid=step(p,d,.105,.17),tip=step(p,d,.18,.31)
    b.stalk([p,mid,tip],[.0037,.0025,.0012],stem,2,3,.21,p,p)
    const leafBase=mid.clone().lerp(tip,.55)
    for(const sign of [-1,1]){
      const angle=az+(sign<0?Math.PI:0)
      b.blade(leafBase,angle,.113+.015*rng(),.09,.035,.043,leafMats[(i+2)%3],2,4,
        .16+i*.045,true,(rng()-.5)*.16,true)
    }
    racemeAt(leafBase,az-.43,2,.42,p,4)
  }
  // A little additional drooping chain on each mature branch: the nettle's
  // inflorescences remain airy strings, never a noisy fringe.
  for(const branch of sideBranches)racemeAt(branch.p,branch.az-.58,2,.47,branch.anchor,3)
}

export function thicketShape(kind,b,rng,helpers,variant=0){
  if(kind==='bramble')return blackberry(b,rng,helpers,variant)
  if(kind==='nettle')return nettle(b,rng,helpers,variant)
  throw new RangeError(`Unknown understory plant: ${kind}`)
}

// The root crown and its basal leaves are one persistent layer. Scapes,
// flowers and seed heads can be cut independently without uprooting it.
const pi=Math.PI, turn=pi*2, golden=2.39996323

export function groundShape(name,b,rng,h,variant){
  const {vec,direction,across,step,paint,leaf,grain,flower,pod}=h
  const root=vec(0,.00028,0), up=vec(0,1,0)
  const clover=name==='whiteClover',daisy=name==='daisy',lion=name==='dandelion'
  const spike=name==='plantain'
  const baseColor=clover?0x407735:spike?0x4e7934:lion?0x538229:0x50852e
  const blade=paint(baseColor,0x939044,.75,leaf)
  const mark=paint(0x91ae69,0xb4bd73,.53,leaf)
  const fresh=paint(clover?0x579543:spike?0x719640:0x78a33b,0xb5a349,.82,leaf)
  const stem=paint(spike?0x719045:0x8eae43,0xc3a453,.51)
  const headBase=paint(0x567322,0x8c732f,.56,grain)
  const start=variant*1.35+rng()*.67
  function crown(origin,angle,length,w,rise,material,level){
    const d=direction(angle),side=across(d)
    const lobes=lion?[[0,.079],[.13,.14],[.176,.53],[.214,.38],[.284,.23],
      [.32,.87],[.39,.65],[.447,.28],[.49,1],[.566,.67],[.609,.35],[.66,.94],[.70,.57],
      [.73,.42],[.79,.93],[.91,.54],[.98,.22],[1,.038]]:
      spike?[[0,.062],[.19,.095],[.28,.47],[.42,.85],[.62,1],[.8,.78],[.91,.54],[1,.043]]:
      [[0,.09],[.27,.22],[.47,.60],[.71,1],[.84,.93],[.945,.61],[1,.15]]
    const fold=clover?.19:spike?.13:.16
    const twist=(rng()-.5)*.23,arch=(.3+.14*rng())*rise
    const pos=(t,v,width)=>{
      const asymmetry=Math.sin(1.7*angle+17*t+v*2.7)
      const x=lion?t-(.048+.036*Math.sin(t*4.82))*Math.abs(v)*Math.max(0,width-.28)*1.51+
        .021*asymmetry*v*Math.sin(pi*t):t
      const p=step(origin,d,x*length,t*rise+Math.sin(pi*t)*arch,twist*length*t*t*.53+.056*length*Math.sin(t*pi)*Math.sin(4*angle))
      p.addScaledVector(side,v*w*width*(lion?.94+.137*asymmetry:1))
      p.y+=w*width*(fold*v*v+v*twist*Math.sin(t*2.7)+.11*asymmetry*Math.abs(v))
      return p
    }
    const grid=level===0&&!spike?[-1,1]:[-1,0,1]
    const profile=level===0&&lion?lobes.filter((_,i)=>[0,2,4,5,7,8,10,11,13,14,16,17].includes(i)):lobes
    let last=false
    for(const [t,r] of profile){
      let k
      for(const v of grid){
        const p=pos(t,v,r)
        const n=up.clone().addScaledVector(side,-v*.27-twist*t)
          .addScaledVector(d,-(rise+pi*arch*Math.cos(pi*t))/length).normalize()
        const id=b.point(p,n,material,t,v,(.52+t*.53)*(v===0?1.18:.91+.08*Math.sin(16*t+angle)),origin,level,-.2)
        k??=id
      }
      if(last)b.strip(k,grid.length,level)
      last=true
    }
    // Longitudinal ribs are attached to the same folded surface as the lamina.
    if(spike||lion||daisy){
      const cream=paint(0x97b65e,0xb8a055,.66,leaf)
      for(const v of spike?[-.68,-.355,0,.355,.68]:[0]){
        let previous=false
        for(const [t,r] of profile){
          let k
          for(const j of [-1,1]){
            const x=v+j*(spike?.025:.039)
            const p=grid.length===3?pos(t,0,r).lerp(pos(t,Math.sign(x),r),Math.abs(x)):
              pos(t,-1,r).lerp(pos(t,1,r),.5+.5*x)
            p.y+=.00018
            const id=b.point(p,up,cream,t,v,.69+.26*t,origin,2,-.2,origin)
            k??=id
          }
          if(previous)b.strip(k,2,2)
          previous=true
        }
      }
    }
  }
  function trifoliate(center,angle,size,level){
    const mat=rng()>.56?fresh:blade
    for(let i=0;i<3;i++){
      const a=angle+(i-1)*1.965,d=direction(a),side=across(d)
      const lift=.12+rng()*.24
      const stations=[[0,.066],[.31,.277],[.56,.444],[.731,.48],[.89,.407],[.992,.245],[1,.165]]
      for(let j=0;j<stations.length;j++){
        const [t,width]=stations[j]
        let k
        for(const v of [-1,0,1]){
          const notch=v===0&&j===6?.119:v===0&&j===5?.086:0
          const p=step(center,d,size*(t-notch),size*(t*lift+.085*v*v*t+.055*Math.sin(t*pi)),size*width*v)
          const n=up.clone().addScaledVector(d,-lift-.14*Math.cos(pi*t)).addScaledVector(side,-.32*v).normalize()
          const id=b.point(p,n,mat,t,v,(.52+.58*t)*(v===0?.84:1),center,level,-.2)
          k??=id
        }
        if(j)b.strip(k,3,level)
      }
      // A broken, pale V under the divided tip of each leaflet.
      for(const s of [-1,1]){
        let previous=false
        for(const v of [0,.5,.89]){
          let k
          for(const band of [-1,1]){
            const t=.695-.21*v+band*(.042-.017*v)
            const p=step(center,d,size*t,size*(t*lift+.085*v*t+.055*Math.sin(t*pi)+.013),
              size*(.277+.61*(t-.31))*s*v)
            const id=b.point(p,up,mark,t,s*v,.85-v*.17,center,2,-.2)
            k??=id
          }
          if(previous)b.strip(k,2,2)
          previous=true
        }
      }
    }
  }
  const count=clover?5:spike?8:lion?9:10
  for(let i=0;i<count;i++){
    const a=start+golden*i+(rng()-.5)*.36
    const level=clover?(i<1?0:i<4?1:2):i<3?0:i<6?1:2
    if(clover){
      const joint=step(root,direction(a),.024+.036*rng(),.012+i*.0048)
      const petiole=direction(a+.43)
      const center=step(joint,petiole,.006,.003)
      b.stalk([root,joint,center],[.00114,.00085,.00074],blade,level,3,-.2)
      trifoliate(center,a,.019+rng()*.009,level)
    }else{
      const length=(lion?.087:spike?.094:.041)*(.71+.34*rng())*(1-i*.021)
      const radius=(lion?.0118:spike?.023:.0076)*(.74+.37*rng())
      crown(root,a,length,radius,.004+(lion?.00035*i*i:.00125*i)+(spike?.009:.005)*rng(),i%3?blade:fresh,level)
    }
  }
  function scape(angle,height,spread,level,radius){
    const d=direction(angle)
    const bend=(rng()-.5)*.012
    const path=[root,step(root,d,spread*.68,height*.43,bend),step(root,d,spread,height*.84,bend*.37),
      step(root,d,spread*1.06,height)]
    b.stalk(path,[radius,radius*.92,radius*.82,radius*.83],stem,level,3,-.2)
    return path.at(-1)
  }

  if(spike){
    const spikeMat=paint(0x798341,0x906031,.24,grain)
    const pollen=paint(0xf1df9c,0xa48b5c,.48,grain)
    for(let j=0;j<3;j++){
      const angle=start+golden*j,level=j===0?0:1
      const base=scape(angle,.05+.017*rng(),j*.014+.005,level,.0014)
      const cap=step(base,direction(angle),.003+j*.004,.035+.017*rng())
      b.stalk([base,base.clone().lerp(cap,.23),base.clone().lerp(cap,.82),cap],
        [.002,.00335,.0029,.001],spikeMat,level,5,.34,base)
      for(let i=0;i<17;i++){
        const p=base.clone().lerp(cap,.24+.53*i/17),a=i*golden
        const tip=step(p,direction(a),.0045,.0016)
        b.thread(p,tip,.0017,a+pi/2,pollen,2,.38,.76,base)
      }
    }
    return
  }
  const head=scape(start+1,(lion?.098:clover?.056:.059)*(.90+.16*rng()),lion?.018:.012,0,lion?.0022:.00125)
  const n=vec(.16*Math.sin(start),1,.21*Math.cos(start)).normalize()
  const u=vec().crossVectors(n,direction(start+.45)).normalize(),v=vec().crossVectors(n,u)
  const ray=a=>u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v,Math.sin(a))
  const gold=paint(0xffbb0b,0xe9a225,.74,flower)
  const cream=paint(clover?0xf0dfcf:0xfff5ec,0xd7b882,.8,flower)
  const blush=paint(0xf5c1be,0xbd816d,.81,flower)
  const rayColor=lion?paint(0xffe11b,0xffbb14,.74,flower):cream
  const birth=.45
  // One ring for the calyx, one for the soft, convex disc.
  function dome(center,radius,lift,mat,tier,count=8,anchor=center){
    const k=b.point(center.clone().addScaledVector(n,lift),n,mat,0,0,1.13,center,tier,birth,anchor)
    for(let i=0;i<count;i++){
      const d=ray(i*turn/count)
      b.point(center.clone().addScaledVector(d,radius),n.clone().addScaledVector(d,1.2).normalize(),
        mat,1,1,.87,center,tier,birth,anchor)
    }
    b.fan(k,count,tier)
  }
  const r=lion?.019:clover?.010:.013
  dome(head,r*.37,-.0039,headBase,0)
  if(clover){
    // Individual florets point outward at the bottom, upward at the crown.
    dome(head,r,.006,cream,0,9)
    for(let i=0;i<34;i++){
      const level=i%4===0?0:i%3===0?1:2
      const d=ray(golden*i),side=vec().crossVectors(n,d),t=i/33,z=-.46+t*1.41
      const axis=d.clone().multiplyScalar(Math.sqrt(1-z*z)).addScaledVector(n,z)
      const foot=head.clone().addScaledVector(axis,r*.24)
      const tip=head.clone().addScaledVector(axis,r*(.96+.16*rng())).addScaledVector(n,.0031)
      const face=vec().crossVectors(axis,side).normalize()
      const a=b.point(foot,face,blush,0,0,.68,head,level,birth)
      for(const s of [-1,0,1]){
        const p=tip.clone().addScaledVector(side,s*r*.224).addScaledVector(n,s===0?.002:0)
        b.point(p,axis,i<8?blush:cream,1,s,.83+.17*z,head,level,birth)
      }
      b.triangle(a,a+1,a+2,level);b.triangle(a,a+2,a+3,level)
    }
    return
  }
  const rings=lion?4:1
  for(let j=0;j<rings;j++){
    const total=lion?29-j*4:19
    for(let i=0;i<total;i++){
      const a=start+i*turn/total+.14*j+.048*rng()
      const d=ray(a),side=vec().crossVectors(d,n)
      const length=(1-.217*j)*r*(.86+.23*rng())
      const lift=(lion?.075:.03)+rng()*(lion?.21:.28)+j*.34
      const level=j>=2?2:j===1?(i%2?1:2):lion?i%3:i%2
      const width=(lion?.00149:.00174)*(.81+.32*rng())*(1-j*.105)
      const bow=(rng()-.5)*.24
      const stations=lion?[[.04,.14],[.52,.62],[.93,1],[1,.71]]:
        [[.025,.11],[.46,.63],[.78,1],[.93,.84],[1,.34]]
      let prev=false
      for(const [t,w] of stations){
        let k
        for(const s of [-1,1]){
          const p=head.clone().addScaledVector(d,length*t)
            .addScaledVector(side,width*s*w+length*bow*t*t)
            .addScaledVector(n,length*(lift*t*t+.052*t+.034*s*t*Math.sin(i)))
          const face=n.clone().addScaledVector(d,-lift*t).addScaledVector(side,.18*s).normalize()
          const mat=lion?(t<.3||j>=2?gold:rayColor):i%4===0&&t>.92?blush:cream
          const id=b.point(p,face,mat,t,s,.63+.51*t,head,level,birth)
          k??=id
        }
        if(prev)b.strip(k,2,level)
        prev=true
      }
    }
  }
  dome(head,lion?.0058:.0047,lion?.0061:.0038,gold,0,11)
  const pollen=paint(0xffdf31,0xc28314,.52,flower)
  for(let i=0;i<25;i++){
    const d=ray(golden*i),t=Math.sqrt(i/25)
    const p=head.clone().addScaledVector(d,.0043*t).addScaledVector(n,(lion?.0056:.0032)*(1-.69*t))
    dome(p,.00098,.00146,pollen,2,4,head)
  }
  if(!lion)return

  // Three nested spherical distributions disperse the seed parachutes.
  // Opaque tapered spokes retain coverage when the head becomes subpixel.
  const chaff=paint(0xb59a69,0xaf935e,.27,pod)
  const silk=paint(0xfff9db,0xf7f4e3,.89,pod)
  const core=paint(0xcba668,0xc0a074,.22,pod)
  dome(head,.0057,.0064,core,0)
  const center=head.clone().addScaledVector(n,.0048)
  for(const [tier,count] of [9,20,76].entries())for(let i=0;i<count;i++){
    const a=golden*i+1.317*tier,z=-.88+1.88*(i+.32+.35*rng())/count
    const d=ray(a).multiplyScalar(Math.sqrt(1-z*z)).addScaledVector(n,z)
    const side=vec().crossVectors(n,d).normalize(),second=vec().crossVectors(d,side)
    const cap=center.clone().addScaledVector(d,.0140+rng()*.0024)
    const radius=(tier===0?.0055:tier===1?.0048:.0041)*(.78+.36*rng())
    const q=center.clone().addScaledVector(d,.0031)
    const width=tier?.00027:.00039
    const left=q.clone().addScaledVector(side,-width),right=q.clone().addScaledVector(side,width)
    const k=b.point(left,second,chaff,0,-1,.86,head,tier,.56)
    b.point(right,second,chaff,0,1,.86,head,tier,.56)
    b.point(cap.clone().addScaledVector(side,-width*.46),second,silk,.76,-1,.92,head,tier,.56)
    b.point(cap.clone().addScaledVector(side,width*.46),second,silk,.76,1,.92,head,tier,.56)
    b.strip(k+2,2,tier)
    // Hair bundles taper towards the rim. A dense central knot and
    // different inclinations give each parachute a soft, open silhouette.
    const hairs=5+tier*4,angle=turn/hairs,phase=i*.39+.27*rng()
    for(let j=0;j<hairs;j++){
      const ray=j*angle+phase+.13*(rng()-.5)
      const span=radius*(.79+.41*rng()),cs=Math.cos(ray),sn=Math.sin(ray)
      const dir=side.clone().multiplyScalar(cs).addScaledVector(second,sn)
      const tangent=second.clone().multiplyScalar(cs).addScaledVector(side,-sn)
      const face=d.clone().addScaledVector(dir,-.26).normalize()
      const taper=(tier===0?.00042:tier===1?.00029:.000156)*(.74+.46*rng())
      const tip=cap.clone().addScaledVector(dir,span).addScaledVector(d,span*(.39+.29*rng()))
      const base=b.point(cap.clone().addScaledVector(tangent,-taper),face,silk,.68,-1,.86,head,tier,.56)
      b.point(cap.clone().addScaledVector(tangent,taper),face,silk,.68,1,.86,head,tier,.56)
      b.point(tip,d,silk,1,0,1.04,head,tier,.56)
      b.triangle(base,base+1,base+2,tier)
    }
  }
}

// Taller grasses occupy a second canopy. Dimensions are local meters.
// Each detail prefix retains the backbone, a leaf fan and a complete head.
export const tallGrassProfiles=Object.freeze({
  hay:Object.freeze({height:.93,rowSpacing:.144,spacing:.155,flex:.54,detail:3.1,mid:7.5,
    earth:0x493a24,green:0x689244,gold:0xc9a45b}),
  reeds:Object.freeze({height:1.88,rowSpacing:.246,spacing:.233,flex:.32,detail:4,mid:9.6,
    earth:0x392f21,green:0x49713a,gold:0xb89952})
})

// One curved plume axis carries branches that share its bend. The tufts are
// folded, tapered lobes, opaque on both sides. A little width remains at the tip.
function plume(b,base,d,scale,stem,seed,pale,helpers,rng){
  const {step,direction,across,vec}=helpers
  const at=t=>step(base,d,scale*(.025*t+.159*t*t),scale*(.388*t-.106*t*t),scale*.037*t*t)
  b.stalk([base,at(.34),at(.68),at(1)],[.005,.0043,.0036,.0019].map(v=>v*scale),stem,0,3,.43)
  for(let i=0;i<25;i++){
    const t=.01+.039*i,a=i*2.39996+.12
    const radial=direction(a),side=across(radial)
    const p=at(t),r=scale*(1-.52*t)*(.81+.37*rng())
    const end=step(p,radial,r*(.071-.039*t),r*(.122+.036*t))
      .addScaledVector(d,r*(.029+.087*t))
    const level=i%3===0?0:i%3===1?1:2
    const mat=i%5===1?pale:seed
    const width=r*(level===0?.010:.0067)
    const axis=end.clone().sub(p)
    const edge=vec().crossVectors(axis,radial).normalize()
    const n=vec().crossVectors(edge,axis).normalize()
    for(const [u,w,light] of [[0,.09,.41],[.36,.91,.72],[.72,1,1.08],[1,.12,1.24]]){
      const center=p.clone().lerp(end,u)
      center.y+=r*.023*Math.sin(u*Math.PI)
      let k
      for(const sign of [-1,1]){
        const v=center.clone().addScaledVector(edge,sign*width*w)
        const normal=n.clone().addScaledVector(edge,sign*.71)
        normal.y+=.58
        k=b.point(v,normal.normalize(),mat,u,sign,light,p,level,.57)
      }
      if(u)b.strip(k-1,2,level)
    }
    if(level!==0){
      for(const sign of [-1,1]){
        const tip=end.clone().addScaledVector(side,sign*r*.021)
        tip.y+=r*(.021+rng()*.024)
        b.thread(p.clone().lerp(end,.41),tip,r*.007,a+1.3,mat,level,.57,.39,p)
      }
    }
  }
}

function reeds(b,rng,h,variant){
  const {direction,step,vec,paint,grain,leaf}=h
  const stem=paint(0x809342,0xb38b4d,.4)
  const blade=paint(variant?0x47804e:0x609343,0xc69c49,.91,leaf)
  const back=paint(0x397649,0x998549,.81,leaf)
  const root=vec(0,-.013,0),d=direction(.22+rng())
  const lean=variant===1?.193:.099
  const knee=step(root,d,.18*lean,.83)
  const end=step(root,d,lean,variant===1?1.54:1.645,.021)
  const at=t=>t<.5?root.clone().lerp(knee,t*2):knee.clone().lerp(end,(t-.5)*2)
  b.stalk([root,knee,end],[.014,.009,.005],stem,0,4)
  for(let i=0;i<9;i++){
    const t=.105+.097*i,p=at(t)
    const angle=Math.PI*i+.15*i+(rng()-.5)*1.46
    const span=(.4+.12*rng())*(1-.42*t*t)
    const slope=-.225+.58*t+.122*(rng()-.5)
    const tier=[2,1,0,1,0,2,0,1,0][i]
    b.blade(p,angle,span,slope,.173-.065*t,.051-.019*t,i%3?blade:back,tier,
      tier===0?5:7,.055+.047*i,tier===2,(rng()-.5)*1.39)
  }
  const plumes=paint(variant?0x8c605d:0x9d8460,variant?0xc0966b:0xe3c28b,.78,grain)
  const silver=paint(0xcfb394,0xffe6b6,.9,grain)
  plume(b,end,d,variant===1?.89:1.09,stem,plumes,silver,h,rng)
}

function cattail(b,rng,h){
  const {direction,step,vec,paint,grain,leaf}=h
  const stem=paint(0x739449,0xb1944d,.49)
  const blade=paint(0x35764b,0xb89344,.88,leaf)
  const base=vec(0,-.016,0),d=direction(.61)
  const at=t=>step(base,d,.11*t,1.6*t)
  b.stalk([base,at(1),at(1.217)],[.013,.008,.003],stem,0,4)
  const club=paint(0x72442c,0x5c311e,.23,grain)
  const pollen=paint(0xa3925b,0x96632e,.66,grain)
  b.stalk([.96,.97,.99,1.098,1.117,1.123].map(at),
    [.007,.017,.022,.020,.014,.005],club,0,7,.48,at(.96))
  b.stalk([1.13,1.15,1.19,1.216].map(at),[.003,.008,.005,.002],pollen,1,5,.62,at(1.13))
  for(let i=0;i<8;i++){
    const t=i/8,angle=Math.PI*i+.34*Math.sin(i*3.8)+rng()*.36
    const a=direction(angle),spread=.61-.53*t
    const length=1.09+.63*t+.17*rng(),root=step(base,a,.04*rng(),0)
    const tier=[2,0,1,0,2,0,1,0][i]
    // Sword-shaped leaves rise from the same basal fan, not stem nodes.
    b.blade(root,angle,spread,length*(.55+.45*t),.55-.42*t,.04-.014*t,
      blade,tier,tier?9:6,.052+.041*i,tier===2,(rng()-.5)*.8)
  }
}

function hay(b,rng,h,variant){
  const {vec,step,direction,paint,grain,leaf,awn}=h
  const stem=paint(0x8caa4c,0xd7b664,.59)
  const blade=paint(0x65903f,0xb3904c,.92,leaf)
  const chaff=paint(variant===0?0x9caa4c:0xb9a366,0xf7cb7f,.93,grain)
  const silver=paint(0xd3c280,0xffe6ac,.98,grain)
  const whisker=paint(0xa6ad6c,0xe6ca8b,.55,awn)
  const d=direction(.55),base=vec(0,-.009,0)
  const head=step(base,d,variant===2?.153:.063,variant===1?.73:.81)
  const knee=base.clone().lerp(head,.57).addScaledVector(d,-.029)
  b.stalk([base,knee,head],[.004,.003,.0022],stem)
  for(let i=0;i<3;i++){
    const p=i===0?base.clone().lerp(knee,.54):knee.clone().lerp(head,(i-1)*.49)
    b.blade(p,i*Math.PI+.4+rng(),.26-i*.047,.016+.048*i,.085,.016-.003*i,
      blade,[2,0,1][i],4,.13+i*.096,false,rng()-.5)
  }
  if(variant===1){
    plume(b,head,d,.59,stem,chaff,silver,h,rng)
    return
  }
  if(variant===0){
    // Compact foxtail spike with an amber, softly bristled outline.
    const tip=t=>step(head,d,.017*t+.031*t*t,.139*t-.018*t*t)
    b.stalk([0,.14,.67,.91,1].map(tip),[.004,.009,.008,.005,.002],chaff,0,5,.47)
    for(let i=0;i<14;i++){
      const p=tip(.057*i+.026),angle=i*2.4
      b.thread(p,step(p,direction(angle),.013,.024),.005,angle+.85,
        i%4?whisker:silver,1+i%2,.6,.36)
    }
    return
  }
  // An open, asymmetric oat spray. The seeds hang below the bent pedicel.
  const axis=t=>step(head,d,.046*t+.064*t*t,.136*t-.028*t*t)
  b.stalk([head,axis(.57),axis(1)],[.0029,.0022,.0014],stem,0,3,.42)
  for(let i=0;i<9;i++){
    const base=axis(.105*i+.03),angle=i*2.4
    const arm=direction(angle),level=i%3
    const joint=step(base,arm,.066-.0045*i,.047).addScaledVector(d,.032)
    b.thread(base,joint,.0037,angle+1.2,stem,level,.49,.59)
    for(const sign of [-1,1]){
      const len=.027+.018*rng(),tip=step(joint,arm,.011,-len,sign*.007)
      const side=direction(angle+.91+.45*sign)
      const face=direction(angle-.66+.45*sign)
      const mat=sign===1?silver:chaff
      for(const [u,w] of [[0,.0007],[.47,.0047],[1,.00085]]){
        let k
        for(const m of [-1,1]){
          const v=joint.clone().lerp(tip,u).addScaledVector(side,m*w)
          const n=face.clone().addScaledVector(side,m*.51);n.y=.69
          k=b.point(v,n.normalize(),mat,u,m,.57+.58*u,base,level,.49)
        }
        if(u)b.strip(k-1,2,level)
      }
    }
  }
}

export function tallGrassShape(kind,b,rng,helpers,variant){
  if(kind==='hay')hay(b,rng,helpers,variant)
  else if(variant===2)cattail(b,rng,helpers)
  else reeds(b,rng,helpers,variant)
}

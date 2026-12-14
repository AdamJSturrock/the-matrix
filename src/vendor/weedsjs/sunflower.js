import {random} from './seed.js'

export const sunflowerProfile=Object.freeze({
  height:1.9,rowSpacing:.70,spacing:.32,flex:.30,detail:4,mid:9,
  earth:0x493622,green:0x446930,gold:0x9b7138
})

// One linear lookup per fragment. R holds seed relief, G the leaf veins,
// B the longitudinal folds in a ray and A pollen on the outer disc florets.
// The same immutable map serves all three shapes, ages and detail ranges.
export function floretPixels(){
  const n=256,mid=n/2,rad=.93*mid,ratio=2.39996323
  const data=new Uint8ClampedArray(n*n*4),rng=random(0xdac71)
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const k=(y*n+x)*4,t=(y+.5)/n,u=(x+.5-mid)/mid,s=Math.abs(u)
    const vein=(t-.073-.24*s+.19*s*t)*6.8+.033*Math.sin(13*u+21*t)+.06*u
    const rib=Math.max(0,1-15*Math.abs(vein-Math.round(vein)))
    const tissue=Math.sin(6.283*vein)*6+Math.sin(61*s+94*t)*1.8
    const fold=18*u+.96*Math.sin(3*t+u*2)
    data[k]=Math.hypot(u,t*2-1)<.951?64:128
    data[k+1]=125+tissue+(1-s*.8)*rib*59+(rng()-.5)*8
    data[k+2]=125+11*Math.cos(fold)+5*Math.cos(3.1*fold+u)+4*Math.cos(5.2*fold+7*t)
  }
  // Equal-area packing on a Fermat spiral, with a warmer band of open
  // florets and a little variation in the size and direction of each seed.
  const count=987
  for(let i=0;i<count;i++){
    const a=ratio*i,r=Math.sqrt((i+.5)/count)
    const co=Math.cos(a),si=Math.sin(a)
    const X=mid+rad*r*co,Y=mid+rad*r*si
    const tone=.79+.35*rng(),width=2.6+.64*rng()
    const open=r>.745+.077*Math.sin(3*a)+.076*rng()
    const pollen=open?.40+.60*rng():.066*rng()
    for(let y=Math.floor(Y)-4;y<=Y+4;y++)for(let x=Math.floor(X)-4;x<=X+4;x++){
      const dx=x+.5-X,dy=y+.5-Y
      const u=(dy*co-dx*si)/width,v=(dx*co+dy*si)/4
      const core=1-u*u-v*v
      if(core<0)continue
      const k=(y*n+x)*4
      const glint=Math.max(0,1-3.8*((u+.14)**2+(v-.41)**2))**2
      const height=(83+72*core+glint*72+v*22)*tone
      if(height<=data[k])continue
      data[k]=height
      data[k+3]=(core*115+glint*176)*pollen
    }
  }
  return {data:new Uint8Array(data.buffer),width:n,height:n}
}

// A raised midrib carries both basal lobes. The petiole and the blade share
// one stem joint while opening, and the flutter starts at the end of the petiole.
function blade(b,rng,{vec,direction,across,step,pi},joint,a,length,lift,mat,stem,level,birth){
  const d=direction(a),side=across(d)
  const root=step(joint,d,length*(.29+.12*rng()),length*(.23+.6*lift))
  const roll=(rng()-.5)*.96,half=length*(.38+.104*rng())
  const drop=lift-.58-.15*rng()
  b.stalk([joint,root],[.0073,.0045],stem,level,3,birth)
  const rows=level===0?[[0,.40],[.076,.83],[.27,1],[.52,.83],[.79,.36]]:
    level===1?[[0,.38],[.053,.74],[.18,.97],[.35,.96],[.58,.78],[.73,.46],[.87,.20]]:
    [[0,.37],[.042,.71],[.14,.91],[.24,1],[.35,.96],[.51,.85],[.63,.69],[.76,.41],[.85,.25],[.92,.1]]
  for(const [j,[t,w]] of rows.entries()){
    const crest=Math.sin(pi*t),twist=roll*(.37+.86*t)+.23*Math.sin(a+4*t)
    const p=step(root,d,length*(t+.088*crest),length*(drop*t+.223*crest),roll*length*t*t*.26)
    const dy=drop+.223*pi*Math.cos(pi*t),dx=1+.088*pi*Math.cos(pi*t)
    const up=vec(-dy*d.x,dx,-dy*d.z).normalize()
    const edge=side.clone().multiplyScalar(Math.cos(twist)).addScaledVector(up,Math.sin(twist))
    const face=up.clone().multiplyScalar(Math.cos(twist)).addScaledVector(side,-Math.sin(twist))
    let k
    for(const s of [-1,0,1]){
      const ripple=.089*Math.sin(a+12*t+s)
      const spread=half*w*(1+ripple+(level&&j%2?.044:0))
      const notch=length*.106*Math.max(0,1-t*7)
      const v=p.clone().addScaledVector(edge,s*spread)
        .addScaledVector(face,s*s*spread*(ripple-.24)).addScaledVector(d,-s*s*notch)
      const n=face.clone().addScaledVector(edge,s*(.42-ripple)).normalize()
      const index=b.point(v,n,mat,t,s,(.76+.25*t)*(s?.91+ripple:1.04),joint,level,birth)
      if(s===-1)k=index
    }
    if(j)b.strip(k,3,level)
  }
  const tip=step(root,d,length,length*drop,roll*length*.26)
  const k=b.point(tip,d.clone().add(vec(0,.35,0)).normalize(),mat,1,0,.98,joint,level,birth)
  b.triangle(k-3,k-2,k,level)
  b.triangle(k-2,k-1,k,level)
}

function capitulum(b,rng,{vec,paint,grain,flower,pod,turn},joint,variant){
  // Work in disc radii. One pitch around the neck carries all organs and
  // normals together as the weight of the seed head pulls it down.
  const size=[.088,.077,.082][variant]
  const pitch=[.17,.33,-.065][variant],ripe=[-1.10,-.90,-1.22][variant]-.076*rng()
  const phase=rng()*turn
  const frame=(x,y,z,angle)=>vec(x,y*Math.cos(angle)+z*Math.sin(angle),z*Math.cos(angle)-y*Math.sin(angle))
  function vertex(a,r,w,h,out,side,front,mat,t,s,shade,level,birth=.585){
    const co=Math.cos(a),si=Math.sin(a)
    const x=(r*co-w*si)*size,y=(r*si+w*co)*size,z=h*size
    const nx=out*co-side*si,ny=out*si+side*co
    const p=frame(x,y,z,pitch),n=frame(nx,ny,front,pitch).normalize()
    const delta=frame(x,y,z,ripe).sub(p)
    const normalDelta=frame(nx,ny,front,ripe).normalize().sub(n)
    if(mat.kind===grain||mat.kind===pod){
      s=.93*r*Math.cos(a-phase)
      t=.5+.465*r*Math.sin(a-phase)
      if(front<0){t=0;s=0}
    }
    return b.point(p.add(joint),n,mat,t,s,shade,joint,level,birth,joint,delta,normalDelta)
  }
  const husk=paint(0x639439,0xa88042,.51,grain)
  const bud=paint(0x8db331,0xc09746,.38,grain)
  const core=paint(0x411f12,0x211c14,.054,grain)
  const ring=paint(0x652a0d,0x443222,.083,grain)
  const lip=paint(0xa8460e,0x976438,.25,grain)
  // A convex seed bed and green, flared back share a rim, even in the
  // far silhouette. All blooming rays and florets start behind that rim.
  const count=21
  const angle=i=>phase+i*turn/count
  function joinRings(k,i,level){
    const j=k-count,next=i===count-1?1-count:1
    b.triangle(j,k,k+next,level)
    b.triangle(j,k+next,j+next,level)
  }
  const back=vertex(0,0,0,-.049,0,0,-1,husk,0,0,.65,0)
  for(let i=0;i<count;i++)vertex(angle(-i),1,0,.43,.85,0,-.53,husk,1,0,.94,0)
  b.fan(back,count,0)
  const center=vertex(0,0,0,.65,0,0,1,core,0,0,.83,0)
  for(let i=0;i<count;i++)vertex(angle(i),.76,0,.56,.27,0,1,ring,.76,0,.75+.27*rng(),0)
  b.fan(center,count,0)
  for(let i=0;i<count;i++){
    const k=vertex(angle(i),1,0,.43,.66,0,.91,lip,1,0,.60+.49*rng(),0)
    joinRings(k,i,0)
  }
  // Keeled, overlapping bracts are visible when looking up a row from behind.
  for(let i=0;i<27;i++){
    const level=i%6===0?0:i%3===1?1:2
    const a=phase+i*turn/27+.033*rng(),len=.91+.34*rng(),w=.145+.06*rng()
    const mat=i%3===0?husk:bud
    const k=vertex(a,.08,0,.006,.42,0,-.95,mat,0,0,.58,level)
    vertex(a,.68,-w,.27,.54,-.58,-.8,mat,.63,-1,.74,level)
    vertex(a,.69,0,.11,.44,0,-.96,mat,.63,0,1.19,level)
    vertex(a,.68,w,.27,.54,.58,-.8,mat,.63,1,.75,level)
    vertex(a,len,.065,.30-.30*rng(),-.37,0,-1,mat,1,0,.98,level)
    b.triangle(k,k+2,k+1,level)
    b.triangle(k,k+3,k+2,level)
    b.triangle(k+1,k+2,k+4,level)
    b.triangle(k+2,k+3,k+4,level)
  }
  const gold=paint(0xffc606,0xe68c0d,.86,flower)
  const lemon=paint(0xffdc27,0xf6af11,.82,flower)
  const amber=paint(0xff9300,0xb35910,.47,flower)
  const rays=17+variant
  for(let i=0;i<rays*3;i++){
    const level=Math.floor(i/rays),a=phase+(i+[0,.5,.24][level]+(rng()-.5)*.28)*turn/rays
    const length=[1.13,1.07,.92][level]*(.89+.23*rng())
    const width=[.216,.175,.150][level]*(.91+.18*rng())
    const tilt=(rng()-.5)*.68,twist=(rng()-.5)*.95,curve=(rng()-.5)*.34
    const mat=rng()<.36?lemon:gold
    const ray=(t,s,w)=>{
      const rolled=w*s*(twist*t+.32*s)
      const height=.331+[0,.095,-.109][level]*t+.128*Math.sin(3*t)+t*t*(tilt-.134)+rolled+.036*Math.sin(i+6*t)*s
      return vertex(a,.782+(length+.046)*t,w*s+curve*t*t+.052*t*t*t*Math.sin(i*2.7),height,
        -.22+(t-.23)*.54-tilt*t*2,-s*.46-twist*t,1,t<.41?amber:mat,
        t,s*w/width,(.48+t*.69)*(s?.93:1.06),level,.657)
    }
    const k=ray(0,0,0)
    const rows=level?[[.254,.96],[.58,1],[.846,.61]]:[[.294,1],[.695,.86]]
    const sides=level===1?[1,0,-1]:[1,-1]
    for(let j=0;j<rows.length;j++){
      const [t,w]=rows[j],index=k+1+j*sides.length
      for(const s of sides)ray(t+s*twist*.07,s,width*w)
      if(j)b.strip(index,sides.length,level)
      else for(let h=1;h<sides.length;h++)b.triangle(k,k+h+1,k+h,level)
    }
    const last=ray(1,0,0)
    for(let h=1;h<sides.length;h++)b.triangle(last-h-1,last-h,last,level)
  }
  // A low cushion of mature seeds swells through the disc as the petals fall.
  const seeds=paint(0x543a21,0x30271f,.047,pod)
  const cap=vertex(0,0,0,.73,0,0,1,seeds,0,0,.9,1)
  for(let i=0;i<count;i++)vertex(angle(i),.67,0,.664,.28,0,1,seeds,0,0,1.12+.32*rng(),1)
  b.fan(cap,count,1)
  for(let i=0;i<count;i++){
    const k=vertex(angle(i),.96,0,.406,.57,0,1,seeds,0,0,1.41+.38*rng(),1)
    joinRings(k,i,1)
  }
}

export function sunflower(b,rng,helpers,variant=0){
  const {vec,paint,pi,leaf}=helpers
  const form=variant%3
  const stem=paint(0x789949,0xb88e44,.37)
  const broad=paint(0x397533,0x906833,.82,leaf)
  const crown=paint(0x609638,0xc19644,.84,leaf)
  const lean=(rng()-.5)*.114,arch=.092+.041*rng()
  const stalk=t=>vec(lean*t,1.66*t-.013,.012*t+.017*t*t)
  const neck=stalk(1)
  const arc=t=>vec(lean,neck.y+.09*Math.sin(t*1.77),neck.z+(arch-neck.z)*(1-Math.cos(pi*.5*t)))
  const joint=arc(1)
  b.stalk([stalk(0),stalk(.21),stalk(.43),stalk(.65),stalk(.83),neck,
    arc(.34),arc(.59),arc(.80),joint,vec(lean,joint.y-.004,arch+.015)],
    [.021,.020,.018,.016,.014,.012,.011,.011,.012,.014,.001],stem,0,4)
  const start=.38+form*2.23+rng()*.49
  const levels=[2,2,1,0,1,0,2,0,1,0,1,0,2,1,2]
  for(let i=0;i<levels.length;i++){
    const t=.158+.055*i+.021*rng()
    const a=start+(i<4?i*pi+(i>=2?pi*.5:0):2.39996*i)+(rng()-.5)*.39
    const len=(.117+.206*Math.sin(pi*t))*(.91+.16*rng())
    // Keep a small leaf pair at the growing tip as the internodes lengthen.
    const birth=i>=13?.024+(14-i)*.024:i===11?.09:.015+.43*t
    blade(b,rng,helpers,stalk(t),a,len,.06+.40*t,i<9?broad:crown,stem,levels[i],birth)
  }
  capitulum(b,rng,helpers,joint,form)
}

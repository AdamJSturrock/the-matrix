// CPU-only entry point. This graph has no renderer, shaders, DOM or texture loader.
import {BufferAttribute,BufferGeometry,Color,Vector3,MathUtils} from 'three'
import {finite,positive,unit} from './seed.js'
import {cropProfiles,understoryProfiles,plantShape,orientFaces} from './plants.js'
import {wildPlantProfiles,climberProfiles} from './species.js'
import {tallGrassProfiles} from './stems.js'
import {grassProfiles,ribbons} from './blades.js'
import {vineTemplate,vineyardProfile,vineyardLayout,vinePixels,fixingX,run} from './vine-form.js'
import {climberShape} from './climbing.js'
import {floretPixels} from './sunflower.js'

const {lerp,clamp}=MathUtils
const ramp=(a,b,x)=>MathUtils.smoothstep(x,a,b)
const sat=x=>clamp(x,0,1)
const fract=x=>x-Math.floor(x)
const registry={}
const tiers=Object.freeze(['far','mid','near'])
const extra=Object.freeze([...tiers,'macro'])
const names={meadow:'Wild meadow',painterly:'Painterly',lawn:'Lawn',hay:'Hay grass',reeds:'Common reed',
  vineyard:'Grapevine',beet:'Sugar beet',maize:'Maize',bramble:'Blackberry'}
const flowers={poppy:0,cornflower:1,chamomile:2}
function register(species,profile,group,variants=3){
  const grass=group==='grass',vine=species==='vineyard'
  const lods=species==='maize'||species==='bramble'?extra:tiers
  const label=profile.label??names[species]??species[0].toUpperCase()+species.slice(1)
  const distances=grass?[11,6.2]:vine?[5.08,1.52]:[profile.mid,profile.detail]
  if(lods===extra)distances.push(species==='maize'?1.82:1.94)
  const materialMap=vine?'vine':group==='understory'||Object.hasOwn(wildPlantProfiles,species)||
    ['sunflower','flax','buckwheat','potato','beet'].includes(species)?'tissue':null
  registry[species]=Object.freeze({species,label,group,variants,lods,distances:Object.freeze(distances),
    height:profile.height,materialMap,profile})
}
for(const [key,p] of Object.entries(grassProfiles))register(key,p,'grass')
for(const [key,p] of Object.entries(cropProfiles))register(key,p,'crop')
for(const [key,p] of Object.entries(tallGrassProfiles))register(key,p,'tall',key==='reeds'?2:3)
for(const key of Object.keys(flowers))register(key,Object.freeze({
  height:[.735,.685,.551][flowers[key]],detail:4,mid:8,flex:.37,blooms:true}),'flower')
for(const [key,p] of Object.entries(understoryProfiles))register(key,p,'understory')
register('vineyard',vineyardProfile,'vineyard')
for(const [key,p] of Object.entries(wildPlantProfiles))register(key,p,p.habitat)
for(const [key,p] of Object.entries(climberProfiles))register(key,p,'climber')
export const plantCatalog=Object.freeze(registry)

const organNames=Object.freeze(['stem','leaf','head','flower','fruit','awn','husk','kernel','cob'])
const vineParts=Object.freeze(['stock','shoot','leaf','berry','petiole','peduncle','cane','tie','wire','spur','cut'])
const bladeParts=Object.freeze(['base','blade','ear'])
const groveParts=Object.freeze(['stem','leaf','tendril','flower','grape','vein','bark'])
const dataMaps={
  tissue:{channels:['floret relief','leaf veins','petal folds','pollen'],wrap:'clamp',generate:floretPixels},
  vine:{channels:['leaf ribs','tissue grain','reserved','bark'],wrap:'repeat',generate:vinePixels}
}

// Optional detail lookups are generated only on request. Callers own the bytes.
export function getPlantMap(name){
  if(!Object.hasOwn(dataMaps,name))throw new RangeError('Unknown plant map')
  const {channels,wrap,generate}=dataMaps[name]
  return {...generate(),format:'rgba8unorm',wrap,channels:channels.slice()}
}

function selection(species,o){
  if(!Object.hasOwn(registry,species))throw new RangeError('Unknown plant species')
  const info=registry[species],variant=o.variant??0,seed=o.seed??0
  if(!Number.isInteger(variant)||variant<0||variant>=info.variants)throw new RangeError('Invalid plant variant')
  if(!Number.isSafeInteger(seed))throw new RangeError('seed must be an integer')
  const level=Number.isInteger(o.lod)?o.lod:info.lods.indexOf(o.lod??'near')
  const lod=info.lods[level]
  if(!lod)throw new RangeError('Invalid plant detail level')
  const growth=unit(o.growth??1,'growth'),wetness=unit(o.wetness??0,'wetness'),drought=unit(o.drought??0,'drought')
  const maturity=unit(o.maturity??(species==='vineyard'?.88:info.group==='crop'?.59:.46),'maturity')
  const cutHeight=finite(o.cutHeight??info.profile.cutHeight??.022,'cutHeight')
  if(cutHeight<0)throw new RangeError('cutHeight must be nonnegative')
  const height=positive(o.height??info.height,'height')
  const material={colorSpace:'linear-srgb',vertexColors:true,doubleSided:true,roughness:.91-.54*wetness,
    metalness:0,map:info.materialMap,organs:info.group==='grass'?bladeParts:species==='vineyard'?vineParts:
      info.group==='climber'?groveParts:organNames}
  return {species,info,level,lod,variant,seed,material,growth,cutHeight,height,maturity,wetness,drought}
}

// Exact authoring buffers for custom shaders. Crop tiers share an index prefix.
// Grass uses four distinct ranges. Vines have independent topology at each LOD.
export function getPlantTemplate(species,options={}){
  const selectionData=selection(species,options)
  const {info,level,variant,seed,growth}=selectionData
  if(info.group==='grass'){
    const {position,shape,index,full,reduced,distant,cropped}=ribbons()
    const cut=species!=='lawn'&&growth<.26
    const draw=level===0?[full+reduced,distant]:level===1?[full,reduced]:
      cut?[full+reduced+distant,cropped]:[0,full]
    return {...selectionData,attributes:{position,shape},index,start:draw[0],count:draw[1]}
  }
  if(species==='vineyard'){
    const {training}=vineyardLayout(options)
    const g=vineTemplate(variant,level,training)
    const [winter,summer,fruit]=g.userData.ranges
    return {...selectionData,training,attributes:g.attributes,index:g.index,start:0,
      count:growth===0?winter:growth<.43?summer:fruit}
  }
  if(info.group==='climber'){
    const shape=climberShape(species,level,options)
    return {...selectionData,...shape,start:0,count:shape.index.count}
  }
  const blossom=Object.hasOwn(flowers,species)
  const shape=blossom?plantShape('wildflowers',flowers[species],seed+variant):
    plantShape(species,variant,seed)
  return {...selectionData,...shape,start:0,count:shape.ranges[level]}
}

// The neutral pose evaluates growth and maturity at the plant's own root.
// It has no distance fades, lighting, gusts or camera-facing offsets.
function herbPose(s){
  const {info,attributes:a,species:name,maturity:age,growth:g,cutHeight,height,drought,wetness}=s
  const basal=!!info.profile.basal,scale=height/info.height,cut=sat(cutHeight/height)
  const sunflower=name==='sunflower',maize=name==='maize',bramble=name==='bramble',lion=name==='dandelion'
  const flowering=info.profile.blooms||bramble||name==='hollyhock'||name==='sage'||
    ['rapeseed','flax','potato','buckwheat'].includes(name)
  const morph=maize?ramp(.682,.99,age)*ramp(.68,.92,g):sunflower?ramp(.62,1,age)*ramp(.68,.92,g):0
  const {position,normal,tint,ripeTint,organ,hinge}=a
  const delta=new Vector3(),ripe=new Color()
  return (i,out)=>{
    const part=organ.getX(i),t=organ.getY(i),side=organ.getZ(i),birth=organ.getW(i)
    const crown=basal&&part===1
    const stage=crown?1:basal?lerp(cut,1,g):g
    const clock=basal&&!crown&&part!==0&&cut<1?g:stage
    if(!stage)return false
    let open=ramp(birth,birth+.19,clock)
    if(flowering){
      const ripeness=age+(info.group==='understory'||info.profile.blooms!==undefined?
        (.51-hinge.getY(i)/info.height)*.27:0)
      if(part===3)open*=ramp(.12,.4,ripeness)*(1-ramp(bramble?.47:lion?.54:.69,bramble?.70:lion?.68:.93,ripeness))
      if(part===4)open*=ramp(bramble?.43:lion?.62:.56,bramble?.70:lion?.78:.88,ripeness)
    }
    if(sunflower&&part>1)open*=lerp(.37,1,ramp(.08,.38,age))
    if(open<1e-5)return false
    const {p,n,c,joint}=out
    p.fromBufferAttribute(position,i)
    n.fromBufferAttribute(normal,i)
    if(morph){
      p.addScaledVector(delta.fromBufferAttribute(a.curl,i),morph)
      n.addScaledVector(delta.fromBufferAttribute(a.curlNormal,i),morph)
    }
    joint.set(hinge.getX(i),hinge.getY(i),hinge.getZ(i))
    p.lerp(joint,1-open)
    const f=sat(p.y/info.height)
    const width=scale*lerp(.25,1,ramp(0,.64,stage))
    const rise=scale*stage*(1-drought*.09)
    p.x*=width;p.z*=width;p.y*=rise
    joint.x*=width;joint.z*=width;joint.y*=rise
    if(part===1)p.y-=t*t*open*(drought*.082+wetness*.025)*height*stage*(basal?.12:1)
    n.y*=width/Math.max(.00001,rise)
    const leafy=name==='potato'||name==='beet'
    const cure=flowering||info.profile.blooms!==undefined
    const yellow=ramp(maize?.61:leafy?.74:cure?.71:name==='reeds'?.54:name==='hay'?.28:.22,
      maize?1.12:leafy?1.19:cure||name==='reeds'?1.02:.86,age+(1-f)*.11)*ramp(.12,.82,stage)
    const mix=bramble&&part===4?ramp(.61,.95,age+t*.055):lerp(yellow,1,sat(drought*(.63+(1-f)*.31+Math.abs(side)*.15)))
    c.fromBufferAttribute(tint,i).lerp(ripe.fromBufferAttribute(ripeTint,i),mix).multiplyScalar(1-.24*wetness)
    out.part=part;out.u=side*.5+.5;out.v=t;out.thin=tint.getW(i)*(1-drought*.33)
    return true
  }
}

function climberPose(s){
  const {attributes:a,growth,wetness,drought,maturity,info}=s
  const factor=s.height/info.height,grape=new Color(0xa34b46),ripe=new Color(),tip=new Vector3()
  return (i,out)=>{
    const part=a.organ.getX(i),start=a.organ.getW(i)
    const open=ramp(start,start+.062,growth)
    if(open<=.00001)return false
    const {p,n,c,joint}=out
    joint.fromBufferAttribute(a.anchor,i)
    p.fromBufferAttribute(a.position,i).lerp(joint,1-open).multiplyScalar(factor)
    joint.lerp(tip.fromBufferAttribute(a.hinge,i),open).multiplyScalar(factor)
    n.fromBufferAttribute(a.normal,i)
    const age=sat(maturity+(.5-start)*.11+.22*drought)
    c.fromBufferAttribute(a.tint,i)
    ripe.fromBufferAttribute(a.ripeTint,i)
    if(part===4)c.lerp(grape,ramp(.43,.62,age)).lerp(ripe,ramp(.56,.82,age))
    else c.lerp(ripe,ramp(s.species==='houseVine'?.80:.63,s.species==='houseVine'?1.125:.98,age))
    c.multiplyScalar(1-.21*wetness)
    out.part=part;out.u=.5+.5*a.organ.getZ(i);out.v=a.organ.getY(i);out.thin=a.tint.getW(i)
    return true
  }
}

function vinePose(s){
  const {attributes:a,variant,training,growth:g,maturity,wetness,drought}=s
  const {position,normal,spur,hinge,organ}=a
  const stage=ramp(0,.91,g),height=s.height/s.info.height
  const start=new Vector3(),tip=new Vector3()
  const fresh=new Color(0x154628),light=new Color(0x8eae37),dry=new Color(0xd58c29)
  const berry=new Color(0x38142e),bloom=new Color(0x514585),red=new Color(0xae4840)
  const cane=new Color(0x9aab40),hue=new Color()
  return (i,out)=>{
    const {p,n,c,joint}=out
    const part=spur.getW(i),birth=hinge.getW(i),tone=organ.getZ(i),ao=organ.getW(i)
    const phase=fract(.3182+.43*variant)
    const fruit=part===3||part===5,wood=part===0||part>=6
    const size=wood?1:ramp(birth,birth+.2,g)
    if(!size)return false
    const tint=fract(birth*73.66+phase*5.18)
    const age=sat(maturity+(tone-.5)*.31+(fruit?(tint-.5)*.35:0))
    start.fromBufferAttribute(spur,i);tip.fromBufferAttribute(hinge,i)
    joint.copy(start).lerp(tip,stage)
    const reach=joint.z
    if(training==='arch')joint.x+=ramp(.72,run,reach)*fixingX
    if(training==='y')joint.x+=ramp(.389,.586,Math.abs(reach))*fixingX
    const weight=fruit?.68+fract(birth*117.53+phase*13.71)*.53:1
    p.fromBufferAttribute(position,i).sub(tip).multiplyScalar(size*weight).add(joint)
    p.multiplyScalar(height);joint.multiplyScalar(height)
    n.fromBufferAttribute(normal,i)
    out.u=organ.getX(i);out.v=organ.getY(i);out.part=part
    out.thin=part===2?.72:part===3?.055:0
    if(wood)c.setHex(part===10?0xb49875:part===6?0x805133:part===7?0x5d5444:0x5a5348)
    else if(part===2){
      const f=ramp(.77,1.75,joint.y/height)
      c.copy(fresh).lerp(light,sat(tone*.38+f*.42+.085)**2)
        .lerp(dry,sat(ramp(.79,1.22,age)*(1-f*.69)+drought*.86))
    }else if(part===3){
      hue.copy(berry).lerp(bloom,tint*.58+tone*.45)
      c.setHex(0x9db744).lerp(red,ramp(.41,.64,age)).lerp(hue,ramp(.43,.75,age))
    }else c.setHex(0x79502c).lerp(cane,ramp(.75,1.6,p.y/height))
    c.multiplyScalar(ao*(1-wetness*.22))
    return true
  }
}

// Convert the same seven ribbon axes and alternate index ranges to a real
// tuft in meters. Preserve the broad blade shoulders and the cropped shoots.
function bladePose(s){
  const {species,seed,variant,growth:g,cutHeight,height,maturity,wetness,drought,attributes:{shape,position}}=s
  const lawn=species==='lawn',art=species==='painterly',profile=s.info.profile
  const phase=fract(.371+.282*variant+seed*.61803398875)
  const green=new Color(profile.fresh),dry=new Color(profile.dry),root=new Color(profile.root),tint=new Color()
  return (i,out)=>{
    const {p,n,c,joint}=out
    const k=shape.getZ(i),side=position.getX(i),ring=position.getY(i)
    const traits=(k+1)*(phase+1.19)
    const age=fract(2.17*traits)-.5,flex=fract(5.33*traits)-.5,roll=fract(7.97*traits)-.5
    const basal=shape.getW(i)<0,ear=!lawn&&k===6&&variant===2?ramp(.55,.95,g):0
    const progress=g+g*(1-g)*(.235*(phase-.5)+age*.34)
    const blade=ramp(.04,.76,progress)
    const variation=age*profile.heightVariation
    const mature=height*lerp((lawn?.955:.825)+variation,1.27+.68*variation,ear)
    const burial=Math.min(.008,height*.08)
    const stubble=Math.min(mature,cutHeight*(1+.065*roll)+Math.min(burial,cutHeight))
    const h=lerp(stubble,mature,progress)*(basal?.88:1)
    if(h<=0)return false
    const axis=Math.atan2(shape.getY(i),shape.getX(i))+phase*6.2831853+Math.atan(roll*.63)
    const x=Math.cos(axis),z=Math.sin(axis)
    const t=ring-(side*roll*1.9+1)*(lawn?.019:.027)*ramp(.82,1,ring)
    const lean=(flex*(lawn?.48:.55)+age*.18+(lawn?.44:.54))*(1-ear*.48)
    const sweep=Math.max(.025,Math.min(2.42,lean*lerp(.74,1,blade)*1.78))
    const angle=t*sweep,arc=h*Math.sin(angle)/sweep
    const rootOffset=basal?flex*.022+.048:(flex*.90+.72)*(lawn?.024:.042)
    const span=rootOffset+h*(1-Math.cos(angle))/sweep
    const turn=t*(1.48*roll+flex*.94)
    const ex=-z*Math.cos(turn)+x*Math.sin(turn),ez=x*Math.cos(turn)+z*Math.sin(turn)
    const shoulder=lerp(1,lawn?.54:art?.60:.63,ramp(.12,.76,t))
    const taper=lawn?.86:lerp(.9,(art?.65:.68)-flex*.16,blade)
    const breadth=lerp(1,shoulder,lerp(.32,1,blade))*lerp(1,taper,ramp(.84,1,t))
    const width=profile.width*.5*((fract(11.13*traits)-.5)*profile.widthVariation+.96)
    const edge=side*width*breadth*(basal?.7:1)
    joint.set(x*rootOffset,-burial,z*rootOffset)
    p.set(x*span+edge*ex,arc-burial,z*span+edge*ez)
    n.set(ez*Math.cos(angle)*.32+ex*side*.21-x*Math.sin(angle)*.21,.81,
      -ex*Math.cos(angle)*.32+ez*side*.21-z*Math.sin(angle)*.21)
    const gold=sat((art?.46:.15)+age*.15+(maturity-.5)*.96+drought*.73)
    tint.copy(green).lerp(dry,sat(gold*(art?.64:1)+(art?ramp(.46,.93,t)*blade*.26:0)))
    c.copy(root).lerp(tint,Math.pow(t,.88)).multiplyScalar((.81+t*.23)*(1-wetness*.24))
    out.part=ear&&t>.68?2:1;out.u=.5+.5*side;out.v=t;out.thin=.45+.36*t
    return true
  }
}

const components=Object.freeze({position:3,normal:3,color:3,uv:2,joint:3,organ:1,transmission:1})
function emptyAttributes(count){
  const result={}
  for(const [key,n] of Object.entries(components)){
    result[key]=key==='organ'?new Uint8Array(count):new Float32Array(count*n)
  }
  return result
}

// Drop invisible organs and vertices outside this tier. A far asset therefore
// owns only far vertices even when its authoring mesh shares a larger buffer.
export function getPlantData(species,options={}){
  const s=getPlantTemplate(species,options)
  const {info,attributes:raw,index,start,count,material,lod,variant}=s
  const pose=info.group==='grass'?bladePose(s):species==='vineyard'?vinePose(s):info.group==='climber'?climberPose(s):herbPose(s)
  const marked=new Int32Array(raw.position.count).fill(-1)
  const refs=index.array
  const state={p:new Vector3(),n:new Vector3(),joint:new Vector3(),c:new Color()}
  const {p,n,joint,c}=state
  let vertices=0
  // Mark hidden vertices with -2. Main-stream data never needs a GPU readback.
  for(let i=start;i<start+count;i++){
    const j=refs[i]
    if(marked[j]===-1)marked[j]=pose(j,state)?vertices++:-2
  }
  const attributes=emptyAttributes(vertices)
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
  for(let j=0;j<marked.length;j++){
    const slot=marked[j]
    if(slot<0)continue
    pose(j,state)
    const k=slot*3
    if(!n.lengthSq())n.set(0,1,0)
    p.toArray(attributes.position,k);n.normalize().toArray(attributes.normal,k)
    c.toArray(attributes.color,k);joint.toArray(attributes.joint,k)
    attributes.organ[slot]=state.part
    attributes.transmission[slot]=state.thin
    attributes.uv[slot*2]=state.u;attributes.uv[slot*2+1]=state.v
    for(let d=0;d<3;d++){
      const v=attributes.position[k+d]
      min[d]=Math.min(v,min[d]);max[d]=Math.max(v,max[d])
    }
  }
  if(!vertices){min.fill(0);max.fill(0)}
  const triangles=[],a=new Vector3(),b=new Vector3()
  for(let i=start;i<start+count;i+=3){
    const x=marked[refs[i]],y=marked[refs[i+1]],z=marked[refs[i+2]]
    if(x<0||y<0||z<0)continue
    const positions=attributes.position
    p.fromArray(positions,x*3)
    a.fromArray(positions,y*3).sub(p);b.fromArray(positions,z*3).sub(p)
    if(a.cross(b).lengthSq()>1e-24)triangles.push(x,y,z)
  }
  // Partial growth can strand the first ring of a shoot (or a small
  // flower at zero area). Reclaim those vertices and tighten the bounds.
  marked.fill(-1)
  let live=0
  for(const slot of triangles)if(marked[slot]<0)marked[slot]=live++
  if(live!==vertices){
    for(const [key,n] of Object.entries(components)){
      const old=attributes[key],compact=new old.constructor(live*n)
      for(let j=0;j<vertices;j++)if(marked[j]>=0){
        for(let d=0;d<n;d++)compact[marked[j]*n+d]=old[j*n+d]
      }
      attributes[key]=compact
    }
    for(let i=0;i<triangles.length;i++)triangles[i]=marked[triangles[i]]
    min.fill(live?Infinity:0);max.fill(live?-Infinity:0)
    for(let i=0;i<live*3;i++){
      const d=i%3,value=attributes.position[i]
      min[d]=Math.min(min[d],value);max[d]=Math.max(max[d],value)
    }
  }
  const indices=live>65535?new Uint32Array(triangles):new Uint16Array(triangles)
  orientFaces(indices,attributes.position,attributes.normal)
  return {species,lod,variant,attributes,components,index:indices,material,bounds:{min,max}}
}

export function createPlantGeometry(species,options={}){
  const data=getPlantData(species,options)
  const g=new BufferGeometry()
  g.name=data.species+' · '+data.lod
  for(const [key,values] of Object.entries(data.attributes)){
    g.setAttribute(key,new BufferAttribute(values,components[key]))
  }
  g.setIndex(new BufferAttribute(data.index,1))
  g.userData={species,lod:data.lod,variant:data.variant,material:data.material}
  g.computeBoundingBox();g.computeBoundingSphere()
  if(!data.index.length){
    g.boundingBox.min.setScalar(0)
    g.boundingBox.max.setScalar(0)
  }
  return g
}

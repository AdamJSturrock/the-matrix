export function random(seed){
  const next=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  next.copy=()=>random(seed)
  return next
}

// Mix signed axes in sequence. XOR of two signed products alone can give
// opposite tiles the very same stream, including all their blade rotations.
export function cellSeed(seed,x,z){
  let h=Math.imul(seed^x,0x9e3779b1)
  h=Math.imul(h^(h>>>16)^z,0x85ebca6b)
  h=Math.imul(h^(h>>>13),0xc2b2ae35)
  return h^(h>>>16)
}

export const finite=(v,label)=>{
  if(!Number.isFinite(v)) throw new TypeError(label+' must be finite')
  return v
}
export const positive=(v,label)=>{
  if(finite(v,label)<=0) throw new RangeError(label+' must be positive')
  return v
}

export function unit(v,label){
  if(finite(v,label)<0||v>1)throw new RangeError(label+' must be in [0,1]')
  return v
}

// Presentation only. The match protocol has already verified the roll. Nothing
// from this module feeds back into the engine, the dice chain or the transcript.
import { Quaternion, Vector3 } from './geometry.js'

const up = new Vector3(0,1,0)
const normals = [null, up, new Vector3(0,0,1), new Vector3(1,0,0),
  new Vector3(-1,0,0), new Vector3(0,0,-1), new Vector3(0,-1,0)]
const turn = (axis,angle) => new Quaternion().setFromAxisAngle(axis,angle)
const mix = (a,b,t) => a+(b-a)*t
export function upFace(q) {
  let best = -Infinity, face = 0
  for (let i=1;i<=6;i++) {
    const y = normals[i].clone().applyQuaternion(q).y
    if (y>best) { best=y; face=i }
  }
  return face
}

function pose(x,z,q,hop=0) {
  // Height of the lowest corner of a rounded die, measured from its center.
  const v = up.clone().applyQuaternion(q.clone().invert())
  const support = .127+(.415-.127)*(Math.abs(v.x)+Math.abs(v.y)+Math.abs(v.z))
  return {x,z,q,hop,lift:support+hop}
}

function rest(face,x,z,yaw) {
  return pose(x,z,turn(up,yaw).multiply(new Quaternion().setFromUnitVectors(normals[face],up)))
}

// Preserve the actual resting poses through a UI refresh, until the next roll.
export function stillDice(faces,poses) {
  const pair = faces[0] ? faces : [5,3]
  if (poses && pair.every((face,i)=>face===upFace(poses[i].q))) return poses
  return [rest(pair[0],-.66,.263,.32),rest(pair[1],.66,.397,-.33)]
}

// A small visual sampler, seeded separately for each die from public data.
function sampler(key) {
  let n=2166136261
  for (const c of key) n=Math.imul(n^c.charCodeAt(0),16777619)
  return (min,max) => {
    n=(Math.imul(1664525,n)+1013904223)>>>0
    return mix(min,max,n/4294967296)
  }
}

function trajectory(start,face,i,key) {
  const pick=sampler(key+'|die-'+i)
  const side=i ? 1 : -1
  const end=rest(face,side*pick(.71,1.04),pick(-.10,.78),pick(-.79,.79))
  // Each die has its own release, spin axis, first contact and restitution.
  // Keep the two centers on separate sides of the tray even during a tumble.
  const delay=pick(0,.105), first=pick(.57,.69), rebound=pick(.53,.63)
  const strikeX=side*pick(.74,1.85), strikeZ=pick(-1.10,1.14)
  const axis=new Vector3(pick(-1,1),pick(-.65,.65),pick(-1,1)).normalize()
  const deflect=new Vector3(axis.z,0,-axis.x).normalize()
  const turns=2*Math.PI*(pick(0,1)<.27 ? 1 : 2)
  const kick=pick(-1.5,1.5)
  const hops=[]
  let time=delay, spin=0, slide=0
  for (let span=first;span>.057;span*=rebound) {
    const twist=span*Math.pow(.61,hops.length)
    const drift=hops.length ? span*Math.pow(.7,hops.length-1) : 0
    hops.push({time,span,spin,twist,slide,drift})
    time+=span
    spin+=twist
    slide+=drift
  }
  function sample(t) {
    if (t<=delay) return start
    if (t>=time) return end
    const h=hops.find(h=>t<h.time+h.span)
    const f=(t-h.time)/h.span
    const u=(h.spin+h.twist*f)/spin
    // Finish the turns about an oblique axis as angular velocity decays.
    // The impact deflection goes to zero as the chosen face settles flat.
    const q=start.q.clone().slerp(end.q,u)
      .premultiply(turn(axis,turns*u))
      .premultiply(turn(deflect,kick*Math.sin(Math.PI*u)))
    const b=(h.slide+h.drift*f)/slide
    const x=h===hops[0] ? mix(start.x,strikeX,f) : mix(strikeX,end.x,b)
    const z=h===hops[0] ? mix(start.z,strikeZ,f) : mix(strikeZ,end.z,b)
    return pose(x,z,q,13*h.span*h.span*f*(1-f))
  }
  const impacts=hops.map(h=>({time:h.time+h.span,power:1.28*h.span/first}))
  return {time,sample,impacts}
}

export function diceThrow(start,faces,hash='') {
  const tracks=faces.map((face,i)=>trajectory(start[i],face,i,hash+'|'+faces.join(',')))
  const duration=Math.max(...tracks.map(d=>d.time))
  return {
    duration,
    impacts:tracks.flatMap(d=>d.impacts).sort((a,b)=>a.time-b.time),
    sample:progress=>tracks.map(d=>d.sample(progress*duration)),
  }
}

import {policy} from './activation.mjs'

// Each corner needs a full second of steady pointing. Use capture timestamps
// and the same maximum gap between frames as activation (230 ms).
export class Calibration {
 first=null
 anchor=null

 update(a,t,pref){
  const m=this.first,anchor=this.anchor
  const valid=a?.aim&&a.side!=='any'&&a.gap>=pref.pinch/100+.14&&
    (m?a.x-m.x>=.19&&a.y-m.y>=.19:a.x<.7&&a.y<.7)
  if(!valid||!Number.isFinite(t)||(anchor&&t<=anchor.last)){
   this.anchor=null
   return {progress:null}
  }
  if(!anchor||t-anchor.last>policy.gap||a.side!==anchor.side||
     Math.hypot(a.x-anchor.x,a.y-anchor.y)>.026){
   this.anchor={x:a.x,y:a.y,side:a.side,start:t}
  }
  this.anchor.last=t
  const progress=Math.min(1,(t-this.anchor.start)/1000)
  if(progress<1)return {progress}

  const {x,y}=this.anchor
  this.anchor=null
  if(!m){
   this.first={x,y}
   return {progress}
  }
  pref[pref.zoom?'zoomZone':'zone']={x0:Math.max(.01,m.x),x1:Math.min(.99,x),y0:Math.max(.01,m.y),y1:Math.min(.99,y)}
  pref.gain=100
  return {progress,done:true}
 }
}

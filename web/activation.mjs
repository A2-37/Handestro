// Only the explicit Start button enables this check. Never infer consent from
// a pose. A hand has to be clear over several fresh, consecutive frames.
import {inspectHand} from './gestures.mjs'
import {observe} from './swipe.mjs'
export const policy=Object.freeze({settle:80,gap:230,palm:1100,off:2200})
const slideGraceMs=400
const distance=(a,b,aspect)=>Math.hypot((a.palmX-b.palmX)*aspect,a.palmY-b.palmY)
const no=(pose='El bekleniyor',progress=0,lost=false)=>({active:false,pose,progress,lost})
const clear=(h,aspect,threshold=.55)=>{
  if(!Number.isFinite(h?.score)||h.score<threshold||h.score>1)return null
  const a=inspectHand(h,aspect)
  return a&&a.side!=='any'?a:null
}
export class ActivationGate {
 constructor(){this.reset()}
 reset(){
  this.overlap=false;this.seen=-Infinity;this.owner=null;this.last=-Infinity
  this.since=null;this.n=0;this.active=false
 }
 update(hands,t,aspect=16/9,selection='any',allowPair=false,slides=false){
  const stop=(hint)=>{
   const lost=this.active
   this.reset()
   return no(hint,0,lost)
  }
  if(!Number.isFinite(t)||!Array.isArray(hands)||!Number.isFinite(aspect)||aspect<.2||aspect>5)return stop()
  if(t<=this.last||this.last!==-Infinity&&t-this.last>policy.gap)return stop()
  if(slides&&this.active&&!(allowPair&&hands.length===2)){
   // Slide recognition has its own same-hand trajectory check. A different
   // hand can begin a NEW gesture but can never complete the other one.
   // Keep requiring fresh frames, even during a short edge-on occlusion.
   if(t-this.seen>slideGraceMs)return stop()
   if(hands.length>1){
    // A single overlapping duplicate can appear when the palm turns.
    // Drop both, including the partial motion. Two distinct hands or a
    // sustained overlap lock control just as before.
    const [a,b]=hands.map(h=>inspectHand(h,aspect))
    if(hands.length!==2||this.overlap||!a||!b||
       distance(a,b,aspect)>.88*Math.min(a.size,b.size)||
       ![a,b].some(v=>v.side===this.owner.side&&distance(v,this.owner,aspect)<v.size))return stop()
    this.overlap=true;this.last=t
    return {active:true,justActivated:false,occluded:true}
   }
   this.overlap=false
   const h=hands[0],a=inspectHand(h,aspect)
   const visible=!!a&&a.side!=='any'&&Number.isFinite(h.score)&&h.score>=.50
   this.last=t
   if(visible){this.seen=t;this.owner=a}
   return {active:true,justActivated:false,occluded:!visible}
  }
  if(hands.length!==1&&!(allowPair&&hands.length===2))return stop(hands.length?'Tek el göster':'El bekleniyor')
  const pair=hands.length===2
  const values=hands.map(h=>clear(h,aspect,(this.active&&selection==='any'&&!pair) ? .50 : .61))
  if(values.some(a=>!a))return stop('Elini net göster')
  if(pair&&(values[0].side===values[1].side||
      distance(...values,aspect)<Math.max(.105,.95*Math.min(...values.map(v=>v.size)))))
    return stop('Ellerini ayır')
  const side=this.owner?.side||selection
  const a=side==='any'?values[0]:values.find(v=>v.side===side)
  if(!a)return stop(side==='Right'?'Sağ el bekleniyor':'Sol el bekleniyor')
  if(this.owner&&(distance(a,this.owner,aspect)>Math.max(.106,1.19*a.size)||Math.abs(a.size/this.owner.size-1)>.60))
    return stop()
  this.owner=a;this.last=t;this.seen=t
  if(this.active)return {active:true,justActivated:false}
  this.since??=t
  this.n++
  if(t-this.since<policy.settle||this.n<3)return no('El algılandı',Math.min(.99,(t-this.since)/policy.settle))
  this.active=true
  return {active:true,justActivated:true}
 }
}

// A steady palm in the centre toggles commands. The camera is still running.
// Holding it in the upper-right area deliberately stops the actual stream.
// A sustained palm cannot retrigger, even if a few frames go missing.
export function palmShown(h,a,k){
 if(!a)return false
 if(a.open)return true
 if(a.v||a.aim||a.tilt||a.folded||a.gap<=.48||a.middleGap<=.48)return false
 // Four fingers may be together. Require a camera-facing palm in that case.
 const p=observe(h,a,0,k)
 return !!p?.front&&p.extended===4
}
export class PalmSwitch {
 constructor(){this.reset()}
 reset(latched=false){
  this.base=null;this.last=-Infinity;this.latched=latched;this.released=null
 }
 update(hands,t,aspect=16/9){
  const empty={action:null,progress:0}
  if(!Number.isFinite(t)||!Array.isArray(hands)||!Number.isFinite(aspect)||aspect<.2||aspect>5){
   this.base=null;this.released=null;return empty
  }
  const dt=t-this.last;this.last=t
  if(dt<=0||dt>policy.gap){this.base=null;this.released=null}
  if(dt<=0)return empty
  const a=hands.length===1?clear(hands[0],aspect,.60):null
  const visible=palmShown(hands[0],a,aspect)
  if(this.latched){
   if(visible||hands.length>1)this.released=null
   else {
    this.released??=t
    if(t-this.released>=(a?240:560)){this.latched=false;this.released=null}
   }
   return {...empty,latched:this.latched}
  }
  // Permit only a brief uncertain observation, never an opposite hand or
  // another pose, and never finish a timer on an uncertain frame.
  if(!a&&hands.length<=1&&this.base&&t-this.base.last<=125){
   return {...empty,zone:this.base.zone,elapsed:this.base.last-this.base.t,progress:this.base.progress}
  }
  const zone=visible&&a.size>=.032?
   a.palmX>=.76&&a.palmY<=.41?'off':
   Math.abs(a.palmX-.5)<=.155&&a.palmY>=.23&&a.palmY<.78?'toggle':null
   :null
  if(!zone){this.base=null;return empty}
  if(!this.base||this.base.zone!==zone||this.base.side!==a.side||
    distance(a,this.base,aspect)>Math.max(.028,.43*a.size)||Math.abs(a.size/this.base.size-1)>.36||
    Math.hypot((a.x-this.base.x)*aspect,a.y-this.base.y)>Math.max(.047,.39*a.size))
   this.base={...a,t,n:0,zone}
  this.base.n++
  const elapsed=t-this.base.t
  const progress=Math.min(1,elapsed/(zone==='off'?policy.off:policy.palm))
  this.base.last=t;this.base.progress=progress
  if(progress===1&&this.base.n>=(zone==='off'?12:7)){
   this.reset(true)
   return {action:zone,zone,progress}
  }
  return {action:null,zone,progress,elapsed}
 }
}

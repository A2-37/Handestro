// Reserve only an open-palm stroke. Ordinary pointer, press and drag
// tracking retain the strict desktop gate, including immediate button-up.
// No mouse command can be sent in the reserved interval.
import {GestureEngine,inspectHand,navigationHands} from './gestures.mjs'
import {observe} from './swipe.mjs'

export class DesktopNavigation {
 constructor(){this.motion=new GestureEngine();this.silentUntil=-Infinity;this.reset()}
 reset(){
  this.motion.reset();this.active=false;this.mouseSide=null
  this.ready=null;this.last=-Infinity
 }
 update(hands,t,aspect,{enabled=false,busy=false,owner=null,pairs=false}={}){
  // Do not use the opening of a pinch/drag as the beginning of a swipe.
  if(enabled&&busy&&Number.isFinite(t)){
   this.reset();this.silentUntil=t+500;return null
  }
  if(t<this.silentUntil)return null
  if(!enabled||busy||!Array.isArray(hands)||!Number.isFinite(t)||
     hands.length>2||(hands.length>1&&pairs)){
   this.reset();return null
  }
  if(t<=this.last||t-this.last>230)this.reset()
  this.last=t
  hands=navigationHands(hands,aspect)
  const h=hands.length===1?hands[0]:null
  const a=inspectHand(h,aspect)
  const sample=observe(h,a,t,aspect)
  if(!this.active){
   if(!sample?.ready||a.v||a.aim||a.size<.03)return null
   this.active=true
   this.mouseSide=owner||a.side
  }
  // A turning hand can look like a V or a pinch. Hand back the pointer
  // only after a clear, sustained target from the ORIGINAL pointing hand.
  const intent=a&&a.side===this.mouseSide&&h.score>=.64?
    a.folded&&!a.tilt?'fist':a.aim&&a.gap>.46?'point':
    a.v&&a.gap>.46&&sample?.face>.22&&sample.extended===2?'v':null:null
  if(!intent)this.ready=null
  else{
   if(this.ready?.kind!==intent)this.ready={kind:intent,t,n:0}
   this.ready.n++
   if(this.ready.n>=4&&t-this.ready.t>=260){
    this.reset()
    return null
   }
  }
  const out=this.motion.update(hands,t,{mode:'slides',aspect})
  for(const event of out.events){
   if(event.type==='next')event.type='forward'
   else if(event.type==='prev')event.type='back'
  }
  if(!out.events.length&&out.pose==='Sunuma hazır')
   out.pose=intent?'İmleç hazırlanıyor':'Gezinme · İmleç için işaret et'
  return out
 }
}

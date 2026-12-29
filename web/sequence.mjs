// A compact 600 ms hand-motion history. Coordinates are transient: keep shape,
// orientation and relative movement only in a saved 16 x 24 example.
import {inspectHand} from './gestures.mjs'
import {sample} from './learn.mjs'
import {observe} from './swipe.mjs'
const clip=v=>Math.min(4,Math.max(-4,Math.round(v*1000)/1000))
export const names={idle:'Doğal',point:'İşaret',pinch:'Kıstırma',v:'V işareti',next:'İleri',prev:'Geri'}
// Finger travel normal to the wrist → middle knuckle axis. The swipe
// detector's bend is in camera axes, so a wrist roll changes that value
// even if no finger has moved relative to the palm.
function lateral(lm,o,aspect){
 if(!o.fingers)return 0
 const axisX=(o.side==='Right'?1:-1)*(lm[9][0]-lm[0][0])*aspect
 const axisY=lm[9][1]-lm[0][1], length=Math.hypot(axisX,axisY)
 const {dx,dy}=o.fingers
 const values=dx.map((v,i)=>(axisX*dy[i]-axisY*v)/length).sort((a,b)=>a-b)
 return (values[1]+values[2])/2
}
export function descriptor(h,t,aspect=16/9){
 if(!Number.isFinite(t)||!Number.isFinite(aspect)||!h||!(h.score>=.65))return null
 const a=inspectHand(h,aspect),f=sample(h,aspect),o=observe(h,a,t,aspect)
 if(!a||!f||!o)return null
 const row=[...f.slice(0,8),...f.slice(11,15),a.rawGap,a.projectedGap,o.face,o.extended/4,
   o.fingers?.bend??0,lateral(h.lm,o,aspect),o.fingers?.tip??0,o.side==='Right'?1:-1,
   (h.lm[8][0]-h.lm[5][0])*aspect/a.size,(h.lm[8][1]-h.lm[5][1])/a.size]
 if(!row.every(Number.isFinite))return null
 return {t,row,x:a.palmX*aspect,y:a.palmY,size:a.size,side:o.side,aspect,a,score:h.score}
}
export class Sequence{
 constructor(){this.clear()}
 clear(){this.buffer=[];this.last=null}
 push(h,t,aspect=16/9){
  const d=descriptor(h,t,aspect),prev=this.last
  if(!d){this.clear();return null}
  if(prev&&(prev.side!==d.side||t<=prev.t||t-prev.t>150||Math.abs(aspect-prev.aspect)>.05||
    d.size/prev.size<.5||d.size/prev.size>2||Math.hypot(d.x-prev.x,d.y-prev.y)>2.1*prev.size))this.clear()
  this.buffer.push(d);this.last=d
  while(this.buffer.length>2&&(t-this.buffer[1].t>600||this.buffer.length>90))this.buffer.shift()
  return d
 }
 window(){
  const a=this.buffer,end=this.last
  if(!end||a.length<7||end.t-a[0].t<240)return null
  const x=[];let j=0,origin
  for(let i=0;i<16;i++){
   const at=end.t-(15-i)*40
   while(j+1<a.length&&Math.abs(at-a[j+1].t)<Math.abs(at-a[j].t))j++
   const f=a[j];origin??=f
   x.push([...f.row,(f.x-origin.x)/origin.size,(f.y-origin.y)/origin.size].map(clip))
  }
  return x
 }
}
// Freeze the end of a successful stroke before the user returns to rest.
// One independent training record per completed step, never individual frames.
export class LessonClip{
 constructor(){this.timeline=new Sequence();this.x=null;this.matched=false}
 add(h,t,aspect,hit=false){
  const d=this.timeline.push(h,t,aspect)
  if(!d||this.matched)return
  const x=this.timeline.window()
  if(x){this.x=x;if(hit)this.matched=true}
 }
}
export function clearPose(d){
 if(!d||d.score<.86)return null
 const a=d.a
 if(a.folded||a.open||a.tilt)return null
 if(!a.v&&a.leftShape&&a.gap<=.245&&a.projectedGap<.17&&a.middleGap>.55)return 'pinch'
 if(a.gap<.52||a.middleGap<.5)return null
 if(a.v)return 'v'
 if(a.aim)return 'point'
 return null
}
export function chooseIntent(prior,advice,a,limit=.32){
 // A strict geometry + stable high confidence TCN can resolve an abstention
 // of an existing personal model. It cannot relax the physical thresholds.
 if(prior!=='unknown'||!a||a.folded||a.open||a.tilt||!advice?.stable||
   !Number.isFinite(advice.confidence)||advice.confidence<.95||advice.confidence>1||
   !Number.isFinite(limit))return prior
 const label=advice.label
 if(advice.covered&&!advice.covered.includes(label))return prior
 const apart=Math.max(.52,limit+.14)
 if(label==='point'&&a.aim&&a.gap>apart&&a.middleGap>apart)return label
 if(label==='v'&&a.v&&a.gap>apart&&a.middleGap>apart)return label
 // leftShape already checks reach, index separation and folded fingers.
 // The middle-finger margin exceeds pinchGeometry's contact requirements.
 if(label==='pinch'&&!a.v&&a.leftShape&&a.gap<=Math.min(.32,limit)&&a.middleGap>.52&&a.projectedGap<=.18)return label
 return prior
}
export function veto(advice,label){
 return !!(advice?.stable&&Number.isFinite(advice.confidence)&&advice.confidence>=.94&&
   advice.confidence<=1&&advice.label==='idle'&&advice.covered?.includes(label))
}
export function motionEvent(events){
 const e=events.find(e=>['next','forward','back','prev'].includes(e.type))
 if(e)return ['next','forward'].includes(e.type)?'next':'prev'
 return null
}

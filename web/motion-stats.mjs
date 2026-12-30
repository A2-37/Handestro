// Training telemetry only. This module never issues a command, modifies the
// recognizer's track or selects samples for training or scoring.
import {observe,swipeGapMs} from './swipe.mjs'

const rounded=n=>Number(n.toFixed(4))
function median(values){
 if(!values.length)return null
 values.sort((a,b)=>a-b)
 const i=values.length>>1
 return rounded((values[i]+values[(values.length-1)>>1])/2)
}
const merge=(old,value)=>old==null||old===value?value:'mixed'

// Count all processed frames in the recorded window, including those for
// which the hand was lost. Export no exception strings or device metadata.
export function pipelineStats(){
 let requested,active,version,delegate,frames=0,fallbackFrames=0,missingFrames=0
 const times=[]
 function add(p){
  if(!['hybrid','standard'].includes(p?.requested)||!['opencv','standard','fallback'].includes(p.active)){
   missingFrames++
   return
  }
  frames++
  requested=merge(requested,p.requested)
  active=merge(active,p.active)
  if(['CPU','GPU'].includes(p.delegate))delegate=merge(delegate,p.delegate)
  if(p.active==='fallback')fallbackFrames++
  if(typeof p.version==='string'&&/^\d+(?:\.\d+){1,3}(?:-dev)?$/.test(p.version))
   version=merge(version,p.version)
  if(Number.isFinite(p.ms)&&p.ms>=0)times.push(p.ms)
 }
 function summary(){
  if(!frames)return undefined
  return {requested,active,...(delegate?{delegate}:{}),version:version??null,medianMs:median(times),fallbackFrames,frames,missingFrames}
 }
 return {add,summary}
}

// Counts are descriptive. Positive travel is the direction requested in
// the current exercise. Relative finger travel subtracts knuckle motion.
// The maxima are measured independently, not evidence of a valid stroke.
export function motionStats(step){
 const stats={expectedFrames:0,oppositeFrames:0,noHandFrames:0,multipleFrames:0,
   lowQualityFrames:0,readyFrames:0,readyPairs:0,backFrames:0,fingerFrames:0,
   maxPalmTravel:null,maxReversePalmTravel:null,maxFingerTravel:null,maxReverseFingerTravel:null}
 let previous=null,starts=[]
 function clear(){previous=null;starts=[]}
 function travel(key,value){
  if(Number.isFinite(value))stats[key]=Math.max(stats[key]??0,rounded(value))
 }
 function add(count,h,a,ts,aspect){
  if(count>1){stats.multipleFrames++;clear();return}
  if(!count){stats.noHandFrames++;clear();return}
  const q=observe(h,a,ts,aspect)
  if(!q){stats.lowQualityFrames++;clear();return}
  // The requested axis is the same for both hands. Never compare two
  // different hands or carry a sample across a tracking interruption.
  if(previous&&(q.side!==previous.side||ts<=previous.t||ts-previous.t>swipeGapMs||
    Math.abs(q.aspect-previous.aspect)>.045||q.s/previous.s<.47||q.s/previous.s>2.12))clear()
  const d=step==='next'?-1:1
  const palm=previous?d*(q.x-previous.x)/q.s:0
  const fingers=previous?.screen&&q.screen?d*(q.screen.bend-previous.screen.bend):0
  if(palm<-.065||(Math.abs(palm)<=.065&&fingers<-.065))stats.oppositeFrames++
  else stats.expectedFrames++
  if(q.ready)stats.readyFrames++
  if(q.face<=-.16&&q.extended>=2)stats.backFrames++
  if(q.fingers)stats.fingerFrames++
  if(q.ready&&previous?.ready&&ts-previous.t<=160){
   stats.readyPairs++
   starts.push(previous)
  }
  starts=starts.filter(s=>ts-s.t<=850).slice(-89)
  for(const s of starts){
   const dt=ts-s.t
   if(dt>=105){
    const delta=d*(q.x-s.x)/((s.s+q.s)/2)
    travel('maxPalmTravel',delta)
    travel('maxReversePalmTravel',-delta)
   }
   if(dt>=75&&dt<=440&&s.fingers&&q.fingers){
    const delta=d*median(q.screen.dx.map((v,i)=>v-s.screen.dx[i]))
    travel('maxFingerTravel',delta)
    travel('maxReverseFingerTravel',-delta)
   }
  }
  previous=q
 }
 return {add,summary:()=>({...stats})}
}

// Describe the image checks used by inspectHand only if the tips are close
// on screen. These dimensions are independent of the world-fit tip gap.
// An adjusted point already passed all three checks. No landmarks stored.
export function measureContact(h,a,f,aspect){
 const {rawGap,projectedGap,contactAdjusted,middleGap,leftShape,size}=a
 const otherFingersBent=Math.max(f[1],f[2],f[3])<1.39
 const row={rawGap,projectedGap,contactAdjusted,middleGap,leftShape,otherFingersBent}
 if(projectedGap>.18||contactAdjusted)return row
 const p=h.lm
 if([0,4,8].every(i=>Number.isFinite(p[i][2]))){
  const z=i=>(p[i][2]-p[0][2])*aspect/size
  const thumb=z(4),index=z(8)
  row.depthMissing=Math.max(Math.abs(thumb),Math.abs(index))<=.04
  row.depthMismatch=Math.abs(thumb-index)>=.25
 }else row.depthMissing=true
 const dx=(i,j)=>(p[i][0]-p[j][0])*aspect,dy=(i,j)=>p[i][1]-p[j][1]
 const len=(i,j)=>Math.hypot(dx(i,j),dy(i,j))
 const thumb=len(4,3),index=len(8,7)
 row.segmentsShort=Math.min(thumb,index)<=.06*size
 row.notConverging=!row.segmentsShort&&(dx(4,3)*dx(8,7)+dy(4,3)*dy(8,7)>=-.10*thumb*index||
    len(3,7)<=Math.max(.26,1.75*projectedGap)*size)
 return row
}

// Only derived counts leave the clip. These conditions can overlap and do
// not claim to explain every veto of the 3D contact correction.
export function contactStats(contact){
 if(!contact.length)return undefined
 const near=contact.filter(v=>v.projectedGap<=.18)
 return {
  rawGapMedian:median(contact.map(v=>v.rawGap)),
  projectedGapMedian:median(contact.map(v=>v.projectedGap)),
  adjustedFrames:contact.filter(v=>v.contactAdjusted).length,
  nearTipsFrames:near.length,
  nearTipsOpenFingers:near.filter(v=>!v.otherFingersBent).length,
  nearTipsShapeMismatch:near.filter(v=>!v.leftShape).length,
  nearTipsMiddleClose:near.filter(v=>v.middleGap<=.52).length,
  nearTipsDepthMissing:near.filter(v=>v.depthMissing).length,
  nearTipsDepthMismatch:near.filter(v=>v.depthMismatch).length,
  nearTipsSegmentsShort:near.filter(v=>v.segmentsShort).length,
  nearTipsNotConverging:near.filter(v=>v.notConverging).length
 }
}

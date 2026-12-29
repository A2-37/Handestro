import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture} from './fixtures.mjs'
import {inspectHand,GestureEngine} from '../web/gestures.mjs'
import {sample,accept,fit,predict,labels,safeNegative} from '../web/learn.mjs'

// A controlled disagreement between two landmark estimates, not a replay
// of a physical pinch. Both estimates remain in their native coordinate units.
const aspect=16/9
function measured(pose='pinch',size=.083,depth=.435,jitter=0){
  const h=fixture(pose,.5,.55,size,aspect)
  h.lm[4][2]=-.14*size/aspect
  h.lm[8][2]=-.12*size/aspect
  h.lm[6][0]+=jitter*size/aspect
  h.world=h.lm.map(([x,y])=>[(x-.5)*aspect*.08/size,(y-.55)*.08/size,0])
  h.world[4][2]=.08*depth
  return h
}
test('A bounded world depth discrepancy is discounted only on converging fingertips with usable image depth',()=>{
 for(const size of [.041,.083,.19])for(const flip of [false,true]){
  const h=measured('pinch',size)
  if(flip){
   for(const p of h.lm)p[0]=1-p[0]
   for(const p of h.world)p[0]*=-1
  }
  const a=inspectHand(h)
  assert.ok(Math.abs(a.rawGap-.44)<.005)
  assert.ok(a.contactAdjusted && a.gap<.20 && a.gap>a.projectedGap)
  assert.equal(sample(h)[4],a.gap)
  assert.ok(accept('pinch',h))
  assert.equal(safeNegative(sample(h)),false)
 }
})
test('Projected overlap, depth disagreement in both estimates, open or parallel fingers and close middle tips stay rejected',()=>{
 for(const change of [
  h=>{h.lm[4][2]=h.lm[8][2]=0},
  h=>{delete h.lm[4][2]},
  h=>{h.lm[4][2]=-.037},
  h=>{h.world[4][2]=.048},
  h=>{h.lm[4][0]+=.02},
  h=>{h.lm[3]=h.lm[7].slice()},
  h=>{h.lm[12]=h.lm[4].slice()},
  h=>{h.world[12]=h.world[4].slice()},
 ]){
  const h=measured();change(h)
  const a=inspectHand(h)
  assert.equal(a.contactAdjusted,false)
  assert.equal(a.rawGap,a.gap)
  assert.equal(accept('pinch',h),false)
 }
 for(const pose of ['fist','v','point','right','open','side']){
  const h=measured(pose)
  assert.equal(inspectHand(h).contactAdjusted,false)
  assert.equal(accept('pinch',h),false)
 }
})
test('A profile fitted on consistent data can use a supported depth correction, with normal point and release guards',()=>{
 const clips=[1,2,3].flatMap(round=>labels.map(label=>({
  round,label,frames:Array.from({length:17},(_,j)=>sample(measured(label==='idle'?'fist':label,.08,0,(j+round*21)*.0003)))
 })))
 const model=fit(clips).model
 assert.ok(model)
 const h=measured()
 assert.equal(predict(model,sample(h)).label,'pinch')
 const engine=new GestureEngine()
 let t=0
 function feed(hand,n){
  const intent=predict(model,sample(hand)).label
  return Array.from({length:n},()=>engine.update([hand],t+=40,{intent}).events)
    .flat().map(e=>e.type).filter(v=>v!=='move')
 }
 const point=measured('point',.083,0)
 assert.deepEqual(feed(h,14),[])
 assert.deepEqual(feed(point,8),[])
 assert.deepEqual(feed(h,4),[])
 assert.deepEqual(feed(point,5),['click'])
})

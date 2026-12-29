import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture,stroke} from './fixtures.mjs'
import {motionStats,measureContact,contactStats,pipelineStats} from '../web/motion-stats.mjs'
import {guidance,pipelineLabel} from '../web/report.mjs'
import {inspectHand} from '../web/gestures.mjs'
import {sample} from '../web/learn.mjs'
import {SwipeEngine} from '../web/swipe.mjs'

test('Stroke summaries are symmetric and do not alter decisions or expose hand tracks',()=>{
 const results=[]
 for(const type of ['next','prev']){
  const stats=motionStats(type),engine=new SwipeEngine(),events=[]
  for(let i=0;i<20;i++){
   const h=stroke(type,i),a=inspectHand(h),t=i*40
   const before=JSON.stringify([h,a])
   stats.add(1,h,a,t,16/9)
   assert.equal(JSON.stringify([h,a]),before)
   const action=engine.update(h,a,t,16/9)
   if(action)events.push(action)
  }
  const m=stats.summary()
  assert.deepEqual(events,[type])
  assert.equal(m.expectedFrames,20)
  assert.equal(m.oppositeFrames,0)
  assert.ok(m.readyPairs>0&&m.backFrames>0&&m.fingerFrames>0)
  assert.ok(m.maxPalmTravel>1&&m.maxReversePalmTravel===0)
  assert.ok(Object.values(m).every(v=>v===null||Number.isFinite(v)))
  results.push(m)
 }
 assert.deepEqual(...results)
})

test('Missing, multiple and low confidence frames are distinguished, either hand can hold still',()=>{
 const m=motionStats('next')
 const step={step:'next',swipe:true,transitions:[]}
 function add(h,t){m.add(1,h,inspectHand(h),t,16/9)}
 add(stroke('next',0),0)
 m.add(0,null,null,40,16/9)
 m.add(2,null,null,80,16/9)
 add({...stroke('next',1),score:.3},120)
 add(stroke('next',14),160)
 assert.match(guidance(step,m.summary()),/Başlangıç/)
 for(let i=0;i<3;i++)add(stroke('prev',i),200+i*40)
 const s=m.summary()
 assert.equal(s.noHandFrames,1)
 assert.equal(s.oppositeFrames,0)
 assert.equal(s.expectedFrames,5)
 assert.equal(s.multipleFrames,1)
 assert.equal(s.lowQualityFrames,1)
 assert.equal(s.maxPalmTravel,null)
 assert.equal(s.maxFingerTravel,0)
 assert.doesNotMatch(guidance(step,s),/diğer eli/)
})
test('Coaching measures the actual movement, never the hand label',()=>{
 for(const side of ['Left','Right']){
   const stats=motionStats('next')
   for(let i=0;i<10;i++){
     const h={...fixture('open',.33+.035*i),handed:side}
     stats.add(1,h,inspectHand(h),i*40,16/9)
   }
   const s=stats.summary()
   assert.equal(s.oppositeFrames,9)
   assert.ok(s.maxReversePalmTravel>2)
   assert.match(guidance({step:'next',swipe:true,transitions:[]},s),/ters yönde/)
 }
})

test('Contact checks distinguish depth, silhouette and finger orientation without recording coordinates',()=>{
 const get=h=>measureContact(h,inspectHand(h),sample(h),16/9)
 const h=fixture('pinch')
 const a=get(h)
 h.lm[4][2]=.04
 h.lm[3][0]=h.lm[4][0]
 h.lm[3][1]=h.lm[4][1]-.03
 const b=get(h)
 const s=contactStats([a,b,get(fixture('fist')),get(fixture('point'))])
 assert.equal(s.nearTipsFrames,3)
 assert.equal(s.nearTipsDepthMismatch,1)
 assert.equal(s.nearTipsDepthMissing,2)
 assert.equal(s.nearTipsShapeMismatch,1)
 assert.equal(s.nearTipsMiddleClose,1)
 assert.equal(s.nearTipsNotConverging,1)
 assert.ok(Object.values(s).every(Number.isFinite))
 assert.equal(contactStats([]),undefined)
})

test('Pipeline signal is based on observations, handles mixed clips and omits raw errors',()=>{
 const p=pipelineStats()
 p.add(undefined)
 assert.equal(p.summary(),undefined)
 const data={requested:'hybrid',active:'opencv',version:'4.12.0',ms:2.4}
 p.add(data)
 p.add({...data,active:'fallback',version:null,reason:'private path',ms:1.2})
 assert.deepEqual(p.summary(),{requested:'hybrid',active:'mixed',version:'4.12.0',
   medianMs:1.8,frames:2,fallbackFrames:1,missingFrames:1})
 const row=(active,n=0)=>({round:3,pipeline:{active,fallbackFrames:n}})
 assert.match(pipelineLabel([{round:3,pipeline:p.summary()}]),/Karma.*1 karede yedek.*Eksik/)
 assert.match(pipelineLabel([row('standard')]),/Standart/)
 assert.match(pipelineLabel([row('opencv')]),/OpenCV/)
 assert.match(pipelineLabel([row('opencv'),row('fallback',35)]),/Karma.*35 karede/)
 assert.match(pipelineLabel([row('fallback',1)]),/Standart işleme geçildi/)
 assert.equal(pipelineLabel([{round:3}]),'')
})

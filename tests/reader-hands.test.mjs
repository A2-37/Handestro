import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fixture,stroke} from './fixtures.mjs'
import {ReaderHands} from '../web/reader-hands.mjs'
import {labels} from '../web/reader-controls.mjs'
import {languages} from '../web/languages.mjs'
function rig(live=false,side='Right'){
 const g=new ReaderHands(),out=[]
 let time=0
 function send(hands,ms=40){
  const result=g.update(hands,time+=ms,16/9,live)
  out.push(result)
  return result
 }
 const h=(pose,x=.51,y=.55)=>({...fixture(pose,x,y),handed:side})
 function hold(pose,n=8,...args){
  for(let i=0;i<n;i++)send(pose?[h(pose,...args)]:[])
  return out.at(-1)
 }
 return {g,h,out,send,hold}
}
test('Reader controls cover all locales without overwriting existing labels',()=>{
 for(const [lang,t] of Object.entries(languages)){
  const map=labels(lang)
  for(const [key,value] of Object.entries(map)){
   assert.ok(value.length>0&&!Object.hasOwn(t,key),lang+' '+key)
   if(lang!=='en')assert.notEqual(value,labels('en')[key])
  }
 }
})
for(const side of ['Left','Right']){
 test(side+' can point and select exactly once per completed pinch in interactive HTML',()=>{
  const {hold,out}=rig(true,side)
  const start=hold('point').cursor
  assert.ok(start)
  hold('pinch',5)
  hold('point')
  assert.deepEqual(out.filter(s=>s.press).map(s=>s.press),[start])
  assert.ok(!out.some(s=>s.turn||s.pan||s.action))
  assert.equal(hold(null,1).cursor,undefined)
 })
 test(side+' selects no static page targets and can pan enlarged content',()=>{
  const {hold,out}=rig(false,side)
  hold('point')
  hold('pinch',4)
  hold('point')
  hold('pinch',14)
  for(let i=0;i<10;i++)hold('pinch',1,.51+i*.01)
  hold('point')
  assert.ok(out.some(s=>s.pan?.x<0))
  assert.ok(!out.some(s=>s.turn||s.press||s.action))
  assert.equal(out.at(-1).pan,undefined)
 })
 test(side+' can rotate in interactive HTML without selecting on release or after tracking loss',()=>{
  const {hold,out}=rig(true,side)
  hold('point')
  for(let i=0;i<12;i++)hold('pinch',1,.51+i*.011,.55-i*.008)
  const turned=out.filter(s=>s.turn)
  assert.ok(turned.length>3&&turned.every(s=>s.turn.yaw>0&&s.turn.pitch<0))
  hold('point',8,.63,.46)
  hold('pinch',4,.63,.46)
  hold(null,1)
  hold('point',8,.63,.46)
  assert.equal(out.filter(s=>s.turn).length,turned.length)
  assert.ok(!out.some(s=>s.press||s.pan||s.action))
 })
}
test('V moves reading position down and up and does not turn a page',()=>{
 for(const live of [false,true]){
  const {hold,out}=rig(live)
  hold('v',6)
  for(const sign of [1,-1])for(let i=0;i<8;i++)hold('v',1,.5,.55+sign*.02*i)
  assert.ok(out.some(s=>s.wheel>0)&&out.some(s=>s.wheel<0))
  assert.ok(!out.some(s=>s.turn||s.pan||s.press||s.action||s.cursor))
 }
})
test('A stationary centre palm pauses until released and held again. Top-right stops the camera.',()=>{
 const {g,out,hold,send}=rig(true)
 hold('open',38);assert.ok(g.paused)
 send([],430);hold(null,17)
 hold('next',24);hold('point');hold('pinch');hold('v')
 assert.ok(!out.some(s=>s.cursor||s.turn||s.press||s.action||s.wheel))
 assert.ok(g.paused)
 hold('open',32);assert.ok(!g.paused)
 hold(null,18)
 hold('open',62,.83,.32)
 assert.equal(out.filter(s=>s.powerOff).length,1)
})
test('Single hand strokes, thumb commands and two-palm zoom survive the local controls',()=>{
 for(const live of [false,true]){
  const {send,hold,out}=rig(live)
  for(let i=0;i<16;i++)send([stroke('next',i)])
  hold(null,24)
  hold('prev',22)
  hold(null,16)
  for(const span of [.19,.23])for(let i=0;i<10;i++)send([{...fixture('open',.5-span),handed:'Left'},fixture('open',.5+span)])
  assert.deepEqual(out.filter(s=>s.action).map(s=>s.action),['next','previous','zoomIn'])
  assert.ok(!out.some(s=>s.turn||s.pan||s.press||s.wheel))
 }
})
test('A gap, low confidence, different hand or extra hand cancels a pending press',()=>{
 for(const type of ['gap','confidence','other','pair']){
  const {hold,send,h,out}=rig(true)
  hold('point')
  hold('pinch',4)
  switch(type){
   case 'gap':send([h('point')],310);break
   case 'confidence':send([{...h('pinch'),score:.52}]);break
   case 'other':send([{...h('pinch'),handed:'Left'}]);break
   case 'pair':send([h('pinch'),h('pinch',.75)]);break
  }
  hold('point')
  assert.ok(!out.some(s=>s.press),type)
 }
})

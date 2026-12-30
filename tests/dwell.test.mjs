import test from 'node:test'
import assert from 'node:assert/strict'
import {GestureEngine} from '../web/gestures.mjs'
import {fixture} from './fixtures.mjs'
function setup(){
 const g=new GestureEngine(),clicks=[]
 let t=0
 function feed(n,pose='point',x=.5,dt=40,opts={}){
  for(let i=0;i<n;i++){
   const a=g.update(pose?[fixture(pose,x)]:[],t+=dt,{mode:'desktop',dwell:true,...opts})
   if(a.events.some(e=>e.type==='click')){
     assert.equal(a.events.length,1)
     clicks.push(t)
   }
  }
 }
 return {feed,clicks}
}
test('Optional dwell requires continuous pointing, fires once, then requires departure',()=>{
 const {feed,clicks}=setup()
 feed(31);assert.deepEqual(clicks,[])
 feed(90);assert.equal(clicks.length,1)
 feed(16,'fist');feed(60);assert.equal(clicks.length,1)
 feed(65,'point',.65);assert.equal(clicks.length,2)
})
test('No dwell by default, in slide mode, while moving or when a learned filter vetoes',()=>{
 for(const options of [{dwell:undefined},{dwell:false},{mode:'slides'},{intent:'idle'}]){
   const {feed,clicks}=setup()
   feed(64,'point',.5,40,options);assert.deepEqual(clicks,[])
 }
 const {feed,clicks}=setup()
 for(let i=0;i<60;i++)feed(1,'point',.36+i*.004)
 assert.deepEqual(clicks,[])
})
test('Dwell discards elapsed time if pointing stops or the stream stalls',()=>{
 for(const pose of [null,'fist','open','v','point']){
   const {feed,clicks}=setup()
   feed(23);feed(1,pose,.5,pose==='point'?190:40);feed(22)
   assert.deepEqual(clicks,[],pose)
 }
})

test('each delay preset uses the same threshold for progress and click',()=>{
 for(const delay of [1200,1800,2400,9999]){
  const g=new GestureEngine(),threshold=delay===9999?1200:delay
  let t=0,started=null,clicked=0
  for(let i=0;i<120;i++){
   const out=g.update([fixture('point',.5)],t+=40,{mode:'desktop',dwell:true,dwellDelay:delay})
   if(g.dwell&&started===null)started=g.dwell.t
   if(g.dwell)assert.equal(out.progress,(t-started)/threshold)
   if(out.events.some(e=>e.type==='click')){
    assert.equal(t-started,threshold)
    clicked++
   }
  }
  assert.equal(clicked,1)
 }
})

test('changing delay mid-hold resets elapsed time',()=>{
 const g=new GestureEngine()
 let t=0
 function tick(delay){return g.update([fixture('point',.5)],t+=40,{mode:'desktop',dwell:true,dwellDelay:delay})}
 for(let i=0;i<25;i++)tick(2400)
 const first=tick(1200)
 assert.equal(first.progress,0)
 for(let i=0;i<29;i++)assert.ok(!tick(1200).events.some(e=>e.type==='click'))
 assert.ok(tick(1200).events.some(e=>e.type==='click'))
})

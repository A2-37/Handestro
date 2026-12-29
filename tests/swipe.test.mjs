import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture,stroke} from './fixtures.mjs'
import {GestureEngine} from '../web/gestures.mjs'
import {ActivationGate} from '../web/activation.mjs'
import {assess} from '../web/assessment.mjs'

function rig(mode='slides',aspect=16/9){
 const engine=new GestureEngine(),events=[]
 let t=0
 function feed(h,dt=40){
   const hands=Array.isArray(h)?h:h?[h]:[]
   const r=engine.update(hands,t+=dt,{mode,aspect,hand:'Right',intent:'idle'})
   events.push(...r.events.map(e=>e.type))
 }
 return {feed,events}
}
test('One mirrored sweep per page even with a personal filter and a desktop hand preference',()=>{
 for(const [size,aspect] of [[.115,16/9],[.08,4/3],[.27,16/9]]){
  const {feed,events}=rig('slides',aspect)
  for(const type of ['next','prev','next','prev']){
   for(let i=0;i<21;i++)feed(stroke(type,i,size,aspect))
   for(let i=20;i>=0;i--)feed(stroke(type,i,size,aspect))
  }
  assert.deepEqual(events,['next','prev','next','prev'])
 }
})
test('A turn visible on each side of a short occlusion is accepted once',()=>{
 for(const type of ['next','prev']){
  const {feed,events}=rig()
  for(let i=0;i<20;i++)feed(i>=7&&i<=10?null:stroke(type,i))
  assert.deepEqual(events,[type])
 }
})
test('Slides use travel for a sideways translation and a reverse turn, reject interrupted or vertical motions',()=>{
 for(const type of ['next','prev'])for(const what of ['thumb','point','translate','vertical','switch','two','delay','loss','tiny','reverse']){
  const {feed,events}=rig()
  for(let i=0;i<18;i++){
   const h=stroke(type,what==='reverse'?17-i:i,.115,16/9,what!=='translate')
   if(what==='vertical'||what==='tiny'){
    const x=h.lm[0][0]
    for(const q of h.lm){q[0]+=.5-x;if(what==='vertical')q[1]+=i*.018}
   }
   // Each half by itself is deliberately shorter than a full sweep.
   if(['switch','two','delay'].includes(what)){
    const wrist=h.lm[0][0]
    for(const q of h.lm)q[0]-=(wrist-.5)*.43
   }
   if(what==='switch'&&i>=9)h.handed=h.handed==='Right'?'Left':'Right'
   if(what==='loss'&&i>=5&&i<=13)feed([])
   else if(what==='two'&&i===9)feed([h,fixture()])
   else if(what==='thumb'||what==='point')feed(fixture(what==='thumb'?type:'point',i/20))
   else feed(h,what==='delay'&&i===9?285:40)
  }
  const opposite=type==='next'?'prev':'next'
  assert.deepEqual(events,what==='translate'?[type]:what==='reverse'?[opposite]:[],what)
 }
})
test('Slide gate settles without a pose, allows a hand change, occlusion only briefly and no stalled stream',()=>{
 for(const finish of ['timeout','stall','multiple']){
  const g=new ActivationGate()
  let t=0
  const step=(hands,dt=40)=>g.update(hands,t+=dt,16/9,'any',false,true)
  for(let i=0;i<2;i++)assert.ok(!step([fixture('point')]).active)
  assert.ok(step([fixture('point')]).justActivated)
  for(let i=0;i<5;i++)assert.ok(step([]).occluded)
  assert.ok(step([stroke('prev',2)]).active)
  if(finish==='timeout'){
   for(let i=0;i<10;i++)assert.ok(step([]).occluded)
   assert.ok(step([]).lost)
  }else if(finish==='stall')assert.ok(step([fixture('open')],270).lost)
  else assert.ok(step([fixture('open'),fixture('point',.18)]).lost)
  assert.ok(!step([stroke('next',10)]).active)
 }
})
test('Swipe scoring rejects a missed, reversed, repeated or unprompted transition',()=>{
 for(const a of [[],['next'],['prev'],['next','next'],['prev','next']]){
  const transitions=a.map(type=>({type,atMs:500}))
  const d=assess([{label:'next',swipe:true,n:40,durationMs:2000,transitions}],0,{},()=>{throw Error()})
  assert.equal(d.passed,a.length===1&&a[0]==='next')
  const idle=assess([{label:'idle',variant:'talk',frames:[1,2,3],times:[0,40,80],transitions}],0,{},()=>({label:'idle'}))
  assert.equal(idle.passed,!a.length)
 }
})
test('An isolated duplicate can interrupt a stroke without authorizing two hands',()=>{
 const gate=new ActivationGate()
 let t=0
 const input=hands=>gate.update(hands,t+=40,16/9,'any',false,true)
 for(let j=0;j<4;j++)input([fixture('point')])
 const duplicate=[fixture('open'),{...fixture('open',.52),handed:'Left'}]
 assert.ok(input(duplicate).occluded)
 assert.ok(input([fixture('open')]).active)
 assert.ok(input(duplicate).occluded)
 assert.ok(input(duplicate).lost)
})

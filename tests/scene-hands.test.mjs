import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture} from './fixtures.mjs'
import {SceneHands,SceneSweep,TargetHold} from '../web/scene-hands.mjs'
import {PalmSwitch} from '../web/activation.mjs'
const h=(pose,x=.5,y=.53,handed='Right',s=.105)=>({...fixture(pose,x,y,s),handed})
const pair=(spread=.2,offset=0,p='open')=>[h(p,.5-spread+offset,.51,'Left'),h(p,.5+spread+offset)]
function rig(dt=40){
 const g=new SceneHands(),events=[],steps=[]
 let t=0
 function feed(hands,delta=dt){
  const out=g.update(hands,t+=delta)
  steps.push(out);events.push(...out.events)
  return out
 }
 const move=(n,fn)=>{for(let j=0;j<=n;j++)feed(fn(j/n,j))}
 const hold=(hands,n=10)=>move(n-1,()=>hands)
 return {feed,move,hold,events,g,steps}
}

for(const side of ['Left','Right']){
 test(side+' supports both directions, once per swipe at 10–60 fps',()=>{
  for(const dt of [100,67,40,33,17])for(const sign of [1,-1]){
   const r=rig(dt),frames=Math.ceil(360/dt)
   r.hold([h('open',.5-sign*.13,.55,side)],4)
   r.move(frames,p=>[h('open',.5+sign*(p-.5)*.26,.55,side)])
   r.move(frames,p=>[h('open',.5-sign*(p-.5)*.26,.55,side)])
   assert.deepEqual(r.events.map(e=>e.type),[sign>0?'prev':'next'],String(dt))
  }
 })
 test(side+' can rotate at different distances and release without a tail',()=>{
  for(const size of [.052,.109,.195]){
   const r=rig()
   r.move(12,p=>[h('pinch',.39+p*.17,.44+.13*p,side,size)])
   const count=r.events.length
   assert.ok(count>4)
   assert.ok(r.events.every(e=>e.type==='transform'&&e.scale===1&&e.yaw>0&&e.pitch>0))
   r.hold([h('point',.4,.5,side,size)])
   assert.equal(count,r.events.length)
   assert.ok(r.steps.at(-1).pointer)
  }
 })
 test(side+' vertical palm zooms either way with no page command',()=>{
  for(const sign of [1,-1]){
   const r=rig()
   r.move(16,p=>[h('open',.52,.55+sign*(p-.5)*.35,side)])
   assert.ok(r.events.length>4)
   assert.ok(r.events.every(e=>e.type==='transform'&&Math.sign(e.scale-1)===-sign))
  }
 })
}
test('Both hands use centre for rotation and relative distance for scale, even in reversed input order',()=>{
 for(const posture of ['open','pinch']){
  const r=rig()
  r.move(14,(p,i)=>{const a=pair(.13+.15*p,0,posture);return i%2?a.reverse():a})
  assert.ok(r.events.length>8)
  assert.ok(r.events.every(e=>e.type==='transform'&&e.scale>1&&e.yaw===0))
  const k=r.events.length
  r.move(14,p=>pair(.28-.15*p,.10*p,posture))
  assert.ok(r.events.slice(k).some(e=>e.scale<1&&e.yaw>0))
  assert.ok(r.events.every(e=>e.type==='transform'))
 }
})
test('Dropouts, posture transitions, crossed or duplicate hands never carry deltas',()=>{
 const r=rig()
 r.hold(pair());r.feed([]);r.hold(pair(.31));r.hold([h('pinch',.22)])
 r.hold([h('pinch',.66,.52,'Left')]);r.hold(pair(.19));r.hold(pair(.28).map(v=>({...v,handed:'Left'})))
 r.hold(pair(.025));r.hold([h('point')]);r.hold([h('pinch',.8)])
 r.feed([h('pinch',.71)],350);r.hold([h('pinch',.71)])
 assert.deepEqual(r.events,[])
})
test('Noise, a single spike, missed frames, side swap, and slow drift are not a page turn',()=>{
 for(const mutate of [0,1,2,3,4,5]){
  const r=rig()
  r.move(18,(p,j)=>{
   const x=mutate===0?.5+Math.sin(p*34)*.004:mutate===1?(j===7?.76:.5):.39+p*.22
   const q=h('open',x,.51,mutate===2&&j>=9?'Left':'Right')
   if(mutate===3&&j>=6&&j<=12)return []
   if(mutate===4)q.score=.40
   return [q]
  })
  assert.deepEqual(r.events,[])
 }
})
test('A centre palm toggles once, survives a few missing frames and suspends every action until release and a second hold',()=>{
 const r=rig()
 r.hold([h('open')],51);assert.equal(r.g.paused,true)
 r.hold([],6);r.hold([h('open')],41)
 assert.equal(r.steps.filter(q=>q.toggled).length,1)
 r.move(15,p=>[h('pinch',.35+p*.3)]);r.move(16,p=>pair(.13+p*.14))
 assert.deepEqual(r.events,[])
 r.hold([],18);r.hold([h('open')],34)
 assert.equal(r.steps.filter(q=>q.toggled).length,2)
 assert.equal(r.g.paused,false)
 r.hold([],18);r.move(12,p=>[h('pinch',.35+.23*p)])
 assert.ok(r.events.length>=5)
})
test('Off requires a separate long hold in the top-right and F8 cannot be undone by a hand',()=>{
 const r=rig()
 r.hold([h('open',.81,.36)],38)
 assert.ok(!r.steps.some(q=>q.powerOff))
 r.hold([h('open',.81,.36)],35)
 assert.equal(r.steps.filter(q=>q.powerOff).length,1)
 r.g.setPaused(true,true)
 r.hold([],20);r.hold([h('open')],50);r.move(14,p=>pair(.13+p*.14))
 assert.ok(r.g.paused&&r.g.hard)
 assert.equal(r.steps.filter(q=>q.toggled).length,0)
 assert.deepEqual(r.events,[])
})
test('No palm command from mixed hands, partial holds or stalled input',()=>{
 const s=new PalmSwitch()
 let t=0
 for(let i=0;i<130;i++){
  const a=h('open',.51,.53,i%2?'Left':'Right')
  assert.equal(s.update([a],t+=40).action,null)
 }
 for(let i=0;i<150;i++)assert.equal(s.update([h('open')],t+=(i%19?40:260)).action,null)
 for(let i=0;i<150;i++)assert.equal(s.update(pair(.17),t+=40).action,null)
})
test('Plain slide mode also accepts two palms travelling together, never a spreading pair',()=>{
 for(const kind of ['pan','zoom']){
  const s=new SceneSweep(),events=[]
  for(let i=0;i<11;i++){
   const act=s.update(kind==='pan'?pair(.16,.11-.022*i):pair(.12+.012*i),i*40)
   if(act)events.push(act)
  }
  assert.deepEqual(events,kind==='pan'?['next']:[])
 }
})
test('A nearby different tool can be selected, an unchanged position stays locked and lifting releases it',()=>{
 const d=new TargetHold(),clicks=[]
 let t=0
 const rest=(id,x,n=38)=>{for(let j=0;j<n;j++)if(d.step(id,x,.95,t+=40).click)clicks.push(id)}
 rest('down',.52);rest('up',.52);rest('up',.49);rest('up',.49)
 assert.deepEqual(clicks,['down','up'])
 t+=450;rest('up',.49)
 assert.deepEqual(clicks,['down','up','up'])
})
test('Pointing: one dwell per button, no background clicks or inherited holds',()=>{
 const dwell=new TargetHold(),events=[]
 let t=0
 const rest=(id,x,n)=>{for(let i=0;i<n;i++)if(dwell.step(id,x,.15,t+=40).click)events.push(id)}
 rest(null,.2,70);rest('next',.2,16);rest('prev',.2,17)
 assert.deepEqual(events,[])
 rest('prev',.2,55);rest('next',.203,35)
 assert.deepEqual(events,['prev'])
 rest(null,.4,7);rest('next',.3,29)
 assert.deepEqual(events,['prev','next'])
})

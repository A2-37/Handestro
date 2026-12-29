import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture,stroke} from './fixtures.mjs'
import {GestureEngine,inspectHand} from '../web/gestures.mjs'
import {SwipeEngine} from '../web/swipe.mjs'
import {SceneHands} from '../web/scene-hands.mjs'
import {DesktopNavigation} from '../web/navigation.mjs'

// Synthetic finger movement in the image plane. Only PIP, DIP and tip
// landmarks rotate. Wrist, thumb, knuckles and palm direction stay fixed.
const joints=[5,9,13,17]
const directions=['next','prev']
function flick(type,phase,{size=.115,aspect=16/9,count=4,pose='open',angle=.86}={}){
 const sign=type==='next'?1:-1
 const hand=fixture(pose,.5+.19*sign,.53,size,aspect)
 hand.handed=sign===1?'Right':'Left'
 const p=hand.lm
 if(sign===-1)for(const v of p)v[0]=2*p[0][0]-v[0]
 const c=Math.cos(angle*phase),s=sign*Math.sin(angle*phase)
 for(const j of joints.slice(0,count)){
  for(let k=j+1;k<=j+3;k++){
   const dx=(p[k][0]-p[j][0])*aspect,dy=p[k][1]-p[j][1]
   p[k][0]=p[j][0]+(c*dx-s*dy)/aspect
   p[k][1]=p[j][1]+s*dx+c*dy
  }
 }
 return hand
}
function sequence(type,opts={},n=5){
 const phases=[0,0,0,0,...Array.from({length:n},(_,i)=>(i+1)/n),1,1]
 return phases.map(p=>flick(type,p,opts))
}
test('Scene controls keep the old short finger motion, optionally, without a second turn',()=>{
 for(const type of directions)for(const enabled of [true,false]){
  const scene=new SceneHands()
  const frames=sequence(type)
  const events=frames.concat(frames.slice().reverse()).flatMap((h,i)=>scene.update([h],i*40,16/9,{flick:enabled}).events)
  assert.deepEqual(events.map(e=>e.type),enabled?[type]:[])
 }
})
test('Scene controls count a finger flick and its broad follow-through as one action',()=>{
 for(const type of directions){
  const scene=new SceneHands()
  const frames=sequence(type).concat(Array.from({length:10},(_,i)=>stroke(type,i+5)))
  const events=frames.flatMap((h,i)=>scene.update([h],i*40).events)
  assert.deepEqual(events.map(e=>e.type),[type])
 }
})
function detect(frames,aspect=16/9,dt=40){
 const engine=new SwipeEngine()
 return frames.map((h,i)=>engine.update(h,inspectHand(h,aspect),i*dt,aspect)).filter(Boolean)
}

test('Stationary palm and three or four fingers work in both directions at different apparent sizes',()=>{
 for(const type of directions)for(const [size,aspect,count] of [[.055,16/9,4],[.115,4/3,3],[.2,16/9,4]]){
  const frames=sequence(type,{size,aspect,count})
  const p=frames[0].lm,q=frames.at(-1).lm
  for(const h of frames)for(const j of [0,1,2,3,4,...joints])assert.deepEqual(h.lm[j],p[j])
  for(const j of joints.slice(0,count)){
   const directed=(q[j+3][0]-p[j+3][0])*(type==='next'?1:-1)*aspect/size
   assert.ok(directed>.55)
  }
  assert.deepEqual(detect(frames,aspect),[type],type+' at '+size)
 }
})

test('A held flick and its return are silent, then a fresh deliberate flick can repeat',()=>{
 for(const type of directions){
  const first=sequence(type),held=Array(16).fill(first.at(-1))
  const back=first.slice().reverse()
  assert.deepEqual(detect([...first,...held,...back]),[type])
  assert.deepEqual(detect([...first,...held,...back,...sequence(type)]),[type,type])
  const rapid=[0,0,0,.25,.50,.75,1,1,.5,0,0,0,.25,.50,.75,1,1]
  assert.deepEqual(detect(rapid.map(p=>flick(type,p))),[type])
 }
})

test('A fingertip flick and a follow-through palm sweep in one motion advance only once',()=>{
 for(const type of directions){
  const fingers=sequence(type)
  const sweep=Array.from({length:10},(_,i)=>stroke(type,i+5))
  assert.deepEqual(detect(fingers.concat(sweep)),[type])
 }
})

test('Either hand can flick both ways without changing pose first',()=>{
 for(const type of directions)
   assert.deepEqual(detect(sequence(type,{angle:-.86})),[type==='next'?'prev':'next'])
})

test('Slow, jittery, single-finger and V movements cannot navigate',()=>{
 for(const type of directions){
  const gestures={
   slow:sequence(type,{},42),
   jitter:Array.from({length:38},(_,i)=>flick(type,.055*Math.sin(i*1.7))),
   single:sequence(type,{count:1}),
   v:sequence(type,{pose:'v',count:2}),
   uncertain:sequence(type).map(h=>({...h,score:.35})),
   lost:[...sequence(type).slice(0,5),...Array(11).fill(null),...sequence(type).slice(5)],
   still:Array(30).fill(flick(type,0)),
  }
  for(const [what,frames] of Object.entries(gestures))assert.deepEqual(detect(frames),[],type+' '+what)
 }
})

test('Both presentation and desktop use one stationary-palm event without pointer, wheel or press input',()=>{
 for(const type of directions){
  const slides=new GestureEngine(),mouse=new GestureEngine(),nav=new DesktopNavigation()
  const slideEvents=[],desktopEvents=[]
  const f=sequence(type)
  const frames=[...f,...f.slice().reverse()]
  for(const [i,h] of frames.entries()){
   const t=i*40
   const a=slides.update([h],t,{mode:'slides'})
   const b=nav.update([h],t,16/9,{enabled:true,owner:h.handed})||
     mouse.update([h],t,{mode:'desktop'})
   slideEvents.push(...a.events.map(e=>e.type))
   desktopEvents.push(...b.events.map(e=>e.type))
  }
  assert.deepEqual(slideEvents,[type])
  assert.deepEqual(desktopEvents,[type==='next'?'forward':'back'])
 }
})

test('Disabling desktop navigation or holding a mouse button prevents finger commands',()=>{
 for(const type of directions)for(const options of [{enabled:false},{enabled:true,busy:true}]){
  const nav=new DesktopNavigation()
  for(const [i,h] of sequence(type).entries())assert.equal(nav.update([h],i*40,16/9,options),null)
 }
})

// Turn the wrist at the same spot. Keep the fingertip swing relative to
// each knuckle in the intended direction after the palm rotates.
function localTurn(type,phase,size=.115,aspect=16/9){
 const h=flick(type,0,{size,aspect}),sign=type==='next'?1:-1
 const arm=(phase<.5?-.37:.76),facing=phase<.5?1:-1
 const p=h.lm
 for(const q of p)q[0]=p[0][0]+facing*(q[0]-p[0][0])
 for(const j of joints){
   for(let k=j+1;k<=j+3;k++)p[k][0]+=sign*arm*size*(k-j)/(3*aspect)
 }
 return h
}
test('Compact wrist turn with fingertip travel tolerates a brief edge-on gap and reports the kind',()=>{
 for(const type of directions){
  const s=new SwipeEngine(),events=[]
  for(const [i,f] of [0,0,0,null,null,null,1,1,1,1].entries()){
   const h=f===null?null:localTurn(type,f)
   const action=s.update(h,inspectHand(h),40*i)
   if(action)events.push({action,...s.trigger})
  }
  assert.equal(events.length,1)
  assert.equal(events[0].action,type)
  assert.equal(events[0].kind,'fingers')
  assert.ok(events[0].durationMs>=85&&events[0].durationMs<=440)
 }
})
test('A compact turn cannot bridge hand changes, a long loss or a thumb interruption',()=>{
 for(const type of directions){
   const a=localTurn(type,0),b=localTurn(type,1)
   for(const mid of [[localTurn(type==='next'?'prev':'next',0)],Array(6).fill(null),[fixture('next')]]){
     assert.deepEqual(detect([a,a,a,...mid,b,b,b]),[])
   }
 }
})
test('Stationary fingers still pause at centre. An active flick near the pause threshold must not pause',()=>{
 for(const type of directions){
   const s=new GestureEngine(),events=[]
   let t=0
   function run(phase){
     const h=flick(type,phase)
     const correction=.50-h.lm[0][0]
     for(const p of h.lm)p[0]+=correction
     events.push(...s.update([h],t+=40,{mode:'slides'}).events.map(e=>e.type))
   }
   for(let i=0;i<17;i++)run(0)
   for(const phase of [.2,.4,.6,.8,1,1])run(phase)
   assert.deepEqual(events,[type])
   s.reset();events.length=0
   for(let i=0;i<23;i++)run(0)
   assert.deepEqual(events,['pause'])
 }
})

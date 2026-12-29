import {test} from 'node:test'
import assert from 'node:assert/strict'
import {GestureEngine,inspectHand} from '../web/gestures.mjs'
import {sample,accept,safeNegative,fit,predict,pinchGeometry,labels} from '../web/learn.mjs'
import {DesktopNavigation} from '../web/navigation.mjs'
import {ActivationGate} from '../web/activation.mjs'
import {fixture} from './fixtures.mjs'

// Synthetic projections, measured in palm lengths from the wrist. The last
// phalanx curls back toward the palm. Both index radii fall below the old
// 1.43 threshold. Other fingertips and the thumb never approach a pinch.
function indexPose({side='Right',size=.115,aspect=16/9,bent=true,steer=0,turn=0,x=.5}={}){
 const hand=fixture('point',x,.53,size,aspect)
 const p=hand.lm,wrist=p[0].slice()
 const mirror=side==='Left'?-1:1
 hand.handed=side
 const put=(i,u,v)=>{p[i]=[wrist[0]-u*size/aspect,wrist[1]+v*size,0]}
 put(6,-.30+steer*mirror,-1.35)
 put(7,-.30+steer*mirror,bent?-1.29:-1.43)
 put(8,-.30,bent?-1.06:-1.26)
 for(const q of p){
   const dx=(q[0]-wrist[0])*aspect*mirror,dy=q[1]-wrist[1]
   q[0]=wrist[0]+(dx*Math.cos(turn)-dy*Math.sin(turn))/aspect
   q[1]=wrist[1]+dx*Math.sin(turn)+dy*Math.cos(turn)
 }
 return hand
}
function rig(aspect=16/9){
 const g=new GestureEngine(),events=[]
 let t=0
 function hold(h,n=12){
   let out
   for(let i=0;i<n;i++){
     out=g.update([h],t+=40,{mode:'desktop',intent:null,aspect})
     events.push(...out.events)
   }
   return out
 }
 return {hold,events}
}

test('A relaxed or bent index can start desktop pointing on either hand at different scales',()=>{
 for(const side of ['Right','Left'])for(const bent of [false,true]){
  for(const [size,aspect] of [[.055,16/9],[.115,4/3],[.18,16/9]]){
   const r=rig(aspect),opts={side,bent,size,aspect}
   const a=r.hold(indexPose(opts)),b=r.hold(indexPose({...opts,x:.53}))
   const name=JSON.stringify(opts)
   assert.ok(a.visible&&b.visible,name)
   assert.ok(b.x>a.x,name)
   assert.ok(r.events.length>0&&r.events.every(e=>e.type==='move'),name)
  }
 }
})

test('Changing the direction of bent index joints steers laterally with wrist and fingertip fixed',()=>{
 for(const side of ['Right','Left']){
   const r=rig(),left=indexPose({side,steer:-.12}),right=indexPose({side,steer:.12})
   for(const i of [0,5,8,9,13,17])assert.deepEqual(left.lm[i],right.lm[i])
   const a=r.hold(left),b=r.hold(right),c=r.hold(left)
   assert.ok(a.visible&&b.visible&&c.visible,side)
   assert.ok(b.x>a.x&&b.x>c.x,side)
   assert.ok(r.events.length>0&&r.events.every(e=>e.type==='move'),side)
 }
})

test('Horizontal pointing also works with a bent index and a rotated hand',()=>{
 for(const side of ['Right','Left']){
   const endpoints=[Math.PI/2,-Math.PI/2].map(turn=>{
     const r=rig(),out=r.hold(indexPose({side,turn}))
     assert.ok(out.visible,side)
     assert.ok(r.events.length>0&&r.events.every(e=>e.type==='move'),side)
     return out.x
   })
   assert.ok(endpoints[0]<endpoints[1],side)
 }
})

test('Fists, thumb gestures, open hands, V and an initial pinch do not drive the desktop pointer',()=>{
 for(const pose of ['fist','next','prev','side','open','v','pinch']){
   const r=rig()
   r.hold(fixture(pose))
   assert.deepEqual(r.events.filter(e=>e.type!=='pause'),[],pose)
 }
})

function withWorld(h){
 h.world=h.lm.map(([x,y])=>[(x-.5)*16/9*.70,(y-.5)*.70,0])
 return h
}
function profile(h,motion){
 const clips=[]
 for(const round of [1,2,3])for(const name of [...labels.slice(0,-1),'talk','hair','scratch','lower']){
   if(motion&&['next','prev'].includes(name)){
     clips.push({round,label:name,swipe:true,transitions:[{type:name,atMs:560}],durationMs:1500,n:29})
     continue
   }
   const natural=!labels.includes(name)
   const raw=name==='point'?h:fixture(natural?'fist':name)
   const src=sample(raw)
   const times=Array.from({length:30},(_,i)=>i*40)
   const frames=times.map((_,i)=>src.map((f,k)=>f+.0015*Math.sin((clips.length*31+i+1)*(k+1))))
   clips.push({round,label:natural?'idle':name,variant:natural?name:undefined,frames,times})
 }
 const report=fit(clips)
 assert.ok(report.passed,report.reason)
 return report.model
}
test('Point samples normalize the bent shape only. Physical contact distances and landmarks are intact',()=>{
 for(const make of [h=>h,withWorld])for(const bent of [true,false]){
   const h=make(indexPose({bent})),baseline=structuredClone(h),a=inspectHand(h)
   const f=sample(h)
   assert.ok(a.aim&&!a.folded&&a.guide)
   assert.equal(f[4],a.rawGap)
   assert.equal(f[5],a.middleGap)
   assert.equal(pinchGeometry(f),'pinchGap')
   assert.ok(accept('point',h))
   assert.equal(safeNegative(f),false)
   assert.deepEqual(h,baseline)
 }
})
test('Bent pointing and click release work with straight and relaxed training on both profile layouts',()=>{
 for(const motion of [false,true])for(const trainHand of [fixture('point'),indexPose()]){
   const model=profile(trainHand,motion)
   const g=new GestureEngine(),events=[]
   let t=0
   const feed=(h,n,expected='point')=>{
     const {label}=predict(model,sample(h))
     assert.equal(label,expected)
     for(let i=0;i<n;i++)events.push(...g.update([h],t+=40,{mode:'desktop',intent:label}).events)
   }
   feed(fixture('point'),8)
   feed(withWorld(indexPose()),10)
   const target=events.at(-1)
   assert.equal(target.type,'move')
   feed(fixture('pinch',.5,.55),4,'pinch')
   feed(indexPose(),8)
   const actions=events.filter(e=>e.type!=='move')
   assert.equal(actions.length,1)
   assert.equal(actions[0].type,'click')
   assert.equal(actions[0].x,target.x)
   assert.equal(actions[0].y,target.y)
 }
})
test('An idle or unconfirmed profile veto still blocks aim and dwell clicks',()=>{
 for(const intent of ['idle','unknown']){
   const g=new GestureEngine(),h=indexPose()
   for(let i=0;i<60;i++)assert.deepEqual(g.update([h],i*40,{mode:'desktop',dwell:true,intent}).events,[])
 }
})
test('A bent point is sufficient to reacquire the hand and return from navigation',()=>{
 const gate=new ActivationGate(),nav=new DesktopNavigation(),h=indexPose()
 let t=0
 for(let i=0;i<12;i++)assert.equal(gate.update([h],t+=40).active,i>=2)
 const opts={enabled:true,owner:'Right'}
 assert.ok(nav.update([fixture('open')],t+=40,16/9,opts))
 let route
 for(let i=0;i<12;i++)route=nav.update([h],t+=40,16/9,opts)
 assert.equal(route,null)
})
test('An upright personal profile can steer a turned hand without thumb commands or a fist',()=>{
 const model=profile(fixture('point'),true)
 for(const side of ['Right','Left'])for(let deg=-180;deg<=180;deg+=15){
  const h=withWorld(indexPose({side,turn:deg*Math.PI/180}))
  const a=inspectHand(h)
  assert.ok(a.aim&&!a.tilt&&!a.folded,side+' '+deg)
  assert.equal(predict(model,sample(h)).label,'point',side+' '+deg)
 }
})

test('Curl and release at the same target neither jump to the palm nor click',()=>{
 const r=rig()
 const same=fixture('point',.5,.53)
 const initial=r.hold(same)
 const bent=r.hold(indexPose())
 const relaxed=r.hold(indexPose({bent:false}))
 const final=r.hold(same)
 for(const pt of [bent,relaxed,final]){
   assert.ok(pt.visible&&Math.abs(pt.y-initial.y)<.016)
 }
 assert.ok(r.events.every(e=>e.type==='move'))
})
test('A folded index DIP like the adjacent folded joints cannot steer from a fist',()=>{
 const r=rig(),h=indexPose()
 const p=h.lm
 p[7][1]=p[11][1]
 p[8][1]=p[12][1]
 assert.ok(!r.hold(h).visible)
 assert.deepEqual(r.events,[])
})
test('Bent pointing does not short-circuit activation, tracking loss, or a drag release',()=>{
 const g=new GestureEngine(),actions=[]
 let t=0
 function feed(h,n){
  for(let i=0;i<n;i++)actions.push(...g.update(h?[h]:[],t+=40,{mode:'desktop'}).events)
 }
 feed(indexPose(),9)
 feed(fixture('pinch'),16)
 feed(null,2)
 assert.deepEqual(actions.filter(e=>e.type!=='move').map(e=>e.type),['down','up'])
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture} from './fixtures.mjs'
import {PageGestures} from '../web/page-gestures.mjs'
import {GestureEngine} from '../web/gestures.mjs'
import {DesktopNavigation} from '../web/navigation.mjs'
import {SceneHands} from '../web/scene-hands.mjs'

// A wrist pivot and an arm sweep have different anchors. Both are generated
// in real, unmirrored camera coordinates. Positive image x is user's left.
function pose(side,dir,phase,size,k,pivot,style='open'){
 const sign=side==='Left'?-1:1
 const h=fixture(style,.5+(pivot?0:dir*(.135-.27*phase)),.53,size,k)
 const [x,y]=h.lm[0]
 const angle=pivot?dir*.84*phase:0
 for(const p of h.lm){
  const a=(p[0]-x)*sign*k,b=p[1]-y
  p[0]=x+(a*Math.cos(angle)-b*Math.sin(angle))/k
  p[1]=y+a*Math.sin(angle)+b*Math.cos(angle)
 }
 h.handed=side
 return h
}
function simulate(Engine,side,direction,dt,k,s,pivot,style='open'){
 const system=new Engine(), hits=[]
 const n=Math.max(3,Math.round(310/dt))
 for(let i=0;i<=2*n;i++){
  const hand=pose(side,direction,1-Math.abs(n-i)/n,s,k,pivot,style)
  const t=i*dt,raw=[hand]
  const out=Engine===GestureEngine?system.update(raw,t,{mode:'slides',aspect:k}):
   Engine===DesktopNavigation?system.update(raw,t,k,{enabled:true}):system.update(raw,t,k)
  if(out?.action)hits.push(out.action==='previous'?'prev':out.action)
  for(const e of out?.events||[]){
   if(['next','prev','forward','back'].includes(e.type))hits.push(({forward:'next',back:'prev'})[e.type]||e.type)
  }
 }
 return hits
}
for(const Engine of [PageGestures,SceneHands,GestureEngine,DesktopNavigation]){
 for(const pivot of [false,true]){
  test(Engine.name+' · '+(pivot?'stationary wrist':'arm sweep')+' · both hands and directions, varying distances and rates',()=>{
   for(const side of ['Right','Left'])for(const dir of [1,-1])for(const dt of [17,40,67,100])
    for(const k of [16/9,4/3])for(const s of [.055,.112,.185]){
     const result=simulate(Engine,side,dir,dt,k,s,pivot)
     assert.deepEqual(result,[dir===1?'next':'prev'],JSON.stringify({side,dir,dt,k,s}))
    }
  })
 }
 test(Engine.name+' · pointing, dragging, fists and V do not turn pages during horizontal travel',()=>{
  for(const pose of ['fist','v','pinch','point'])for(const side of ['Left','Right'])for(const d of [-1,1])
    assert.deepEqual(simulate(Engine,side,d,40,16/9,.11,false,pose),[])
 })
}

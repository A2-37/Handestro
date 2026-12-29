import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture} from './fixtures.mjs'
import {PageGestures} from '../web/page-gestures.mjs'
import {GestureEngine} from '../web/gestures.mjs'
import {ReaderHands} from '../web/reader-hands.mjs'
import {SceneHands} from '../web/scene-hands.mjs'
import {DesktopNavigation} from '../web/navigation.mjs'

const k=16/9
const open=(side,x,y=.40)=>({...fixture('open',x,y,.097),handed:side})
function run(Engine,frames,dt=100/3){
 const e=new Engine(),out=[]
 frames.forEach((f,i)=>{
  const t=i*dt
  const a=Engine===GestureEngine?e.update(f,t,{mode:'slides',aspect:k,thumbSlides:true}):
    Engine===DesktopNavigation?e.update(f,t,k,{enabled:true}):e.update(f,t,k)
  for(const v of [a?.action,...(a?.events||[]).map(z=>z.type)])
   if(['next','prev','previous','forward','back'].includes(v))out.push(['next','forward'].includes(v)?'next':'prev')
 })
 return out
}
for(const Engine of [PageGestures,ReaderHands,GestureEngine,SceneHands,DesktopNavigation]){
 for(const side of ['Left','Right'])for(const dir of ['prev','next']){
  const other=side==='Left'?'Right':'Left',x=u=>dir==='next'?.655-u:.345+u
  const frame=u=>[open(side,x(u))]
  const a=[0,0,.003,.011,.035,.074].map(frame),b=[.258,.27,.28,.28].map(frame)
  test(Engine.name+' recognizes a quick '+side+' '+dir+' after blur and a temporary wrong label',()=>{
    const seq=[...a,[],[],[open(other,x(.16))],[],[],...b]
    assert.deepEqual(run(Engine,seq),[dir])
    const lost=[...a,...Array(7).fill([]),...b]
    assert.deepEqual(run(Engine,lost),[dir])
    const dup=frame(.094)
    assert.deepEqual(run(Engine,[...a,[...dup,...dup],[],[],[],...b]),[dir])
  })
  test(Engine.name+' requires confirmed '+side+' '+dir+' travel, never just a new endpoint',()=>{
   for(const seq of [
    [...a,...Array(12).fill([]),...b],
    [...a,[],[],...b.map(([h])=>[{...h,handed:other}])],
    [...a,[fixture('fist')],[],...b],
    [...a,[open('Left',.1),open('Right',.85)],...b],
    [...Array(5).fill(frame(0)),...Array(8).fill([]),...Array(5).fill(frame(.26))]
   ])assert.deepEqual(run(Engine,seq),[])
  })
 }
}
test('Slide window restores a single held thumb in either direction after releasing',()=>{
 const hold=type=>Array.from({length:35},()=>[fixture(type)])
 const frames=[...hold('next'),...hold('prev'),...Array(9).fill([]),...hold('prev')]
 assert.deepEqual(run(GestureEngine,frames),['next','prev'])
 assert.deepEqual(run(DesktopNavigation,frames),[])
 assert.deepEqual(run(GestureEngine,hold('next').slice(0,9)),[])
})
test('Slide window excludes a thumb moving across the scene',()=>{
 const moving=Array.from({length:18},(_,i)=>[fixture('next',.12+i*.044)])
 assert.deepEqual(run(GestureEngine,moving),[])
})

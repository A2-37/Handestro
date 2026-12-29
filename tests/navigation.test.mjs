import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture,stroke} from './fixtures.mjs'
import {DesktopNavigation} from '../web/navigation.mjs'
import {GestureEngine} from '../web/gestures.mjs'
import {ActivationGate} from '../web/activation.mjs'

function rig(enabled=true){
 const mouse=new GestureEngine(),nav=new DesktopNavigation(),gate=new ActivationGate(),events=[]
 let t=0
 const feed=h=>{
  const hands=h?[h]:[]
  t+=40
  const out=gate.active?nav.update(hands,t,16/9,{enabled,busy:!!mouse.press,owner:gate.owner.side}):null
  const check=gate.update(hands,t,16/9,'any',false,!!out)
  if(check.lost){events.push(...mouse.reset().map(e=>e.type));nav.reset()}
  if(!check.active||check.justActivated)return
  if(out)mouse.reset()
  const result=out||mouse.update(hands,t,{mode:'desktop'})
  events.push(...result.events.map(e=>e.type))
 }
 const hold=(pose,n)=>{for(let i=0;i<n;i++)feed(fixture(pose))}
 const turn=(type,gap=false)=>{for(let j=0;j<20;j++)feed(gap&&j>=7&&j<=10?null:stroke(type,j))}
 hold('fist',5)
 assert.ok(gate.active)
 return {feed,hold,turn,events,gate,nav}
}
test('Desktop sweeps isolate navigation, then restore pointing with the original hand',()=>{
 const q=rig()
 q.turn('next',true);q.turn('prev',true)
 for(let j=0;j<14;j++)q.feed({...fixture('point'),handed:'Left'})
 assert.deepEqual(q.events,['forward','back'])
 q.hold('point',6)
 assert.deepEqual(q.events,['forward','back'])
 q.hold('point',12);q.hold('pinch',4);q.hold('point',4)
 assert.ok(q.events.includes('move'))
 assert.deepEqual(q.events.filter(x=>x!=='move'),['forward','back','click'])
})
test('An open palm cannot authorize a navigation action during an active drag',()=>{
 const q=rig()
 q.hold('point',9);q.hold('pinch',14)
 assert.equal(q.events.filter(e=>e!=='move').at(-1),'down')
 q.turn('next')
 assert.equal(q.events.at(-1),'up')
 assert.ok(q.gate.active)
 assert.ok(!q.events.some(e=>['back','forward'].includes(e)))
})
test('Pointer loss releases immediately, even with navigation enabled',()=>{
 const q=rig()
 q.hold('point',9);q.hold('pinch',14);q.feed(null)
 assert.equal(q.events.at(-1),'up')
 assert.ok(!q.gate.active)
 q.turn('next')
 assert.equal(q.events.at(-1),'up')
 q.turn('prev')
 assert.equal(q.events.at(-1),'back')
})
test('A lock, option change or prolonged hand loss discards a partial stroke',()=>{
 for(const enabled of [false,true]){
  const q=rig(enabled)
  for(let i=0;i<8;i++)q.feed(stroke('next',i))
  for(let i=0;i<12;i++)q.feed(null)
  for(let i=8;i<20;i++)q.feed(stroke('next',i))
  assert.deepEqual(q.events,[])
  assert.ok(q.gate.active)
  q.turn('prev')
  assert.deepEqual(q.events,enabled?['back']:[])
 }
})
test('Navigation leaves static desktop V scroll, palm pause and thumb guards intact',()=>{
 const q=rig()
 q.hold('next',20);q.hold('v',9)
 for(let j=1;j<6;j++)q.feed(fixture('v',.5,.55-.014*j))
 assert.ok(q.events.includes('wheel'))
 q.hold('open',30)
 assert.equal(q.events.at(-1),'pause')
 assert.ok(q.events.every(e=>['wheel','pause'].includes(e)))
})

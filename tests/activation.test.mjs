import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture} from './fixtures.mjs'
import {ActivationGate} from '../web/activation.mjs'
const g=()=>new ActivationGate()
const h=(pose='point',hand='Right',x=.5)=>({...fixture(pose,x),handed:hand})
const run=(gate,pose,n,opts={})=>{
 let result
 for(let i=0;i<n;i++){
  result=gate.update([h(pose,opts.side)],Number.isFinite(gate.last)?gate.last+40:0,16/9,opts.select)
 }
 return result
}
function unlock(gate){
 assert.equal(run(gate,'point',2).active,false)
 assert.equal(run(gate,'point',1).justActivated,true)
}
test('Ordinary clear hands are sufficient once the caller has started a session',()=>{
 for(const pose of ['point','pinch','open','v','fist']){
  const gate=g()
  assert.ok(!run(gate,pose,2).active)
  assert.ok(run(gate,pose,1).justActivated)
  assert.ok(!run(gate,pose,4).justActivated)
 }
})
test('Reacquisition works after a long rest, but never on the first measurement',()=>{
 const gate=g();unlock(gate)
 assert.ok(gate.update([],120).lost)
 for(let t=160;t<65000;t+=40)assert.ok(!gate.update([],t).active)
 unlock(gate)
})
test('Fresh samples cannot bridge a weak hand, a change of identity or a stalled stream',()=>{
 for(const [input,delay] of [[[],40],[[h('point','Left')],40],[[h(),h('v','Left')],40],[[{...h(),score:.3}],40],[[h()],280]]){
  const gate=g();run(gate,'point',2)
  assert.equal(gate.update(input,gate.last+delay).active,false)
  assert.ok(!gate.update([h()],500).active)
  assert.ok(!gate.update([h()],540).active)
  assert.ok(gate.update([h()],580).justActivated)
 }
})
test('Loss, swap, an extra hand and time reversal end the previous command revision',()=>{
 for(const [hands,dt] of [[[],40],[[h('point','Left')],40],[[h(),h('point','Left')],40],[[h()],300],[[h()],0],[[h()],-1],[[h('point','Right',.85)],40]]){
  const gate=g();unlock(gate)
  assert.equal(gate.update(hands,gate.last+dt).lost,true)
  unlock(gate)
 }
})
test('An explicitly enabled pair may enter together, without overriding a selected hand',()=>{
 const gate=g(),both=[h('point','Left',.75),h('point','Right',.35)]
 for(let i=0;i<3;i++)assert.equal(gate.update(both,40*i,16/9,'Right',true).active,i===2)
 assert.ok(gate.update([both[0]],120,16/9,'Right',true).lost)
 assert.equal(run(gate,'point',6,{side:'Left',select:'Right'}).active,false)
 assert.equal(run(gate,'point',3,{side:'Right',select:'Right'}).justActivated,true)
})
test('Opt-in paired interactions retain the original hand and cannot inherit activation',()=>{
 const gate=g();unlock(gate)
 const next=hands=>gate.update(hands,gate.last+40,16/9,'any',true)
 assert.equal(next([h('v','Left',.75),h('fist')]).active,true)
 assert.equal(next([h()]).active,true)
 assert.equal(next([h('point','Left')]).lost,true)
 assert.equal(run(gate,'v',22,{select:'Left'}).active,false)
 assert.equal(run(gate,'fist',8,{select:'Left'}).active,false)
})

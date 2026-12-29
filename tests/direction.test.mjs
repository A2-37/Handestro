import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture} from './fixtures.mjs'
import {PageGestures} from '../web/page-gestures.mjs'
import {SceneHands} from '../web/scene-hands.mjs'

// Use presenter coordinates to set the path, independently of anatomical hand.
// fixture() produces raw, unmirrored camera samples, so moving towards the
// presenter's left means an INCREASE in raw image x for either hand.
function frame(side,direction,kind,u,aspect=16/9){
  const left=direction==='next'
  const sign=left?1:-1
  const fixed=kind==='fingers'
  const x=fixed?(side==='Right'?.69:.31):.5+sign*(.145-.29*u)
  const h=fixture('open',x,.53,.112,aspect)
  h.handed=side
  const points=h.lm, wrist=points[0][0]
  const turn=kind==='roll'?u*Math.PI:kind==='back'?Math.PI:0
  for(const p of points){
    const delta=(p[0]-wrist)*(side==='Right'?1:-1)
    p[0]=wrist+delta*Math.cos(turn)
    p[2]=delta*Math.sin(turn)
  }
  if(fixed){
    // Sweep only the four fingers about their bases. Keep all knuckles,
    // the thumb and wrist motionless even when the hand changes.
    const a=sign*.84*u
    for(const j of [5,9,13,17])for(let k=j+1;k<=j+3;k++){
      const dx=(points[k][0]-points[j][0])*aspect,dy=points[k][1]-points[j][1]
      points[k][0]=points[j][0]+(dx*Math.cos(a)-dy*Math.sin(a))/aspect
      points[k][1]=points[j][1]+dx*Math.sin(a)+dy*Math.cos(a)
    }
  }
  return h
}

function run(Engine,frames,aspect=16/9){
  const engine=new Engine()
  return frames.flatMap((raw,i)=>{
    const out=engine.update(raw,i*40,aspect)
    if(Engine===PageGestures)return out.action?[out.action==='previous'?'prev':out.action]:[]
    return out.events.map(e=>e.type)
  })
}
const phases=[0,0,0,.125,.25,.375,.5,.625,.75,.875,1,1]
const hands=['Left','Right']
for(const Engine of [PageGestures,SceneHands]){
  for(const side of hands)for(const direction of ['next','prev']){
    for(const kind of ['front','back','roll','fingers']){
      test(`${Engine.name} · ${side} · ${kind} · ${direction} once even on immediate return`,()=>{
        for(const aspect of [16/9,4/3]){
          const initial=phases.map(u=>[frame(side,direction,kind,u,aspect)])
          // Assert before the return too. A misread return must never mask
          // failure to detect the actual command.
          assert.deepEqual(run(Engine,initial,aspect),[direction])
          assert.deepEqual(run(Engine,[...initial,...initial.slice().reverse()],aspect),[direction])
        }
      })
    }
  }
  test(Engine.name+' catches a short slap in either direction without needing a hold',()=>{
    for(const side of hands)for(const direction of ['next','prev']){
      const frames=[0,.2,.4,.6,.8,1].map(u=>[frame(side,direction,'roll',u)])
      assert.deepEqual(run(Engine,frames),[direction],side+' '+direction)
    }
  })
  test(Engine.name+' accepts a new deliberate reverse after settling',()=>{
    const stroke=direction=>phases.map(u=>[frame('Left',direction,'front',u)])
    assert.deepEqual(run(Engine,[...stroke('next'),...Array.from({length:30},()=>[]),...stroke('prev')]),['next','prev'])
  })
  test(Engine.name+' does not ignore a second finger sweep after lowering the same hand',()=>{
    const path=[0,0,.16,.34,.50,.66,.83,1,1]
    const swipe=dir=>[...path,...path.slice().reverse()].map(u=>[frame('Left',dir,'fingers',u)])
    assert.deepEqual(run(Engine,[...swipe('next'),...Array.from({length:6},()=>[]),...swipe('prev')]),['next','prev'])
  })
  test(Engine.name+' never bridges a lost hand or splices two hands into one command',()=>{
    const a=frame('Right','next','front',0),b=frame('Right','next','front',1)
    for(const middle of [Array(12).fill([]),[[frame('Left','next','front',.5)]]]){
      assert.deepEqual(run(Engine,[[a],[a],[a],...middle,[b],[b],[b]]),[])
    }
  })
  test(Engine.name+' two spreading palms only zoom',()=>{
    const frames=phases.map(u=>hands.map(side=>frame(side,side==='Left'?'next':'prev','front',.85+u*.60)))
    const actions=run(Engine,frames)
    const zoom=Engine===PageGestures?'zoomIn':'transform'
    assert.ok(actions.length>0)
    assert.ok(actions.every(type=>type===zoom))
  })
}

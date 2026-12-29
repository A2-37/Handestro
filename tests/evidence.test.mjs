import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture} from './fixtures.mjs'
import {GestureEngine,inspectHand} from '../web/gestures.mjs'
import {fit,pinchGeometry,predict,sample,validateProfile} from '../web/learn.mjs'
import {steps,variants} from '../web/assessment.mjs'

// Synthetic landmarks with independent image and world depths. The input
// report contains summary distances only. These are not reconstructed hands.
function contact(raw=.536,projected=.162,size=.083){
  const aspect=16/9,h=fixture('pinch',.5,.55,size,aspect)
  const p=h.lm
  p[4][0]=p[8][0]+projected*size/aspect
  p[4][1]=p[8][1]
  p[4][2]=-.14*size/aspect
  p[8][2]=-.12*size/aspect
  h.world=p.map(([x,y])=>[(x-.5)*aspect*.08/size,(y-.55)*.08/size,0])
  h.world[4][2]=.08*Math.sqrt(raw**2-projected**2)
  return h
}
test('A close converging pinch tolerates bounded world-depth drift, with the personal limit still applied',()=>{
  for(const raw of [.536,.582])for(const size of [.045,.083,.16]){
    const h=contact(raw,.162,size),a=inspectHand(h)
    assert.ok(Math.abs(a.rawGap-raw)<1e-6)
    assert.ok(a.contactAdjusted&&a.gap>.20&&a.gap<.25)
    assert.equal(pinchGeometry(sample(h),.251),'contact')
    assert.equal(pinchGeometry(sample(h),.20),'pinchGap')
  }
})
test('Planar separation, excessive depth, missing image z and lack of convergence retain a pinch veto',()=>{
  const planar=contact(),flat=contact(),divergent=contact(),opposed=contact()
  planar.world[4][2]=0
  planar.world[4][0]=planar.world[8][0]+.536*.08
  flat.lm[4][2]=flat.lm[8][2]=0
  divergent.lm[4][2]=-.04
  opposed.lm[3]=opposed.lm[7].slice()
  for(const h of [planar,flat,divergent,opposed,contact(.591),contact(.536,.19)]){
    assert.equal(inspectHand(h).contactAdjusted,false)
    assert.equal(pinchGeometry(sample(h)),'pinchGap')
  }
})
test('Corrected contact still needs a target and an explicit release for a desktop click',()=>{
  const engine=new GestureEngine(),point=fixture('point',.5,.55,.083),pinch=contact()
  let t=0
  const feed=(h,n)=>Array.from({length:n},()=>engine.update([h],t+=40,{mode:'desktop',pinch:.251}).events)
    .flat().filter(e=>e.type!=='move').map(e=>e.type)
  assert.deepEqual(feed(pinch,15),[])
  assert.deepEqual(feed(point,8),[])
  assert.deepEqual(feed(pinch,4),[])
  assert.deepEqual(feed(point,4),['click'])
})
test('Near-point speech abstains at inference and validation, while true pointing still fails the speech test',()=>{
  const clips=[1,2,3].flatMap(round=>steps.map((step,j)=>{
    if(step==='next'||step==='prev')
      return {round,label:step,swipe:true,transitions:[{type:step,atMs:400}],n:26,durationMs:1200}
    const idle=variants.includes(step)
    const frames=Array.from({length:17},(_,i)=>{
      const f=sample(fixture(idle?'fist':step))
      if(step==='point')f[4]=.64
      f[4]+=(round*300+j*20+i)*.00001
      return f
    })
    return {round,label:idle?'idle':step,variant:idle?step:undefined,frames,times:frames.map((_,i)=>i*40)}
  }))
  const model=fit(clips).model
  assert.ok(model)
  const held=clips.slice(-9),speech=held.find(c=>c.variant==='talk')
  function check(gap,label){
    speech.frames=speech.frames.map((_,i)=>{
      const f=sample(fixture('point'))
      f[4]=gap+i*.001
      assert.equal(predict(model,f).label,label)
      return f
    })
    return validateProfile(model,held).details.find(d=>d.step==='talk')
  }
  const quiet=check(.41,'unknown')
  assert.equal(quiet.diagnostics.unknownReasons.pointShape,17)
  assert.equal(quiet.filtered.falseCommands,0)
  const explicit=check(.61,'point')
  assert.equal(explicit.passed,false)
  assert.equal(explicit.filtered.falseCommands,16)
})

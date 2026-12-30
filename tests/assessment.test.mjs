import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture} from './fixtures.mjs'
import {assessClip,steps,variants} from '../web/assessment.mjs'
import {sample,fit,validateProfile} from '../web/learn.mjs'
import {publicResult} from '../web/report.mjs'

const times=Array.from({length:30},(_,i)=>i*40)
const empty={label:'idle',variant:'talk',times}
const perturb=(pose,seed)=>sample(fixture(pose)).map((x,j)=>x+.0007*Math.sin(seed*37+j*2))
const session=()=>[1,2,3].flatMap(round=>steps.map((step,j)=>{
 const idle=variants.includes(step)
 return {round,label:idle?'idle':step,variant:idle?step:undefined,times:[...times],
   frames:times.map((_,i)=>perturb(idle?'fist':step,round*500+j*31+i))}
}))
test('First observed aggregate pattern, 30 abstentions, remains silent and not 30 idle matches',()=>{
 const d=assessClip(empty,times.map(()=>'unknown'))
 assert.equal(d.matched,0);assert.equal(d.abstained,30);assert.equal(d.filtered.falseCommands,0)
 assert.deepEqual(d.mistakes,[]);assert.equal(d.passed,true)
})
test('Second observed aggregate pattern, 29 abstentions plus an unspecified false active class, tested at all positions',()=>{
 for(const name of steps.slice(0,5))for(let j=0;j<times.length;j++){
   const out=times.map((_,i)=>i===j?name:'unknown')
   const d=assessClip(empty,out)
   assert.equal(d.falseCommands,1);assert.equal(d.abstained,29)
   assert.deepEqual(d.confusedWith,{[name]:1});assert.equal(d.filtered.falseCommands,0)
   assert.equal(d.rawPassed,false);assert.equal(d.passed,true)
   assert.equal(d.mistakes[0].frame,j+1);assert.equal(d.mistakes[0].atMs,times[j])
   assert.equal(d.mistakes[0].predicted,name);assert.equal(d.mistakes[0].blocked,true)
 }
})
test('Two consecutive mistakes are flagged, missing frames reset evidence and clocks do not leak between clips',()=>{
 const out=times.map((_,i)=>i===12||i===13?'prev':'idle')
 const d=assessClip(empty,out)
 assert.equal(d.passed,false);assert.deepEqual(d.filtered.confusedWith,{prev:1})
 assert.equal(d.mistakes[1].blocked,false)
 assert.equal(assessClip({...empty,breaks:[13]},out).passed,true)
 const sparse=times.map((t,i)=>i>=13?t+200:t)
 assert.equal(assessClip({...empty,times:sparse},out).passed,true)
 assert.equal(assessClip(empty,out.slice().reverse()).filtered.falseCommands,1)
 for(const i of [29,0])assert.equal(assessClip(empty,times.map((_,j)=>j===i?'v':'idle')).passed,true)
})
test('Stored model retest never saves weights and reports correct raw vs filtered failure including negative variant',()=>{
 const records=session(), base=fit(records)
 assert.ok(base.passed);assert.equal(base.trainingFrames,540)
 const old=JSON.stringify(base.model)
 const validation=records.slice(-9)
 const hair=validation.find(c=>c.variant==='hair')
 hair.frames[12]=perturb('next',71233)
 const r=validateProfile(base.model,validation)
 assert.ok(r.passed)
 assert.equal(r.rawFalseFrames,1);assert.equal(r.blockedFrames,1)
 assert.deepEqual(r.rawErrors,['hair']);assert.deepEqual(r.errors,[])
 assert.equal(r.model,null);assert.equal(r.trainingFrames,0)
 hair.frames[13]=perturb('next',71234)
 const bad=validateProfile(base.model,validation)
 assert.deepEqual(bad.errors,['hair']);assert.equal(bad.correct,8);assert.equal(bad.filteredFalseFrames,1)
 assert.deepEqual(bad.details[6].confusedWith,{next:2})
 assert.equal(bad.details[6].mistakes[1].predictedName,'İleri')
 assert.equal(JSON.stringify(base.model),old)
 assert.equal(fit(records).model,null)
 assert.equal(validateProfile(null,validation).passed,false)
})
test('Legacy model can be retested, JSON does not contain a model or landmarks',()=>{
 const records=session()
 const legacy=fit(records.filter(c=>!c.variant||c.variant==='talk').map(({round,label,frames})=>({round,label,frames})))
 assert.ok(legacy.passed);assert.equal(legacy.temporalPolicy,null)
 const now=validateProfile(legacy.model,records.slice(-9))
 assert.equal(now.passed,true);assert.equal(now.total,9)
 const result=publicResult(fit(records))
 assert.equal(result.version,'15.1.0')
 assert.doesNotMatch(JSON.stringify(result),/"(model|prototypes|landmarks|video|deviceId|widths|frames)"\s*:/)
 assert.equal(result.validationFrames,270)
})
test('Missing variants, malformed clocks, repeated captures, or command-like training negatives cannot silently pass',()=>{
 for(const edit of [c=>c[6].variant='scratch',c=>c.pop(),c=>c[1].times.pop(),c=>c[5].times[10]=0,
    c=>c[7].breaks=[-3],c=>c[25].frames=c[4].frames,c=>c[8].frames=times.map((_,i)=>perturb('pinch',3000+i))]){
   const r=session();edit(r)
   assert.equal(fit(r).passed,false);assert.equal(fit(r).model,null)
 }
})
test('Abstaining on an intended command or failing temporal coverage cannot pass',()=>{
 const intent={...empty,label:'point',variant:undefined}
 const d=assessClip(intent,times.map((_,i)=>i%3===2?'unknown':'point'))
 assert.equal(d.rawPassed,true);assert.equal(d.passed,false);assert.equal(d.filtered.matched,10)
})

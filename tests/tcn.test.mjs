import test from 'node:test'
import assert from 'node:assert/strict'
import {LABELS,WIDTH,STEPS,predict,validExample,validModel,validSequence,trainCandidate} from '../web/tcn.mjs'
import {Sequence} from '../web/sequence.mjs'
import {fixture,stroke} from './fixtures.mjs'

// Only synthetic input. Each group represents one independently labelled
// exercise, never a random frame-level split of a continuous motion.
function clip(y,n=0){
 const s=new Sequence()
 for(let i=0;i<17;i++){
  const h=['prev','next'].includes(y)?stroke(y,Math.min(15,i),.115+n*.0001)
    :fixture(y==='idle'?'fist':y,.5+.001*n,.55,.115+n*.0001)
  h.lm.forEach((p,j)=>{p[0]+=.0003*Math.sin(i+j+n);p[1]+=.0002*Math.cos(i-j+n)})
  s.push(h,i*40)
 }
 return s.window()
}
const rows=(labels=LABELS,n=4)=>labels.flatMap(y=>Array.from({length:n},(_,i)=>({
 id:y+i,group:y+i,y,x:clip(y,i),role:i%4===3?'test':'train'
})))
const binary=['idle','pinch']

test('TCN fits generated hand-mark sequences, restores serialized weights and preserves its input',()=>{
 const samples=rows(),copy=JSON.stringify(samples)
 const result=trainCandidate(samples)
 assert.equal(result.reason,'accepted')
 assert.equal(result.trainCount,18)
 assert.equal(result.testCount,6)
 assert.equal(result.after.falseCommands,0)
 assert.equal(result.after.accuracy,1)
 assert.equal(result.before,null)
 assert.equal(JSON.stringify(samples),copy)
 const restored=JSON.parse(JSON.stringify(result.model))
 assert.ok(validModel(restored))
 for(const y of LABELS){
  const p=predict(restored,clip(y,21))
  assert.equal(p.label,y)
  assert.ok(p.confidence>.95)
  assert.ok(Math.abs(Object.values(p.probabilities).reduce((a,b)=>a+b)-1)<1e-7)
 }
 assert.deepEqual(trainCandidate(samples).model,restored)
})

test('Temporal dependence: identical frame histogram and endpoint, opposite order',()=>{
 const labels=['idle','next','prev']
 const movement=(y,n)=>Array.from({length:STEPS},(_,i)=>Array.from({length:WIDTH},(_,j)=>{
  if(j||i===0||i===STEPS-1||y==='idle')return 0
  return (y==='next'?1:-1)*(i<8?-1:1)*(1+n/100)
 }))
 const data=rows(labels).map((r,i)=>({...r,x:movement(r.y,i%4)}))
 const model=trainCandidate(data).model
 assert.ok(validModel(model))
 const left=movement('next',8),right=movement('prev',8)
 assert.deepEqual(left.slice().reverse(),right)
 assert.equal(predict(model,left).label,'next')
 assert.equal(predict(model,right).label,'prev')
 assert.equal(predict(model,movement('idle',0)).label,'idle')
})

test('Frames or duplicates from one motion do not create independent validation evidence',()=>{
 const data=rows(binary)
 const tooFew=data.filter(r=>r.role==='train')
 const cases=[
  data.filter(r=>r.y!=='idle'),
  data.filter(r=>r.y==='idle'),
  data.map(r=>({...r,role:'train'})),
  data.map(r=>({...r,group:'session',role:undefined})),
  data.map(r=>({...r,auto:r.role==='train'})),
  data.filter(r=>r.id!=='idle2'),
  [...tooFew,...tooFew,...tooFew],
  [...tooFew,...tooFew.map(r=>({...r,id:r.id+'-again'}))]
 ]
 for(const sample of cases)assert.equal(trainCandidate(sample).reason,'insufficient')
 assert.equal(trainCandidate([...data,{...data[0],id:'other',role:'test'}]).reason,'ambiguous')
 assert.equal(trainCandidate([...data,{...data[0],role:'test'}]).reason,'ambiguous')
 assert.equal(trainCandidate([...data,{...data[0],group:'other'}]).reason,'ambiguous')
 assert.equal(trainCandidate(data.map(r=>({...r,role:undefined}))).accepted,true)
})

test('No automatic observation is a test sample; corrections win, including over later duplicates',()=>{
 const data=rows(binary)
 const pseudo={...data[0],y:'pinch',auto:true}
 const corrected=trainCandidate([pseudo,...data,pseudo])
 assert.deepEqual(corrected.model,trainCandidate(data).model)
 assert.equal(corrected.trainCount,6)
 assert.equal(corrected.testCount,2)
 assert.equal(trainCandidate(data.map(r=>r.role==='test'?{...r,auto:true}:r)).reason,'invalid')
 const stream=Array.from({length:90},(_,i)=>({...data[4],id:1000+i,group:1000+i,auto:true}))
 const replay=trainCandidate([...data,...stream])
 assert.equal(replay.trainCount,27)
 assert.equal(replay.testCount,2)
 assert.equal(replay.accepted,true)
})

test('An incomplete new class is deferred; an active class cannot silently disappear',()=>{
 const data=rows(binary),active=trainCandidate(data).model
 const partial=[...data,...rows(['next'],3)]
 assert.deepEqual(trainCandidate(partial).labels,binary)
 const missed=trainCandidate(rows(['idle','prev']),active)
 assert.equal(missed.reason,'missing-class')
 assert.equal(missed.model,null)
 const expanded=trainCandidate([...data,...rows(['next'])],active)
 assert.ok(expanded.accepted)
 assert.deepEqual(expanded.model.labels,[...binary,'next'])
 assert.ok(expanded.after.accuracy>expanded.before.accuracy)
})

test('Reject idle false positives, equal fits and worse scores without mutating or replacing the incumbent',()=>{
 const data=rows(binary),active=trainCandidate(data).model
 const saved=JSON.stringify(active)
 const unsafe=trainCandidate(data.map(r=>r.id==='idle3'?{...r,x:clip('pinch',90)}:r),active)
 assert.equal(unsafe.reason,'unsafe')
 assert.equal(unsafe.after.idleFalse,1)
 assert.equal(unsafe.model,null)
 const equal=trainCandidate(data,active)
 assert.equal(equal.reason,'unchanged')
 assert.deepEqual(equal.before,equal.after)
 const stronger=JSON.parse(saved)
 stronger.weights=stronger.weights.map((w,i)=>i>=stronger.weights.length-26?w*2:w)
 const weaker=trainCandidate(data,stronger)
 assert.equal(weaker.reason,'regression')
 assert.ok(weaker.after.loss>weaker.before.loss)
 assert.equal(weaker.model,null)
 assert.equal(JSON.stringify(active),saved)
})

test('Validation rejects malformed, unbounded or non-finite tensors, labels and weights',()=>{
 const examples=rows(binary),x=examples[0].x,model=trainCandidate(examples).model
 for(const seq of [[],null,new Array(STEPS),[[],...x.slice(1)],x.slice(1),[Array(WIDTH).fill(Infinity),...x.slice(1)],[Array(WIDTH).fill(17),...x.slice(1)]]){
  assert.equal(validSequence(seq),false)
  assert.equal(predict(model,seq),null)
 }
 for(const bad of [{group:''},{id:null},{role:'guess'},{y:'bad'},{auto:1},{x:[]}]){
  const example={...examples[0],...bad}
  assert.ok(!validExample(example))
  assert.equal(trainCandidate([example]).reason,'invalid')
 }
 assert.equal(trainCandidate(Array(1025).fill(examples[0])).reason,'invalid')
 for(const bad of [{version:'unknown'},{labels:['idle','idle']},{labels:['idle','other']},{scale:Array(WIDTH).fill(0)},
                    {weights:[NaN,...model.weights.slice(1)]},{weights:model.weights.slice(1)},{center:new Array(WIDTH)}]){
  assert.equal(validModel({...model,...bad}),false)
  assert.equal(predict({...model,...bad},x),null)
  assert.equal(trainCandidate(examples,{...model,...bad}).reason,'invalid')
 }
})

test('Worker correlates responses and never returns the replay buffer or exception text',async t=>{
 const old=globalThis.self
 t.after(()=>{if(old===undefined)delete globalThis.self;else globalThis.self=old})
 const sent=[]
 globalThis.self={postMessage:m=>sent.push(m)}
 await import('../web/tcn-worker.mjs')
 self.onmessage({data:{id:12,examples:rows(binary)}})
 self.onmessage({data:{id:13,examples:null}})
 assert.equal(sent[0].id,12);assert.equal(sent[0].accepted,true)
 assert.ok(validModel(sent[0].model))
 assert.equal(sent[1].id,13);assert.equal(sent[1].reason,'invalid')
 assert.ok(!JSON.stringify(sent).includes('"x":'))
 assert.ok(!JSON.stringify(sent).includes('"examples":'))
})

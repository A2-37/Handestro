import test from 'node:test'
import assert from 'node:assert/strict'
import {Personal,counts,ready,trim} from '../web/personal.mjs'
import {Sequence} from '../web/sequence.mjs'
import {trainCandidate} from '../web/tcn.mjs'
import {fixture,stroke} from './fixtures.mjs'

function rig(t){
 let now=0
 const data=new Map(),jobs=[]
 const storage=()=>({getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)})
 const makeWorker=()=>{
  const w={
   postMessage(x){this.request=structuredClone(x)},
   terminate(){this.stopped=true},
   finish(result){this.onmessage({data:{...result,id:this.request.id}})}
  }
  jobs.push(w);return w
 }
 const create=()=>new Personal({now:()=>now,storage,makeWorker})
 const p=create()
 t.after(()=>p.cancel())
 const advance=n=>{now+=n}
 function hold(pose,n=17){
  for(let i=0;i<n;i++){
   advance(40)
   p.sense([fixture(pose)],now)
  }
 }
 function lift(){advance(300);p.sense([],now)}
 return {p,create,hold,lift,advance,data,jobs}
}
function clip(y){
 const s=new Sequence()
 for(let i=0;i<16;i++)s.push(y==='next'?stroke(y,i):fixture(y==='idle'?'fist':y),40*i)
 return s.window()
}
const taught=()=>['idle','pinch'].flatMap(y=>[1,2,3,4].map(i=>({id:y+i,group:y+i,y,x:clip(y),role:i===4?'test':'train'})))

test('Automatic observations and quick feedback share one id, including corrections and long holds',t=>{
 const {p,hold,create}=rig(t)
 hold('point')
 const target=p.target()
 assert.ok(target.id);assert.equal(target.label,'point')
 assert.equal(p.summary().total,1);assert.equal(p.summary().counts.point.auto,1)
 assert.match(p.feedback('wrong'),/kaydedildi/)
 assert.deepEqual(p.summary().counts.idle,{train:1,test:0,auto:0})
 assert.match(p.feedback('wrong'),/zaten/)
 assert.match(p.feedback('v'),/kaydedildi/)
 assert.equal(p.summary().total,1)
 assert.equal(p.state.examples[0].id,target.id)
 assert.equal(p.state.examples[0].role,'train')
 hold('point',80)
 assert.equal(p.summary().total,1)
 assert.equal(p.target().label,'v')
 assert.deepEqual(create().summary(),p.summary())
 assert.deepEqual(Object.keys(p.state.examples[0]).sort(),['auto','group','id','role','x','y'])
})

test('A held-out sample is reserved before self-labelling and is never auto-saved',t=>{
 const {p,hold,lift}=rig(t)
 for(let i=0;i<3;i++){
  hold('pinch');p.feedback('correct');lift()
 }
 assert.deepEqual(p.summary().counts.pinch,{train:3,test:0,auto:0})
 hold('pinch');hold('pinch')
 assert.deepEqual(p.summary().counts.pinch,{train:3,test:0,auto:0})
 lift();hold('pinch')
 assert.equal(p.summary().total,3)
 const testTarget=p.target()
 assert.match(p.feedback('correct'),/kaydedildi/)
 assert.ok(ready(p.summary().counts.pinch))
 assert.equal(p.summary().counts.pinch.test,1)
 p.feedback('idle',testTarget)
 assert.equal(p.summary().counts.idle.test,1)
 assert.equal(p.summary().counts.idle.train,0)
 p.add([{id:testTarget.id,y:'pinch',x:testTarget.x,auto:true}])
 assert.equal(p.summary().counts.idle.test,1)
})

test('Missed gestures can be taught independently, with no duplicate samples on subsequent feedback',t=>{
 const {p,hold,lift,advance}=rig(t)
 hold('v')
 const previous=p.target()
 hold('fist',5)
 assert.equal(p.target(),previous)
 hold('fist',18)
 const latest=p.target()
 assert.notEqual(latest,previous)
 assert.equal(latest.label,null)
 assert.match(p.feedback('correct'),/adını/)
 p.feedback('idle')
 hold('fist',25);p.feedback('idle')
 assert.equal(p.summary().counts.idle.train,1)
 assert.equal(p.summary().total,2)
 for(let i=0;i<3;i++){lift();hold('fist');p.feedback('idle')}
 assert.deepEqual(p.summary().counts.idle,{train:3,test:1,auto:0})
 const expired=p.target()
 advance(15000)
 assert.equal(p.target(),null)
 assert.match(p.feedback('pinch',expired),/tekrar/)
})

test('A systematic misclassification can be manually validated without using a learned clip',t=>{
 const {p,hold,lift}=rig(t)
 for(let i=0;i<3;i++){hold('v');p.feedback('pinch');lift()}
 hold('v')
 assert.equal(p.summary().total,3)
 assert.equal(p.target().label,'v')
 p.feedback('pinch')
 assert.deepEqual(p.summary().counts.pinch,{train:3,test:1,auto:0})
})

test('A newly held gesture becomes teachable after all overlapping frames have aged out',t=>{
 const {p,hold}=rig(t)
 hold('point',16)
 const first=p.target()
 hold('pinch',10)
 assert.equal(p.summary().total,1)
 hold('pinch',16)
 const next=p.target()
 assert.ok(next.start>first.end)
 assert.equal(next.label,'pinch')
 assert.match(p.feedback('correct'),/kaydedildi/)
 assert.equal(p.summary().total,2)
})

test('A frozen selection and a later observation sharing frames cannot straddle a split',t=>{
 const {p,hold}=rig(t)
 p.add(taught().filter(r=>r.y==='pinch'&&r.role==='train'))
 hold('fist',9)
 const frozen=p.target()
 hold('point',9)
 assert.equal(p.summary().counts.point.auto,1)
 assert.match(p.feedback('pinch',frozen),/çakıştı/)
 assert.equal(p.summary().counts.pinch.test,0)
 // A correction of the actual trained clip is welcome, but remains train.
 p.feedback('pinch',p.target())
 assert.deepEqual(p.summary().counts.pinch,{train:4,test:0,auto:0})
 assert.equal(p.summary().counts.point.train,0)
})

test('Earlier manual feedback prevents future automatic harvesting of overlapping frames',t=>{
 const {p,hold}=rig(t)
 hold('fist',9);p.feedback('idle')
 hold('point',10)
 assert.equal(p.summary().total,1)
 assert.equal(p.summary().counts.point.auto,0)
})

test('Lesson repair, coached split and live follow-up remain independent',t=>{
 const {p,hold}=rig(t)
 const lesson=['idle','pinch'].flatMap(y=>[1,2,3].map(round=>({id:y+round,y,x:clip(y),round})))
 hold('fist')
 const frozen=p.target()
 p.lesson(lesson);p.lesson(lesson)
 p.lesson([{...lesson[0],id:'retry',round:3},{...lesson[1],auto:true,round:3}])
 assert.equal(p.summary().total,6)
 assert.deepEqual(p.summary().counts.idle,{train:2,test:1,auto:0})
 assert.equal(p.target(),null)
 assert.match(p.feedback('wrong',frozen),/tekrar/)
 hold('pinch',4)
 assert.equal(p.target(),null)
 hold('pinch',12)
 assert.deepEqual(p.summary().counts.pinch,{train:3,test:1,auto:1})
})

test('Additional idle examples do not suppress other classes once an idle validation exists',t=>{
 const {p,hold}=rig(t)
 p.add(taught())
 for(let i=0;i<6;i++)p.add([{id:'natural'+i,x:clip('idle'),y:'idle',role:'train'}])
 hold('point')
 assert.equal(p.summary().counts.point.auto,1)
})

test('An idle TCN can veto only a covered navigation event and does not self-label the vetoed clip',t=>{
 const {p,hold}=rig(t)
 hold('open')
 const idle={stable:true,label:'idle',confidence:.99,covered:['idle','next']}
 const events=[{type:'up'},{type:'pause'},{type:'forward'}]
 assert.deepEqual(p.filter(events,idle),events.slice(0,2))
 assert.equal(p.summary().total,0)
 assert.equal(p.target().label,'next')
 p.feedback('correct')
 assert.deepEqual(p.summary().counts.next,{train:1,test:0,auto:0})
 assert.deepEqual(p.filter([{type:'back'}],idle),[{type:'back'}])
})

test('Discontinuous timestamps, low quality and a second hand discard old temporal votes',t=>{
 const {p,hold}=rig(t)
 p.state.current={number:1,model:trainCandidate(taught()).model}
 hold('pinch')
 assert.ok(p.advice.stable)
 for(const [hand,at] of [[fixture(),30],[fixture(),990],[{...fixture(),score:.1},1000]]){
  assert.equal(p.sense([hand],at),null)
  assert.equal(p.vote,null);assert.equal(p.advice,null);assert.equal(p.predAt,-Infinity)
 }
 p.sense([fixture(),fixture()],1100);assert.equal(p.seq.window(),null)
 for(let i=0;i<=6;i++)p.sense([fixture('pinch')],1200+i*40)
 assert.equal(p.advice.stable,false)
})

test('Automatic observations are batched without postponing, aborting or losing worker updates',t=>{
 const {p,advance,jobs}=rig(t)
 p.add(taught())
 const first=p.timer
 assert.ok(first)
 for(let i=0;i<6;i++){
  advance(160)
  p.add([{id:'extra'+i,x:clip('pinch'),y:'pinch',auto:true}])
  assert.equal(p.timer,first)
 }
 p.train()
 assert.equal(jobs.length,1)
 const job=jobs[0]
 for(let i=0;i<10;i++)p.add([{id:'more'+i,x:clip('pinch'),y:'pinch',auto:true}])
 assert.equal(jobs.length,1);assert.equal(job.stopped,undefined)
 job.finish(trainCandidate(job.request.examples))
 assert.equal(p.summary().number,1)
 assert.ok(p.dirty);assert.ok(p.timer)
 assert.equal(p.summary().counts.pinch.auto,10)
})

test('Explicit corrections invalidate in-flight fits. Undo and erase ignore late replies and persist off',t=>{
 const {p,jobs,create,data,hold}=rig(t)
 p.add(taught());p.train()
 const accepted=trainCandidate(jobs[0].request.examples)
 assert.ok(accepted.accepted)
 p.add([{id:'pinch1',y:'idle',x:clip('pinch')}])
 jobs[0].finish(accepted)
 assert.equal(p.summary().number,0)
 p.add([{id:'pinch1',y:'pinch',x:clip('pinch')}])
 p.train();jobs[1].finish(accepted)
 assert.equal(create().summary().number,1)
 p.train();assert.ok(p.undo())
 jobs[2].finish(accepted)
 assert.equal(create().summary().collect,false);assert.equal(create().summary().number,0)
 p.change('collect',true)
 hold('point')
 const selected=p.target()
 p.change('apply',false);p.train();p.erase()
 jobs[3].finish(accepted)
 const empty=create().summary()
 assert.equal(empty.total,0);assert.equal(empty.number,0)
 assert.equal(empty.collect,false);assert.equal(empty.apply,false)
 assert.ok(![...data.values()][0].includes('"x":'))
 p.change('collect',true)
 assert.match(p.feedback('correct',selected),/tekrar/)
})

test('Storage failures and malformed profiles fail safely. Trimming protects both validation and manual bins',t=>{
 const {p,create,data}=rig(t)
 p.add(taught())
 const [key,value]=[...data.entries()][0]
 const invalid=JSON.parse(value)
 invalid.examples[0].group=invalid.examples.at(-1).group
 data.set(key,JSON.stringify(invalid))
 const q=create()
 assert.equal(q.summary().collect,false);assert.equal(q.summary().saved,false)
 q.change('collect',true);assert.equal(q.summary().collect,false)
 q.erase();assert.equal(create().summary().saved,true)
 const locked=new Personal({storage(){throw Error('unavailable')}})
 locked.erase()
 assert.equal(locked.summary().saved,false)
 assert.equal(locked.summary().collect,false)
 const rows=Array.from({length:40},()=>[
  {y:'idle',role:'train',auto:true},{y:'idle',role:'train'},{y:'idle',role:'test'}
 ]).flat()
 assert.deepEqual(counts(trim(rows)).idle,{train:28,test:8,auto:10})
})

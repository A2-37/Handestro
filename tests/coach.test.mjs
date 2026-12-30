import {historyKey} from '../web/history.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture,stroke} from './fixtures.mjs'
import {trainingPlan,correctionSteps,reserveTraining,createCoach} from '../web/coach.mjs'
import {guidance,mistakeRuns,publicResult} from '../web/report.mjs'
import {steps,variants} from '../web/assessment.mjs'
import {validExample} from '../web/tcn.mjs'
import {Personal} from '../web/personal.mjs'

test('Targeted repair replaces only the two training rounds and requires nine new held-out clips',()=>{
 const bad={passed:false,errors:['pinch','talk'],details:[{passed:false,step:'talk',filtered:{confusedWith:{pinch:45}}}]}
 const selection=correctionSteps(bad)
 assert.deepEqual(selection,['pinch','talk'])
 for(const example of [{...bad,checkOnly:true},{...bad,passed:true},{...bad,details:[]},null])
   assert.deepEqual(correctionSteps(example),[])
 const old=trainingPlan().map(({step,round})=>({round,label:variants.includes(step)?'idle':step,variant:variants.includes(step)?step:undefined}))
 const kept=reserveTraining(old,selection)
 assert.equal(kept.length,14)
 assert.ok(kept.every(c=>c.round<3&&!selection.includes(c.variant||c.label)))
 assert.deepEqual(reserveTraining(old,[]),[])
 const repair=trainingPlan(false,selection)
 assert.deepEqual(repair.slice(0,4).map(c=>c.step),['pinch','talk','pinch','talk'])
 assert.deepEqual(repair.slice(4),steps.map(step=>({step,round:3})))
 assert.deepEqual(trainingPlan(true),repair.slice(4))
})

test('Long false labels appear once in the visible report and stay intact in JSON',()=>{
 const mistakes=Array.from({length:46},(_,i)=>({frame:i+1,atMs:40*i,predicted:'pinch',predictedName:'Kıstırma',blocked:i===0}))
 const runs=mistakeRuns(mistakes)
 assert.equal(runs.length,1)
 assert.equal(runs[0].blocked,1)
 assert.equal(runs[0].count,46)
 assert.equal(runs[0].end,46)
 assert.equal(mistakeRuns(mistakes.slice(1,20).concat(mistakes.slice(21))).length,2)
 assert.equal(mistakeRuns(mistakes.concat({...mistakes[0],frame:47,atMs:2100})).length,2)
 assert.equal(mistakeRuns(mistakes.concat({...mistakes[0],frame:47,atMs:1840,predicted:'point'})).length,2)
 const out=publicResult({details:[{mistakes}],model:{}})
 assert.equal(out.details[0].mistakes.length,46)
 assert.equal(out.version,'15.1.0')
 assert.equal(out.model,undefined)
 assert.match(guidance({step:'pinch',abstained:30,count:30,diagnostics:{unknownReasons:{pinchGap:29}}}),/30 kare belirsiz.*aralığı/)
 assert.match(guidance({step:'talk',confusedWith:{pinch:46}}),/Kıstırma/)
})

// Exercise the real coach with a tiny fake DOM, a deterministic clock and
// synthetic landmarks only. No camera, browser storage or OS input needed.
function coachRig(t,options={}){
 const nodes=new Map(),memory=new Map()
 const ctx={clearRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},arc(){},fill(){}}
 function node(){
   return {dataset:{},hidden:false,textContent:'',value:'',children:[],max:27,
     get childElementCount(){return this.children.length},
     querySelector:node,showModal(){this.open=true},close(){this.open=false},focus(){},reportValidity(){return true},
     getContext(){return ctx},addEventListener(){},append(...children){this.children.push(...children)},
     replaceChildren(){this.children=[]},after(child){nodes.set(child.id,child)}}
 }
 const get=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id)}
 const old=new Map()
 const replace=(key,value)=>{
  old.set(key,Object.getOwnPropertyDescriptor(globalThis,key))
  Object.defineProperty(globalThis,key,{configurable:true,value})
 }
 replace('document',{getElementById:get,createElement:node,addEventListener(){},hidden:false})
 replace('localStorage',{getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)})
 let stamp=0
 replace('performance',{now:()=>stamp})
 t.after(()=>{for(const [key,d] of old)d?Object.defineProperty(globalThis,key,d):delete globalThis[key]})
 const coach=createCoach({language:'tr',camera:()=>true,start:()=>{},hand:()=>'any',info:()=>{},...options})
 coach.open();get('autoNext').checked=true
 get('distanceCm').valueAsNumber=150
 get('goLearn').onclick()
 let seed=43
 const jitter=()=>(((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32)-.5)*.001
 let n=0
 function feed(pose){
   stamp+=40
   const moving=['next','prev'].includes(pose)
   if(get('lesson').dataset.phase!=='record')n=0
   const h=moving?stroke(pose,n++):fixture(pose)
   h.lm=h.lm.map(p=>p.map(v=>v+jitter()))
   coach.frame({hands:pose?[h]:[],w:800,h:450,pipeline:options.pipeline?.(stamp)},stamp)
 }
 function play(fail=false,override){
   for(let i=0;i<6000;i++){
     if(!get('report').hidden)return
     const {step,round}=get('lesson').dataset
     let pose=variants.includes(step)?'fist':step
     if(fail&&round===3&&step==='talk')pose='pinch'
     if(fail&&round===3&&step==='pinch')pose='fist'
     feed(override?.(step,round)??pose)
   }
   assert.fail('Timed out at '+get('step').textContent+' '+get('coachText').textContent)
 }
 return {coach,memory,get,feed,play}
}
test('Guided learning emits one independent window per completed step and only fresh episodes after repair',t=>{
 const batches=[]
 const {coach,memory,get,feed,play}=coachRig(t,{onLesson:items=>batches.push(items)})
 // Interrupt one capture, then redo a completed step. Neither abandoned
 // recording should reach the learner.
 for(let i=0;i<24;i++)feed('point')
 coach.pause();get('rest').onclick()
 for(let i=0;i<100&&get('lesson').dataset.step==='point';i++)feed('point')
 assert.equal(get('lesson').dataset.step,'pinch')
 get('backStep').onclick()
 assert.equal(get('lesson').dataset.step,'point')
 assert.equal(batches.length,0)
 play(true)
 assert.equal(batches.length,1)
 const expected=plan=>plan.map(({step,round})=>[variants.includes(step)?'idle':step,round])
 const labels=batch=>batch.map(({y,round})=>[y,round])
 assert.deepEqual(labels(batches[0]),expected(trainingPlan()))
 get('repairTraining').onclick()
 play()
 assert.equal(batches.length,2)
 assert.deepEqual(labels(batches[1]),expected(trainingPlan(false,['pinch','talk'])))
 const episodes=batches.flat()
 assert.equal(new Set(episodes.map(e=>e.id)).size,40)
 for(const e of episodes){
  assert.deepEqual(Object.keys(e).sort(),['id','round','x','y'])
  assert.ok(validExample({...e,group:e.id}))
  if(['next','prev'].includes(e.y))assert.ok(Math.abs(e.x.at(-1)[22])>.4)
 }
 get('keep').onclick()
 coach.open();get('testSaved').onclick();play()
 assert.equal(batches.length,2)
 const saved=[...memory.values()].join('')
 assert.ok(episodes.every(e=>!saved.includes(e.id)&&!saved.includes(JSON.stringify(e.x))))
 assert.deepEqual(JSON.parse(memory.get(historyKey)).map(r=>r.correct),[9,9,7])
})

test('Missing and wrong swipes stay in the report but never become labelled motion examples',t=>{
 const batches=[]
 const {memory,play}=coachRig(t,{onLesson:items=>batches.push(items)})
 play(false,(step,round)=>round===3?({next:'fist',prev:'next'})[step]:null)
 assert.equal(batches.length,1)
 assert.equal(batches[0].length,25)
 assert.ok(!batches[0].some(e=>e.round===3&&['next','prev'].includes(e.y)))
 const [report]=JSON.parse(memory.get(historyKey))
 assert.equal(report.correct,7)
 assert.deepEqual(report.details.filter(d=>d.swipe).map(d=>d.transitions.map(e=>e.type)),[[],['next']])
})

test('The personal learner keeps the third round separate and respects collection being disabled',t=>{
 const learner=new Personal({storage:()=>({getItem:()=>null,setItem(){}})})
 t.after(()=>learner.cancel())
 const {get,play}=coachRig(t,{onLesson:items=>learner.lesson(items)})
 play()
 const {counts,total}=learner.summary()
 assert.equal(total,27)
 for(const y of ['point','pinch','v','next','prev'])
  assert.deepEqual(counts[y],{train:2,test:1,auto:0})
 assert.deepEqual(counts.idle,{train:8,test:4,auto:0})
 learner.change('collect',false)
 get('retry').onclick();get('goLearn').onclick();play()
 assert.equal(learner.summary().total,27)
 assert.match(get('outcome').textContent,/9 \/ 9/)
})

test('A learner failure never blocks the coach report or profile',t=>{
 const notes=[]
 const {get,memory,play}=coachRig(t,{onLesson(){throw Error('storage')},info:text=>notes.push(text)})
 play()
 assert.match(notes.at(-1),/aktarılamadı/)
 assert.match(get('outcome').textContent,/9 \/ 9/)
 get('keep').onclick()
 assert.ok(memory.has('elpilot.personal.12.2'))
})
test('Talking waits for release only during training. A continuous held-out pinch fails and a fresh partial repair can pass',t=>{
 const {coach,memory,get,feed,play}=coachRig(t)
 const reports=()=>JSON.parse(memory.get(historyKey))
 const profileKey='elpilot.personal.12.2'
 assert.deepEqual(coach.profileInfo(),{enabled:false,version:null,limit:null})
 for(let i=0;i<1000&&get('lesson').dataset.step!=='talk';i++)feed(get('lesson').dataset.step)
 assert.equal(get('lesson').dataset.step,'talk')
 for(let i=0;i<170;i++)feed('pinch')
 assert.match(get('coachText').textContent,/Kıstırmayı bırak/)
 assert.equal(get('clip').value,0)
 for(let i=0;i<10;i++)feed('fist')
 assert.ok(get('clip').value>0)
 for(let i=0;i<8;i++)feed(null)
 play(true)
 assert.match(get('outcome').textContent,/7 \/ 9/)
 assert.equal(get('keep').hidden,true)
 assert.equal(get('repairTraining').hidden,false)
 assert.ok(get('confusions').children.some(c=>/1\. tur · Konuşma.*kayboldu/.test(c.textContent)))
 assert.ok(!memory.has(profileKey))
 assert.deepEqual(reports().map(r=>r.correct),[7])
 assert.equal(reports()[0].session.repairs.length,0)
 assert.equal(reports()[0].details[1].diagnostics.adjustedFrames,0)
 assert.deepEqual(reports()[0].details.filter(d=>d.swipe).map(d=>d.transitions[0].type),['next','prev'])
 get('repairTraining').onclick()
 assert.equal(get('step').textContent,'1 / 13')
 play()
 assert.match(get('outcome').textContent,/9 \/ 9/)
 assert.equal(get('repairTraining').hidden,true)
 assert.equal(get('keep').hidden,false)
 assert.ok(!memory.has(profileKey))
 assert.deepEqual(reports().map(r=>r.correct),[9,7])
 assert.deepEqual(reports().map(r=>r.session.repairs.length),[1,0])
 assert.ok(reports().every(r=>!('model' in r)))
 get('keep').onclick()
 assert.ok(memory.has(profileKey))
 const profile=coach.profileInfo()
 assert.ok(profile.enabled&&profile.limit>0)
 const before=memory.get(profileKey)
 assert.deepEqual(JSON.parse(before).model.classes.map(c=>c.label),['point','pinch','v','idle'])
 coach.open()
 get('testSaved').onclick()
 play(true)
 assert.equal(get('repairTraining').hidden,true)
 assert.equal(get('keep').hidden,true)
 assert.equal(memory.get(profileKey),before)
 assert.deepEqual(reports().map(r=>r.checkOnly),[true,false,false])
})

test('All 27 clips receive independent camera summaries and only the validation round drives the visible pipeline label',t=>{
 const {memory,get,play}=coachRig(t,{
  zoom:()=>true,
  cameraMode:()=>({pipeline:'hybrid',resolution:'full',deviceId:'private'}),
  pipeline:()=>({requested:'hybrid',active:'opencv',version:'4.11.0',ms:2.7,reason:'private'})
 })
 play()
 const [r]=JSON.parse(memory.get(historyKey))
 assert.equal(r.correct,9)
 assert.equal(r.session.digitalZoom,2)
 assert.deepEqual(r.session.cameraMode,{pipeline:'hybrid',resolution:'full'})
 assert.match(get('summary').textContent,/2×.*OpenCV/)
 assert.doesNotMatch(JSON.stringify(r),/private/)
 assert.equal(r.session.captures.length,27)
 for(const c of r.session.captures){
  assert.equal(c.pipeline.frames,c.frames+c.skippedFrames)
  assert.equal(c.pipeline.medianMs,2.7)
  if(['next','prev'].includes(c.step))assert.equal(c.motion.expectedFrames,c.frames)
  else assert.equal(c.motion,undefined)
  if(['pinch','talk'].includes(c.step))assert.ok(Number.isFinite(c.contact.nearTipsFrames))
 }
 const pinch=r.details.find(d=>d.step==='pinch')
 assert.equal(pinch.diagnostics.nearTipsFrames,pinch.count)
})

test('English lesson, repair and saved-profile reports translate the UI without changing recorded data',t=>{
 const notices=[]
 const {get,coach,feed,play,memory}=coachRig(t,{language:'en',info:msg=>notices.push(msg)})
 const text=node=>[node.textContent,...node.children.map(text)].join(' ')
 function checkReport(){
  const visible=['outcome','summary','metrics','results','confusions','modelInfo'].map(id=>text(get(id))).join('\n')
  assert.doesNotMatch(visible,/[çğıİöşüÇĞÖŞÜ]|\{\w+\}|\b(?:undefined|null|NaN)\b/)
  assert.match(visible,/No input was sent to Windows/)
  assert.match(visible,/Forward and back measurements/)
  assert.match(visible,/Pinch measurements/)
  assert.match(visible,/Raw matches/)
  assert.match(visible,/Natural movement/)
  return visible
 }
 assert.match(get('instruction').textContent,/index finger/)
 const prompts=new Map()
 for(let i=0;i<1000&&get('lesson').dataset.step!=='talk';i++){
  const {step}=get('lesson').dataset
  prompts.set(step,get('prompt').textContent)
  feed(step)
 }
 assert.equal(prompts.get('next'),'Forward · Right to left')
 assert.equal(prompts.get('prev'),'Back · Left to right')
 assert.equal(get('prompt').textContent,'Talking')
 for(let i=0;i<170;i++)feed('pinch')
 assert.match(get('coachText').textContent,/Release the pinch/)
 for(let i=0;i<10;i++)feed('fist')
 for(let i=0;i<8;i++)feed(null)
 const seen=new Set()
 play(true,step=>{
  seen.add(step)
  const copy=['prompt','round','instruction','captureStatus','coachText'].map(id=>get(id).textContent).join(' ')
  assert.doesNotMatch(copy,/[çğıİöşüÇĞÖŞÜ]|\{\w+\}|\bundefined\b/)
 })
 assert.equal(seen.size,9)
 const failed=checkReport()
 assert.match(failed,/7 \/ 9 · Profile unchanged/)
 assert.match(failed,/Practice missed gestures to replace 4 training recordings/)
 assert.match(failed,/Round 1 · Talking.*Lost sight of your hand/)
 assert.equal(get('repairTraining').textContent,'Practice missed gestures')
 const [saved]=JSON.parse(memory.get(historyKey))
 assert.equal(saved.details.find(d=>d.step==='talk').title,'Konuşma')
 assert.ok(saved.session.retryReasons.some(r=>r.reason.includes('kayboldu')))
 get('repairTraining').onclick()
 assert.equal(get('round').textContent,'Round 1 · Practice missed gestures')
 play()
 assert.match(checkReport(),/9 \/ 9 · Profile ready/)
 get('keep').onclick()
 assert.match(notices.at(-1),/Personal filter on/)
 const before=memory.get('elpilot.personal.12.2')
 coach.open()
 get('testSaved').onclick()
 play()
 assert.match(checkReport(),/Saved profile tested/)
 assert.equal(memory.get('elpilot.personal.12.2'),before)
})

test('English guidance covers uncertain frames and reversed or incomplete swipes',()=>{
 const pinch={step:'pinch',count:12,diagnostics:{unknownReasons:{pinchGap:11}}}
 assert.match(guidance({...pinch,abstained:1},null,'en'),/^1 unclear frame\. The gap/)
 assert.match(guidance({...pinch,abstained:10},null,'en'),/^10 unclear frames\./)
 const swipe={step:'prev',swipe:true,transitions:[]}
 assert.match(guidance(swipe,{oppositeFrames:8,expectedFrames:1},'en'),/Swipe from left to right\./)
 assert.match(guidance(swipe,{oppositeFrames:0,expectedFrames:1,readyPairs:0},'en'),/Starting pose missed/)
})

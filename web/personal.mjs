// Per-user learning stays on this browser origin. Only compact descriptors are
// replayed. The gesture engine and the desktop bridge never run in the trainer.
import {LABELS,validExample,validModel,validSequence,predict} from './tcn.mjs'
import {Sequence,names,clearPose,motionEvent,veto} from './sequence.mjs'
const key='elpilot.temporal.14.0'
const clock=()=>performance.now()
const id=()=>crypto.randomUUID()
const initial=()=>({schema:1,collect:true,apply:true,examples:[],serial:0,current:null,previous:null,last:null})
const worker=()=>new Worker('/tcn-worker.mjs',{type:'module'})
const keep={automatic:10,manual:18,test:8}
const bucket=e=>e.auto?'automatic':e.role==='test'?'test':'manual'
const info=m=>m?{correct:m.correct,count:m.count,falseCommands:m.falseCommands,balanced:m.balanced}:null
const due=c=>c.train-c.auto>=3*(c.test+1)
const overlaps=(a,b)=>a.stream===b.stream&&a.start<=b.end&&b.start<=a.end
export function trim(rows){
 const n={}
 return rows.slice().reverse().filter(r=>{
  const k=r.y+bucket(r)
  return (n[k]=(n[k]||0)+1)<=keep[bucket(r)]
 }).reverse()
}
export function counts(rows){
 const c=Object.fromEntries(LABELS.map(l=>[l,{train:0,test:0,auto:0}]))
 for(const r of rows){c[r.y][r.role]++;if(r.auto)c[r.y].auto++}
 return c
}
export function ready(c){return c.train>=3&&c.test>=1&&c.train>c.auto}
export class Personal{
 constructor({storage=()=>localStorage,makeWorker=worker,now=clock,notify=()=>{}}={}){
  Object.assign(this,{storage,makeWorker,now,notify})
  this.state=initial();this.seq=new Sequence();this.rev=0;this.saved=true;this.dirty=false
  this.stream=0;this.generation=0;this.supervision=0;this.lastStart=-Infinity
  this.lessonIds=new WeakMap();this.corrections=new Map()
  this.reset(true)
  try{
   const obj=JSON.parse(storage().getItem(key)||'null')
   if(obj){
    if(obj.schema!==1||!Array.isArray(obj.examples)||obj.examples.length>216||
       !obj.examples.every(e=>validExample(e)&&['train','test'].includes(e.role))||
       new Set(obj.examples.map(e=>e.id)).size!==obj.examples.length||
       new Set(obj.examples.map(e=>e.group)).size!==obj.examples.length||
       ![obj.current,obj.previous].every(r=>!r||validModel(r.model))||
       !Number.isSafeInteger(obj.serial)||obj.serial<0)throw Error()
    this.state={...initial(),...obj,collect:obj.collect===true,apply:obj.apply===true}
   }
  }catch{this.saved=false;this.state.collect=false;this.readError=true}
 }
 clearVotes(){
  this.vote=this.advice=null;this.predAt=-Infinity
 }
 reset(purge=false){
  this.seq.clear();this.clearVotes();this.stream++;this.streak=null
  if(purge){
   this.generation++;this.claims=[];this.recent=this.latest=null;this.lastAuto=-Infinity
  }
 }
 save(){
  if(this.readError)return
  try{this.storage().setItem(key,JSON.stringify(this.state));this.saved=true}
  catch{this.saved=false}
 }
 cancel(){
  clearTimeout(this.timer);clearTimeout(this.limit);this.timer=null
  this.job?.terminate();this.job=null;this.rev++
 }
 change(k,val){
  if(this.readError||!['apply','collect'].includes(k)||this.state[k]===!!val)return
  if(k==='collect'){
   if(this.job)this.dirty=true
   this.cancel()
  }
  this.state[k]=!!val;this.reset(true);this.save()
  if(k==='collect'&&val)this.schedule()
  this.notify()
 }
 erase(){
  this.cancel();this.reset(true)
  this.state={...initial(),collect:false,apply:this.state.apply}
  this.dirty=false;this.lessonIds=new WeakMap();this.corrections.clear()
  // Remove even a corrupt old record and persist a disabled, empty state.
  // Deleting the key alone would silently enable collection on next launch.
  try{this.storage().removeItem(key);this.readError=false;this.save()}
  catch{this.saved=false;this.readError=true}
  this.notify()
 }
 undo(){
  const s=this.state
  if(!s.current)return false
  this.cancel();this.reset(true);this.dirty=false
  s.current=s.previous;s.previous=null;s.collect=false;s.last={reason:'rollback'}
  this.save();this.notify();return true
 }
 // One fixed split per episode. Corrections supersede automatic labels,
 // but may never turn a previously learned clip into a validation clip.
 add(items){
  if(!this.state.collect||!Array.isArray(items))return false
  let rows=this.state.examples.slice(),manual=false,changed=new Set()
  for(const item of items){
   const {x,y,auto=false}=item||{}
   if(!validSequence(x)||!LABELS.includes(y))continue
   const unique=item.id??item.group??id(),group=item.group??unique
   const old=rows.find(r=>r.id===unique)
   if(old&&(old.group!==group||auto||(!old.auto&&old.y===y)))continue
   if(rows.some(r=>r.group===group&&r.id!==unique))continue
   const role=old?.role??item.role??(!auto&&due(counts(rows)[y])?'test':'train')
   const row={id:unique,group,role,x:old?.x??x,y,auto}
   if(!validExample(row))continue
   rows=rows.filter(r=>r.id!==unique);rows.push(row)
   changed.add(y);if(old)changed.add(old.y)
   if(!auto)manual=true
  }
  if(!changed.size)return false
  this.state.examples=trim(rows)
  if(manual)this.supervision++
  const c=counts(this.state.examples)
  if(manual||[...changed].some(k=>ready(c[k])))this.dirty=true
  this.save();this.schedule();this.notify();return true
 }
 schedule(){
  if(!this.state.collect||!this.dirty||this.job||this.timer!=null)return
  const c=counts(this.state.examples)
  if(!ready(c.idle)||!LABELS.slice(1).some(k=>ready(c[k])))return
  // A continuous stream must neither postpone the first fit indefinitely
  // nor start a fresh worker for every new observation.
  const wait=Math.max(1100,this.lastStart+8000-this.now())
  this.timer=setTimeout(()=>{this.timer=null;this.train()},wait)
 }
 train(){
  const s=this.state
  if(!s.collect||this.job||this.readError)return
  this.cancel()
  const revision=this.rev,supervision=this.supervision
  this.dirty=false;this.lastStart=this.now()
  const complete=(r)=>{
   if(revision!==this.rev||!s.collect)return
   this.cancel()
   // Ignore a result invalidated by user feedback. New pseudo-labels are
   // batched for the next fit and never pre-empt the current worker.
   if(supervision===this.supervision){
    const accepted=r?.accepted===true&&r.reason==='accepted'&&validModel(r.model)&&r.after?.falseCommands===0
    s.last={reason:accepted?'accepted':r?.reason||'error',before:info(r?.before),after:info(r?.after)}
    if(accepted){
     s.previous=s.current;s.current={model:r.model,number:++s.serial,at:Date.now(),score:info(r.after)}
     this.clearVotes()
    }
    this.save()
   }
   this.schedule();this.notify()
  }
  try{
   const w=this.job=this.makeWorker()
   w.onmessage=({data})=>{if(data?.id===revision)complete(data)}
   w.onerror=e=>{e.preventDefault?.();complete(null)}
   this.limit=setTimeout(()=>complete(null),45000)
   w.postMessage({id:revision,examples:s.examples,active:s.current?.model??null})
   this.notify()
  }catch{complete(null)}
 }
 // Only a stable decision on fresh single-hand samples may advise the engine.
 // Training sees the unfiltered landmarks. A network prediction is never a label.
 sense(hands,t,aspect){
  const s=this.state,model=s.apply?s.current?.model:null
  if((!model&&!s.collect)||!Array.isArray(hands)||hands.length!==1){this.reset();return null}
  const d=this.seq.push(hands[0],t,aspect)
  if(!d||this.seq.buffer.length<2){
   // Sequence may itself reset on a time discontinuity, identity or zoom change.
   this.clearVotes();this.streak=null;this.stream++;return null
  }
  if(t-this.predAt<55)return this.advice
  const x=this.seq.window()
  if(!x){this.vote=this.advice=null;return null}
  this.predAt=t
  const p=model?predict(model,x):null,prior=this.vote
  const stable=!!(p&&prior&&prior.label===p.label&&t>prior.t&&t-prior.t<=145&&prior.confidence>=.92)
  this.vote=p?{...p,t}:null
  this.advice=p?{label:p.label,confidence:p.confidence,stable,covered:model.labels}:null
  if(s.collect){
   const label=clearPose(d)
   if(label!==this.streak?.label)this.streak={label,start:t}
   if(label&&t-this.streak.start>=235&&!this.streak.episode){
    // When a new pose immediately follows a previous one, wait until
    // none of the old frames remain in its window before freezing it.
    const episode=this.observe(label,x)
    if(episode?.id!=null)this.streak.episode=episode
   }
   this.latest=this.streak.episode??this.snapshot(label,x)
  }
  return this.advice
 }
 // A retained clip's true frame interval includes any extra frame used by
 // nearest-neighbour resampling. These timestamps never enter local storage.
 snapshot(label,x){
  const at=this.now(),start=this.seq.buffer[0]?.t??at-750,end=this.seq.last?.t??at
  return {id:null,at,label,inferred:label,x,start,end,stream:this.stream,generation:this.generation}
 }
 claim(episode){
  this.claims=this.claims.filter(q=>this.now()-q.at<=15000)
  const other=this.claims.find(q=>overlaps(q,episode))
  if(other)return other.id===episode.id
  episode.id??=id();this.claims.push(episode)
  return true
 }
 observe(label,x,advice=this.advice){
  if(!this.state.collect||!validSequence(x)||!LABELS.includes(label))return null
  const episode=this.snapshot(label,x)
  this.recent=this.latest=episode
  if(!this.claim(episode))return episode
  // For manual-only learning reserve the next independent episode BEFORE
  // auto-submission. Unconfirmed reservations are never saved or evaluated.
  const c=counts(this.state.examples),corrected=c[this.corrections.get(label)]
  // For repeated misclassifications the inferred class may never be the
  // intended one. Reserve a clip for a correction without guessing its label.
  if(due(c[label])||(!c.idle.test&&due(c.idle))||(corrected&&!corrected.test&&due(corrected))||
    veto(advice,label)||episode.at-this.lastAuto<850)return episode
  this.lastAuto=episode.at
  this.add([{...episode,y:label,auto:true}])
  episode.role='train'
  return episode
 }
 filter(events,advice=this.advice){
  const direction=motionEvent(events)
  if(!direction)return events
  const x=this.seq.window()
  if(x&&this.state.collect)this.observe(direction,x,advice)
  return veto(advice,direction)?events.filter(e=>!['next','prev','forward','back'].includes(e.type)):events
 }
 target(){
  const t=this.now(),latest=this.latest,recent=this.recent
  // An unrecognized, independent motion is teachable even after a command.
  // Never replace a detected action with its overlapping follow-through.
  if(latest&&t-latest.at<=2600&&(!recent||!overlaps(latest,recent)))return latest
  if(recent&&t-recent.at<=6500)return recent
  return null
 }
 feedback(which,selected=this.target()){
  if(!this.state.collect)return 'Öğrenme kapalı.'
  if(!selected||selected.generation!==this.generation||!Number.isFinite(selected.at)||
     this.now()-selected.at>14000)return 'Yeni bir hareket gösterip tekrar dene.'
  const y=which==='correct'?selected.label:which==='wrong'?'idle':which
  if(!LABELS.includes(y))return 'Önce hareketin adını seç.'
  if(!this.claim(selected))return 'Önceki kayıtla çakıştı. Elini indirip hareketi tekrar göster.'
  const old=this.state.examples.find(r=>r.id===selected.id)
  if(old&&!old.auto&&old.y===y)return names[y]+' örneği zaten kaydedildi.'
  const role=old?.role??selected.role??(due(counts(this.state.examples)[y])?'test':'train')
  if(!this.add([{x:selected.x,y,id:selected.id,role}]))return 'Örnek kaydedilemedi.'
  if(selected.inferred)this.corrections.set(selected.inferred,y)
  selected.label=y;selected.role=role
  if(this.streak&&selected===this.latest)this.streak.episode=selected
  this.recent=selected
  return names[y]+' örneği kaydedildi.'
 }
 lesson(items){
  if(!this.state.collect||!Array.isArray(items))return
  this.reset(true)
  const rows=[]
  for(const r of items){
   if(![1,2,3].includes(r?.round)||r.auto||!validSequence(r.x))continue
   // A repaired lesson can carry the very same original training clips.
   const unique=this.lessonIds.get(r.x)??r.id??r.group??id()
   this.lessonIds.set(r.x,unique)
   rows.push({id:unique,x:r.x,y:r.y,role:r.round===3?'test':'train'})
  }
  this.add(rows)
 }
 summary(){
  const {examples,current,collect,apply,previous,last}=this.state
  return {counts:counts(examples),total:examples.length,collect,apply,number:current?.number??0,
    labels:current?.model.labels||[],score:current?.score||null,previous:previous?.number??0,
    last,busy:!!this.job,saved:this.saved}
 }
}

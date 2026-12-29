// Frame-level diagnostic only. Never dispatches an input or extrapolates
// commands from the classifier. A new causal filter is used for each clip.
import {IntentFilter, temporalPolicy} from './temporal.mjs'

export const variants=Object.freeze(['talk','hair','scratch','lower'])
export const names=Object.freeze({
 point:'İşaret etme',pinch:'Kıstırma',v:'V işareti',next:'İleri',prev:'Geri',
 idle:'Doğal hareket',unknown:'Belirsiz',talk:'Konuşma',hair:'Saç düzeltme',
 scratch:'Kaşınma',lower:'Eli indirme'
})
const active=['point','pinch','v','next','prev']
export const steps=Object.freeze([...active,...variants])
export const stepKey=c=>c.variant||c.label
const sum=(list,key)=>list.reduce((s,x)=>s+x[key],0)
const tally=(predicted,label)=>{
 const histogram=Object.fromEntries([...active,'idle','unknown'].map(l=>[l,0]))
 for(const p of predicted)histogram[p]++
 const confusedWith=Object.fromEntries(active.filter(k=>k!==label&&histogram[k]).map(k=>[k,histogram[k]]))
 const matched=histogram[label],falseCommands=Object.values(confusedWith).reduce((s,n)=>s+n,0)
 return {matched,count:predicted.length,abstained:histogram.unknown,falseCommands,confusedWith,histogram,
  passed:!falseCommands&&(label==='idle'||matched>=.6*predicted.length)}
}
export function assessClip(clip,out){
 const {label,variant,times}=clip
 const raw=tally(out,label)
 const key=stepKey(clip)
 const item={label,variant:variant||null,step:key,title:names[key],...raw,rawPassed:raw.passed}
 // Old fixtures without times only support a raw score. Never invent FPS.
 if(!times)return item
 const filter=new IntentFilter()
 const resets=new Set(clip.breaks||[])
 const after=out.map((p,i)=>{
   if(resets.has(i))filter.reset()
   return filter.update(p,times[i])
 })
 const filtered=tally(after,label)
 const mistakes=[]
 for(let i=0;i<out.length;i++){
   const p=out[i]
   if(p!==label&&active.includes(p))mistakes.push({frame:i+1,atMs:Math.round(times[i]-times[0]),
     predicted:p,predictedName:names[p],afterFilter:after[i],blocked:after[i]!==p})
 }
 return {...item,filtered,mistakes,passed:filtered.passed,
  durationMs:Math.round(times.at(-1)-times[0]),blockedFrames:raw.falseCommands-filtered.falseCommands}
}
export function assess(clips,trainingFrames,model,predict,checkOnly){
 // One whole motion is one command. Never count a sustained hand
 // position as a set of successful transition frames.
 const details=clips.map(c=>{
   const transitions=c.transitions||[]
   if(c.swipe){
     const passed=transitions.length===1&&transitions[0].type===c.label
     return {step:c.label,label:c.label,title:names[c.label],swipe:true,transitions,
       count:c.n,durationMs:c.durationMs,passed,rawPassed:passed,
       falseCommands:0,blockedFrames:0,filtered:{falseCommands:0,passed}}
   }
   const d=assessClip(c,c.frames.map(f=>predict(model,f).label))
   if(transitions.length){
     d.passed=false;d.rawPassed=false;d.transitions=transitions
   }
   return d
 })
 const errors=details.filter(d=>!d.passed).map(d=>d.step)
 const rawErrors=details.filter(d=>!d.rawPassed).map(d=>d.step)
 const timed=details.every(d=>d.filtered)
 const passed=errors.length===0
 return {model:passed&&!checkOnly?model:null,checkOnly,passed,correct:details.length-errors.length,
  total:details.length,errors,rawErrors,details,reason:passed?'':'Bazı adımlarda eşleşme yetersiz kaldı veya yanlış bir poz algılandı.',
  unexpectedTransitions:details.reduce((n,d)=>n+(d.transitions?.length||0)-
    (d.swipe&&d.transitions.some(e=>e.type===d.label)?1:0),0),
  trainingFrames,validationFrames:sum(details,'count'),
  rawFalseFrames:sum(details,'falseCommands'),filteredFalseFrames:timed?sum(details.map(d=>d.filtered),'falseCommands'):null,
  blockedFrames:timed?sum(details,'blockedFrames'):null,temporalPolicy:timed?temporalPolicy:null,
  scoreBasis:timed?'filtered':'raw'}
}

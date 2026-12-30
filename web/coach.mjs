import {localize,formatText,lang} from './classic-language.mjs'
import {SwipeEngine,isSwipe} from './swipe.mjs'
import {LessonClip} from './sequence.mjs'
import {inspectHand,navigationHands} from './gestures.mjs'
import {installProfileTransfer} from './profile-transfer.mjs'
import {installHistory} from './history.mjs'
import {motionStats,measureContact,contactStats,pipelineStats} from './motion-stats.mjs'
import {clipStats} from './performance.mjs'
import {accept,sample,fit,predict,validModel,safeNegative,validateProfile,pinchGeometry,recommendedPinchGap} from './learn.mjs'
import {steps,variants,names} from './assessment.mjs'
import {renderReport,publicResult,captureSettings,cameraTypeName} from './report.mjs'
const key='elpilot.personal.12.2',oldKey='elpilot.personal.12.1'
const prompts={
 point:['☝️','İşaret et','İşaret parmağın hafif bükülü kalabilir. Diğer üç parmağını kıvır, başparmağını işaretten ayır.'],
 pinch:['🤏','Kıstır ve tut','Başparmak ve işaret uçlarını birleştir. Diğer üç parmağını hafifçe kıvır. Teması kameraya göster ve çubuk dolana kadar tut.'],
 v:['✌️','V işareti','İşaret ve orta parmağını açıp V yap. Elini sabit tut.'],
 next:['','İleri · Sağdan sola','Sağ veya sol elini göster. İşaret gelince elini sola kaydır veya bileğinden sola doğru kısa bir savurma yap. Avucun sabit de kalabilir.'],
 prev:['','Geri · Soldan sağa','Sağ veya sol elini göster. İşaret gelince elini sağa kaydır veya bileğinden sağa doğru kısa bir savurma yap. Avucun sabit de kalabilir.'],
 talk:['💬','Konuşma','Bir konuyu anlatır gibi elini göğüs hizasında hafifçe hareket ettir. Parmaklarını gevşet.'],
 hair:['','Saç düzeltme','Elini şakağının yanına getir. Saçını düzeltir gibi yavaşça geriye götür. Parmakların görünsün.'],
 scratch:['','Kaşınma','Parmaklarını hafifçe büküp yanağının yanında kaşınma hareketi yap. Elini yüzünün arkasına gizleme.'],
 lower:['','Eli indirme','Elini göğüs hizasından beline doğru yavaşça indir. Elin kadrajda kalsın.']
}
const cues={
 next:'<path d="M21 12H3m7-7-7 7 7 7"/><path opacity=".45" d="M21 7h-5m5 10h-5"/>',
 prev:'<path d="M3 12h18m-7-7 7 7-7 7"/><path opacity=".45" d="M3 7h5M3 17h5"/>',
 hair:'<path d="M7 16c-4-7 0-12 5-12 5 0 7 3 7 7v6l-2 3h-5l-1-2M19 10c-2 0-5-1-6-3l-1 3-3 2M15 13h.1M4 11 3 6l5 1M3 6l4 4"/>',
 scratch:'<path d="M7 12V8a5 5 0 0 1 10 0v3l2 3-2 1v3l-2 1h-3M14 10h.2M3 16l3 3m-1-5 3 3m-1-5 3 3M4 20l5-5"/>',
 lower:'<path d="M4 4v6l3 3V5m3-2v8m3-8v8m3-6v7l-3 4v3H8v-3l-3-4M20 8v12m-3-3 3 3 3-3"/>'
}
const $=id=>document.getElementById(id)
function pane(id){
 for(const p of ['prep','lesson','report'])$(p).hidden=p!==id
 $('coach').scrollTop=0
}
function illustration(k){
 if(cues[k])return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">'+cues[k]+'</svg>'
 const id=prompts[k][0].codePointAt(0).toString(16)
 return '<img src="examples/'+id+'.svg" alt="">'
}
function setList(language){
 $('poseList').innerHTML=steps.map((k,i)=>'<div class="'+(variants.includes(k)?'natural':'')+'"><i aria-hidden="true">'+illustration(k)+'</i><b>'+(i+1)+' · '+localize(names[k],language)+'</b></div>').join('')
}
function skeleton(el,r){
 const w=el.clientWidth,h=el.clientHeight
 if(el.width!==w||el.height!==h){el.width=w;el.height=h}
 const ctx=el.getContext('2d'),scale=Math.min(w/r.w,h/r.h),W=r.w*scale,H=r.h*scale
 ctx.clearRect(0,0,w,h)
 for(const hand of r.hands){
  const p=hand.lm.map(([x,y])=>[(w-W)/2+W*(1-x),(h-H)/2+H*y])
  ctx.strokeStyle='#bdfbd0';ctx.lineWidth=2
  for(const sequence of [[0,1,2,3,4],[0,5,6,7,8],[5,9,10,11,12],[9,13,14,15,16],[13,17,18,19,20],[17,0]]){
   ctx.beginPath();ctx.moveTo(...p[sequence[0]])
   for(const j of sequence.slice(1))ctx.lineTo(...p[j])
   ctx.stroke()
  }
  ctx.fillStyle='#cdfb87'
  for(const q of p){ctx.beginPath();ctx.arc(...q,3,0,Math.PI*2);ctx.fill()}
 }
}
// Never reuse a held-out recording. On repair, untouched training clips
// remain in RAM only, and both members of a confused pair get new examples.
export function trainingPlan(only=false,selected=steps){
 const practice=steps.filter(step=>selected.includes(step))
 const items=(round,list)=>list.map(step=>({round,step}))
 return [...(only?[]:[...items(1,practice),...items(2,practice)]),...items(3,steps)]
}
export function correctionSteps(report){
 if(!report||report.passed||report.checkOnly||!report.details?.length)return []
 const required=new Set(report.errors)
 for(const d of report.details){
   if(!d.passed)for(const name of Object.keys(d.filtered?.confusedWith||{}))required.add(name)
 }
 if(required.has('pinch')||required.has('talk')){
   required.add('pinch');required.add('talk')
 }else if(![...required].some(isSwipe))return []
 return steps.filter(step=>required.has(step))
}
export function reserveTraining(clips,replace){
 if(!replace.length)return []
 return clips.filter(c=>(c.round===1||c.round===2)&&!replace.includes(c.variant||c.label))
}
function trainingTip(key,f){
 if(key==='pinch')return pinchGeometry(f)==='pinchGap'?
   'Uçlar birleştiyse elini hafifçe çevir. Kamerada temas noktası görünmeli.':
   'İki parmağın birleştiği yeri göster. Diğer üç parmağı gevşekçe kıvır.'
 return pinchGeometry(f)==='contact'?'Kıstırmayı bırak. Başparmak ve işaret parmağını ayır.':
   'Elini rahat bırak. Bir şeyi işaret etmeden avucunu hafifçe yana çevir.'
}
export function createCoach({camera,start,hand,info,zoom=()=>false,cameraMode=()=>({}),onLesson,language=lang}){
 const t=text=>localize(text,language)
 const format=(template,values)=>formatText(template,values,language)
 function line(id,value){
  const text=t(value)
  if($(id).textContent!==text)$(id).textContent=text
 }
 const msg=text=>line('coachText',text)
 let saved=null,stage='intro',records=[],clip=[],timings=[],times=[],breaks=[],idx=0,round=1,label,step,paused=false,
     last=-Infinity,stable=null,since=0,goAt=0,match=0,report=null,side=null,checkOnly=false,auto=false,
     missed=0,interrupted=false,session=null,plan=[],redo=[],readiness=null
 const swipe=new SwipeEngine()
 // Keep feature windows out of profile fitting, reports and history. The
 // record keys also drop abandoned steps when the user backs up or exits.
 const episodes=new WeakMap()
 let transitions=[],contact=[],motion,pipeline,trace,lessonId
 const dialog=$('coach')
 const archive=installHistory(language)
 const repair=document.createElement('button')
 repair.type='button';repair.id='repairTraining';repair.className='solid'
 repair.hidden=true;repair.textContent=t('Eksikleri çalış')
 $('retry').after(repair)
 // The old key remains compatible with the old program. New profiles
 // are stored separately and replace nothing until explicitly accepted.
 for(const k of [key,oldKey]){
   try{
    const p=JSON.parse(localStorage.getItem(k))
    if(p?.passed&&validModel(p.model)){saved=p;break}
   }catch{}
 }
 const transfer=installProfileTransfer(()=>saved,candidate=>{
  if(!dialog.open||stage!=='intro'||!persist(candidate))return false
  saved=candidate;profile()
  return true
 },language)
 function persist(value=saved){
  try{
    if(value)localStorage.setItem(key,JSON.stringify(value))
    else for(const k of [key,oldKey])localStorage.removeItem(k)
    return true
  }catch{return false}
 }
 function profile(){
  transfer.refresh()
  $('profile').hidden=!saved
  line('profile',saved?.use?'Kişisel filtre açık':'Kişisel filtre kapalı')
  $('savedBlock').hidden=$('testSaved').hidden=!saved
  $('useProfile').checked=!!saved?.use
  line('goLearn',saved?'Yeni profil eğit':camera()?'Eğitime başla':'Kamerayı aç ve başla')
  line('prepNote',saved?(saved.model.version==='ElPilot-personal-1'?t('Önceki sürümün profili var.')+' ':'')+
    t('Kayıtlı profili 9 adımda, değiştirmeden sınayabilirsin.'):'Kişisel profil yalnızca onayınla saklanır.')
 }
 function reset(){
  swipe.reset();transitions=[];contact=[];pipeline=pipelineStats();motion=null;trace=null
  clip=[];timings=[];times=[];breaks=[];readiness=null;missed=0;interrupted=false;stable=null;match=0;last=-Infinity;since=0;goAt=0;$('clip').value=0
 }
 function release(){
  transfer.close()
  $('mirror').srcObject=null;records=[];report=null;session=null;plan=[];redo=[];repair.hidden=true;reset();stage='intro';side=null;paused=false
  const c=$('marks');c.getContext('2d').clearRect(0,0,c.width,c.height)
 }
 function prep(){release();profile();archive.refresh();setList(language);pane('prep')}
 function open(){
  if(dialog.open)return
  prep();dialog.showModal()
 }
 function prompt(index,wait=0){
  reset();idx=index;step=plan[index].step;round=plan[index].round
  label=variants.includes(step)?'idle':step
  if(lessonId)trace=new LessonClip()
  if(isSwipe(step))motion=motionStats(step)
  const guided=round===3||label==='idle'||isSwipe(step)
  stage=guided?(auto?'auto':'test'):'prepare'
  goAt=performance.now()+wait
  $('lesson').dataset.label=label
  $('lesson').dataset.step=step
  const title=checkOnly?'Kayıtlı profili sına':round===3?'3. tur · Bağımsız sınama':round===1?'1. tur · Rahat duruş':'2. tur · Elinin konumunu biraz değiştir'
  line('round',session.repairs.length&&round<3?format('{round}. tur · Eksikleri çalış',{round}):title)
  $('lesson').dataset.round=round
  $('lesson').dataset.phase='ready'
  line('step',(index+1)+' / '+$('course').max)
  $('course').value=index
  $('poseExample').innerHTML=illustration(step);line('prompt',prompts[step][1])
  const instructions=[prompts[step][2]]
  if(step==='talk'){
   if(side==='Right'||side==='Left')instructions.push(side==='Right'?'Sağ eline dön.':'Sol eline dön.')
   if(round<3)instructions.push('Başparmağını ve işaret parmağını ayır.')
  }
  line('instruction',instructions.map(t).join(' '))
  $('backStep').disabled=!index||round===3
  $('take').hidden=stage!=='test'
  if(stage==='test'){
    msg('Hazırım’ı seç veya diğer elinle boşluk tuşuna bas.');$('take').focus({preventScroll:true})
  }else if(guided)msg('Geri sayım bitince harekete başla.')
  else msg(wait?'Örnek alındı. Yeni hareketi göster.':'Pozu göster ve sabit tut.')
  line('captureStatus',guided?'Hazırlan':'Hareket bekleniyor')
 }
 function begin(only){
  if(!dialog.open||only&&!saved||!$('distanceCm').reportValidity())return
  release();checkOnly=only;auto=$('autoNext').checked
  lessonId=!only&&typeof onLesson==='function'
   ?(globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)):null
  const kind=$('cameraKind')
  const mode=cameraMode()||{}
  const requested={
   pipeline:['hybrid','standard'].includes(mode.pipeline)?mode.pipeline:null,
   resolution:['hd','full','classic'].includes(mode.resolution)?mode.resolution:null
  }
  session={digitalZoom:zoom()?2:1,cameraMode:requested,distanceCm:$('distanceCm').valueAsNumber||null,cameraType:kind.value||null,
   cameraTypeName:cameraTypeName({cameraType:kind.value}),mode:only?'test-saved':'train-and-test',
   startedAt:new Date().toISOString(),retries:{},retryReasons:[],repairs:[],autoCountdown:auto}
  plan=trainingPlan(only)
  $('course').max=plan.length
  pane('lesson');line('rest','Ara ver');prompt(0)
  if(!camera()){line('captureStatus','Kamera hazırlanıyor…');start()}
 }
 function abortClip(reason,code){
  const attempt=session.repairs.length+1
  const old=session.retryReasons.find(d=>d.round===round&&d.step===step&&d.code===code&&d.attempt===attempt)
  if(old)old.count++
  else session.retryReasons.push({attempt,round,step,code,reason,count:1})
  session.retries[step]=(session.retries[step]||0)+1
  if(!records.length)side=null
  prompt(idx,auto?1200:0)
  $('lesson').dataset.phase='retry';msg(reason);line('captureStatus','Adımı tekrarla')
 }
 function pause(){
  if(['intro','done'].includes(stage)||paused)return
  reset();$('lesson').dataset.phase='ready';paused=true;line('rest','Devam et');$('take').hidden=true;$('backStep').disabled=true
  msg('Ara verildi. Bu adım yeniden başlayacak.');line('captureStatus','Duraklatıldı')
 }
 function resume(){paused=false;line('rest','Ara ver');prompt(idx)}
 function countdown(ms){
  stage='count';$('lesson').dataset.phase='count';$('take').hidden=true;goAt=performance.now()+ms
  msg(isSwipe(step)?'Geri sayım bitince elini veya parmaklarını ok yönünde bir kez savur.':step==='pinch'?'Şimdi kıstır ve çubuk dolana kadar tut.':label==='idle'?'Geri sayım bitince hareketi yap.':'Şimdi pozu hazırla. Çubuk dolana kadar koru.')
 }
 function take(){if(!paused&&stage==='test')countdown(1900)}
 function finishStep(record){
  records.push(record)
  if(!trace?.x)return
  if(isSwipe(step)&&(!trace.matched||transitions.length!==1||transitions[0].type!==step))return
  const id=[lessonId,record.attempt,round,step].join('/')
  episodes.set(record,{id,y:label,x:trace.x,round})
 }
 async function notifyLesson(items){
  try{await onLesson(items)}
  catch{info(t('Kişisel öğrenme örnekleri aktarılamadı. Sınama sonucunu inceleyebilirsin.'))}
 }
 function complete(){
  report=checkOnly?validateProfile(saved.model,records):fit(records)
  session.cameraSettings=captureSettings($('feed'))
  session.hand=side
  session.profileVersion=checkOnly?saved.model.version:report.model?.version||null
  session.finishedAt=new Date().toISOString()
  session.captures=records.map(c=>({round:c.round,step:c.variant||c.label,frames:c.n??c.frames.length,attempt:c.attempt,
    readyWaitMs:c.readyWaitMs,timing:c.timing,captureMode:c.captureMode,
    pipeline:c.pipeline,motion:c.motion,contact:c.contact,
    skippedFrames:c.missed,durationMs:c.durationMs??Math.round(c.times.at(-1)),processingWidth:c.w,processingHeight:c.h}))
  report.session=session;report.checkOnly=checkOnly
  redo=correctionSteps(report)
  // A repair reuses some training records. Submit each episode only once.
  const items=[]
  for(const record of records){
   const item=episodes.get(record)
   if(item){items.push(item);episodes.delete(record)}
  }
  records=reserveTraining(records,redo)
  repair.hidden=!redo.length
  report.repairSteps=redo
  archive.save(publicResult(report))
  stage='done';reset();$('mirror').srcObject=null
  renderReport(report,language);pane('report')
  if(!checkOnly&&items.length)notifyLesson(items)
 }
 repair.onclick=()=>{
  if(!dialog.open||stage!=='done'||!report||checkOnly||report.passed||!redo.length)return
  session.repairs.push({startedAt:new Date().toISOString(),replacedSteps:redo.slice(),
    previousErrors:report.errors.slice(),previousScore:report.correct,previousFilteredFalseFrames:report.filteredFalseFrames})
  plan=trainingPlan(false,redo);$('course').max=plan.length
  report=null;repair.hidden=true;paused=false
  pane('lesson');line('rest','Ara ver');prompt(0)
 }
 function watchMotion(hands,h,a,ts,aspect){
  if(hands.length>1)swipe.clear()
  const type=swipe.update(h,a,ts,aspect)
  if(type)transitions.push({type,atMs:Math.round(ts-since),...swipe.trigger})
  return type
 }
 function motionFrame(r,ts,h,aspect){
  const a=inspectHand(h,aspect)
  pipeline.add(r.pipeline)
  motion.add(r.hands.length,h,a,ts,aspect)
  const match=watchMotion(r.hands,h,a,ts,aspect)===step
  trace?.add(h,ts,aspect,match)
  const elapsed=ts-since
  last=ts
  if(a&&h.score>=.60){
    timings.push({at:r.arrivalAt,age:r.arrivalAt-ts,model:r.ms})
  }else missed++
  $('lesson').dataset.phase='record'
  $('clip').value=Math.min(1,elapsed/2500)
  line('captureStatus',transitions.length?'Algılandı · '+names[transitions.at(-1).type]:'Şimdi hareket et')
  msg(transitions.length?'Elini gevşet ve bekle.':step==='next'?'Elini veya parmaklarını sola savur.':'Elini veya parmaklarını sağa savur.')
  // Round 3 keeps the entire window, counting missing, wrong or repeated
  // gestures as failures. No expected-direction prefilter during the test.
  if(elapsed<2500)return
  if(timings.length<4){abortClip('Elini kadrajda tutup tekrar dene.','coverage');return}
  if(round<3&&(transitions.length!==1||transitions[0].type!==step)){
    abortClip('Tek elini göster. Elini veya parmaklarını ok yönünde savur ve bir an bekle.','stroke');return
  }
  finishStep({round,label,swipe:true,transitions,n:timings.length,durationMs:Math.round(elapsed),
    timing:clipStats(timings),captureMode:r.captureMode||null,attempt:session.repairs.length+1,
    pipeline:pipeline.summary(),motion:motion.summary(),missed,w:r.w,h:r.h})
  prompt(idx+1,820)
 }
 function frame(r,ts){
  if(!dialog.open||['intro','done'].includes(stage))return
  const mirror=$('mirror'),stream=$('feed').srcObject
  if(stream&&mirror.srcObject!==stream)mirror.srcObject=stream
  skeleton($('marks'),r)
  if(document.hidden){pause();return}
  if(paused||stage==='test'||!Number.isFinite(ts))return
  const now=performance.now()
  if(stage==='auto'&&now>=goAt)countdown(3500)
  if(stage==='count'){
   const left=goAt-now
   if(left>0){line('captureStatus',format('{seconds} sn · Hazırlan',{seconds:Math.ceil(left/1000)}));return}
   // In the first two rounds, wait until the previous command is gone.
   // The held-out third round always starts on time without reading a label.
   stage=round<3&&step==='talk'?'relax':'capture'
   since=ts
   if(stage==='relax')readiness=ts
  }
  if(now<goAt)return
  const h=r.hands.length===1?r.hands[0]:null,aspect=r.w/r.h
  const single=hand()==='any'||hand()===h?.handed
  const same=(!side||h?.handed===side)&&single
  const f=h&&same&&h.score>=.57?sample(h,aspect):null
  if(last!==-Infinity&&(ts-last>320||ts<=last)&&stage==='capture'){
    abortClip('Görüntü kesildi. Aynı hareketi tekrar göster.','timing');return
  }
  if(isSwipe(step)){
    if(stage==='capture'){
      const hands=navigationHands(r.hands,aspect)
      motionFrame({...r,hands},ts,hands.length===1?hands[0]:null,aspect)
    }
    return
  }
  const observed=stage==='capture'&&round===3?inspectHand(h,aspect):null
  if(stage==='capture'&&round===3)watchMotion(r.hands,h,observed,ts,aspect)
  if(!f){
   // Permit brief self-occlusion next to the face. Missing frames cannot
   // bridge two isolated predictions, and never count as correct negatives.
   if(stage==='capture'&&label==='idle'&&r.hands.length<=1&&(!h||same)&&
      ts-(last===-Infinity?since:last)<=240){
     trace?.add(null,ts,aspect)
     pipeline.add(r.pipeline);missed++;interrupted=true;line('captureStatus','Elini kadrajda tut');return
   }
   if(stage==='capture'){
    if(r.hands.length>1)abortClip('Yalnızca tek elini kadrajda tut.','multiple')
    else if(!h)abortClip('Elin kayboldu. Bileğini ve parmaklarını kadrajda tut.','missing')
    else if(!same)abortClip('İlk turdaki elini kullan. Bileğini kameraya çevir.','hand')
    else abortClip('El net görünmedi. Yaklaş veya elini kameraya çevir.','quality')
   }
   else {
    stable=null;$('clip').value=0
    line('captureStatus',!h?'Tek el göster':!same?'Aynı eli kullan':'Elini yaklaştır')
    if(stage==='relax')msg('Elini göğüs hizasında kameraya göster. Ölçüm henüz başlamadı.')
   }
   return
  }
  if(stage==='relax'){
   const ready=safeNegative(f)&&pinchGeometry(f)!=='contact'
   if(!ready||ts-last>150||ts<=last)stable=null
   if(!ready){
    $('lesson').dataset.phase='retry';line('captureStatus','Elini gevşet')
    msg(trainingTip('talk',f));last=ts;return
   }
   if(stable===null)stable=ts
   last=ts
   if(ts-stable<160){
    $('lesson').dataset.phase='ready';line('captureStatus','Başlamak üzere')
    msg('Parmakların gevşek kalsın. Birazdan konuşma hareketini yap.');return
   }
   stage='capture';since=ts;readiness=Math.round(ts-readiness)
  }
  last=ts
  // Only the active training poses wait for a matching geometric shape.
  // No expected-label check is allowed during the held-out test.
  const positive=round<3&&label!=='idle'
  const ok=!positive||accept(label,h,aspect)
  if(stage==='prepare'){
   if(!ok){stable=null;$('clip').value=0;line('captureStatus','Poz bekleniyor');msg(step==='pinch'?trainingTip(step,f):prompts[step][2]);return}
   if(stable===null)stable=ts
   $('clip').value=Math.min(.18,(ts-stable)/2000)
   line('captureStatus','Poz görüldü');msg('Biraz daha tut.')
   if(ts-stable<360)return
   since=ts;stage='capture'
  }
  if(stage!=='capture')return
  trace?.add(h,ts,aspect)
  if(!side)side=h.handed
  const time=ts-since
  if(interrupted&&clip.length)breaks.push(clip.length)
  interrupted=false
  pipeline.add(r.pipeline)
  timings.push({at:r.arrivalAt,age:r.arrivalAt-ts,model:r.ms})
  if(step==='pinch'||step==='talk'){
    contact.push(measureContact(h,observed??inspectHand(h,aspect),f,aspect))
  }
  clip.push(f);times.push(time);if(ok)match++
  const duration=label==='idle'?1800:1150
  $('clip').value=.18+.82*Math.min(1,time/duration,clip.length/8)
  line('captureStatus',format(clip.length===1?'Ölçülüyor · 1 kare':'Ölçülüyor · {count} kare',{count:clip.length}))
  const adjust=round<3&&((step==='talk'&&!safeNegative(f))||(step==='pinch'&&!ok))
  $('lesson').dataset.phase=adjust?'retry':'record'
  msg(adjust?trainingTip(step,f):label==='idle'?'Şimdi hareketi yap. Elin kadrajda kalsın.':
    step==='pinch'?'Parmakların birleşik kalsın. Çubuk dolunca bırak.':'Hareketi koru. Çubuk dolunca bırak.')
  if((time<duration||clip.length<8)&&clip.length<180)return
  if(missed>(clip.length+missed)*.25){abortClip('El sık sık kayboldu. Kameraya dönerek tekrar dene.','coverage');return}
  if(positive&&match/clip.length<.80){abortClip('Poz değişti. Çubuk dolana kadar aynı şekilde tut.','pose');return}
  const unique=[...new Map(clip.map(f=>[f.map(x=>x.toFixed(6)).join(','),f])).values()]
  if(unique.length<5){abortClip('Görüntü yenilenmedi. Bileğini hafifçe çevir.','frozen');return}
  if(round<3&&label==='idle'&&unique.filter(safeNegative).length<Math.max(5,unique.length*.5)){
    abortClip('Hareket komuta benziyor. Parmaklarını gevşeterek tekrar dene.','negative');return
  }
  finishStep({round,label,timing:clipStats(timings),captureMode:r.captureMode||null,attempt:session.repairs.length+1,readyWaitMs:readiness,variant:label==='idle'?step:undefined,frames:clip,transitions,contact:contactStats(contact),pipeline:pipeline.summary(),times,breaks,missed,w:r.w,h:r.h})
  if(idx+1===plan.length){complete();return}
  prompt(idx+1,820)
 }
 $('goLearn').onclick=()=>begin(false)
 $('testSaved').onclick=()=>begin(true)
 $('retry').onclick=prep
 $('backStep').onclick=()=>{
  if(idx>0&&round!==3&&!paused){records.pop();if(!records.length)side=null;prompt(idx-1,550)}
 }
 $('rest').onclick=()=>paused?resume():pause()
 $('take').onclick=take
 dialog.addEventListener('keydown',e=>{
  if(e.code==='Space'&&stage==='test'&&!paused){e.preventDefault();if(!e.repeat)take()}
 })
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&dialog.open)pause()})
 $('keep').onclick=()=>{
  if(!report?.passed||checkOnly||!validModel(report.model))return
  saved={use:true,passed:true,model:report.model}
  info(t(persist()?'Kişisel filtre açık. Önce önizlemede ve hız testinde dene.':'Profil yalnızca bu oturumda kullanılabiliyor.'))
  profile();dialog.close()
 }
 $('useProfile').onchange=()=>{if(saved){saved.use=$('useProfile').checked;persist();profile()}}
 $('clearProfile').onclick=()=>{
  if(saved&&confirm(t('Bu panelde kayıtlı yeni ve eski Handestro profillerini silmek istiyor musun?'))){
    saved=null;if(!persist())info(t('Tarayıcıdaki profil silinemedi.'));profile()
  }
 }
 $('statsFile').onclick=()=>{
  if(!report)return
  const url=URL.createObjectURL(new Blob([JSON.stringify(publicResult(report),null,2)],{type:'application/json'}))
  const a=document.createElement('a');a.href=url;a.download=(language==='tr'?'Handestro_Sonuc':'Handestro_Result')+(session.distanceCm?'_'+session.distanceCm+'cm':'')+'.json'
  a.click();setTimeout(()=>URL.revokeObjectURL(url),4000)
 }
 dialog.addEventListener('close',release)
 profile()
 return {
  open,frame,pause,
  intent(h,aspect){return saved?.use?predict(saved.model,sample(h,aspect)).label:null},
  profileInfo(){return {enabled:!!saved?.use,version:saved?.model?.version||null,limit:saved?.use?recommendedPinchGap(saved.model):null}}
 }
}

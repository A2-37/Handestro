import {localize,formatText,lang} from './classic-language.mjs'
import {names} from './assessment.mjs'
const $=id=>document.getElementById(id)
function el(tag,txt='',css=''){
 const element=document.createElement(tag)
 element.textContent=txt
 if(css)element.className=css
 return element
}
function line(list,css=''){
 const row=el('div','','line '+css)
 list.forEach((s,i)=>row.append(el(css==='title'||i!==3?'span':'strong',s)))
 $('results').append(row)
}
function metric(title,value,warn=false){
 const card=el('div',title,warn?'warn':'')
 card.append(el('b',value));$('metrics').append(card)
}
// Resolution and frameRate are browser settings, not a hardware benchmark.
// Never export a camera label, device id, local weights, video or landmarks.
export function captureSettings(video){
 const t=video.srcObject?.getVideoTracks?.()?.[0]?.getSettings?.()||{}
 return {width:t.width||null,height:t.height||null,configuredFps:t.frameRate||null}
}
// Save the original camera category in reports regardless of the display language.
const cameraTypes={'external-usb':'Harici USB',internal:'Dahili',other:'Diğer'}
export function cameraTypeName(session,language='tr'){
 const code=session.cameraType
 const name=Object.hasOwn(cameraTypes,code)?cameraTypes[code]:session.cameraTypeName
 return typeof name==='string'?localize(name,language):null
}
export function publicResult(report){
 const {model,...data}=report
 return {...data,version:'15.1.0'}
}
// Compress the visible report, not the exported frame history. A gap in
// frame numbers or an interruption longer than the causal filter's window
// marks a new episode even if the mistaken label before and after matches.
export function mistakeRuns(mistakes,maxGap=150){
 const runs=[]
 for(const m of mistakes){
   let run=runs.at(-1)
   if(!run||run.predicted!==m.predicted||m.frame!==run.end+1||m.atMs-run.until>maxGap){
     run={predicted:m.predicted,name:m.predictedName,start:m.frame,from:m.atMs,count:0,blocked:0}
     runs.push(run)
   }
   run.end=m.frame;run.until=m.atMs;run.count++
   if(m.blocked)run.blocked++
 }
 return runs
}
function reportText(language){
 const t=(text,values)=>values?formatText(text,values,language):localize(text,language)
 const frames=count=>t(count===1?'1 kare':'{count} kare',{count})
 const motionName=e=>t(names[e.type])+(e.kind==='fingers'?' · '+t('Parmak'):e.kind==='palm'?' · '+t('Avuç'):'')
 return {t,frames,motionName,locale:language==='tr'?'tr-TR':'en'}
}
function describe(run,t){
 if(run.count===1)return t('{frame}. kare',{frame:run.start})+' · '+run.from+' ms · '+t(run.blocked?'Engellendi':'Filtreden geçti')
 return t('{start}–{end}. kareler',run)+' · '+run.from+'–'+run.until+' ms · '+
   t('{blocked} engellendi, {passed} geçti',{blocked:run.blocked,passed:run.count-run.blocked})
}
// Use the recorded pipeline state, never infer OpenCV from the switch alone.
export function pipelineLabel(captures=[],language='tr'){
 const clips=captures.filter(c=>c.round===3)
 const present=clips.map(c=>c.pipeline).filter(Boolean)
 if(!present.length)return ''
 const {t}=reportText(language)
 const active=new Set(present.map(p=>p.active))
 const fallback=present.reduce((sum,p)=>sum+p.fallbackFrames,0)
 const mixed=active.size>1||active.has('mixed')
 const partial=present.length!==clips.length||present.some(p=>p.missingFrames)
 const label=mixed?'Karma işleme':active.has('opencv')?'OpenCV + MediaPipe':
  active.has('fallback')?'Standart işleme geçildi':'Standart · MediaPipe'
 const parts=[t(label)]
 if(fallback)parts.push(t(fallback===1?'1 karede yedek işleme':'{count} karede yedek işleme',{count:fallback}))
 if(partial)parts.push(t('Eksik ölçüm'))
 return parts.join(' · ')
}
export function guidance(d,motion,language='tr'){
 if(d.passed)return ''
 const {t}=reportText(language)
 if(d.swipe&&motion&&!d.transitions?.length){
   if(motion.oppositeFrames>motion.expectedFrames)
    return t('Hareketin çoğunlukla ters yöndeydi.')+' '+t(d.step==='next'?'Sağdan sola savur.':'Soldan sağa savur.')
   if(!motion.expectedFrames)return t('Elin net görünmüyor. Sağ veya sol elini tamamen kadraja getir.')
   if(!motion.readyPairs)return t('Başlangıç pozu yakalanamadı. Önce elini kısa bir an göster, sonra yana savur.')
 }
 if(d.swipe)return t(d.step==='next'?'Sağ veya sol elini sağdan sola kaydır. Avucunu sabit tutarak sadece parmaklarını sola savurman da yeterli.':
   'Sağ veya sol elini soldan sağa kaydır. Avucunu sabit tutarak sadece parmaklarını sağa savurman da yeterli.')
 if(d.step==='pinch'){
   const reasons=d.diagnostics?.unknownReasons||{}
   const counts=d.abstained?t(d.abstained===1?'1 kare belirsiz.':'{count} kare belirsiz.',{count:d.abstained})+' ':''
   if(d.diagnostics?.projectedGapMedian<=.18&&d.diagnostics.rawGapMedian>d.diagnostics.pinchLimit)
     return counts+t('Görüntüde uçlar yakın, derinlik tahmininde aralık büyük. Teması koruyup elini hafifçe çevir.')
   if(reasons.pinchGap>0&&reasons.pinchGap>=d.count/2)
     return counts+t('Parmak aralığı büyük görünüyor. Uçları birleştir ve elini kameraya çevir.')
   if(reasons.pinchShape>0&&reasons.pinchShape>=d.count/2)
     return counts+t('Orta parmağını başparmağından ayır. Kıstırmayı yandan göster.')
   return counts+t('Uçlar zaten temas ediyorsa elini hafifçe çevirip birleşim yerini kameraya göster.')
 }
 if(d.step==='talk'&&d.confusedWith?.point)
   return t('Konuşurken bazı kareler işaret etme olarak tanındı. Elini doğal biçimde hareket ettirerek yeniden dene.')
 if(d.step==='talk'&&d.confusedWith?.pinch)
   return t('Konuşurken elini rahat bırak. Kıstırma ile karışmayı azaltmak için parmak uçlarını ayır.')
 return ''
}
function addDiagnostics(details,session,{t,locale}){
 const rows=session.retryReasons||[]
 const add=text=>$('confusions').append(el('p',text))
 const heading=text=>$('confusions').append(el('b',t(text)))
 const fmt=n=>n==null?'—':n.toLocaleString(locale,{maximumFractionDigits:2})
 if(rows.length){
   heading('Yinelenen adımlar')
   for(const r of rows){
     const attempt=session.repairs?.length?t('{attempt}. deneme',r)+' · ':''
     const times=t(r.count===1?'1 kez':'{count} kez',r)
     add(attempt+t('{round}. tur',r)+' · '+t(names[r.step])+' ('+times+') · '+t(r.reason))
   }
 }
 const motions=session.captures?.filter(c=>c.round===3&&c.motion)||[]
 if(motions.length){
   heading('İleri ve geri ölçümleri')
   for(const {step,motion:m} of motions){
     add([t(names[step]),t('Ters yön saptanmayan {expectedFrames} kare, ters yönde {oppositeFrames} kare',m),
      t('Hazır poz {readyFrames} kare',m),
      t('El görünmediği için {noHandFrames}, birden fazla el için {multipleFrames}, düşük güven veya belirsiz el için {lowQualityFrames} kare ayrı sayıldı.',m),
      t('En fazla hareket (avuç ölçüsü)'),t('Parmak')+' '+fmt(m.maxFingerTravel),t('Avuç')+' '+fmt(m.maxPalmTravel)].join(' · '))
   }
 }
 const clips=details.filter(d=>['talk','pinch'].includes(d.step)&&d.diagnostics)
 if(clips.length){
   heading('Kıstırma ölçümleri')
   for(const {diagnostics:d,title,count} of clips){
     const items=[t(title),t('{contactFrames} / {count} karede kıstırma biçimi',{contactFrames:d.contactFrames,count})]
     if(Number.isFinite(d.gapMedian))items.push(t('Ortanca uç aralığı {gap} avuç ölçüsü',{gap:fmt(d.gapMedian)}))
     if(Number.isFinite(d.projectedGapMedian)&&Number.isFinite(d.rawGapMedian))
      items.push(t('Görüntüde')+' '+d.projectedGapMedian.toLocaleString(locale),t('Derinlik dahil')+' '+d.rawGapMedian.toLocaleString(locale))
     const detail=(count,template)=>items.push(t(template,{count}))
     if(d.unknownReasons?.pointShape)detail(d.unknownReasons.pointShape,'{count} işaret biçimi reddi')
     detail(d.geometryVetoes,'{count} geometri reddi')
     detail(d.ambiguityCount,'{count} kararsız tahmin')
     if(d.nearTipsOpenFingers)detail(d.nearTipsOpenFingers,'{count} karede uçlar yakınken diğer parmaklar yeterince kıvrılmamış göründü')
     if(d.nearTipsDepthMismatch)detail(d.nearTipsDepthMismatch,'{count} karede uçlar görüntüde yakın, derinlikte ayrı')
     if(d.nearTipsNotConverging)detail(d.nearTipsNotConverging,'{count} karede uçlar birbirine yönelmedi')
     if(d.unknownReasons?.pinchGap)detail(d.unknownReasons.pinchGap,'{count} karede aralık sınırı aşıldı')
     if(d.adjustedFrames!=null)detail(d.adjustedFrames,'{count} karede derinlik düzeltmesi')
     add(items.join(' · '))
   }
 }
 const count=rows.reduce((sum,r)=>sum+r.count,0)
 $('breakdown').hidden=!$('confusions').childElementCount
 const retries=count?' · '+t(count===1?'1 tekrar':'{count} tekrar',{count}):''
 $('breakdown').querySelector('summary').textContent=t('Hata ve ölçüm ayrıntıları')+retries
}
export function renderReport(report,language=lang){
 const {details,errors,passed,correct,total,checkOnly,session,trainingFrames,validationFrames,
   rawFalseFrames,filteredFalseFrames,blockedFrames}=report
 const copy=reportText(language),{t,frames,motionName}=copy
 const header=labels=>line(labels.map(label=>t(label)),'title')
 for(const id of ['metrics','results','confusions'])$(id).replaceChildren()
 $('breakdown').hidden=true;$('breakdown').open=false
 $('keep').hidden=checkOnly||!passed
 $('retry').textContent=t('Başa dön')
 const title=!details.length?'Ölçüm tamamlanamadı':checkOnly?'Kayıtlı profil sınandı':passed?'Profil hazır':'Profil değişmedi'
 $('outcome').textContent=(details.length?correct+' / '+total+' · ':'')+t(title)
 const place=[session.distanceCm?session.distanceCm+' cm':'',cameraTypeName(session,language),session.digitalZoom===2?'2×':null,pipelineLabel(session.captures,language)].filter(Boolean).join(' · ')
 const intro=place?place+' — ':''
 const missedSteps=errors.map(k=>t(names[k])).join(', ')
 if(!details.length){
   $('summary').textContent=intro+t(report.reason)+' '+missedSteps
   $('modelInfo').textContent=t('Kayıtlı profil değişmedi. Başa dönüp aynı elle tekrar dene.')
   if($('useDesktop'))$('useDesktop').hidden=true
   addDiagnostics(details,session,copy)
   return
 }
 const status=!passed?t('Yeniden dene')+' · '+missedSteps:
   t(checkOnly?'Yeniden eğitim yapılmadı. Kayıtlı profil değişmedi.':'Yeni profili etkinleştirmek için “Profili kullan”ı seç.')
 if($('useDesktop'))$('useDesktop').hidden=passed
 $('summary').textContent=intro+status+(passed?'':' '+t('Masaüstünü mevcut ayarlarınla kullanabilirsin.'))
 if(report.repairSteps?.length){
   const cue=t('“Eksikleri çalış” ile {count} eğitim kaydını yenile, ardından 9 yeni sınama adımını tamamla.',{count:2*report.repairSteps.length})
   $('summary').append(el('span',cue,'repairHint'))
 }
 metric(t('Yanlış poz · ham'),frames(rawFalseFrames),rawFalseFrames>0)
 metric(t('Filtrenin engellediği'),frames(blockedFrames))
 metric(t('Yanlış poz · filtre sonrası'),frames(filteredFalseFrames),filteredFalseFrames>0)
 header(['Komut','Ham eşleşme','Filtre sonrası','Sonuç'])
 for(const d of details){
   if(d.swipe){
     if(d.step==='next')header(['Gezinme','Beklenen','Algılanan','Sonuç'])
     const found=d.transitions.map(motionName)
     line([t(d.title),t('1 geçiş'),found.length?found.join(' · '):t('Yok'),t(d.passed?'Geçti':'Tekrar')],d.passed?'':'bad')
     if(!d.passed)line([guidance(d,session.captures?.find(c=>c.round===3&&c.step===d.step)?.motion,language)],'note help')
     continue
   }
   if(d.step==='talk')header(['Doğal hareket','Ham hata','Kalan hata','Sonuç'])
   const natural=d.label==='idle'
   const count=m=>(natural?m.falseCommands:m.matched)+' / '+d.count
   const result=!d.passed?'Tekrar':d.falseCommands?'Engellendi':'Geçti'
   line([t(d.title),count(d),count(d.filtered),t(result)],!d.passed?'bad':d.falseCommands?'warn':'')
   if(d.transitions?.length)line([t('Beklenmeyen geçiş')+' · '+d.transitions.map(motionName).join(' · ')],'note help')
   if(d.falseCommands){
     const missed=Object.entries(d.confusedWith).map(([k,n])=>t(names[k])+' ('+frames(n)+')').join(', ')
     line([t('Karıştığı poz')+' · '+missed],'note')
     for(const run of mistakeRuns(d.mistakes,report.temporalPolicy?.maxGapMs)){
       const prediction=t('{gesture} sırasında {prediction} tahmini',{gesture:t(d.title),prediction:t(run.name)})
       $('confusions').append(el('p',prediction+' · '+describe(run,t)))
     }
   }
   const hint=guidance(d,null,language)
   if(hint)line([hint],'note help')
 }
 addDiagnostics(details,session,copy)
 const idle=details.filter(d=>d.label==='idle')
 const count=key=>idle.reduce((n,d)=>n+d[key],0)
 const totals=t(checkOnly?'{validationFrames} sınama karesi.':'{trainingFrames} eğitim, {validationFrames} sınama karesi.',{trainingFrames,validationFrames})
 const labels=t('Doğal hareketlerde {natural} kare doğal, {unclear} kare belirsiz, {commands} kare komut olarak etiketlendi.',
  {natural:count('matched'),unclear:count('abstained'),commands:count('falseCommands')})
 $('modelInfo').textContent=[totals,labels,t('Sabit pozlar için filtre sonrası en az %60 eşleşme, her gezinme hareketinde doğru yönde tek geçiş ve tüm adımlarda sıfır yanlış komut gerekir. Windows’a girdi gönderilmedi.')].join(' ')
}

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
export function publicResult(report){
 const {model,...data}=report
 return {...data,version:'15.0.3'}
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
function describe(run){
 if(run.count===1)return run.start+'. kare · '+run.from+' ms · '+(run.blocked?'Engellendi':'Filtreden geçti')
 return run.start+'–'+run.end+'. kareler · '+run.from+'–'+run.until+' ms · '+
   run.blocked+' engellendi, '+(run.count-run.blocked)+' geçti'
}
const motionName=e=>names[e.type]+(e.kind==='fingers'?' · Parmak':e.kind==='palm'?' · Avuç':'')
// Use the recorded pipeline state, never infer OpenCV from the switch alone.
export function pipelineLabel(captures=[]){
 const clips=captures.filter(c=>c.round===3)
 const present=clips.map(c=>c.pipeline).filter(Boolean)
 if(!present.length)return ''
 const active=new Set(present.map(p=>p.active))
 const fallback=present.reduce((sum,p)=>sum+p.fallbackFrames,0)
 const mixed=active.size>1||active.has('mixed')
 const partial=present.length!==clips.length||present.some(p=>p.missingFrames)
 const label=mixed?'Karma işleme':active.has('opencv')?'OpenCV + MediaPipe':
  active.has('fallback')?'Standart işleme geçildi':'Standart · MediaPipe'
 return label+(fallback?' · '+fallback+' karede yedek işleme':'')+(partial?' · Eksik ölçüm':'')
}
export function guidance(d,motion){
 if(d.passed)return ''
 if(d.swipe&&motion&&!d.transitions?.length){
   if(motion.oppositeFrames>motion.expectedFrames)
    return 'Hareketin çoğunlukla ters yöndeydi. '+(d.step==='next'?'Sağdan sola savur.':'Soldan sağa savur.')
   if(!motion.expectedFrames)return 'Elin net görünmüyor. Sağ veya sol elini tamamen kadraja getir.'
   if(!motion.readyPairs)return 'Başlangıç pozu yakalanamadı. Önce elini kısa bir an göster, sonra yana savur.'
 }
 if(d.swipe)return d.step==='next'?'Sağ veya sol elini sağdan sola kaydır. Avucunu sabit tutarak sadece parmaklarını sola savurman da yeterli.':
   'Sağ veya sol elini soldan sağa kaydır. Avucunu sabit tutarak sadece parmaklarını sağa savurman da yeterli.'
 if(d.step==='pinch'){
   const reasons=d.diagnostics?.unknownReasons||{}
   const counts=d.abstained?d.abstained+' kare belirsiz. ':''
   if(d.diagnostics?.projectedGapMedian<=.18&&d.diagnostics.rawGapMedian>d.diagnostics.pinchLimit)
     return counts+'Görüntüde uçlar yakın, derinlik tahmininde aralık büyük. Teması koruyup elini hafifçe çevir.'
   if(reasons.pinchGap>0&&reasons.pinchGap>=d.count/2)
     return counts+'Parmak aralığı büyük görünüyor. Uçları birleştir ve elini kameraya çevir.'
   if(reasons.pinchShape>0&&reasons.pinchShape>=d.count/2)
     return counts+'Orta parmağını başparmağından ayır. Kıstırmayı yandan göster.'
   return counts+'Uçlar zaten temas ediyorsa elini hafifçe çevirip birleşim yerini kameraya göster.'
 }
 if(d.step==='talk'&&d.confusedWith?.point)
   return 'Konuşurken bazı kareler işaret etme olarak tanındı. Elini doğal biçimde hareket ettirerek yeniden dene.'
 if(d.step==='talk'&&d.confusedWith?.pinch)
   return 'Konuşurken elini rahat bırak. Kıstırma ile karışmayı azaltmak için parmak uçlarını ayır.'
 return ''
}
function addDiagnostics(details,session){
 const rows=session.retryReasons||[]
 if(rows.length){
   $('confusions').append(el('b','Yinelenen adımlar'))
   for(const r of rows){
     const attempt=session.repairs?.length?r.attempt+'. deneme · ':''
     $('confusions').append(el('p',attempt+r.round+'. tur · '+names[r.step]+' ('+r.count+' kez) · '+r.reason))
   }
 }
 const motions=session.captures?.filter(c=>c.round===3&&c.motion)||[]
 if(motions.length){
   $('confusions').append(el('b','İleri ve geri ölçümleri'))
   const fmt=n=>n==null?'—':n.toLocaleString('tr-TR',{maximumFractionDigits:2})
   for(const {step,motion:m} of motions){
     $('confusions').append(el('p',names[step]+' · Ters yön saptanmayan '+m.expectedFrames+' kare, ters yönde '+m.oppositeFrames+
      ' kare · Hazır poz '+m.readyFrames+' kare · El görünmediği için '+m.noHandFrames+
      ', birden fazla el için '+m.multipleFrames+', düşük güven veya belirsiz el için '+m.lowQualityFrames+
      ' kare ayrı sayıldı. En fazla hareket (avuç ölçüsü) · Parmak '+fmt(m.maxFingerTravel)+' · Avuç '+fmt(m.maxPalmTravel)))
   }
 }
 const clips=details.filter(d=>['talk','pinch'].includes(d.step)&&d.diagnostics)
 if(clips.length){
   $('confusions').append(el('b','Kıstırma ölçümleri'))
   for(const {diagnostics:d,title,count} of clips){
     const median=Number.isFinite(d.gapMedian)?' · Ortanca uç aralığı '+d.gapMedian.toLocaleString('tr-TR',{maximumFractionDigits:2})+' avuç ölçüsü':''
     $('confusions').append(el('p',title+' · '+d.contactFrames+' / '+count+' karede kıstırma biçimi'+median+
        (Number.isFinite(d.projectedGapMedian)&&Number.isFinite(d.rawGapMedian)?' · Görüntüde '+d.projectedGapMedian.toLocaleString('tr-TR')+' · Derinlik dahil '+d.rawGapMedian.toLocaleString('tr-TR'):'')+
        (d.unknownReasons?.pointShape?' · '+d.unknownReasons.pointShape+' işaret biçimi reddi':'')+
        ' · '+d.geometryVetoes+' geometri reddi · '+d.ambiguityCount+' kararsız tahmin'+
        (d.nearTipsOpenFingers?' · '+d.nearTipsOpenFingers+' karede uçlar yakınken diğer parmaklar yeterince kıvrılmamış göründü':'')+
        (d.nearTipsDepthMismatch?' · '+d.nearTipsDepthMismatch+' karede uçlar görüntüde yakın, derinlikte ayrı':'')+
        (d.nearTipsNotConverging?' · '+d.nearTipsNotConverging+' karede uçlar birbirine yönelmedi':'')+
        (d.unknownReasons?.pinchGap?' · '+d.unknownReasons.pinchGap+' karede aralık sınırı aşıldı':'')+
        (d.adjustedFrames!=null?' · '+d.adjustedFrames+' karede derinlik düzeltmesi':'')))
   }
 }
 const n=rows.reduce((sum,r)=>sum+r.count,0)
 $('breakdown').hidden=!$('confusions').childElementCount
 $('breakdown').querySelector('summary').textContent='Hata ve ölçüm ayrıntıları'+(n?' · '+n+' tekrar':'')
}
export function renderReport(report){
 const {details,errors,passed,correct,total,checkOnly,session,trainingFrames,validationFrames,
   rawFalseFrames,filteredFalseFrames,blockedFrames}=report
 for(const id of ['metrics','results','confusions'])$(id).replaceChildren()
 $('breakdown').hidden=true;$('breakdown').open=false
 $('keep').hidden=checkOnly||!passed
 $('retry').textContent='Başa dön'
 const title=!details.length?'Ölçüm tamamlanamadı':checkOnly?'Kayıtlı profil sınandı':passed?'Profil hazır':'Profil değişmedi'
 $('outcome').textContent=(details.length?correct+' / '+total+' · ':'')+title
 const place=[session.distanceCm?session.distanceCm+' cm':'',session.cameraTypeName,session.digitalZoom===2?'2×':null,pipelineLabel(session.captures)].filter(Boolean).join(' · ')
 const intro=place?place+' — ':''
 if(!details.length){
   $('summary').textContent=intro+report.reason+' '+errors.map(e=>names[e]).join(', ')
   $('modelInfo').textContent='Kayıtlı profil değişmedi. Başa dönüp aynı elle tekrar dene.'
   if($('useDesktop'))$('useDesktop').hidden=true
   addDiagnostics(details,session)
   return
 }
 const status=!passed?'Yeniden dene · '+errors.map(k=>names[k]).join(', '):
   checkOnly?'Yeniden eğitim yapılmadı. Kayıtlı profil değişmedi.':'Yeni profili etkinleştirmek için “Profili kullan”ı seç.'
 if($('useDesktop'))$('useDesktop').hidden=passed
 $('summary').textContent=intro+status+(passed?'':' Masaüstünü mevcut ayarlarınla kullanabilirsin.')
 if(report.repairSteps?.length){
   const cue=el('span','“Eksikleri çalış” ile '+(2*report.repairSteps.length)+' eğitim kaydını yenile, ardından 9 yeni sınama adımını tamamla.','repairHint')
   $('summary').append(cue)
 }
 metric('Yanlış poz · ham',rawFalseFrames+' kare',rawFalseFrames>0)
 metric('Filtrenin engellediği',blockedFrames+' kare')
 metric('Yanlış poz · filtre sonrası',filteredFalseFrames+' kare',filteredFalseFrames>0)
 line(['Komut','Ham eşleşme','Filtre sonrası','Sonuç'],'title')
 for(const d of details){
   if(d.swipe){
     if(d.step==='next')line(['Gezinme','Beklenen','Algılanan','Sonuç'],'title')
     const found=d.transitions.map(motionName)
     line([d.title,'1 geçiş',found.length?found.join(' · '):'Yok',d.passed?'Geçti':'Tekrar'],d.passed?'':'bad')
     if(!d.passed)line([guidance(d,session.captures?.find(c=>c.round===3&&c.step===d.step)?.motion)],'note help')
     continue
   }
   if(d.step==='talk')line(['Doğal hareket','Ham hata','Kalan hata','Sonuç'],'title')
   const natural=d.label==='idle'
   const count=m=>(natural?m.falseCommands:m.matched)+' / '+d.count
   const result=!d.passed?'Tekrar':d.falseCommands?'Engellendi':'Geçti'
   line([d.title,count(d),count(d.filtered),result],!d.passed?'bad':d.falseCommands?'warn':'')
   if(d.transitions?.length)line(['Beklenmeyen geçiş · '+d.transitions.map(motionName).join(' · ')],'note help')
   if(d.falseCommands){
     const missed=Object.entries(d.confusedWith).map(([k,n])=>names[k]+' ('+n+' kare)').join(', ')
     line(['Karıştığı poz · '+missed],'note')
     for(const run of mistakeRuns(d.mistakes,report.temporalPolicy?.maxGapMs)){
       $('confusions').append(el('p',d.title+' sırasında '+run.name+' tahmini · '+describe(run)))
     }
   }
   const hint=guidance(d)
   if(hint)line([hint],'note help')
 }
 addDiagnostics(details,session)
 const idle=details.filter(d=>d.label==='idle')
 const count=key=>idle.reduce((n,d)=>n+d[key],0)
 const prefix=checkOnly?'':trainingFrames+' eğitim, '
 $('modelInfo').textContent=prefix+validationFrames+' sınama karesi. Doğal hareketlerde '+count('matched')+
 ' kare doğal, '+count('abstained')+' kare belirsiz, '+count('falseCommands')+' kare komut olarak etiketlendi. '+
 'Sabit pozlar için filtre sonrası en az %60 eşleşme, her gezinme hareketinde doğru yönde tek geçiş ve tüm adımlarda sıfır yanlış komut gerekir. Windows’a girdi gönderilmedi.'
}

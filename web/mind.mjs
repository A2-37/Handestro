import {lang,localize,formatText,translateControls} from './classic-language.mjs'
import {ready} from './personal.mjs'
import {names} from './sequence.mjs'

const reason={
 insufficient:'Eğitim ve sınama örnekleri bekleniyor.',invalid:'Veri doğrulanamadı. Model korunuyor.',
 ambiguous:'Örnekler çakışıyor. Yeni bir tur dene.',unsafe:'Yeni model sınama ölçütlerini geçemedi.',
 regression:'Önceki model daha iyi sonuç verdi.',unchanged:'Belirgin bir kazanım yok. Model korundu.',
 accepted:'Yeni kişisel model sınamayı geçti.',rollback:'Geri alındı. Otomatik öğrenme durduruldu.',
 'missing-class':'Önceki modeldeki hareketlerden biri için örnek eksik.',error:'Eğitim tamamlanamadı. Tekrar dene.'
}
const $=id=>document.getElementById(id)
const text=(id,value)=>{value=localize(value);if($(id).textContent!==value)$(id).textContent=value}
const score=m=>m.correct+' / '+m.count+' '+localize('doğru')+' · '+
 (m.falseCommands===1?localize('1 yanlış komut'):m.falseCommands+' '+localize('yanlış komut'))
const label=x=>names[x?.label]||'Belirsiz'
const wave='<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"><path d="M3 11v2m4-7v12m5-15v18m5-14v10m4-7v4"/></svg>'
const labels=Object.keys(names)
export function installMind({personal,disarm,notify}){
 $('alert').insertAdjacentHTML('beforebegin',`
 <section class="mindbar" aria-label="Kişisel kontrol">
  <button id="mindOpen" title="Kişisel öğrenme ve son hareketi düzeltme">${wave}Öğrenme <small id="mindCount"></small></button>
  <span id="mindHint" role="status"></span>
  <div id="fastFeedback" hidden><button id="markYes" title="Son hareketi doğrula">Doğru</button><button id="markNo" title="Son hareketi doğal olarak etiketle">Yanlış</button></div>
 </section>`)
 document.body.insertAdjacentHTML('beforeend',`
 <dialog id="mind" aria-labelledby="mindTitle">
 <div class="dialogtop"><h2 id="mindTitle">Kişisel öğrenme</h2><button id="mindClose" class="outline">Kapat</button></div>
 <div class="modelCard"><strong id="mindState"></strong><p id="mindNote"></p><p id="mindStats"></p></div>
 <div id="mindWarn" role="alert" hidden>Yerel kayıt kullanılamıyor. Veriler kalıcı olmayabilir. Depolama alanını kontrol et.</div>
 <div class="mindOptions">
 <label><input type="checkbox" id="autoLearn"> Kullanırken öğren</label>
 <label><input type="checkbox" id="useModel"> Kişisel modeli uygula</label>
 </div>
 <p>Etkin el kontrolünde tek elinle yaptığın belirgin hareketlerden örnek alınır. Kamera görüntüsü kaydedilmez. En fazla 216 hareket örneği bu cihazdaki panelde tutulur.</p>
 <div class="fixRow"><span id="lastPose">Son hareket</span><select id="realPose" aria-label="Hareketin doğru etiketi">
 ${labels.map(k=>'<option value="'+k+'">'+names[k]+'</option>').join('')}</select>
 <button class="solid" id="fixPose">Düzelt</button></div>
 <p id="fixResult" role="status"></p>
 <div class="mindHeading"><h3>Örnekler</h3><button class="link" id="openLesson">Eğitime git →</button></div>
 <table><thead><tr><th>Hareket</th><th>Otomatik</th><th>Öğretilen</th><th>Sınama</th><th>Durum</th></tr></thead>
 <tbody>${labels.map(k=>'<tr id="count-'+k+'"><th>'+names[k]+'</th><td></td><td></td><td></td><td></td></tr>').join('')}</tbody></table>
 <p>İlk model için <b>Doğal</b> ve en az bir komut hazır olmalı. Her hareket için 3 eğitim örneği ve 1 ayrı sınama gerekir. Eğitim örneklerinden en az birini sen vermelisin. Eğitimde ilk iki tur öğretir, son tur sınar. Eksik kalırsa hareketi tekrarla ve doğrula.</p>
 <div class="mindTools"><button class="outline" id="trainNow">Şimdi sına</button><button class="outline" id="undoModel">Geri al</button><button class="link" id="modelReport">Özeti indir</button><button class="link" id="eraseModel">Verileri sil</button></div>
 <p><b>Doğru</b> son hareketi onaylar. <b>Yanlış</b> onu doğal hareket olarak işaretler. Başka bir komut vermek istediysen doğru etiketi seçip <b>Düzelt</b> düğmesine bas.</p>
 </dialog>`)
 let frozen=null,confirmUntil=0,notice='',until=0
 const dialog=$('mind')
 translateControls(document.querySelector('.mindbar'))
 translateControls(dialog)
 function show(msg,ms=3200){
  notice=msg;until=performance.now()+ms;text('mindHint',msg);notify(msg)
  if(dialog.open)text('fixResult',msg)
 }
 function quickTarget(){
  const x=personal.target(),r=personal.recent
  // Keep the most recent command available while the user lowers their hand.
  return !x?.label&&r&&performance.now()-r.at<4000?r:x
 }
 function feedback(which,selected){
  const result=personal.feedback(which,selected)
  if(dialog.open&&frozen)text('lastPose','Son · '+label(frozen))
  return result
 }
 function quick(){
  const target=personal.state.collect?quickTarget():null
  $('fastFeedback').hidden=!target
  $('markYes').disabled=!target?.label
  const hint=target?'Son hareket · '+label(target):
   !personal.state.collect?'Öğrenme kapalı':personal.state.examples.length?'Hareketler bu cihazda öğreniliyor':'Başlamak için Eğitim’de üç turu tamamla.'
  text('mindHint',performance.now()<until?notice:hint)
  if(dialog.open&&frozen&&performance.now()-frozen.at>14000){
   frozen=null;text('lastPose','Süre doldu');$('fixPose').disabled=$('realPose').disabled=true
  }
  if(confirmUntil&&performance.now()>confirmUntil){confirmUntil=0;text('eraseModel','Verileri sil')}
 }
 function render(){
  const s=personal.summary(),using=s.number&&s.apply
  text('mindCount',!s.saved?'Kayıt sorunu':s.busy?'Sınanıyor':using?'TCN '+s.number:!s.collect?'Kapalı':s.total+' örnek')
  quick()
  $('coachLearn').checked=s.collect;$('coachLearn').disabled=!!personal.readError
  const note=!s.saved?localize('Yerel kayıt sorunu var.'):s.busy?localize('Yeni model sınanıyor.'):
   (s.collect?formatText(s.total===1?'1 örnek var.':'{count} örnek var.',{count:s.total}):localize('Öğrenme kapalı.'))+
   ' '+localize('Ayrıntılar için Öğrenme’yi aç.')
  text('learningNote',localize('9 adım temel profili sınar. TCN ayrı değerlendirilir.')+' '+note)
  if(!dialog.open)return
  const active=s.number?'TCN '+s.number+' · '+localize(s.apply?'Etkin':'Devre dışı'):'Temel denetim etkin'
  text('mindState',active+(s.score?'   /   '+score(s.score):''))
  text('mindNote',s.busy?'Yeni model ayrı örneklerle sınanıyor…':reason[s.last?.reason]||'Eğitimde veya kontrol sırasında örnek topla.')
  text('mindStats',s.last?.after&&s.last.reason!=='accepted'?'Son aday · '+score(s.last.after):s.labels.length?'Öğrenilenler · '+s.labels.map(k=>localize(names[k])).join(', '):'')
  $('autoLearn').checked=s.collect;$('useModel').checked=s.apply
  $('autoLearn').disabled=$('useModel').disabled=!!personal.readError
  $('mindWarn').hidden=s.saved
  $('trainNow').disabled=s.busy||!s.collect||!s.total
  $('undoModel').disabled=!s.number
  text('undoModel',s.previous?'Önceki modele dön':'Temel denetime dön')
  $('fixPose').disabled=$('realPose').disabled=!s.collect||!frozen
  for(const k of labels){
   const row=$('count-'+k),c=s.counts[k]
   const cells=[c.auto,c.train-c.auto,c.test,localize(ready(c)?'Hazır':'Eksik')]
   cells.forEach((v,i)=>row.cells[i+1].textContent=v)
   row.classList.toggle('met',ready(c))
  }
 }
 $('mindOpen').onclick=()=>{
  frozen=personal.state.collect?personal.target():null
  disarm();dialog.showModal()
  text('lastPose',frozen?'Son · '+label(frozen):'Yakın zamanda hareket yok')
  text('fixResult',frozen?'Doğru etiketi seç.':'Hareketten hemen sonra burayı açarak etiketi değiştirebilirsin.')
  $('realPose').value=frozen?.label||'idle';render()
 }
 $('markYes').onclick=()=>show(feedback('correct',quickTarget()))
 $('markNo').onclick=()=>show(feedback('wrong',quickTarget()))
 $('mindClose').onclick=()=>dialog.close()
 dialog.addEventListener('close',()=>{frozen=null;confirmUntil=0;text('eraseModel','Verileri sil')})
 $('fixPose').onclick=()=>show(feedback($('realPose').value,frozen))
 $('openLesson').onclick=()=>{dialog.close();$('trainOpen').click()}
 $('coachLearn').onchange=()=>personal.change('collect',$('coachLearn').checked)
 $('autoLearn').onchange=()=>{frozen=null;personal.change('collect',$('autoLearn').checked);text('lastPose','Son hareket yok')}
 $('useModel').onchange=()=>{frozen=null;personal.change('apply',$('useModel').checked);text('lastPose','Son hareket yok')}
 $('trainNow').onclick=()=>personal.train()
 $('undoModel').onclick=()=>{frozen=null;personal.undo();text('lastPose','Son hareket yok')}
 $('eraseModel').onclick=()=>{
  if(!confirmUntil||performance.now()>confirmUntil){
   confirmUntil=performance.now()+6000;text('eraseModel','Silme işlemini onayla')
   text('fixResult','Tüm TCN örnekleri ve kişisel modeller silinecek. Eğitim profili korunur.');return
  }
  confirmUntil=0;frozen=null;personal.erase();text('lastPose','Son hareket yok')
  text('eraseModel','Verileri sil');show(personal.saved?'Örnekler ve kişisel modeller silindi.':'Silme doğrulanamadı.')
 }
 $('modelReport').onclick=()=>{
  const data=JSON.stringify({version:'15.1.0',kind:'TCN',...personal.summary()},null,2)
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([data],{type:'application/json'}));a.download=lang==='tr'?'Handestro_TCN_Ozet.json':'Handestro_TCN_Summary.json'
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
 }
 const timer=setInterval(quick,350)
 addEventListener('pagehide',()=>clearInterval(timer),{once:true})
 render()
 return {render,get open(){return dialog.open}}
}

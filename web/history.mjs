import {lang,localize,formatText} from './classic-language.mjs'
import {cameraTypeName} from './report.mjs'
// Only publicResult() reports belong here. This store never reads or changes
// the separate profile, even when a training run fails or old reports age out.
export const historyKey='elpilot.results.v1'
const limit=10
const privateKey=/^(model|profile|weights|prototypes|raw|rawFrames|landmarks|worldLandmarks|lm|world|points|coordinates|features|samples|clips|video|audio|image|bitmap|deviceId|cameraLabel|groupId|token|secret)$/i
function snapshot(value){
 // A session is later mutated during repairs. Copy it before the next attempt.
 const data=JSON.stringify(value,(key,v)=>{
  if(privateKey.test(key)||(key==='frames'&&typeof v!=='number'))return undefined
  return v
 })
 return JSON.parse(data)
}
function valid(r){
 return typeof r?.session?.finishedAt==='string' && Number.isFinite(Date.parse(r.session.finishedAt)) &&
   Number.isInteger(r.correct)&&Number.isInteger(r.total)&&r.correct>=0&&r.total>=r.correct&&
   typeof r.passed==='boolean'&&Array.isArray(r.details)
}
const id=r=>[r.session.startedAt,r.session.finishedAt,r.session.repairs?.length||0,r.checkOnly].join('/')
function latest(reports){
 const distinct=new Map()
 for(const r of reports)if(!distinct.has(id(r)))distinct.set(id(r),r)
 return [...distinct.values()].slice(0,limit)
}

export function createArchive(storage=()=>globalThis.localStorage){
 let persisted=[],pending=[],readError=false
 function read(){
  try{
   const raw=storage().getItem(historyKey)
   const rows=raw==null?[]:JSON.parse(raw)
   if(!Array.isArray(rows))throw Error()
   persisted=latest(rows.filter(valid).map(snapshot))
   readError=false
  }catch{readError=true}
 }
 function write(rows){
  if(readError)return false
  try{
   const store=storage()
   if(rows.length)store.setItem(historyKey,JSON.stringify(rows))
   else store.removeItem(historyKey)
   persisted=rows;pending=[]
   return true
  }catch{return false}
 }
 function list(){
  read()
  return {rows:latest([...pending,...persisted]),readError,temporary:pending.map(id)}
 }
 function save(report){
  let copy
  try{copy=snapshot(report)}catch{return false}
  if(!valid(copy))return false
  read()
  pending=latest([copy,...pending])
  return write(latest([...pending,...persisted]))
 }
 function remove(report){
  read()
  const key=id(report)
  if(!persisted.some(r=>id(r)===key)&&pending.some(r=>id(r)===key)){
   pending=pending.filter(r=>id(r)!==key)
   return true
  }
  // Do not accidentally evict a still-saved report during a quota failure.
  if(readError)return false
  try{
   const kept=persisted.filter(r=>id(r)!==key)
   if(kept.length)storage().setItem(historyKey,JSON.stringify(kept))
   else storage().removeItem(historyKey)
   pending=pending.filter(r=>id(r)!==key);persisted=kept
   return true
  }catch{return false}
 }
 function clear(){
  try{storage().removeItem(historyKey)}catch{return false}
  persisted=[];pending=[];readError=false
  return true
 }
 return {list,save,remove,clear}
}

function el(tag,id,text=''){
 const n=document.createElement(tag)
 if(id)n.id=id
 n.textContent=text
 return n
}
function action(text,label,click){
 const b=el('button','',text)
 b.type='button';b.className='link';b.ariaLabel=label;b.onclick=click
 return b
}
function download(r,language){
 const a=el('a')
 const cm=Number(r.session.distanceCm)
 const date=new Date(r.session.finishedAt).toISOString().replace(/[-:.]/g,'')
 a.download=(language==='tr'?'Handestro_Sonuc':'Handestro_Result')+(cm>0?'_'+cm+'cm':'')+'_'+date+'.json'
 const url=URL.createObjectURL(new Blob([JSON.stringify(r,null,2)],{type:'application/json'}))
 a.href=url;a.click()
 setTimeout(()=>URL.revokeObjectURL(url),4000)
}

export function installHistory(language=lang){
 const t=text=>localize(text,language)
 const format=(template,values)=>formatText(template,values,language)
 const store=createArchive()
 const box=el('details','resultHistory'),summary=el('summary','historyTitle')
 const note=el('p','historyInfo',t('Son 10 sonuç bu panelde saklanır. Geçmişi silmek kişisel profilini etkilemez.'))
 const rows=el('div','historyRows'),message=el('p','historyError')
 const notice=el('p','historyNotice')
 notice.role=message.role='status'
 const clear=action(t('Geçmişi sil'),t('Tüm sonuç geçmişini sil'),()=>{
  if(confirm(t('Bu paneldeki tüm sonuç kayıtları silinsin mi?')))refresh(!store.clear())
 })
 clear.id='clearHistory'
 box.append(summary,note,rows,message,clear)
 document.getElementById('savedBlock').after(box)
 document.getElementById('summary').after(notice)
 function refresh(failed=false){
  const data=store.list()
  rows.replaceChildren()
  const n=data.rows.length
  summary.textContent=t('Sonuç geçmişi')+' · '+(n?format(n===1?'1 kayıt':'{count} kayıt',{count:n}):t('Son 10 sonuç otomatik saklanır'))
  clear.hidden=!n&&!data.readError
  message.textContent=t(failed?'Silme işlemi tamamlanamadı.':
    data.readError?'Geçmiş okunamadı. Sonuçlarını pencereyi kapatmadan indir.':
    data.temporary.length?'Geçici kayıtları pencereyi kapatmadan indir.':'')
  message.hidden=!message.textContent
  for(const r of data.rows){
   const s=r.session,temporary=data.temporary.includes(id(r))
   const stamp=new Date(s.finishedAt).toLocaleString(language==='tr'?'tr-TR':'en',{dateStyle:'short',timeStyle:'medium'})
   const score=el('b','',r.correct+' / '+r.total)
   score.className=r.passed?'pass':'retry'
   const description=el('div')
   const kind=r.checkOnly?'Profil sınaması':s.repairs?.length?'Düzeltme':'Eğitim'
   const label=[stamp,t(kind),s.distanceCm&&s.distanceCm+' cm',cameraTypeName(s,language),temporary&&t('Geçici')].filter(Boolean).join(' · ')
   description.append(el('span','',label))
   const get=action(t('JSON indir'),format('{stamp} tarihli sonucu indir',{stamp}),()=>download(r,language))
   get.dataset.download=''
   const del=action(t('Sil'),format('{stamp} tarihli sonucu sil',{stamp}),()=>{
    if(confirm(format('{stamp} tarihli sonuç silinsin mi?',{stamp})))refresh(!store.remove(r))
   })
   del.dataset.remove=''
   const row=el('div')
   row.append(score,description,get,del)
   rows.append(row)
  }
 }
 function save(report){
  const ok=store.save(report)
  notice.className=ok?'stored':'temporary'
  notice.textContent=t(ok?'Sonuç bu panelde kaydedildi. Eğitim sekmesindeki “Sonuç geçmişi” bölümünden indirebilirsin.':
   'Otomatik kayıt yapılamadı. Bu pencereyi kapatmadan “Sonucu indir”i seç.')
  return ok
 }
 return {save,refresh}
}

import {localize,lang} from './classic-language.mjs'
import {validModel} from './learn.mjs'

const format='ElPilot-profile-1'
export const maxProfileBytes=64*1024
// Use the same model validator as live inference and reconstruct only the
// numeric profile. Never export camera information, test clips or settings.
function clean(m){
 if(!validModel(m))throw new Error('profile')
 const model={version:m.version,widths:m.widths.slice(),classes:m.classes.map(c=>({
   label:c.label,radius:c.radius,prototypes:c.prototypes.map(p=>p.slice())
 }))}
 if(Object.hasOwn(m,'pinchLimit'))model.pinchLimit=m.pinchLimit
 return model
}
export function exportProfile(saved){
 if(saved?.passed!==true)throw new Error('profile')
 return JSON.stringify({format,passed:true,model:clean(saved.model)})
}
export async function readProfile(file){
 if(!Number.isInteger(file?.size)||file.size<1||file.size>maxProfileBytes)throw new Error('size')
 const data=JSON.parse(await file.text())
 if(data?.format!==format||data.passed!==true)throw new Error('profile')
 return {passed:true,use:false,model:clean(data.model)}
}
function element(tag,id,text=''){
 const n=document.createElement(tag)
 n.id=id;n.textContent=text
 return n
}
function button(id,text,style='outline'){
 const n=element('button',id,text)
 n.type='button';n.className=style
 return n
}

export function installProfileTransfer(current,store,language=lang){
 const t=text=>localize(text,language)
 const box=element('details','profileTransfer')
 const head=element('summary','transferTitle',t('Profil yedeği'))
 const note=element('p','transferNote',t('Yedek yalnızca kişisel el modelini içerir. Sonuç raporları profil olarak yüklenemez.'))
 const row=element('div','transferActions')
 const download=button('exportProfile',t('Profili dışa aktar'))
 const upload=button('importProfile',t('Profili içe aktar'))
 const chooser=element('input','profileFile')
 chooser.type='file';chooser.accept='.json,application/json';chooser.hidden=true
 const hint=element('p','transferStatus')
 hint.role='status'
 const ask=element('div','transferConfirm')
 const accept=button('confirmProfile',t('Profili kaydet'),'solid')
 const cancel=button('cancelProfile',t('Vazgeç'),'link')
 row.append(download,upload,chooser)
 ask.append(accept,cancel)
 box.append(head,note,row,hint,ask)
 document.getElementById('savedBlock').after(box)
 let candidate=null,revision=0
 function reset(text='',error=false){
   revision++;candidate=null;chooser.value=''
   ask.hidden=true;download.hidden=!current()
   hint.textContent=t(text);hint.hidden=!text;hint.className=error?'error':''
 }
 function close(){box.open=false;reset()}
 download.onclick=()=>{
   reset()
   try{
     const blob=new Blob([exportProfile(current())],{type:'application/json'})
     const a=document.createElement('a')
     a.href=URL.createObjectURL(blob);a.download=language==='tr'?'Handestro_Profil.json':'Handestro_Profile.json'
     try{a.click()}finally{setTimeout(()=>URL.revokeObjectURL(a.href),4000)}
   }catch{reset('Profil yedeği oluşturulamadı.',true)}
 }
 upload.onclick=()=>{reset();chooser.click()}
 chooser.onchange=async()=>{
   const file=chooser.files?.[0]
   if(!file)return
   reset()
   const request=revision
   try{
     const data=await readProfile(file)
     if(request!==revision)return
     reset(current()?'Yedek mevcut profilin yerine kaydedilecek. Kişisel filtre kapanacak.':
       'Yedek bu cihaza kaydedilecek. Kişisel filtre kapalı başlayacak.')
     candidate=data;ask.hidden=false
   }catch(e){
     if(request===revision)reset(e.message==='size'?'Yedek dosyası boş veya 64 KB sınırını aşıyor.':
       'Geçerli bir Handestro profil yedeği seç.',true)
   }
 }
 cancel.onclick=()=>reset('İçe aktarma iptal edildi.')
 accept.onclick=()=>{
   if(!candidate)return
   if(store(candidate))reset('Profil kaydedildi. Önce “Kayıtlı profili sına” ile dene. Filtreyi açmak için “Kişisel filtreyi kullan”ı işaretle.')
   else reset('Profil kaydedilemedi. Mevcut ayarlar korunuyor.',true)
 }
 box.ontoggle=()=>{if(!box.open)reset()}
 reset()
 return {refresh:()=>reset(),close}
}

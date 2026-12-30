import {lang,localize,percentage} from './classic-language.mjs'
import {describePipeline,pipelineName} from './camera-plan.mjs'
import {Tracker,explain} from './tracking.mjs'
import {SceneHands,TargetHold} from './scene-hands.mjs'
import {FrameStats,telemetry} from './performance.mjs'
import {attachDeck} from './deck-adapter.mjs'
import {initIcons,icon} from './pictograms.mjs'

const $=s=>document.getElementById(s)
const title=Object.create(null)
const write=(el,value)=>{if(el.textContent!==value)el.textContent=value}
const showText=(el,value)=>write(el,localize(value))
const pct=v=>Math.round(v*100)+'%'
const pressed=(el,b)=>el.setAttribute('aria-pressed',String(b))
const label=(el,text)=>{text=localize(text);el.title=text;el.setAttribute('aria-label',text)}
const keys={ArrowRight:'next',ArrowLeft:'prev',' ':'play',r:'reset',t:'tags','+':'in','-':'out'}

// The theatre has its own camera owner. It has no way to arm the Windows
// bridge, use the system pointer or request a keyboard event.
export function createTheatre({beforeOpen,onClose,token,settings,host,error,personal}){
 initIcons()
 const dialog=$('theatre'),viewport=$('epViewport'),video=$('epVideo')
 const status=$('epStatus'),pose=$('epPose'),notice=$('epNotice'),speed=$('epSpeed')
 const laser=$('epLaser'),preview=$('epPreview'),guide=$('epGuide')
 const grips=[...dialog.querySelectorAll('.epGrip')]
 const commands=[...dialog.querySelectorAll('[data-cmd]')]
 const hands=new SceneHands(),stats=new FrameStats(),dwell=new TargetHold()
 let stream=null,frame=null,show=0,loadTimer,toastTimer,full=false,ready=false,hasResult=false,selection=true
 let hot=null,lastTarget=null,lastPoint=-1,delivered=0,lastFrame=-1,request=null,pointChild=false
 let lastState='',waiting='',fallback=false,modelOnly=false,pointTurn=false
 const active=()=>dialog.open
 function post(s){host?.postMessage(s)}
 function toast(msg='',ms=3000){
  clearTimeout(toastTimer)
  showText(notice,msg);notice.hidden=!msg
  if(msg&&ms)toastTimer=setTimeout(()=>{notice.hidden=true},ms)
 }
 function send(command){
  if(ready)frame?.contentWindow?.postMessage({type:'ep-input',command},'*')
 }
 function setTurn(enabled){
  pointTurn=enabled
  pressed($('epTurn'),enabled)
  label($('epTurn'),enabled?'İşaretle döndürmeyi kapat':'İşaretle döndür')
  laser.classList.toggle('turning',enabled)
  if(enabled&&!selection)$('epSelect').click()
  send({type:'clear'})
 }
 function command(type){
  if(!ready||!guide.hidden)return
  if(type==='full'){fullMode(!full);return}
  if(type==='pointTurn'){
   setTurn(!pointTurn)
   toast(pointTurn?'Modelin üzerinde parmağını taşı. Bırakmak için indir.':'İşaretçi açık. Döndürmek için kıstır.',2500)
   return
  }
  if(type==='in'||type==='out')send({type:'transform',yaw:0,pitch:0,scale:type==='in'?1.2:1/1.2})
  else send({type})
 }
 function sync(){
  const state=!stream?'off':!hasResult||hands.paused?'wait':'on'
  $('epStrip').dataset.state=state
  showText(status,!stream?'Kamera kapalı':!hasResult?'Hazırlanıyor':hands.hard?'Kontrol durdu':hands.paused?'Beklemede · Kamera açık':'El kontrolü açık')
  if(!stream)showText(pose,fallback?'3B için grafik hızlandırma gerekiyor':'Fare veya klavye ile yönet')
  else if(!hasResult)showText(pose,waiting)
  $('epPower').classList.toggle('running',!!stream)
  $('epPower').querySelector('span').textContent=localize(stream?'Kamerayı kapat':'Kamerayı aç')
  label($('epPower'),stream?'Kamerayı tamamen kapat':'El kontrolünü başlat')
  icon($('epPower').querySelector('i'),stream?'off':'camera')
  $('epTurn').hidden=!stream||fallback
  $('epView').disabled=!stream
  $('epSelect').disabled=!stream
  $('epPause').disabled=!stream
  $('epPause').querySelector('span').textContent=localize(hands.paused?'Sürdür':'Beklet')
  icon($('epPause').querySelector('i'),hands.paused?'play':'pause')
  const next=!stream?'off':hands.paused?'scene-wait':'scene'
  if(next!==lastState){lastState=next;post(next)}
 }
 function mark(b){
  if(hot===b)return
  hot?.classList.remove('hot');hot=b;hot?.classList.add('hot')
 }
 function clearLaser(){
  if(pointChild)send({type:'clear'})
  pointChild=false;lastPoint=-1;lastTarget=null;mark(null)
  laser.hidden=true;laser.style.setProperty('--pct','0%')
  dwell.pending=null
 }
 function clearMotion(){
  clearLaser();hands.drop();dwell.reset();$('epHold').style.width='0'
  for(const el of grips)el.hidden=true
 }
 function setPreview(on){
  preview.hidden=!on
  pressed($('epView'),on)
 }
 let lastAdvance=-Infinity
 function stop(){
  personal?.reset(true);lastAdvance=-Infinity
  const old=stream;stream=null
  old?.stop();setTurn(false)
  hasResult=false;lastFrame=-1;stats.reset();hands.reset()
  clearMotion();setPreview(false)
  write(speed,'');speed.title='';sync()
 }
 function pause(hard=true){
  personal?.reset()
  if(!stream||!active())return
  if(hands.hard&&hard)return
  hands.setPaused(true,hard);clearMotion();sync()
  showText(pose,hard?'Sürdür düğmesiyle devam et':'Sürdürmek için avucunu ortada tut')
 }
 async function start(){
  if(!active()||stream||!ready)return
  toast('');hands.reset();stats.reset();clearMotion()
  const tr=stream=new Tracker(onFrame,reason=>{
   if(stream===tr){stop();toast(reason,9000)}
  },msg=>{
   if(stream!==tr)return
   clearMotion();hasResult=false;waiting=msg;sync()
  })
  waiting='Kamera izni bekleniyor…';sync()
  // Only the two-hand detector is needed here, with no presenter/body crop.
  try{await tr.start(video,settings(),false)}
  catch(e){if(stream===tr){stop();toast(explain(e),9000)}}
 }
 function point(q,t){
  const x=q.x*dialog.clientWidth,y=q.y*dialog.clientHeight
  laser.hidden=false;laser.style.left=x+'px';laser.style.top=y+'px'
  const b=document.elementFromPoint(x,y)?.closest('button[data-cmd]:not(:disabled),#epFull')
  const rect=frame.getBoundingClientRect()
  const inside=x>=rect.left&&x<rect.right&&y>=rect.top&&y<rect.bottom
  if(inside){
   if(!pointChild){dwell.reset();lastPoint=t;laser.style.setProperty('--pct','0%')}
   pointChild=true;mark(null)
   send({type:'point',x:(x-rect.left)/rect.width,y:(y-rect.top)/rect.height,t,select:selection,rotate:pointTurn})
   if(!lastTarget)showText(pose,selection?'İşaretçi · Seçmek için düğmede bekle':'İşaretçi')
  }else{
   if(pointChild)send({type:'clear'})
   pointChild=false;lastTarget=null;lastPoint=-1
   mark(b)
   const held=dwell.step(selection&&b?(b.dataset.cmd||'full'):null,q.x,q.y,t)
   laser.style.setProperty('--pct',pct(held.progress))
   if(held.click){const text=b.title;command(b.dataset.cmd||'full');if(b!==$('epTurn'))toast(text,850)}
   showText(pose,b?.title||'İşaretçi')
  }
 }
 function drawPreview(r,h){
  if(preview.hidden)return
  const c=$('epDots'),ctx=c.getContext('2d')
  const aspect=r.w/r.h
  if(c.width!==544||c.height!==Math.round(544/aspect)){
   preview.style.aspectRatio=r.w+'/'+r.h
   c.width=544;c.height=Math.round(544/aspect)
  }
  ctx.clearRect(0,0,c.width,c.height)
  for(const p of h){
   ctx.beginPath()
   for(const line of [[0,5,9,13,17,0],[0,1,2,3,4],[5,6,7,8],[9,10,11,12],[13,14,15,16],[17,18,19,20]]){
    line.forEach((i,j)=>{const a=p.lm[i];if(a)ctx[j?'lineTo':'moveTo']((1-a[0])*c.width,a[1]*c.height)})
   }
   ctx.strokeStyle='#112f32aa';ctx.lineWidth=5;ctx.stroke()
   ctx.strokeStyle='#ccffae';ctx.lineWidth=2.3;ctx.stroke()
  }
 }
 function onFrame(r,tr){
  if(stream!==tr||!active())return
  const now=performance.now()
  const fresh=Number.isFinite(r.ts)&&now>=r.ts&&now-r.ts<260&&!r.speakerLost
  if(!hasResult&&fresh){hasResult=true;sync()}
  // A loaded but overloaded inference worker should never look like a frozen
  // download. Leave the elapsed-time gate intact and keep controls manual.
  if(!hasResult&&!fresh&&tr.frames>=3){
   showText(status,'Güncel kare bekleniyor')
   waiting='İşleme yavaş · Ayarlarda Klasik çözünürlük veya Standart modu dene'
   showText(pose,waiting)
  }
  const s=stats.add(r,now)
  if(s?.fps){write(speed,localize(r.pipeline?.active==='fallback'?'Yedek':pipelineName(r.pipeline))+' · '+s.fps+' FPS');speed.title=describePipeline(r,video,lang)+' · '+tr.backend+' · '+telemetry(s,lang)}
  if(!fresh||!ready||!guide.hidden||document.hidden){
   personal?.reset();clearMotion();hands.switch.update([],now);drawPreview(r,[])
   if(!fresh&&hasResult)showText(pose,'Güncel görüntü bekleniyor')
   return
  }
  if(r.ts<=lastFrame)return
  lastFrame=r.ts
  drawPreview(r,r.hands)
  const pref=settings()
  const o=hands.update(r.hands,r.ts,r.w/r.h,{zone:pref.zone,limit:pref.pinch/100,flick:$('epFlick').checked})
  if(o.powerOff){stop();toast('Kamera kapalı · Yeniden açmak için kamera düğmesine bas.',4500);return}
  if(o.toggled){clearMotion();sync();toast(hands.paused?'El kontrolü beklemede · Kamera açık':'El kontrolü açık',1600)}
  $('epHold').style.width=pct(o.progress)
  if(o.pointer)point(o.pointer,r.ts)
  else {clearLaser();showText(pose,o.pose)}
  for(let j=0;j<grips.length;j++){
   const el=grips[j],q=o.points[j]
   el.hidden=!q||hands.paused||!o.pose.includes('Döndür')
   if(!el.hidden){el.style.left=pct(q.x);el.style.top=pct(q.y)}
  }
  if(hands.paused||o.toggled)personal?.reset()
  else if(personal){
   const advice=personal.sense(r.hands,r.ts,r.w/r.h)
   o.events=personal.filter(o.events,advice)
  }
  for(const evt of o.events){
   if(['next','prev'].includes(evt.type)){
    if(now-lastAdvance<700)continue
    lastAdvance=now
   }
   send(evt)
   if(evt.type==='next'||evt.type==='prev')toast(o.pose,750)
  }
 }
 const watch=setInterval(()=>{
  if(stream&&hasResult&&lastFrame>=0&&performance.now()-lastFrame>600){
   clearMotion();lastFrame=-1;showText(pose,'Görüntü bekleniyor')
  }
 },360)
 function updateState(m){
  const known=Number.isInteger(m.page)&&m.page>=1&&m.page<=m.total&&Number.isInteger(m.total)&&m.total<10000
  write($('epStep'),known?m.page+' / '+m.total:'—')
  write($('epZoom'),Number.isFinite(m.zoom)&&m.zoom>0&&m.zoom<100?percentage(Math.round(m.zoom*100)):'—')
  modelOnly=m.focus===true
  $('epScroll').hidden=!m.canUp&&!m.canDown
  for(const el of commands){
   const id=el.dataset.cmd
   if(id==='scrollUp'||id==='scrollDown'){
    el.disabled=id==='scrollUp'?!m.canUp:!m.canDown
    continue
   }
   if(id==='focus'){
    el.hidden=!m.canFocus
    pressed(el,modelOnly)
    label(el,modelOnly?'Metne dön':'Yalnızca modeli göster')
   }
   el.disabled=!!m.modal&&id!=='prev'||(id==='prev'&&known&&m.page===1&&!m.modal)||
    (m.basic===true&&['reset','in','out','tags'].includes(id))
   if(id==='prev')label(el,m.modal?'Pencereyi kapat':'Önceki sahne')
   if(id==='play'){
    icon(el.querySelector('i'),m.playing?'pause':'play')
    label(el,m.playing?'Oynatmayı durdur':'Oynat')
   }
   if(id==='tags')pressed(el,!!m.tags)
  }
  if(m.basic&&!fallback){
   fallback=true;toast('3B görüntü açılamadı. Sunum sabit görsellerle çalışıyor.',7500);sync()
  }
 }
 function fullMode(on){
  if(!active()&&on)return
  if(host){
   full=on;post(on?'full-on':'full-off')
  }else{
   if(on&&!document.fullscreenElement)dialog.requestFullscreen().catch(()=>toast('Tam ekran için üst çubuktaki düğmeyi kullan.'))
   if(!on&&document.fullscreenElement)document.exitFullscreen().catch(()=>{})
   full=!!document.fullscreenElement
  }
  syncFull()
 }
 function syncFull(){
  icon($('epFull').querySelector('i'),full?'fit':'full')
  label($('epFull'),full?'Tam ekrandan çık':'Tam ekran')
 }
 function help(on){
  guide.hidden=!on;$('epHelp').setAttribute('aria-expanded',String(on))
  clearMotion()
  if(on)showText(pose,'Rehber açık · Hareketler bekletiliyor')
  else if(!stream)sync()
 }
 function close(){
  if(!active())return
  ++show;clearTimeout(loadTimer);request?.abort();request=null
  fullMode(false);stop();toast('')
  frame?.remove();frame=null;ready=false;dialog.close();onClose()
 }
 async function open(id,camera=true,file=null){
  if((!file&&!title[id])||active()||!beforeOpen())return
  const serial=++show
  ready=false;fallback=false;modelOnly=false;selection=true;lastState='';lastFrame=-1
  pressed($('epSelect'),true);showText($('epSelect').querySelector('span'),'Seçim açık')
  $('epWait').hidden=false;showText($('epWait').querySelector('b'),'Sunum açılıyor…')
  write($('epName'),title[id]||file?.name||localize('HTML sunumu'))
  dialog.showModal();help(false);sync();$('epBack').focus()
  $('epPower').disabled=true
  for(const el of commands)el.disabled=true
  write($('epStep'),'—');write($('epZoom'),'—')
  let code
  try{
   if(file){
    if(file.size>48*1024*1024||!/[.]html?$/i.test(file.name))throw Error('48 MB veya daha küçük bir HTML dosyası seç.')
    code=await file.text()
   }else{
    request=new AbortController()
    const result=await deckData('/'+id,request.signal)
    if(typeof result?.content!=='string')throw Error('Sunum okunamadı.')
    code=result.content
   }
   code=attachDeck(code,id)
  }catch(e){
   if(serial===show){close();error(e.message||'Sunum açılamadı.')}
   return
  }
  if(serial!==show||!active())return
  const next=document.createElement('iframe')
  next.sandbox='allow-scripts'
  // The two bundled decks contain modal dialogs opened by gesture events.
  // Keep keyboard focus in those dialogs. Imported files retain the default.
  next.setAttribute('allow',"camera 'none'; microphone 'none'; geolocation 'none'; fullscreen 'none'"+(file?'':'; focus-without-user-activation *'))
  next.title=$('epName').textContent
  next.src='/frame.html'
  frame=next
  let initialised=false
  function messages(e){
   if(frame!==next||serial!==show||e.source!==next.contentWindow||e.origin!=='null'||!active())return
   const m=e.data
   if(m?.type==='ep-ready'&&!initialised){
    initialised=true
    next.contentWindow.postMessage({type:'ep-load',html:code},'*')
    code=''
   }else if(m?.type==='ep-state'&&initialised){
    if(!ready){
     ready=true;clearTimeout(loadTimer);$('epWait').hidden=true;$('epPower').disabled=false
     if(!m.native)toast('Genel HTML denetimi · Düğmeler ve hareketler dosyaya göre değişir.',4800)
     if(camera)start()
    }
    updateState(m)
   }else if(m?.type==='ep-hover'&&pointChild&&m.t>=lastPoint&&m.t>=delivered&&m.t<=lastFrame){
    delivered=m.t
    if(Number.isFinite(m.progress))laser.style.setProperty('--pct',pct(Math.min(1,Math.max(0,m.progress))))
    lastTarget=m.hint==='rotate'?localize('İşaretle döndür · Bırakmak için parmağını indir'):
     m.hint==='inspect'?localize('İncele'):typeof m.label==='string'?m.label.slice(0,56):''
    if(lastTarget)write(pose,lastTarget)
   }else if(m?.type==='ep-stop'&&m.key==='F8'){pause()}
   else if(m?.type==='ep-full'&&id!=='file')fullMode(!full)
  }
  delivered=0
  window.addEventListener('message',messages)
  dialog.addEventListener('close',()=>window.removeEventListener('message',messages),{once:true})
  loadTimer=setTimeout(()=>{
   if(!ready&&serial===show){
    showText($('epWait').querySelector('b'),'Sunum başlatılamadı. Geri dönerek başka bir dosya seçebilirsin.')
   }
  },12000)
  viewport.prepend(next)
 }

 // Private cards come only from the authenticated parent process. Unknown
 // or changed files remain available through the explicit HTML picker.
 async function deckData(suffix,signal){
  const response=await fetch('/deck-cards'+suffix,{
   method:'POST',headers:{'X-ElPilot':token()},signal,cache:'no-store',
   mode:'same-origin',credentials:'omit',redirect:'error'
  })
  if(!response.ok)throw Error('Sunum bulunamadı veya dosya değişti. HTML aç ile dosyayı seçebilirsin.')
  return response.json()
 }
 async function loadShelf(){
  const shelf=$('epShelf'),book=$('epBook')
  if(!token()||!shelf||!book)return
  const items=await deckData('',AbortSignal.timeout(5000))
  if(!Array.isArray(items))return
  for(const entry of items.slice(0,2)){
   if(!entry||!['deck-1','deck-2'].includes(entry.id)||title[entry.id]||
      ![entry.title,entry.label,entry.detail].every(s=>typeof s==='string'&&s.length>0&&s.length<100))continue
   const card=book.content.firstElementChild.cloneNode(true)
   card.classList.add(entry.id)
   title[entry.id]=entry.title
   write(card.querySelector('h2'),entry.title)
   write(card.querySelector('.cover span'),entry.label)
   write(card.querySelector('p'),entry.detail)
   icon(card.querySelector('i'),'camera')
   for(const button of card.querySelectorAll('button')){
    button.dataset.show=entry.id
    button.onclick=()=>open(entry.id,!button.hasAttribute('data-manual'))
   }
   shelf.append(card)
  }
  shelf.hidden=!shelf.childElementCount
 }
 loadShelf().catch(()=>{}) // A missing optional shelf never blocks manual import.
 for(const el of commands)el.onclick=()=>command(el.dataset.cmd)
 $('epImport').onclick=()=>$('epFile').click()
 $('epFile').onchange=()=>{
  const f=$('epFile').files[0];$('epFile').value=''
  if(f)open('file',false,f)
 }
 $('epBack').onclick=close
 $('epPower').onclick=()=>{if(stream){stop();toast('Kamera kapatıldı.')}else start()}
 $('epPause').onclick=()=>{
  if(!hands.paused){pause(false);return}
  hands.setPaused(false);clearMotion();sync()
 }
 $('epView').onclick=()=>setPreview(preview.hidden)
 $('epSelect').onclick=()=>{
  selection=!selection;clearMotion()
  if(!selection)setTurn(false)
  pressed($('epSelect'),selection)
  showText($('epSelect').querySelector('span'),selection?'Seçim açık':'Yalnızca işaretçi')
 }
 $('epFull').onclick=()=>fullMode(!full)
 $('epHelp').onclick=()=>help(guide.hidden)
 $('epDismiss').onclick=()=>help(false)
 document.addEventListener('fullscreenchange',()=>{
  if(!host&&active()){full=!!document.fullscreenElement;syncFull()}
 })
 dialog.addEventListener('cancel',e=>{
  e.preventDefault();if(!guide.hidden)help(false);else if(modelOnly)command('focus');else if(full)fullMode(false);else close()
 })
 window.addEventListener('keydown',e=>{
  if(!active()||e.ctrlKey||e.metaKey||e.altKey||e.repeat)return
  if(e.key==='f'){e.preventDefault();fullMode(!full)}
  if(e.key==='?'){e.preventDefault();help(guide.hidden)}
  if(Object.hasOwn(keys,e.key)&&!(e.key===' '&&e.target.closest('button'))){e.preventDefault();command(keys[e.key])}
 })
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&active()&&stream)pause(false)})
 window.addEventListener('pagehide',()=>{clearInterval(watch);stream?.stop()})
 return {active,pause,close,notify:toast,cameraOff(){if(active()){stop();toast('Kamera kapatıldı.')}}}
}

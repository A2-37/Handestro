import {localize as uiText,lang,translateControls,stopText} from './classic-language.mjs'
import {languages} from './languages.mjs'
import {cameraPicker,savedCamera,rememberCamera} from './camera-picker.mjs'
import {pipelineName,describePipeline} from './camera-plan.mjs'
import {syncPreview} from './framing.mjs'
import {DesktopNavigation} from './navigation.mjs'
import {ActivationGate,PalmSwitch} from './activation.mjs'
import {Calibration} from './calibration.mjs'
import {SceneSweep} from './scene-hands.mjs'
import {createTheatre} from './theatre.mjs'
import {FrameStats,telemetry} from './performance.mjs'
import {createCoach} from './coach.mjs'
import {PairEngine} from './pair.mjs'
import {createStudio} from './studio.mjs'
import {Tracker,explain} from './tracking.mjs'
import {GestureEngine,inspectHand,navigationHands,dwellDelay} from './gestures.mjs'
import {Personal} from './personal.mjs'
import {chooseIntent,veto} from './sequence.mjs'
import {installMind} from './mind.mjs'
import {Bridge,operatorPaused} from './bridge.mjs'
import {createAreaPresets,restoreAreas} from './area-presets.mjs'
const $=id=>document.getElementById(id), $all=q=>document.querySelectorAll(q);
document.documentElement.lang=lang
for(const el of document.querySelectorAll('header,#library,#theatre,#consolePage,footer,#settings,#bench,#coach'))translateControls(el)
translateControls($('epBook').content.firstElementChild)
const host=window.chrome?.webview
const post=command=>host?.postMessage(command)
$('background').hidden=!host
$('toTray').onclick=()=>post('tray')
$('keyboard').onclick=()=>post('keyboard')
const paths={
 tray:'M3 4h18v12H3zM9 20h6M12 7v6m-3-3 3 3 3-3',
 cube:'M12 2 2 7v10l10 5 10-5V7L12 2zM2 7l10 5 10-5M12 12v10M7 4.5l10 5',
 train:'M2 8l10-5 10 5-10 5zM6 11v6q6 5 12 0v-6M22 8v8',
 screen:'M3 4h18v13H3zM8 21h8m-4-4v4',slides:'M2 4h20M4 4v12h16V4m-8 12v5m-4 0 4-4 4 4M8 11l3-3 3 3 2-2',
 target:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0M12 12v.1',
 settings:'M3 6h11m4 0h3M3 12h3m4 0h11M3 18h9m4 0h5M14 6a2 2 0 1 1 4 0 2 2 0 0 1-4 0M6 12a2 2 0 1 1 4 0 2 2 0 0 1-4 0M12 18a2 2 0 1 1 4 0 2 2 0 0 1-4 0',
 hand:'M7 13V5a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-7a1.5 1.5 0 0 1 3 0v8-5a1.5 1.5 0 0 1 3 0v8c0 8-9 9-12 4l-4-6c-1-2 1-3 2-2l2 2',
 cam:'M2 5h14v14H2zM16 10l6-4v12l-6-4z',play:'M6 3v18l14-9z',lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 5v2',
 close:'M6 6l12 12M18 6 6 18',pointer:'M4 3l6 18 3-8 8-3zM13 13l6 6',click:'M10 10l4 12 2-6 6-2zM4 4l2 2m4-4v3m-8 5h3m10-4 2-2M6 15l-2 2',
 right:'M5 9a7 7 0 0 1 14 0v6a7 7 0 0 1-14 0zM12 2v8M5 10h14M15 6l1 1',drag:'M12 2v20M2 12h20M8 6l4-4 4 4M8 18l4 4 4-4M6 8l-4 4 4 4M18 8l4 4-4 4',scroll:'M7 8l5-5 5 5M7 16l5 5 5-5M12 3v18',
 next:'M3 12h17m-7-7 7 7-7 7',prev:'M21 12H4m7-7-7 7 7 7',stop:'M7 4v16m10-16v16'
}
function icons(){for(const i of $all('[data-i]'))i.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[i.dataset.i]+'"/></svg>'}
$('dots').innerHTML='188 213,149 178,120 151,102 129,84 119,150 124,147 92,143 70,141 50,181 111,180 72,179 44,179 22,208 121,212 85,213 60,214 38,230 140,237 112,244 91,249 73'.split(',').map(p=>'<circle cx="'+p.split(' ')[0]+'" cy="'+p.split(' ')[1]+'" r="4.9"/>').join('')
const defaults={pipeline:'hybrid',resolution:'hd',zoom:false,navigation:true,device:'',screen:0,hand:'any',processor:'auto',gain:100,smoothing:42,pinch:32,right:true,drag:true,body:true,zone:{x0:.24,y0:.14,x1:.76,y1:.70}}
const key='settings.v14'
const areaPresets=createAreaPresets(()=>localStorage)
let pref={...defaults}
try{Object.assign(pref,JSON.parse(localStorage.getItem(key)||localStorage.getItem('settings.v13.1')||localStorage.getItem('settings.v12')||'{}'))}catch{}
if(!['hybrid','standard'].includes(pref.pipeline))pref.pipeline='hybrid'
if(!['classic','hd','full'].includes(pref.resolution))pref.resolution='hd'
pref.zoom=pref.zoom===true
pref.dwellDelay=dwellDelay(pref.dwellDelay)
const sharedCamera=savedCamera(pref.device)
if(sharedCamera!==pref.device){pref.device=sharedCamera;pref.zone=defaults.zone;delete pref.zoomZone}
const previews=['feed','mirror','epVideo'].map(id=>syncPreview($(id),()=>pref.zoom))
function save(){try{localStorage.setItem(key,JSON.stringify(pref))}catch{}}
let tracker=null,mode='desktop',ready=false,live=false,arming=false,locked=false,actionTimer,cal=null,session=0,opening=false,relocking=false,since=0,backend='',screens=[],benchmark='',detected=false;
// An explicit start remains valid across hand loss. Preview, coaching,
// calibration, the viewer and the test field never enable Windows input.
let shelf=true,standby=false,lastSlide=-Infinity
const palm=new PalmSwitch(),slideSweep=new SceneSweep()
let pendingCamera=null,hideOnSuccess=false
const nav=new DesktopNavigation()
const gate=new ActivationGate(),stats=new FrameStats()
const engine=new GestureEngine(),c=$('canvas'),ctx=c.getContext('2d');
let mind,lastNav=-Infinity
const personal=new Personal({notify:()=>mind?.render()})
const coach=createCoach({onLesson:items=>personal.lesson(items),camera:()=>!!tracker,start:openCamera,hand:()=>pref.hand,info:message,
 zoom:()=>pref.zoom,cameraMode:()=>({pipeline:pref.pipeline,resolution:pref.resolution})})
const studio=createStudio($('studio'),{on:()=>!!tracker,start:()=>openCamera(),off:()=>closeCamera()}),pair=new PairEngine()
$('navigation').checked=pref.navigation!==false
function navigation(){return mode==='desktop'&&$('navigation').checked}
function extras(){return mode==='desktop'&&$('extras').checked}
const bridge=new Bridge(s=>{
 if(s.screens){
  screens=s.screens;
  if(pref.allDisplays===true)pref.screen=Math.max(0,screens.findIndex(s=>s.combined))
  else if(!screens[pref.screen]||screens[pref.screen]?.combined)pref.screen=0;
  if(s.preview)$('footerText').textContent=uiText('Deneme ortamı · Windows girdisi yok')
 }
 if(theatre.active()){
   if(operatorPaused(s))theatre.pause()
   return
 }
 if(operatorPaused(s)){coach.pause();studio.pause()}
 if(s.mode==='off'&&live&&s.reasonCode==='streamStopped'){awaitHand(true);return}
 if(s.mode==='off'&&relocking&&s.reasonCode==='trackingLost'){
   awaitHand(true);return
 }
 if(s.mode==='off'&&(live||arming||operatorPaused(s))){
   disarm(false);if(s.reason)message(lang==='en'?stopText[s.reasonCode]||s.reason:s.reason)
 }
},()=>finish('Handestro bağlantısı kapandı. Yeniden başlatmak için Handestro.exe dosyasını aç.'))
const theatre=createTheatre({
 personal,
 beforeOpen:()=>{if(locked||!bridge.open)return false;closeCamera();message();return true},
 token:()=>bridge.token,settings:()=>({...pref,zone:zone()}),host,error:message,
 onClose:()=>{shelf=true;layout();$('libraryOpen').focus()}
})
function message(text=''){$('alert').textContent=uiText(text);$('alert').hidden=!text}
function signal(text=''){$('signal').textContent=uiText(text);$('signal').hidden=!text}
function action(text){
 clearTimeout(actionTimer);$('action').hidden=false;$('action').textContent=uiText(text);
 actionTimer=setTimeout(()=>$('action').hidden=true,1050)
}
function button(id,label,icon){
 const el=$(id);el.querySelector('i').dataset.i=icon;el.querySelector('span').textContent=uiText(label)
}
function indicateMode(){
 const inStudio=$('studio').open
 $('library').hidden=!shelf
 $('consolePage').hidden=shelf
 for(const m of ['desktop','slides','studioOpen','libraryOpen'])$(m).setAttribute('aria-pressed',m===(inStudio?'studioOpen':shelf?'libraryOpen':mode))
 $('modeBadge').textContent=mode==='desktop'?uiText('Masaüstü'):uiText('Sunum')
 updateTitle()
}
function updateTitle(){
 const dialog=document.querySelector('#studio[open] h2,#coach[open] h2,#mind[open] h2')
 document.title='Handestro · '+(dialog?.textContent||(shelf?uiText('3B Sunumlar'):$('modeBadge').textContent))
}
function layout(){
 const desktop=mode==='desktop'
 indicateMode()
 $('headline').textContent=desktop?uiText('Masaüstü kontrolü'):uiText('Sunum kontrolü')
 $('keyboard').hidden=!host||!desktop
 $('dwellSwitch').hidden=!desktop
 $('welcomeTitle').textContent=desktop?uiText('Windows’u elinle yönet'):uiText('Sunumu elinle yönet')
 $('startControl').textContent=desktop?uiText('Masaüstünü başlat'):uiText('Sunumu başlat')
 $('intro').textContent=desktop?(host?uiText('Başlat ve elini göster. Kontrol açılınca panel gizlenir.'):uiText('Başlat ve elini göster. Bu pencereyi açık tutarak uygulamana geç.')):uiText('Ok tuşlarıyla çalışan bir sunum aç. Başlat ve elini göster.')
 $('pairSwitch').hidden=!desktop
 $('navSwitch').hidden=!desktop
 $('navTip').hidden=!navigation()
 const g=extras()?[
 ['drag',uiText('Yakınlaştır / uzaklaştır'),uiText('İki elinle kıstırıp kısa süre bekle. Ellerini ayır veya yaklaştır.')],
 ['cube',uiText('Görev görünümü'),uiText('Bir elin yumrukken diğer elinle V yap.')],
 ['screen',uiText('Büyüt / eski boyuta dön'),uiText('Bir elin yumrukken diğer başparmağını yukarı kaldır.')],
 ['scroll',uiText('Pencereyi küçült'),uiText('Bir elin yumrukken diğer başparmağını aşağı çevir.')]
 ]:desktop?[
 ['pointer',uiText('İmleci taşı'),uiText('İşaret parmağın bükülü kalabilir. Diğer üç parmağını kıvır ve hedefi göster.')],
 ['click',uiText('Sol tık'),uiText('Başparmağınla işaret parmağını birleştirip aç. Çift tık için tekrarla.')],
 ...(pref.drag?[['drag',uiText('Sürükle'),uiText('Aynı iki parmağını yarım saniye bitişik tut. Elini taşı ve aç.')]]:[]),
 ...(pref.right?[['right',uiText('Sağ tık'),uiText('İşaret parmağın açık kalsın. Orta parmak ve başparmağını birleştirip aç.')]]:[]),
 ['scroll',uiText('Kaydır'),uiText('İki parmağınla V yap. Elini yukarı veya aşağı taşı.')]
 ]:[
 ['prev',uiText('Sonraki slayt'),uiText('Sağ veya sol elini sağdan sola kaydır ya da parmaklarını sola savur.')],
 ['next',uiText('Önceki slayt'),uiText('Sağ veya sol elini soldan sağa kaydır ya da parmaklarını sağa savur.')],
 ['hand',uiText('Başparmak'),uiText('İleri için yukarı, geri için aşağı doğru 0,4 sn tut. Tekrar için elini indir.')],
 ['hand',uiText('İki el'),uiText('İki açık avucunu birlikte sola veya sağa kaydır.')],
 ['slides',uiText('Slayt penceresi'),uiText('Sunum penceresini öne al. Geçişler ok tuşlarını kullanır.')]
 ]
 $('gestures').innerHTML=g.map(([i,title,body])=>'<div class="gest"><i data-i="'+i+'"></i><div><b>'+title+'</b><p>'+body+'</p></div></div>').join('')
 $('hint').textContent=uiText('Bekletmek ve sürdürmek için tek açık avucunu ortada 1,1 sn tut. Kamerayı tamamen kapatmak için sağ üstte 2,2 sn tut. F8 hareketleri durdurur.')
 $('benchOpen').disabled=!desktop||locked
 $('calibrate').hidden=!desktop
 refresh()
}
function refresh(){
 if(theatre.active())return
 post(standby?'standby':live?(mode==='slides'?'slides':'live'):arming?'waiting':tracker?'preview':'off')
 $('activate').hidden=!tracker
 $('choose').hidden=!!tracker
 $('background').hidden=!host||!tracker
 $('toTray').disabled=!!cal||locked
 $('camera').disabled=locked
 $('navigation').disabled=locked||arming||live
 $('extras').disabled=locked||arming||live
 $('dwell').disabled=locked||arming||live
 $('dwellDelay').disabled=locked||arming||live
 button('camera',tracker?'Kamerayı kapat':'Önizlemeyi aç','cam')
 $('camera').className='outline'
 button('activate',standby?'Sürdür':live?'Durdur':arming?'İptal et':'Kontrolü başlat',live||arming?'stop':'play')
 $('activate').className=live||arming?'danger':'accent'
 $('activate').disabled=(!ready&&!!tracker)||!!cal||locked
 $('calibrate').hidden=mode!=='desktop'||!tracker
 $('calibrate').disabled=!ready||live||arming||locked
 $('calibrate').textContent=cal?uiText('Ayarlamayı iptal et'):uiText('Hareket alanını ayarla')
 $('status').textContent=locked?uiText('Bağlantı kapalı'):standby?uiText('Beklemede · Kamera açık'):live?uiText('Kontrol açık'):arming?(opening?uiText('Bağlanıyor'):uiText('El bekleniyor')):ready?uiText('Güvenli önizleme'):tracker?uiText('Hazırlanıyor'):uiText('Kamera kapalı')
 $('status').className=live?'active':ready||tracker?'wait':''
 $('welcome').hidden=!!tracker
 $('loading').hidden=!tracker||ready
 $('hud').hidden=!ready
 if(!arming&&!cal)signal(standby?'Devam etmek için avucunu ortada tut':!ready?'':live?(mode==='desktop'?'İmleç etkin   ·   F8 ile duraklat':'Ok tuşları etkin   ·   F8 ile duraklat'):'Önizleme   ·   Bilgisayara komut gitmez')
 icons()
}
function disarm(notify=true){
 personal.reset()
 standby=false;palm.reset();slideSweep.reset();lastSlide=-Infinity
 pendingCamera=null;hideOnSuccess=false
 const wasOn=live||arming
 live=arming=opening=relocking=false;cal=null;session++;gate.reset();engine.reset();pair.reset();nav.reset()
 $('action').hidden=true;$('hold').hidden=true
 if(!locked&&ready)$('pose').textContent=uiText('El bekleniyor')
 if(wasOn&&notify)bridge.call('pause')
 refresh()
}
function closeCamera(){
 personal.reset(true);lastNav=-Infinity
 if($('coach').open)$('coach').close()
 if($('studio').open)studio.close()
 disarm()
 tracker?.stop();tracker=null;ready=false;detected=false;stats.reset();
 $('hold').hidden=true;$('action').hidden=true;
 ctx.clearRect(0,0,c.width,c.height);$('tech').textContent='';$('pose').textContent=uiText('El bekleniyor')
 if(benchmark==='hand'){benchmark='';$('target').hidden=true;$('virtual').hidden=true;$('useHand').disabled=true;$('benchHint').textContent=uiText('Kamera kapandı. Testi kapatıp yeniden başlat.')}
 refresh()
}
function finish(text){
 locked=true;personal.cancel();theatre.close();closeCamera();message(text);
 for(const d of $all('dialog[open]'))d.close()
 for(const b of $all('button'))b.disabled=b.id!=='exit'
}
async function openCamera(requestControl=false){
 if(locked)return
 message();$('loadText').textContent=uiText('Kamera izni bekleniyor…')
 const tr=tracker=new Tracker(result,text=>{closeCamera();message(text)},text=>{
  if(ready||live||arming)disarm()
  studio.pause();stats.reset();ready=false;$('loadText').textContent=uiText(text);refresh()
 })
 if(requestControl===true)pendingCamera=tr
 refresh()
 try {await tr.start($('feed'),pref,mode==='slides'&&pref.body&&!$('studio').open);if(tr===tracker)void picker.refresh()}
 catch(e){if(tr===tracker){closeCamera();message(explain(e))}}
}
$('camera').onclick=()=>tracker?closeCamera():openCamera()
// Wait for ordinary, current hand samples after explicit consent. A missing
// hand expires the command revision, never the user's start request.
function awaitHand(afterLoss=false,autoHide=false){
 personal.reset()
 hideOnSuccess=autoHide&&mode==='desktop'&&!!host
 message();gate.reset();engine.reset();pair.reset();nav.reset();slideSweep.reset()
 live=opening=relocking=standby=false;arming=true;since=performance.now()
 session++
 $('action').hidden=true;$('hold').hidden=true;refresh()
 signal('Elini göster · Kendiliğinden başlayacak')
 if(afterLoss)action('El bekleniyor')
}
function switchStandby(){
 if(standby){awaitHand();palm.reset(true);return}
 disarm();standby=true;palm.reset(true);refresh();action('Beklemede · Kamera açık')
}
function authorize(){
 opening=true;const id=session
 refresh();signal('Bağlanıyor…')
 bridge.call('arm',{mode,screen:pref.screen,extras:extras(),navigation:navigation()}).then(s=>{
  if(id!==session||!arming||!opening){if(s?.mode===mode)bridge.call('pause');return}
  if(s?.mode!==mode){disarm();message('Kontrol başlatılamadı. Tekrar başlat.');return}
  if(!gate.active||performance.now()-gate.last>=260){loseControl();return}
  live=true;arming=opening=false;engine.reset();pair.reset();nav.reset();refresh();action('Kontrol açık')
  if(hideOnSuccess){hideOnSuccess=false;post('tray')}
 })
}
function loseControl(){
 personal.reset()
 // Acknowledge the host-side release before accepting any new gesture.
 gate.reset();engine.reset();pair.reset();nav.reset();slideSweep.reset()
 opening=live=false;arming=relocking=true;session++
 $('hold').hidden=true;$('action').hidden=true;refresh();signal('El bekleniyor')
 bridge.interrupt(mode)
}
$('startControl').onclick=$('activate').onclick=()=>{
 if(live||arming){disarm();return}
 if(locked||cal||!bridge.open||document.querySelector('dialog[open]'))return
 if(!tracker){openCamera(true);return}
 if(ready)awaitHand(false,true)
}
$('libraryOpen').onclick=()=>{
 if(locked||shelf)return
 closeCamera();shelf=true;layout();message()
}
for(const m of ['desktop','slides'])$(m).onclick=()=>{
 if(locked||(!shelf&&mode===m))return
 const restart=!!tracker
 closeCamera();shelf=false;mode=m;layout();message();if(restart)openCamera()
}
$('exit').onclick=()=>{bridge.quit();post('exit');finish('Handestro kapandı. Bu pencereyi kapatabilirsin.');window.close()}
let switching=false
$('documents').onclick=async()=>{
 switching=true
 personal.cancel();tracker?.stop()
 await bridge.call('pause')
 location.reload()
}
addEventListener('pagehide',()=>{
 personal.cancel();tracker?.stop()
 if(!switching&&bridge.open){
  try{sessionStorage.setItem('panel',shelf?'classic':mode)}catch{}
  bridge.detach()
 }
})
addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
addEventListener('error',()=>{theatre.pause();if(live||arming||standby)disarm()})
addEventListener('unhandledrejection',()=>{theatre.pause();if(live||arming||standby)disarm()})
addEventListener('keydown',e=>{
 if(e.key==='F8'){e.preventDefault();if(theatre.active()){theatre.pause();return}disarm();coach.pause();studio.pause()}
 if(e.key==='F10'){e.preventDefault();$('exit').click()}
 if(e.key==='Escape'&&(arming||live||cal||standby))disarm()
})
function zone(){
 const z=pref.zoom?(pref.zoomZone||defaults.zone):pref.zone, K=pref.gain/100, x=(z.x0+z.x1)/2, y=(z.y0+z.y1)/2
 const dx=(z.x1-z.x0)/2/K,dy=(z.y1-z.y0)/2/K
 return {x0:Math.max(.01,x-dx),x1:Math.min(.99,x+dx),y0:Math.max(.01,y-dy),y1:Math.min(.99,y+dy)}
}
function draw(r,out,z,guide=null){
 const w=c.clientWidth,h=c.clientHeight
 if(c.width!==w||c.height!==h){c.width=w;c.height=h}
 const scale=Math.min(w/r.w,h/r.h),W=r.w*scale,H=r.h*scale,x=(w-W)/2,y=(h-H)/2
 ctx.clearRect(0,0,w,h)
 if(mode==='desktop'&&!cal){
  ctx.lineWidth=1.5;ctx.strokeStyle='#dcffb8ab';ctx.setLineDash([5,6]);ctx.strokeRect(x+z.x0*W,y+z.y0*H,W*(z.x1-z.x0),H*(z.y1-z.y0));ctx.setLineDash([])
 }
 const line=[0,1,2,3,4,0,5,6,7,8,5,9,10,11,12,9,13,14,15,16,13,17,18,19,20,17,0]
 for(const hand of r.hands){
  const p=hand.lm.map(q=>[x+(1-q[0])*W,y+q[1]*H])
  ctx.strokeStyle='#d6ffc3';ctx.lineWidth=2;ctx.beginPath()
  line.forEach((a,i)=>{if(!i||[5,10,15,20].includes(i))ctx.moveTo(...p[a]);else ctx.lineTo(...p[a])})
  ctx.stroke()
  p.forEach(([a,b],i)=>{ctx.beginPath();ctx.arc(a,b,i===8?6:3,0,2*Math.PI);ctx.fillStyle=i===8?'#c2fa7e':'#3bddb0';ctx.fill()})
 }
 // Show the extrapolated target in camera space. This is a preview
 // overlay only, never an extra pointer sample or a click location.
 if(guide&&guide.blend>.08&&r.hands.length===1&&(cal||out.visible)){
  const m=r.hands[0].lm[5],X=x+guide.x*W,Y=y+guide.y*H
  ctx.save();ctx.lineWidth=2.5;ctx.strokeStyle='#62e9ff'
  ctx.setLineDash([5,4]);ctx.beginPath();ctx.moveTo(x+(1-m[0])*W,y+m[1]*H)
  ctx.lineTo(X,Y);ctx.stroke();ctx.setLineDash([])
  ctx.beginPath();ctx.arc(X,Y,7,0,Math.PI*2);ctx.stroke()
  ctx.restore()
 }
 if(out.visible&&!cal){
  const X=x+out.x*W,Y=y+out.y*H
  ctx.beginPath();ctx.arc(X,Y,10,0,Math.PI*2);ctx.lineWidth=2.5;ctx.strokeStyle='#fff';ctx.stroke();ctx.beginPath();ctx.arc(X,Y,5,0,Math.PI*2);ctx.fillStyle='#123b32';ctx.fill()
 }
}
const gauges=[$('tech'),$('trainTech'),$('studioTech')]
setInterval(()=>{
 const freshAt=stats.recent.at(-1)?.now
 if(!ready||freshAt==null||performance.now()-freshAt<=900)return
 stats.reset()
 for(const el of gauges){el.textContent=uiText('Sonuç bekleniyor…');el.title=''}
 if(live)loseControl()
},400)
function measure(r,tr,now){
 const last=stats.current,s=stats.add(r,now)
 if(!s||s===last)return
 const source={worker:uiText('Ayrı kamera iş parçacığı'),processor:uiText('Kare okuyucu'),video:uiText('Video yedeği')}[tr.captureMode]||uiText('Kamera')
 const label=uiText(pipelineName(r.pipeline))+(pref.zoom?' 2×':'')+' · '+telemetry(s,lang)
 for(const el of gauges){
  el.textContent=label
  el.title=describePipeline(r,tr.video,lang)+' · '+backend+' · '+source+' '+uiText('· Kare okuma ve sonuç arasındaki sürenin 95. yüzdeliği')+' '+s.p95Ms+' ms'
 }
}
function result(r,tr){
 if(tr!==tracker||locked)return
 const now=performance.now()
 if(!ready){ready=true;refresh();stats.reset();backend=tr.backend+(tr.withBody?' '+uiText('+ Gövde'):'')}
 if(pendingCamera===tr){
   pendingCamera=null
   if(bridge.open&&!cal&&!document.querySelector('dialog[open]'))awaitHand(false,true)
 }
 measure(r,tr,now)
 const fresh=Number.isFinite(r.ts)&&now-r.ts>=0&&now-r.ts<260&&!r.speakerLost
 let hands=fresh?r.hands:[]
 const aspect=r.w/r.h,z=zone()
 if($('coach').open){coach.frame({...r,hands,arrivalAt:now,captureMode:tr.captureMode},r.ts);return}
 if($('studio').open){
   const info=coach.profileInfo()
   studio.frame(hands,r.ts,aspect,{hand:pref.hand,intent:hands.length===1?coach.intent(hands[0],aspect):null,limit:info.limit})
   return
 }
 if($('settings').open||mind.open)return
 if(live&&!cal&&!standby&&(mode==='slides'||(navigation()&&!extras()&&!engine.press)))hands=navigationHands(hands,aspect)
 const sw=(live||arming||standby)?palm.update(hands,r.ts,aspect):{}
 if(sw.action==='off'){closeCamera();message('Kamera kapatıldı. Açmak için başlat düğmesine bas.');return}
 if(sw.action==='toggle'){switchStandby();return}
 if(standby||sw.latched||sw.elapsed>=250){
  personal.reset()
  if(live){
   if(!fresh||!hands.length){loseControl();return}
   bridge.frame(mode,true,engine.reset());nav.reset();pair.reset();slideSweep.clear()
  }
  if(!document.hidden){
   draw(r,{visible:false},z)
   $('pose').textContent=sw.zone==='off'?uiText('Kamera kapanacak'):sw.latched?uiText('Avucunu indir'):standby?uiText('Sürdürmek için tut'):uiText('Bekletmek için tut')
   $('hold').hidden=!sw.progress;$('hold').value=sw.progress||0
  }
  return
 }
 const route=(!arming&&!cal&&!$('bench').open&&fresh)?nav.update(hands,r.ts,aspect,{
   enabled:navigation(),busy:!!engine.press||r.ts<pair.safeAfter,
   owner:live?gate.owner?.side:(pref.hand==='any'?null:pref.hand),pairs:extras()
 }):null
 if(!fresh)nav.reset()
 if(live||arming){
  if(r.speakerLost){disarm();message('Konuşmacı değişti. Kontrol durdu.');return}
  if(relocking)return
  if(arming&&r.ts<since)return
  const check=gate.update(hands,r.ts,aspect,mode==='slides'?'any':pref.hand,extras()||mode==='slides',mode==='slides'||!!route)
  if(!check.active||check.justActivated||arming){
   if(live){loseControl();return}
   if(opening&&!check.active)return
   if(!document.hidden){
    draw(r,{visible:false},z)
    $('pose').textContent=uiText('El bekleniyor')
    $('hold').hidden=!check.progress;$('hold').value=check.progress||0
    if(!opening)signal(check.pose||'Bağlanıyor…')
   }
   if(check.justActivated&&!opening)authorize()
   return
  }
 }
 const a=hands.length===1?inspectHand(hands[0],aspect):null
 detected=!!a&&(!!route||mode==='slides'||pref.hand==='any'||pref.hand===a.side)&&hands[0].score>=.50
 const pairOut=!route&&extras()&&!cal&&!$('bench').open?pair.update(hands,r.ts,aspect,pref.pinch/100):null
 if(route&&(engine.owner||engine.mode))engine.reset()
 const learning=!cal&&!$('bench').open&&!pairOut&&live&&!shelf
 const advice=learning?personal.sense(detected?hands:[],r.ts,aspect):null
 if(!learning)personal.reset()
 const temporalBlock=['point','pinch','v'].filter(k=>veto(advice,k))
 const prior=mode==='desktop'&&detected?coach.intent(hands[0],aspect):null
 const intent=advice?chooseIntent(prior,advice,a,coach.profileInfo().limit??pref.pinch/100):prior
 const out=route||pairOut||engine.update(hands,r.ts,{mode,aspect,thumbSlides:mode==='slides',zone:z,hand:pref.hand,dwell:mode==='desktop'&&$('dwell').checked&&!cal,dwellDelay:pref.dwellDelay,drag:pref.drag,right:pref.right,pinch:pref.pinch/100,smoothing:pref.smoothing/100,intent,temporalBlock})
 if(mode==='slides'){
  // Single-hand commands already come from the shared directional recognizer.
  const sweep=hands.length===2?slideSweep.update(hands,r.ts,aspect):slideSweep.clear()
  const type=sweep||out.events.find(e=>e.type==='next'||e.type==='prev')?.type
  out.events=[]
  if(type&&r.ts-lastSlide>=720){
   detected=true;lastSlide=r.ts;slideSweep.lockUntil=r.ts+720
   out.events.push({type});out.pose=type==='next'?'İleri':'Geri'
  }else if(hands.length===2)out.pose='İki avucunu birlikte kaydır'
 }
 if(pairOut){
  // Switching out of a drag releases the button before any two-hand action.
  out.events.unshift(...engine.reset())
  detected=pairOut.tracking
 }
 if(learning){
  const events=personal.filter(out.events,advice)
  if(events.length!==out.events.length)out.pose='Doğal hareket · TCN'
  out.events=events.filter(e=>{
   if(!['next','prev','forward','back'].includes(e.type))return true
   if(now-lastNav<700)return false
   lastNav=now;return true
  })
 }
 if(!document.hidden&&!$('settings').open&&!$('bench').open){
  draw(r,out,z,mode==='desktop'&&!route&&!pairOut&&detected?a.guide:null)
  $('pose').textContent=fresh?uiText(out.pose):uiText('Takip bekleniyor')
  $('hold').hidden=!(out.progress>0)
  $('hold').value=out.progress
 }
 if(cal){calibrate(a,r.ts);return}
 if($('bench').open){if(benchmark==='hand')practice(out);return}
 // Standby and physical camera stop share the same timing in every live view.
 out.events=out.events.filter(e=>e.type!=='pause')
 if(out.pose.startsWith('Duraklat')&&live){$('pose').textContent=uiText('Açık avuç');$('hold').hidden=true}
 // PairEngine may briefly suppress commands when the second hand
 // leaves. ActivationGate already verified that the original hand remains.
 if(live)bridge.frame(mode,true,detected?out.events:out.events.filter(e=>e.type==='up'))
 for(const e of out.events){
  const label={forward:uiText('İleri'),back:uiText('Geri'),maximize:uiText('Pencere boyutu'),minimize:uiText('Küçült'),taskview:uiText('Görev görünümü'),zoom:e.delta>0?uiText('Yakınlaştır'):uiText('Uzaklaştır'),click:uiText('Sol tık'),right:uiText('Sağ tık'),down:uiText('Sürükle'),up:uiText('Bırak'),next:uiText('İleri'),prev:uiText('Geri'),wheel:e.delta>0?uiText('Yukarı'):uiText('Aşağı')}[e.type]
  if(label&&!document.hidden)action(label)
 }
}

$('calibrate').onclick=()=>{
 if(cal){disarm();return}
 if(!ready||live||arming||locked)return
 engine.reset();pair.reset();nav.reset();cal=new Calibration()
 signal('1 / 2   ·   Sol üst sınırını gösterip sabit tut')
 refresh()
}
function calibrate(a,t){
 const m=cal.first
 const tip=m?uiText('2 / 2   ·   Sağ alt sınırını gösterip sabit tut'):uiText('1 / 2   ·   Sol üst sınırını gösterip sabit tut')
 const {progress,done}=cal.update(detected?a:null,t,pref)
 $('hold').hidden=progress===null
 if(progress===null){signal(tip);return}
 $('hold').value=progress
 signal(tip+'   ·   %'+Math.round(progress*100))
 if(done){save();disarm();action('Hareket alanı kaydedildi')}
}
for(const b of $all('[data-close]'))b.onclick=()=>b.closest('dialog').close()
const fields=['pipeline','resolution','zoom','device','screen','hand','processor','gain','smoothing','pinch','right','drag','body']
let clearZone=false
function fill(p){
 for(const id of fields){
  const el=$(id)
  if(el.type==='checkbox')el.checked=p[id]
  else if(el.tagName==='SELECT'){
   el.value=p[id];if(el.selectedIndex<0)el.selectedIndex=0
  }else{el.value=p[id];el.oninput=()=>$(id+'Out').textContent='%'+el.value;el.oninput()}
 }
}
$('choose').onclick=()=> $('settingsOpen').click()
const picker=cameraPicker({
 select:$('device'),button:$('refreshDevices'),hint:$('deviceHint'),initial:pref.device,
 copy:()=>lang==='en'?{...languages.en,device:'Camera'}:({device:'Kamera',defaultCamera:'Varsayılan kamera',refreshDevices:'Kameraları yenile',savedCamera:'Kayıtlı kamera',
  missingCamera:'Seçilen kamera görünmüyor. Yeniden bağla veya başka bir kamera seç.',
  grantCamera:'Aygıt adları için kamerayı başlatıp erişime izin ver. Ardından listeyi yenile.',
  listError:'Kameralar listelenemedi. Erişim iznini kontrol edip listeyi yenile.'}),
 activeId:()=>tracker?.stream?.getVideoTracks()[0]?.getSettings?.().deviceId||'',
 onLost:()=>{closeCamera();message('Kamera bağlantısı kesildi. Ayarlardan başka bir kamera seç.')}
})
$('settingsOpen').onclick=()=>{
 disarm();clearZone=false
 $('screen').replaceChildren(...screens.map((s,i)=>new Option((lang==='tr'?s.name:s.combined?'All displays':s.primary?'Primary display':'Display '+(i+1))+' · '+s.width+'×'+s.height,i)))
 picker.choose(pref.device)
 fill(pref);presetStatus('');showAreaPresets();$('settings').showModal();void picker.refresh()
}
function showAreaPresets(selected=''){
 $('areaPresets').hidden=mode!=='desktop'
 $('presetSelect').replaceChildren(new Option(uiText('Bir alan seç'),''),...areaPresets.list().map(p=>new Option(p.name,p.name)))
 $('presetSelect').value=selected
 $('presetSelect').onchange()
}
function presetStatus(text){$('presetStatus').textContent=uiText(text)}
$('presetSelect').onchange=()=>{
 const selected=$('presetSelect').value
 $('presetName').value=selected
 for(const id of ['presetApply','presetRename','presetDelete'])$(id).disabled=!selected
}
$('presetName').onkeydown=e=>{if(e.key==='Enter')e.preventDefault()}
function presetAllowed(){
 if(mode!=='desktop'||live||arming||standby||cal||locked||opening||relocking){
  presetStatus('Önce masaüstü kontrolünü duraklat.');return false
 }
 if(clearZone||$('device').value!==pref.device){
  presetStatus('Önce kamera ayarlarını kaydet ve ayarları yeniden aç.');return false
 }
 return true
}
$('presetSave').onclick=()=>{
 if(!presetAllowed())return
 const name=$('presetName').value.trim()
 if(areaPresets.save(name,pref)){showAreaPresets(name);presetStatus('Hareket alanı kaydedildi.')}
 else presetStatus('Kaydedilemedi. Farklı bir ad ve geçerli bir alan kullan; depolamayı kontrol et.')
}
$('presetRename').onclick=()=>{
 const name=$('presetName').value.trim()
 if(areaPresets.rename($('presetSelect').value,name)){showAreaPresets(name);presetStatus('Ad değiştirildi.')}
 else presetStatus('Ad değiştirilemedi.')
}
$('presetDelete').onclick=()=>{
 if(areaPresets.remove($('presetSelect').value)){showAreaPresets();presetStatus('Kayıt silindi.')}
 else presetStatus('Kayıt silinemedi.')
}
$('presetApply').onclick=()=>{
 if(!presetAllowed())return
 const record=areaPresets.get($('presetSelect').value)
 if(!record)return
 const next=restoreAreas(pref,record)
 try{localStorage.setItem(key,JSON.stringify(next))}catch{presetStatus('Hareket alanı uygulanamadı.');return}
 pref=next
 // No bridge request or camera start. Drop queued input and invalidate the
 // inactive gesture session before the next tracking callback.
 bridge.clearPending();disarm(false);lastNav=-Infinity
 presetStatus('Hareket alanı uygulandı.')
}
$('defaults').onclick=()=>{clearZone=true;picker.choose('');fill(defaults)}
$('prefs').onsubmit=()=>{
 const old={...pref}
 for(const id of fields){
  const el=$(id)
  pref[id]=el.type==='checkbox'?el.checked:typeof defaults[id]==='number'?Number(el.value):el.value
 }
 $('navigation').checked=pref.navigation!==false
 pref.allDisplays=screens[pref.screen]?.combined
 rememberCamera(pref.device)
 if(clearZone||old.device!==pref.device){pref.zone=defaults.zone;delete pref.zoomZone}
 for(const update of previews)update()
 save();engine.reset();pair.reset();nav.reset();layout()
 if(tracker&&(old.zoom!==pref.zoom||old.resolution!==pref.resolution||old.pipeline!==pref.pipeline||old.device!==pref.device||old.processor!==pref.processor||(mode==='slides'&&old.body!==pref.body))){closeCamera();openCamera()}
}
// Compare the same target sequence locally. Neither path sends desktop events.
const points=[[.5,.5],[.21,.23],[.84,.73],[.16,.69],[.77,.24],[.54,.8],[.34,.27],[.87,.48]]
let hits=0,miss=0,startAt=0
function locate(el,x,y){el.style.left=(x*100)+'%';el.style.top=(y*100)+'%'}
function begin(method){
 benchmark=method;hits=miss=0;engine.reset();pair.reset();nav.reset()
 $('hits').textContent='0 / 8';$('bStart').hidden=true;$('target').hidden=false;$('virtual').hidden=true
 $('benchHint').textContent=method==='mouse'?uiText('Halkaya fareyle tıkla.'):uiText('İşaret parmağınla halkayı hedefle. Başparmağınla kıstırıp aç.')
 locate($('target'),...points[0])
}
function pick(x,y){
 if(!benchmark)return
 const w=$('field').clientWidth,h=$('field').clientHeight
 const t=points[hits]
 if(Math.hypot((x-t[0])*w,(y-t[1])*h)>23){miss++;$('benchHint').textContent=uiText('Hedef dışı tık ·')+' '+miss;return}
 if(!hits)startAt=performance.now()
 hits++;$('hits').textContent=hits+' / 8'
 if(hits===8){
  const seconds=((performance.now()-startAt)/1000).toLocaleString(lang,{maximumFractionDigits:2})
  $(benchmark+'Result').textContent=seconds+(lang==='en'?' s · ':' sn · ')+miss+(lang==='en'?' misses':' hata')
  $('target').hidden=$('virtual').hidden=true;$('bStart').hidden=false;$('bStart').textContent=uiText('8 hedef tamamlandı')
  $('benchHint').textContent=uiText('Her iki yöntemi birkaç kez dene. Süreyi ve hataları birlikte karşılaştır.')
  benchmark='';return
 }
 locate($('target'),...points[hits])
}
function practice(out){
 $('virtual').hidden=!out.visible;
 if(out.visible)locate($('virtual'),out.x,out.y)
 for(const e of out.events)if(e.type==='click')pick(e.x,e.y)
}
$('field').onclick=e=>{
 if(benchmark!=='mouse')return
 const b=$('field').getBoundingClientRect()
 pick((e.clientX-b.x)/b.width,(e.clientY-b.y)/b.height)
}
$('benchOpen').onclick=()=>{
 disarm();benchmark='';$('useHand').disabled=!ready
 $('bStart').hidden=false;$('bStart').textContent=uiText('Bir yöntem seç');$('target').hidden=$('virtual').hidden=true
 $('benchHint').textContent=ready?uiText('İlk hedef ortada.'):uiText('Elle denemek için önce ana ekrandan kamerayı aç.')
 $('hits').textContent='0 / 8';$('bench').showModal()
}
$('bench').onclose=()=>{benchmark='';engine.reset();pair.reset();nav.reset()}
$('useMouse').onclick=()=>begin('mouse')
$('useHand').onclick=()=>begin('hand')
$('extras').onchange=()=>{disarm();layout();message()}
$('navigation').onchange=()=>{
 disarm();pref.navigation=$('navigation').checked;save();layout();message()
}
function enterWorkspace(){
 disarm();message();shelf=false;indicateMode()
 if(mode!=='desktop'){
  const restart=!!tracker
  closeCamera();mode='desktop';layout();if(restart)openCamera()
 }
}
function dwellInstructions(){
 const seconds=(pref.dwellDelay/1000).toLocaleString(lang)
 $('dwellDelay').value=String(pref.dwellDelay)
 $('dwellText').textContent=lang==='en'?'Dwell click · '+seconds+' s':'Sabit tutarak tıkla · '+seconds+' sn'
 const tip=lang==='en'?'Point at the same spot for '+seconds+' seconds to click. Move away before clicking again.':'Aynı noktayı '+seconds+' saniye gösterince sol tık gider. Yeni bir tık için imleci uzaklaştır.'
 $('dwellLabel').title=tip
 return tip
}
dwellInstructions()
$('dwell').onchange=()=>{disarm();message($('dwell').checked?uiText('Sabit tıklama açık.')+' '+dwellInstructions():'')}
$('dwellDelay').onchange=()=>{
 disarm();pref.dwellDelay=dwellDelay(Number($('dwellDelay').value));save()
 const tip=dwellInstructions();message($('dwell').checked?uiText('Sabit tıklama açık.')+' '+tip:'')
}
for(const id of ['profile','trainOpen'])$(id).onclick=()=>{
 if(locked)return
 enterWorkspace();personal.reset(true);coach.open();updateTitle()
}
$('studioOpen').onclick=()=>{
 if(locked)return
 if(mode==='slides'&&tracker)closeCamera()
 disarm();message();studio.open(!!tracker);indicateMode()
}
for(const d of [$('coach'),$('studio')])d.addEventListener('close',()=>{personal.reset(true);if(shelf&&tracker)closeCamera();else disarm();indicateMode();$('hold').hidden=true})
// Finish the training reset before starting desktop control. A failed profile never becomes active by using this shortcut.
$('useDesktop').onclick=()=>{
 if(!$('coach').open||locked||!ready||mode!=='desktop')return
 $('coach').addEventListener('close',()=>{
    if(ready&&!locked&&mode==='desktop'&&!document.querySelector('dialog[open]'))$('activate').click()
 },{once:true})
 $('coach').close()
}
host?.addEventListener('message',e=>{
 if(e.data==='scene-hide'&&theatre.active()){theatre.pause(false);return}
 if(e.data==='pause'){if(theatre.active()){theatre.pause();return}disarm();coach.pause();studio.pause()}
 if(e.data==='camera-off'){if(theatre.active()){theatre.cameraOff();return}closeCamera();message('Kamera bildirim alanından kapatıldı.')}
 if(e.data==='prepare'){
  if(locked||!ready||document.querySelector('dialog[open]')||cal){post('open');return}
  if(!arming&&!live&&!shelf)awaitHand()
 }
})
mind=installMind({personal,disarm,notify:text=>{if(theatre.active())theatre.notify(text)}})
$('mindOpen').addEventListener('click',updateTitle)
$('mind').addEventListener('close',updateTitle)
layout()
bridge.start()

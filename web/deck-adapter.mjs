// Each factory is converted to source and runs inside the isolated presentation,
// in the same lexical scope as the deck's original camera. Never in the panel.
import {TargetHold} from './scene-hands.mjs'

function moduleCamera(){
 const modal=()=>$('pop').open
 return {
  read:()=>({page:cur+1,total:modules.length,zoom,playing:labNo?!!live?.run:running,
            tags:showMarks,modal:modal(),native:true}),
  canvas:()=>canvas,
  focus:()=> $('stage').classList.contains('large'),
  toggleView(){ $('stage').classList.toggle('large');dirty=true },
  hit(x,y){const r=canvas.getBoundingClientRect();inspect(x-r.left,y-r.top)},
  apply(e){
   if(modal()){
    if(e.type==='prev'||e.type==='dismiss')$('pop').close()
    return
   }
   switch(e.type){
    case 'next': if(labNo)$('nextLab').click();else forward();break
    case 'prev': if(labNo)backToLesson();else if(cur>0)jump(cur-1);break
    case 'play': $(labNo?'livePlay':'play').click();break
    case 'reset': home();break
    case 'tags': $('marks').click();break
    case 'transform':
     cancelFollow();turn(false)
     yaw+=e.yaw;tilt+=e.pitch;zoom=clamp(zoom*e.scale,.46,3.5);dirty=true
     break
   }
  }
 }
}

function timelineCamera(){
 const modal=()=>!!document.getElementById('popup')?.open
 return {
  read:()=>({page:Ie+1,total:10,zoom:yr,playing:_i,tags:!vr.hidden,
    modal:modal(),native:true,basic:!sn}),
  canvas:()=>document.getElementById('world'),
  focus:()=> document.getElementById('view').classList.contains('ep-isolate'),
  toggleView(){
   document.getElementById('view').classList.toggle('ep-isolate')
   window.dispatchEvent(new Event('resize'))
  },
  apply(e){
   if(modal()){
    if(e.type==='prev'||e.type==='dismiss')document.getElementById('popup').close()
    return
   }
   switch(e.type){
    case 'next': Yn(Ie+1,false);break
    case 'prev': if(Ie>0)Yn(Ie-1,false);break
    case 'play': Gu();break
    case 'reset': Rs('home');break
    case 'tags': document.querySelector('[data-tool=tags]')?.click();break
    case 'transform':
      if(!sn)break
      to+=e.yaw;Sr=Math.max(-1.36,Math.min(1.36,Sr+e.pitch))
      if(e.scale!==1)Rs(e.scale);else Ds()
      break
   }
  }
 }
}

// Best effort for other self-contained HTML decks. The adapter never generates
// system input. It uses controls, keys and events inside this one frame only.
function genericCamera(){
 const select=q=>document.querySelector(q)
 const selectors={
  next:'#next, #nextBtn, [data-action="next"], .navigate-right, button[aria-label*="Next" i]',
  prev:'#prev, #prevBtn, [data-action="prev"], .navigate-left, button[aria-label*="Prev" i]',
  play:'#play, #playPause, [data-action="play"]',
  reset:'#resetCam, #resetView, #reset, [data-tool="home"], [data-action="reset"]',
  tags:'#marks:is(button), [data-tool="tags"], [data-action="labels"]'
 }
 const key=(k,code)=>['keydown','keyup'].forEach(type=>document.dispatchEvent(
  new KeyboardEvent(type,{key:k,code:code||k,bubbles:true,cancelable:true})))
 const find=()=>[...document.querySelectorAll('canvas')].filter(c=>c.clientWidth&&c.clientHeight&&getComputedStyle(c).pointerEvents!=='none')
  .sort((a,b)=>b.clientWidth*b.clientHeight-a.clientWidth*a.clientHeight)[0]
 let scale=1,playing=false
 return {
  read:()=>({zoom:scale,playing,native:false,modal:!!select('dialog[open]')}),
  canvas:find,
  apply(e){
   const modal=select('dialog[open]')
   if(modal){if(['prev','dismiss'].includes(e.type))modal.close();return}
   const c=find(),b=selectors[e.type]?select(selectors[e.type]):null
   if(e.type==='play')playing=!playing
   if(e.type==='reset')scale=1
   if(b&&!b.disabled){b.click();return}
   if(e.type!=='transform'){
    if(e.type==='next')key('ArrowRight')
    if(e.type==='prev')key('ArrowLeft')
    if(e.type==='reset')key('r','KeyR')
    if(e.type==='play')key(' ','Space')
    if(e.type==='tags')key('t','KeyT')
    return
   }
   if(!c)return
   const r=c.getBoundingClientRect(),x=r.left+r.width*.5,y=r.top+r.height*.5
   if(e.scale!==1){
    scale=Math.min(12,Math.max(.1,scale*e.scale))
    c.dispatchEvent(new WheelEvent('wheel',{clientX:x,clientY:y,bubbles:true,cancelable:true,deltaY:-1000*Math.log(e.scale)}))
   }
   if(e.yaw||e.pitch){
    const pointerId=87031
    const fire=(name,dx,dy,buttons)=>c.dispatchEvent(new PointerEvent('pointer'+name,{
     pointerType:'mouse',pointerId,isPrimary:true,button:0,buttons,clientX:x+dx,clientY:y+dy,
     bubbles:true,cancelable:true}))
    // Only this synthetic pointer is exempt from native pointer capture.
    const undo=[]
    for(const name of ['setPointerCapture','releasePointerCapture']){
     const f=c[name],own=Object.hasOwn(c,name)
     c[name]=function(id){if(id!==pointerId)return f.call(this,id)}
     undo.push(()=>{if(own)c[name]=f;else delete c[name]})
    }
    try{
     fire('down',0,0,1);fire('move',e.yaw*110,e.pitch*110,1);fire('up',e.yaw*110,e.pitch*110,0)
    }finally{for(const restore of undo)restore()}
   }
  }
 }
}

function connectDeck(createCamera,Hold){
 const camera=createCamera(),origin=location.origin
 const send=data=>parent.postMessage(data,origin)
 const hold=new Hold()
 const keys={ArrowRight:'next',ArrowLeft:'prev',' ':'play',r:'reset',t:'tags'}
 const css=document.createElement('style')
 css.textContent='#view.ep-isolate{position:fixed!important;inset:0!important;width:100vw!important;height:100dvh!important;z-index:100!important;border-radius:0!important;border:0!important}html:has(#view.ep-isolate),html:has(#stage.large){overflow:hidden!important}'
 document.head.append(css)
 function scrollTarget(){
  const pop=document.querySelector('dialog[open]')
  if(pop)return pop
  if(camera.focus?.())return null
  const doc=document.scrollingElement
  if(doc&&doc.scrollHeight>doc.clientHeight+12)return doc
  return document.getElementById('scroller')
 }
 let last='',lastMarker,markedKey=0,grace=0,rotation=null
 function report(force=false){
  const s=camera.read(),scroll=scrollTarget()
  const state={type:'ep-state',...s,focus:!!camera.focus?.(),canFocus:!!camera.toggleView,
   canUp:!!scroll&&scroll.scrollTop>3,
   canDown:!!scroll&&scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight>3}
  const encoded=JSON.stringify(state)
  if(force||encoded!==last){last=encoded;send(state)}
 }
 function over(x,y){
  const el=document.elementFromPoint(x,y)
  if(!el)return null
  const b=el.closest('button,summary,input[type="range"],input[type="checkbox"]')
  if(b&&!b.matches(':disabled,[disabled],[aria-disabled="true"],[formaction]')&&
    !b.closest('[inert],a[href],form')&&!b.form&&b.id!=='fullscreen'&&b.id!=='voice')return b
  if(camera.hit&&el===camera.canvas())return el
  return null
 }
 function point(e){
  const x=e.x*innerWidth,y=e.y*innerHeight
  const marker=e.select?over(x,y):null
  const surface=camera.canvas()
  if(e.rotate&&surface&&document.elementFromPoint(x,y)===surface&&!document.querySelector('dialog[open]')){
   const previous=rotation
   rotation={x:e.x,y:e.y,t:e.t}
   if(previous&&e.t>previous.t&&e.t-previous.t<200&&performance.now()>grace){
    const dx=e.x-previous.x,dy=e.y-previous.y
    if(Math.hypot(dx,dy)<.18){
     const delta=(v,d)=>Math.sign(v)*Math.max(0,Math.abs(v)-d)
     const mx=delta(dx,.003),my=delta(dy,.005)
     rotation.x=previous.x+mx;rotation.y=previous.y+my
     if(mx||my)camera.apply({type:'transform',yaw:mx*4.9,pitch:my*3.55,scale:1})
    }
   }
   hold.reset();lastMarker=null
   send({type:'ep-hover',t:e.t,progress:0,label:'İşaretle döndür · Bırakmak için parmağını indir'})
   return
  }
  rotation=null
  if(marker!==lastMarker){markedKey++;lastMarker=marker}
  const r=e.type==='press'?{click:true}:hold.step(marker?markedKey:null,e.x,e.y,e.t)
  const name=marker?.tagName==='CANVAS'?'İncele':
    marker?.getAttribute('aria-label')||marker?.title||marker?.textContent?.trim().slice(0,40)||''
  if(e.type!=='press')send({type:'ep-hover',t:e.t,progress:r.progress,click:r.click,label:name.slice(0,54)})
  if(r.click&&marker){
   if(marker.tagName==='CANVAS')camera.hit(x,y)
   else if(marker.type==='range'){
    const box=marker.getBoundingClientRect(),min=+(marker.min||0),max=+(marker.max||100)
    marker.value=min+(max-min)*Math.min(1,Math.max(0,(x-box.left)/box.width))
    for(const name of ['input','change'])marker.dispatchEvent(new Event(name,{bubbles:true}))
   }else marker.click()
   report()
  }
 }
 window.addEventListener('message',event=>{
  if(event.source!==parent||event.origin!==origin||event.data?.type!=='ep-input')return
  const e=event.data.command
  if(!e||typeof e.type!=='string')return
  if(e.type!=='point')rotation=null
  if(e.type==='status'){report(true);return}
  if(e.type==='press'){
   hold.reset()
   if([e.x,e.y].every(v=>Number.isFinite(v)&&v>=0&&v<=1))point({type:'press',select:true,x:e.x,y:e.y})
   return
  }
  if(e.type==='scroll'){
   if(Number.isInteger(e.delta)&&Math.abs(e.delta)<=3){
    const target=scrollTarget()
    if(target)target.scrollBy({top:-e.delta*target.clientHeight*.13})
   }
   hold.reset();return
  }
  if(e.type==='scrollUp'||e.type==='scrollDown'){
   const scroll=scrollTarget()
   if(scroll)scroll.scrollBy({top:(e.type==='scrollUp'?-1:1)*scroll.clientHeight*.69,behavior:'smooth'})
   hold.reset();return
  }
  if(e.type==='focus'){
   if(!document.querySelector('dialog[open]'))camera.toggleView?.()
   hold.reset();report();return
  }
  if(e.type==='clear'){hold.reset();return}
  if(e.type==='point'){if([e.x,e.y,e.t].every(Number.isFinite))point(e);return}
  hold.reset()
  if(e.type==='transform'){
   if(![e.yaw,e.pitch,e.scale].every(Number.isFinite)||e.scale<.5||e.scale>2||Math.abs(e.yaw)>1||Math.abs(e.pitch)>1)return
   if(performance.now()<grace)return
  }
  if(!['next','prev','play','tags','transform','reset','dismiss'].includes(e.type))return
  camera.apply(e);report()
 })
 document.addEventListener('pointerdown',()=>{grace=performance.now()+450;hold.reset()},true)
 document.addEventListener('click',e=>{
  if(camera.toggleView&&e.target.closest('#expand')){
   e.preventDefault();e.stopImmediatePropagation();camera.toggleView();report();return
  }
  if(e.target.closest('#fullscreen')){
   e.preventDefault();e.stopImmediatePropagation();send({type:'ep-full'})
  }
  requestAnimationFrame(()=>report())
 },true)
 window.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.altKey||e.metaKey||e.shiftKey||e.repeat)return
  const edit=e.target?.closest?.('input,select,textarea,[contenteditable=true]')
  if(['F8','F10'].includes(e.key)){
   e.preventDefault();e.stopImmediatePropagation()
   send({type:'ep-stop',key:e.key});return
  }
  if(edit||document.querySelector('dialog[open]'))return
  if(e.key==='Escape'&&camera.focus?.()){
   e.preventDefault();e.stopImmediatePropagation();camera.toggleView();report();return
  }
  if(e.key==='f'){e.preventDefault();e.stopImmediatePropagation();send({type:'ep-full'});return}
  if(!camera.read().native||!Object.hasOwn(keys,e.key)||e.key===' '&&e.target?.closest?.('button'))return
  e.preventDefault();e.stopImmediatePropagation();camera.apply({type:keys[e.key]});report()
 },true)
 setInterval(()=>report(),280)
 report(true)
}

// Never change the uploaded HTML on disk. Insert the adapter only into
// the in-memory copy. Unknown decks can opt into the generic control path.
export function attachDeck(html,id){
 const make=factory=>'\n;('+connectDeck.toString()+')('+factory.toString()+', (function(){const clip=x=>Math.min(1,Math.max(0,x));return '+TargetHold.toString()+'})());\n'
 // A shelf slot is independent of the deck's camera API.
 if(!['deck-1','deck-2','file'].includes(id))throw Error('Bilinmeyen sunum.')
 const timelineHook='location.hash==="#render"&&(window.preview=i=>{Yn(i,!1,!0),frameAt(2.6)});'
 if(html.includes(timelineHook)){
  return html.replace(timelineHook,()=>timelineHook+make(timelineCamera))
 }
 if(html.includes('function resetFollow()')&&/boot\(\);\s*<\/script>/i.test(html)){
  return html.replace(/boot\(\);\s*<\/script>/i,()=>'boot();'+make(moduleCamera)+'</script>')
 }
 if(id!=='file')throw Error('Sunumun kamera bağlantısı bulunamadı.')
 const adapter='<script>'+make(genericCamera)+'</script>'
 return /<\/body\s*>/i.test(html)?html.replace(/<\/body\s*>/i,()=>adapter+'</body>'):html+adapter
}

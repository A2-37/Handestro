// Explicit opt-in. Only the selected single-file presentation is sent to
// the isolated, opaque-origin child. The control token and video stay here.
import {attachDeck} from './deck-adapter.mjs'
export async function interactive(file,mount,{signal,onChange,onStop}){
 if(file.size>48*1024*1024)throw Error('fileTooLarge')
 if(!/\.html?$/i.test(file.name))throw Error('unsupportedDocument')
 let html=attachDeck(await file.text(),'file')
 signal.throwIfAborted()
 return new Promise((resolve,reject)=>{
  const frame=document.createElement('iframe')
  frame.setAttribute('sandbox','allow-scripts')
  frame.setAttribute('allow',"camera 'none'; microphone 'none'; geolocation 'none'; fullscreen 'none'")
  frame.title=file.name
  frame.src='/frame.html'
  frame.style.cssText='width:100%;height:100%;border:0;display:block;background:white'
  let sent=false,ready=false,closed=false,zoom=100,page=0,total=0,native=false
  const timer=setTimeout(()=>finish(Error('invalidDocument')),12000)
  function finish(error){
   if(closed)return
   closed=true;clearTimeout(timer)
   signal.removeEventListener('abort',abort)
   window.removeEventListener('message',receive)
   frame.remove()
   if(!ready)reject(error||new DOMException('Closed','AbortError'))
  }
  const abort=()=>finish()
  const send=(type,options={})=>{if(ready&&!closed)frame.contentWindow.postMessage({type:'ep-input',command:{type,...options}},'*')}
  const api={
   get page(){return page}, get total(){return total},get zoomLevel(){return zoom},
   next:()=>send('next'),previous:()=>send('prev'),play:()=>send('play'),
   home:()=>send('reset'),end:()=>{},destroy:abort,
   press:({x,y})=>send('press',{x,y}),
   rotate:({yaw,pitch})=>send('transform',{yaw,pitch,scale:1}),
   scroll:delta=>send('scroll',{delta}),
   resetZoom(){ if(native)send('reset');else{zoom=100;size()} },
   zoom(step){
    if(native)send('transform',{yaw:0,pitch:0,scale:step>0?1.1:1/1.1})
    else {zoom=Math.max(50,Math.min(300,zoom+10*step));size()}
   }
  }
  function size(){frame.style.zoom=String(zoom/100);frame.style.width=frame.style.height=(10000/zoom)+'%';onChange(api)}
  function receive(e){
   if(closed||e.source!==frame.contentWindow||e.origin!=='null')return
   const m=e.data
   if(m?.type==='ep-ready'&&!sent){
    sent=true;frame.contentWindow.postMessage({type:'ep-load',html},'*');html=''
   }else if(sent&&m?.type==='ep-state'){
    native=m.native===true
    const known=Number.isInteger(m.page)&&Number.isInteger(m.total)&&m.page>0&&m.total>=m.page&&m.total<1e6
    page=known?m.page:0;total=known?m.total:0
    if(native&&Number.isFinite(m.zoom)&&m.zoom>0&&m.zoom<20)zoom=Math.round(m.zoom*100)
    if(!ready){ready=true;clearTimeout(timer);resolve(api)}
    onChange(api)
   }else if(m?.type==='ep-stop')onStop()
  }
  window.addEventListener('message',receive)
  signal.addEventListener('abort',abort,{once:true})
  mount.replaceChildren(frame)
 })
}

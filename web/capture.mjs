// One inference permit and one replaceable pending frame. Reading never waits
// for resizing, UI work or a model result. Only the chosen frame is converted.
// Crop on the original source, before the usual inference resolution cap.
// This is a fixed field of view. Nothing follows the user's hand implicitly.
export function cropArgs(w,h,cap,zoom=false){
 const width=Math.min(w,cap),height=Math.round(h*width/w)
 if(!zoom)return [w>cap?{resizeWidth:width,resizeHeight:height,resizeQuality:'low'}:{}]
 const sw=Math.max(1,Math.floor(w/2)),sh=Math.max(1,Math.floor(h/2))
 return [Math.floor((w-sw)/2),Math.floor((h-sh)/2),sw,sh,
    {resizeWidth:width,resizeHeight:height,resizeQuality:'medium'}]
}
export class LatestCapture {
 constructor(deliver,fail,origin=performance.timeOrigin,loader=()=>import('./opencv.mjs').then(m=>m.createOpenCV())){
  this.loader=loader;this.slowCV=0
  this.deliver=deliver;this.fail=fail;this.offset=performance.timeOrigin-origin
  this.last=-Infinity
 }
 // Initialisation runs once, in parallel with acquisition and MediaPipe startup.
 // The reader still replaces its pending frame during module load. Never send a
 // frame chosen before OpenCV was ready, or reuse it on later permits.
 prepare(hybrid){
  if(!hybrid||this.loading||this.cv||this.disabled||this.closed)return
  this.loading=true
  const finish=(cv,reason)=>{
   if(!this.loading||this.closed){cv?.close();return}
   clearTimeout(this.deadline)
   this.loading=false;this.cv=cv;this.disabled=reason
   this.flush()
  }
  this.deadline=setTimeout(()=>finish(null,'timeout'),6000)
  Promise.resolve().then(()=>this.loader()).then(cv=>finish(cv,null),()=>finish(null,'init'))
 }
 disable(reason){
  this.disabled=reason
  try{this.cv?.close()}catch{}
  this.cv=null
 }
 async read(stream){
  try{
   const reader=this.reader=stream.getReader()
   while(!this.closed){
    const {value,done}=await reader.read()
    if(done){if(!this.closed)this.fail();return}
    this.offer(value)
   }
  }catch{if(!this.closed)this.fail()}
 }
 now(){return performance.now()+this.offset}
 offer(frame){
  if(this.closed){frame.close?.();return}
  this.latest?.frame.close?.()
  this.latest={frame,ts:this.now()}
  this.flush()
 }
 request(permit){
  if(this.closed)return
  this.permit=permit
  this.prepare(permit.hybrid)
  this.flush()
 }
 async flush(){
  if(this.loading||!this.permit||!this.latest||this.converting||this.closed)return
  const {frame,ts}=this.latest
  this.latest=null
  // Do not replay the last frame after the track stalls. The model may use
  // ts + 1 internally for a second pass, so preserve monotonic timestamps.
  if(ts-this.last<=2 || this.now()-ts>140){frame.close?.();return}
  this.last=ts
  const {id,cap,zoom,hybrid}=this.permit
  this.permit=null;this.converting=true
  let bitmap
  try{
   const w=frame.displayWidth||frame.videoWidth,h=frame.displayHeight||frame.videoHeight
   const start=performance.now()
   if(hybrid&&this.cv){
    try{
     bitmap=this.cv.process(frame,cap,zoom)
     if(!bitmap)throw Error()
     this.slowCV=performance.now()-start>95?this.slowCV+1:0
     if(this.slowCV>=3){bitmap.close();bitmap=null;this.disable('slow')}
    }catch{this.disable('process')}
   }
   const processed=!!bitmap
   if(!processed)bitmap=await createImageBitmap(frame,...cropArgs(w,h,cap,zoom))
   const pipeline={
    requested:hybrid?'hybrid':'standard',active:processed?'opencv':hybrid?'fallback':'standard',
    version:processed?this.cv.version:null,ms:Math.round((performance.now()-start)*10)/10,
    reason:hybrid?this.disabled||null:null
   }
   if(this.closed||this.permit){bitmap.close();return}
   this.deliver({id,ts,bitmap,pipeline})
  }catch{
   bitmap?.close()
   if(!this.closed)this.fail()
  }finally{
   frame.close?.()
   this.converting=false
   this.flush()
  }
 }
 stop(){
  this.closed=true
  clearTimeout(this.deadline);this.loading=false;this.disable('closed')
  this.reader?.cancel().catch(()=>{})
  this.latest?.frame.close?.()
  this.latest=this.permit=null
 }
}

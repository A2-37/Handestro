// Times use the page's monotonic clock. The first measurable point is a
// frame read. Neither sensor exposure nor the physical display is timed.
const percentile=(a,p)=>{
 if(!a.length)return null
 a.sort((x,y)=>x-y)
 return Math.round(a[Math.ceil(a.length*p)-1])
}
export class FrameStats{
 constructor(){this.reset()}
 reset(){this.recent=[];this.at=-Infinity;this.current=null}
 add(frame,now){
  const age=now-frame.ts
  if(!Number.isFinite(now)||!Number.isFinite(age)||age<0)return this.current
  if(now<this.recent.at(-1)?.now)this.reset()
  if(now===this.recent.at(-1)?.now)return this.current
  this.recent.push({now,age,model:frame.ms})
  while(this.recent.length>1&&(this.recent[0].now<now-1600||this.recent.length>160))this.recent.shift()
  if(now-this.at<250)return this.current
  this.at=now
  const n=this.recent.length,span=now-this.recent[0].now
  const fps=span>=500?Math.round((n-1)*1000/span):null
  const modelMs=percentile(this.recent.map(x=>x.model).filter(ms=>Number.isFinite(ms)&&ms>=0),.5)
  const ages=this.recent.map(x=>x.age)
  return this.current={fps,modelMs,resultMs:percentile(ages,.5),p95Ms:percentile(ages,.95)}
 }
}
export function telemetry(s,language='tr'){
 if(language==='en')return s?(s.fps??'–')+' FPS  ·  Result '+s.resultMs+' ms  ·  Model '+(s.modelMs??'–')+' ms':'Measuring…'
 return s?(s.fps??'–')+' FPS  ·  Sonuç '+s.resultMs+' ms  ·  Model '+(s.modelMs??'–')+' ms':'Ölçülüyor…'
}

// Timing summaries for accepted hand samples only. No raw frames or poses
// leave memory. Missing samples reduce the valid-sample rate automatically.
export function clipStats(samples){
 const elapsed=samples.at(-1)?.at-samples[0]?.at
 const validFps=elapsed>0?Math.round((samples.length-1)*10000/elapsed)/10:null
 const ages=samples.map(s=>s.age).filter(v=>Number.isFinite(v)&&v>=0)
 const model=samples.map(s=>s.model).filter(v=>Number.isFinite(v)&&v>=0)
 return {validFps,resultMedianMs:percentile(ages,.5),resultP95Ms:percentile(ages,.95),modelMedianMs:percentile(model,.5)}
}

import test from 'node:test'
import assert from 'node:assert/strict'
import {LatestCapture,cropArgs} from '../web/capture.mjs'
import {cameraPlan,pipelineName,describePipeline} from '../web/camera-plan.mjs'
import {previewCrop} from '../web/framing.mjs'
import {Tracker} from '../web/tracking.mjs'

test('Resolution settings are paired across CV and baseline. Explicit camera ID is retained',()=>{
 for(const [resolution,requested,cap] of [['classic',800,800],['hd',1280,1280],['full',1920,1280]]){
  const standard=cameraPlan({resolution,device:'chosen',pipeline:'standard'})
  assert.equal(standard.cam.width.ideal,requested)
  assert.equal(standard.cam.height.ideal,requested*9/16)
  assert.equal(standard.maxCap,cap)
  assert.deepEqual(standard.cam.deviceId,{exact:'chosen'})
  assert.deepEqual({...standard,pipeline:'hybrid'},cameraPlan({resolution,device:'chosen',pipeline:'hybrid'}))
 }
 assert.equal(cameraPlan().pipeline,'hybrid')
 assert.equal(cameraPlan().cam.width.ideal,1280)
 assert.equal(cameraPlan({resolution:'classic',zoom:true}).cam.width.ideal,1280)
 assert.equal(cameraPlan({resolution:'classic'},true).maxCap,1280)
 assert.equal(cameraPlan({resolution:'bad'}).resolution,'hd')
})

test('2× geometry in the standard fallback matches the mirrored camera, including letterboxing',()=>{
 assert.deepEqual(cropArgs(1280,720,1280,true),[320,180,640,360,{resizeWidth:1280,resizeHeight:720,resizeQuality:'medium'}])
 assert.deepEqual(cropArgs(1280,720,1280,false),[{}])
 assert.deepEqual(previewCrop(800,600,1280,720,true),{transform:'scale(-2,2)',clipPath:'inset(187.5px 200px)'})
 assert.deepEqual(previewCrop(800,600,1280,720,false),{transform:'',clipPath:''})
})

const frame=id=>({displayWidth:1280,displayHeight:720,id,closed:0,close(){this.closed++}})
const tick=()=>new Promise(resolve=>setImmediate(resolve))
function rig(t,loader){
 const packets=[],errors=[],conversions=[]
 const backup=globalThis.createImageBitmap
 globalThis.createImageBitmap=async(f,...args)=>{conversions.push(args);return frame(f.id)}
 const c=new LatestCapture(d=>packets.push(d),()=>errors.push(1),performance.timeOrigin,loader)
 t.after(()=>{c.stop();if(backup)globalThis.createImageBitmap=backup;else delete globalThis.createImageBitmap})
 let now=0
 c.now=()=>now
 function offer(id){now+=40;const f=frame(id);c.offer(f);return f}
 const request=(id,hybrid=true)=>c.request({id,hybrid,cap:1280,zoom:true})
 return {packets,errors,conversions,c,offer,request}
}
test('Only the newest frame after OpenCV loading receives the pending inference permit',async t=>{
 const wait=Promise.withResolvers(),calls=[]
 const {packets,errors,conversions,c,offer,request}=rig(t,()=>wait.promise)
 request(1);const a=offer(1),b=offer(2)
 assert.equal(a.closed,1);assert.equal(b.closed,0);assert.equal(packets.length,0)
 wait.resolve({process(f,cap,z){calls.push([f.id,cap,z]);return frame(f.id)},version:'4.12.0',close(){calls.push('closed')}})
 await tick()
 assert.deepEqual(calls,[[2,1280,true]])
 assert.equal(b.closed,1);assert.equal(packets[0].pipeline.active,'opencv');assert.equal(packets[0].pipeline.version,'4.12.0')
 assert.deepEqual([conversions,errors],[[],[]])
 c.stop();assert.equal(calls[1],'closed')
})
test('Stop while loading cannot replay a frame or retain the late CV processor',async t=>{
 let closes=0
 const wait=Promise.withResolvers(),{c,offer,request,packets}=rig(t,()=>wait.promise)
 request(1);const f=offer(1);c.stop()
 wait.resolve({close(){closes++}});await tick()
 assert.equal(closes,1);assert.equal(f.closed,1);assert.equal(packets.length,0)
})
for(const reason of ['init','process','standard']){
 test('Standard conversion is observable, preserves crop, and does not loop on '+reason,async t=>{
  let calls=0
  const {packets,errors,conversions,offer,request}=rig(t,async()=>{
   calls++
   if(reason==='init')throw Error()
   return {process(){throw Error()},close(){}}
  })
  const standard=reason==='standard'
  for(let i=1;i<=2;i++){
   request(i,!standard);const f=offer(i);await tick()
   assert.equal(f.closed,1)
   const p=packets.at(-1).pipeline
   assert.equal(p.active,standard?'standard':'fallback')
   assert.equal(p.reason,standard?null:reason)
   assert.equal(p.version,null)
   assert.deepEqual(conversions.at(-1),cropArgs(1280,720,1280,true))
   assert.ok(describePipeline({w:1280,h:720,pipeline:p}).includes('MediaPipe'))
   assert.ok(pipelineName(p).includes(standard?'Standart':'Yedek'))
  }
  assert.equal(calls,standard?0:1);assert.deepEqual(errors,[])
 })
}
test('Preprocessing metadata is tied to one accepted inference result per grant',t=>{
 const w=globalThis.Worker,l=globalThis.location
 globalThis.Worker=class{postMessage(){} terminate(){}}
 globalThis.location={origin:'http://127.0.0.1'}
 t.after(()=>{if(w)globalThis.Worker=w;else delete globalThis.Worker;if(l)globalThis.location=l;else delete globalThis.location})
 const received=[],permits=[]
 const tr=Object.assign(new Tracker(r=>received.push(r)),{source:{request:p=>permits.push(p)},hybrid:true,zoom:true,cap:1280})
 tr.setup()
 tr.worker.onmessage({data:{type:'ready',body:false}})
 const now=performance.now(),meta={requested:'hybrid',active:'opencv',version:'4.12.0',ms:2.5}
 tr.forward({id:permits[0].id,ts:now,bitmap:frame(1),pipeline:meta})
 tr.forward({id:permits[0].id,ts:now+1,bitmap:frame(2),pipeline:{active:'fallback'}})
 tr.worker.onmessage({data:{type:'result',ts:now}})
 assert.deepEqual(received[0].pipeline,meta)
 assert.equal(permits[1].hybrid,true);assert.equal(permits[1].zoom,true)
 tr.stop()
})

test('An unusably slow GPU gets one CPU retry only after four consecutive late frames',t=>{
 const w=globalThis.Worker,l=globalThis.location
 globalThis.Worker=class{postMessage(data){this.last=data} terminate(){this.terminated=true}}
 globalThis.location={origin:'http://127.0.0.1'}
 t.after(()=>{if(w)globalThis.Worker=w;else delete globalThis.Worker;if(l)globalThis.location=l;else delete globalThis.location})
 const messages=[]
 const tr=Object.assign(new Tracker(()=>{},assert.fail,m=>messages.push(m)),{cpu:false})
 tr.setup()
 const gpu=tr.worker
 const result=(worker,ms)=>worker.onmessage({data:{type:'result',ts:performance.now()-ms,ms}})
 gpu.onmessage({data:{type:'ready',delegate:'GPU'}})
 for(const ms of [440,320,366,24,370,340,500])result(gpu,ms)
 assert.equal(tr.worker,gpu)
 result(gpu,350)
 assert.equal(messages.length,1);assert.ok(gpu.terminated)
 assert.ok(tr.worker.last.cpu)
 const cpu=tr.worker
 cpu.onmessage({data:{type:'ready',delegate:'CPU'}})
 for(let i=0;i<10;i++)result(cpu,300)
 assert.equal(tr.worker,cpu);assert.equal(messages.length,1)
 tr.stop()
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {LatestCapture} from '../web/capture.mjs'
import {Tracker} from '../web/tracking.mjs'

const frame=id=>({id,displayWidth:800,displayHeight:450,closed:0,close(){this.closed++}})
function fake(t,convert){
 const prev=globalThis.createImageBitmap
 t.after(()=>{if(prev)globalThis.createImageBitmap=prev;else delete globalThis.createImageBitmap})
 globalThis.createImageBitmap=convert??(async f=>frame(f.id))
 const packets=[],errors=[]
 const capture=new LatestCapture(d=>packets.push(d),()=>errors.push(true))
 let clock=0
 capture.now=()=>clock
 const offer=(f,ts)=>{clock=ts;capture.offer(f)}
 return {packets,errors,capture,offer}
}

test('Capture replaces queued frames while inference is busy and resizes only the newest',async t=>{
 const requests=[]
 const {capture,offer,packets,errors}=fake(t,async(f,options)=>{
  requests.push([f.id,options]);return frame(f.id)
 })
 const frames=Array.from({length:25},(_,i)=>frame(i))
 capture.request({id:1,cap:800})
 frames.forEach((f,i)=>offer(f,i*40))
 await Promise.resolve()
 assert.deepEqual(packets.map(d=>d.bitmap.id),[0])
 assert.ok(frames.slice(0,-1).every(f=>f.closed===1))
 assert.equal(frames.at(-1).closed,0)
 capture.request({id:2,cap:640})
 await Promise.resolve()
 assert.deepEqual(packets.map(d=>[d.id,d.ts,d.bitmap.id]),[[1,0,0],[2,960,24]])
 assert.deepEqual(requests,[[0,{}],[24,{resizeWidth:640,resizeHeight:360,resizeQuality:'low'}]])
 assert.equal(frames.at(-1).closed,1)
 assert.deepEqual(errors,[])
})

test('Capture rejects expired and duplicate timestamps without spending the next permit',async t=>{
 const {capture,offer,packets}=fake(t)
 const stale=frame(1),dup=frame(3)
 offer(stale,40)
 const now=capture.now;capture.now=()=>440
 capture.request({id:1,cap:800})
 assert.equal(stale.closed,1)
 capture.now=now
 offer(frame(2),480)
 await Promise.resolve()
 capture.request({id:2,cap:800})
 offer(dup,480);offer(frame(4),520)
 await Promise.resolve()
 assert.equal(dup.closed,1)
 assert.deepEqual(packets.map(p=>p.bitmap.id),[2,4])
})

test('Stopping closes the queued frame, incoming frame and any asynchronous bitmap',async t=>{
 const {resolve,promise}=Promise.withResolvers()
 const {capture,offer,packets,errors}=fake(t,()=>promise)
 const f=frame(1),pending=frame(2),late=frame(3),bitmap=frame(4)
 capture.request({id:1,cap:800})
 offer(f,10);offer(pending,50)
 capture.stop();offer(late,90)
 resolve(bitmap)
 await promise
 assert.ok([f,pending,late,bitmap].every(f=>f.closed===1))
 assert.deepEqual(packets,[])
 assert.deepEqual(errors,[])
})

test('A replacement permit discards a conversion started before a restart',async t=>{
 const {capture,offer,packets}=fake(t)
 capture.request({id:1,cap:800})
 offer(frame(1),40);offer(frame(2),80)
 capture.request({id:2,cap:800})
 await Promise.resolve();await Promise.resolve()
 assert.deepEqual(packets.map(p=>[p.id,p.bitmap.id]),[[2,2]])
})

test('Read times are translated to the window clock, and cancellation is silent',async()=>{
 const errors=[]
 const capture=new LatestCapture(()=>{},()=>errors.push(true),performance.timeOrigin-500)
 const lower=performance.now()+500,stamp=capture.now()
 assert.ok(lower<=stamp&&stamp<=performance.now()+500)
 let cancelled=false
 const stream=new ReadableStream({cancel(){cancelled=true}})
 const pump=capture.read(stream)
 capture.stop()
 await pump
 assert.ok(cancelled)
 assert.deepEqual(errors,[])
})

test('A failed bitmap conversion releases the input and reports the source error',async t=>{
 const {capture,offer,errors,packets}=fake(t,async()=>{throw Error('convert')})
 const f=frame(1)
 capture.request({id:1,cap:800})
 offer(f,40)
 await Promise.resolve()
 assert.equal(f.closed,1)
 assert.deepEqual(errors,[true])
 assert.deepEqual(packets,[])
})

test('Tracker ignores delayed packets and never starts two model inferences at once',()=>{
 const tracker=new Tracker(),out=[],permits=[]
 Object.assign(tracker,{ready:true,lastSent:-Infinity,cap:800,source:{request:p=>permits.push(p)},
  worker:{postMessage:d=>out.push(d)}})
 tracker.requestFrame()
 const packet=(n,ts=performance.now())=>{
  const bitmap=frame(n)
  tracker.forward({id:n,ts,bitmap})
  return bitmap
 }
 assert.equal(packet(1,performance.now()-300).closed,1)
 assert.equal(packet(1).closed,1)
 assert.equal(packet(2).closed,0)
 assert.equal(packet(2).closed,1)
 tracker.requestFrame()
 assert.deepEqual(permits.map(p=>p.id),[1,2])
 assert.deepEqual(out.map(d=>d.bitmap.id),[2])
})

function trackerFixture(t){
 t.mock.timers.enable({apis:['setTimeout','setInterval']})
 const workers=[],streams=[],sent=[],errors=[]
 class WorkerStub{
  constructor(){this.messages=[];this.terminated=0;workers.push(this)}
  postMessage(data){this.messages.push(data)}
  terminate(){this.terminated++}
 }
 class ProcessorStub{
  constructor(){
   let controller,cancelled=0
   this.readable=new ReadableStream({
    start(c){controller=c},
    cancel(){cancelled++}
   })
   streams.push({controller,get cancelled(){return cancelled}})
  }
 }
 const globals={Worker:WorkerStub,MediaStreamTrackProcessor:ProcessorStub,
  window:{MediaStreamTrackProcessor:ProcessorStub},createImageBitmap:async f=>frame(f.id)}
 for(const [key,value] of Object.entries(globals)){
  const prior=Object.getOwnPropertyDescriptor(globalThis,key)
  Object.defineProperty(globalThis,key,{value,writable:true,configurable:true})
  t.after(()=>prior?Object.defineProperty(globalThis,key,prior):delete globalThis[key])
 }
 const tracker=new Tracker(()=>{},e=>errors.push(e),()=>{})
 const video={id:'video',readyState:2,currentTime:1,videoWidth:800,videoHeight:450}
 Object.assign(tracker,{track:{readyState:'live'},video,ready:true,lastSent:-Infinity,cap:800,worker:{postMessage:d=>sent.push(d),terminate(){}}})
 t.after(()=>tracker.stop())
 return {tracker,workers,streams,sent,errors,video}
}

test('Tracker replaces worker and processor failures with a single live video capture',async t=>{
 const {tracker,workers,streams,sent,errors,video}=trackerFixture(t)
 tracker.startCapture()
 assert.equal(tracker.captureMode,'worker')
 const worker=workers[0],staleError=worker.onerror
 const permit=tracker.grant
 worker.onmessage({data:{error:true}})
 assert.equal(tracker.captureMode,'processor')
 const processor=tracker.source
 assert.deepEqual(worker.messages.at(-1),{stop:true})
 const late=frame('late')
 worker.onmessage({data:{id:permit,ts:performance.now(),bitmap:late}})
 assert.equal(late.closed,1)
 assert.deepEqual(sent,[])
 staleError({preventDefault(){}})
 assert.equal(tracker.source,processor)
 streams[1].controller.error(Error('reader failed'))
 await Promise.resolve();await Promise.resolve()
 assert.equal(tracker.captureMode,'video')
 assert.equal(processor.closed,true)
 const current=tracker.source
 processor.fail()
 staleError({preventDefault(){}})
 assert.equal(tracker.source,current)
 t.mock.timers.tick(15)
 await Promise.resolve();await Promise.resolve()
 assert.deepEqual(sent.map(x=>x.bitmap.id),['video'])
 assert.deepEqual(errors,[])
 t.mock.timers.tick(30)
 await Promise.resolve()
 assert.equal(sent.length,1)
 tracker.stopCapture()
 assert.equal(current.closed,true)
 assert.equal(tracker.source,null)
 video.currentTime=2
 t.mock.timers.tick(30)
 await Promise.resolve()
 assert.equal(sent.length,1)
 worker.onmessage({data:{stopped:true}})
 assert.equal(worker.terminated,1)
 t.mock.timers.tick(500)
 assert.equal(worker.terminated,1)
})

test('Tracker stops a silent worker at the deadline and cancels a processor reader',t=>{
 const {tracker,workers,streams}=trackerFixture(t)
 tracker.startCapture()
 const worker=workers[0]
 tracker.stopCapture()
 assert.equal(tracker.source,null)
 t.mock.timers.tick(499)
 assert.equal(worker.terminated,0)
 t.mock.timers.tick(1)
 assert.equal(worker.terminated,1)
 tracker.startCapture('processor')
 const capture=tracker.source
 tracker.stopCapture()
 assert.equal(tracker.source,null)
 assert.equal(capture.closed,true)
 assert.equal(streams[1].cancelled,1)
})

test('missing model skips CPU retry while unrelated failures retain the normal path',async t=>{
 const {checkTrackingModels}=await import('../web/tracking.mjs')
 const previous=globalThis.fetch
 t.after(()=>{globalThis.fetch=previous})
 for(const status of [404,410,405,500,200]){
  globalThis.fetch=async(path,options)=>{
   assert.equal(path,'/models/hand_landmarker.task')
   assert.equal(options.method,'HEAD')
   return new Response(null,{status})
  }
  if([404,410].includes(status))await assert.rejects(checkTrackingModels(),{name:'MissingHandModel'})
  else await checkTrackingModels()
 }
 const files=[]
 globalThis.fetch=async path=>{
  files.push(path)
  return new Response(null,{headers:{'content-length':path.includes('pose_')?'0':'4096'}})
 }
 await checkTrackingModels(false)
 assert.deepEqual(files,['/models/hand_landmarker.task'])
 await assert.rejects(checkTrackingModels(true),{name:'MissingPoseModel'})
 assert.equal(files.at(-1),'/models/pose_landmarker_lite.task')
 globalThis.fetch=async()=>{throw Error('transient')}
 await checkTrackingModels()
})

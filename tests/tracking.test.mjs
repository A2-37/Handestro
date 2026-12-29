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

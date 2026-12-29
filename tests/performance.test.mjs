import {test} from 'node:test'
import assert from 'node:assert/strict'
import {FrameStats,telemetry} from '../web/performance.mjs'
test('Panel shows observed result cadence and distinct model and result duration',()=>{
 const m=new FrameStats()
 const first=m.add({ts:0,ms:7},12)
 assert.equal(first.fps,null)
 for(let i=1;i<=25;i++)m.add({ts:i*40,ms:7},12+i*40)
 assert.deepEqual(m.current,{fps:25,modelMs:7,resultMs:12,p95Ms:12})
 assert.match(telemetry(m.current),/25 FPS.*Sonuç 12 ms.*Model 7 ms/)
})
test('Statistics expire across a stall, skip malformed samples, and reset per stream',()=>{
 const m=new FrameStats()
 for(let i=1;i<=25;i++)m.add({ts:i*40-(i%7===0?110:12),ms:8},i*40)
 assert.equal(m.current.p95Ms,110)
 assert.equal(m.current.resultMs,12)
 const last=m.current
 assert.equal(m.add({ts:2000,ms:8},1500),last)
 assert.equal(m.add({ts:NaN,ms:8},1600),last)
 assert.equal(m.add({ts:5090},5100).fps,null)
 assert.equal(m.current.modelMs,null)
 m.reset();assert.equal(m.current,null)
})
import {clipStats} from '../web/performance.mjs'
test('Per-clip valid FPS includes time lost between samples and only exports aggregates',()=>{
 const sample=(at,age,model)=>({at,age,model,other:'private'})
 const clip=[sample(50,11,8),sample(90,10,7),sample(130,90,65),sample(210,11,8)]
 assert.deepEqual(clipStats(clip),{validFps:18.8,resultMedianMs:11,resultP95Ms:90,modelMedianMs:8})
 assert.deepEqual(clipStats([]),{validFps:null,resultMedianMs:null,resultP95Ms:null,modelMedianMs:null})
})

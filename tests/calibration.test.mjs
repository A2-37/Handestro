import test from 'node:test'
import assert from 'node:assert/strict'
import {Calibration} from '../web/calibration.mjs'
import {policy} from '../web/activation.mjs'

const first={x:.2,y:.2,aim:true,gap:.8,side:'Right'}
const second={...first,x:.8,y:.8}
const preferences=(zoom=false)=>({zoom,pinch:32,gain:120,
 zone:{x0:.1,x1:.9,y0:.1,y1:.9},zoomZone:{x0:.3,x1:.7,y0:.3,y1:.7}})

test('Two pointing samples 1100 ms apart cannot confirm a corner',()=>{
 const cal=new Calibration(),pref=preferences()
 cal.update(first,0,pref)
 assert.equal(cal.update(first,1100,pref).progress,0)
 assert.equal(cal.first,null)
 assert.equal(cal.update(first,1100+policy.gap,pref).progress,policy.gap/1000)
 assert.equal(cal.update(first,1100+2*policy.gap+1,pref).progress,0)
})

test('Only continuous pointing with the same hand advances a hold',()=>{
 for(const [a,t] of [[{...first,side:'Left'},900],[{...first,side:'any'},900],
   [null,900],[{...first,aim:false},900],[{...first,gap:.3},900],[{...first,x:.25},900],
   [first,800],[first,790],[first,NaN]]){
  const cal=new Calibration(),pref=preferences()
  for(let i=0;i<=800;i+=100)cal.update(first,i,pref)
  assert.equal(cal.update(a,t,pref).progress??0,0)
  assert.equal(cal.update(first,1000,pref).progress,0)
  assert.equal(cal.first,null)
 }
})

test('Both corners need a full second before updating the active movement area',()=>{
 for(const dt of [40,100])for(const zoom of [false,true]){
  const cal=new Calibration(),pref=preferences(zoom)
  for(let t=0;t<1000;t+=dt)assert.equal(cal.update(first,t,pref).progress,t/1000)
  assert.equal(cal.update(first,1000,pref).progress,1)
  for(let t=0;t<1000;t+=dt)assert.equal(cal.update(second,1000+dt+t,pref).progress,t/1000)
  assert.deepEqual(pref,preferences(zoom))
  assert.equal(cal.update(second,2000+dt,pref).done,true)
  assert.deepEqual(pref,{...preferences(zoom),gain:100,
   [zoom?'zoomZone':'zone']:{x0:.2,y0:.2,x1:.8,y1:.8}})
 }
})

test('An interrupted second hold keeps the first corner and leaves the saved area intact',()=>{
 const cal=new Calibration(),pref=preferences()
 for(let t=0;t<=1000;t+=100)cal.update(first,t,pref)
 for(let t=1100;t<=1900;t+=100)cal.update(second,t,pref)
 assert.equal(cal.update(second,2300,pref).progress,0)
 assert.deepEqual(cal.first,{x:.2,y:.2})
 for(let t=2400;t<=3200;t+=100)cal.update(second,t,pref)
 assert.deepEqual(pref,preferences())
 assert.equal(cal.update(second,3300,pref).done,true)
 assert.deepEqual(pref.zone,{x0:.2,y0:.2,x1:.8,y1:.8})
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {exportProfile,readProfile,installProfileTransfer,maxProfileBytes} from '../web/profile-transfer.mjs'
import {validModel} from '../web/learn.mjs'

function saved(v=3){
 const widths=[.25,.27,.32,.33,.21,.34,.32,.29,.31,.34,.41,.19,.20,.25,.27]
 const labels=v===3?['point','pinch','v','idle']:['point','pinch','v','next','prev','idle']
 const classes=labels.map((label,i)=>({
    label,radius:.8,prototypes:Array.from({length:v>1&&label==='idle'?8:2},()=>widths.map(n=>n+i*.1))
 }))
 const model={version:'ElPilot-personal-'+v,widths,classes}
 if(v!==1)model.pinchLimit=.24
 return {passed:true,use:true,model}
}
const file=data=>new Blob([JSON.stringify(data)])

test('Profiles of all supported versions transfer in disabled state, with only known fields',async()=>{
 for(const v of [1,2,3]){
   const profile=saved(v)
   assert.ok(validModel(profile.model))
   profile.areaPresets=[{name:'private',zone:{x0:.1,y0:.1,x1:.8,y1:.8}}];profile.video='private';profile.model.metadata='private';profile.model.classes[0].raw='private'
   const backup=exportProfile(profile)
   assert.ok(!backup.includes('private')&&!backup.includes('"use"'))
   const data=JSON.parse(backup)
   data.model.extra='private';data.model.classes[1].secret=true
   data.use=true;data.history=[1]
   const loaded=await readProfile(file(data))
   assert.deepEqual(loaded,{...saved(v),use:false})
 }
})
test('Invalid profiles, reports, failures and oversize files never become candidates',async()=>{
 assert.throws(()=>exportProfile({...saved(),passed:false}))
 assert.throws(()=>exportProfile(null))
 let read=false
 await assert.rejects(readProfile({size:maxProfileBytes+1,text(){read=true}}),/size/)
 assert.equal(read,false)
 await assert.rejects(readProfile(new Blob([])),/size/)
 await assert.rejects(readProfile(new Blob(['not json'])))
 await assert.rejects(readProfile(file({correct:9,total:9,passed:true})))
 for(const change of [
  d=>d.passed=false,d=>d.format='other',d=>d.model.version='other',d=>d.model.widths[0]=99,
  d=>d.model.classes[1].label='other',d=>d.model.classes[1].prototypes[0][1]=null,
  d=>d.model.classes[0].radius=0,d=>d.model.pinchLimit=1,
 ]){
  const data=JSON.parse(exportProfile(saved()));change(data)
  await assert.rejects(readProfile(file(data)))
 }
})
test('Explicit confirmation, cancellation, closing mid-read and storage failure preserve the current profile',async t=>{
 const orig=globalThis.document
 const ids={}
 globalThis.document={createElement:()=>({
   set id(name){ids[name]=this},append(){}
 }),getElementById:()=>({after(){}})}
 t.after(()=>{if(orig===undefined)delete globalThis.document;else globalThis.document=orig})
 const current=saved(1)
 let active=current,writes=0,blocked=false
 const ui=installProfileTransfer(()=>active,candidate=>{
  writes++
  if(blocked)return false
  active=candidate;return true
 })
 const choose=async blob=>{
  ids.profileFile.files=[blob]
  await ids.profileFile.onchange()
 }
 const data=exportProfile(saved())
 const good=new Blob([data])
 await choose(good)
 assert.equal(ids.transferConfirm.hidden,false)
 assert.strictEqual(active,current)
 assert.equal(writes,0)
 ids.cancelProfile.onclick()
 ids.confirmProfile.onclick()
 assert.equal(writes,0)
 const late=choose(good);ui.close();await late
 assert.equal(ids.transferConfirm.hidden,true)
 ids.confirmProfile.onclick()
 assert.equal(writes,0)
 await choose(good);await choose(new Blob(['bad']));ids.confirmProfile.onclick()
 assert.equal(writes,0)
 blocked=true;await choose(good);ids.confirmProfile.onclick()
 assert.equal(writes,1);assert.strictEqual(active,current)
 blocked=false;await choose(good);ids.confirmProfile.onclick();ids.confirmProfile.onclick()
 assert.equal(writes,2);assert.deepEqual(active,{...saved(),use:false})
})

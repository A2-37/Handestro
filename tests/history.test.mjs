import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createArchive,historyKey} from '../web/history.mjs'
const sample=n=>({
 version:'12.5.0',passed:n%2===0,correct:8+(n%2===0?1:0),total:9,checkOnly:n%3===0,
 session:{startedAt:new Date(n*1e3).toISOString(),finishedAt:new Date((n+1)*1e3).toISOString(),
   repairs:[],distanceCm:150,captures:[{frames:30,timing:{resultMedianMs:22,modelMedianMs:12}}]},
 details:[{step:'pinch',count:30,matched:28,diagnostics:{gapMedian:.33},mistakes:[]}]
})
function rig(){
 const data=new Map([['personal','private']])
 const store={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}
 return {data,store,archive:createArchive(()=>store)}
}

test('Last ten results survive restart including failures, saved-profile tests, and repairs',()=>{
 const {data,archive,store}=rig()
 const reports=Array.from({length:12},(_,i)=>sample(i))
 for(const report of reports)assert.ok(archive.save(report))
 const fresh=createArchive(()=>store)
 assert.deepEqual(fresh.list().rows,reports.slice(2).reverse())
 assert.equal(JSON.parse(data.get(historyKey)).length,10)
 assert.ok(fresh.remove(reports[7]))
 assert.ok(!fresh.list().rows.some(r=>r.session.finishedAt===reports[7].session.finishedAt))
 assert.ok(fresh.clear())
 assert.deepEqual([...data.entries()],[['personal','private']])
})
test('Archived results are snapshots and omit private state even in nested fields',()=>{
 const {data,archive}=rig()
 const report=sample(1)
 Object.assign(report,{model:{weights:['PRIVATE']},profile:{},frames:['PRIVATE']})
 Object.assign(report.session,{deviceId:'PRIVATE',cameraLabel:'PRIVATE',lm:['PRIVATE'],video:'PRIVATE'})
 Object.assign(report.details[0],{features:['PRIVATE'],landmarks:['PRIVATE']})
 archive.save(report)
 report.session.repairs.push({previousScore:8})
 report.correct=9;report.passed=true
 archive.save(report)
 assert.doesNotMatch(data.get(historyKey),/PRIVATE/)
 const saved=archive.list().rows
 assert.equal(saved.length,2)
 assert.deepEqual(saved[1],sample(1))
 assert.equal(saved[0].correct,9)
})
test('Failed writes keep the previous data and temporary entries downloadable in memory',()=>{
 const {data,store,archive}=rig()
 archive.save(sample(1))
 const set=store.setItem
 store.setItem=()=>{throw Error('quota')}
 assert.equal(archive.save(sample(2)),false)
 const current=archive.list()
 assert.equal(current.temporary.length,1)
 assert.deepEqual(current.rows,[sample(2),sample(1)])
 assert.deepEqual(JSON.parse(data.get(historyKey)),[sample(1)])
 assert.equal(archive.remove(sample(2)),true)
 assert.deepEqual(archive.list().rows,[sample(1)])
 archive.save(sample(3))
 store.setItem=set
 archive.save(sample(4))
 assert.deepEqual(archive.list().rows,[sample(4),sample(3),sample(1)])
 assert.deepEqual(archive.list().temporary,[])
})
test('Blocked storage and corrupt history cannot prevent rendering or overwrite prior data',()=>{
 const denied=createArchive(()=>{throw Error()})
 assert.equal(denied.save(sample(1)),false)
 assert.equal(denied.list().readError,true)
 assert.deepEqual(denied.list().rows,[sample(1)])
 assert.equal(denied.clear(),false)
 assert.ok(denied.remove(sample(1)))
 const {data,archive}=rig()
 data.set(historyKey,'{')
 assert.equal(archive.save(sample(2)),false)
 assert.equal(data.get(historyKey),'{')
 assert.equal(archive.list().readError,true)
 assert.ok(archive.clear())
 assert.equal(archive.list().readError,false)
 assert.equal(archive.save(null),false)
 assert.equal(archive.save(sample(3)),true)
})

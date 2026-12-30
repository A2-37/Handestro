import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Bridge} from '../web/bridge.mjs'
test('Tracking loss overtakes a deferred request and clears old commands',async()=>{
 const b=Object.assign(Object.create(Bridge.prototype),{mode:'desktop',open:true,rev:2,pending:[]})
 let finish
 const moved=new Promise(resolve=>finish=resolve), sent=[]
 b.call=(op,data)=>{sent.push(data);return data.tracking?moved:Promise.resolve()}
 b.frame('desktop',true,[{type:'move'}])
 b.frame('desktop',true,[{type:'down'}])
 b.frame('desktop',true,[{type:'click'}])
 b.frame('desktop',false,[{type:'click'}])
 assert.equal(sent.length,2)
 assert.deepEqual(sent[1],{tracking:false,events:[],mode:'desktop'})
 assert.deepEqual(b.pending,[])
 b.rev++;finish();await moved
 assert.equal(sent.length,2)
})
test('Manual stop clears the pending gesture queue even before the response arrives',async t=>{
 const original=globalThis.fetch
 t.after(()=>{globalThis.fetch=original})
 const b=Object.assign(Object.create(Bridge.prototype),{mode:'desktop',open:true,seq:0,rev:2,pending:[{type:'click'}],waiting:true,update(){}})
 const {resolve,promise}=Promise.withResolvers()
 globalThis.fetch=()=>promise
 const pause=b.call('pause')
 assert.equal(b.waiting,false);assert.deepEqual(b.pending,[])
 resolve({ok:true,json:async()=>({mode:'off',rev:3,ticket:1})})
 await pause
 assert.equal(b.mode,'off')
})
test('Clearing pending input locally does not send a command or replay a queued event',async()=>{
 const b=Object.assign(Object.create(Bridge.prototype),{mode:'desktop',open:true,rev:2,pending:[]})
 const {promise,resolve}=Promise.withResolvers(),sent=[]
 b.call=(op,data)=>{sent.push({op,data});return promise}
 b.frame('desktop',true,[{type:'move'}])
 b.frame('desktop',true,[{type:'click'}])
 b.clearPending()
 assert.deepEqual(b.pending,[])
 assert.equal(b.waiting,false)
 resolve();await promise
 assert.equal(sent.length,1)
})

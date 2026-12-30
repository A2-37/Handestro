import test from 'node:test'
import assert from 'node:assert/strict'
import {areaPresetsKey,createAreaPresets,restoreAreas} from '../web/area-presets.mjs'
const a={x0:.1,y0:.2,x1:.6,y1:.7},b={x0:.2,y0:.3,x1:.8,y1:.9}
test('Named normal and zoom areas persist, switch, rename and delete without camera data',()=>{
 const data=new Map(),storage=()=>({getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)})
 let p=createAreaPresets(storage)
 assert.ok(p.save(' Laptop ',{zone:a,zoomZone:b,device:'secret',camera:'secret'}))
 assert.ok(p.save('Lectern',{zone:b,zoomZone:a}))
 assert.ok(p.save('No zoom',{zone:b}))
 assert.equal(p.save('Laptop',{zone:a}),false)
 p=createAreaPresets(storage)
 assert.deepEqual(p.list(),[{name:'Laptop',zone:a,zoomZone:b},{name:'Lectern',zone:b,zoomZone:a},{name:'No zoom',zone:b}])
 assert.ok(!data.get(areaPresetsKey).includes('secret'))
 assert.deepEqual(restoreAreas({device:'current',zone:a,zoomZone:b},p.get('Lectern')),{device:'current',zone:b,zoomZone:a})
 assert.deepEqual(restoreAreas({zone:a,zoomZone:b},p.get('No zoom')),{zone:b})
 assert.ok(p.rename('Laptop','Desk'));assert.equal(p.get('Laptop'),null)
 assert.ok(p.remove('Lectern'));assert.equal(createAreaPresets(storage).get('Lectern'),null)
})
test('Malformed or denied storage preserves usable current settings and never stores invalid rectangles',()=>{
 let raw='not json',denied=false
 const storage=()=>({getItem:()=>raw,setItem:(_,v)=>{if(denied)throw Error('denied');raw=v}})
 assert.deepEqual(createAreaPresets(storage).list(),[])
 raw=JSON.stringify([{name:'Bad',zone:{...a,x1:0}},{name:'Good',zone:a},{name:'Bad zoom',zone:a,zoomZone:{...b,y1:2}}])
 const p=createAreaPresets(storage)
 assert.deepEqual(p.list(),[{name:'Good',zone:a}])
 assert.equal(p.save('Broken',{zone:{...a,x0:NaN}}),false)
 denied=true
 assert.equal(p.rename('Good','Changed'),false)
 assert.equal(p.remove('Good'),false)
 assert.equal(p.save('Valid',{zone:b}),false)
 assert.deepEqual(p.list(),[{name:'Good',zone:a}])
 assert.deepEqual(createAreaPresets(()=>{throw Error('denied')}).list(),[])
})

import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {createOpenCV} from '../web/opencv.mjs'

const wasmURL=new URL('../web/vendor/opencv/opencv.wasm',import.meta.url)
const wasm=await readFile(wasmURL)

// Only the canvas / file boundary is simulated. All pixel operations run
// through the shipped OpenCV WebAssembly. No camera or network required.
class Surface{
 constructor(width,height){this.width=width;this.height=height}
 getContext(){return this}
 drawImage(frame,x,y,w,h,dx,dy,dw,dh){
  assert.deepEqual([dx,dy,dw,dh],[0,0,w,h])
  this.data=new Uint8ClampedArray(w*h*4)
  for(let row=0;row<h;row++)for(let col=0;col<w;col++){
   this.data.set([...frame.rgb(x+col,y+row),255],(row*w+col)*4)
  }
 }
 getImageData(){return {data:this.data}}
 putImageData({data,width,height}){
  assert.equal(this.width,width)
  assert.equal(this.height,height)
  this.data=data.slice()
 }
 transferToImageBitmap(){return {width:this.width,height:this.height,data:this.data}}
}
function prepare(t,responder){
 const saved=['fetch','OffscreenCanvas','ImageData'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)])
 t.after(()=>{for(const [key,old] of saved)if(old)Object.defineProperty(globalThis,key,old);else delete globalThis[key]})
 Object.assign(globalThis,{OffscreenCanvas:Surface,ImageData:class{
  constructor(data,width,height){Object.assign(this,{data,width,height})}
 },fetch:responder})
}
test('OpenCV vendor artifact is the extracted 4.12.0 WASM',()=>{
 assert.equal(createHash('sha256').update(wasm).digest('hex'),'8e7b0a2f1fa7e2c319b249ccc121a69bf0cd5e415b7927abca0e961ccd5f4000')
 assert.ok(WebAssembly.validate(wasm))
})
test('OpenCV bootstrap reports unavailable local WASM, then retries with a single shared runtime',async t=>{
 let reads=0
 prepare(t,async (url,options)=>{
  assert.equal(url.href,wasmURL.href)
  assert.equal(options.mode,'same-origin')
  assert.equal(options.redirect,'error')
  reads++
  return {ok:reads>1,arrayBuffer:()=>wasm}
 })
 await assert.rejects(createOpenCV(),/OpenCV/)
 const sessions=await Promise.all([createOpenCV(),createOpenCV()])
 try{
  assert.equal(reads,2)
  assert.equal(sessions[0].version,'4.12.0')
  sessions[0].close()
  assert.throws(()=>sessions[0].process(null,800),/durduruldu/)
  const dark=sessions[1].process({displayWidth:1,displayHeight:1,rgb:()=>[32,32,32]},1)
  assert.deepEqual([...dark.data],[41,41,41,255])
 }finally{for(const session of sessions)session.close()}
})
test('OpenCV preserves normally lit frames and the RGB order, brightens shadows without moving edges',async t=>{
 prepare(t,async()=>({ok:true,arrayBuffer:()=>wasm}))
 const cv=await createOpenCV()
 try{
  const frame={videoWidth:6,videoHeight:2,rgb:()=>[153,180,110],close(){assert.fail('frame belongs to caller')}}
  const result=cv.process(frame,10)
  assert.deepEqual([result.width,result.height],[6,2])
  assert.deepEqual([...result.data.slice(0,4)],[153,180,110,255])
  const dark=cv.process({...frame,rgb:x=>x===0?[0,0,0]:[32,32,32]},6)
  assert.deepEqual([...dark.data.slice(0,8)],[0,0,0,255,41,41,41,255])
  assert.throws(()=>cv.process(frame,0),/boyut/)
  assert.deepEqual([...cv.process(frame,6).data],[...result.data])
 }finally{cv.close()}
})
test('OpenCV area reduction averages alternating stripes and 2× selects the central half before scaling',async t=>{
 prepare(t,async()=>({ok:true,arrayBuffer:()=>wasm}))
 const cv=await createOpenCV()
 try{
  const frame={displayWidth:8,displayHeight:4,rgb:x=>x%2?[255,255,255]:[1,1,1]}
  const reduced=cv.process(frame,4)
  assert.deepEqual([reduced.width,reduced.height],[4,2])
  assert.deepEqual([...reduced.data.slice(0,4)],[128,128,128,255])
  frame.rgb=(x,y)=>(x>=2&&x<6&&y>=1&&y<3)?[170,170,170]:[0,0,0]
  const zoom=cv.process(frame,8,true)
  assert.deepEqual([zoom.width,zoom.height],[8,4])
  assert.ok(zoom.data.every((v,i)=>v===(i%4===3?255:170)))
 }finally{cv.close()}
})

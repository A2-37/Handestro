import {LatestCapture} from './capture.mjs'

let capture
self.onmessage=({data})=>{
 if(data.stop){
  capture?.stop()
  self.postMessage({stopped:true})
  return
 }
 if(data.stream){
  capture=new LatestCapture(
   packet=>self.postMessage(packet,[packet.bitmap]),
   ()=>{capture.stop();self.postMessage({error:true})},
   data.origin
  )
  capture.prepare(data.hybrid)
  capture.read(data.stream)
 }else capture.request(data)
}

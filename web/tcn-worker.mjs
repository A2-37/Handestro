import {trainCandidate} from './tcn.mjs'

// Dedicated local worker. Never echo input sequences or raw exceptions.
self.onmessage=({data})=>{
 const id=data?.id
 try{
  const result=trainCandidate(data?.examples,data?.active??null)
  self.postMessage({id,...result})
 }catch{
  self.postMessage({id,accepted:false,reason:'error',model:null})
 }
}

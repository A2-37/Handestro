// Pinned upstream MediaPipe model files. No network access at runtime.
import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {resolve} from 'node:path'
const out=new URL('../web/models/',import.meta.url)
await mkdir(out,{recursive:true})
const hashes={
 hand_landmarker:'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1',
 pose_landmarker_lite:'59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a'
}
const sha=b=>createHash('sha256').update(b).digest('hex')
for(const [name,want] of Object.entries(hashes)){
 const file=name+'.task',dest=new URL(file,out)
 const prior=await readFile(dest).catch(e=>{if(e.code!=='ENOENT')throw e})
 if(prior&&sha(prior)===want){console.log('Verified',name);continue}
 let bytes
 if(process.argv[2])bytes=await readFile(resolve(process.argv[2],file))
 else{
  const url='https://storage.googleapis.com/mediapipe-models/'+name.replace('_lite','')+'/'+name+'/float16/1/'+file
  const r=await fetch(url,{signal:AbortSignal.timeout(120000)})
  if(!r.ok)throw Error(name+' HTTP '+r.status)
  bytes=Buffer.from(await r.arrayBuffer())
 }
 if(sha(bytes)!==want)throw Error('Unexpected checksum for '+file)
 await writeFile(dest,bytes)
 console.log('Installed',name)
}

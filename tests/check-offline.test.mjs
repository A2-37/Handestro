import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdtemp,mkdir,writeFile,rm,readdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {checkOffline,offlineAssets} from '../scripts/check-offline.mjs'

test('offline preflight verifies all inputs and reports multiple failures without writes',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'elpilot offline '))
 t.after(()=>rm(dir,{recursive:true,force:true}))
 const assets=offlineAssets.map(({file,algorithm})=>({
  file,algorithm,digest:createHash(algorithm).update(file).digest('hex')
 }))
 for(const {file} of assets)await writeFile(join(dir,file),file)
 assert.deepEqual(await checkOffline(dir,assets),assets.map(({file})=>({file,status:'valid'})))
 await rm(join(dir,assets[1].file))
 await writeFile(join(dir,assets[2].file),'wrong checksum')
 await rm(join(dir,assets[3].file))
 await mkdir(join(dir,assets[3].file))
 const before=(await readdir(dir)).sort()
 assert.deepEqual((await checkOffline(dir,assets)).map(x=>x.status),['valid','missing','mismatched','unreadable'])
 assert.deepEqual((await readdir(dir)).sort(),before)
 const run=spawnSync(process.execPath,['scripts/check-offline.mjs',dir],{encoding:'utf8'})
 assert.equal(run.status,1)
 assert.equal(run.stdout.trim().split('\n').length,4)
 const usage=spawnSync(process.execPath,['scripts/check-offline.mjs'],{encoding:'utf8'})
 assert.equal(usage.status,2)
})

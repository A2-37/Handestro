// Build step only. Node 22+ and tar. No dependency install scripts are run.
import {mkdtempSync, rmSync, mkdirSync, cpSync, readFileSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const directory = fileURLToPath(new URL('./deps/', import.meta.url));
import {readerPackages} from '../../scripts/asset-manifest.mjs';

for (const {name,version,sha512,to,files} of readerPackages) {
  const work = mkdtempSync(join(tmpdir(),'elpilot-reader-'));
  try {
    const tgz = name+'-'+version+'.tgz';
    let data;
    if (process.argv[2]) data=readFileSync(join(process.argv[2],tgz));
    else {
      const res=await fetch('https://registry.npmjs.org/'+name+'/-/'+tgz, {signal:AbortSignal.timeout(120000)});
      if (!res.ok) throw Error(tgz+' download failed ('+res.status+')');
      data=Buffer.from(await res.arrayBuffer());
    }
    if(createHash('sha512').update(data).digest('hex')!==sha512) throw Error('Bad checksum for '+tgz);
    writeFileSync(join(work,tgz),data);
    execFileSync('tar',['-xzf',tgz],{cwd:work,stdio:'inherit'});
    for(const f of files){
      const destination=join(directory,to,f);
      mkdirSync(join(destination,'..'), {recursive:true});
      // The compatibility build includes the Map helpers that older Chromium
      // versions lack. Stage the matching main and worker modules together.
      const source=to==='pdf'&&f.startsWith('build/')?'legacy/'+f:f;
      cpSync(join(work,'package',source),destination,{recursive:true});
    }
    console.log('Installed '+name+' '+version+' for offline use.');
  } finally { rmSync(work,{recursive:true,force:true}) }
}

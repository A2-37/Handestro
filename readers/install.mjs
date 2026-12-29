// Build step only. Node 22+ and tar. No dependency install scripts are run.
import {mkdtempSync, rmSync, mkdirSync, cpSync, readFileSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const directory = fileURLToPath(new URL('./deps/', import.meta.url));
const packages = [
  {
    name:'pdfjs-dist', version:'6.5.438', to:'pdf',
    sha512:'be0f0fc35c7e0052b2e00303be1b9697970e615f1debdf14a0400da0516173bf61a970e7650aa7397a31c371c6f74ed61ce8352583af2e13fbe7a6e875d171a4',
    files:['LICENSE','build/pdf.min.mjs','build/pdf.worker.min.mjs','cmaps','standard_fonts','wasm','iccs'],
  },
  {
    name:'pptx-wasm', version:'1.0.0', to:'pptx',
    sha512:'1b47905bf26d2ecea270ef2ed96e6df52dfdbdcdc8c1ea184f71726fd1dfeb8602dd5ffb3382cb58ead8f1de324456a45360fd2bb996ac5487fe92f37bce5b1f',
    files:['LICENSE','dist/index.js','dist/presentation-CSJK6uS3.js','dist/pptx.js','dist/pptx_bg.wasm'],
  },
];

for (const {name,version,sha512,to,files} of packages) {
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

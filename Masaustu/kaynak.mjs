// Offline .res generator for the Go Windows binary. Uses the same icon as
// the WebView2 panel. Uses the local .NET Framework converter on Windows
// or x86_64-w64-mingw32-windres on the PATH for Linux cross-builds.
import {readFileSync,writeFileSync,mkdtempSync,unlinkSync,rmdirSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
const icon=readFileSync(join(import.meta.dirname,'Handestro.ico'))
const cat=(...chunks)=>Buffer.concat(chunks)
function u16(...vals){const b=Buffer.alloc(vals.length*2);vals.forEach((v,i)=>b.writeUInt16LE(v,i*2));return b}
function u32(...vals){const b=Buffer.alloc(vals.length*4);vals.forEach((v,i)=>b.writeUInt32LE(v,i*4));return b}
const str=s=>Buffer.from(s+'\0','utf16le')
const align=b=>cat(b,Buffer.alloc((4-b.length%4)%4))
const res=(type,id,data)=>cat(u32(data.length,32),u16(65535,type,65535,id),u32(0),u16(type?0x30:0,type?1055:0),u32(0,0),align(data))
const empty=Buffer.alloc(0)
const objects=[res(0,0,empty)]
const group=[icon.subarray(0,6)]
for(let i=0;i<icon.readUInt16LE(4);i++){
 const entry=6+i*16
 const bytes=icon.readUInt32LE(entry+8),pos=icon.readUInt32LE(entry+12)
 if(pos+bytes>icon.length)throw Error('Bozuk simge')
 objects.push(res(3,i+1,icon.subarray(pos,pos+bytes)))
 group.push(cat(icon.subarray(entry,entry+12),u16(i+1)))
}
objects.push(res(14,1,cat(...group)))
function block(name,value=empty,string=true,children=[]){
 const head=align(cat(u16(0,string?value.length/2:value.length,string?1:0),str(name)))
 const data=cat(head,value)
 const b=children.length?cat(align(data),...children.map(align)):data
 b.writeUInt16LE(b.length,0)
 return b
}
const version=[15,1,0,0]
const fields={FileDescription:'Handestro · Documents',FileVersion:version.join('.'),
 InternalName:'Handestro',OriginalFilename:'Handestro.exe',ProductName:'Handestro',ProductVersion:version.slice(0,3).join('.')}
const table=block('041F04B0',empty,true,Object.entries(fields).map(([k,v])=>block(k,str(v))))
const ms=version[0]*65536+version[1],ls=version[2]*65536+version[3]
const fixed=u32(0xFEEF04BD,0x10000,ms,ls,ms,ls,0x3f,0,0x40004,1,0,0,0)
objects.push(res(16,1,block('VS_VERSION_INFO',fixed,false,[
 block('StringFileInfo',empty,true,[table]),
 block('VarFileInfo',empty,true,[block('Translation',u16(1055,1200),false)])
])))
const tmp=mkdtempSync(join(tmpdir(),'handestro-'))
const filename=join(tmp,'handestro.res')
writeFileSync(filename,cat(...objects))
try{
 const output='handestro_windows_amd64.syso'
 if(process.platform==='win32'){
  const convert=join(process.env.WINDIR,'Microsoft.NET','Framework64','v4.0.30319','cvtres.exe')
  execFileSync(convert,['/nologo','/machine:x64','/out:'+output,filename],{stdio:'inherit',windowsHide:true})
 }else{
  execFileSync('x86_64-w64-mingw32-windres',['-J','res','-O','coff','-i',filename,'-o',output],{stdio:'inherit'})
 }
 // The Framework converter emits the absolute, informational @comp.id
 // symbol. Mark that compiler annotation as COFF debug metadata so Go's
 // internal linker can read the .rsrc sections. No resources are changed.
 const object=readFileSync(output)
 const offset=object.readUInt32LE(8),count=object.readUInt32LE(12)
 for(let i=0;i<count;){
  const pos=offset+18*i
  if(object.toString('ascii',pos,pos+8)==='@comp.id'&&object.readInt16LE(pos+12)===-1)
   object.writeInt16LE(-2,pos+12)
  i+=1+object[pos+17]
 }
 writeFileSync(output,object)
}finally{unlinkSync(filename);rmdirSync(tmp)}

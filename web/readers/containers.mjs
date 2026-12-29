// Bounded readers for ZIP directory entries and Word's OLE compound streams.
// No entry is extracted to disk. Do not follow Office external relationships.
const MiB = 1024 * 1024;
export const limit = ok => { if (!ok) throw Error('fileTooLarge') };
function check(ok) { if (!ok) throw Error('invalidDocument') }
function view(bytes) { return new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength) }
const unicode = new TextDecoder('utf-16le');
const utf8 = new TextDecoder();

export function openZip(bytes) {
  const dv = view(bytes);
  const u32 = i => dv.getUint32(i,true), u16 = i => dv.getUint16(i,true);
  let p = bytes.length - 22;
  for (; p >= Math.max(0,bytes.length-65557); p--) {
    if (u32(p) === 0x06054b50 && p+22+u16(p+20)===bytes.length) break;
  }
  check(p >= 0 && u32(p) === 0x06054b50 && u32(p+4)===0);
  const count = u16(p+10), end = p;
  limit(count <= 10000);
  p = u32(p+16);
  const files = new Map();
  let total = 0;
  for (let i=0; i<count; i++) {
    check(p+46<=end && u32(p)===0x02014b50 && !(u16(p+8)&1));
    const method=u16(p+10), packed=u32(p+20), size=u32(p+24);
    const n=u16(p+28), offset=u32(p+42);
    const name=utf8.decode(bytes.subarray(p+46,p+46+n));
    check((method===0||method===8) && n && !files.has(name));
    check(offset+30<=end && u32(offset)===0x04034b50 && u16(offset+8)===method);
    const start=offset+30+u16(offset+26)+u16(offset+28);
    check(start+packed<=end && (method||packed===size));
    limit(size<=96*MiB && (total+=size)<=300*MiB);
    files.set(name,{start,packed,size,method});
    p+=46+n+u16(p+30)+u16(p+32);
  }
  check(p===end);
  return {
    has: name => files.has(name),
    async read(name,maxSize=12*MiB) {
      const entry=files.get(name);
      check(entry);
      const {start,packed,size,method}=entry;
      limit(size<=maxSize);
      const src=bytes.subarray(start,start+packed);
      if (!method) return src;
      const reader=new Blob([src]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      const out=new Uint8Array(size);
      let at=0;
      try {
        while(true) {
          const {done,value}=await reader.read();
          if (done) break;
          limit(at+value.length<=size);
          out.set(value,at);
          at+=value.length;
        }
      } finally { await reader.cancel().catch(()=>{}) }
      check(at===size);
      return out;
    },
  };
}

// MS-CFB v3/v4 sector chains. Reject cycles, unsupported allocation tables
// and encrypted files rather than searching the entire binary for strings.
function compound(bytes) {
  const header=view(bytes);
  const u32=(data,i)=>data.getUint32(i,true);
  const h=i=>u32(header,i);
  check(h(0)===0xe011cfd0 && h(4)===0xe11ab1a1);
  const stride=2**header.getUint16(30,true);
  check((stride===512 || stride===4096) && header.getUint16(32,true)===6);
  const sectors=Math.floor(bytes.length/stride)-1;
  function block(i) {
    check(i<sectors);
    return bytes.subarray((i+1)*stride,(i+2)*stride);
  }
  const fatPages=[], used=new Set();
  function readFatIndex(src,n) {
    for(let i=0;i<n && fatPages.length<h(44);i++) {
      const sector=u32(src,4*i);
      check(!used.has(sector));
      used.add(sector);
      fatPages.push(view(block(sector)));
    }
  }
  limit(h(44)<=Math.ceil(sectors*4/stride)+2 && h(72)<=1024);
  readFatIndex(view(bytes.subarray(76,512)),109);
  for(let i=0,next=h(68);i<h(72);i++) {
    const index=view(block(next));
    readFatIndex(index,stride/4-1);
    next=u32(index,stride-4);
  }
  check(fatPages.length===h(44));
  const nextSector=i=>u32(fatPages[Math.floor(i*4/stride)],(i*4)%stride);
  function chain(start,size,mini=false) {
    limit((size??0)<=bytes.length);
    const seen=new Set();
    const chunks=[];
    let length=0;
    for(let i=start;i!==0xfffffffe && length<(size??Infinity);) {
      check(!seen.has(i));
      seen.add(i);
      const data=mini?miniStream.subarray(64*i,64*i+64):block(i);
      check(data.length>0);
      length+=data.length;
      limit(length<=bytes.length);
      chunks.push(data);
      i=mini?u32(miniFat,i*4):nextSector(i);
    }
    check(length>=(size??0));
    const output=new Uint8Array(length);
    let at=0;
    for(const data of chunks) {output.set(data,at); at+=data.length}
    return output.subarray(0,size);
  }
  const dirs=chain(h(48)), streams=new Map();
  for(let i=0;i+128<=dirs.length;i+=128) {
    if(![2,5].includes(dirs[i+66])) continue;
    const record=view(dirs.subarray(i,i+128));
    const n=record.getUint16(64,true);
    check(n>1 && n<=64);
    const name=unicode.decode(dirs.subarray(i,i+n-2));
    streams.set(name,[u32(record,116),u32(record,120)]);
  }
  const miniFat=view(chain(h(60),h(64)*stride));
  const miniStream=chain(...streams.get('Root Entry'));
  return name=>{
    const [first,size]=streams.get(name);
    return chain(first,size,size<4096);
  };
}

// MS-DOC §2.4.1, retrieving the main text story only. Embedded objects, macros,
// deleted revisions outside live pieces and other streams are never rendered.
export function legacyWord(bytes) {
  try {
    limit(bytes.length<=32*MiB);
    const stream=compound(bytes);
    const doc=stream('WordDocument'), fib=view(doc);
    const flags=fib.getUint16(10,true);
    check(fib.getUint16(0,true)===0xa5ec && !(flags&0x8100));
    const chars=fib.getUint32(76,true);
    limit(chars<=2000000);
    const table=stream(flags&0x200?'1Table':'0Table');
    const start=fib.getUint32(418,true), length=fib.getUint32(422,true);
    const clx=view(table.subarray(start,start+length));
    let p=0;
    while(clx.getUint8(p)===1) p+=3+clx.getUint16(p+1,true);
    check(clx.getUint8(p)===2);
    const count=(clx.getUint32(p+1,true)-4)/12;
    check(Number.isInteger(count) && count>0 && count<=100000);
    p+=5;
    const cp=i=>clx.getUint32(p+i*4,true);
    const ansi=new TextDecoder('windows-1252');
    const parts=[];
    check(cp(0)===0);
    for(let i=0;i<count && cp(i)<chars;i++){
      const n=Math.min(chars,cp(i+1))-cp(i);
      const fc=clx.getUint32(p+4*(count+1)+8*i+2,true);
      const compressed=(fc&0x40000000)!==0;
      const offset=(fc&0x3fffffff)/(compressed?2:1);
      const end=offset+n*(compressed?1:2);
      check(n>=0 && end<=doc.length);
      parts.push((compressed?ansi:unicode).decode(doc.subarray(offset,end)));
    }
    const raw=parts.join('');
    // Ignore instructions in fields while keeping their displayed results.
    let visible='', hiding=0;
    for(const ch of raw){
      if(ch==='\x13') hiding++;
      else if(ch==='\x14'||ch==='\x15') hiding=Math.max(0,hiding-1);
      else if(!hiding) visible+=ch;
    }
    const text=visible.replace(/[\r\v]/g,'\n').replace(/\x07/g,'\t').replace(/[\x00-\x08\x0e-\x1f]/g,'');
    check(text.trim());
    return text;
  } catch(e) {
    if(e.message==='fileTooLarge') throw e;
    throw Error('legacyDoc');
  }
}

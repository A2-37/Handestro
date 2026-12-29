import assert from 'node:assert/strict';
import test from 'node:test';
import {deflateRawSync} from 'node:zlib';
import {openZip,legacyWord} from './containers.mjs';

function archive(text, {size,encrypted=false,stored=false}={}) {
  const body=Buffer.from(text);
  const zipped=stored?body:deflateRawSync(body);
  const name=Buffer.from('word/document.xml');
  const local=Buffer.alloc(30), central=Buffer.alloc(46), end=Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50);
  central.writeUInt32LE(0x02014b50);
  end.writeUInt32LE(0x06054b50);
  for (const [entry,n] of [[local,0],[central,2]]) {
    entry.writeUInt16LE(encrypted?1:0,6+n);
    entry.writeUInt16LE(stored?0:8,8+n);
    entry.writeUInt32LE(zipped.length,18+n);
    entry.writeUInt32LE(size??body.length,22+n);
    entry.writeUInt16LE(name.length,26+n);
  }
  end.writeUInt16LE(1,8);
  end.writeUInt16LE(1,10);
  end.writeUInt32LE(central.length+name.length,12);
  end.writeUInt32LE(local.length+name.length+zipped.length,16);
  return Buffer.concat([local,name,zipped,central,name,end]);
}
for(const stored of [false,true]) {
  test('OOXML directory and payload, '+(stored?'stored':'deflated'),async()=>{
    const zip=openZip(archive('<p>中文, русский, çğü!</p>',{stored}));
    assert.ok(zip.has('word/document.xml'));
    assert.equal(new TextDecoder().decode(await zip.read('word/document.xml')),'<p>中文, русский, çğü!</p>');
    await assert.rejects(zip.read('..'),/invalidDocument/);
    await assert.rejects(zip.read('word/document.xml',3),/fileTooLarge/);
  });
}
test('Declared archive sizes and actual decompression are bounded',async()=>{
  assert.throws(()=>openZip(archive('x',{size:999999999})),/fileTooLarge/);
  await assert.rejects(openZip(archive('x'.repeat(50000),{size:1})).read('word/document.xml'),/fileTooLarge/);
});
test('Damaged and encrypted office files are rejected',()=>{
  assert.throws(()=>openZip(archive('test',{encrypted:true})),/invalidDocument/);
  assert.throws(()=>openZip(archive('test').subarray(0,-1)),/invalidDocument/);
  assert.throws(()=>legacyWord(archive('test')),/legacyDoc/);
});

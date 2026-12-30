import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

// The npm gesture package has an independent release cycle. The optional
// Windows panel, like the browser edition, follows the application release.
const fields=[
 ['web/index.html',/<footer>[\s\S]*?\bv(\d+\.\d+\.\d+)<\/span>/,'three'],
 ['web/classic.html',/<span id="footerText">[^<]*?\bv(\d+\.\d+\.\d+)<\/span>/,'three'],
 ['web/report.mjs',/\bversion:\s*['"](\d+\.\d+\.\d+)['"]/,'three'],
 ['web/mind.mjs',/\bversion:\s*['"](\d+\.\d+\.\d+)['"]/,'three'],
 ['Masaustu/kaynak.mjs',/\bconst version\s*=\s*\[\s*(\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*\d+)\s*\]/,'four'],
 ['Masaustu/Panel.cs',/\bAssemblyVersion\("(\d+\.\d+\.\d+\.\d+)"\)/,'four'],
 ['Masaustu/Panel.cs',/\bAssemblyFileVersion\("(\d+\.\d+\.\d+\.\d+)"\)/,'four']
]
function check(read){
 const current=read('CHANGELOG.md').match(/^# (\d+\.\d+\.\d+)\s*$/m)?.[1]
 assert.ok(current,'CHANGELOG.md: missing application release heading')
 for(const [path,pattern,kind] of fields){
  const value=read(path).match(pattern)?.[1]?.replace(/\s/g,'').replaceAll(',','.')
  const expected=kind==='four'?current+'.0':current
  assert.equal(value,expected,path+' expected '+expected)
 }
}
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')

test('app release metadata matches the latest changelog heading',()=>check(read))

test('a mismatched or missing release value identifies the file and expected version',()=>{
 const release='42.5.7'
 const fake={
  'CHANGELOG.md':'# '+release+'\n\n# 1.0.0\n',
  'web/index.html':'<footer><span>v'+release+'</span></footer>',
  'web/classic.html':'<span id="footerText">Handestro v'+release+'</span>',
  'web/report.mjs':"version:'"+release+"'",
  'web/mind.mjs':"version:'"+release+"'",
  'Masaustu/kaynak.mjs':'const version=[42, 5, 7, 0]',
  'Masaustu/Panel.cs':'AssemblyVersion("'+release+'.0")\nAssemblyFileVersion("'+release+'.0")'
 }
 check(path=>fake[path])
 assert.throws(()=>check(path=>path==='web/report.mjs'?"version:'1.0.0'":fake[path]),/web\/report\.mjs expected 42\.5\.7/)
 assert.throws(()=>check(path=>path==='Masaustu/kaynak.mjs'?'':fake[path]),/Masaustu\/kaynak\.mjs expected 42\.5\.7\.0/)
})

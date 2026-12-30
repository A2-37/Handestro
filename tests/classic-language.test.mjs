import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {english,localize,classicLanguage,stopText} from '../web/classic-language.mjs'

test('all Desktop and Slides entries are paired and English is the fallback',()=>{
 for(const [tr,en] of Object.entries(english)){
  assert.ok(tr.trim()&&en.trim())
  assert.equal(localize(tr,'tr'),tr)
  assert.equal(localize(tr,'en'),en)
 }
 assert.equal(classicLanguage('tr'),'tr')
 for(const lang of ['en','zh',null,'xx'])assert.equal(classicLanguage(lang),'en')
 const app=readFileSync(new URL('../web/app.mjs',import.meta.url),'utf8')
 for(const [,source] of app.matchAll(/uiText\('([^']+)'\)/g))assert.ok(english[source],source)
})
test('Go session reasons have Turkish fallback text and English messages',()=>{
 const go=readFileSync(new URL('../main.go',import.meta.url),'utf8')
 const known=[...go.matchAll(/^\s*"(\w+)":\s*"[^"]+",/gm)].map(m=>m[1])
 const used=new Set([...go.matchAll(/h\.pause\("(\w+)"\)/g)].map(m=>m[1]))
 assert.deepEqual(used,new Set(known))
 assert.deepEqual(used,new Set(Object.keys(stopText)))
})

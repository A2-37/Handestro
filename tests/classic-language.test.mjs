import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {english,localize,formatText,percentage,classicLanguage,stopText} from '../web/classic-language.mjs'

test('all classic workspace entries are paired and English is the fallback',()=>{
 for(const [tr,en] of Object.entries(english)){
  assert.ok(tr.trim()&&en.trim())
  const slots=text=>(text.match(/\{\w+\}/g)||[]).sort()
  assert.deepEqual(slots(en),slots(tr),tr)
  assert.equal(localize(tr,'tr'),tr)
  assert.equal(localize(tr,'en'),en)
 }
 assert.equal(classicLanguage('tr'),'tr')
 for(const lang of ['en','zh','es','fr','it','ru','de',null,'xx'])assert.equal(classicLanguage(lang),'en')
 const app=readFileSync(new URL('../web/app.mjs',import.meta.url),'utf8')
 for(const [,source] of app.matchAll(/uiText\('([^']+)'\)/g))assert.ok(english[source],source)
})
test('learning feedback, dynamic labels and percentages use the selected language',()=>{
 assert.equal(localize('Son hareket · Kıstırma','en'),'Last gesture · Pinch')
 assert.equal(localize('İşaret örneği zaten kaydedildi.','en'),'Point sample already saved.')
 assert.equal(localize('Doğal örneği kaydedildi.','en'),'Natural sample saved.')
 for(const n of [0,1,9])assert.equal(localize(n+' örnek','en'),n+(n===1?' sample':' samples'))
 assert.equal(percentage(115,'tr'),'%115')
 assert.equal(percentage(115,'en'),'115%')
 const title='Eğitim · Kamera kapalı'
 const format=language=>formatText('{stamp} tarihli sonucu indir',{stamp:title},language)
 assert.equal(format('en'),'Download result from '+title)
 assert.equal(format('tr'),title+' tarihli sonucu indir')
})

test('Go session reasons have Turkish fallback text and English messages',()=>{
 const go=readFileSync(new URL('../main.go',import.meta.url),'utf8')
 const known=[...go.matchAll(/^\s*"(\w+)":\s*"[^"]+",/gm)].map(m=>m[1])
 const used=new Set([...go.matchAll(/h\.pause\("(\w+)"\)/g)].map(m=>m[1]))
 assert.deepEqual(used,new Set(known))
 assert.deepEqual(used,new Set(Object.keys(stopText)))
})

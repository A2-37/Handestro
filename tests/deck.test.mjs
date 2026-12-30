import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {attachDeck} from '../web/deck-adapter.mjs'

for(const id of ['deck-1','deck-2']){
 test(id+' keeps the original scripts and gets precisely one adapter inside the camera scope',()=>{
  const raw=id==='deck-1'?'<script>function resetFollow(){} boot();</script>':'<script></script><script>location.hash==="#render"&&(window.preview=i=>{Yn(i,!1,!0),frameAt(2.6)});</script>'
  const html=attachDeck(raw,id)
  assert.equal(attachDeck(raw,'file'),html)
  assert.equal(attachDeck(raw,id==='deck-1'?'deck-2':'deck-1'),html)
  assert.equal((html.match(/function connectDeck\(/g)||[]).length,1)
  assert.equal((html.match(/function (module|timeline)Camera\(/g)||[]).length,1)
  assert.equal(html.includes('function genericCamera('),false)
  const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)]
  assert.equal(scripts.length,id==='deck-1'?1:2)
  for(const [,source] of scripts)assert.doesNotThrow(()=>new Function(source))
  assert.ok(!raw.includes('connectDeck('))
  assert.equal(html.includes('X-ElPilot'),false)
  assert.equal(html.includes('getUserMedia('),false)
 })
}
test('Unexpected bundled content is never silently treated as a known presentation',()=>{
 for(const id of ['deck-1','deck-2'])assert.throws(()=>attachDeck('<html>test</html>',id))
})
test('An imported single HTML document uses the general in-frame adapter only',()=>{
 const generic=attachDeck('<body><main>Test</main></body>','file')
 assert.ok(generic.includes('function genericCamera('))
 for(const text of ['sessionStorage','getUserMedia(','X-ElPilot','/api','localStorage','chrome.webview'])assert.ok(!generic.includes(text))
 assert.doesNotThrow(()=>new Function(generic.split('<script>')[1].split('</script>')[0]))
})
test('The main panel has a unique control per id and a visible camera stop, standby and return path',()=>{
 const html=readFileSync(new URL('../web/classic.html',import.meta.url),'utf8')
 const ids=[...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1])
 assert.equal(new Set(ids).size,ids.length)
 for(const id of ['library','theatre','epPower','epPause','epTurn','epBack','epPreview','epFlick','epView','epSelect'])assert.ok(ids.includes(id))
})

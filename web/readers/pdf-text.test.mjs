import {test} from 'node:test'
import assert from 'node:assert/strict'
import {pdfText} from './pdf-text.mjs'
test('PDF extraction preserves order and breaks, ignoring marked content',()=>{
 assert.equal(pdfText([{str:'First'},{str:'heading',hasEOL:true},{type:'endMarkedContent'},{str:'Second'}]),'First heading\nSecond')
 assert.equal(pdfText([]),'')
 assert.equal(pdfText([{str:'   '}]),'')
 assert.equal(pdfText([{str:'<script>'}]),'<script>')
 assert.ok(pdfText([{str:'x'.repeat(100001)}]).endsWith('[Page text truncated]'))
})

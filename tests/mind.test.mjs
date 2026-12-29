import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {GestureEngine} from '../web/gestures.mjs'
import {fixture} from './fixtures.mjs'

test('Manual feedback and the personal model controls are available without speech input',()=>{
 const source=readFileSync(new URL('../web/mind.mjs',import.meta.url),'utf8')
 const layout=readFileSync(new URL('../web/classic.html',import.meta.url),'utf8')
 for(const id of ['markYes','markNo','fixPose','realPose','undoModel','openLesson','autoLearn','useModel','trainNow']){
  assert.ok(source.includes('id="'+id+'"'),id)
 }
 assert.ok(layout.includes('id="coachLearn"'))
 assert.doesNotMatch(source+layout,/JARVIS|id="epMic"|voice[.]mjs|speakBack|id="talk"/i)
})

function driver(){
 const g=new GestureEngine(),events=[]
 let time=0
 const run=(label,n,temporalBlock=[])=>{
  for(let i=0;i<n;i++){
   const h=label?[fixture(label,.5,.55+i*.005)]:[]
   const r=g.update(h,time+=33,{temporalBlock})
   events.push(...r.events.map(e=>e.type))
  }
 }
 return {run,events}
}
test('TCN veto prevents new point, wheel or pinch, including delayed click after release',()=>{
 const {run,events}=driver()
 run('point',8,['point']);run('v',12,['v'])
 assert.deepEqual(events,[])
 run('point',9);assert.ok(events.includes('move'))
 run('pinch',8,['pinch']);run('point',7)
 assert.equal(events.filter(t=>t!=='move').length,0)
})
test('A TCN veto arriving during a drag cannot suppress mouse-up',()=>{
 const {run,events}=driver()
 run('point',10);run('pinch',18)
 assert.ok(events.includes('down'))
 run(null,3,['pinch','point','v'])
 assert.deepEqual(events.filter(t=>t!=='move'),['down','up'])
})

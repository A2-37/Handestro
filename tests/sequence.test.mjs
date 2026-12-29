import test from 'node:test'
import assert from 'node:assert/strict'
import {descriptor,Sequence,LessonClip,clearPose,chooseIntent,motionEvent,veto} from '../web/sequence.mjs'
import {validSequence} from '../web/tcn.mjs'
import {fixture,stroke} from './fixtures.mjs'

test('Lateral feature captures a finger flick independently of palm travel and wrist roll',()=>{
 const hand=fixture('open'),aspect=16/9
 const start=descriptor(hand,0)
 for(const tip of [8,12,16,20])hand.lm[tip][0]+=.44*.115/aspect
 const bent=descriptor(hand,40)
 assert.ok(Math.abs(bent.row[17]-start.row[17]-.44)<1e-6)
 const [x,y]=hand.lm[0],angle=.45
 for(const p of hand.lm){
  const u=(p[0]-x)*aspect,v=p[1]-y
  p[0]=x+(Math.cos(angle)*u-Math.sin(angle)*v)/aspect
  p[1]=y+Math.sin(angle)*u+Math.cos(angle)*v
 }
 const rolled=descriptor(hand,80)
 assert.ok(Math.abs(rolled.row[17]-bent.row[17])<1e-6)
 assert.ok(Math.abs(rolled.row[16]-bent.row[16])>.1)
 assert.equal(descriptor(hand,Infinity),null)
 assert.equal(descriptor({...hand,score:.1},90),null)
 assert.equal(descriptor({...hand,handed:'any'},90),null)
})

test('Sequence uses only relative positions, bounds memory and resets on discontinuity',()=>{
 const left=new Sequence(),right=new Sequence()
 for(let i=0;i<=120;i++){
  left.push(fixture('point',.3+.0005*i,.5),i*10)
  right.push(fixture('point',.6+.0005*i,.6),i*10)
  if(i<24)assert.equal(left.window(),null)
 }
 assert.ok(validSequence(left.window()))
 assert.deepEqual(JSON.stringify(left.window()),JSON.stringify(right.window()))
 assert.ok(left.buffer.length<90)
 assert.ok(left.window().at(-1)[22]>0)
 for(const [h,t,aspect] of [[fixture(),1460],[fixture(),1460],[stroke('prev',0),1480],[stroke('prev',0),1500,1]]){
  left.push(h,t,aspect);assert.equal(left.window(),null);assert.equal(left.buffer.length,1)
 }
 left.push(null,1540);assert.equal(left.buffer.length,0)
})

test('A lesson preserves the first complete stroke rather than the follow-through',()=>{
 const clip=new LessonClip()
 for(let i=0;i<16;i++)clip.add(stroke('next',i),i*40,16/9,i===13)
 assert.ok(clip.matched)
 assert.ok(validSequence(clip.x))
 const captured=clip.x
 for(let i=16;i<60;i++)clip.add(fixture('fist'),i*40)
 assert.equal(clip.x,captured)
})

test('An abstention needs a consistent geometrically valid pose, not just a TCN score',()=>{
 const advice=label=>({label,stable:true,confidence:.97,covered:['idle',label]})
 for(const label of ['pinch','point','v']){
  const d=descriptor(fixture(label),1),a=d.a,p=advice(label)
  assert.equal(clearPose(d),label)
  assert.equal(chooseIntent('unknown',p,a),label)
  for(const prior of [null,'idle','point','v','pinch'])assert.equal(chooseIntent(prior,p,a),prior)
  for(const invalid of [{stable:false},{confidence:.9},{confidence:NaN},{covered:['idle']}]){
   assert.equal(chooseIntent('unknown',{...p,...invalid},a),'unknown')
  }
  for(const invalid of [{folded:true},{tilt:1},{open:true},{middleGap:.36}]){
   assert.equal(chooseIntent('unknown',p,{...a,...invalid}),'unknown')
  }
 }
 const pinch=descriptor(fixture('pinch'),1).a
 for(const invalid of [{v:true},{gap:.35},{projectedGap:.2},{leftShape:false}]){
  assert.equal(chooseIntent('unknown',advice('pinch'),{...pinch,...invalid}),'unknown')
 }
 assert.equal(chooseIntent('unknown',advice('pinch'),{...pinch,gap:.25},.22),'unknown')
 assert.equal(clearPose(descriptor(fixture('fist'),0)),null)
 assert.equal(clearPose(descriptor(fixture('open'),0)),null)
})

test('An idle veto needs a covered class. Navigation aliases preserve direction',()=>{
 const p={label:'idle',confidence:.97,stable:true,covered:['idle','prev']}
 assert.ok(veto(p,'prev'));assert.ok(!veto(p,'next'))
 assert.ok(!veto({...p,confidence:NaN},'prev'))
 for(const type of ['back','prev','forward','next']){
  assert.equal(motionEvent([{type:'up'},{type}]),['back','prev'].includes(type)?'prev':'next')
 }
 assert.equal(motionEvent([{type:'click'}]),null)
})

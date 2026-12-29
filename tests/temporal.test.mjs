import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './fixtures.mjs';
import {IntentFilter,temporalPolicy} from '../web/temporal.mjs';
import {GestureEngine} from '../web/gestures.mjs';

test('Intent filter needs consecutive matching frames AND a minimum elapsed time',()=>{
  assert.deepEqual(JSON.parse(JSON.stringify(temporalPolicy)),temporalPolicy);
  const f=new IntentFilter();
  for(const label of ['point','pinch','v','prev','next']){
    f.reset();
    assert.equal(f.update(label,0),'unknown');
    assert.equal(f.update(label,12),'unknown');
    assert.equal(f.update(label,27),'unknown');
    assert.equal(f.update(label,28),label);
    assert.equal(f.update(label,52),label);
    assert.equal(f.update('unknown',86),'unknown');
    assert.equal(f.update(label,120),'unknown');
    assert.equal(f.update(label,154),label);
    assert.equal(f.update('idle',190),'idle');
    assert.equal(f.update(label,224),'unknown');
    assert.equal(f.update('invalid',260),'unknown');
  }
});

test('Label changes, invalid clocks, resets and gaps never reuse an earlier decision',()=>{
  const f=new IntentFilter();
  assert.equal(f.update('prev',0),'unknown');
  assert.equal(f.update('next',40),'unknown');
  assert.equal(f.update('next',80),'next');
  assert.equal(f.update('next',231),'unknown');
  assert.equal(f.update('next',271),'next');
  assert.equal(f.update('next',271),'unknown');
  assert.equal(f.update('next',311),'unknown');
  assert.equal(f.update('next',275),'unknown');
  assert.equal(f.update('next',NaN),'unknown');
  assert.equal(f.update('next',Infinity),'unknown');
  assert.equal(f.update('next',400),'unknown');
  assert.equal(f.update('next',440),'next');
  f.reset();
  assert.equal(f.update('next',480),'unknown');
});

test('Single false labels surrounded by natural motion all abstain',()=>{
  for(const label of ['point','pinch','v','next','prev']){
    for(let index=0;index<30;index++){
      const f=new IntentFilter();
      const result=Array.from({length:30},(_,i)=>f.update(i===index?label:'unknown',i*40));
      assert.ok(result.every(s=>s==='unknown'));
    }
  }
});

function rig(dt=33){
  const engine=new GestureEngine(),events=[];
  let t=0;
  function feed(pose,n=1,intent=pose,extra={}){
    let result;
    for(let i=0;i<n;i++){
      const {x=.5,y=.55,side='Right',mode='desktop'}=extra;
      const hands=pose?[{...fixture(pose,x,y),handed:side}]:[];
      result=engine.update(hands,t,{intent,mode});
      events.push(...result.events);
      t+=dt;
    }
    return result;
  }
  return {engine,feed,events,jump:ms=>{t+=ms},commands:()=>events.map(e=>e.type).filter(x=>x!=='move')};
}

test('Uncertain or resting hands cannot move a cursor, even with index extended',()=>{
  const r=rig();
  r.feed('point',8);
  assert.ok(r.events.some(e=>e.type==='move'));
  r.events.length=0;
  for(const veto of ['unknown','idle','v','prev','next']){
    r.feed('point',6,veto,{x:.53});
    r.feed('point',1,'point',{x:.54});
  }
  assert.deepEqual(r.events,[]);
});

test('Profiled taps still work at 16–96 ms per frame and require confirmed release',()=>{
  for(const dt of [16,33,40,65,96]){
    const r=rig(dt);
    const p=r.feed('point',8);
    r.feed('pinch',Math.max(2,Math.ceil(65/dt)));
    r.feed('point',1);
    assert.deepEqual(r.commands(),[]);
    r.feed('point',5);
    assert.deepEqual(r.commands(),['click']);
    assert.equal(r.events.find(e=>e.type==='click').x,p.x);
  }
});

test('An isolated pinch, vetoed contact or missing release pose cannot click or drag',()=>{
  for(const veto of ['idle','unknown']){
    for(const contactFrames of [1,3]){
      const r=rig();
      r.feed('point',10);r.feed('pinch',contactFrames);
      r.feed('pinch',19,veto);r.feed('point',8);
      assert.deepEqual(r.commands(),[]);
    }
    const r=rig();
    r.feed('point',10);r.feed('pinch',3);r.feed('point',12,veto);r.feed('point',6);
    assert.deepEqual(r.commands(),[]);
  }
  const q=rig();
  q.feed('point',8);
  const last=q.feed('point',1,'point',{x:.53});
  const unconfirmed=q.feed('pinch',1,'pinch',{x:.53});
  assert.equal(unconfirmed.x,last.x);
  assert.equal(unconfirmed.visible,false);
  q.feed('point',10);
  assert.deepEqual(q.commands(),[]);
});

test('Release or tracking interruption never leaves a profiled drag held',()=>{
  for(const end of ['unknown','idle','open','missing','stall','swap','mode','profile','reset']){
    const r=rig();
    r.feed('point',8);r.feed('pinch',18);
    assert.deepEqual(r.commands(),['down']);
    if(end==='unknown'||end==='idle')r.feed('pinch',1,end);
    if(end==='open')r.feed('open',1,'unknown');
    if(end==='missing')r.feed(null);
    if(end==='stall'){r.jump(130);r.feed('pinch')}
    if(end==='swap')r.feed('pinch',1,'pinch',{side:'Left'});
    if(end==='mode')r.feed('pinch',1,'pinch',{mode:'slides'});
    if(end==='profile')r.feed('pinch',1,null);
    if(end==='reset')r.events.push(...r.engine.reset());
    assert.deepEqual(r.commands(),['down','up'],end);
    r.feed('point',8);
    assert.deepEqual(r.commands(),['down','up'],end);
  }
});

test('Interrupted profile input cannot reuse a previous pointing target',()=>{
  for(const gap of ['loss','stall','idle','switch','open']){
    const r=rig();
    r.feed('point',8);
    if(gap==='loss')r.feed(null);
    if(gap==='stall')r.jump(128);
    if(gap==='idle')r.feed('point',1,'idle');
    if(gap==='switch')r.feed('point',1,null);
    if(gap==='open')r.feed('open',1,'unknown');
    r.feed('pinch',4);r.feed('point',8);
    assert.deepEqual(r.commands(),[],gap);
  }
});

test('Personal filter retains geometric right click, double click and stop',()=>{
  const r=rig();
  r.feed('point',8);r.feed('right',5,'unknown');r.feed('point',8);
  r.feed('pinch',3);r.feed('point',4);r.feed('pinch',3);r.feed('point',4);
  r.feed('open',40,'unknown');
  assert.deepEqual(r.commands(),['right','click','click','pause']);
});

test('Stable wheel agreement and legacy thumb predictions never advance a slide',()=>{
  const r=rig();
  r.feed('v',8,'unknown');
  r.feed('v',1,'v',{y:.49});
  r.feed('v',7,'idle');
  assert.deepEqual(r.events,[]);
  r.feed('v',9);r.feed('v',5,'v',{y:.49});
  assert.ok(r.commands().includes('wheel'));
  const s=rig();
  const slides={mode:'slides'};
  s.feed('prev',15,'next',slides);
  s.feed('next',8,'idle',slides);
  s.feed('next',1,'next',slides);
  s.feed('next',11,'unknown',slides);
  assert.deepEqual(s.events,[]);
  s.feed('next',28,'next',slides);
  s.feed('fist',10,'idle',slides);
  s.feed('prev',27,'prev',slides);
  s.feed('open',32,'idle',slides);
  assert.deepEqual(s.commands(),['pause']);
});

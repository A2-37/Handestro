// Run with node --test tests/gestures.test.mjs. No camera or OS input needed.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {GestureEngine,inspectHand} from '../web/gestures.mjs';

import {fixture} from './fixture.mjs';
function rig(opts={},step=33) {
  const engine=new GestureEngine();
  const events=[];
  let t=0;
  function feed(pose,n=1,x=.5,y=.55,size=.115) {
    let result;
    for(let i=0;i<n;i++) {
      result=engine.update(Array.isArray(pose)?pose:[fixture(pose,x,y,size)],t,opts);
      t+=step;
      events.push(...result.events);
    }
    return result;
  }
  return {engine,events,feed,jump:dt=>t+=dt,commands:()=>events.map(e=>e.type).filter(t=>t!=='move')};
}
test('Pointing mirrors the index and maps the calibrated area',()=>{
  const h=fixture();
  const a=inspectHand(h);
  assert.equal(a.x,1-h.lm[8][0]);
  assert.equal(a.side,'Right');
  assert.equal(a.y,h.lm[8][1]);
  const z={x0:.3,x1:.7,y0:.2,y1:.6};
  const q=rig({zone:z}).feed('point',10);
  assert.ok(q.visible);
  assert.ok(Math.abs((a.x-.3)/.4-q.x)<1e-6);
  assert.ok(Math.abs((a.y-.2)/.4-q.y)<1e-6);
});
test('Pointer rejects small oscillations and reaches the edges',()=>{
  const r=rig({smoothing:.6});
  const p=r.feed('point',10);
  for(let i=0;i<40;i++)assert.equal(r.feed('point',1,.5+.0005*(-1)**i).x,p.x);
  for(let i=0;i<8;i++)r.feed('point',1,.5+.04*i);
  assert.ok(r.feed('point',1,.82).x>.94);
  assert.equal(r.feed('point',20,.82).x,1);
  assert.deepEqual(r.commands(),[]);
});
for(const dt of [16,33,65,96]) test('Point, tap, release at '+dt+' ms/frame',()=>{
  const r=rig({},dt);
  const target=r.feed('point',8);
  r.feed('pinch',Math.max(2,Math.ceil(95/dt)));
  r.feed('point',4);
  assert.deepEqual(r.commands(),['click']);
  const ev=r.events.find(e=>e.type==='click');
  assert.equal(ev.x,target.x);assert.equal(ev.y,target.y);
});
test('Second pinch generates another click on the original icon',()=>{
  const r=rig();
  r.feed('point',8);r.feed('pinch',3);r.feed('point',4,.504);
  r.feed('pinch',3,.504);r.feed('point',4,.504);
  const clicks=r.events.filter(e=>e.type==='click');
  assert.deepEqual(r.commands(),['click','click']);
  assert.deepEqual(clicks[0],clicks[1]);
});
test('No click from entering the frame pinched or from a single bad frame',()=>{
  const r=rig();
  r.feed('pinch',16);r.feed('point',10);r.feed('pinch');r.feed('point',6);
  assert.deepEqual(r.commands(),[]);
});
test('A deliberate middle pinch opens one menu, never a drag',()=>{
  for(const right of [true,false]){
    const r=rig({right});
    r.feed('point',7);r.feed('right',5);r.feed('point',8);
    assert.deepEqual(r.commands(),right?['right']:[]);
  }
});
test('Folding fingers, resting a thumb against tucked fingers and making fists cannot click',()=>{
  const r=rig();
  const h=fixture();h.lm[4]=h.lm[12];
  r.feed('point',7);r.feed([h],5);r.feed('point',6);
  r.feed('fist',7);r.feed('point',7);r.feed('pinch',4);r.feed('fist',5);
  r.feed('point',6);r.feed('next',9);r.feed('prev',9);
  assert.deepEqual(r.commands(),[]);
});
test('3D depth can disprove projected fingertip overlap',()=>{
  const h=fixture('pinch');
  h.world=h.lm.map(([x,y])=>[(x-.5)*16/9*.7,(y-.5)*.7,0]);
  h.world[4][2]=.055;
  assert.ok(inspectHand(h).gap>.5);
  const r=rig();r.feed('point',7);r.feed([h],4);r.feed('point',7);
  assert.deepEqual(r.commands(),[]);
});
test('Sustained and moving pinches initiate one drag and release with no click',()=>{
  for(const n of [5,17]){
    const r=rig();const initial=r.feed('point',8);
    r.feed('pinch',n);
    const p=r.feed('pinch',5,.56);
    assert.ok(p.x>initial.x);
    r.feed('point',8,.56);
    assert.deepEqual(r.commands(),['down','up']);
  }
});
test('Drag is fail-closed on occlusion, multiple hands, disabling, hand swap, and mode change',()=>{
  for(const reason of ['loss','wrong','swap','gap','two','mode','off','reset','corrupt','jump','open']) {
    const opts={};const r=rig(opts);
    r.feed('point',6);r.feed('pinch',16);assert.deepEqual(r.commands(),['down']);
    const h=fixture('pinch');
    switch(reason){
      case 'loss': r.feed([]);break;
      case 'wrong':opts.hand='Left';r.feed([h]);break;
      case 'swap':h.handed='Left';r.feed([h]);break;
      case 'gap':r.jump(450);r.feed([h]);break;
      case 'two':r.feed([h,h]);break;
      case 'mode':opts.mode='slides';r.feed([h]);break;
      case 'off':opts.drag=false;r.feed([h]);break;
      case 'reset':r.events.push(...r.engine.reset());break;
      case 'corrupt':h.lm[5][0]=NaN;r.feed([h]);break;
      case 'jump':r.feed('pinch',1,.78);break;
      case 'open':r.feed('open');break;
    }
    r.feed('point',7);
    assert.deepEqual(r.commands(),['down','up'],reason);
  }
});
test('V pose scrolls in signed wheel steps and never generates clicks',()=>{
  const r=rig();
  r.feed('v',7);assert.deepEqual(r.commands(),[]);
  r.feed('v',5,.5,.46);r.feed('v',5,.5,.56);r.feed('fist',5);
  assert.ok(r.events.some(e=>e.type==='wheel' && e.delta>0));
  assert.ok(r.events.some(e=>e.type==='wheel' && e.delta<0));
  assert.ok(r.events.every(e=>e.type==='wheel' && Math.abs(e.delta)<=3));
});
test('Brief open hands cannot pause and a held palm pauses exactly once',()=>{
  for(const mode of ['slides','desktop']){
    const r=rig({mode});
    r.feed('open',18);r.feed([]);r.feed('open',10);
    assert.deepEqual(r.commands(),[]);
    r.feed('open',44);assert.deepEqual(r.commands(),['pause']);
  }
});
test('Thumb poses never trigger slides, even when held or rearmed',()=>{
  for(const size of [.05,.14]){
    const r=rig({mode:'slides'});const feed=(p,n)=>r.feed(p,n,.5,.5,size);
    feed('next',6);feed('fist',8);feed('side',20);feed('v',20);feed('point',10);
    assert.deepEqual(r.events,[]);
    feed('next',24);feed([],3);feed('next',22);feed('prev',19);
    assert.deepEqual(r.events,[]);
    feed('fist',8);feed('prev',25);
    assert.deepEqual(r.events,[]);
  }
});
test('Slide commands are isolated from desktop and vice versa',()=>{
  const r=rig({mode:'slides'});
  for(const pose of ['point','pinch','point','right','v','fist'])r.feed(pose,10);
  assert.deepEqual(r.events,[]);
});
test('Malformed input and ambiguous hands never emit commands',()=>{
  const r=rig();
  for(const bad of [null,{lm:[]},{lm:Array(21).fill([0,0,0])},{...fixture(),score:.2}]){
    r.feed([bad],6);r.feed([fixture(),fixture('pinch')],4);
  }
  assert.deepEqual(r.events,[]);
});
test('Gradual closing and opening preserves tap targets without firing on relaxed poses',()=>{
  for(const pose of ['pinch','right','fist','open','side','v']) {
    for(const frames of [2,4,6,8,10]) {
      const r=rig();const p=r.feed('point',12);
      function morph(from,to){
        const a=fixture(from),b=fixture(to);
        for(let i=1;i<frames;i++){
          const lm=a.lm.map((v,j)=>v.map((base,k)=>base+(b.lm[j][k]-base)*i/frames));
          r.feed([{...a,lm}]);
        }
      }
      morph('point',pose);r.feed(pose,4);morph(pose,'point');r.feed('point',8);
      const expected=pose==='pinch'?['click']:pose==='right'?['right']:[];
      assert.deepEqual(r.commands(),expected,pose+' '+frames);
      if(expected.length){
        const command=r.events.find(e=>e.type===expected[0]);
        assert.equal(command.x,p.x);
        assert.equal(command.y,p.y);
      }
    }
  }
});
test('Losing one sample during a pinch cancels a pending click',()=>{
  const r=rig();
  r.feed('point',8);r.feed('pinch',3);r.feed([]);r.feed('pinch',3);r.feed('point',8);
  assert.deepEqual(r.commands(),[]);
});
test('Hand setting selects anatomical labels supplied by the bundled worker',()=>{
  for(const hand of ['Left','Right']){
    const r=rig({hand});
    const h={...fixture(),handed:hand};
    assert.equal(r.feed([h],7).visible,true);
    h.handed=hand==='Left'?'Right':'Left';
    assert.equal(r.feed([h],7).visible,false);
  }
});

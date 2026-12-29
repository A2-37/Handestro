import test from 'node:test';
import assert from 'node:assert/strict';
import {GestureEngine} from '../web/gestures.mjs';
import {sample,accept,fit,predict,validModel,labels} from '../web/learn.mjs';

// Deterministic raw 21-landmark hands. Derived from the gesture engine's
// synthetic fixtures, with independent offsets, camera roll and jitter.
const palm = [
  [0,0],[-.35,-.2],[-.6,-.45],[-.8,-.65],[-.95,-.85],
  [-.3,-.95],[-.35,-1.35],[-.37,-1.6],[-.38,-1.85],
  [0,-1],[0,-1.45],[0,-1.72],[0,-1.98],
  [.27,-.93],[.3,-1.33],[.32,-1.57],[.33,-1.80],
  [.5,-.8],[.58,-1.1],[.63,-1.3],[.67,-1.48],
];
function fixture(pose='point',x=.5,y=.55,s=.115,aspect=16/9){
  let p=palm.map(([x,y])=>[x,y]);
  const curl=i=>{
    const [a,b]=p[i];
    p[i+1]=[a,b-.25];p[i+2]=[a*.9,b+.12];p[i+3]=[a*.85,b+.32];
  };
  if(pose!=='open') {curl(13);curl(17);if(pose!=='v')curl(9);}
  if(['fist','next','prev','side'].includes(pose)) {
    curl(5);p[3]=[-.45,-.6];p[4]=[-.12,-.72];
  }
  if(pose==='pinch'){p[8]=[-.45,-1.27];p[4]=[-.5,-1.26];}
  if(pose==='right'){p[12]=[-.24,-1.3];p[4]=[-.29,-1.31];}
  if(pose==='next'||pose==='prev'){
    p[2]=[-.65,-.7];p[3]=[-.74,-1.24];p[4]=[-.8,-1.85];
    if(pose==='prev')p=p.map(([x,y])=>[x,-y]);
  }
  if(pose==='side'){p[3]=[-.9,-.43];p[4]=[-1.2,-.5];}
  const lm=p.map(([i,j])=>[1-(x+i*s/aspect),y+(j+.55)*s,0]);
  return {lm,handed:'Right',score:.95};
}
function synthetic(seed=1,world=false) {
  let state=seed*187;
  const rand=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/2**32)-.5;
  const a=16/9;
  const captures=[];
  for(const round of [1,2,3])for(const label of labels){
    const pose=label==='idle'?'fist':label;
    const scale=.082+rand()*.068;
    const angle=rand()*.42;
    const co=Math.cos(angle),si=Math.sin(angle);
    const dx=.5+rand()*.31,dy=.52+rand()*.16;
    const offset=palm.map(()=>[rand()*.065,rand()*.065]);
    const frames=[];
    for(let i=0;i<15;i++){
      const hand=fixture(pose,.5,.5,1,1);
      hand.lm=hand.lm.map(([x,y],j)=>{
        const xx=x-.5+rand()*.023+offset[j][0];
        const yy=y-.5+rand()*.023+offset[j][1];
        return [dx+scale*(xx*co-yy*si)/a,dy+scale*(xx*si+yy*co),rand()*.001];
      });
      if(world)hand.world=hand.lm.map(([x,y,z])=>[(x-dx)*a*.08/scale,(y-dy)*.08/scale,z]);
      const f=sample(hand,a);
      assert.ok(f);
      frames.push(f);
    }
    captures.push({round,label,frames});
  }
  return captures;
}
const base=synthetic();

test('Admission is prompt-aware and rejects low quality/noncommand confusion',()=>{
  for(const name of labels){
    const hand=fixture(name==='idle'?'fist':name);
    for(const prompt of labels)assert.equal(accept(prompt,hand),name===prompt,name+' '+prompt);
    for(const bad of [null,{},fixture('open'),{...hand,score:.13},fixture('point',.5,.5,.016)]){
      assert.equal(accept(name,bad),false);
    }
  }
  assert.equal(sample(null),null);
  assert.equal(sample({...fixture(),lm:[[1,2,3]]}),null);
});
test('Features invariant to translation, size and horizontal reflection',()=>{
  const f=sample(fixture());
  const h=fixture('point',.29,.64,.096);
  h.lm=h.lm.map(([x,y,z])=>[1-x,y,z]);
  sample(h).forEach((v,j)=>assert.ok(Math.abs(f[j]-v)<1e-8));
});
test('Genuine sensor depth distinguishes an occluded thumb from a pinch',()=>{
  const h=fixture('pinch');
  assert.ok(accept('pinch',h));
  h.world=h.lm.map(([x,y])=>[(x-.5)*16/9*.7,(y-.5)*.7,0]);
  h.world[4][2]=.06;
  assert.ok(!accept('pinch',h));
});
test('Fit learns a JSON-serializable personal model and recognizes independent holds',()=>{
  const result=fit(base);
  assert.ok(result.passed,JSON.stringify(result.details));
  assert.equal(result.correct,6);
  assert.equal(result.trainingFrames,180);
  assert.equal(result.validationFrames,90);
  const m=JSON.parse(JSON.stringify(result.model));
  assert.ok(validModel(m));
  for(const c of base.filter(c=>c.round===3)){
    const p=predict(m,c.frames[1]);
    assert.equal(p.label,c.label);
    assert.ok(p.confidence>0&&p.confidence<=1);
  }
  assert.deepEqual(fit([...base].reverse()).model,m);
  assert.notDeepEqual(fit(synthetic(2)).model,m);
});
test('Changing the test clips cannot change fitted centers, widths or radii',()=>{
  const a=fit(base);
  const changed=base.slice(0,12).concat(synthetic(8).slice(12));
  const b=fit(changed);
  assert.ok(b.passed);
  assert.deepEqual(a.model,b.model);
});
test('Missing, duplicated, frozen, invalid, short or mislabeled captures fail closed',()=>{
  for(const mutate of [
    a=>a.pop(), a=>a[0].round=3, a=>a[12].frames=a[0].frames,
    a=>a[12].frames=a[0].frames.slice().reverse(), a=>a[7].frames.fill(a[7].frames[0]),
    a=>a[0].frames[1][2]=Infinity, a=>a[1].frames.length=6,
    a=>a[1].frames=synthetic(2)[2].frames, a=>a[0].label='invalid'
  ]){
    const cases=structuredClone(base);mutate(cases);
    const r=fit(cases);assert.equal(r.passed,false);assert.equal(r.model,null);
  }
});
test('A single false command in independent idle clip blocks activation',()=>{
  const a=structuredClone(base);a[17].frames[9]=synthetic(3)[0].frames[0];
  const r=fit(a);
  assert.equal(r.passed,false);
  assert.deepEqual(r.errors,['idle']);
  assert.equal(r.details.at(-1).falseCommands,1);
  assert.equal(r.model,null);
});
test('An unseen validation command substitution must not pass by abstaining',()=>{
  const a=structuredClone(base);a[14].frames=synthetic(8)[5].frames;
  const r=fit(a);
  assert.deepEqual(r.errors,['v']);assert.equal(r.model,null);
});
test('Unknown, malformed, out-of-range and midpoint features abstain',()=>{
  const m=fit(base).model;
  const [a,b]=m.classes.map(c=>c.prototypes[0]);
  for(const f of [null,[],a.map(()=>4),a.map((x,j)=>(x+b[j])/2),[NaN,...a.slice(1)],sample(fixture('open'))]){
    assert.equal(predict(m,f).label,'unknown');
  }
  for(const invalid of [null,{}, {...m,widths:a.map(()=>0)},{...m,classes:[...m.classes].reverse()}])
    assert.equal(predict(invalid,a).label,'unknown');
});
test('Synthetic multi-session check on 24 independent fixtures, alternating 2D and 3D',t=>{
  let passed=0,correct=0,total=0,errors=0;
  for(let user=1;user<=24;user++){
    const r=fit(synthetic(user,user%2));
    passed+=Number(r.passed);correct+=r.correct;total+=r.total;
    errors+=r.details.reduce((s,d)=>s+d.falseCommands,0);
  }
  t.diagnostic(JSON.stringify({syntheticSessions:24,passed,correct,total,errors}));
  assert.ok(passed>=23);assert.equal(errors,0);
});

test('The trained model confirms real engine commands only with valid gesture sequences',()=>{
  const m=fit(base).model;
  for(const mode of ['desktop','slides']){
    const engine=new GestureEngine(),events=[];
    let t=0;
    function feed(name,n,opts={}) {
      const h=fixture(name);
      for(let i=0;i<n;i++){
        const intent=predict(m,sample(h)).label;
        events.push(...engine.update([h],t+=33,{mode,intent,...opts}).events.map(e=>e.type));
      }
    }
    feed('point',10);feed('pinch',4);feed('point',8);
    feed('next',24);feed('fist',12);feed('prev',22);
    feed('open',32,{intent:'unknown'});
    assert.deepEqual(events.filter(e=>e!=='move'),mode==='slides'?['pause']:['click','pause']);
  }
});
test('Veto blocks a false activation but never traps a running drag',()=>{
  const e=new GestureEngine();
  let t=0;
  const out=[];
  function run(name,n,intent) {
    for(let i=0;i<n;i++)out.push(...e.update([fixture(name)],t+=30,{intent}).events.filter(q=>q.type!=='move').map(q=>q.type));
  }
  run('point',8,'point');run('pinch',5,'idle');run('point',8,'point');
  assert.deepEqual(out,[]);
  run('pinch',19,'pinch');run('point',4,'unknown');
  assert.deepEqual(out,['down','up']);
});

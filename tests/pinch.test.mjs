import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './fixtures.mjs';
import {steps,variants} from '../web/assessment.mjs';
import {accept,fit,pinchGeometry,predict,recommendedPinchGap,safeNegative,sample,
  validateProfile,validModel} from '../web/learn.mjs';

// These skeletons are synthetic. The uploaded report has counts and timing,
// no measurements that would identify the actual user's hand geometry.
const aspect=16/9;
function features(pose,seed,roll=0,opening=0,depth=false){
  const size=.076+.015*Math.cos(seed*.7);
  const h=fixture(pose,.5,.5,size,aspect);
  // Increase thumb-index spacing while preserving the other fingers.
  h.lm[4][0]+=opening*size/aspect;
  const a=roll+.002*Math.cos(seed);
  h.lm=h.lm.map(([x,y],j)=>{
    const xx=(x-.5)*aspect+size*.002*Math.sin(seed*(j+1));
    const yy=y-.5+size*.002*Math.cos(seed*(j+1));
    return [.5+(xx*Math.cos(a)-yy*Math.sin(a))/aspect,
      .5+xx*Math.sin(a)+yy*Math.cos(a),0];
  });
  if(depth)h.world=h.lm.map(([x,y])=>[(x-.5)*aspect*.08/size,(y-.5)*.08/size,0]);
  const f=sample(h,aspect);
  assert.ok(f);
  return f;
}
function session(depth=false){
  return [1,2,3].flatMap(round=>steps.map((step,j)=>{
    const idle=variants.includes(step),times=Array.from({length:idle?46:30},(_,i)=>i*40);
    return {round,label:idle?'idle':step,variant:idle?step:undefined,times,
      frames:times.map((_,i)=>features(idle?'fist':step,round*500+j*50+i,0,0,depth))};
  }));
}
const get=(data,key,round=3)=>data.find(c=>c.round===round&&(c.variant||c.label)===key);
const change=(clip,seed,roll,opening,depth=false)=>{
  clip.frames=clip.times.map((_,i)=>features('pinch',seed+i,roll,opening,depth));
};
// Reference for the old nearest-prototype decision on a common fitted model.
// This isolates the two decision rules, without relying on an old binary.
function nearestOnly(model,f){
  const [a,b]=model.classes.map(c=>({
    ...c,d:Math.min(...c.prototypes.map(p=>Math.sqrt(f.reduce((s,n,j)=>
      s+((n-p[j])/model.widths[j])**2,0)/f.length)))
  })).sort((a,b)=>a.d-b.d);
  return b.d<=.0001||a.d>a.radius||1-a.d/b.d<(b.label==='idle'?.24:.16)?'unknown':a.label;
}

test('A 30-frame rolled pinch and a 46-frame open near-pinch use the same geometry check in test and live predictions',()=>{
  for(const depth of [false,true]){
    const clips=session(depth),base=fit(clips).model;
    const pinch=get(clips,'pinch'),talk=get(clips,'talk');
    change(pinch,5000,1.15,0,depth);
    change(talk,6000,0,.33,depth);
    assert.ok(pinch.frames.every(f=>nearestOnly(base,f)==='unknown'));
    assert.ok(talk.frames.every(f=>nearestOnly(base,f)==='pinch'));
    const r=fit(clips);
    assert.deepEqual(r.model,base);
    assert.equal(r.passed,true);
    const contact=r.details.find(d=>d.step==='pinch');
    const speech=r.details.find(d=>d.step==='talk');
    assert.equal(contact.diagnostics.recoveredPinch,30);
    assert.equal(contact.matched,30);assert.equal(contact.filtered.matched,29);
    assert.equal(speech.diagnostics.nearestPinch,46);
    assert.equal(speech.diagnostics.geometryVetoes,46);
    assert.equal(speech.diagnostics.unknownReasons.pinchGap,46);
    assert.equal(speech.abstained,46);assert.equal(speech.matched,0);
    assert.equal(speech.filtered.falseCommands,0);
    assert.ok(pinch.frames.every(f=>predict(base,f).label==='pinch'));
    assert.ok(talk.frames.every(f=>predict(base,f).label==='unknown'));
  }
});

test('Talking while genuinely pinched still fails. Unknown contacts cannot be relabelled using test prompts',()=>{
  const clips=session(),base=fit(clips).model;
  change(get(clips,'pinch'),7000,1.58,0);
  change(get(clips,'talk'),8000,0,0);
  const r=fit(clips);
  assert.equal(r.correct,7);assert.deepEqual(r.errors,['pinch','talk']);
  assert.equal(r.model,null);assert.equal(r.filteredFalseFrames,45);
  assert.equal(r.details[1].abstained,30);
  assert.equal(r.details[5].confusedWith.pinch,46);
  assert.equal(r.details[5].diagnostics.contactFrames,46);
  assert.equal(r.details[5].diagnostics.geometryVetoes,0);
  const retry=validateProfile(base,clips.slice(-9));
  assert.deepEqual(r.details,retry.details);
  // Keep the active pose exactly as natural as the talk pose.
  change(get(clips,'pinch'),8100,0,0);
  const identical=fit(clips);
  assert.deepEqual(identical.errors,['talk']);
  assert.equal(identical.model,null);
});

test('The larger training quantile calibrates contact within bounds, independent of the third round',()=>{
  const clips=session();
  assert.equal(recommendedPinchGap(fit(clips).model),.20);
  change(get(clips,'pinch',1),7000,0,.12);
  change(get(clips,'pinch',2),8000,0,.16);
  const m=fit(clips).model;
  assert.ok(validModel(m));
  assert.ok(m.pinchLimit>.26&&m.pinchLimit<.28);
  const f=features('pinch',9100,0,.225);
  assert.equal(pinchGeometry(f),'contact');
  assert.equal(pinchGeometry(f,m.pinchLimit),'pinchGap');
  assert.equal(predict(m,f).label,'unknown');
  change(get(clips,'pinch'),9600,0,.10);
  assert.deepEqual(fit(clips).model,m);
  change(get(clips,'pinch',1),7100,0,.24);
  assert.equal(fit(clips).model.pinchLimit,.32);
  const prior=structuredClone(m);
  delete prior.pinchLimit;
  assert.ok(validModel(prior));assert.ok(recommendedPinchGap(prior)<=.32);
  for(const bad of [0,.18,.34,NaN,null]){
    assert.ok(!validModel({...m,pinchLimit:bad}));
    assert.equal(predict({...m,pinchLimit:bad},f).label,'unknown');
  }
});

test('Close fists, middle-finger contact and apparent contact from depth do not become left pinches',()=>{
  assert.equal(pinchGeometry(null),'invalid');
  assert.equal(pinchGeometry(sample(fixture('fist'))),'pinchShape');
  assert.equal(pinchGeometry(sample(fixture('right'))),'pinchGap');
  assert.ok(safeNegative(sample(fixture('fist'))));
  assert.ok(!safeNegative(sample(fixture('pinch'))));
  const h=fixture('pinch');
  h.world=h.lm.map(([x,y])=>[(x-.5)*aspect*.7,(y-.5)*.7,0]);
  h.world[4][2]=.035;
  assert.equal(pinchGeometry(sample(h)),'pinchGap');
  assert.ok(!accept('pinch',h));
  const clips=session();
  change(get(clips,'talk',1),6700,0,0);
  assert.equal(fit(clips).model,null);
});

test('Ambiguous nearest poses abstain, and per-clip summaries are aggregate counts without sensor data',()=>{
  const clips=session(), m=fit(clips).model;
  m.classes.at(-1).prototypes[0]=m.classes[1].prototypes[0].slice();
  m.classes.at(-1).prototypes[1]=m.classes[1].prototypes[1].slice();
  const r=validateProfile(m,clips.slice(-9));
  assert.equal(r.details[1].diagnostics.ambiguityCount,30);
  assert.equal(r.details[1].diagnostics.recoveredPinch,0);
  assert.equal(r.details[1].passed,false);
  for(const d of r.details){
    const a=d.diagnostics;
    assert.ok(a.gapP10<=a.gapMedian&&a.gapMedian<=a.gapP90);
    assert.equal(Object.values(a.unknownReasons).reduce((s,n)=>s+n,0),d.abstained);
    assert.equal(a.pinchLimit,m.pinchLimit);
    assert.ok(Object.values(a).every(v=>!Array.isArray(v)));
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './fixtures.mjs';
import {fit,labels,predict,safeNegative,sample,validModel} from '../web/learn.mjs';

const variants = {talk:'fist',hair:'open',scratch:'side',lower:'loose'};
function feature(pose){
  const h=fixture(pose);
  if(pose==='loose')h.lm.splice(13,8,...fixture('open').lm.slice(13));
  return sample(h);
}
// The perturbations make all captures distinct but reproducible. Test
// placement against training data rather than inferring webcam accuracy.
function session(){
  const clips=[];
  for(const round of [1,2,3]){
    for(const name of [...labels.slice(0,-1),...Object.keys(variants)]){
      const tag=variants[name]?{label:'idle',variant:name}:{label:name};
      const source=feature(variants[name]||name);
      const times=Array.from({length:30},(_,i)=>40*i);
      const frames=times.map((_,i)=>source.map((x,j)=>
        x+.002*Math.sin((clips.length*31+i+1)*(j+1))));
      clips.push({round,...tag,frames,times});
    }
  }
  return clips;
}

test('Natural training permits relaxed variations but excludes clear commands',()=>{
  for(const name of Object.values(variants))assert.equal(safeNegative(feature(name)),true,name);
  for(const name of [...labels.slice(0,-1),'right'])assert.equal(safeNegative(feature(name)),false,name);
  for(const f of [[],null,Array(15),[NaN,...feature('fist').slice(1)]])assert.equal(safeNegative(f),false);
});

test('Each motion is represented, even when a single clip has two distinct phases',()=>{
  const clips=session();
  const hair=clips.find(c=>c.variant==='hair');
  for(let i=0;i<15;i++)hair.frames[i]=feature('fist').map((x,j)=>x+.002*Math.cos(i+j));
  const result=fit(clips);
  assert.ok(result.passed,result.reason);
  const m=JSON.parse(JSON.stringify(result.model));
  assert.ok(validModel(m));
  const idle=m.classes.at(-1);
  assert.equal(idle.prototypes.length,9);
  assert.ok(idle.prototypes.every(p=>clips.some(c=>c.round<3&&c.label==='idle'&&
    c.frames.some(f=>f.every((x,j)=>x===p[j])))));
  for(const pose of Object.values(variants))assert.equal(predict(m,feature(pose)).label,'idle',pose);
  for(const pose of labels.slice(0,-1))assert.equal(predict(m,feature(pose)).label,pose);
  // Reordering the inputs must not change the model.
  assert.deepEqual(fit(clips.reverse()).model,m);
});

test('Changing held-out negatives cannot move the model, and training negatives cannot rescale active classes',()=>{
  const clips=session();
  const first=fit(clips).model;
  assert.ok(first);
  for(const rec of clips.filter(c=>c.round===3&&c.variant)){
    for(const f of rec.frames)f[11]+=.01;
  }
  assert.deepEqual(fit(clips).model,first);
  for(const rec of clips.filter(c=>c.round<3&&c.variant)){
    for(let i=0;i<rec.frames.length;i++)rec.frames[i][11]+=.15*Math.sin(i);
  }
  const second=fit(clips).model;
  assert.ok(second);
  assert.deepEqual(second.widths,first.widths);
  assert.deepEqual(second.classes.slice(0,-1),first.classes.slice(0,-1));
  assert.notDeepEqual(second.classes.at(-1),first.classes.at(-1));
});

test('Isolated outliers cannot form a mode and an idle clip consisting of commands blocks training',()=>{
  const clips=session();
  const lower=clips.find(c=>c.variant==='lower');
  lower.frames[2]=feature('open');
  lower.frames[3]=feature('next');
  const m=fit(clips).model;
  assert.ok(m);
  assert.equal(m.classes.at(-1).prototypes.length,8);
  assert.equal(predict(m,feature('next')).label,'next');
  lower.frames=lower.frames.map((_,i)=>feature('point').map((x,j)=>x+.001*Math.cos(i+j)));
  assert.equal(fit(clips).model,null);
  // This near-V shape passes the general shape check but lies within
  // the learned active V cluster and cannot become a negative prototype.
  lower.frames=lower.frames.map((_,i)=>feature('v').map((x,j)=>j===6?.31:x+.001*Math.cos(i+j)));
  assert.ok(lower.frames.every(safeNegative));
  assert.equal(fit(clips).model,null);
});

test('Extended models reject sparse, oversized or missing prototype arrays',()=>{
  const good=fit(session()).model;
  assert.ok(validModel(good));
  for(const edit of [
    m=>delete m.classes.at(-1).prototypes[4],
    m=>m.classes.at(-1).prototypes.length=2,
    m=>m.classes.at(-1).prototypes=Array(25).fill(feature('fist')),
    m=>m.classes[0].prototypes.push(feature('point')),
    m=>m.version='ElPilot-personal-1'
  ]){
    const bad=structuredClone(good);edit(bad);
    assert.equal(validModel(bad),false);
    assert.equal(predict(bad,feature('point')).label,'unknown');
  }
});

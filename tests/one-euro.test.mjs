import {test} from 'node:test';
import assert from 'node:assert/strict';
import {OneEuroCursor} from '../web/one-euro.mjs';
import {GestureEngine} from '../web/gestures.mjs';
import {fixture} from './fixtures.mjs';

const at=(x,y=.5)=>({x,y});
const fresh=()=>{const c=new OneEuroCursor(); c.anchor(at(.5),0);return c};

test('One Euro uses elapsed seconds, filtered velocity and a shared diagonal cutoff',()=>{
  for(const ms of [16,40,96]) {
    const c=fresh(), dt=ms/1000;
    c.follow(at(.6,.4),ms,.42,0);
    const accepted=.1-.48*(.00085+.00265*.42)/Math.SQRT2;
    const v=accepted/dt/(1+1/(2*Math.PI*dt));
    const hz=1/(2*Math.PI*.096)+(64-16*.42)*v*Math.SQRT2;
    const offset=accepted/(1+1/(2*Math.PI*hz*dt));
    assert.ok(Math.abs(c.x-(.5+offset))<1e-10);
    assert.ok(Math.abs(c.y-(.5-offset))<1e-10);
  }
});

test('Synthetic 25 Hz jitter is attenuated, smoothing strength and hand distance matter',()=>{
  function rms(smoothing,far) {
    let seed=923,sum=0;
    const c=fresh();
    // Deterministic ±0.8% noise around a stationary index. Ignore warm-up.
    for(let i=0;i<1024;i++) {
      seed=(1664525*seed+1013904223)>>>0;
      c.follow(at(.5+.008*(2*seed/2**32-1)),(i+1)*40,smoothing,far);
      if(i>=24)sum+=(c.x-.5)**2;
    }
    return 1920*Math.sqrt(sum/1000);
  }
  const nominal=rms(.42,0);
  assert.ok(nominal<4.2); // v12.3 with the same sequence measured 4.53 px
  assert.ok(rms(1,0)<nominal && nominal<rms(0,0));
  assert.ok(rms(.42,1)<nominal);
});

test('Speed response preserves fast sweeps, small steps accumulate and all edges remain reachable',()=>{
  const c=fresh();
  c.follow(at(.7),40);
  assert.ok((c.x-.5)/.2>.90);
  c.follow(at(.7),80);
  assert.ok((c.x-.5)/.2>.98);
  c.anchor(at(0),0);
  for(let i=1;i<=12;i++)c.follow(at(i*.3*.040),i*40);
  assert.ok(Math.abs(.144-c.x)*1920<9); // v12.3 measured 15.38 px at .30 widths/s
  for(const dt of [16,40,96]) {
    c.anchor(at(.5),0);
    for(let i=1;i<=60;i++)c.follow(at(.5+i*.0002),i*dt);
    assert.ok(c.x>.507);
    for(const edge of [0,1]) {
      for(let i=1;i<=30;i++)c.follow(at(edge,1-edge),c.t+dt,1,1);
      assert.deepEqual(c.point(),at(edge,1-edge));
    }
  }
});

test('Anchor, stale stream and non-monotonic timestamps discard previous velocity',()=>{
  for(const mode of ['anchor',0,-1,231]) {
    const c=fresh();
    c.follow(at(.9),40);
    if(mode==='anchor') c.anchor(at(.5),40);
    else c.follow(at(.5),40+mode);
    const ref=fresh();
    assert.deepEqual(c.point(),ref.point());
    c.follow(at(.504),c.t+40);
    ref.follow(at(.504),40);
    assert.deepEqual(c.point(),ref.point());
  }
});

test('A pinch after a sweep freezes the last stable target until click and reacquires cleanly',()=>{
  const engine=new GestureEngine();
  let t=0;
  const update=(pose,x)=>engine.update(pose?[fixture(pose,x)]:[],t+=40,{smoothing:.42});
  for(let i=0;i<6;i++)update('point',.4+i*.03);
  let stable;
  for(let i=0;i<8;i++)stable=update('point',.55);
  for(let i=0;i<4;i++){
    const out=update('pinch',.55);
    assert.deepEqual(out.events,[]);
    assert.equal(out.x,stable.x);
  }
  assert.deepEqual(update('point',.55).events,[{type:'click',x:stable.x,y:stable.y}]);
  update(null);
  for(let i=0;i<3;i++)update('point',.4);
  const h=fixture('point',.4);
  assert.equal(update('point',.4).x,(1-h.lm[8][0]-.24)/.52);
});

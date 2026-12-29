// One Euro filter (Casiez, Roussel & Vogel, 2012). Units are normalized screen
// dimensions and seconds. Both axes share one cutoff to preserve diagonals.
const alpha = (hz,dt) => 1 / (1 + 1 / (2 * Math.PI * hz * dt));
const clamp = v => Math.min(1,Math.max(0,v));

export class OneEuroCursor {
  constructor() { this.anchor({x:.5,y:.5},-Infinity); }
  anchor(q,t) {
    this.x=this.tx=q.x; this.y=this.ty=q.y;
    this.t=t;
    this.vx=this.vy=0;
    this.prev=null; this.noise=0; this.dx=this.dy=0;
  }
  point() { return {x:this.x,y:this.y}; }

  follow(goal,t,smoothing=.42,far=0) {
    const dt=(t-this.t)/1000;
    if (!(dt>0 && dt<=.230)) return this.anchor(goal,t);
    this.t=t;

    // Keep the small reversal-aware dead band from the previous cursor. Test
    // against the last accepted target, so deliberate tiny steps accumulate.
    if (this.prev) {
      const dx=goal.x-this.prev.x, dy=goal.y-this.prev.y;
      const length=Math.hypot(dx,dy);
      const sample=dx*this.dx+dy*this.dy<0 && length<.022 ? Math.min(.009,length) : 0;
      this.noise+=(sample-this.noise)*(1-Math.exp(-dt/(sample>this.noise ? .140 : .690)));
      this.dx=dx; this.dy=dy;
    }
    this.prev={x:goal.x,y:goal.y};
    const band=.00085+.00265*smoothing+.0012*far+Math.min(.0025,.5*this.noise);
    const d=Math.hypot(goal.x-this.tx,goal.y-this.ty);
    const gain=d>band ? 1-.48*band/d : 0;
    const tx=goal.x===0 || goal.x===1 ? goal.x : this.tx+(goal.x-this.tx)*gain;
    const ty=goal.y===0 || goal.y===1 ? goal.y : this.ty+(goal.y-this.ty)*gain;

    // Low-pass signed velocity first. Back-and-forth noise cancels before
    // the speed controls the position cutoff. Reanchoring clears momentum.
    const av=alpha(1,dt);
    this.vx+=av*((tx-this.tx)/dt-this.vx);
    this.vy+=av*((ty-this.ty)/dt-this.vy);
    this.tx=tx; this.ty=ty;
    const minHz=1/(2*Math.PI*(.012+.20*smoothing+.025*far));
    const beta=64-16*smoothing;
    const a=alpha(minHz+beta*Math.hypot(this.vx,this.vy),dt);
    this.x=clamp(Math.abs(this.x-tx)<.00039 ? tx : this.x+(tx-this.x)*a);
    this.y=clamp(Math.abs(this.y-ty)<.00054 ? ty : this.y+(ty-this.y)*a);
  }
}

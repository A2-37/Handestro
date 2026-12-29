// One filter per live stream, or per isolated validation clip. No look-ahead.
// Requiring both a frame count and elapsed time avoids trusting a burst of
// near-simultaneous predictions. An uncertain frame never repeats an old pose.
export const temporalPolicy = Object.freeze({
  minFrames: 2,
  minSpanMs: 28,
  maxGapMs: 150
});

const active = new Set(['point','pinch','v','next','prev']);

export class IntentFilter {
  constructor(){ this.reset(); }

  reset() {
    this.candidate=null;
    this.count=0;
    this.start=this.last=-Infinity;
  }

  update(label,t) {
    if(!Number.isFinite(t) || t<=this.last){
      this.reset();
      return 'unknown';
    }
    if(!active.has(label)){
      this.reset();
      this.last=t;
      return label==='idle'?'idle':'unknown';
    }
    if(label!==this.candidate || t-this.last>temporalPolicy.maxGapMs){
      this.candidate=label;
      this.start=t;
      this.count=0;
    }
    this.last=t;
    this.count++;
    return this.count>=temporalPolicy.minFrames && t-this.start>=temporalPolicy.minSpanMs
      ? label : 'unknown';
  }
}

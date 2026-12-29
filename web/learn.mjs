import {pointShape} from './pointing.mjs';
import {isSwipe} from './swipe.mjs'
// The local classifier learns on independent clips, not shuffled adjacent frames.
// The third round never contributes to the class prototypes, scales or radii.
// A prediction is a veto/confirmation for the geometry engine, not an OS command.
import {inspectHand} from './gestures.mjs';
import {assess,steps,stepKey} from './assessment.mjs';

export const labels=Object.freeze(['point','pinch','v','next','prev','idle']);
const legacyVersion='ElPilot-personal-1', version='ElPilot-personal-2';
const motionVersion='ElPilot-personal-3'
const staticLabels=labels.filter(l=>!isSwipe(l))
const idleClips=8, maxPerClip=3;
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const norm=(p,i,j)=>Math.hypot(p[i][0]-p[j][0],p[i][1]-p[j][1],p[i][2]-p[j][2]);
const validWorld=p=>Array.isArray(p)&&p.length===21&&p.every(a=>
  Array.isArray(a)&&a.length>=3&&a.slice(0,3).every(Number.isFinite));
// Approximate natural feature widths. Regularizing the learned feature scales
// stops near-static hand holds from making sub-pixel jitter decisive.
const prior=[.25,.27,.32,.33,.21,.34,.32,.29,.31,.34,.41,.19,.20,.25,.27];
const validFeature=f=>Array.isArray(f)&&f.length===prior.length&&
  prior.every((_,i)=>Number.isFinite(f[i])&&Math.abs(f[i])<=5);

function vector(hand,aspect,a) {
  const p=hand.lm,w=hand.world;
  const len=(i,j)=>Math.hypot((p[i][0]-p[j][0])*aspect,p[i][1]-p[j][1]);
  const d=validWorld(w)?norm(w,0,9):0;
  const dist=d>=.025&&d<=.2?(i,j)=>norm(w,i,j):len;
  const palm=Math.max(dist(0,9),.87*dist(5,17));
  const fingers=[5,9,13,17];
  if(!(palm>0)||fingers.some(i=>dist(0,i)<.22*palm))return null;
  const straight=i=>dist(i,i+3)/Math.max(.01*palm,
    dist(i,i+1)+dist(i+1,i+2)+dist(i+2,i+3));
  const dy=p[2][1]-p[4][1];
  const features=[
    ...fingers.map(i=>dist(0,i+3)/dist(0,i)),
    a.gap,a.middleGap,dist(8,12)/palm,dist(4,0)/palm,
    dy/a.size,dy/Math.max(len(2,4),.10*a.size),(a.palmY-p[4][1])/a.size,
    straight(5),straight(9),straight(1),dist(5,8)/palm
  ];
  pointShape(features,hand,aspect,a,d>=.025&&d<=.2,palm);
  return validFeature(features)?features:null;
}

function inspect(hand,aspect) {
  if(!Number.isFinite(hand?.score)||hand.score<.52||hand.score>1||
      !Number.isFinite(aspect)||aspect<.2||aspect>5)return null;
  const a=inspectHand(hand,aspect);
  if(!a||a.size<.027||a.size>.68)return null;
  return a;
}

// Neither screen position, wrist coordinates, camera images nor session IDs
// are features. Mirroring leaves distances and vertical direction unchanged.
export function sample(hand,aspect=16/9) {
  const a=inspect(hand,aspect);
  return a?vector(hand,aspect,a):null;
}

// Broad shape checks to keep incorrect prompts out of the training set.
// These checks are deliberately separate from predict().
function plausible(label,f) {
  const [i,m,r,l,gap,mg,spread,reach,rise,dir,height,,,thumb,chord]=f;
  const point=i>1.34&&m<1.43&&r<1.50&&l<1.50&&gap>.46;
  const pinch=gap<.43&&mg>.33&&reach>.77&&spread>.23&&(i>1.04||chord>.4);
  const v=i>1.37&&m>1.37&&r<1.5&&l<1.5&&spread>.28&&gap>.44&&mg>.43;
  const thumbSign=[i,m,r,l].filter(x=>x<1.4).length>=3 &&
    Math.max(i,m,r,l)<1.53&&Math.abs(rise)>.34&&Math.abs(dir)>.57&&
    Math.abs(height)>.35&&Math.sign(rise)===Math.sign(height)&&gap>.32&&thumb>.62
      ? Math.sign(rise):0;
  if(label==='point')return point&&!v&&(mg>.35||m<1.04);
  if(label==='pinch')return pinch;
  if(label==='v')return v;
  if(label==='next')return thumbSign===1;
  if(label==='prev')return thumbSign===-1;
  return label==='idle'&&!point&&!pinch&&!v&&!thumbSign&&
    !(i>1.40&&m>1.40&&r>1.40&&l>1.40);
}

// These limits describe shape, never intent. Even a confirmed pose needs
// a pointer target, contact history and release in the command engine.
const minGap=.20,maxGap=.32;
function modelGap(m) {
  if(m.pinchLimit!=null)return m.pinchLimit;
  // The old format retained medians but no within-hold quantiles.
  return clamp(Math.max(...m.classes[1].prototypes.map(p=>p[4]))+.08,minGap,maxGap);
}
export function recommendedPinchGap(m) {
  return validModel(m)?modelGap(m):maxGap;
}
export function pinchGeometry(f,limit=maxGap) {
  if(!validFeature(f)||!Number.isFinite(limit)||f[4]<0)return 'invalid';
  const [i,m,r,l,gap,mg,spread,reach]=f,chord=f[14];
  if(gap>clamp(limit,minGap,maxGap))return 'pinchGap';
  // Replicate the applicable contact conditions of inspectHand() in
  // palm-normalized feature space. A fist or middle pinch is not contact.
  const folded=Math.max(i,m,r,l)<1.30&&i<1.13&&chord<.59;
  if(folded||mg<=.37||mg-gap<.12||spread<=.28||reach<=.85||
     (i<=1.08&&chord<=.43))return 'pinchShape';
  return 'contact';
}

// Only for *training* natural movements. Accept relaxed, moving and open
// hands, including borderline poses that would fail the old idle prompt.
// Keep deliberate command shapes out. A second guard in learnIdle compares
// the remaining examples to this particular user's active poses.
export function safeNegative(f) {
  if(!validFeature(f))return false;
  const [i,m,r,l,gap,mg,spread,,rise,dir,height,,,thumb]=f;
  const bent=r<1.39&&l<1.39;
  const point=i>1.43&&m<1.39&&bent&&gap>.46;
  const v=i>1.46&&m>1.46&&bent&&spread>.32&&gap>.46;
  const pinch=pinchGeometry(f)==='contact';
  const right=i>1.40&&bent&&m>1.04&&mg<.37&&gap>.46&&spread>.40;
  const tilted=[i,m,r,l].filter(x=>x<1.30).length>=3 &&
    Math.max(i,m,r,l)<1.44&&Math.abs(rise)>.41&&Math.abs(dir)>.66&&
    Math.abs(height)>.42&&rise*height>0&&gap>.39&&thumb>.82;
  return !(point||v||pinch||right||tilted);
}

export function accept(label,hand,aspect=16/9) {
  const a=inspect(hand,aspect);
  if(!a||a.open||hand.score<.57||a.size<.036)return false;
  const f=vector(hand,aspect,a);
  if(!f||!plausible(label,f))return false;
  if(label==='idle')return !a.tilt&&!a.aim&&!a.v&&!(a.rightShape&&a.middleGap<.37);
  if(label==='pinch')return a.leftShape&&pinchGeometry(f)==='contact';
  return true;
}

function quantile(values,q=.5) {
  const sorted=values.slice().sort((a,b)=>a-b);
  const at=(sorted.length-1)*q,lo=Math.floor(at);
  return sorted[lo]+(sorted[Math.ceil(at)]-sorted[lo])*(at-lo);
}
const center=frames=>prior.map((_,i)=>quantile(frames.map(f=>f[i])));
function distance(a,b,widths,freeRoll=false) {
  let sum=0;
  for(let i=0;i<widths.length;i++){
    if(freeRoll&&i>=8&&i<=10)continue;
    sum+=((a[i]-b[i])/widths[i])**2;
  }
  return Math.sqrt(sum/widths.length);
}

// A single componentwise median can lie between different finger shapes
// and resemble a command that was never performed. Instead select observed
// examples in dense neighborhoods. Each clip contributes up to three modes,
// regardless of duration. Sparse outliers cannot introduce their own mode.
function learnIdle(clips,active,widths) {
  const prototypes=[],spreads=[];
  for(const {frames} of clips){
    let pool=frames.filter(f=>active.every(c=>c.prototypes.every(
      p=>distance(f,p,widths)>.5*c.radius)));
    const minSupport=Math.max(3,Math.ceil(frames.length*.10));
    const selected=[];
    for(let k=0;k<maxPerClip&&pool.length>=minSupport;k++){
      let best=null,support=0,cost=Infinity;
      for(const p of pool){
        let n=0,sum=0;
        for(const f of pool){
          const d=distance(f,p,widths);
          if(d<=.74){n++;sum+=d;}
        }
        if(n>support||(n===support&&sum<cost)){best=p;support=n;cost=sum;}
      }
      if(support<minSupport)break;
      selected.push(best.slice());
      pool=pool.filter(f=>distance(f,best,widths)>.74);
    }
    if(!selected.length)return null;
    prototypes.push(...selected);
    spreads.push(quantile(frames.map(f=>Math.min(...selected.map(
      p=>distance(f,p,widths)))),.8));
  }
  return {label:'idle',prototypes,radius:clamp(.68+quantile(spreads)*.60,.72,1.02)};
}

function train(clips,motion=false) {
  const classesInRound=motion?staticLabels:labels;
  // Legacy input has two rounds of six. Extended input adds three further
  // idle clips per round. Do not let mutable negative poses set feature scales
  // or active class radii, even if one of those captures is much longer.
  const extended=clips.length===2*(classesInRound.length-1)+idleClips;
  const core=clips.slice(0,2*classesInRound.length);
  const centers=core.map(c=>center(c.frames));
  const names=extended?classesInRound.slice(0,-1):classesInRound;
  const widths=prior.map((base,j)=>{
    const spread=core.flatMap(({frames,label},i)=>extended&&label==='idle'?[]:
      [quantile(frames.map(f=>Math.abs(f[j]-centers[i][j])),.8)]);
    const drift=names.map((_,i)=>Math.abs(centers[i][j]-centers[i+classesInRound.length][j]));
    return clamp(base*.90+quantile(spread)*.65+quantile(drift)*.4,base*.90,base*1.5);
  });
  const classes=names.map((label,i)=>{
    const pair=[i,i+classesInRound.length];
    const prototypes=pair.map(j=>centers[j]);
    const noise=Math.max(...pair.map(j=>quantile(
      clips[j].frames.map(f=>distance(f,centers[j],widths)),.9)));
    const between=distance(...prototypes,widths);
    const radius=clamp(.64+noise*.65+between*.4,.72,1.26);
    return {label,prototypes,radius};
  });
  if(extended){
    const background=clips.filter(c=>c.label==='idle');
    if(background.length!==idleClips)return null;
    const idle=learnIdle(background,classes,widths);
    if(!idle)return null;
    classes.push(idle);
  }
  const model={version:motion?motionVersion:extended?version:legacyVersion,widths,classes};
  if(extended){
    // Each training hold counts equally. No validation samples or
    // negative labels influence this operating point.
    const high=core.filter(c=>c.label==='pinch')
      .map(c=>quantile(c.frames.map(f=>f[4]),.90));
    model.pinchLimit=clamp(Math.max(...high)+.06,minGap,maxGap);
  }
  return model;
}

export function validModel(m){
  const expected=m?.version===motionVersion?staticLabels:labels;
  return (m?.version===legacyVersion||m?.version===version||m?.version===motionVersion)&&
    (!Object.hasOwn(m,'pinchLimit')||(Number.isFinite(m.pinchLimit)&&
      m.pinchLimit>=minGap&&m.pinchLimit<=maxGap))&&
    Array.isArray(m.widths)&&m.widths.length===prior.length&&
    prior.every((w,i)=>Number.isFinite(m.widths[i])&&m.widths[i]>=.90*w&&m.widths[i]<=1.5*w)&&
    Array.isArray(m.classes)&&m.classes.length===expected.length&&expected.every((label,i)=>{
      const c=m.classes[i];
      if(c?.label!==label||!Number.isFinite(c.radius)||c.radius<.72||c.radius>1.26||
        !Array.isArray(c.prototypes))return false;
      const n=c.prototypes.length;
      if(m.version!==legacyVersion&&label==='idle'){
        if(n<idleClips||n>idleClips*maxPerClip||c.radius>1.02)return false;
      }else if(n!==2)return false;
      for(const p of c.prototypes)if(!validFeature(p))return false;
      return true;
    });
}

// A small amount of wrist roll can shift several orientation features
// while leaving finger contact unchanged. Allow a bounded correction only
// if the same learned pinch is already the unambiguous nearest class and
// its rotation-invariant shape still matches one actual training hold.
function styleMatch(m,f,first,margin,limit){
  if(first.label!=='pinch'||margin<.28||first.d>Math.min(1.12,first.radius+.22)||
     f[4]>Math.min(.20,.85*limit)||f[5]<.48||f[6]<.36||f[7]<.95||
     Math.max(f[1],f[2],f[3])>=1.47)return false;
  return m.classes[1].prototypes.some(p=>{
    let sum=0;
    for(let j=0;j<f.length;j++){
      if(j>=8&&j<=10)continue;
      sum+=((f[j]-p[j])/m.widths[j])**2;
    }
    return Math.sqrt(sum/12)<=.43;
  });
}

function classify(m,f,limit){
  const reject=(reason,nearest)=>({label:'unknown',confidence:0,reason,nearest});
  // Thumb height and vertical angle encode wrist roll. A clearly directed
  // pointer may be horizontal, even for a profile learned upright. Remove
  // the same roll penalties for every class, including the negative class.
  const freeRoll=plausible('point',f)&&f[0]>1.46&&f[5]>.42&&f[11]>.82&&f[14]>.60;
  const ranked=m.classes.map(c=>({
    label:c.label,radius:c.radius,
    d:Math.min(...c.prototypes.map(p=>distance(p,f,m.widths,freeRoll)))
  })).sort((a,b)=>a.d-b.d);
  const [first,second]=ranked;
  // Reject ambiguous pairs, particularly ones close to the negative class.
  if(second.d<=.0001)return reject('ambiguous',first.label);
  const margin=1-first.d/second.d;
  if(margin<(second.label==='idle'?.24:.16))return reject('ambiguous',first.label);
  const recovered=first.d>first.radius;
  if(recovered&&!styleMatch(m,f,first,margin,limit))return reject('distance',first.label);
  // Resting hands can resemble the point prototype during speech. Require
  // the same open thumb-index gap and finger posture as in training, without
  // extending the temporal filter or delaying a deliberate pointer release.
  if(first.label==='point'&&!plausible('point',f))return reject('pointShape',first.label);
  if(first.label==='pinch'){
    const shape=pinchGeometry(f,limit);
    if(shape!=='contact')return reject(shape,first.label);
  }
  // Similarity, not a calibrated probability.
  return {label:first.label,nearest:first.label,recovered,
    confidence:clamp(.60*margin+.40*Math.max(0,1-first.d/first.radius),0,1)};
}
export function predict(m,f){
  if(!validFeature(f)||!validModel(m))return {label:'unknown',confidence:0};
  const {label,confidence}=classify(m,f,modelGap(m));
  return {label,confidence};
}

function diagnostics(clip,predictions,pinchLimit){
  const gaps=clip.frames.map(f=>f[4]);
  const q=p=>Number(quantile(gaps,p).toFixed(4));
  const unknownReasons={invalid:0,ambiguous:0,distance:0,pinchGap:0,pinchShape:0,pointShape:0};
  let recoveredPinch=0,nearestPinch=0,contactFrames=0;
  for(const f of clip.frames){
    const p=predictions.get(f);
    if(p.reason)unknownReasons[p.reason]++;
    if(p.recovered)recoveredPinch++;
    if(p.nearest==='pinch')nearestPinch++;
    if(pinchGeometry(f,pinchLimit)==='contact')contactFrames++;
  }
  const contact=clip.contact||{}
  return {...contact,pinchLimit,gapMedian:q(.5),gapP10:q(.1),gapP90:q(.9),
    geometryVetoes:unknownReasons.pinchGap+unknownReasons.pinchShape,
    ambiguityCount:unknownReasons.ambiguous,recoveredPinch,unknownReasons,nearestPinch,contactFrames};
}

function failure(reason,errors=[],total=9){
  return {model:null,passed:false,correct:0,total,errors,details:[],reason,trainingFrames:0,validationFrames:0};
}

// In v12.2 only the first two rounds are used to learn. The held-out
// captures have no expected-pose prefilter. A saved model can also be
// tested alone without refitting or altering the stored profile.
function evaluate(records,existing,checkOnly){
  const legacy=!checkOnly&&Array.isArray(records)&&records.length===18&&
    records.every(r=>r && r.variant==null && r.times==null);
  const plan=legacy?labels:steps;
  const rounds=checkOnly?[3]:[1,2,3];
  const fail=(reason,step)=>failure(reason,step?[step]:[],plan.length);
  if(checkOnly&&!validModel(existing))return fail('Kayıtlı profil kullanılamıyor.');
  if(!Array.isArray(records)||records.length!==rounds.length*plan.length)
    return fail('Her adım için ayrı bir kayıt gerekiyor.');
  const motion=records.some(c=>c?.swipe===true)
  const training=[],extra=[],test=[],seen=new Set();
  for(const round of rounds)for(const step of plan){
    const natural=!labels.includes(step);
    const label=natural?'idle':step;
    const rec=records.find(r=>r?.round===round&&r.label===label&&stepKey(r)===step&&
      (natural?r.variant===step:r.variant==null));
    if(motion&&isSwipe(step)){
      if(!rec?.swipe||!Number.isInteger(rec.n)||rec.n<4||!Number.isFinite(rec.durationMs)||
        !Array.isArray(rec.transitions)||rec.transitions.some(e=>!isSwipe(e.type)||!Number.isFinite(e.atMs)||
          e.atMs<0||e.atMs>rec.durationMs))return fail('Süpürme kaydı eksik.',step)
      if(round<3&&(rec.transitions.length!==1||rec.transitions[0].type!==step))
        return fail('Süpürme yönünü tekrar dene.',step)
      if(round===3)test.push(rec)
      continue
    }
    if(!rec||!Array.isArray(rec.frames)||rec.frames.length<8||rec.frames.length>240)
      return fail('Kayıt eksik veya çok kısa.',step);
    if(!legacy&&(!Array.isArray(rec.times)||rec.times.length!==rec.frames.length||
      !rec.frames.every((_,i)=>Number.isFinite(rec.times[i])&&rec.times[i]>=0&&(!i||rec.times[i]>rec.times[i-1]))))
      return fail('Kare zamanları geçersiz.',step);
    if(rec.breaks!=null&&(!Array.isArray(rec.breaks)||rec.breaks.some(i=>!Number.isInteger(i)||i<=0||i>=rec.frames.length)))
      return fail('Takip aralığı geçersiz.',step);
    const distinct=new Set(),frames=[];
    let reused=0;
    for(const f of rec.frames){
      if(!validFeature(f))return fail('Geçersiz el ölçümü.',step);
      const key=f.map(n=>n.toFixed(6)).join(',');
      if(seen.has(key))reused++;
      else if(!distinct.has(key)){distinct.add(key);frames.push(f)}
    }
    if(distinct.size<5||reused>=rec.frames.length*.25)
      return fail('Tekrarlanan görüntü algılandı. Pozu yeniden göster.',step);
    for(const key of distinct)seen.add(key);
    if(round<3){
      const negative=natural&&!legacy;
      const clean=frames.filter(f=>negative?safeNegative(f):
        plausible(label,f)&&(legacy||label!=='pinch'||pinchGeometry(f)==='contact'));
      if(clean.length<Math.max(5,(negative?.5:.7)*frames.length))
        return fail('Hareket, eğitim adımıyla uyuşmuyor.',step);
      const target=negative&&step!=='talk'?extra:training;
      target.push({round,label,variant:rec.variant,frames:clean});
    }else{
      // Preserve the full temporal sequence. Removing a neutral frame could
      // incorrectly turn two isolated spikes into one sustained prediction.
      if(!legacy&&reused)return fail('Sınamada başka bir kaydın aynısı bulundu.',step);
      test.push(legacy?{round,label,frames}:rec);
    }
  }
  const samples=training.concat(extra);
  const model=checkOnly?existing:train(samples,motion);
  if(!validModel(model))return fail('Doğal hareketleri komutlardan ayıramadım. Elini gevşeterek doğal hareketleri tekrar göster.','idle');
  // Classify once without exposing the requested step to the predictor.
  // Only aggregate values leave the process. A failed model stays unsaved.
  const limit=modelGap(model),predictions=new Map();
  const report=assess(test,samples.reduce((n,c)=>n+c.frames.length,0),model,(m,f)=>{
    const p=classify(m,f,limit);predictions.set(f,p);
    // An old six-class model can still veto a mouse command. Its two
    // thumb labels have no slide meaning when assessing a motion session.
    return motion&&isSwipe(p.label)?{label:'unknown'}:p;
  },checkOnly);
  report.details.forEach((d,i)=>{if(!d.swipe)d.diagnostics=diagnostics(test[i],predictions,limit)});
  return report;
}
export function fit(records){return evaluate(records,null,false)}
export function validateProfile(model,records){return evaluate(records,model,true)}

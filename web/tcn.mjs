// Local, supervised replay classifier. It receives one past-only fixed-rate
// feature sequence per episode. A prediction is evidence, never an input event.
export const STEPS=16, WIDTH=24
export const LABELS=Object.freeze(['idle','point','pinch','v','next','prev'])
const VERSION='ElPilot-TCN-1', H=12, DILATIONS=[1,2,4,8], MAX_ROWS=1024
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
const vector=(a,n,lo,hi)=>{
 if(!Array.isArray(a)||a.length!==n)return false
 for(let i=0;i<n;i++)if(!Number.isFinite(a[i])||a[i]<lo||a[i]>hi)return false
 return true
}
export function validSequence(x){
 if(!Array.isArray(x)||x.length!==STEPS)return false
 for(let i=0;i<STEPS;i++)if(!vector(x[i],WIDTH,-16,16))return false
 return true
}
const key=v=>Number.isSafeInteger(v)||(typeof v==='string'&&v.length>0&&v.length<=160)
export function validExample(row){
 return !!row&&key(row.id)&&key(row.group)&&LABELS.includes(row.y)&&validSequence(row.x)&&
  (row.role===undefined||row.role==='train'||row.role==='test')&&
  (row.auto===undefined||typeof row.auto==='boolean')&&!(row.auto&&row.role==='test')
}

// Four causal kernel-2 layers have a receptive field of 1+1+2+4+8=16.
// Each kernel stores [current, delayed, bias]. No wrap-around or future
// padding. The final state feeds a softmax head over covered classes.
let head=0
const layers=DILATIONS.map((d,i)=>{
 const input=i?H:WIDTH, stride=2*input+1, start=head
 head+=H*stride
 return {input,stride,start,d}
})
const parameterCount=k=>head+k*(H+1)
export function validModel(m){
 const names=m?.labels
 if(m?.version!==VERSION||!Array.isArray(names)||names.length<2||names.length>LABELS.length||names[0]!=='idle')return false
 for(let i=1;i<names.length;i++)if(LABELS.indexOf(names[i])<=LABELS.indexOf(names[i-1]))return false
 return vector(m.center,WIDTH,-16,16)&&vector(m.scale,WIDTH,.07999,16.001)&&
    vector(m.weights,parameterCount(names.length),-16,16)
}

const floats=n=>new Float64Array(n)
function normalize(m,x){
 const z=floats(STEPS*WIDTH)
 for(let i=0;i<STEPS;i++)for(let j=0;j<WIDTH;j++)
  z[i*WIDTH+j]=clamp((x[i][j]-m.center[j])/m.scale[j],-4,4)
 return z
}
function memory(k){
 return {hidden:layers.map(()=>floats(STEPS*H)),p:floats(k)}
}
function forward(w,x,work){
 const {hidden,p}=work
 for(let l=0;l<layers.length;l++){
  const {input,stride,start,d}=layers[l]
  const a=l?hidden[l-1]:x,b=hidden[l]
  for(let t=0;t<STEPS;t++){
   const now=t*input, past=(t-d)*input
   for(let j=0;j<H;j++){
    const base=start+j*stride
    let sum=w[base+stride-1]
    for(let i=0;i<input;i++)sum+=w[base+i]*a[now+i]
    if(t>=d)for(let i=0;i<input;i++)sum+=w[base+input+i]*a[past+i]
    b[t*H+j]=Math.tanh(sum)
   }
  }
 }
 const last=hidden[hidden.length-1], pos=(STEPS-1)*H
 let max=-Infinity,total=0
 for(let c=0;c<p.length;c++){
  const start=head+c*(H+1)
  let logit=w[start+H]
  for(let i=0;i<H;i++)logit+=last[pos+i]*w[start+i]
  p[c]=logit;max=Math.max(max,logit)
 }
 for(let c=0;c<p.length;c++)total+=p[c]=Math.exp(p[c]-max)
 for(let c=0;c<p.length;c++)p[c]/=total
 return p
}
function classify(m,x,work){
 const p=forward(m.weights,normalize(m,x),work)
 let top=0
 const probabilities={}
 for(let i=0;i<p.length;i++){
  if(p[i]>p[top])top=i
  probabilities[m.labels[i]]=p[i]
 }
 return {label:m.labels[top],confidence:p[top],probabilities}
}
export function predict(m,x){
 return validModel(m)&&validSequence(x)?classify(m,x,memory(m.labels.length)):null
}

// Exact backpropagation through every causal convolution. Accumulate gradients
// from both branches before applying the preceding activation's derivative.
function backward(w,x,work,y,grad){
 const {hidden,p,errors}=work
 for(const e of errors)e.fill(0)
 const last=hidden[hidden.length-1],delta=errors[errors.length-1],pos=(STEPS-1)*H
 for(let c=0;c<p.length;c++){
  const start=head+c*(H+1),diff=p[c]-(c===y?1:0)
  grad[start+H]+=diff
  for(let i=0;i<H;i++){
   grad[start+i]+=last[pos+i]*diff
   delta[pos+i]+=w[start+i]*diff
  }
 }
 for(let l=layers.length-1;l>=0;l--){
  const {input,stride,start,d}=layers[l]
  const a=l?hidden[l-1]:x,b=hidden[l],out=errors[l],prior=errors[l-1]
  for(let t=0;t<STEPS;t++){
   const now=t*input,past=(t-d)*input
   for(let j=0;j<H;j++){
    const at=t*H+j
    if(out[at]===0)continue
    const base=start+j*stride,g=out[at]*(1-b[at]*b[at])
    grad[base+stride-1]+=g
    for(let i=0;i<input;i++){
     grad[base+i]+=a[now+i]*g
     if(prior)prior[now+i]+=w[base+i]*g
     if(t>=d){
      grad[base+input+i]+=a[past+i]*g
      if(prior)prior[past+i]+=w[base+input+i]*g
     }
    }
   }
  }
 }
}

// Corrections with the same id replace a pseudo-label. Explicit feedback
// wins even if an auto-labelled duplicate comes later. A whole episode is
// assigned to one side of the split, never one validation item per frame.
function partition(rows){
 if(!Array.isArray(rows)||rows.length>MAX_ROWS)return {reason:'invalid'}
 const byId=new Map(),groups=new Map()
 for(const r of rows){
  if(!validExample(r))return {reason:'invalid'}
  const old=byId.get(r.id)
  if(old&&(old.group!==r.group||(old.role&&r.role&&old.role!==r.role)))return {reason:'ambiguous'}
  if(!old||old.auto||!r.auto)byId.set(r.id,{...r,role:r.role??old?.role})
 }
 for(const r of byId.values()){
  const g=groups.get(r.group)??{role:null,items:new Map()}
  const role=r.auto?'train':r.role
  if(role&&g.role&&role!==g.role)return {reason:'ambiguous'}
  if(role)g.role=role
  const old=g.items.get(r.y)
  if(!old||old.auto||!r.auto)g.items.set(r.y,r)
  groups.set(r.group,g)
 }
 const bins=Object.fromEntries(LABELS.map(k=>[k,{train:[],test:[],count:0}]))
 for(const g of groups.values()){
  let fourth=false
  for(const {y} of g.items.values())if(++bins[y].count%4===0)fourth=true
  const side=g.role??(fourth?'test':'train')
  for(const r of g.items.values())bins[r.y][side].push(r)
 }
 const labels=LABELS.filter(k=>{
  const b=bins[k]
  return b.train.length>=3&&b.train.some(r=>!r.auto)&&b.test.length>=1
 })
 const train=[],test=[]
 for(const k of labels){
  // Keep recent replay bounded. Do not let a stream of self-labels evict
  // the last manually taught examples from a training batch.
  const binsForClass=bins[k].train
  const automatic=binsForClass.filter(r=>r.auto)
  const taught=binsForClass.filter(r=>!r.auto).slice(-Math.max(16,24-automatic.length))
  const slots=24-taught.length
  train.push(slots?[...taught,...automatic.slice(-slots)]:taught)
  test.push(...bins[k].test)
 }
 return {labels,train,test}
}

function fit(labels,train){
 // Balanced, training-only normalization; no validation statistics or
 // previous model parameters participate in this new fit.
 const k=labels.length,center=floats(WIDTH),scale=floats(WIDTH)
 for(const examples of train)for(const row of examples)for(const f of row.x)
  for(let j=0;j<WIDTH;j++)center[j]+=f[j]/(k*examples.length*STEPS)
 for(let j=0;j<WIDTH;j++)center[j]=clamp(center[j],-16,16)
 for(const examples of train)for(const row of examples)for(const f of row.x)
  for(let j=0;j<WIDTH;j++)scale[j]+=(f[j]-center[j])**2/(k*examples.length*STEPS)
 for(let j=0;j<WIDTH;j++)scale[j]=Math.max(.08,Math.sqrt(scale[j]))
 const normal={center,scale}
 const batches=train.map(rows=>({
  x:rows.map(r=>normalize(normal,r.x)),explicit:rows.filter(r=>!r.auto).length
 }))
 const w=floats(parameterCount(k)),grad=floats(w.length),m=floats(w.length),v=floats(w.length)
 const work={...memory(k),errors:layers.map(()=>floats(STEPS*H))}
 let seed=0x28ed1191
 const draw=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/2147483648-1}
 function init(start,stride,count){
  const range=Math.sqrt(6/(stride-1+count))
  for(let i=0;i<count;i++)for(let j=0;j<stride-1;j++)w[start+i*stride+j]=draw()*range
 }
 for(const layer of layers)init(layer.start,layer.stride,H)
 init(head,H+1,k)
 // Deterministic class-balanced mini-batches. At least half the gradients
 // come from explicit supervision, even with a full replay buffer.
 for(let step=1;step<=72;step++){
  grad.fill(0)
  for(let y=0;y<k;y++){
   const {x,explicit}=batches[y]
   for(let j=0;j<2;j++){
    const sample=x[j?step%x.length:(step-1)%explicit]
    forward(w,sample,work)
    backward(w,sample,work,y,grad)
   }
  }
  const rate=.014*Math.sqrt(1-.999**step)/(1-.9**step)
  for(let j=0;j<w.length;j++){
   const g=clamp(grad[j]/(2*k),-1,1)
   m[j]=.9*m[j]+.1*g;v[j]=.999*v[j]+.001*g*g
   w[j]-=rate*m[j]/(Math.sqrt(v[j])+1e-8)+.00002*w[j]
  }
 }
 return {version:VERSION,labels:[...labels],center:[...center],scale:[...scale],weights:[...w]}
}

function evaluate(model,rows){
 const metrics={count:rows.length,correct:0,accuracy:0,balanced:0,falseCommands:0,idleFalse:0,loss:0,perClass:{}}
 const work=memory(model.labels.length)
 for(const r of rows){
  const {label,probabilities}=classify(model,r.x,work)
  const cls=metrics.perClass[r.y]??={count:0,correct:0,recall:0}
  cls.count++
  if(label===r.y){metrics.correct++;cls.correct++}
  else if(label!=='idle'){
   metrics.falseCommands++
   if(r.y==='idle')metrics.idleFalse++
  }
  metrics.loss-=Math.log(Math.max(1e-8,probabilities[r.y]??0))
 }
 const classes=Object.values(metrics.perClass)
 for(const c of classes)c.recall=c.correct/c.count
 metrics.balanced=classes.reduce((s,c)=>s+c.recall,0)/classes.length
 metrics.accuracy=metrics.correct/metrics.count
 metrics.loss/=metrics.count
 return metrics
}

// Conservative shadow validation: fail closed on a false command. Require
// adequate recall for every represented class and no regression on any
// previously supported class. Compare both models on exactly the same rows.
function decision(before,after){
 const classes=Object.values(after.perClass)
 if(after.falseCommands)return 'unsafe'
 if(after.balanced<.85||classes.some(c=>c.recall<.75)||after.loss>.55)return 'unsafe'
 if(!before)return 'accepted'
 if(after.correct<before.correct||after.loss>before.loss+1e-9||
   Object.keys(after.perClass).some(k=>after.perClass[k].recall<before.perClass[k].recall))return 'regression'
 if(after.correct===before.correct&&after.falseCommands===before.falseCommands&&after.loss>=before.loss-.001)return 'unchanged'
 return 'accepted'
}

export function trainCandidate(examples,active=null){
 const result={accepted:false,model:null,before:null,after:null,trainCount:0,testCount:0,labels:[]}
 const reject=reason=>({...result,reason})
 if(active!=null&&!validModel(active))return reject('invalid')
 const split=partition(examples)
 if(split.reason)return reject(split.reason)
 const {labels,train,test}=split
 result.labels=labels
 result.trainCount=train.reduce((n,rows)=>n+rows.length,0)
 result.testCount=test.length
 if(active?.labels.some(k=>!labels.includes(k)))return reject('missing-class')
 if(labels[0]!=='idle'||labels.length<2)return reject('insufficient')
 const candidate=fit(labels,train)
 if(!validModel(candidate))return reject('invalid')
 result.before=active?evaluate(active,test):null
 result.after=evaluate(candidate,test)
 const reason=decision(result.before,result.after)
 if(reason!=='accepted')return reject(reason)
 return {...result,model:candidate,reason,accepted:true}
}

// Gesture recognition for a local scene. No DOM, key codes, or desktop bridge.
// Coordinates are mirrored in inspectHand. Angles are radians, zoom is a ratio.
import {inspectHand,navigationHands} from './gestures.mjs'
import {PalmSwitch,policy,palmShown} from './activation.mjs'
import {OneEuroCursor} from './one-euro.mjs'
import {SwipeEngine,observe} from './swipe.mjs'
const clip=(x,l=0,h=1)=>Math.max(l,Math.min(h,x))
const free=()=>({events:[],pose:'El bekleniyor',points:[],progress:0})
const dist=(a,b,k)=>Math.hypot((a.palmX-b.palmX)*k,a.palmY-b.palmY)
const clean=(raw,k)=>{
 if(!Array.isArray(raw)||raw.length<1||raw.length>2||!Number.isFinite(k)||k<.2||k>5)return []
 const a=raw.map(h=>Number.isFinite(h?.score)&&h.score>=.55&&h.score<=1?inspectHand(h,k):null)
 if(!a.every(v=>v&&v.side!=='any'&&v.size>=.030&&v.palmX>=0&&v.palmX<=1&&v.palmY>=0&&v.palmY<=1))return []
 if(a.length===2){
  a.sort((u,v)=>u.palmX-v.palmX)
  const [l,r]=a
  if(l.side===r.side||r.palmX-l.palmX<.085||dist(l,r,k)<1.18*Math.max(l.size,r.size)||
   Math.max(l.size,r.size)>2.4*Math.min(l.size,r.size))return []
 }
 return a
}
const center=a=>({x:(a[0].palmX+a.at(-1).palmX)/2,y:(a[0].palmY+a.at(-1).palmY)/2})
const pinched=(q,limit,holding)=>!q.open&&!q.v&&!q.tilt&&!q.folded&&q.leftShape&&
 q.middleGap>(holding ? .41 : .53)&&(q.gap<limit+(holding ? .095 : 0)||
 // Only the isolated viewer gets a more tolerant, depth-limited distant grip.
 (q.size<.115&&q.projectedGap<(holding ? .235 : .165)&&q.rawGap<.61&&q.middleGap>.53))
const open=q=>q.open&&!q.v&&!q.tilt
const spread=(q,h,t,k)=>open(q)||(!q.aim&&!q.v&&!q.folded&&!q.tilt&&q.gap>.47&&q.middleGap>.48&&!!observe(h,q,t,k)?.ready)
const dead=(x,d)=>Math.sign(x)*Math.max(0,Math.abs(x)-d)

// Strong horizontal travel, not which hand is in view, sets direction.
// A return stroke and detection noise must not turn a second page.
export class SceneSweep {
 constructor(){this.reset()}
 reset(){this.samples=[];this.lockUntil=-Infinity;this.id=''}
 clear(){this.samples=[];this.id=''}
 update(raw,t,k=16/9){
  if(!Number.isFinite(t)||t<this.lockUntil){this.clear();return null}
  const a=clean(raw,k)
  if(!a.length||!a.every(q=>spread(q,raw.find(h=>h?.handed===q.side),t,k))){this.clear();return null}
  const id=a.map(v=>v.side).join('/')
  const prev=this.samples.at(-1)
  if(prev&&(id!==this.id||t<=prev.t||t-prev.t>185||
    a.some((v,i)=>dist(v,prev.a[i],k)>Math.max(.17,1.8*v.size)))){
   this.clear()
  }
  this.id=id
  const p={...center(a),a,t}
  this.samples=this.samples.filter(q=>t-q.t<=520).slice(-36)
  this.samples.push(p)
  if(this.samples.length<4)return null
  for(let i=0;i<=this.samples.length-4;i++){
   const q=this.samples[i],dt=t-q.t
   const dx=p.x-q.x,travel=Math.abs(dx)
   if(dt<95||travel<.148||travel*1000/dt<.43||Math.abs(p.y-q.y)>travel*.78||
      a.some((v,n)=>Math.sign(dx)*(v.palmX-q.a[n].palmX)<.118))continue
   let reverse=0,drift=0
   for(let j=i+1;j<this.samples.length;j++){
    const now=this.samples[j],last=this.samples[j-1]
    reverse+=Math.max(0,Math.sign(dx)*(last.x-now.x))
    drift=Math.max(drift,Math.abs(now.y-q.y))
   }
   if(reverse>travel*.17||drift>travel*.8)continue
   this.lockUntil=t+850;this.clear()
   return dx<0?'next':'prev'
  }
  return null
 }
}

export class SceneHands {
 constructor(){
  this.switch=new PalmSwitch()
  this.stroke=new SwipeEngine()
  this.reset()
 }
 reset(){
  this.last=-Infinity;this.paused=false;this.hard=false
  this.switch.reset();this.stroke.reset();this.drop()
 }
 drop(keepStroke=false){
  if(!keepStroke)this.stroke.clear()
  this.prev=null;this.grip=null;this.vertical=null;this.pointer=null
  this.lastGroup=''
 }
 setPaused(pause,hard=false,latch=false){
  this.paused=!!pause;this.hard=this.paused&&hard
  this.switch.reset(latch);this.drop()
 }
 update(raw,t,k=16/9,opts={}){
  const o=free()
  if(!Number.isFinite(t)||t<=this.last){
   this.drop();this.switch.update([],t,k);return o
  }
  const dt=t-this.last
  if(dt>policy.gap)this.drop()
  this.last=t
  if(this.hard)return {...o,pose:'F8 ile durdu · Sürdür düğmesini kullan'}
  const sw=this.switch.update(raw,t,k)
  if(sw.action==='off'){
   this.drop();return {...o,powerOff:true,pose:'Kamera kapatıldı'}
  }
  if(sw.action==='toggle'){
   this.setPaused(!this.paused,false,true)
   return {...o,toggled:true,pose:this.paused?'Beklemede · Kamera açık':'Kontrol açık'}
  }
  raw=navigationHands(raw,k)
  const a=clean(raw,k)
  o.points=a.map(v=>({x:v.palmX,y:v.palmY}))
  // Track both sweeping and short finger strokes even when the palm turns
  // edge-on. Lifting the hand first can start vertical zoom. It must
  // not prevent subsequent purely horizontal arm travel. A sustained grip
  // still consumes the stroke, even after the fingers separate.
  let short=null
  if(this.paused||sw.latched||raw?.length>1||this.grip?.n>=2)this.stroke.clear()
  else short=this.stroke.update(raw?.[0],a[0]??null,t,k,{flick:opts.flick!==false&&this.vertical?.axis!=='zoom'})
  if(short){
   this.drop()
   this.switch.reset()
   o.events.push({type:short});o.pose=short==='next'?'Sonraki sahne':'Önceki sahne'
   return o
  }
  if(this.paused||sw.latched||sw.elapsed>=260){
   this.drop(true)
   o.progress=sw.progress
   o.pose=sw.zone==='off'?'Kamera kapanacak · İptal için elini indir':
    sw.latched?'Avucunu indir':this.paused?'Sürdürmek için avucunu ortada tut':'Bekletmek için avucunu tut'
   return o
  }
  if(!a.length){this.drop(true);return o}
  const group=a.map(q=>q.side).join('/')
  if(this.lastGroup!==group||!this.prev||a.some((q,i)=>
   dist(q,this.prev[i],k)>Math.max(.165,1.5*q.size)||Math.abs(q.size/this.prev[i].size-1)>.53))this.drop(true)
  this.lastGroup=group
  this.prev=a
  const pair=a.length===2,q=a[0],coords=center(a)
  const limit=clip(opts.limit??.34,.24,.48)
  const grabbed=a.every(v=>pinched(v,limit,!!this.grip))
  const palms=pair?a.every(v=>palmShown(raw.find(h=>h.handed===v.side),v,k)):open(q)
  const kind=pair?(palms?'pairOpen':grabbed?'pairPinch':null):grabbed?'single':null
  if(pair||!palms)this.vertical=null
  if(!kind)this.grip=null
  if(!pair&&spread(q,raw[0],t,k)){
   this.pointer=null
   const origin=this.vertical??={...coords,t,axis:'',last:coords.y}
   const x=coords.x-origin.x,y=coords.y-origin.y
   if(!origin.axis&&origin.y>.20&&origin.y<.735&&palms&&Math.abs(y)>.084&&Math.abs(y)>Math.abs(x)*2.15){
    origin.axis='zoom';this.stroke.clear()
   }
   if(origin.axis==='zoom'){
    const dy=dead(origin.last-coords.y,.004)
    if(dy!==0){
     origin.last-=dy
     o.events.push({type:'transform',yaw:0,pitch:0,scale:Math.exp(clip(dy*3.35,-.22,.22))})
    }
    o.pose='Tek el · Yakınlık'
   }else{
    if(t-origin.t>650)this.vertical=null
    o.pose='Avuç · Yana kaydır veya yukarı taşı'
   }
   return o
  }
  if(kind){
   this.pointer=null
   const z=pair?dist(a[0],a[1],k):1
   let g=this.grip
   if(!g||g.kind!==kind){
    g=this.grip={kind,since:t,n:0,...coords,z}
   }
   g.n++
   o.pose=pair?'İki el · Döndür ve büyüt':'Tek el · Döndür'
   const distant=!pair&&q.size<.112
   if(g.n<(distant?4:3)||t-g.since<(distant?112:75))return o
   const dx=dead(coords.x-g.x,.004),dy=dead(coords.y-g.y,.006)
   const dz=pair?dead(Math.log(z/g.z),.021):0
   if(dx||dy||dz){
    const alpha=1-Math.exp(-clip(dt,10,100)/46)
    // Integrate the filtered anchor, not each raw delta. Small movements add up.
    const mx=clip(dx*alpha,-.057,.057),my=clip(dy*alpha,-.09,.09),mz=clip(dz*alpha,-.20,.20)
    g.x+=mx;g.y+=my;g.z*=Math.exp(mz)
    o.events.push({type:'transform',yaw:mx*6.65,pitch:my*4.4,scale:Math.exp(mz*1.13)})
   }
   return o
  }
  if(!pair&&q.aim&&!q.v&&!q.tilt&&q.gap>limit+.09&&q.middleGap>.40){
   const z=opts.zone??{x0:.24,x1:.76,y0:.14,y1:.70}
   const goal={x:clip((q.x-z.x0)/Math.max(.18,z.x1-z.x0)),y:clip((q.y-z.y0)/Math.max(.18,z.y1-z.y0))}
   this.pointer??=new OneEuroCursor()
   this.pointer.follow(goal,t,.57,q.far)
   o.pointer=this.pointer.point();o.pose='İşaretçi'
  }else{
   this.pointer=null
   o.pose=pair?'İki avucunu da aç veya iki elinle kıstır':'İşaret et veya kıstır'
  }
  return o
 }
}

// Keep dwelling separate from pointing. A click is possible only on a
// permitted target, never on a slide background. Leave before repeating.
export class TargetHold {
 constructor(){this.reset()}
 reset(){this.pending=null;this.lock=null;this.left=null;this.last=-Infinity}
 step(id,x,y,t){
  const o={progress:0,click:false}
  if(![x,y,t].every(Number.isFinite)||t<=this.last){this.pending=null;this.left=null;return o}
  if(t-this.last>200){this.pending=null;this.left=null}
  if(t-this.last>=400)this.lock=null
  this.last=t
  if(this.lock){
   // Separate neighbours on a compact toolbar. A changing label or a new
   // button underneath a stationary finger must not repeat a click.
   const reach=id&&id!==this.lock.id ? .014 : .048
   if(Math.hypot(x-this.lock.x,y-this.lock.y)>reach){
    this.left??=t
    if(t-this.left>=160){this.lock=null;this.left=null}
   }else this.left=null
   if(this.lock)return o
  }
  if(!id){this.pending=null;return o}
  if(this.pending?.id!==id||Math.hypot(x-this.pending.x,y-this.pending.y)>.027)
    this.pending={id,x,y,t,n:0}
  const p=this.pending
  p.n++
  o.progress=clip((t-p.t)/960)
  if(o.progress>=1&&p.n>=8){
   this.lock={id,x,y};this.pending=null;o.click=true
  }
  return o
 }
}

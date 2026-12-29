// Only the stage consumes these results. In particular there is no bridge or
// desktop routing, even when reusing the familiar pointer and wheel gestures.
import {PageGestures} from './page-gestures.mjs'
import {GestureEngine,inspectHand} from './gestures.mjs'
import {PalmSwitch,policy} from './activation.mjs'
import {SceneHands} from './scene-hands.mjs'

export class ReaderHands {
 constructor(){
  this.pages=new PageGestures()
  this.pointer=new GestureEngine()
  this.scene=new SceneHands()
  this.palm=new PalmSwitch()
  this.reset()
 }
 clear(){
  this.pages.reset()
  this.pointer.reset()
  this.scene.reset()
  this.grab=this.drag=null
  this.last=-Infinity
 }
 release(){
  this.pointer.clearTrack()
  this.scene.drop()
  this.grab=this.drag=null
 }
 reset(keepPause=false){
  this.clear()
  this.paused=keepPause&&this.paused
  this.palm.reset(keepPause&&this.palm.latched)
 }
 update(hands,t,k=16/9,interactive=false){
  const idle={state:this.paused?'paused':'ready',progress:0}
  if(!Number.isFinite(t)||!Number.isFinite(k)||k<.2||k>5||!Array.isArray(hands)||t<=this.last){
   this.reset(true);return idle
  }
  if(t-this.last>policy.gap&&Number.isFinite(this.last))this.reset(true)
  this.last=t
  const palm=this.palm.update(hands,t,k)
  if(palm.action==='off'){this.reset();return {...idle,powerOff:true}}
  if(palm.action==='toggle'){
   this.clear()
   this.paused=!this.paused
   return {...idle,state:this.paused?'paused':'release'}
  }
  const holding=palm.elapsed>=300
  const hint=holding?(palm.zone==='off'?'power':'toggle'):idle.state
  if(this.paused||palm.latched)return {state:palm.latched?'release':hint,progress:palm.progress}
  const page=this.pages.update(hands,t,k)
  if(page.action||page.state!=='ready'||holding){
   this.release()
   if(page.action)this.palm.reset()
   return holding&&!page.action?{state:hint,progress:palm.progress}:page
  }
  const h=hands.length===1?hands[0]:null
  const q=h?.score>=.6&&h.score<=1?inspectHand(h,k):null
  if(!q||q.side==='any'||q.size<.035){
   this.release()
   return page
  }
  const result=this.pointer.update(hands,t,{aspect:k,right:false,drag:!interactive})
  // Pinch and release over a button selects it. Moving the hand while
  // pinched is a different gesture, and must consume the pending click.
  if(interactive&&q.leftShape&&!q.v&&!q.tilt&&!q.folded&&q.gap<.435&&q.middleGap>.41){
   const delta=this.scene.update(hands,t,k).events.find(e=>e.type==='transform')
   const g=this.scene.grip
   if(g&&g!==this.grab?.grip)this.grab={grip:g,q,turning:false}
   if(g&&delta){
    const a=this.grab.q
    if(Math.hypot((q.palmX-a.palmX)*k,q.palmY-a.palmY)>.23*a.size)this.grab.turning=true
    if(this.grab.turning){
     this.pointer.clearTrack()
     return {...idle,state:'turn',turn:{yaw:delta.yaw,pitch:delta.pitch}}
    }
   }
  }else{
   this.scene.drop()
   this.grab=null
  }
  const wheel=result.events.find(e=>e.type==='wheel')
  if(q.v||wheel){
   this.drag=null
   return {...idle,state:'scroll',wheel:wheel?.delta||0}
  }
  if(result.events.some(e=>e.type==='up'))this.drag=null
  if(!result.visible){this.drag=null;return page}
  const cursor={x:result.x,y:result.y}
  const out={...idle,state:'point',cursor}
  if(!interactive&&this.pointer.press?.drag){
   const prev=this.drag||this.pointer.press
   this.drag=cursor
   return {...out,state:'pan',pan:{x:prev.x-cursor.x,y:prev.y-cursor.y}}
  }
  this.drag=null
  if(interactive&&result.events.some(e=>e.type==='click'))return {...out,state:'press',press:cursor}
  return out
 }
}

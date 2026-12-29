// A flexed fingertip points back toward the palm. Estimate the pointing
// direction from the proximal phalanx and the next joint in image space.
// The palm scale and all lengths are in image-height units, not pixels.
const smooth=value=>{
  const t=Math.max(0,Math.min(1,value))
  return t*t*(3-2*t)
}
export function indexGuide(p,aspect,size,extension){
  const dx=i=>(p[i][0]-p[5][0])*aspect/size,dy=i=>(p[i][1]-p[5][1])/size
  const radius=i=>Math.hypot((p[i][0]-p[0][0])*aspect,p[i][1]-p[0][1])/size
  const base=radius(5),pip=radius(6),dip=radius(7),tip=radius(8)
  // A fist can also have a prominent first joint. Require a second
  // projecting joint, a distinct index, and usable direction evidence.
  if(base<.42||pip<base+.10||dip<base+.08||tip<base-.06||
    dip<Math.max(radius(11),radius(15))+.075||
    tip<radius(12)+.095||Math.hypot(dx(6),dy(6))<.145)return null
  const vx=.70*dx(6)+.30*dx(7),vy=.70*dy(6)+.30*dy(7)
  const length=Math.hypot(vx,vy)
  if(length<.16||length>.88)return null
  // Ease into a virtual tip at a typical index length. Do not perturb
  // the original tip, filter or gain when the finger is straight.
  const chord=Math.hypot(dx(8),dy(8))
  const arc=Math.hypot(dx(6),dy(6))+Math.hypot(dx(7)-dx(6),dy(7)-dy(6))
           +Math.hypot(dx(8)-dx(7),dy(8)-dy(7))
  if(arc<.28||arc>1.66)return null
  const blend=smooth(Math.max((.93-chord/arc)/.31,(.86-chord)/.33,(1.72-extension)/.37))
  if(blend<.001)return null
  const x=p[8][0]+blend*(p[5][0]+.90*size*vx/length/aspect-p[8][0])
  const y=p[8][1]+blend*(p[5][1]+.90*size*vy/length-p[8][1])
  return {x:1-x,y,blend}
}

// Map only the shape features of a verified pointing pose to their
// straight-finger counterparts for existing personal profiles. Physical
// thumb gaps and the real landmark arrays remain untouched.
export function pointShape(features,hand,aspect,a,world,scale){
  if(!a.guide)return
  const p=world?hand.world:hand.lm
  const at=i=>world?p[i]:[p[i][0]*aspect,p[i][1],0]
  const base=at(5),pip=at(6),dip=at(7),tip=at(8)
  const v=base.map((u,j)=>.70*(pip[j]-u)+.30*(dip[j]-u))
  const len=Math.hypot(...v)
  if(len<.12*scale)return
  const virtual=tip.map((u,j)=>u+a.guide.blend*(base[j]+.90*scale*v[j]/len-u))
  const dist=(q,r)=>Math.hypot(...q.map((u,j)=>u-r[j]))
  features[0]=dist(at(0),virtual)/dist(at(0),base)
  features[6]=dist(at(12),virtual)/scale
  features[11]+=a.guide.blend*(1-features[11])
  features[14]=dist(base,virtual)/scale
}

const palm = [
  [0,0],[-.35,-.2],[-.6,-.45],[-.8,-.65],[-.95,-.85],
  [-.3,-.95],[-.35,-1.35],[-.37,-1.6],[-.38,-1.85],
  [0,-1],[0,-1.45],[0,-1.72],[0,-1.98],
  [.27,-.93],[.3,-1.33],[.32,-1.57],[.33,-1.80],
  [.5,-.8],[.58,-1.1],[.63,-1.3],[.67,-1.48],
];
export function fixture(pose='point',x=.5,y=.55,s=.115,aspect=16/9){
  let p=palm.map(([x,y])=>[x,y]);
  const curl=i=>{
    const [a,b]=p[i];
    p[i+1]=[a,b-.25];p[i+2]=[a*.9,b+.12];p[i+3]=[a*.85,b+.32];
  };
  if(pose!=='open') {curl(13);curl(17);if(pose!=='v')curl(9);}
  if(['fist','next','prev','side'].includes(pose)) {
    curl(5);p[3]=[-.45,-.6];p[4]=[-.12,-.72];
  }
  if(pose==='pinch'){p[8]=[-.45,-1.27];p[4]=[-.5,-1.26];}
  if(pose==='right'){p[12]=[-.24,-1.3];p[4]=[-.29,-1.31];}
  if(pose==='next'||pose==='prev'){
    p[2]=[-.65,-.7];p[3]=[-.74,-1.24];p[4]=[-.8,-1.85];
    if(pose==='prev')p=p.map(([x,y])=>[x,-y]);
  }
  if(pose==='side'){p[3]=[-.9,-.43];p[4]=[-1.2,-.5];}
  const lm=p.map(([i,j])=>[1-(x+i*s/aspect),y+(j+.55)*s,0]);
  return {lm,handed:'Right',score:.95};
}

// Palm direction is independent of translation. Use the same anatomical
// hand through the whole stroke, including when presenting its back.
export function stroke(type,frame,size=.115,aspect=16/9,turn=true){
  const right=type==='next',sign=right?1:-1
  const p=Math.min(1,Math.max(0,(frame-4)/9))
  const x=.5+sign*(.19-.38*p)
  const h=fixture('open',x,.52,size,aspect)
  const wrist=h.lm[0][0],factor=sign*(turn&&p>.5?-1:1)
  for(const q of h.lm)q[0]=wrist+factor*(q[0]-wrist)
  h.handed=right?'Right':'Left'
  return h
}

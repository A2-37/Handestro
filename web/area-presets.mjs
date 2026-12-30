// Named movement rectangles are local settings, not camera or profile data.
export const areaPresetsKey='movement-areas.v1'
const nameOf=value=>typeof value==='string'?value.trim():''
const validName=name=>name.length>0&&name.length<=60
function bounds(value){
 if(!value||typeof value!=='object')return null
 const {x0,y0,x1,y1}=value
 if(![x0,y0,x1,y1].every(n=>Number.isFinite(n)&&n>=.01&&n<=.99)||x1<=x0||y1<=y0)return null
 return {x0,y0,x1,y1}
}
function preset(name,areas){
 const zone=bounds(areas?.zone),zoomZone=areas?.zoomZone==null?null:bounds(areas.zoomZone)
 if(!validName(name)||!zone||(areas?.zoomZone!=null&&!zoomZone))return null
 return {name,zone,...(zoomZone?{zoomZone}:{})}
}
export function createAreaPresets(storage){
 let records=[]
 try{
  const data=JSON.parse(storage().getItem(areaPresetsKey)||'[]')
  if(Array.isArray(data))for(const item of data.slice(0,20)){
   const record=preset(nameOf(item?.name),item)
   if(record&&!records.some(p=>p.name===record.name))records.push(record)
  }
 }catch{}
 function write(next){
  try{storage().setItem(areaPresetsKey,JSON.stringify(next));records=next;return true}catch{return false}
 }
 return {
  list:()=>records.map(p=>preset(p.name,p)),
  get(name){const p=records.find(p=>p.name===name);return p?preset(p.name,p):null},
  save(name,areas){
   name=nameOf(name);const p=preset(name,areas)
   if(!p||records.length>=20||records.some(r=>r.name===name))return false
   return write([...records,p])
  },
  rename(oldName,newName){
   newName=nameOf(newName)
   if(!validName(newName)||!records.some(p=>p.name===oldName)||records.some(p=>p.name===newName&&p.name!==oldName))return false
   return write(records.map(p=>p.name===oldName?preset(newName,p):p))
  },
  remove(name){return records.some(p=>p.name===name)&&write(records.filter(p=>p.name!==name))}
 }
}
// Missing zoom calibration must not inherit a previous preset's rectangle.
export function restoreAreas(settings,record){
 const next={...settings,zone:{...record.zone}}
 delete next.zoomZone
 if(record.zoomZone)next.zoomZone={...record.zoomZone}
 return next
}

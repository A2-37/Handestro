// Discovery never opens a stream. Browsers may hide names and IDs until consent.
// Keep only the user's explicit choice in this local origin, never a device list.
const key='ep15.cameraDevice'
export function savedCamera(fallback=''){
 try{return localStorage.getItem(key)??fallback}catch{return fallback}
}
export function rememberCamera(id){
 try{localStorage.setItem(key,id)}catch{}
}
export function videoInputs(devices){
 const seen=new Set()
 return devices.filter(d=>{
  if(d.kind!=='videoinput'||!d.deviceId||seen.has(d.deviceId))return false
  seen.add(d.deviceId)
  return true
 })
}

export function cameraPicker({select,button,hint,copy,initial='',activeId=()=>'',onLost=()=>{},onSelect=()=>{},media=navigator.mediaDevices}){
 let chosen=initial, rows=[], request=0, status='pending'
 function paint(){
  const t=copy()
  const options=[new Option(t.defaultCamera,'')]
  const current=activeId()
  const known=rows.some(d=>d.deviceId===chosen)
  const names=rows.map((d,i)=>d.label||t.device+' '+(i+1))
  rows.forEach((d,i)=>{
   const duplicates=names.filter(n=>n===names[i]).length>1
   options.push(new Option(names[i]+(duplicates?' ('+(i+1)+')':''),d.deviceId))
  })
  // Never silently replace a disconnected selection with the built-in camera.
  if(chosen&&!known)options.push(new Option(t.savedCamera,chosen))
  select.replaceChildren(...options)
  select.value=chosen
  select.title=select.selectedOptions[0]?.text||t.device
  button.title=t.refreshDevices
  button.setAttribute('aria-label',t.refreshDevices)
  const live=rows.find(d=>d.deviceId===current)
  const message=status==='failed'?t.listError:status==='pending'?'':
    current&&live?.label&&!chosen?live.label:chosen&&!known?t.missingCamera:
    !rows.length||rows.some(d=>!d.label)?t.grantCamera:''
  hint.hidden=!message
  hint.textContent=message
 }
 async function refresh(){
  const ticket=++request
  let list
  button.setAttribute('aria-busy','true')
  try{list=videoInputs(await media.enumerateDevices())}
  catch{list=null}
  if(ticket!==request)return
  button.removeAttribute('aria-busy')
  if(!list){status='failed';paint();return}
  const current=activeId()
  const removed=current&&rows.some(d=>d.deviceId===current)&&!list.some(d=>d.deviceId===current)
  rows=list
  status='ready'
  if(removed)onLost()
  paint()
 }
 function choose(id){chosen=id||'';paint()}
 select.onchange=()=>{chosen=select.value;onSelect(chosen);paint()}
 button.onclick=refresh
 media?.addEventListener?.('devicechange',refresh)
 paint()
 void refresh()
 return {refresh,paint,choose,get value(){return chosen}}
}

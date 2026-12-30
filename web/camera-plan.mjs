// Keep capture resolution independent of preprocessing for paired measurements.
// Always use the actual frame dimensions for processing. No mandatory HD constraint.
export function cameraPlan(prefs={},pose=false){
 const zoom=prefs.zoom===true
 const pipeline=prefs.pipeline==='standard'?'standard':'hybrid'
 const resolution=['classic','full'].includes(prefs.resolution)?prefs.resolution:'hd'
 const width=resolution==='full'?1920:resolution==='hd'||pose||zoom?1280:800
 const maxCap=pose||resolution!=='classic'?1280:800
 const minCap=pose||resolution==='full'?960:640
 const cam={width:{ideal:width},height:{ideal:width*9/16},aspectRatio:{ideal:16/9},frameRate:{ideal:30,max:60}}
 if(prefs.device)cam.deviceId={exact:prefs.device}
 return {cam,zoom,pipeline,resolution,maxCap,minCap}
}
export function pipelineName(p){
 return p?.active==='opencv'?'OpenCV':p?.active==='fallback'?'Yedek · OpenCV kapalı':'Standart'
}
export function describePipeline(r,video,language='tr'){
 const p=r.pipeline,source=video?.videoWidth?video.videoWidth+'×'+video.videoHeight+' → ':''
 if(language==='en'){
  const algo=p?.active==='opencv'?'OpenCV '+p.version:p?.active==='fallback'?'OpenCV unavailable, using standard processing':'Standard'
  const cost=Number.isFinite(p?.ms)?' · Frame preparation '+p.ms.toLocaleString('en',{maximumFractionDigits:1})+' ms':''
  return algo+' + MediaPipe · '+source+r.w+'×'+r.h+cost
 }
 const algo=p?.active==='opencv'?'OpenCV '+p.version:p?.active==='fallback'?'OpenCV kullanılamadı, standart işleme geçildi':'Standart'
 const cost=Number.isFinite(p?.ms)?' · Kare hazırlama '+p.ms.toLocaleString('tr-TR',{maximumFractionDigits:1})+' ms':''
 return algo+' + MediaPipe · '+source+r.w+'×'+r.h+cost
}

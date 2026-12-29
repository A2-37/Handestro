// Mirror the exact crop processed by capture.mjs. Letterboxing is derived
// from the intrinsic video ratio, independently for each of the two views.
export function previewCrop(width,height,w,h,zoom){
 if(!zoom||!(width>0&&height>0&&w>0&&h>0))return {transform:'',clipPath:''}
 const f=Math.min(width/w,height/h)
 return {transform:'scale(-2,2)',clipPath:'inset('+(height/2-f*h/4)+'px '+(width/2-f*w/4)+'px)'}
}
export function syncPreview(video,zoom){
 const redraw=()=>Object.assign(video.style,previewCrop(video.clientWidth,video.clientHeight,
    video.videoWidth,video.videoHeight,zoom()))
 video.addEventListener('resize',redraw)
 video.addEventListener('loadedmetadata',redraw)
 const observer=new ResizeObserver(redraw)
 observer.observe(video)
 return redraw
}

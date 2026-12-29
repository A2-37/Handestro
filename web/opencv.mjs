// OpenCV runs only on the frame chosen by LatestCapture. Keep inference
// coordinates, timestamps and the caller's ownership of the input unchanged.
let runtime
async function loadRuntime(){
 const url=new URL('./vendor/opencv/opencv.wasm', import.meta.url)
 const [{default:init},response]=await Promise.all([
  import('./vendor/opencv/opencv.mjs'),
  fetch(url,{mode:'same-origin',redirect:'error'})
 ])
 if(!response.ok)throw Error('OpenCV dosyası yüklenemedi.')
 const cv=await init(await response.arrayBuffer())
 if(!cv.Mat||!cv.mean||!cv.LUT||!cv.resize)throw Error('OpenCV işlevleri eksik.')
 return cv
}
export async function createOpenCV(){
 if(typeof OffscreenCanvas!=='function'||typeof ImageData!=='function')throw Error('Çevrimdışı görüntü işleme desteklenmiyor.')
 runtime??=loadRuntime().catch(error=>{runtime=null;throw error})
 const cv=await runtime
 const input=new OffscreenCanvas(1,1),output=new OffscreenCanvas(1,1)
 const src=input.getContext('2d',{willReadFrequently:true,alpha:false})
 const dst=output.getContext('2d',{alpha:false})
 if(!src||!dst)throw Error('Görüntü tamponu açılamadı.')
 let raw,scaled,lut,enhanced,gamma,closed=false
 function close(){
  if(closed)return
  closed=true
  for(const mat of [raw,scaled,lut,enhanced])mat?.delete()
  raw=scaled=lut=enhanced=null
  input.width=input.height=output.width=output.height=1
 }
 try{
  raw=new cv.Mat()
  scaled=new cv.Mat()
  enhanced=new cv.Mat()
  lut=new cv.Mat(1,256,cv.CV_8UC1)
 }catch(error){close();throw error}
 function process(frame,cap,zoom=false){
  if(closed)throw Error('Görüntü işleme durduruldu.')
  const w=frame.displayWidth||frame.videoWidth,h=frame.displayHeight||frame.videoHeight
  if(![w,h,cap].every(n=>Number.isInteger(n)&&n>0)||w*h>16777216)throw Error('Kare boyutu desteklenmiyor.')
  // Match cropArgs, taking the central half of each axis *before* scaling.
  const sw=zoom?Math.max(1,Math.floor(w/2)):w,sh=zoom?Math.max(1,Math.floor(h/2)):h
  const x=Math.floor((w-sw)/2),y=Math.floor((h-sh)/2)
  const width=Math.min(w,cap),height=Math.max(1,Math.round(h*width/w))
  if(raw.cols!==sw||raw.rows!==sh){
   input.width=sw;input.height=sh
   raw.create(sh,sw,cv.CV_8UC4)
  }
  if(output.width!==width||output.height!==height){output.width=width;output.height=height}
  src.drawImage(frame,x,y,sw,sh,0,0,sw,sh)
  raw.data.set(src.getImageData(0,0,sw,sh).data)
  let image=raw
  if(sw!==width||sh!==height){
   cv.resize(raw,scaled,new cv.Size(width,height),0,0,width<sw?cv.INTER_AREA:cv.INTER_LINEAR)
   image=scaled
  }
  // Mean RGB luma controls a mild power curve. In normal light this is
  // identity. In shadow, cap the lift and preserve both black and white.
  const [r,g,b]=cv.mean(image)
  const luma=0.2126*r+0.7152*g+0.0722*b
  const power=Math.round(Math.min(1,Math.max(.88,1-(96-luma)/500))*1000)/1000
  if(power<1){
   if(power!==gamma){
    const table=lut.data
    for(let i=0;i<256;i++)table[i]=Math.round(255*Math.pow(i/255,power))
    gamma=power
   }
   cv.LUT(image,lut,enhanced)
   image=enhanced
  }
  // Consume this view immediately. A later WASM heap resize invalidates it.
  const bytes=image.data
  dst.putImageData(new ImageData(new Uint8ClampedArray(bytes.buffer,bytes.byteOffset,bytes.byteLength),width,height),0,0)
  return output.transferToImageBitmap()
 }
 return {process,close,version:'4.12.0'}
}

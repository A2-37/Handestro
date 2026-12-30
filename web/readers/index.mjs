// A local document viewer. No file paths, clipboard, system input or network
// document URLs are accepted. PDF.js and pptx-wasm load only pinned local assets.
import {limit,openZip} from './containers.mjs';
import {readTextPages} from './text.mjs';
import {pdfText} from './pdf-text.mjs';

const style = `
  :host {display:block; inline-size:100%; block-size:100%; min-width:0; min-height:0; contain:layout paint; color-scheme:light}
  * {box-sizing:border-box}
  .scroll {width:100%;height:100%;overflow:auto;overscroll-behavior:contain;overflow-anchor:none;scrollbar-width:thin;scrollbar-color:#6f869b55 transparent;}
  .scroll:focus-visible {outline:3px solid #4aa5ff;outline-offset:-3px}
  .frame {min-height:100%;min-width:100%;width:max-content;display:grid;place-content:center;}
  canvas {display:block;background:white;box-shadow:0 4px 16px #07132830;}
  .pdf-text {max-width:min(80vw,900px);width:100%;padding:12px;background:white;color:#182637;overflow-wrap:anywhere}
  .pdf-text summary {cursor:pointer;font-weight:600}
  .pdf-text pre {max-height:40vh;overflow:auto;font-size:1rem}
  main {display:grid;gap:14px;color:#182637;font:400 18px/1.55 'Segoe UI',system-ui,sans-serif;}
  article {min-width:0;width:100%;max-width:920px;margin:0 auto;min-height:var(--height);padding:clamp(18px,4.5%,50px) clamp(20px,6%,68px);background:white;overflow-wrap:anywhere;}
  p {margin:.55em 0;white-space:pre-wrap}
  p:empty {display:none}
  h1,h2,h3,h4,h5,h6 {color:#123958;font-weight:650;line-height:1.2;letter-spacing:-.02em;margin:.75em 0 .48em;}
  h1 {font-size:1.95em} h2 {font-size:1.55em} h3 {font-size:1.2em}
  *:is(h1,h2,h3,p):first-child {margin-top:0}
  pre {font:inherit;white-space:pre-wrap;}
  blockquote {margin-inline:0;border-left:.2em solid #23918b;padding-inline-start:1em;}
  img {max-width:100%;height:auto;vertical-align:middle}
  table {border-collapse:collapse;max-width:100%;width:100%;table-layout:fixed;}
  th,td {border:1px solid #bfcbdb;padding:.3em .5em;vertical-align:top;}
  tr:nth-child(even),th {background:#edf4fa}
  td p {margin:0}
`;
const errors=new Set(['fileTooLarge','invalidDocument','legacyDoc','unsupportedDocument','readerMissing']);
function code(e) {
  if(errors.has(e?.message)) return e.message;
  if(e?.code==='wasm-load-failed') return 'readerMissing';
  return 'invalidDocument';
}
const clamp=(x,min,max)=>Math.min(max,Math.max(min,x));
const asset=s=>new URL('./deps/pdf/'+s+'/',import.meta.url).href;
const missing=()=>{throw Error('readerMissing')};

async function pdfSource(bytes,signal) {
  const pdf=await import('./deps/pdf/build/pdf.min.mjs').catch(missing);
  pdf.GlobalWorkerOptions.workerSrc=asset('build')+'pdf.worker.min.mjs';
  const job=pdf.getDocument({
    data:bytes, cMapUrl:asset('cmaps'), cMapPacked:true, standardFontDataUrl:asset('standard_fonts'),
    wasmUrl:asset('wasm'), iccUrl:asset('iccs'), isEvalSupported:false, enableXfa:false,
    maxImageSize:32000000, canvasMaxAreaInBytes:64*1024*1024, useSystemFonts:true
  });
  let render=null;
  const destroy=()=>{render?.cancel(); job.destroy().catch(()=>{})};
  signal?.addEventListener('abort',destroy,{once:true});
  try {
    const doc=await job.promise;
    return {
      total:doc.numPages, destroy, cancel:()=>render?.cancel(),
      async text(page){return pdfText((await (await doc.getPage(page)).getTextContent()).items)},
      async draw(page,canvas,fit) {
        const sheet=await doc.getPage(page);
        const base=sheet.getViewport({scale:1});
        const {width,dpr}=fit(base);
        const viewport=sheet.getViewport({scale:width*dpr/base.width});
        canvas.width=Math.max(1,Math.round(viewport.width));
        canvas.height=Math.max(1,Math.round(viewport.height));
        const current=sheet.render({canvas,viewport});
        render=current;
        try { await current.promise }
        finally { if(render===current) render=null; sheet.cleanup() }
      }
    };
  } catch(e){destroy();throw e}
  finally { signal?.removeEventListener('abort',destroy) }
}

async function pptxSource(bytes,signal) {
  if(!openZip(bytes).has('ppt/presentation.xml')) throw Error('invalidDocument');
  const {Presentation}=await import('./deps/pptx/dist/index.js').catch(missing);
  const deck=await Presentation.open(bytes,{signal,useEmbeddedFonts:false});
  return {
    total:deck.slideCount, destroy:()=>deck.destroy(), watch:f=>deck.onAssetsReady(f),
    async draw(page,canvas,fit) {
      const size=fit(deck.slideSize);
      await deck.render(page-1,canvas,{...size,fit:'contain'});
      const text=deck.text(page-1);
      if(text) canvas.setAttribute('aria-label',text.slice(0,8192));
    },
  };
}

/**
 * Resolves after the first preview is ready. For HTML and Word, page numbers
 * describe reading positions at the current zoom and window size.
 * @param {File} file
 * @param {HTMLElement} mount element whose parent gives it a definite height
 * @param {{signal?:AbortSignal,onChange?:Function,onError?:Function}} options
 */
export async function openDocument(file,mount,options={}) {
  const {signal,onChange,onError}=options;
  const host=document.createElement('div'), shadow=host.attachShadow({mode:'open'});
  const sheet=document.createElement('style'), scroller=document.createElement('div');
  sheet.textContent=style;
  scroller.className='scroll';
  scroller.tabIndex=0;
  scroller.setAttribute('role','region');
  scroller.setAttribute('aria-label',file?.name||'');
  shadow.append(sheet,scroller);
  let page=1,total=1,zoomLevel=100,source,observer,unwatch,content,stops=[];
  let disposed=false,revision=0,frame=0,lastState='',opening=true;
  let textPanel,textBody,textStatus='pdfLoading';
  const textDefaults={pdfText:'Page text',pdfLoading:'Loading page text…',
    pdfEmpty:'No extractable text on this page.',pdfError:'Page text could not be extracted.'};
  function refreshTextLabels(){
    if(!textPanel)return;
    const labels=options.labels?.()||textDefaults;
    textPanel.querySelector('summary').textContent=labels.pdfText;
    if(textStatus)textBody.textContent=labels[textStatus];
  }
  function setPageText(status,value){
    textStatus=status;
    if(!status)textBody.textContent=value;
    refreshTextLabels();
  }
  const urls=[];
  const notify=()=>{
    const key=[page,total,zoomLevel].join('/');
    if(disposed || key===lastState) return;
    lastState=key;
    onChange?.({page,total,zoomLevel});
  };
  function destroy() {
    if(disposed)return;
    disposed=true;
    ++revision;
    signal?.removeEventListener('abort',destroy);
    observer?.disconnect();
    unwatch?.();
    cancelAnimationFrame(frame);
    source?.destroy();
    for(const url of urls) URL.revokeObjectURL(url);
    host.remove();
  }
  function readScroll(){
    const top=scroller.scrollTop;
    let low=0,high=stops.length-1;
    while(low<high) {
      const mid=(low+high)>>1;
      if(top<(stops[mid]+stops[mid+1])/2) high=mid;
      else low=mid+1;
    }
    page=low+1;
    notify();
  }
  function reflow(anchor=false){
    const saved=scroller.scrollTop;
    const oldHeight=content.scrollHeight;
    const h=Math.max(64,scroller.clientHeight);
    content.style.setProperty('--height',h+'px');
    content.style.fontSize=18*zoomLevel/100+'px';
    const max=Math.max(0,scroller.scrollHeight-h);
    const origin=content.getBoundingClientRect().top;
    stops=[];
    for(const article of content.children) {
      const rect=article.getBoundingClientRect();
      const first=rect.top-origin,last=rect.bottom-origin-h;
      stops.push(clamp(first,0,max));
      // Add intermediate reading stops with a little overlap. An exact page
      // break remains a single step, even when it contains only a few words.
      if(last-first>2) {
        const steps=Math.ceil((last-first)/(.88*h));
        for(let i=1;i<=steps;i++) stops.push(clamp(first+(last-first)*i/steps,0,max));
      }
    }
    total=Math.max(1,stops.length);
    if(anchor) scroller.scrollTop=saved*content.scrollHeight/Math.max(1,oldHeight);
    readScroll();
  }
  async function draw(reset=false) {
    if(disposed) return;
    const request=++revision;
    const requestedPage=page;
    if(textBody)setPageText('pdfLoading');
    const x=(scroller.scrollLeft+scroller.clientWidth/2)/Math.max(1,scroller.scrollWidth);
    const y=(scroller.scrollTop+scroller.clientHeight/2)/Math.max(1,scroller.scrollHeight);
    source.cancel?.();
    const canvas=document.createElement('canvas');
    canvas.setAttribute('role','img');
    canvas.setAttribute('aria-label',file.name+' · '+page+' / '+total);
    function fit({width:w,height:h}) {
      if(!(w>0&&h>0&&Number.isFinite(w+h))) throw Error('invalidDocument');
      const scale=Math.min(Math.max(1,scroller.clientWidth)/w,Math.max(1,scroller.clientHeight)/h)*zoomLevel/100;
      const width=Math.max(1,Math.floor(w*scale)),height=Math.max(1,Math.floor(h*scale));
      const dpr=Math.min(window.devicePixelRatio||1,2,8192/Math.max(width,height),Math.sqrt(12000000/(width*height)));
      canvas.style.width=width+'px';
      canvas.style.height=height+'px';
      return {width,height,dpr};
    }
    try {
      await source.draw(page,canvas,fit);
      if(request!==revision)return;
      const prior=content.querySelector('canvas');
      if(prior)prior.replaceWith(canvas);
      else content.prepend(canvas);
      if(source.text){
        if(!textPanel){
          textPanel=document.createElement('details');
          textPanel.className='pdf-text';
          const summary=document.createElement('summary');
          textBody=document.createElement('pre');
          textBody.tabIndex=0;
          textBody.setAttribute('aria-live','polite');
          textPanel.append(summary,textBody);
        }
        if(!textPanel.isConnected)content.append(textPanel);
        setPageText('pdfLoading');
        Promise.resolve().then(()=>source.text(requestedPage)).then(text=>{
          if(!disposed&&request===revision)setPageText(text?'':'pdfEmpty',text);
        },()=>{
          if(!disposed&&request===revision)setPageText('pdfError');
        });
      }
      if(reset) scroller.scrollTo(0,0);
      else scroller.scrollTo(scroller.scrollWidth*x-scroller.clientWidth/2,scroller.scrollHeight*y-scroller.clientHeight/2);
    } catch(e) {
      if(request!==revision || e.name==='RenderingCancelledException')return;
      if(opening) throw e;
      content.replaceChildren();
      onError?.(code(e));
    }
  }
  function refresh(){
    if(disposed)return;
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(()=>{
      if(source) void draw();
      else reflow();
    });
  }
  function go(index) {
    if(disposed || !Number.isFinite(index)) return;
    page=clamp(Math.round(index),1,total);
    notify();
    if(source) return draw(true);
    scroller.scrollTo(0,stops[page-1]||0);
  }
  function setZoom(level) {
    if(disposed || !Number.isFinite(level)) return;
    zoomLevel=clamp(level,50,300);
    if(source){notify();return draw()}
    reflow(true);
  }
  try {
    signal?.throwIfAborted();
    const ext=file?.name?.toLowerCase().split('.').pop();
    if(!['html','htm','pdf','docx','doc','pptx'].includes(ext)) throw Error('unsupportedDocument');
    if(!file.size) throw Error('invalidDocument');
    limit(file.size<=128*1024*1024);
    const bytes=new Uint8Array(await file.arrayBuffer());
    signal?.throwIfAborted();
    if(ext==='pdf'||ext==='pptx') {
      source=await (ext==='pdf'?pdfSource:pptxSource)(bytes,signal);
      total=source.total;
      if(!total)throw Error('invalidDocument');
      content=document.createElement('div');
      content.className='frame';
    } else {
      const articles=await readTextPages(ext,bytes,urls);
      content=document.createElement('main');
      content.append(...articles);
    }
    signal?.throwIfAborted();
    signal?.addEventListener('abort',destroy,{once:true});
    scroller.append(content);
    mount.replaceChildren(host);
    observer=new ResizeObserver(refresh);
    if(source) {
      unwatch=source.watch?.(refresh);
      await draw(true);
      signal?.throwIfAborted();
    } else {
      reflow();
      scroller.addEventListener('scroll',readScroll,{passive:true});
      observer.observe(content);
    }
    observer.observe(scroller);
    opening=false;
    notify();
    return {
      get page(){return page}, get total(){return total}, get zoomLevel(){return zoomLevel},
      next:()=>go(page+1), previous:()=>go(page-1),home:()=>go(1),end:()=>go(total),
      goTo:go, zoom:delta=>setZoom(zoomLevel+10*Math.sign(delta)),
      resetZoom:()=>setZoom(100), refreshTextLabels, destroy,
    };
  } catch(e) {
    destroy();
    if(e.name==='AbortError'||signal?.aborted)throw e;
    const error=code(e);
    onError?.(error);
    throw Error(error,{cause:e});
  }
}

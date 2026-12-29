const paths={
 learn:'M2 9l10-5 10 5-10 5L2 9zm4 2v6q6 5 12 0v-6m4-2v7',
 left:'m15 5-7 7 7 7',right:'m9 5 7 7-7 7',x:'M6 6l12 12M6 18 18 6',
 plus:'M5 12h14M12 5v14',minus:'M5 12h14',
 file:'M5 3h9l5 5v13H5z M14 3v6h5 M9 13h6m-6 4h5',
 folder:'M2 7V4h7l2 3h10v3 M2 7v12h17l3-9H5L2 19',
 world:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2c6 6 6 14 0 20-6-6-6-14 0-20',
 grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 camera:'M3 6h12v12H3z M15 10l6-4v12l-6-4z',
 cameraOff:'M3 3l18 18 M9 6h6v5l6-4v10 M3 7v11h12',
 lock:'M5 10h14v11H5z M8 10V7a4 4 0 1 1 8 0v3M12 14v3',
 full:'M3 9V3h6M15 3h6v6M3 15v6h6M15 21h6v-6'
}
export function installIcons(){
 for(const el of document.querySelectorAll('[data-icon]')){
  el.innerHTML='<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="'+paths[el.dataset.icon]+'"/></svg>'
 }
}
export function art(page){
 // Original layered line drawing. No remote resources or user data.
 const bands=Array.from({length:12},(_,i)=>'<ellipse cx="765" cy="324" rx="'+(115+i*14)+'" ry="'+(209+i*16)+'" transform="rotate('+(i*8+page*24)+' 765 324)" fill="none" stroke="#85dfb8" stroke-opacity="'+(.11+i*.013)+'"/>').join('')
 const symbols=[
  '<g fill="#cafa95" stroke="#103d35" stroke-linejoin="round" stroke-width="7" transform="translate(756,325) rotate(-12)"><path d="M-118 28q-19-27 3-39 17-9 35 13l18 18v-133q0-35 22-35t23 35v76-115q0-32 22-32t22 32v115-98q0-31 22-31t22 31v108-70q0-29 21-29t21 29V30q0 93-84 108-58 8-96-41z"/><path d="M-62 20q68 14 64 73m-19-130v-30M27-37v-30M71-27v-30" fill="none" stroke-linecap="round"/></g>',
  '<g transform="translate(752,310) rotate(12)" stroke="#133f38" stroke-width="6"><rect width="200" height="266" x="-77" y="-113" rx="18" fill="#5bb799"/><rect width="200" height="266" x="-100" y="-133" rx="18" fill="#cdf69e"/><path d="M-51 0h102M-12-40 -52 0 -12 40" stroke-width="14" stroke-linecap="round" stroke-linejoin="round" fill="none"/></g>',
  '<g transform="translate(744,307)" fill="none" stroke="#cdf69e" stroke-linecap="round"><path d="M58 58l86 86" stroke-width="48"/><circle cx="-22" cy="-22" r="114" stroke-width="31"/><path d="M-73-22h102m-51-51V29" stroke-width="17"/></g>'
 ]
 return '<svg viewBox="0 0 1000 645" xmlns="http://www.w3.org/2000/svg"><defs><radialGradient id="g"><stop stop-color="#206a57"/><stop offset="1" stop-color="#0b3633"/></radialGradient></defs><ellipse cx="803" cy="360" rx="488" ry="522" fill="url(#g)"/>'+bands+symbols[page-1]+'<g fill="#fff"><circle cx="594" cy="109" r="8"/><circle cx="920" cy="473" r="6"/><path d="m907 109 7 23 22 7-22 6-7 23-7-23-22-6 22-7z"/></g></svg>'
}

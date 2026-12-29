const shapes={
 orbit:'M9 15V6a1.5 1.5 0 0 1 3 0v6l5 1q3 1 0 8H9l-4-6a1.45 1.45 0 0 1 2-2l2 2M5 10C-1 9 1 3 9 2q10-1 12 5m-4-2 4 3 1-5',
 focus:'M3 8V3h5m8 0h5v5M8 21H3v-5m18 0v5h-5M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0',
 up:'M5 15l7-7 7 7',down:'M5 9l7 7 7-7',
 file:'M5 3h9l5 5v13H5z M14 3v6h5M12 17v-6m-3 3 3-3 3 3',
 camera:'M3 6h12v12H3zM15 10l6-3v10l-6-3',
 off:'M2 2l20 20M4 6H3v12h12v-2M8 6h7v5M16 10l5-3v10',
 hand:'M7 13V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v6-4a1.5 1.5 0 0 1 3 0v8c0 9-10 9-13 4l-4-6a1.5 1.5 0 0 1 2-2l3 3',
 grip:'M10 20h6c4 0 5-6 5-8v-1a1.5 1.5 0 0 0-3 0V9a1.5 1.5 0 0 0-3 0v2-3a1.5 1.5 0 0 0-3 0v2-6a1.5 1.5 0 0 0-3 0v10L5 9a1.6 1.6 0 0 0-2.5 2L7 18q1 2 3 2M3 5l2-2m-2 0h2v2',
 swipe:'M3 6h18M6 3 3 6l3 3m12-6 3 3-3 3M11 20l-4-5a1.4 1.4 0 0 1 2-2l2 2V9a1.4 1.4 0 0 1 3 0v4l4 1q2 1 0 6z',
 spread:'M3 9V3h6M3 3l7 7M21 15v6h-6m6 0-7-7M10 16l-4 4m12-16-4 4',
 eye:'M2 12q10-15 20 0-10 15-20 0ZM15 12a3 3 0 1 0-6 0 3 3 0 0 0 6 0',
 target:'M12 2v5m0 10v5M2 12h5m10 0h5M20 12a8 8 0 1 0-16 0 8 8 0 0 0 16 0M12 12v.1',
 help:'M22 12a10 10 0 1 0-20 0 10 10 0 0 0 20 0M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2m0 3v.1',
 reset:'M3 10a9 9 0 1 1 1 7M3 4v6h6',
 full:'M3 9V3h6M15 3h6v6m0 6v6h-6M9 21H3v-6',
 fit:'M9 3v6H3M21 9h-6V3M3 15h6v6m6 0v-6h6',
 tags:'M3 3h9l9 9-9 9-9-9ZM8 8h.1',
 back:'M20 12H4m7-7-7 7 7 7',left:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7',
 plus:'M4 12h16m-8-8v16',minus:'M4 12h16',close:'M5 5l14 14M5 19 19 5',
 pause:'M8 5v14M16 5v14',play:'M6 4l13 8-13 8Z'
}
export function icon(el,name){
 if(!el||el.firstElementChild&&el.dataset.ep===name)return
 el.dataset.ep=name
 el.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="'+shapes[name]+'"/></svg>'
}
export function initIcons(){for(const i of document.querySelectorAll('i[data-ep]'))icon(i,i.dataset.ep)}

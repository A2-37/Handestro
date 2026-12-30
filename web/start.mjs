// Both modes stay on the same authenticated loopback origin (also in WebView2).
let destination=''
try { destination=sessionStorage.getItem('panel'); sessionStorage.removeItem('panel') } catch {}
// These launchers may only navigate. Starting the camera and arming Windows
// remain separate, explicit actions in the selected workspace.
const panels={classic:'libraryOpen',desktop:'desktop',slides:'slides',studio:'studioOpen',training:'trainOpen',learning:'mindOpen'}
if(Object.hasOwn(panels,destination)){
 const response=await fetch('/classic.html',{cache:'no-store'})
 if(!response.ok) throw Error('Classic mode unavailable')
 const panel=new DOMParser().parseFromString(await response.text(),'text/html')
 const {lang}=await import('./classic-language.mjs')
 document.documentElement.lang=lang
 document.querySelector('link[rel=stylesheet]').remove()
 for(const link of panel.querySelectorAll('link[rel=stylesheet]'))document.head.append(link)
 document.body.replaceWith(panel.body)
 await import('./app.mjs')
 // Keep the return path available after the lesson opens the desktop tab.
 document.querySelector('.mindbar')?.append(document.getElementById('documents'))
 if(destination==='learning')document.getElementById('desktop').click()
 document.getElementById(panels[destination]).click()
}else await import('./documents.mjs')

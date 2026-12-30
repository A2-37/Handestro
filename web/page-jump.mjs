export function parsePage(value,total){
 if(!Number.isSafeInteger(total)||total<1||!/^\d+$/.test(value.trim()))return null
 const n=Number(value)
 return Number.isSafeInteger(n)&&n>=1&&n<=total?n:null
}

// Keep the draft independent of dynamic changes to the current reading position.
export function pageJump({button,form,input,cancel,error,invalid,go}){
 let page=1,total=0,available=false
 function clearError(){error.hidden=true;error.textContent='';input.removeAttribute('aria-invalid')}
 function dismiss(restore=false){
  form.hidden=true;button.hidden=false;input.value='';clearError()
  if(restore&&!button.disabled)button.focus()
 }
 button.onclick=()=>{
  if(!available)return
  button.hidden=true;form.hidden=false;input.value=String(page)
  clearError();input.focus();input.select()
 }
 cancel.onclick=()=>dismiss(true)
 form.onkeydown=e=>{
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();dismiss(true)}
  else if(e.key!=='F8')e.stopPropagation()
 }
 input.oninput=clearError
 form.onsubmit=e=>{
  e.preventDefault()
  if(!available)return
  const n=parsePage(input.value,total)
  if(n===null){
   input.setAttribute('aria-invalid','true');error.textContent=invalid(total);error.hidden=false;input.focus()
   return
  }
  dismiss(true);void go(n)
 }
 return {
  update(p,n,enabled=true){
   page=p;total=n;available=enabled&&Number.isSafeInteger(n)&&n>0
   button.disabled=!available
   if(!available)dismiss()
  },
  reset(){dismiss()}
 }
}

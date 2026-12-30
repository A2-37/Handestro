// Preserve PDF.js extraction order and line endings without treating text as HTML.
export function pdfText(items){
 let text=''
 const limit=100000
 for(const item of items){
  if(typeof item.str!=='string')continue
  const remaining=limit-text.length
  if(item.str.length+1>remaining)return (text+item.str.slice(0,remaining)).trim()+'\n[Page text truncated]'
  text+=item.str+(item.hasEOL?'\n':' ')
 }
 return text.trim()
}

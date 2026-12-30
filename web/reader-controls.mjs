import {icon} from './pictograms.mjs'
// The extra controls are intentionally excluded from the personal sign list.
const keys=['point','scroll','pan','press','turn','toggle','power','paused']
const text={
 en:['Point with your index finger','Move a V up or down to scroll','Pinch and drag a zoomed page','Point at a button, pinch and release','Pinch and move to rotate in 3D','Hold palm in centre for 1.1 s to pause or resume','Palm at top right for 2.2 s stops the camera','Paused · Hold palm in centre to resume'],
 de:['Mit dem Zeigefinger zeigen','V auf oder ab bewegen zum Scrollen','Vergrößerte Seite mit Pinzettengriff ziehen','Auf die Taste zeigen, Finger zusammenführen und lösen','Mit Pinzettengriff in 3D drehen','Handfläche 1,1 s mittig halten für Pause oder Fortsetzen','Handfläche 2,2 s oben rechts hält die Kamera an','Pausiert · Zum Fortsetzen Handfläche mittig halten'],
 fr:['Pointer avec l’index','Déplacer le V de haut en bas pour défiler','Pincer et déplacer la page agrandie','Pointer un bouton, pincer et relâcher','Pincer et déplacer pour tourner en 3D','Paume au centre 1,1 s pour suspendre ou reprendre','Paume en haut à droite 2,2 s pour arrêter la caméra','En pause · Paume au centre pour reprendre'],
 it:['Indica con l’indice','Muovi la V su e giù per scorrere','Pizzica e trascina la pagina ingrandita','Indica un pulsante, pizzica e rilascia','Pizzica e muovi la mano per ruotare in 3D','Palmo al centro per 1,1 s per mettere in pausa o riprendere','Palmo in alto a destra per 2,2 s per fermare la fotocamera','In pausa · Palmo al centro per riprendere'],
 zh:['用食指指向目标','比 V 并上下移动来滚动','捏合并拖动放大的页面','指向按钮，捏合后松开','捏合并移动来旋转三维模型','手掌在中央停留 1.1 秒可暂停或恢复','手掌在右上角停留 2.2 秒可关闭摄像头','已暂停 · 将手掌停在中央以恢复'],
 es:['Señala con el índice','Mueve una V hacia arriba o abajo para desplazarte','Pellizca y arrastra la página ampliada','Señala un botón, pellizca y suelta','Pellizca y mueve la mano para girar en 3D','Palma en el centro 1,1 s para pausar o reanudar','Palma arriba a la derecha 2,2 s para apagar la cámara','En pausa · Palma en el centro para reanudar'],
 ru:['Показывайте указательным пальцем','Двигайте два пальца буквой V вверх или вниз для прокрутки','Сведите пальцы и перетащите увеличенную страницу','Укажите на кнопку, сведите и разомкните пальцы','Сведите пальцы и двигайте рукой для вращения в 3D','Ладонь в центре 1,1 с для паузы или продолжения','Ладонь справа вверху 2,2 с для отключения камеры','Пауза · Удерживайте ладонь в центре, чтобы продолжить'],
 tr:['İşaret parmağınla göster','Kaydırmak için V yapıp elini yukarı veya aşağı taşı','Büyütülmüş sayfayı kıstırıp taşı','Düğmeyi göster, kıstır ve bırak','3B modeli döndürmek için kıstırıp taşı','Bekletmek veya sürdürmek için avucunu ortada 1,1 sn tut','Kamerayı durdurmak için avucunu sağ üstte 2,2 sn tut','Beklemede · Sürdürmek için avucunu ortada tut']
}
export const labels=language=>Object.fromEntries(keys.map((k,i)=>[k,(text[language]??text.en)[i]]))
export function readerControls(stage,guide){
 const laser=document.createElement('div')
 laser.id='docLaser'
 laser.hidden=true
 laser.setAttribute('aria-hidden','true')
 laser.style.cssText='position:absolute;z-index:4;pointer-events:none;width:17px;height:17px;border:2px solid white;border-radius:50%;background:#ef5026;box-shadow:0 0 0 2px #37140875,0 0 0 8px #f5623440'
 stage.append(laser)
 let lastHint=null
 const tools=document.createElement('div')
 tools.id='docTools'
 tools.style.cssText='grid-column:1/-1;display:grid;gap:5px'
 const symbols={point:'target',scroll:'victory',pan:'spread',press:'grip',turn:'orbit',toggle:'pause',power:'off'}
 return {
  build(t,live,sign){
   lastHint=null
   if(sign)return
   tools.replaceChildren()
   for(const key of ['point','scroll',...(live?['press','turn']:['pan']),'toggle','power']){
    const row=document.createElement('div')
    row.id='tool-'+key
    row.className='pose'
    row.style.cssText='display:grid;grid-template-columns:34px 1fr;min-height:36px;font-weight:500'
    const symbol=document.createElement('i')
    symbol.style.cssText='width:22px;justify-self:center'
    if(key==='scroll'){
     const v=new Image()
     v.src='signs/victory.svg';v.alt=''
     v.style.cssText='width:22px;height:22px'
     symbol.append(v)
    }else icon(symbol,symbols[key])
    row.append(symbol,t[key])
    tools.append(row)
   }
   guide.append(tools)
  },
  draw({cursor,state,wheel,pan,press,turn},reader){
   const marker=state==='paused'? 'toggle':state
   if(lastHint!==marker){
    tools.querySelector('.active')?.classList.remove('active')
    if(Object.hasOwn(symbols,marker))tools.querySelector('#tool-'+marker)?.classList.add('active')
    lastHint=marker
   }
   laser.hidden=!cursor
   if(cursor){
    const place=(v,p)=>Math.max(0,Math.min(p-17,p*v-8.5))
    laser.style.left=(stage.scrollLeft+place(cursor.x,stage.clientWidth))+'px'
    laser.style.top=(stage.scrollTop+place(cursor.y,stage.clientHeight))+'px'
   }
   if(wheel&&reader?.scroll){reader.scroll(wheel);return}
   if(wheel||pan){
    const area=stage.querySelector('#mount > div')?.shadowRoot?.querySelector('.scroll')||stage
    area.scrollBy({top:pan?pan.y*area.clientHeight:-wheel*area.clientHeight*.13,left:pan?pan.x*area.clientWidth:0})
   }
   if(press)reader?.press?.(press)
   if(turn)reader?.rotate?.(turn)
  }
 }
}

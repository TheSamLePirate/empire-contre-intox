(async()=>{ try{  const cv=document.querySelector('canvas'); const r=cv.getBoundingClientRect(); const w=r.width,h=r.height; const x0=48,x1=w-20,y0=26,y1=Math.round(h*0.6);
const X=m=>x0+Math.log(m)/Math.log(1440)*(x1-x0), Y=L=>y1-(L-55)/70*(y1-y0);
const ev=(t,x,y)=>cv.dispatchEvent(new PointerEvent(t,{clientX:r.left+x,clientY:r.top+y,pointerId:1,bubbles:true,isPrimary:true}));
cv.setPointerCapture=()=>{}; ev('pointerdown',X(120),Y(98)); ev('pointermove',X(30),Y(88)); ev('pointerup',X(30),Y(88));
await new Promise(r=>setTimeout(r,500)); return [...document.querySelectorAll('.sv-metric')].map(m=>m.innerText.replace(/\n/g,' ')).join(' | ');}catch(e){return 'ERR '+e.message}})()

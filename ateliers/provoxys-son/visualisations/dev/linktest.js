(async()=>{
 const links=[...document.querySelectorAll('a[href^="#"]')].filter(a=>a.getAttribute('href').length>1);
 const ids=[...new Set(links.map(a=>decodeURIComponent(a.getAttribute('href').slice(1))))];
 const bad=[],missing=[];
 const from=window.__from||0, to=window.__to||ids.length;
 for(const id of ids.slice(from,to)){
  const el=document.getElementById(id); if(!el){missing.push(id);continue}
  const cand=links.filter(x=>decodeURIComponent(x.getAttribute('href').slice(1))===id); const a=window.__last?cand[cand.length-1]:cand[0];
  window.scrollTo({top:(from%2)?document.body.scrollHeight:0,behavior:'instant'});
  await new Promise(r=>setTimeout(r,120));
  a.click();
  await new Promise(r=>setTimeout(r,1600));
  const r=el.getBoundingClientRect();
  const vis=r.top>=-4 && r.top<innerHeight*0.45;
  if(!vis) bad.push(id+' top='+Math.round(r.top)+' h='+Math.round(r.height));
 }
 return JSON.stringify({total:ids.length,from,to,bad,missing});
})()

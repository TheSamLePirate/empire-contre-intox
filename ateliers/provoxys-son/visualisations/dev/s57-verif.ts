// S57 — vérification numérique des cas de référence (audit F41). Lancer depuis la racine du dépôt :
//   node_modules/.bin/tsx ateliers/provoxys-son/visualisations/dev/s57-verif.ts
import * as M from "../shared/s57-models.ts";
import * as S from "../shared/s57-scenes.ts";
const f = (x:number,d=2)=>x.toFixed(d);
// 1. corde idéale (sans table) : f ∝ 1/L, f ∝ √T, mesurée sur le son
const S0={...M.STRING0, table:false};
const meas=(P:M.StringP)=>{const r=M.renderAll(new M.StringSim(P),0.6); return M.measureF0(r.p, 4800);};
const a=meas(S0), b=meas({...S0,L:S0.L/2}), c=meas({...S0,T:S0.T*4}), d=meas({...S0,L:S0.L*1.5});
console.log(`CORDE  L=0,65 T=73 : ${f(a)} Hz (Mersenne ${f(M.stringModes(S0).f1)}) | L/2 : ${f(b)} (×${f(b/a,4)}) | T×4 : ${f(c)} (×${f(c/a,4)}) | L×1,5 : ${f(d)} (×${f(d/a,4)}, attendu 0,6667)`);
// 2. membrane : rapports constants quand seule T varie (modes et son)
const m1=M.membraneModes(M.MEMBRANE0,99999,6), m2=M.membraneModes({...M.MEMBRANE0,T:M.MEMBRANE0.T*4},99999,6);
console.log("MEMBRANE rapports T :", m1.map(x=>f(x.ratio,4)).join(" "), "| T×4 :", m2.map(x=>f(x.ratio,4)).join(" "), "| f01", f(m1[0]!.f), "→", f(m2[0]!.f), `(×${f(m2[0]!.f/m1[0]!.f,4)})`);
const mr=(T:number)=>{const r=M.renderAll(new M.MembraneSim({...M.MEMBRANE0,T,r0:0}),0.6); return M.peakFreq(r.p,480,16384,50,4000);};
const pa=mr(3000), pb=mr(12000); console.log(`  membrane frappée au centre : pic ${f(pa)} → ${f(pb)} Hz (×${f(pb/pa,4)})`);
// 3. Helmholtz f ∝ 1/√V à col inchangé (tapoter, mesure sur le son)
const hb=(V:number)=>{const P={...M.BOTTLE0,mode:"tapoter" as const,V}; const r=M.renderAll(new M.BottleSim(P),1.2); return [M.measureF0(r.p,2400,16384,30,1000), M.helmholtz(P).f];};
const [h1,t1]=hb(0.75e-3), [h2,t2]=hb(0.1875e-3), [h3,t3]=hb(3e-3);
console.log(`BOUTEILLE V=0,75 L : ${f(h1)} (formule ${f(t1)}) | V/4 : ${f(h2)} (${f(t2)}) ×${f(h2/h1,4)} | V×4 : ${f(h3)} (${f(t3)}) ×${f(h3/h1,4)}`);
// 4. excitation au nœud d'un mode : contribution nulle (point), mode n=5 pour xe=0,2 ; mode 2 pour une lame frappée au milieu
const r=M.renderAll(new M.StringSim({...S0,xe:0.2}),0.05); const sim=new M.StringSim({...S0,xe:0.2}); sim.restore(r.snaps[0]!);
console.log("NŒUD corde pincée à 20 % : |q_n| initiaux n=1..6 :", Array.from(sim.md.q.slice(0,6)).map(x=>x.toExponential(2)).join(" "));
const fr=new M.StringSim({...S0,xe:0.2,gesture:"frapper"}); for(let i=0;i<2400;i++) fr.step(); console.log("  frappée à 20 %, après 50 ms : |q_5|/|q_4| =", (Math.abs(fr.md.q[4]!)/Math.abs(fr.md.q[3]!)).toExponential(2));
const br=new M.BarSim({...M.BAR0,xe:0.5}); for(let i=0;i<2400;i++) br.step(); console.log("  lame frappée au milieu : |q_2|, |q_4| =", Math.abs(br.md.q[1]!).toExponential(2), Math.abs(br.md.q[3]!).toExponential(2), " |q_1| =", Math.abs(br.md.q[0]!).toExponential(2));
const bn=new M.BarSim({...M.BAR0,xe:br.nodes1[0]}); for(let i=0;i<2400;i++) bn.step(); console.log("  lame frappée sur le nœud du mode 1 (", f(br.nodes1[0],4),"L ) : |q_1|/|q_2| =", (Math.abs(bn.md.q[0]!)/Math.abs(bn.md.q[1]!)).toExponential(2));
// 5. lame : rapports 1 : 2,756 : 5,404 ; f ∝ 1/L²
const b1=new M.BarSim(M.BAR0), b2=new M.BarSim({...M.BAR0,L:M.BAR0.L/2});
console.log("LAME rapports", b1.f.slice(0,4).map(x=>f(x/b1.f[0]!,3)).join(" : "), "| L/2 → f1 ×", f(b2.f[0]!/b1.f[0]!,3));
// 6. Minnaert
for (const R0 of [0.0005,0.001,0.003]) { const rr=M.renderAll(new M.PopSim({...M.POP0,R0}),0.2); console.log(`BULLE R0=${R0*1000} mm : formule ${f(M.minnaert(R0).f,1)} Hz, son ${f(M.peakFreq(rr.p,0,8192,100,20000),1)} Hz, f·R0 = ${f(M.minnaert(R0).f*R0,3)} Hz·m`); }
// 7. tuyaux et trou
for (const P of [M.PIPE0, {...M.PIPE0, ex:"anche" as const, L:0.6, Pm:3000}]) { const rr=M.renderAll(new M.PipeSim(P),1.2); const rh=M.renderAll(new M.PipeSim({...P,hole:true}),1.2);
  console.log(`TUYAU ${P.ex} : son ${f(M.measureF0(rr.vib,24000))} Hz (idéal ${f(M.pipeIdeal(P))}) ; trou à ${P.xh*100} % : ${f(M.measureF0(rh.vib,24000))} Hz (coupe idéale ${f(M.pipeIdeal(P,P.L*P.xh))})`); }
// 8. chaque scène et chaque variante : son sans NaN
let bad=0; const variants: [S.SceneId, any][] = [];
for (const sc of S.SCENES) variants.push([sc.id, (S.DEFAULTS as any)[sc.id]]);
variants.push(["corde",{...M.STRING0,gesture:"frapper"}],["corde",{...M.STRING0,gesture:"frotter"}],["table",{...M.STRING0,table:false}],["lame",{...M.BAR0,kind:"cloche"}],["air",{...M.PIPE0,ex:"anche",L:0.6,Pm:3000,hole:true}],["bouteille",{...M.BOTTLE0,mode:"tapoter",fill:0.8}],["voix",{...M.VOICE0,src:"chuchotee"}],["hp",{...M.SPEAKER0,sig:"impulsion"}],["hp",{...M.SPEAKER0,sig:"complexe",V:12}],["hp",{...M.SPEAKER0,f:40,V:12}],["souffle",{...M.FLOW0,mode:"sifflement",U:40}],["bulle",{...M.POP0,mode:"impulsion"}],["membrane",{...M.MEMBRANE0,T:12000,tc:0.0003}],["lame",{...M.BAR0,L:0.15,xe:0.02}]);
for (const [id,P] of variants) { const rr=M.renderAll(S.makeSim(id,P),S.duration(id,P)); let n=0; for (const v of rr.p) if(!Number.isFinite(v)) n++; if(n||rr.pk<=0) bad++; process.stdout.write(`${id}:${rr.pk>0&&!n?"ok":"KO"} `); }
console.log("\nvariantes KO :", bad);

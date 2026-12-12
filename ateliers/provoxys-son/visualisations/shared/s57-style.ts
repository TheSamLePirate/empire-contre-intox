// S57 — feuille de style propre à l'atelier, scopée sous [data-sv="S57"] (jetons --sv-* de styles.css).
export const CSS = `
[data-sv="S57"] .sv__stage{position:relative;top:auto}
.s57-stage{display:flex;flex-direction:column;min-width:0}
/* ---------- parcours des scènes ---------- */
.s57-tabs{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:1px;background:var(--sv-line2);border-bottom:1px solid var(--sv-line2)}
.s57-tab{position:relative;display:flex;align-items:center;gap:9px;min-width:0;min-height:46px;padding:7px 11px;border:0;background:rgba(7,12,26,.92);color:var(--sv-muted);text-align:left;
 font-family:var(--sv-serif);font-size:.9rem;line-height:1.2;transition:background .18s,color .18s}
.s57-tab:hover{background:rgba(16,29,51,.95);color:var(--sv-parch)}
.s57-tab__n{flex:none;display:inline-grid;place-items:center;width:24px;height:24px;border:1px solid var(--sv-line);border-radius:50%;
 font-family:var(--sv-roman);font-size:.66rem;font-weight:700;color:var(--sv-gold);letter-spacing:0}
.s57-tab__t{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.s57-tab.is-start .s57-tab__n{border-color:rgba(214,172,85,.7);box-shadow:0 0 8px rgba(214,172,85,.25)}
.s57-tab[aria-selected="true"]{background:linear-gradient(180deg,rgba(95,227,200,.12),rgba(95,227,200,.03)),#08111f;color:var(--sv-ink)}
.s57-tab[aria-selected="true"]::after{content:"";position:absolute;left:0;right:0;bottom:0;height:2px;background:var(--sv-phos);box-shadow:0 0 10px var(--sv-phos-glow)}
.s57-tab[aria-selected="true"] .s57-tab__n{background:var(--sv-phos);border-color:var(--sv-phos);color:#04120f}
.s57-pick{display:none;align-items:center;gap:8px;padding:8px 10px;border-bottom:1px solid var(--sv-line2);background:rgba(7,12,26,.92)}
.s57-pick select{flex:1 1 auto;min-width:0;font-family:var(--sv-serif);font-size:.95rem}
.s57-pick button{flex:none;width:44px;min-height:44px;border:1px solid var(--sv-line2);border-radius:2px;background:#0b1424;color:var(--sv-gold-b);font-size:.9rem}
.s57-legendstart{grid-column:1/-1;display:flex;align-items:center;gap:8px;padding:5px 12px;background:rgba(7,12,26,.92);font-size:.8rem;color:var(--sv-soft)}
.s57-legendstart i{display:inline-block;width:12px;height:12px;border-radius:50%;border:1px solid rgba(214,172,85,.7);box-shadow:0 0 6px rgba(214,172,85,.3)}
/* ---------- chaîne : énergie → vibration → rayonnement ---------- */
.s57-chain{display:grid;grid-template-columns:minmax(0,1fr) 22px minmax(0,1fr) 22px minmax(0,1fr);align-items:stretch;gap:0;padding:12px 12px 10px;
 background:linear-gradient(180deg,rgba(11,20,36,.85),rgba(5,8,17,.6));border-bottom:1px solid var(--sv-line2)}
.s57-role{position:relative;min-width:0;padding:8px 11px 9px;border:1px solid var(--sv-line2);border-top:2px solid var(--c);border-radius:2px;background:rgba(5,8,17,.55);transition:box-shadow .25s,border-color .25s}
.s57-role__k{display:flex;align-items:center;gap:7px;font-family:var(--sv-roman);font-size:.62rem;font-weight:700;letter-spacing:.2em;color:var(--c)}
.s57-role__k::before{content:"";width:6px;height:6px;border-radius:50%;background:var(--c);box-shadow:0 0 6px var(--c)}
.s57-role p{margin:4px 0 0;font-size:.88rem;line-height:1.45;color:var(--sv-parch);text-wrap:pretty}
.s57-arrow{display:grid;place-items:center;color:var(--sv-gold);font-size:1rem;opacity:.8}
.s57-chain.is-driving .s57-role--e{box-shadow:0 0 0 1px var(--c),0 0 18px -4px var(--c)}
.s57-chain.is-driving .s57-arrow:first-of-type{color:var(--sv-gold-b)}
.s57-chain__foot{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:4px 18px;margin-top:8px;font-size:.84rem;line-height:1.45;color:var(--sv-soft)}
.s57-chain__foot b{font-family:var(--sv-roman);font-size:.6rem;letter-spacing:.18em;font-weight:700;color:var(--sv-gold);margin-right:6px}
.s57-chain__foot span{min-width:0}
.s57-state{font-family:var(--sv-roman);font-size:.6rem;letter-spacing:.16em;font-weight:700;padding:2px 7px;border:1px solid var(--sv-line);border-radius:2px;color:var(--sv-soft);white-space:nowrap}
.s57-state{display:none}
.s57-chain.is-driving .s57-state{display:inline;color:#1a1206;background:var(--sv-gold-b);border-color:var(--sv-gold-b)}
/* ---------- canvas ---------- */
.s57-cv{position:relative;border-top:1px solid var(--sv-line2)}
.s57-busy{position:absolute;right:12px;top:10px;z-index:4;font-family:var(--sv-roman);font-size:.6rem;letter-spacing:.18em;color:var(--sv-gold-b);pointer-events:none}
/* ---------- commandes ---------- */
[data-sv="S57"] details.s57-more{border:1px solid var(--sv-line2);border-radius:2px;background:rgba(5,8,17,.35)}
[data-sv="S57"] details.s57-more>summary{cursor:pointer;list-style:none;padding:10px 12px;font-family:var(--sv-roman);font-size:.62rem;font-weight:700;letter-spacing:.17em;color:var(--sv-gold);text-transform:uppercase}
[data-sv="S57"] details.s57-more>summary::-webkit-details-marker{display:none}
[data-sv="S57"] details.s57-more>summary::before{content:"+";display:inline-block;width:14px;color:var(--sv-gold-b)}
[data-sv="S57"] details.s57-more[open]>summary::before{content:"−"}
[data-sv="S57"] details.s57-more>div{display:grid;gap:12px;padding:2px 12px 12px}
.s57-scrub{display:grid;gap:4px}
.s57-scrub span{display:flex;justify-content:space-between;gap:10px;font-family:var(--sv-roman);font-size:.62rem;font-weight:600;letter-spacing:.15em;text-transform:uppercase;color:var(--sv-soft)}
.s57-scrub output{font-family:var(--sv-mono);font-size:.9rem;letter-spacing:0;text-transform:none;color:var(--sv-gold-b)}
.s57-vowels{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
.s57-vowels button{min-height:40px;border:1px solid var(--sv-line2);border-radius:2px;background:#0b1424;color:var(--sv-muted);font-family:var(--sv-serif);font-size:.95rem}
.s57-vowels button small{display:block;font-size:.72rem;color:var(--sv-soft)}
.s57-vowels button[aria-pressed="true"]{border-color:var(--sv-phos);color:var(--sv-phos);background:rgba(95,227,200,.09)}
/* ---------- sous la scène ---------- */
.s57-below{display:grid;gap:16px}
.s57-obs{margin:0;padding:12px 14px;border:1px solid var(--sv-line2);border-left:2px solid var(--sv-phos);border-radius:0 3px 3px 0;background:rgba(95,227,200,.035);
 font-size:.95rem;line-height:1.6;color:var(--sv-parch);text-wrap:pretty}
.s57-obs b{font-family:var(--sv-roman);font-size:.62rem;letter-spacing:.2em;color:var(--sv-phos);margin-right:8px}
.s57-panel{position:relative;padding:14px 14px 14px;border:1px solid var(--sv-line2);border-radius:3px;background:var(--sv-panel-bg)}
.s57-panel::before{content:"";position:absolute;left:-1px;right:-1px;top:-1px;height:2px;background:linear-gradient(90deg,transparent,var(--sv-gold-d) 18%,var(--sv-gold) 50%,var(--sv-gold-d) 82%,transparent);opacity:.75}
.s57-panel h4{margin:0 0 10px;font-family:var(--sv-roman);font-size:.72rem;font-weight:700;letter-spacing:.2em;text-transform:uppercase;color:var(--sv-gold)}
.s57-cmp-top{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(210px,100%),1fr));gap:6px;margin-bottom:12px}
.s57-cmp-top button{min-height:48px;padding:6px 10px;border:1px solid var(--sv-line2);border-radius:2px;background:#0b1424;color:var(--sv-muted);text-align:left;font-family:var(--sv-serif);font-size:.9rem;line-height:1.3}
.s57-cmp-top button b{display:block;font-family:var(--sv-roman);font-size:.6rem;letter-spacing:.16em;color:var(--sv-gold);font-weight:700}
.s57-cmp-top button[aria-pressed="true"]{border-color:var(--sv-phos);color:var(--sv-ink);background:rgba(95,227,200,.08)}
.s57-kv{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr));gap:8px 16px;margin:0 0 12px}
.s57-kv p{margin:0;font-size:.9rem;line-height:1.5;color:var(--sv-parch)}
.s57-kv p b{display:block;font-family:var(--sv-roman);font-size:.6rem;letter-spacing:.18em;color:var(--sv-gold);font-weight:700}
.s57-cmp-grid{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:14px;align-items:start}
@container sv (max-width: 900px){.s57-cmp-grid{grid-template-columns:minmax(0,1fr)}}
.s57-cmp-cv{position:relative;border:1px solid var(--sv-line2);border-radius:2px;background:var(--sv-void)}
.s57-tablewrap{overflow-x:auto;scrollbar-width:thin}
.s57-tablewrap .sv-table td:first-child{color:var(--sv-ink)}
.s57-sw{display:inline-block;width:10px;height:10px;margin-right:7px;border-radius:50%;vertical-align:baseline;background:var(--c);box-shadow:0 0 6px var(--c)}
.s57-cmp-btns{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.s57-cmp-btns>*{flex:1 1 auto}
.s57-defis{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(300px,100%),1fr));gap:10px}
.s57-defi{display:grid;gap:9px;align-content:start;padding:12px 13px;border:1px solid var(--sv-line2);border-radius:2px;background:rgba(5,8,17,.45)}
.s57-defi h5{margin:0;font-family:var(--sv-serif);font-size:1rem;font-weight:600;line-height:1.4;color:var(--sv-ink)}
.s57-defi h5 span{display:block;font-family:var(--sv-roman);font-size:.58rem;font-weight:700;letter-spacing:.2em;color:var(--sv-gold);margin-bottom:3px}
.s57-defi .sv-row{gap:6px}
.s57-qcm{display:grid;gap:6px}
.s57-qcm button{min-height:40px;padding:7px 10px;border:1px solid var(--sv-line2);border-radius:2px;background:#0b1424;color:var(--sv-muted);text-align:left;font-family:var(--sv-serif);font-size:.9rem;line-height:1.35}
.s57-qcm button[aria-pressed="true"].is-ok{border-color:var(--sv-phos);color:var(--sv-phos);background:rgba(95,227,200,.08)}
.s57-qcm button[aria-pressed="true"].is-no{border-color:var(--sv-warn);color:var(--sv-warn);background:rgba(255,154,110,.06)}
.s57-fb{margin:0;padding:8px 10px;border-left:2px solid var(--c,var(--sv-gold));background:rgba(214,172,85,.05);font-size:.88rem;line-height:1.5;color:var(--sv-parch)}
.s57-fb.is-ok{--c:var(--sv-phos);background:rgba(95,227,200,.05)}
.s57-fb.is-no{--c:var(--sv-warn);background:rgba(255,154,110,.05)}
[data-sv="S57"] details.s57-corr{font-size:.88rem;line-height:1.55;color:var(--sv-muted)}
[data-sv="S57"] details.s57-corr summary{cursor:pointer;font-family:var(--sv-roman);font-size:.6rem;font-weight:700;letter-spacing:.18em;color:var(--sv-gold);text-transform:uppercase;padding:4px 0}
[data-sv="S57"] details.s57-corr p{margin:6px 0 0}
/* ---------- largeurs ---------- */
@container sv (max-width: 1100px){
 .s57-tab{font-size:.84rem;padding:7px 8px;gap:7px}
}
@container sv (max-width: 820px){
 .s57-tabs{display:none}
 .s57-pick{display:flex}
}
@container sv (max-width: 700px){
 .s57-chain{grid-template-columns:minmax(0,1fr);gap:6px;padding:10px}
 .s57-arrow{height:12px;transform:rotate(90deg)}
}
@container sv (min-width: 1800px){
 .s57-tab{font-size:1rem;min-height:52px}
 .s57-role p{font-size:.95rem}
}
/* ---------- plein écran ---------- */
.atelier.is-full [data-sv="S57"] .sv__stage{height:auto;max-height:calc(100dvh - 120px);overflow-y:auto;scrollbar-width:thin}
.atelier.is-full [data-sv="S57"] .s57-cv .sv-canvas{aspect-ratio:auto;max-height:none}
.atelier.is-full [data-sv="S57"] .s57-cv--scene .sv-canvas{height:calc(52dvh - 150px);min-height:260px}
.atelier.is-full [data-sv="S57"] .s57-cv--ana .sv-canvas{height:calc(44dvh - 110px);min-height:230px}
@media (prefers-reduced-motion: reduce){ .s57-role,.s57-tab{transition:none} }
`;

// S34 — feuille de style du studio, scopée sous `.s34` (jetons `--sv-*` de styles.css).
// Codex ECI : nuit, or, phosphore ; Cinzel en capitales pour les libellés, mono pour les valeurs.
export const CSS = `
.s34{--th:54px;--ch:34px;container-type:inline-size;container-name:s34;position:relative;display:flex;flex-direction:column;min-width:0;outline:none;
 border:1px solid var(--sv-line2);border-radius:2px;background:radial-gradient(120% 60% at 50% -12%,rgba(214,172,85,.06),transparent 62%),#060b17;
 -webkit-user-select:none;user-select:none}
.s34 input,.s34 select,.s34 textarea{-webkit-user-select:text;user-select:text}
.s34 > *{min-width:0}
.s34 button{touch-action:manipulation}
.s34 .s34-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.s34-ic{flex:none;display:block}
.s34-gk{font-family:var(--sv-roman);font-size:.62rem;letter-spacing:.16em;text-transform:uppercase;color:var(--sv-soft);line-height:1.1;white-space:nowrap}
.s34-row{display:flex;align-items:center;gap:4px;flex-wrap:wrap}
.s34-num{display:inline-flex;align-items:center;justify-content:center;min-width:36px;font-family:var(--sv-mono);font-size:.92rem;color:var(--sv-gold-b);font-variant-numeric:tabular-nums}
.s34-hint{margin:0;font-size:.84rem;line-height:1.45;color:var(--sv-soft)}
.s34-hint b{color:var(--sv-muted);font-weight:600}
.s34-tsep{flex:none;width:1px;align-self:stretch;margin:4px 4px;background:var(--sv-line2)}
.s34-empty{margin:0;padding:22px 12px;display:grid;justify-items:start;gap:10px;font-style:italic;color:var(--sv-soft)}
/* ---------- boutons ---------- */
.s34 .s34-b{position:relative;display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:36px;min-height:36px;padding:0 10px;
 border:1px solid var(--sv-line2);border-radius:2px;background:linear-gradient(180deg,#101d33,#0b1424);color:var(--sv-muted);
 font-family:var(--sv-roman);font-size:.64rem;letter-spacing:.12em;text-transform:uppercase;white-space:nowrap;
 transition:border-color .18s,color .18s,background .18s,box-shadow .18s,transform .1s}
.s34 .s34-b.is-ic{padding:0;width:36px}
.s34 .s34-b:hover:not(:disabled){border-color:var(--sv-gold);color:var(--sv-gold-b)}
.s34 .s34-b:active:not(:disabled){transform:translateY(1px)}
.s34 .s34-b[aria-pressed="true"],.s34 .s34-b.is-on{border-color:var(--sv-phos);color:var(--sv-phos);background:rgba(95,227,200,.09);box-shadow:inset 0 0 10px rgba(95,227,200,.08)}
.s34 .s34-b.is-acc{border-color:rgba(214,172,85,.55);color:var(--sv-gold-b);background:linear-gradient(180deg,rgba(214,172,85,.16),rgba(214,172,85,.05))}
.s34 .s34-b.is-acc:hover:not(:disabled){background:linear-gradient(180deg,rgba(214,172,85,.26),rgba(214,172,85,.1))}
.s34 .s34-b.is-danger:hover:not(:disabled){border-color:var(--sv-warn);color:var(--sv-warn)}
.s34 .s34-b.is-rec,.s34 .s34-recb{color:#ff8a78}
.s34 .s34-recb[aria-pressed="true"]{border-color:#ff6b57;color:#1a0806;background:#ff6b57;box-shadow:0 0 14px rgba(255,107,87,.45)}
.s34-seg{display:flex}
.s34-seg .s34-b{border-radius:0;margin-left:-1px}
.s34-seg .s34-b:first-child{border-radius:2px 0 0 2px;margin-left:0}
.s34-seg .s34-b:last-child{border-radius:0 2px 2px 0}
.s34-seg .s34-b.is-on{z-index:1;border-color:var(--sv-gold);color:var(--sv-gold-b);background:rgba(214,172,85,.13);box-shadow:none}
.s34-segw{display:flex;flex-direction:column;gap:3px;min-width:0}
.s34-sel{display:flex;flex-direction:column;gap:3px;min-width:0}
.s34-sel select{min-height:36px;max-width:100%;padding:0 26px 0 9px;border:1px solid var(--sv-line2);border-radius:2px;color:var(--sv-parch);font-family:var(--sv-serif);font-size:.88rem;
 background:#0b1424 url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath d='M0 0l5 6 5-6z' fill='%23d6ac55'/%3E%3C/svg%3E") no-repeat right 9px center;appearance:none;cursor:pointer}
.s34-sel select:hover{border-color:var(--sv-gold)}
.s34-sel select option{background:#0b1424;color:#e7dcc1}
.s34 .s34-lbl{margin-left:4px}
/* ---------- transport ---------- */
.s34-tp{display:flex;flex-wrap:wrap;align-items:flex-end;gap:8px 12px;padding:9px 12px;border-bottom:1px solid var(--sv-line);
 background:linear-gradient(180deg,#0f1c31,#080f1d);box-shadow:inset 0 1px 0 rgba(243,217,138,.08)}
.s34-tp-g{position:relative;display:flex;flex-direction:column;gap:3px;min-width:0}
.s34-tp-main{flex-direction:row;align-items:center;gap:4px}
.s34 .s34-play{min-width:118px;min-height:46px;font-size:.7rem;font-weight:700;color:#1a1206;border-color:transparent;
 background:linear-gradient(135deg,var(--sv-gold-b),var(--sv-gold) 55%,var(--sv-gold-d))}
.s34 .s34-play:hover:not(:disabled){color:#1a1206;border-color:transparent;filter:brightness(1.08)}
.s34 .s34-play.is-on{background:rgba(95,227,200,.1);color:var(--sv-phos);border-color:var(--sv-phos);box-shadow:inset 0 0 18px rgba(95,227,200,.15),0 0 14px rgba(95,227,200,.14)}
.s34 .s34-play.is-on:hover{color:var(--sv-phos);border-color:var(--sv-phos)}
.s34-lcd{display:grid;grid-template-columns:auto auto;align-items:end;gap:0 12px;min-width:170px;padding:4px 11px;border:1px solid rgba(95,227,200,.28);border-radius:2px;
 background:linear-gradient(180deg,#04120f,#020908);box-shadow:inset 0 0 18px rgba(95,227,200,.08)}
.s34.is-rec .s34-lcd{border-color:rgba(255,107,87,.6);box-shadow:inset 0 0 18px rgba(255,107,87,.14)}
.s34-lcd-k{grid-column:1/-1;font-family:var(--sv-roman);font-size:.58rem;letter-spacing:.16em;text-transform:uppercase;color:rgba(95,227,200,.62)}
.s34-lcd-pos{font-family:var(--sv-mono);font-size:1.42rem;line-height:1.2;color:var(--sv-phos);text-shadow:0 0 10px var(--sv-phos-glow);font-variant-numeric:tabular-nums;white-space:nowrap;min-width:5.2ch}
.s34-lcd-sub{display:grid;justify-items:end;font-family:var(--sv-mono);font-size:.76rem;line-height:1.35;color:rgba(95,227,200,.75);font-variant-numeric:tabular-nums;white-space:nowrap}
.s34-dv{display:flex;flex-direction:column;justify-content:space-between;gap:3px}
.s34-dv-k{font-family:var(--sv-roman);font-size:.62rem;letter-spacing:.16em;text-transform:uppercase;color:var(--sv-soft);line-height:1.1}
.s34-dv-row{display:flex;align-items:stretch;gap:4px}
.s34-dv-val{display:inline-flex;align-items:baseline;justify-content:center;gap:4px;min-width:72px;min-height:36px;padding:5px 8px;cursor:ns-resize;touch-action:none;
 border:1px solid var(--sv-line);border-radius:2px;background:#060c18;box-shadow:inset 0 0 10px rgba(0,0,0,.6)}
.s34-dv-val b{font-family:var(--sv-mono);font-size:1.06rem;font-weight:500;color:var(--sv-gold-b);font-variant-numeric:tabular-nums}
.s34-dv-val small{font-family:var(--sv-mono);font-size:.68rem;color:var(--sv-soft)}
.s34-dv-val:hover{border-color:var(--sv-gold)}
.s34 .s34-projb{max-width:220px;justify-content:flex-start;text-transform:none;letter-spacing:.01em;font-family:var(--sv-serif);font-size:.9rem;color:var(--sv-parch)}
.s34-projn{overflow:hidden;text-overflow:ellipsis}
.s34-mm{display:grid;gap:3px;min-width:140px;padding:5px 10px;text-align:left;border:1px solid var(--sv-line2);border-radius:2px;background:#060c18;color:var(--sv-muted)}
.s34-mm:hover{border-color:var(--sv-gold)}
.s34-mm-bars{display:grid;gap:3px}
.s34-mm-bars i{display:block;height:5px;border-radius:1px;background:linear-gradient(90deg,var(--sv-phos-d),var(--sv-phos) 62%,var(--sv-gold-b) 86%,var(--sv-warn));clip-path:inset(0 100% 0 0)}
.s34-mm-v{font-family:var(--sv-mono);font-size:.78rem;color:var(--sv-phos);font-variant-numeric:tabular-nums;white-space:nowrap}
.s34-tabs .s34-mm{align-self:center;grid-template-columns:auto 96px auto;align-items:center;gap:10px;min-width:0;margin:0 8px;padding:5px 10px}
.s34-tp-end{flex-direction:row;align-items:center;gap:4px;margin-left:auto}
.s34-prog{position:relative;display:flex;align-items:center;gap:10px;padding:6px 12px;border-bottom:1px solid var(--sv-line2);font-family:var(--sv-mono);font-size:.8rem;color:var(--sv-phos);overflow:hidden}
.s34-prog i{position:absolute;left:0;bottom:0;height:2px;width:100%;background:var(--sv-phos);transform-origin:left;transition:transform .2s}
.s34-banner{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:8px 12px;border-bottom:1px solid var(--sv-line);background:rgba(214,172,85,.07);font-size:.9rem;color:var(--sv-parch)}
.s34-banner b{color:var(--sv-gold-b);font-weight:600}
/* ---------- onglets ---------- */
.s34-tabs{position:relative;display:flex;align-items:stretch;border-bottom:1px solid var(--sv-line);background:rgba(5,8,17,.6)}
.s34 .s34-tab{position:relative;display:flex;align-items:center;justify-content:center;gap:7px;min-height:42px;padding:6px 16px;border:0;border-right:1px solid var(--sv-line2);background:none;
 font-family:var(--sv-roman);font-size:.64rem;letter-spacing:.14em;text-transform:uppercase;color:var(--sv-soft);transition:color .2s,background .2s}
.s34 .s34-tab::after{content:"";position:absolute;left:14%;right:14%;bottom:-1px;height:2px;background:var(--sv-gold);transform:scaleX(0);transition:transform .3s var(--sv-ease)}
.s34 .s34-tab:hover{color:var(--sv-gold-b)}
.s34 .s34-tab[aria-selected="true"]{color:var(--sv-gold-b);background:linear-gradient(180deg,transparent,rgba(214,172,85,.08))}
.s34 .s34-tab[aria-selected="true"]::after{transform:scaleX(1)}
.s34-tabs-ctx{margin-left:auto;display:flex;align-items:center;gap:8px;padding:0 14px;font-family:var(--sv-serif);font-style:italic;font-size:.88rem;color:var(--sv-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.s34-tabs-ctx i{flex:none;width:9px;height:9px;border-radius:50%;background:var(--tc);box-shadow:0 0 8px var(--tc)}
/* ---------- zone centrale ---------- */
.s34-main{display:flex;flex-direction:column;min-width:0;min-height:0}
.s34-split{flex:none;height:9px;cursor:ns-resize;touch-action:none;display:flex;align-items:center;justify-content:center;background:#050811;border-top:1px solid var(--sv-line2);border-bottom:1px solid var(--sv-line2)}
.s34-split i{width:44px;height:3px;border-radius:2px;background:rgba(214,172,85,.35);transition:background .2s}
.s34-split:hover i,.s34-split:focus-visible i{background:var(--sv-gold-b)}
.s34-lower{display:flex;flex-direction:column;min-width:0;min-height:0}
.s34-panel{padding:10px 12px 12px;min-width:0}
/* ---------- morceau ---------- */
.s34-arr{display:flex;flex-direction:column;min-width:0;min-height:0}
.s34-arr-tools{position:relative;flex:none;display:flex;flex-wrap:wrap;align-items:center;gap:4px;padding:6px 8px;border-bottom:1px solid var(--sv-line2);background:rgba(7,12,26,.7)}
.s34-arr-hint{margin-left:6px;font-size:.8rem;font-style:italic;color:var(--sv-soft);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;flex:1 1 200px}
.s34-arr-body{flex:1;min-height:0;display:grid;grid-template-columns:var(--hw) minmax(0,1fr)}
.s34-arr-side{display:flex;flex-direction:column;min-height:0;border-right:1px solid var(--sv-line);background:#070d1a}
.s34-arr-corner{flex:none;height:var(--rh,30px);display:flex;align-items:center;padding:0 10px;border-bottom:1px solid rgba(214,172,85,.25);background:#070d1a}
.s34-arr-heads{flex:1;min-height:0;overflow:hidden;position:relative}
.s34-arr-hin{will-change:transform}
.s34-th{position:relative;height:var(--th);display:grid;grid-template-columns:18px minmax(0,1fr) auto;align-items:center;gap:4px;padding:0 6px 0 3px;
 border-bottom:1px solid rgba(244,236,216,.06);box-shadow:inset 3px 0 0 var(--tc);background:#070d1a;transition:background .15s}
.s34-th:hover{background:#0a1322}
.s34-th.is-sel{background:linear-gradient(90deg,color-mix(in srgb,var(--tc) 16%,#070d1a),#0a1322)}
.s34-th.is-drop{box-shadow:inset 3px 0 0 var(--tc),inset 0 2px 0 var(--sv-gold-b)}
.s34-th.is-drag{opacity:.55}
.s34 .s34-th-grip{align-self:stretch;display:flex;align-items:center;justify-content:center;width:18px;padding:0;border:0;background:none;color:var(--sv-soft);cursor:grab;touch-action:none}
.s34 .s34-th-grip:hover{color:var(--sv-gold-b)}
.s34-th-main{display:grid;gap:2px;min-width:0}
.s34 .s34-th-name{min-width:0;padding:0;border:0;background:none;text-align:left;font-family:var(--sv-roman);font-size:.66rem;letter-spacing:.08em;text-transform:uppercase;color:var(--sv-ink);
 white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.s34 .s34-th-inst{min-width:0;padding:0;border:0;background:none;text-align:left;font-family:var(--sv-serif);font-style:italic;font-size:.78rem;color:var(--sv-soft);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.s34 .s34-th-inst:hover{color:var(--sv-gold-b)}
.s34-th-in{width:100%;min-width:0;padding:2px 4px;border:1px solid var(--sv-gold);border-radius:2px;background:#050811;color:var(--sv-ink);font-family:var(--sv-roman);font-size:.66rem;letter-spacing:.06em}
.s34-th-lv{display:block;height:3px;border-radius:1px;background:#02050c;overflow:hidden}
.s34-th-lv i{display:block;height:100%;background:linear-gradient(90deg,var(--sv-phos-d),var(--sv-phos) 70%,var(--sv-gold-b) 88%,var(--sv-warn));transform-origin:left;transform:scaleX(0)}
.s34-th-btns{display:flex;gap:3px}
.s34 .s34-ms{flex:none;display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;padding:0;border:1px solid var(--sv-line2);border-radius:2px;background:#0b1424;
 font-family:var(--sv-mono);font-size:.74rem;color:var(--sv-soft);transition:all .15s}
.s34 .s34-ms:hover{border-color:var(--sv-gold);color:var(--sv-gold-b)}
.s34 .s34-ms.is-m[aria-pressed="true"]{border-color:var(--sv-warn);color:#1a0d06;background:var(--sv-warn)}
.s34 .s34-ms.is-s[aria-pressed="true"]{border-color:var(--sv-phos);color:#04120f;background:var(--sv-phos)}
.s34 .s34-ms.is-r{color:rgba(255,120,100,.6)}
.s34 .s34-ms.is-r[aria-pressed="true"]{border-color:#ff6b57;color:#1a0806;background:#ff6b57}
.s34 .s34-th-add{display:flex;align-items:center;gap:6px;width:100%;min-height:36px;padding:0 10px;border:0;border-bottom:1px dashed rgba(214,172,85,.2);background:none;
 font-family:var(--sv-roman);font-size:.6rem;letter-spacing:.14em;text-transform:uppercase;color:var(--sv-soft)}
.s34 .s34-th-add:hover{color:var(--sv-gold-b);background:rgba(214,172,85,.05)}
.s34-arr-sc{position:relative;overflow:auto;min-height:0;overscroll-behavior:contain;scrollbar-color:var(--sv-gold-d) #050811;background:#060b17}
.s34-arr-in{position:relative}
.s34-arr-cv{position:sticky;left:0;top:0;display:block;touch-action:none;outline:none}
.s34-arr-cv:focus-visible{outline:2px solid var(--sv-gold-b);outline-offset:-2px}
/* morceau, écran étroit : en-têtes en étiquettes, barre d'actions du clip choisi */
.s34-arr-sp{flex:1 1 0;min-width:0}
.s34-arr.is-c .s34-arr-tools{flex-wrap:nowrap;gap:4px;padding:6px}
.s34-arr.is-c .s34-arr-tools > .s34-b{flex:none}
.s34-arr.is-c .s34-arr-corner{padding:0 8px}
.s34-th.is-c{grid-template-columns:minmax(0,1fr);gap:0;padding:0;box-shadow:inset 4px 0 0 var(--tc)}
.s34 .s34-thc{display:grid;grid-template-rows:minmax(0,1fr) auto auto;align-content:center;gap:3px;width:100%;height:100%;min-width:0;padding:5px 6px 6px 10px;border:0;background:none;text-align:left;cursor:pointer}
.s34 .s34-thc:focus-visible{outline:2px solid var(--sv-gold-b);outline-offset:-2px}
.s34-thc-n{align-self:center;min-width:0;font-family:var(--sv-serif);font-size:.8rem;line-height:1.12;color:var(--sv-ink);overflow:hidden;overflow-wrap:anywhere;
 display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.s34-th.is-c.is-sel .s34-thc-n{color:var(--sv-gold-b)}
.s34-th.is-c.is-mute .s34-thc-n{color:var(--sv-soft)}
.s34-thc-st{display:flex;align-items:center;gap:3px;height:14px;color:rgba(214,172,85,.55)}
.s34-thc-st b{display:inline-flex;align-items:center;justify-content:center;width:15px;height:14px;border-radius:2px;font-family:var(--sv-mono);font-size:.62rem;font-weight:600;line-height:1}
.s34-thc-st b.is-m{background:var(--sv-warn);color:#1a0d06}
.s34-thc-st b.is-s{background:var(--sv-phos);color:#04120f}
.s34-thc-st b.is-r{background:#ff6b57;color:#1a0806}
.s34-arr.is-c .s34-th-add{justify-content:center;min-height:48px;padding:0 4px}
.s34-arr-act{flex:none;display:flex;align-items:center;gap:4px;min-height:53px;padding:6px;border-top:1px solid var(--sv-line);background:linear-gradient(180deg,#0f1c31,#080f1d);animation:s34pop .16s var(--sv-ease)}
.s34-arr-act-n{flex:1 1 0;min-width:0;display:flex;align-items:center;gap:7px;padding-left:4px;font-family:var(--sv-serif);font-style:italic;font-size:.9rem;color:var(--sv-parch);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.s34-arr-act-n i{flex:none;width:9px;height:9px;border-radius:50%;background:var(--tc);box-shadow:0 0 8px var(--tc)}
.s34-arr-act .s34-b.is-acc{padding:0 10px}
.s34-arr-tip{flex:none;margin:0;min-height:53px;padding:8px 10px;border-top:1px solid var(--sv-line2);background:rgba(5,8,17,.6);
 font-size:.8rem;line-height:1.4;font-style:italic;color:var(--sv-soft)}
.s34-arr-tip b{font-style:normal;font-weight:600;color:var(--sv-muted)}
.s34-menu-t.is-c{min-width:min(300px,calc(100% - 12px))}
.s34-menu-t.is-c .s34-mi{min-height:44px}
.s34-menu-ms{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin:4px 8px 8px}
.s34 .s34-menu-ms .s34-ms{width:auto;height:50px;flex-direction:column;gap:3px}
.s34 .s34-menu-ms .s34-ms b{font-weight:600;font-size:.9rem;line-height:1}
.s34 .s34-menu-ms .s34-ms small{font-family:var(--sv-serif);font-size:.76rem;line-height:1}
.s34-menu-row{display:grid;grid-template-columns:1fr 1fr;gap:4px}
@container s34 (max-width:419px){ .s34-arr-act-n{display:none} .s34-arr-act{justify-content:space-between} }
@container s34 (max-width:339px){ .s34-arr .s34-b[aria-label^="Tout voir"]{display:none} }
@container s34 (max-width:379px){ .s34-arr-clipl{display:none} .s34-arr-act .s34-b[aria-label="Désélectionner"]{display:none} }
.s34-ph{position:absolute;left:0;top:0;bottom:0;width:2px;margin-left:-1px;background:var(--sv-phos);box-shadow:0 0 8px var(--sv-phos-glow);pointer-events:none;display:none;z-index:3}
/* ---------- menus ---------- */
.s34-pop{position:absolute;z-index:60;min-width:250px;max-width:min(380px,calc(100% - 12px));overflow:auto;padding:6px;border:1px solid var(--sv-line);border-radius:2px;
 background:linear-gradient(180deg,#101d33,#0a1222);box-shadow:0 18px 44px rgba(0,0,0,.65),0 0 0 1px rgba(0,0,0,.4);animation:s34pop .16s var(--sv-ease)}
@keyframes s34pop{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}
.s34-menu-h{margin:6px 8px 4px;font-family:var(--sv-roman);font-size:.6rem;letter-spacing:.16em;text-transform:uppercase;color:var(--sv-gold)}
.s34-menu-note{margin:6px 8px 4px;font-size:.8rem;line-height:1.4;color:var(--sv-soft)}
.s34 .s34-mi{display:grid;gap:1px;width:100%;padding:7px 9px;border:1px solid transparent;border-radius:2px;background:none;text-align:left;color:var(--sv-parch)}
.s34 .s34-mi b{font-family:var(--sv-serif);font-weight:500;font-size:.94rem}
.s34 .s34-mi small{font-size:.78rem;line-height:1.35;color:var(--sv-soft)}
.s34 .s34-mi:hover:not(:disabled),.s34 .s34-mi:focus-visible{border-color:var(--sv-line);background:rgba(214,172,85,.08)}
.s34 .s34-mi.is-on b{color:var(--sv-gold-b)}
.s34 .s34-mi.is-danger b{color:var(--sv-warn)}
.s34 .s34-mi:disabled{opacity:.45}
.s34-menu-name{display:grid;gap:4px;margin:4px 8px 8px}
.s34-menu-name input{min-height:34px;padding:0 8px;border:1px solid var(--sv-line);border-radius:2px;background:#050811;color:var(--sv-ink);font-family:var(--sv-serif);font-size:.95rem}
.s34-swatches{display:grid;grid-template-columns:repeat(6,1fr);gap:5px;margin:4px 8px 8px}
.s34 .s34-sw{width:100%;aspect-ratio:1;min-height:24px;border:2px solid transparent;border-radius:50%;padding:0}
.s34 .s34-sw[aria-pressed="true"]{border-color:var(--sv-ink);box-shadow:0 0 0 2px #050811 inset}
/* ---------- éditeur ---------- */
.s34-ed{display:flex;flex-direction:column;gap:8px;min-width:0;min-height:0}
.s34-ed-tools{display:flex;flex-wrap:wrap;align-items:flex-end;gap:6px 8px}
.s34-ed-t{display:inline-flex;align-items:center;gap:8px;align-self:center;font-family:var(--sv-roman);font-size:.68rem;letter-spacing:.14em;text-transform:uppercase;color:var(--sv-ink);white-space:nowrap}
.s34-ed-t i{flex:none;width:10px;height:10px;border-radius:50%;background:var(--tc);box-shadow:0 0 8px var(--tc)}
.s34-ed-name input{width:150px;min-height:36px;padding:0 8px;border:1px solid var(--sv-line2);border-radius:2px;background:#050811;color:var(--sv-ink);font-family:var(--sv-serif);font-size:.92rem}
.s34-ed-name input:focus{border-color:var(--sv-gold);outline:none}
.s34-ed-bars{display:flex;align-items:center;gap:4px}
.s34-vel{display:flex;align-items:center;gap:6px;min-height:36px}
.s34-vel input{width:86px;accent-color:var(--sv-gold)}
.s34-vel b{font-family:var(--sv-mono);font-weight:500;font-size:.82rem;color:var(--sv-gold-b);min-width:2.2ch}
.s34-roll{display:flex;flex-direction:column;min-width:0;height:var(--rollh,440px)}
.s34-roll-sc{position:relative;flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;border:1px solid var(--sv-line2);border-radius:2px;background:#060b17;scrollbar-color:var(--sv-gold-d) #050811}
.s34-roll-in{position:relative}
.s34-roll-cv{position:sticky;left:0;top:0;display:block;touch-action:none;outline:none}
.s34-roll-cv:focus-visible{outline:2px solid var(--sv-gold-b);outline-offset:-2px}
.s34-ph.is-roll{bottom:auto}
.s34-roll-foot{flex:none;display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;padding-top:6px}
.s34-roll-info{font-family:var(--sv-mono);font-size:.8rem;color:var(--sv-muted);min-width:0}
.s34-roll-z{display:flex;gap:4px}
.s34-roll-foot .s34-hint{flex:1 1 260px;text-align:right;font-size:.8rem}
/* pas à pas */
.s34-stepw{display:flex;flex-direction:column;gap:8px;min-width:0}
.s34-stepw > *{flex:none}
.s34-pages{display:flex;flex-wrap:wrap;gap:4px}
.s34-stsc{overflow-x:auto;overscroll-behavior-x:contain;border:1px solid var(--sv-line2);border-radius:2px;background:rgba(5,8,17,.6);scrollbar-color:var(--sv-gold-d) transparent}
.s34-steps{--hw:170px;--cw:34px;--sh:38px;display:grid;grid-template-columns:var(--hw) repeat(var(--n),minmax(var(--cw),1fr));gap:4px 3px;padding:6px 8px 8px 0;
 min-width:calc(var(--hw) + var(--n) * (var(--cw) + 3px) + 10px);-webkit-user-select:none;user-select:none}
.s34-st-h{position:sticky;left:0;z-index:2;background:#070d1a}
.s34-st-r{--ph:0;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:3px;min-height:24px;font-family:var(--sv-mono);font-size:.7rem;color:var(--sv-soft)}
.s34-st-r.is-b{color:var(--sv-gold)}
.s34-st-r i{width:6px;height:6px;border-radius:50%;background:color-mix(in srgb,var(--sv-gold-b) calc(var(--ph) * 100%),rgba(244,236,216,.12));box-shadow:0 0 calc(var(--ph) * 10px) var(--sv-gold-b)}
.s34 .s34-st-name{position:sticky;left:0;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:6px;min-height:var(--sh);padding:0 8px 0 12px;border:0;border-right:1px solid var(--sv-line2);
 background:#070d1a;box-shadow:inset 3px 0 0 var(--tc),8px 0 10px -8px rgba(0,0,0,.9);text-align:left;font-family:var(--sv-serif);font-size:.86rem;color:var(--sv-muted);min-width:0}
.s34 .s34-st-name span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.s34 .s34-st-name small{font-family:var(--sv-mono);font-size:.7rem;color:var(--sv-soft)}
.s34 .s34-st-name:hover{color:var(--sv-ink)}
.s34 .s34-st-name.is-sel{color:var(--sv-ink);background:color-mix(in srgb,var(--tc) 14%,#070d1a)}
.s34 .s34-st-c{--ph:0;position:relative;min-height:var(--sh);padding:0;border:1px solid rgba(244,236,216,.08);border-radius:2px;background:rgba(18,30,52,.62);
 filter:brightness(calc(1 + var(--ph) * .45));box-shadow:inset 0 0 0 calc(var(--ph) * 1px) rgba(243,217,138,.8);transition:background .08s,border-color .15s}
.s34 .s34-st-c.g2{background:rgba(11,20,36,.72)}
.s34 .s34-st-c.q{margin-left:4px}
.s34 .s34-st-c:hover{border-color:color-mix(in srgb,var(--tc) 70%,transparent)}
.s34 .s34-st-c.on{background:color-mix(in srgb,var(--tc) 46%,#0b1424);border-color:color-mix(in srgb,var(--tc) 75%,transparent)}
.s34 .s34-st-c.acc{background:var(--tc);border-color:var(--tc);box-shadow:0 0 12px color-mix(in srgb,var(--tc) 45%,transparent),inset 0 0 0 calc(var(--ph) * 2px) #fff8e6}
.s34 .s34-st-c.acc::before{content:"";position:absolute;top:4px;right:4px;width:6px;height:6px;transform:rotate(45deg);background:#050811;opacity:.75}
.s34-st-tools{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;padding:8px 10px;border:1px solid var(--sv-line2);border-radius:2px;background:rgba(5,8,17,.5)}
.s34-st-tools .s34-hint{flex:1 1 280px}
/* ---------- potentiomètres et faders ---------- */
.s34k{--kc:var(--sv-gold);display:grid;justify-items:center;gap:1px;width:62px;min-width:0}
.s34k-dial{width:42px;height:42px;border-radius:50%;cursor:ns-resize;touch-action:none}
.s34k-dial svg{width:100%;height:100%;overflow:visible}
.s34k-cap{fill:#101d33;stroke:rgba(244,236,216,.16);stroke-width:1}
.s34k-dial:hover .s34k-cap{stroke:var(--sv-gold)}
.s34k-track{fill:none;stroke:rgba(244,236,216,.12);stroke-width:3;stroke-linecap:round}
.s34k-val{fill:none;stroke:var(--kc);stroke-width:3;stroke-linecap:round;filter:drop-shadow(0 0 3px color-mix(in srgb,var(--kc) 50%,transparent))}
.s34k-ptr{stroke:var(--sv-ink);stroke-width:2;stroke-linecap:round}
.s34k-l{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:var(--sv-roman);font-size:.58rem;letter-spacing:.08em;text-transform:uppercase;color:var(--sv-soft)}
.s34k-v{max-width:100%;overflow:hidden;white-space:nowrap;font-family:var(--sv-mono);font-size:.7rem;color:var(--sv-gold-b);font-variant-numeric:tabular-nums}
.s34-pgs{display:flex;flex-wrap:wrap;gap:8px;align-items:stretch}
.s34-pg{min-width:0;margin:0;padding:4px 8px 8px;border:1px solid var(--sv-line2);border-radius:2px;background:rgba(5,8,17,.45)}
.s34-pg legend{padding:0 6px;font-family:var(--sv-roman);font-size:.6rem;letter-spacing:.16em;text-transform:uppercase;color:var(--sv-gold)}
.s34-pg-b{display:flex;flex-wrap:wrap;align-items:flex-end;gap:4px 4px}
.s34-pc{display:flex;align-items:flex-end;padding:0 2px 4px}
.s34-pc .s34-b{min-height:32px;padding:0 8px;font-size:.6rem}
.s34-pc .s34-sel select{min-height:32px;font-size:.84rem}
.s34f{--kc:var(--sv-gold);display:grid;justify-items:center;gap:4px}
.s34f-body{display:flex;align-items:stretch;gap:5px;height:190px}
.s34f-scale{position:relative;width:22px;margin:11px 0}
.s34f-scale span{position:absolute;right:0;transform:translateY(50%);font-family:var(--sv-mono);font-size:.62rem;line-height:1;color:var(--sv-soft)}
.s34f-rail{position:relative;width:28px;cursor:ns-resize;touch-action:none;border-radius:2px}
.s34f-groove{position:absolute;left:50%;top:11px;bottom:11px;width:4px;transform:translateX(-50%);border-radius:2px;background:#02050c;box-shadow:inset 0 0 0 1px rgba(244,236,216,.1)}
.s34f-cap{position:absolute;left:0;right:0;height:22px;border-radius:2px;background:linear-gradient(180deg,#3a3a36,#1c1c1a 45%,#2c2b27);border:1px solid rgba(244,236,216,.25);box-shadow:0 3px 6px rgba(0,0,0,.6)}
.s34f-cap::after{content:"";position:absolute;left:3px;right:3px;top:50%;height:2px;margin-top:-1px;background:var(--kc)}
.s34f-rail:hover .s34f-cap{border-color:var(--sv-gold)}
.s34f-v{font-family:var(--sv-mono);font-size:.78rem;color:var(--sv-gold-b);font-variant-numeric:tabular-nums;white-space:nowrap}
.s34f-v small{font-size:.68rem;color:var(--sv-soft)}
/* vu-mètre stéréo */
.s34-sm{position:relative;display:flex;gap:2px;margin:11px 0}
.s34-sm-ch{position:relative;width:7px;overflow:hidden;border-radius:1px;background:#02050c;box-shadow:inset 0 0 0 1px rgba(244,236,216,.08)}
.s34-sm-rms{position:absolute;inset:0;background:linear-gradient(0deg,var(--sv-phos-d),var(--sv-phos) 55%,var(--sv-gold-b) 76%,var(--sv-warn) 82%);clip-path:inset(100% 0 0 0)}
.s34-sm-pk{position:absolute;inset:0;border-top:2px solid rgba(243,217,138,.9);transform:translateY(100%)}
.s34-sm-hd{position:absolute;inset:0;border-top:1px solid var(--sv-ink);transform:translateY(100%);opacity:.8}
.s34-sm-hd.is-clip{border-top:2px solid var(--sv-warn)}
.s34-sm-gr{position:absolute;left:-1px;right:-1px;top:0;height:100%;background:rgba(255,154,110,.75);clip-path:inset(0 0 100% 0);pointer-events:none}
/* ---------- table de mixage ---------- */
.s34-mixer{display:flex;justify-content:safe center;gap:6px;padding:8px;overflow-x:auto;overscroll-behavior-x:contain;border:1px solid var(--sv-line2);border-radius:2px;
 background:linear-gradient(180deg,rgba(14,26,46,.5),rgba(5,8,17,.7));scrollbar-color:var(--sv-gold-d) transparent}
.s34-ch{--tc:var(--sv-gold);flex:0 0 auto;display:flex;flex-direction:column;align-items:center;gap:7px;width:132px;padding:0 4px 8px;
 border:1px solid rgba(244,236,216,.08);border-radius:2px;background:linear-gradient(180deg,#0d1829,#070d18)}
.s34-ch.is-sel{border-color:color-mix(in srgb,var(--tc) 55%,transparent);box-shadow:0 0 0 1px color-mix(in srgb,var(--tc) 25%,transparent)}
.s34 .s34-ch-h{width:calc(100% + 8px);margin:0 -4px;min-height:38px;padding:6px 6px 5px;border:0;border-top:3px solid var(--tc);border-bottom:1px solid var(--sv-line2);border-radius:2px 2px 0 0;
 background:color-mix(in srgb,var(--tc) 9%,transparent);font-family:var(--sv-roman);font-size:.62rem;letter-spacing:.08em;text-transform:uppercase;color:var(--sv-ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:center;line-height:24px}
.s34 button.s34-ch-h:hover{background:color-mix(in srgb,var(--tc) 17%,transparent)}
.s34-ch-k{display:grid;grid-template-columns:repeat(2,58px);justify-content:center;gap:4px 0}
.s34-ch-k .s34k{width:58px}
.s34-ch-ms{display:flex;gap:4px;justify-content:center;min-height:30px;align-items:center}
.s34-ch-ms .s34-ms{width:34px;height:30px}
.s34-ch.fx{--tc:var(--sv-gold-d)}
.s34-ch.master{width:152px;background:linear-gradient(180deg,#141f33,#0a1120)}
.s34-mdiv{flex:0 0 1px;background:var(--sv-line);margin:4px 2px}
.s34-f-wrap{display:flex;align-items:stretch;gap:4px;margin-top:auto}
.s34-ins{display:flex;flex-wrap:wrap;justify-content:center;gap:3px;min-height:22px;width:100%}
.s34 .s34-ins-i{min-height:22px;padding:0 5px;border:1px solid rgba(214,172,85,.35);border-radius:2px;background:rgba(214,172,85,.08);font-family:var(--sv-mono);font-size:.64rem;color:var(--sv-gold-b)}
.s34 .s34-ins-i.is-off{opacity:.45;text-decoration:line-through}
.s34 .s34-ins-i.is-add{display:inline-flex;align-items:center;border-style:dashed;color:var(--sv-soft);background:none}
.s34 .s34-ins-i:hover{border-color:var(--sv-gold-b)}
/* ---------- instruments ---------- */
.s34-inst{display:grid;grid-template-columns:230px minmax(0,1fr);gap:12px;min-width:0}
.s34-brw{display:flex;flex-direction:column;gap:4px;min-width:0;padding:8px;border:1px solid var(--sv-line2);border-radius:2px;background:rgba(5,8,17,.55);align-self:start}
.s34-brw-h{margin:4px 4px 2px;font-family:var(--sv-roman);font-size:.6rem;letter-spacing:.16em;text-transform:uppercase;color:var(--sv-gold)}
.s34-brw-k,.s34-brw-p{display:grid;gap:2px}
.s34 .s34-brw-i{display:flex;align-items:center;gap:8px;min-height:34px;padding:4px 8px;border:1px solid transparent;border-radius:2px;background:none;text-align:left;
 font-family:var(--sv-serif);font-size:.9rem;color:var(--sv-muted);transition:all .15s}
.s34 .s34-brw-i span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.s34 .s34-brw-i:hover{color:var(--sv-ink);background:rgba(214,172,85,.06)}
.s34 .s34-brw-i.is-on{color:var(--sv-ink);border-color:color-mix(in srgb,var(--tc) 55%,transparent);background:color-mix(in srgb,var(--tc) 12%,transparent)}
.s34 .s34-brw-i.is-on svg{color:var(--tc)}
.s34-inst-main{display:grid;gap:10px;min-width:0;align-content:start}
.s34-inst-h{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px}
.s34-inst-t{margin:0;display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 10px;font-family:var(--sv-roman);font-size:.8rem;letter-spacing:.14em;text-transform:uppercase;color:var(--sv-ink)}
.s34-inst-t i{align-self:center;width:10px;height:10px;border-radius:50%;background:var(--tc);box-shadow:0 0 8px var(--tc)}
.s34-inst-t small{font-family:var(--sv-serif);font-style:italic;text-transform:none;letter-spacing:0;font-size:.92rem;color:var(--sv-gold-b)}
.s34-inst-d{margin:2px 0 0;font-size:.86rem;color:var(--sv-soft);line-height:1.45;max-width:70ch}
.s34-scope{flex:none;width:180px;height:54px;border:1px solid rgba(95,227,200,.25);border-radius:2px}
.s34-inst-vis{min-width:0}
.s34-cv{position:relative;width:100%;min-width:0}
.s34-cv canvas{display:block}
.s34-vis2{height:200px;border:1px solid var(--sv-line2);border-radius:2px;background:#050a14}
.s34-vis2.is-sm{height:170px}
.s34-fmv{display:grid;grid-template-columns:minmax(0,220px) minmax(0,1fr);gap:10px;align-items:stretch}
.s34-fm-svg{width:100%;height:auto;max-height:200px;border:1px solid var(--sv-line2);border-radius:2px;background:#050a14}
.s34-voxv{display:grid;grid-template-columns:minmax(0,300px) minmax(0,1fr);gap:10px}
.s34-vox-svg{width:100%;height:auto;border:1px solid var(--sv-line2);border-radius:2px}
.s34-vox-svg g:focus-visible circle{stroke:var(--sv-gold-b);stroke-width:2.5}
.s34-dbars{display:flex;flex-wrap:wrap;align-items:flex-end;gap:8px 10px;padding:10px;border:1px solid var(--sv-line2);border-radius:2px;background:#050a14}
.s34-dbar{display:grid;justify-items:center;gap:5px}
.s34-dbar span{font-family:var(--sv-mono);font-size:.72rem;color:var(--sv-soft)}
.s34-dbar-rail{position:relative;width:32px;height:150px;border-radius:2px;background:#02050c;box-shadow:inset 0 0 0 1px rgba(244,236,216,.1);cursor:ns-resize;touch-action:none}
.s34-dbar-rod{position:absolute;left:4px;right:4px;top:0;display:flex;align-items:flex-end;justify-content:center;border-radius:0 0 3px 3px;
 background:linear-gradient(90deg,rgba(0,0,0,.35),transparent 40%,rgba(0,0,0,.35)),var(--dc);border:1px solid rgba(244,236,216,.25);transition:height .12s}
.s34-dbar-v{font-family:var(--sv-mono);font-size:.9rem;font-weight:500;color:var(--sv-gold-b);line-height:1}
.s34-dbar-rail:focus-visible{outline:2px solid var(--sv-gold-b);outline-offset:2px}
.s34-dbars .s34-hint{flex:1 1 240px}
.s34-pads{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;max-width:720px}
.s34 .s34-pad{display:grid;align-content:space-between;gap:6px;min-height:78px;padding:8px 10px;border:1px solid rgba(244,236,216,.12);border-radius:3px;text-align:left;touch-action:none;
 background:linear-gradient(160deg,color-mix(in srgb,var(--tc) 14%,#101d33),#0a1322);color:var(--sv-muted);transition:border-color .15s,box-shadow .15s,transform .06s}
.s34 .s34-pad b{font-family:var(--sv-mono);font-size:1rem;color:var(--sv-gold-b)}
.s34 .s34-pad span{font-family:var(--sv-serif);font-size:.86rem;line-height:1.2}
.s34 .s34-pad:hover{border-color:color-mix(in srgb,var(--tc) 70%,transparent)}
.s34 .s34-pad:active{transform:scale(.98);box-shadow:0 0 18px color-mix(in srgb,var(--tc) 45%,transparent)}
.s34 .s34-pad.is-sel{border-color:var(--tc);box-shadow:inset 0 0 0 1px var(--tc)}
.s34-pads .s34-hint{grid-column:1/-1}
.s34-smp{display:grid;gap:8px}
.s34-smp-top{display:flex;flex-wrap:wrap;align-items:flex-end;gap:8px}
.s34-smp-top .s34-hint{flex:1 1 220px;align-self:center}
.s34-wave{display:grid;gap:6px}
.s34-wave-cv{height:130px;border:1px solid var(--sv-line2);border-radius:2px;cursor:ew-resize;touch-action:none}
.s34-wave-k{display:flex;flex-wrap:wrap;gap:6px 14px}
.s34-wave-h{display:flex;align-items:center;gap:6px;font-family:var(--sv-roman);font-size:.58rem;letter-spacing:.12em;text-transform:uppercase;color:var(--sv-soft)}
.s34-wave-h input{width:110px;accent-color:var(--hc)}
.s34-smp-mic{display:grid;gap:8px;padding:8px 10px;border:1px solid var(--sv-line2);border-radius:2px;background:rgba(5,8,17,.5)}
.s34-smp-rec{display:grid;gap:6px}
.s34-inlvl{height:6px;border-radius:1px;background:#02050c;overflow:hidden}
.s34-inlvl i{display:block;height:100%;background:linear-gradient(90deg,var(--sv-phos-d),var(--sv-phos) 70%,var(--sv-warn));transform-origin:left;transform:scaleX(0)}
.s34-recbar{height:4px;border-radius:2px;background:rgba(244,236,216,.08);overflow:hidden}
.s34-recbar i{display:block;height:100%;width:100%;background:#ff6b57;transform-origin:left;transform:scaleX(0)}
.s34-recbar.is-rec i{animation:s34rec var(--rs,4s) linear forwards}
@keyframes s34rec{to{transform:scaleX(1)}}
/* ---------- effets ---------- */
.s34-fxr{display:grid;gap:10px;min-width:0}
.s34-fx-targets{display:flex;flex-wrap:wrap;gap:5px}
.s34 .s34-chip{display:inline-flex;align-items:center;gap:7px;min-height:32px;padding:0 10px;border:1px solid var(--sv-line2);border-radius:16px;background:#0b1424;
 font-family:var(--sv-serif);font-size:.86rem;color:var(--sv-muted);max-width:220px}
.s34 .s34-chip i{flex:none;width:8px;height:8px;border-radius:50%;background:var(--cc)}
.s34 .s34-chip small{font-family:var(--sv-mono);font-size:.7rem;color:var(--sv-gold)}
.s34 .s34-chip:hover{border-color:var(--sv-gold);color:var(--sv-ink)}
.s34 .s34-chip.is-on{border-color:var(--cc);color:var(--sv-ink);background:color-mix(in srgb,var(--cc) 14%,#0b1424)}
.s34-fx-head{position:relative;display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px}
.s34-fx-t{margin:0;font-family:var(--sv-roman);font-size:.7rem;letter-spacing:.14em;text-transform:uppercase;color:var(--sv-soft)}
.s34-fx-t b{color:var(--sv-ink);font-weight:600}
.s34-fx-head .s34-hint{flex:1 1 300px}
.s34-fx-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(360px,100%),1fr));gap:10px;align-items:start}
.s34-fxc{display:grid;gap:8px;min-width:0;padding:0 10px 10px;border:1px solid var(--sv-line2);border-radius:2px;background:linear-gradient(180deg,#0d1829,#070d18);transition:opacity .2s,border-color .2s}
.s34-fxc.is-off{opacity:.62}
.s34-fxc.is-over{border-color:var(--sv-gold-b);box-shadow:0 0 0 1px var(--sv-gold-b)}
.s34-fxc-h{display:flex;align-items:center;gap:8px;margin:0 -10px;padding:6px 8px 6px 6px;border-bottom:1px solid var(--sv-line2);border-top:2px solid var(--tc);background:color-mix(in srgb,var(--tc) 6%,transparent)}
.s34-fxc-grip{display:flex;color:var(--sv-soft);cursor:grab}
.s34-fxc-n{font-family:var(--sv-mono);font-size:.72rem;color:var(--sv-gold)}
.s34-fxc-h h4{flex:1;margin:0;font-family:var(--sv-roman);font-size:.68rem;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:var(--sv-ink);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.s34 .s34-pw{display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;padding:0;border:1px solid var(--sv-line2);border-radius:50%;background:#0b1424;color:var(--sv-soft)}
.s34 .s34-pw.is-on{border-color:var(--sv-phos);color:var(--sv-phos);box-shadow:0 0 10px rgba(95,227,200,.3)}
.s34-fxc-bar{display:flex;flex-wrap:wrap;align-items:center;gap:4px}
.s34-fxc-bar .s34-sel{flex:1 1 150px}
.s34-fxc-bar .s34-sel select{width:100%}
.s34-pgs.is-fx{gap:6px}
.s34-eq{position:relative;height:170px;border:1px solid var(--sv-line2);border-radius:2px;overflow:hidden;cursor:crosshair}
.s34-eq canvas{display:block;touch-action:none}
.s34-compv{display:grid;grid-template-columns:minmax(0,1fr) 70px;gap:8px;align-items:stretch}
.s34-comp-cv{height:150px}
.s34-grm{display:grid;grid-template-rows:auto 1fr auto;justify-items:center;gap:4px}
.s34-grm-b{position:relative;width:14px;border-radius:1px;background:#02050c;box-shadow:inset 0 0 0 1px rgba(244,236,216,.1);overflow:hidden}
.s34-grm-b i{position:absolute;left:0;right:0;top:0;height:100%;background:var(--sv-warn);transform-origin:top;transform:scaleY(0)}
.s34-grm b{font-family:var(--sv-mono);font-size:.74rem;font-weight:500;color:var(--sv-warn);white-space:nowrap}
.s34-gate{display:flex;align-items:center;gap:8px;margin:0;font-size:.84rem;color:var(--sv-soft)}
.s34-gate i{width:12px;height:12px;border-radius:50%;background:var(--sv-phos);box-shadow:0 0 10px var(--sv-phos);opacity:.25}
/* ---------- master ---------- */
.s34-mgrid{display:grid;gap:12px;grid-template-columns:minmax(0,1fr)}
.s34-mmain{display:grid;gap:10px;min-width:0}
.s34-mcv{position:relative;width:100%;aspect-ratio:var(--ar);min-height:260px;max-height:62vh;border:1px solid var(--sv-line2);border-radius:2px;background:#050a14}
.s34-mcv canvas{position:absolute;inset:0;display:block}
.s34-oscope{height:92px;border:1px solid rgba(95,227,200,.25);border-radius:2px;overflow:hidden}
.s34-oscope canvas{display:block}
.s34-mside{display:grid;gap:12px;align-content:start;min-width:0}
.s34-metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),1fr));gap:6px}
.s34-met{display:block;min-width:0;padding:7px 10px;border:1px solid var(--sv-line);border-radius:2px;background:var(--sv-panel)}
.s34-met span{display:block;font-family:var(--sv-roman);font-size:.6rem;letter-spacing:.12em;text-transform:uppercase;color:var(--sv-soft)}
.s34-met strong{display:block;margin-top:2px;font-family:var(--sv-mono);font-size:1rem;font-weight:500;color:var(--sv-gold-b);font-variant-numeric:tabular-nums;white-space:nowrap}
.s34-met.is-phos strong{color:var(--sv-phos);text-shadow:0 0 10px var(--sv-phos-glow)}
.s34-met.is-warn strong{color:var(--sv-warn)}
/* ---------- clavier ---------- */
.s34-kbd{flex:none;padding:6px 10px 10px;border-top:1px solid var(--sv-line);background:linear-gradient(180deg,#0c1628,#060b17)}
.s34-kbd-bar{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;margin-bottom:6px}
.s34-kbd-tgt{font-family:var(--sv-serif);font-style:italic;font-size:.88rem;color:var(--sv-soft);margin-right:auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.s34-kbd-tgt b{font-style:normal;font-weight:600;color:var(--sv-gold-b)}
.s34-piano{position:relative;display:flex;height:104px;touch-action:none;-webkit-user-select:none;user-select:none;border-top:3px solid #2a1d0c;border-radius:0 0 3px 3px;background:#050811;box-shadow:0 6px 18px rgba(0,0,0,.45)}
.s34-wk{position:relative;flex:none;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:2px;padding-bottom:5px;
 border:1px solid rgba(5,8,17,.55);border-top:0;border-radius:0 0 3px 3px;background:linear-gradient(180deg,#e9e0c9,#f7f0de 70%,#d9ceb2);box-shadow:inset 0 -5px 0 rgba(0,0,0,.1);transition:background .06s}
.s34-wk.is-on{background:linear-gradient(180deg,#9df0dd,var(--sv-phos));box-shadow:inset 0 -2px 0 rgba(0,0,0,.2),0 0 14px rgba(95,227,200,.4)}
.s34-bk{position:absolute;top:0;z-index:2;height:61%;display:flex;align-items:flex-end;justify-content:center;padding-bottom:4px;border:1px solid #000;border-top:0;border-radius:0 0 3px 3px;
 background:linear-gradient(180deg,#1f2536,#07090f 85%,#2a3045);box-shadow:0 3px 5px rgba(0,0,0,.55)}
.s34-bk.is-on{background:linear-gradient(180deg,var(--sv-phos-d),#0e5f52)}
.s34-wk kbd,.s34-bk kbd{font-family:var(--sv-mono);font-size:.66rem;line-height:1;padding:1px 3px;border-radius:2px}
.s34-wk kbd{color:#3a2c12;background:rgba(214,172,85,.25)}
.s34-bk kbd{color:var(--sv-gold-b);background:rgba(214,172,85,.12)}
.s34-wk small{font-family:var(--sv-mono);font-size:.62rem;color:#6d5a33}
/* ---------- barre d'état, aide ---------- */
.s34-status{flex:none;display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 12px;padding:6px 12px;border-top:1px solid var(--sv-line2);background:#050811;font-size:.84rem;min-height:32px}
.s34-status-t{color:var(--sv-muted);min-width:0}
.s34-status-r{font-style:italic;color:var(--sv-soft)}
.s34-help-bg{position:absolute;inset:0;z-index:70;display:flex;align-items:flex-start;justify-content:center;padding:24px 12px;background:rgba(2,4,10,.72);backdrop-filter:blur(3px);overflow:auto}
.s34-help{width:min(820px,100%);padding:14px 18px 18px;border:1px solid var(--sv-line);border-radius:2px;background:linear-gradient(180deg,#101d33,#0a1222);box-shadow:0 30px 60px rgba(0,0,0,.6);display:grid;gap:10px}
.s34-help header{display:flex;align-items:center;justify-content:space-between}
.s34-limits{margin:10px 0;border:1px solid var(--sv-line2);border-radius:2px;padding:6px 10px;background:rgba(5,8,17,.4)}
.s34-limits summary{cursor:pointer;font-family:var(--sv-roman);font-size:.62rem;letter-spacing:.16em;text-transform:uppercase;color:var(--sv-gold)}
.s34-limits p{margin:8px 0 2px}
.s34-help h4{margin:0;font-family:var(--sv-roman);font-size:.82rem;letter-spacing:.16em;text-transform:uppercase;color:var(--sv-gold-b)}
.s34-keys{margin:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(340px,100%),1fr));gap:4px 18px}
.s34-keys div{display:grid;grid-template-columns:minmax(0,46%) minmax(0,1fr);gap:10px;align-items:baseline;padding:4px 0;border-bottom:1px solid var(--sv-line2)}
.s34-keys dt{display:flex;flex-wrap:wrap;gap:3px}
.s34-keys-c{flex-basis:100%;font-family:var(--sv-roman);font-size:.56rem;letter-spacing:.14em;text-transform:uppercase;color:var(--sv-gold)}
.s34-keys kbd{white-space:normal}
.s34-keys dd{margin:0;font-size:.86rem;color:var(--sv-muted);line-height:1.4}
.s34 kbd{font-family:var(--sv-mono);font-size:.74rem;padding:1px 5px;border:1px solid var(--sv-line);border-radius:2px;color:var(--sv-gold-b);background:#060c18;white-space:nowrap}
/* ---------- largeurs ---------- */
@container s34 (min-width:1100px){
 .s34-mgrid{grid-template-columns:minmax(0,1fr) clamp(290px,28%,400px);align-items:start}
}
@container s34 (min-width:1700px){
 .s34-arr{--th:58px}
 .s34-ch{width:146px}.s34-ch-k{grid-template-columns:repeat(2,64px)}.s34-ch-k .s34k{width:64px}.s34f-body{height:230px}
 .s34-piano{height:120px}
 .s34-vis2{height:230px}.s34-vis2.is-sm{height:190px}
 .s34-inst{grid-template-columns:260px minmax(0,1fr)}
 .s34-eq{height:200px}
}
@container s34 (min-width:2400px){
 .s34-ch{width:164px}.s34f-body{height:270px}
 .s34-piano{height:140px}
 .s34-inst{grid-template-columns:300px minmax(0,1fr)}
}
@container s34 (max-width:1099px){ .s34-arr-hint{display:none} }
@container s34 (max-width:759px){
 .s34-tp{padding:8px;gap:6px 8px}
 .s34-tp-main{flex:1 1 100%}
 .s34 .s34-play{flex:1 1 auto;min-width:0}
 .s34-lcd{flex:1 1 150px;min-width:0}
 .s34-tp-end{margin-left:0}
 .s34-mm{flex:1 1 140px}
 .s34 .s34-projb{max-width:150px}
 .s34 .s34-b{min-height:40px;min-width:40px}
 .s34 .s34-b.is-ic{width:40px}
 .s34-tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}
 .s34 .s34-tab{padding:6px 4px;min-height:44px;border-bottom:1px solid var(--sv-line2);font-size:.6rem;letter-spacing:.1em}
 .s34 .s34-tab:nth-child(3n){border-right:0}
 .s34-panel{padding:8px}
 .s34-inst{grid-template-columns:minmax(0,1fr)}
 .s34-brw{flex-direction:column}
 .s34-brw-k,.s34-brw-p{display:flex;overflow-x:auto;gap:4px;padding-bottom:4px;scrollbar-width:thin}
 .s34 .s34-brw-i{flex:none;border-color:var(--sv-line2)}
 .s34-fmv,.s34-voxv{grid-template-columns:minmax(0,1fr)}
 .s34-pads{grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
 .s34 .s34-pad{min-height:64px;padding:6px}
 .s34 .s34-pad span{font-size:.74rem}
 .s34-steps{--hw:74px;--cw:36px;--sh:42px}
 .s34 .s34-st-name{padding:0 4px 0 8px;font-size:.8rem}
 .s34-roll{--rollh:420px}
 .s34-roll-foot .s34-hint{text-align:left}
 .s34-ms{width:30px;height:30px}
 .s34-piano{height:128px}
 .s34-ed-name input{width:120px}
 .s34-scope{width:100%}
 .s34-compv{grid-template-columns:minmax(0,1fr) 60px}
}
@container s34 (max-width:420px){
 .s34-lcd-pos{font-size:1.2rem}
 .s34-ed-name{display:none}
}
/* ---------- plein écran : le studio occupe la fenêtre, les panneaux défilent à l'intérieur ---------- */
.atelier.is-full .s34{height:max(560px,calc(100dvh - 150px))}
.atelier.is-full:fullscreen .s34{height:max(560px,calc(100dvh - 100px))}
.atelier.is-full .s34-main{flex:1;min-height:0}
.atelier.is-full .s34-lower{flex:1;min-height:0}
.atelier.is-full .s34-panel{flex:1;min-height:0;overflow:auto}
.atelier.is-full .s34-lower.is-edit .s34-panel{display:flex;flex-direction:column;overflow:hidden}
.atelier.is-full .s34-lower.is-edit .s34-ed{flex:1}
.atelier.is-full .s34-lower.is-edit .s34-roll{flex:1;height:auto;min-height:220px}
.atelier.is-full .s34-lower.is-edit .s34-stepw{overflow:auto}
.atelier.is-full .s34.is-compact .s34-main{overflow:auto}
/* plein écran, écran étroit, onglet « Morceau » : le studio suit sa hauteur naturelle et le plein écran défile (sinon le clavier écrase le morceau) */
.atelier.is-full .s34.is-compact.is-song{height:auto;min-height:max(560px,calc(100dvh - 150px))}
.atelier.is-full .s34.is-compact.is-song .s34-main{flex:none;overflow:visible}
.atelier.is-full .s34-mcv{max-height:none}
.atelier.is-full .s34-piano{height:84px}
.atelier.is-full .s34-kbd{padding-bottom:6px}
@media (prefers-reduced-motion:reduce){.s34 *{transition:none!important;animation:none!important}.s34-recbar.is-rec i{transform:scaleX(1)}}
`;

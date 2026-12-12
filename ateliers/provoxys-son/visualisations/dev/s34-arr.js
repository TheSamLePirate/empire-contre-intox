(async () => {
  const S = window.__S34, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), R = {};
  try {
    const cv = document.querySelector(".s34-arr-cv"), r = cv.getBoundingClientRect();
    const ev = (type, x, y, extra = {}) => cv.dispatchEvent(new PointerEvent(type, { clientX: r.left + x, clientY: r.top + y, pointerId: 3, button: 0, buttons: 1, pointerType: "mouse", bubbles: true, ...extra }));
    const ppb = 72, RH = 30, TH = 54;
    const g = () => S.proj().tracks[3];
    R.g0 = g().arr.map((p) => [p.at, p.len]);
    // déplacer « Mélodie A » (mesure 5) de 4 mesures vers la droite
    ev("pointerdown", 4 * ppb + 20, RH + 3 * TH + 25); ev("pointermove", 8 * ppb + 20, RH + 3 * TH + 25); ev("pointerup", 8 * ppb + 20, RH + 3 * TH + 25); await sleep(150);
    R.g1 = g().arr.map((p) => [p.at, p.len]);
    // allonger la dernière occurrence par son bord droit (+2 mesures)
    const last = g().arr.reduce((a, p) => (p.at > a.at ? p : a));
    const xe = (last.at + last.len) * ppb - 3;
    ev("pointerdown", xe, RH + 3 * TH + 25); ev("pointermove", xe + 2 * ppb, RH + 3 * TH + 25); ev("pointerup", xe + 2 * ppb, RH + 3 * TH + 25); await sleep(150);
    R.g2 = g().arr.map((p) => [p.at, p.len]);
    // boucle : glisser dans la bande du haut de la règle, mesures 3 à 7
    ev("pointerdown", 2 * ppb + 5, 5); ev("pointermove", 6 * ppb + 5, 5); ev("pointerup", 6 * ppb + 5, 5); await sleep(150);
    R.loop = S.proj().loop;
    // double-clic sur une piste vide : nouveau clip
    const n0 = g().clips.length;
    cv.dispatchEvent(new MouseEvent("dblclick", { clientX: r.left + 13 * ppb + 10, clientY: r.top + RH + 3 * TH + 20, bubbles: true })); await sleep(150);
    R.newClip = { before: n0, after: g().clips.length, tab: document.querySelector('.s34-tab[aria-selected="true"]').textContent };
    S.undo(); S.undo(); S.undo(); S.undo(); R.undo = g().arr.map((p) => [p.at, p.len]);
  } catch (x) { R.err = String(x && x.stack || x); }
  return JSON.stringify(R);
})()

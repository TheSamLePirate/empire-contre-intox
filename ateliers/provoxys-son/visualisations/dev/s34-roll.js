(async () => {
  const S = window.__S34, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), R = {};
  try {
    const P = S.proj(), t = P.tracks[1]; S.api.current.openClip(t.id, t.arr[0].clip, true); await sleep(500);
    const cv = document.querySelector(".s34-roll-cv"), r = cv.getBoundingClientRect();
    const ev = (type, x, y, extra = {}) => cv.dispatchEvent(new PointerEvent(type, { clientX: r.left + x, clientY: r.top + y, pointerId: 7, button: 0, buttons: 1, pointerType: "mouse", bubbles: true, ...extra }));
    const n0 = S.proj().tracks[1].clips.find((c) => c.id === t.arr[0].clip).notes.length;
    // nouvelle note : clic dans une zone vide puis glisser pour l'allonger
    ev("pointerdown", 400, 120); ev("pointermove", 520, 120); ev("pointerup", 520, 120);
    await sleep(200);
    const c1 = S.proj().tracks[1].clips.find((c) => c.id === t.arr[0].clip);
    R.add = { before: n0, after: c1.notes.length, last: c1.notes[c1.notes.length - 1] };
    // déplacer cette note d'un demi-ton vers le haut et à droite
    const last = c1.notes[c1.notes.length - 1];
    ev("pointerdown", 410, 120); ev("pointermove", 470, 104); ev("pointerup", 470, 104);
    await sleep(200);
    const c2 = S.proj().tracks[1].clips.find((c) => c.id === t.arr[0].clip);
    R.move = { from: last, to: c2.notes[c2.notes.length - 1] };
    // clavier : Ctrl+D duplique, Suppr efface
    cv.focus(); cv.dispatchEvent(new KeyboardEvent("keydown", { key: "d", ctrlKey: true, bubbles: true })); await sleep(150);
    const c3 = S.proj().tracks[1].clips.find((c) => c.id === t.arr[0].clip);
    cv.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true })); await sleep(150);
    const c4 = S.proj().tracks[1].clips.find((c) => c.id === t.arr[0].clip);
    cv.dispatchEvent(new KeyboardEvent("keydown", { key: "q", bubbles: true })); await sleep(150);
    R.keys = { dup: c3.notes.length, del: c4.notes.length };
  } catch (x) { R.err = String(x && x.stack || x); }
  return JSON.stringify(R);
})()

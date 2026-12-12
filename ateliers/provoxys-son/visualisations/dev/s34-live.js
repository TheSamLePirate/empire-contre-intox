(async () => {
  const S = window.__S34, R = {}, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    const e = await S.api.current.ensure();
    // 1) enregistrement depuis le clavier : piste « Guitare », sans décompte
    const P0 = S.proj(); const gt = P0.tracks.find((t) => t.name === "Guitare");
    S.api.current.select(gt.id);
    S.api.current.update((p) => ({ ...p, tracks: p.tracks.map((t) => ({ ...t, arm: t.id === gt.id })) }));
    const before = S.proj().tracks.find((t) => t.id === gt.id).clips.reduce((a, c) => a + c.notes.length, 0);
    await S.startRecord(); await sleep(2200); // décompte d'une mesure à 98 bpm ≈ 2,45 s
    await sleep(600);
    for (const m of [60, 62, 64, 65]) { S.liveOn(m, 0.8, "k" + m); await sleep(250); S.liveOff(m, "k" + m); await sleep(120); }
    const lvRec = document.querySelector('[data-lv="' + gt.id + '"]').style.transform;
    S.stop(); await sleep(300);
    const after = S.proj().tracks.find((t) => t.id === gt.id).clips.reduce((a, c) => a + c.notes.length, 0);
    R.rec = { before, after, lv: lvRec, pastLen: S.hist.current.past.length };
    // 2) annuler : une seule étape pour l'enregistrement
    S.undo(); const u = S.proj().tracks.find((t) => t.id === gt.id).clips.reduce((a, c) => a + c.notes.length, 0);
    S.redo(); const rd = S.proj().tracks.find((t) => t.id === gt.id).clips.reduce((a, c) => a + c.notes.length, 0);
    R.undo = { afterUndo: u, afterRedo: rd };
    // 3) sauvegarde → rechargement identique
    const f = S.fileOf(S.proj()); const js = JSON.stringify(f.project);
    await S.loadFile(JSON.parse(JSON.stringify(f))); await sleep(200);
    R.save = { same: JSON.stringify(S.proj()) === js, bytes: JSON.stringify(f).length };
    // 4) voix en direct (worklet s41)
    S.api.current.update((p) => ({ ...p, tracks: p.tracks.map((t) => (t.id === gt.id ? { ...t, inst: S.presetState("voice", "a") } : t)) }));
    await sleep(400);
    S.liveOn(57, 0.9, "v"); await sleep(700);
    const an = e.strips.get(gt.id).meter.anL, b = new Float32Array(2048); an.getFloatTimeDomainData(b);
    let pk = 0; for (const x of b) pk = Math.max(pk, Math.abs(x));
    S.liveOff(57, "v"); await sleep(300);
    R.voiceLive = { peakDb: +(20 * Math.log10(pk + 1e-12)).toFixed(1) };
    // 5) mur de son + normalisation, 9 s de lecture en direct
    S.replace(S.makeDemo("wall")); await sleep(200);
    S.api.current.setTab("master"); await sleep(200);
    const tg = [...document.querySelectorAll("button")].find((x) => x.textContent.includes("Normaliser à"));
    tg.click();
    [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "Lecture").click();
    await sleep(9000);
    const m = S.meas.current;
    R.wall = { I: +m.meter.integrated().toFixed(2), normDb: +m.normDb.toFixed(2), after: +(m.meter.integrated() + m.normDb).toFixed(2), secs: m.meter.seconds() };
    S.stop();
  } catch (x) { R.err = String(x && x.stack || x); }
  return JSON.stringify(R);
})()

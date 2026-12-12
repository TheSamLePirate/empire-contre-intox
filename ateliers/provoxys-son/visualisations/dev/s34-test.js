(async () => {
  const S = window.__S34, R = {};
  try {
  const e = await S.api.current.ensure(); const fs = e.c.sampleRate;
  const base = S.makeDemo("simple");
  const stats = (r) => { let s = 0, n = 0, nan = 0, pk = 0; for (const ch of r.chs) for (let i = 0; i < ch.length; i++) { const v = ch[i]; if (!Number.isFinite(v)) { nan++; continue; } s += v * v; n++; if (Math.abs(v) > pk) pk = Math.abs(v); } return { rms: +(10 * Math.log10(s / n + 1e-20)).toFixed(1), pk: +(20 * Math.log10(pk + 1e-12)).toFixed(1), nan }; };
  const one = (kind, preset, notes, fx) => {
    const t = { ...base.tracks[1], id: "tx", name: "T", inst: S.presetState(kind, preset), clips: [{ id: "cx", name: "c", bars: 2, notes }], arr: [{ id: "px", clip: "cx", at: 0, len: 2 }], fx: fx || [], vol: 0, sendA: 0, sendB: 0, mute: false, solo: false };
    return { ...base, tracks: [t], loop: { on: false, a: 0, b: 2 } };
  };
  const chord = [60, 64, 67].map((m, i) => ({ s: i * 96, d: 300, m, v: 0.9 })).concat([{ s: 384, d: 200, m: 48, v: 0.6 }]);
  const drumN = [0, 1, 2, 3, 4, 5, 6, 7].map((m) => ({ s: m * 96, d: 24, m, v: 0.9 }));
  R.inst = {};
  for (const [k, pr] of [["drums", "808"], ["drums", "909"], ["drums", "acou"], ["drums", "lofi"], ["sub", "pad"], ["sub", "acid"], ["fm", "ep"], ["fm", "bell"], ["keys", "piano"], ["keys", "rhodes"], ["keys", "organ"], ["pluck", "guitare"], ["sampler", "voixa"], ["voice", "a"]]) {
    const P = one(k, pr, k === "drums" ? drumN : chord);
    const r = await S.renderOffline(P, S.bank, fs, 0, 2);
    R.inst[k + ":" + pr] = stats(r);
  }
  R.fx = {};
  const dry = await S.renderOffline(one("sub", "pad", chord), S.bank, fs, 0, 2);
  for (const ty of ["eq", "comp", "sat", "crush", "chorus", "flanger", "phaser", "wah", "delay", "reverb", "gate", "width"]) {
    const p = { eq: { lg: 12, hg: -12 }, comp: { thr: -40, ratio: 10 }, gate: { thr: -20 }, width: { w: 0 } }[ty] || {};
    const r = await S.renderOffline(one("sub", "pad", chord, [{ id: "f1", type: ty, on: true, preset: "", p }]), S.bank, fs, 0, 2);
    let d = 0, n = Math.min(r.chs[0].length, dry.chs[0].length);
    for (let c = 0; c < 2; c++) for (let i = 0; i < n; i++) { const x = r.chs[c][i] - dry.chs[c][i]; d += x * x; }
    const rb = await S.renderOffline(one("sub", "pad", chord, [{ id: "f1", type: ty, on: false, preset: "", p }]), S.bank, fs, 0, 2);
    let db = 0; for (let c = 0; c < 2; c++) for (let i = 0; i < n; i++) { const x = rb.chs[c][i] - dry.chs[c][i]; db += x * x; }
    R.fx[ty] = { diffOn: +(10 * Math.log10(d / n + 1e-20)).toFixed(1), diffBypass: +(10 * Math.log10(db / n + 1e-20)).toFixed(1), ...stats(r) };
  }
  } catch (x) { R.err = String(x && x.stack || x); }
  return JSON.stringify(R);
})()

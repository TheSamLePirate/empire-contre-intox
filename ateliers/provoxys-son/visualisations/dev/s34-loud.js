(async () => {
  const S = window.__S34; const out = {};
  const e = await S.api.current.ensure();
  for (const d of S.DEMOS) {
    const P = d.make(); const t0 = performance.now();
    const r = await S.renderOffline(P, S.bank, e.c.sampleRate, P.loop.on ? P.loop.a : 0, P.loop.on ? P.loop.b : 8);
    let nan = 0; for (const ch of r.chs) for (let i = 0; i < ch.length; i += 7) if (!Number.isFinite(ch[i])) nan++;
    out[d.id] = { I: +r.I.toFixed(2), peak: +(20*Math.log10(r.peak)).toFixed(2), s: +r.seconds.toFixed(1), ms: Math.round(performance.now()-t0), nan };
  }
  return out;
})()

import { synthExcerpt, squash, measure } from "../../shared/s35-loud";
const x = synthExcerpt();
for (const a of [0, 0.25, 0.5, 0.7, 0.85, 1]) {
  const t0 = performance.now(); const y = squash(x, a); const m = measure(y);
  console.log(a.toFixed(2), "LUFS", m.integrated.toFixed(1), "peak", m.peakDb.toFixed(2), "PLR", m.plr.toFixed(1), "LRA", m.lra.toFixed(1), "ms", (performance.now()-t0).toFixed(0));
}

import { analyse, encode, delayBy, align, DEC_DELAY, N } from "../../shared/s21-codec";
import { synth } from "../../shared/s21-sources";
for (const id of ["cordes","percu","voix"] as const) {
  const x = synth(id); let t0 = performance.now(); const a = analyse(x); const ta = performance.now()-t0;
  for (const model of [true,false]) for (const kb of [32,64,128,320]) {
    t0 = performance.now(); const e = encode(a, kb, 90, model); const te = performance.now()-t0;
    console.log(id, model?"mask":"flat", kb, "->kbps", e.kbps.toFixed(1), "snr", e.snr.toFixed(1), "zero%", e.zeroPct.toFixed(0), "nmr%", e.nmrPct.toFixed(1), "ms", te.toFixed(0), "an", ta.toFixed(0));
  }
  const e = encode(a, 128, 90, true); const al = align(x, delayBy(e.y, DEC_DELAY)); console.log("lag", al.lag, "gain", al.gainDb.toFixed(2));
}

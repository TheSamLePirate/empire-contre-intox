import { analyse, encode } from "../../shared/s21-codec";
import { synth } from "../../shared/s21-sources";
for (const id of ["cordes","percu"] as const) { const a = analyse(synth(id));
  for (const kb of [64,96,128,192]) for (const model of [true,false]) { const e = encode(a, kb, 90, model);
    console.log(id, kb, model?"mask":"flat", "kbps", e.kbps.toFixed(0), "nmr%", e.nmrPct.toFixed(1), "excess dB", e.excessDb.toFixed(2), "snr", e.snr.toFixed(1)); } }

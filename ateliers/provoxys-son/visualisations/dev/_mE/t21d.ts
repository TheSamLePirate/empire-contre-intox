import { analyse, NB } from "../../shared/s21-codec";
import { synth } from "../../shared/s21-sources";
const x = synth("cordes"); const a = analyse(x); const m = 200;
for (let b=0;b<NB;b++){ const E=a.bandE[m*NB+b], T=a.maskThr[m*NB+b]; console.log(b, "E dB", (10*Math.log10(E+1e-12)).toFixed(1), "T dB", (10*Math.log10(T+1e-12)).toFixed(1), "SMR dB", (10*Math.log10(T/E)).toFixed(1), "tonal", a.tonal[m*NB+b].toFixed(2), "ec", a.ec[m*NB+b].toExponential(1)); }

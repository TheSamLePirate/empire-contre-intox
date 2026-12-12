import { analyse, encode } from "../../shared/s21-codec";
import { synth } from "../../shared/s21-sources";
const x = synth("cordes"); const a = analyse(x);
const e = encode(a, 20000, 90, false);
let ex=0, ey=0, xy=0; for (let i=0;i<x.length;i++){ ex+=x[i]**2; ey+=e.y[i]**2; xy+=x[i]*e.y[i]; }
console.log("kbps", e.kbps.toFixed(0), "snr", e.snr.toFixed(1), "ratio ey/ex", (ey/ex).toFixed(4), "corr", (xy/Math.sqrt(ex*ey)).toFixed(4));

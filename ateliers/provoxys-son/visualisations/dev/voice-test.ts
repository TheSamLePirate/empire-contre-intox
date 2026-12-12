// Banc de mesure de la voix du worklet s41-voice, dans le VRAI moteur audio du navigateur
// Rebuild : NODE_PATH=../../../node_modules npx --prefix ../../.. esbuild dev/voice-test.ts --bundle --minify --format=iife --target=es2020 --outfile=dev/voice-test.js
// (OfflineAudioContext, bundle minifié comme en production). Page : dev/voice-test.html
import { voiceWorklet, tract, vowelById, type VowelId } from "../shared/s41-formants";
import { lpc, formantsFromLpc, pickF1F2, yin } from "../shared/s42-lpc";
type Case = { v: VowelId; f0: number; natural: number; singer?: boolean; whisper?: number };
async function render(c: Case, fs: number) {
  const ctx = new OfflineAudioContext(1, Math.round(2.4 * fs), fs);
  const url = URL.createObjectURL(new Blob([`(${voiceWorklet.toString()})();`], { type: "text/javascript" }));
  await ctx.audioWorklet.addModule(url);
  const n = new AudioWorkletNode(ctx, "s41-voice", { numberOfInputs: 0, outputChannelCount: [1] });
  n.connect(ctx.destination);
  const tr = tract(vowelById(c.v).F, !!c.singer);
  const msg = { f0: c.f0, F: tr.F, B: tr.B, whisper: c.whisper ?? 0, orchestra: 0, natural: c.natural, vibrato: c.singer ? 0.015 : 0, gain: 0.9 };
  n.port.postMessage(msg);
  // les messages du port sont asynchrones : on suspend le rendu le temps qu'ils arrivent
  const tick = () => new Promise((r) => setTimeout(r, 80));
  void ctx.suspend(256 / fs).then(async () => { await tick(); return ctx.resume(); });
  void ctx.suspend(1.5).then(async () => { n.port.postMessage({ on: false }); await tick(); return ctx.resume(); });
  return (await ctx.startRendering()).getChannelData(0);
}
function st(y: Float32Array, a: number, b: number) {
  let pk = 0, e = 0, nan = 0, ds = 0;
  for (let i = a; i < b; i++) { const v = y[i]!; if (!Number.isFinite(v)) nan++; pk = Math.max(pk, Math.abs(v)); e += v * v; if (i > a) ds = Math.max(ds, Math.abs(v - y[i - 1]!)); }
  return { peak: +pk.toFixed(3), rmsDb: +(10 * Math.log10(e / (b - a) + 1e-20)).toFixed(1), nan, maxStep: +ds.toFixed(3) };
}
function lpcAt(y: Float32Array, fs: number, at: number) {
  const D = Math.round(fs / 12000), fsd = fs / D, N = 512, x = new Float64Array(N);
  for (let i = 0; i < N; i++) { let s = 0; for (let j = 0; j < 2 * D; j++) s += y[at + i * D + j]!; x[i] = s / (2 * D); }
  const r = pickF1F2(formantsFromLpc(lpc(x, Math.round(fsd / 1000) + 2).a, fsd));
  return r ? r.map(Math.round).join("/") : "—";
}
function pitch(y: Float32Array, fs: number, a: number, b: number) {
  const W = Math.round(0.03 * fs), fr: number[] = [];
  for (let i = a; i + W < b; i += Math.round(0.005 * fs)) { const r = yin(y.subarray(i, i + W), fs, 60, 600); if (r && r.clarity > 0.5) fr.push(r.f0); }
  if (!fr.length) return "—";
  const m = fr.reduce((s, v) => s + v, 0) / fr.length, sd = Math.sqrt(fr.reduce((s, v) => s + (v - m) ** 2, 0) / fr.length);
  return `${m.toFixed(1)} Hz ± ${(100 * sd / m).toFixed(2)} %`;
}
(async () => {
  const fs = 48000, rows: string[] = [];
  const cases: Case[] = [];
  for (const natural of [0, 1]) for (const [v, f0] of [["a", 120], ["i", 120], ["u", 120], ["a", 220], ["a", 300]] as const) cases.push({ v, f0, natural });
  cases.push({ v: "a", f0: 220, natural: 1, singer: true }, { v: "a", f0: 120, natural: 1, whisper: 1 });
  for (const c of cases) {
    const y = await render(c, fs);
    const s = st(y, fs * 0.5, fs * 1.4), on = st(y, 0, fs * 0.15), off = st(y, fs * 1.5, y.length);
    const tailEnd = (() => { for (let i = y.length - 1; i > 0; i--) if (Math.abs(y[i]!) > 1e-4) return (i / fs).toFixed(2); return "—"; })();
    rows.push(JSON.stringify({ ...c, trueF: vowelById(c.v).F.slice(0, 2).join("/"), steady: s, onsetStep: on.maxStep, offStep: off.maxStep, silentAfter: tailEnd, lpc: [0.6, 0.9, 1.2].map((t) => lpcAt(y, fs, Math.round(t * fs))), pitch: pitch(y, fs, fs * 0.5, fs * 1.4) }));
  }
  (window as unknown as { __VT: string[] }).__VT = rows;
  document.body.textContent = rows.join("\n");
})().catch((e) => { (window as unknown as { __VT: string }).__VT = "ERR " + e; document.body.textContent = String(e); });

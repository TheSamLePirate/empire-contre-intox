// shared/fft.ts
var cosTables = /* @__PURE__ */ new Map();
function tables(n) {
  let t = cosTables.get(n);
  if (t) return t;
  if (n & n - 1) throw new Error(`FFT : taille ${n} non puissance de deux`);
  const cos = new Float32Array(n / 2), sin = new Float32Array(n / 2);
  for (let i = 0; i < n / 2; i++) {
    cos[i] = Math.cos(2 * Math.PI * i / n);
    sin[i] = -Math.sin(2 * Math.PI * i / n);
  }
  const bits = Math.log2(n);
  const rev = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    let r = 0, x = i;
    for (let b = 0; b < bits; b++) {
      r = r << 1 | x & 1;
      x >>= 1;
    }
    rev[i] = r;
  }
  t = { cos, sin, rev };
  cosTables.set(n, t);
  return t;
}
function fft(re2, im2) {
  const n = re2.length;
  const { cos, sin, rev } = tables(n);
  for (let i = 0; i < n; i++) {
    const j = rev[i];
    if (j > i) {
      let t = re2[i];
      re2[i] = re2[j];
      re2[j] = t;
      t = im2[i];
      im2[i] = im2[j];
      im2[j] = t;
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1, step = n / size;
    for (let i = 0; i < n; i += size) {
      for (let j = 0, k = 0; j < half; j++, k += step) {
        const a = i + j, b = a + half;
        const tr = re2[b] * cos[k] - im2[b] * sin[k];
        const ti = re2[b] * sin[k] + im2[b] * cos[k];
        re2[b] = re2[a] - tr;
        im2[b] = im2[a] - ti;
        re2[a] = re2[a] + tr;
        im2[a] = im2[a] + ti;
      }
    }
  }
}

// shared/s21-codec.ts
var FS = 44100;
var N = 512;
var NB = 25;
var NF = N + 1;
var bark = (f) => 13 * Math.atan(76e-5 * f) + 3.5 * Math.atan((f / 7500) ** 2);
var ath = (f) => {
  const k = Math.max(f, 20) / 1e3;
  return Math.min(90, 3.64 * Math.pow(k, -0.8) - 6.5 * Math.exp(-0.6 * (k - 3.3) ** 2) + 1e-3 * Math.pow(k, 4));
};
var bandOfCoef = new Uint8Array(N);
var bandOfFft = new Uint8Array(NF);
var bandLo = new Int32Array(NB).fill(1e9);
var bandHi = new Int32Array(NB).fill(-1);
var fLo = new Int32Array(NB).fill(1e9);
var fHi = new Int32Array(NB).fill(-1);
var bandAthSpl = new Float64Array(NB).fill(1e9);
var bandBark = new Float64Array(NB);
var bandEdgesHz = new Float64Array(NB + 1);
for (let k = 0; k < N; k++) {
  const f = (k + 0.5) * FS / (2 * N);
  const b = Math.min(NB - 1, Math.floor(bark(f)));
  bandOfCoef[k] = b;
  bandLo[b] = Math.min(bandLo[b], k);
  bandHi[b] = Math.max(bandHi[b], k);
}
for (let k = 0; k < NF; k++) {
  const f = k * FS / (2 * N);
  const b = Math.min(NB - 1, Math.floor(bark(f)));
  bandOfFft[k] = b;
  fLo[b] = Math.min(fLo[b], k);
  fHi[b] = Math.max(fHi[b], k);
  bandAthSpl[b] = Math.min(bandAthSpl[b], ath(Math.max(f, 20)));
}
for (let b = 0; b < NB; b++) {
  bandBark[b] = b + 0.5;
  bandEdgesHz[b] = Math.max(0, bandLo[b]) * FS / (2 * N);
}
bandEdgesHz[NB] = FS / 2;
var sf = (dz) => 15.81 + 7.5 * (dz + 0.474) - 17.5 * Math.sqrt(1 + (dz + 0.474) ** 2);
var SPREAD = new Float64Array(NB * NB);
for (let b = 0; b < NB; b++) for (let j = 0; j < NB; j++) SPREAD[b * NB + j] = Math.pow(10, sf(bandBark[b] - bandBark[j]) / 10);
var win = new Float64Array(2 * N);
var hann = new Float64Array(2 * N);
for (let n = 0; n < 2 * N; n++) {
  win[n] = Math.sin(Math.PI * (n + 0.5) / (2 * N));
  hann[n] = 0.5 - 0.5 * Math.cos(2 * Math.PI * n / (2 * N - 1));
}
var N0 = 0.5 + N / 2;
var preC = new Float64Array(2 * N);
var preS = new Float64Array(2 * N);
for (let n = 0; n < 2 * N; n++) {
  preC[n] = Math.cos(Math.PI * n / (2 * N));
  preS[n] = Math.sin(Math.PI * n / (2 * N));
}
var postC = new Float64Array(N);
var postS = new Float64Array(N);
for (let k = 0; k < N; k++) {
  const a = Math.PI * N0 * (k + 0.5) / N;
  postC[k] = Math.cos(a);
  postS[k] = -Math.sin(a);
}
var ic = new Float64Array(N);
var is_ = new Float64Array(N);
for (let k = 0; k < N; k++) {
  const a = Math.PI * N0 * k / N;
  ic[k] = Math.cos(a);
  is_[k] = Math.sin(a);
}
var oc = new Float64Array(2 * N);
var os = new Float64Array(2 * N);
for (let n = 0; n < 2 * N; n++) {
  const a = Math.PI * (n + N0) / (2 * N);
  oc[n] = Math.cos(a);
  os[n] = Math.sin(a);
}
var re = new Float64Array(2 * N);
var im = new Float64Array(2 * N);
function mdct(xp2, off, out, o0) {
  for (let n = 0; n < 2 * N; n++) {
    const v = (xp2[off + n] ?? 0) * win[n];
    re[n] = v * preC[n];
    im[n] = -v * preS[n];
  }
  fft(re, im);
  for (let k = 0; k < N; k++) out[o0 + k] = re[k] * postC[k] - im[k] * postS[k];
}
function imdct(X, o0, acc2, off) {
  for (let k = 0; k < N; k++) {
    const x = X[o0 + k];
    re[k] = x * ic[k];
    im[k] = -(x * is_[k]);
  }
  for (let k = N; k < 2 * N; k++) {
    re[k] = 0;
    im[k] = 0;
  }
  fft(re, im);
  for (let n = 0; n < 2 * N; n++) {
    const sr = re[n], si = -im[n];
    const y = oc[n] * sr - os[n] * si;
    acc2[off + n] = (acc2[off + n] ?? 0) + y * win[n] * 2 / N;
  }
}

// dev/_mE/t21c.ts
var M = 10;
var len = (M + 1) * N;
var xp = new Float32Array(len);
for (let i = 0; i < len; i++) xp[i] = Math.sin(i * 0.05) + 0.3 * Math.sin(i * 0.31);
var C = new Float32Array(M * N);
for (let m = 0; m < M; m++) mdct(xp, m * N, C, m * N);
var acc = new Float32Array(len + N);
for (let m = 0; m < M; m++) imdct(C, m * N, acc, m * N);
for (const i of [2 * N + 5, 3 * N + 100, 5 * N + 300]) console.log(i, xp[i], acc[i], acc[i] / xp[i]);

import { mdct, imdct, N } from "../../shared/s21-codec";
const M = 10, len = (M+1)*N; const xp = new Float32Array(len); for (let i=0;i<len;i++) xp[i]=Math.sin(i*0.05)+0.3*Math.sin(i*0.31);
const C = new Float32Array(M*N); for (let m=0;m<M;m++) mdct(xp, m*N, C, m*N);
const acc = new Float32Array(len+N); for (let m=0;m<M;m++) imdct(C, m*N, acc, m*N);
for (const i of [2*N+5, 3*N+100, 5*N+300]) console.log(i, xp[i], acc[i], acc[i]/xp[i]);

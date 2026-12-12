// Spectrogramme défilant sur canvas 2D : une colonne par trame, rampe --spectro.
// Le canvas est en pixels physiques ; on décale l'image d'une colonne et on
// peint la nouvelle colonne en ImageData (coût : une copie + h pixels par trame).
import { SPECTRO_LUT } from "./colors";

export type SpectroOpts = {
  minDb?: number;      // plancher (noir) — défaut −90
  maxDb?: number;      // plafond (blanc) — défaut −10
  fMin?: number;       // Hz, bas de l'axe — défaut 20 (log) ou 0 (lin)
  fMax?: number;       // Hz, haut de l'axe — défaut fs/2
  log?: boolean;       // axe des fréquences logarithmique — défaut true
  colW?: number;       // largeur d'une colonne en pixels physiques — défaut 2
  lut?: Uint32Array;   // table de couleurs — défaut rampe spectro
};

export class SpectroScroller {
  private cv: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private col: ImageData | null = null;
  private rowBin: Float32Array = new Float32Array(0);
  private key = "";

  constructor(cv: HTMLCanvasElement) {
    this.cv = cv;
    const g = cv.getContext("2d", { alpha: false });
    if (!g) throw new Error("canvas 2D indisponible");
    this.g = g;
    this.clear();
  }

  clear() {
    this.g.setTransform(1, 0, 0, 1, 0, 0);
    this.g.fillStyle = "#050811";
    this.g.fillRect(0, 0, this.cv.width, this.cv.height);
  }

  /** Fréquence (Hz) représentée à la hauteur y (0 = haut), en pixels physiques. */
  freqAt(y: number, fs: number, o: SpectroOpts = {}): number {
    const H = this.cv.height, log = o.log ?? true;
    const fMax = o.fMax ?? fs / 2, fMin = o.fMin ?? (log ? 20 : 0);
    const u = 1 - y / H;
    return log ? fMin * Math.pow(fMax / fMin, u) : fMin + (fMax - fMin) * u;
  }

  /** Ajoute une colonne : `db` = spectre (N/2+1 valeurs, 0 → fs/2) en dB. */
  push(db: Float32Array, fs: number, o: SpectroOpts = {}) {
    const W = this.cv.width, H = this.cv.height;
    if (W < 2 || H < 2) return;
    const colW = Math.max(1, Math.round(o.colW ?? 2));
    const bins = db.length - 1, nyq = fs / 2;
    const log = o.log ?? true;
    const fMax = Math.min(o.fMax ?? nyq, nyq), fMin = Math.max(o.fMin ?? (log ? 20 : 0), log ? 1 : 0);
    const k = `${W}x${H}:${bins}:${fs}:${fMin}:${fMax}:${log}:${colW}`;
    if (k !== this.key) {
      this.key = k;
      this.col = this.g.createImageData(colW, H);
      this.rowBin = new Float32Array(H + 1);
      for (let y = 0; y <= H; y++) {
        const u = 1 - y / H;
        const f = log ? fMin * Math.pow(fMax / fMin, u) : fMin + (fMax - fMin) * u;
        this.rowBin[y] = (f / nyq) * bins;
      }
    }
    const lut = o.lut ?? SPECTRO_LUT;
    const minDb = o.minDb ?? -90, maxDb = o.maxDb ?? -10, span = maxDb - minDb;
    const px = new Uint32Array(this.col!.data.buffer);
    for (let y = 0; y < H; y++) {
      // bande de fréquences couverte par le pixel : on prend le maximum des bins
      const a = this.rowBin[y + 1]!, b = this.rowBin[y]!;
      let lo = Math.floor(Math.min(a, b)), hi = Math.ceil(Math.max(a, b));
      if (hi <= lo) hi = lo + 1;
      let v = -1e9;
      if (hi - lo <= 1) {
        const x = (a + b) / 2, i = Math.floor(x), fr = x - i;
        const d0 = db[Math.min(bins, Math.max(0, i))]!, d1 = db[Math.min(bins, Math.max(0, i + 1))]!;
        v = d0 + (d1 - d0) * fr;
      } else {
        for (let i = Math.max(0, lo); i <= Math.min(bins, hi); i++) if (db[i]! > v) v = db[i]!;
      }
      let t = (v - minDb) / span;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const c = lut[(t * 255) | 0]!;
      for (let x = 0; x < colW; x++) px[y * colW + x] = c;
    }
    const g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = "copy";
    g.drawImage(this.cv, -colW, 0);
    g.globalCompositeOperation = "source-over";
    g.putImageData(this.col!, W - colW, 0);
  }
}

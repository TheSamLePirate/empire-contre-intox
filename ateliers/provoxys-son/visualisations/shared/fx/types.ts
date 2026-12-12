// Labos de formule — types du moteur déclaratif.
// Un labo = une FxSpec : des curseurs (les grandeurs de la formule), des résultats calculés,
// un ou deux graphiques qui bougent avec les curseurs, une phrase qui commente les valeurs.
// Le moteur (Lab.tsx) fait tout le reste : dessin, commandes, glissement sur le graphique, son.

export type Rec = Record<string, number>;
export type Tone = "phos" | "gold" | "ember" | "azur" | "rose" | "ink";

/** Une grandeur réglable. `options` remplace le curseur par des boutons (la valeur numérique est celle de l'option). */
export type FxVar = {
  k: string;                 // clé dans le dictionnaire de valeurs `v`
  label: string;             // « Température T », « Longueur de la corde L »
  unit?: string;             // « K », « m/s » — affichée à côté de la valeur
  min: number; max: number; value: number;
  log?: boolean;             // échelle logarithmique du curseur (min > 0)
  step?: number;             // pas ; entier si step = 1
  digits?: number;           // chiffres significatifs affichés (défaut 3)
  fmt?: (x: number) => string;
  options?: { label: string; value: number }[];
};

/** Un résultat affiché en grand. `value` numérique (formaté) ou texte. */
export type FxOut = { label: string; value: number | string; unit?: string; digits?: number; tone?: "phos" | "gold" | "warn" };

export type FxAxis = {
  label: string; unit?: string;
  log?: boolean;
  min?: number | ((v: Rec) => number);
  max?: number | ((v: Rec) => number);
  fmt?: (x: number) => string;
  ticks?: number[];
  /** Clé d'une variable balayée par cet axe : marqueur de la valeur courante, glisser sur le graphique la règle. */
  key?: string;
};

export type FxSeries = {
  name: string; color?: Tone; dash?: boolean; width?: number;
  f?: (x: number) => number;           // courbe y = f(x), échantillonnée par le moteur
  pts?: [number, number][];            // ou points explicites
  fill?: boolean;                      // aire sous la courbe
  dots?: boolean;                      // points marqués (pts)
  noMark?: boolean;                    // pas de point sur la valeur courante
};
export type FxMark = { x: number; y?: number; label?: string; color?: Tone; vline?: boolean; hline?: boolean };
export type FxBand = { x0: number; x1: number; label?: string; color?: Tone };

export type FxCurve = {
  kind: "curve"; title?: string; ar?: number;
  x: FxAxis; y: FxAxis;
  series: (v: Rec) => FxSeries[];
  marks?: (v: Rec) => FxMark[];
  bands?: (v: Rec) => FxBand[];
  samples?: number;
};
export type FxBars = {
  kind: "bars"; title?: string; ar?: number;
  labels: (v: Rec) => string[];
  values: (v: Rec) => number[];
  ref?: (v: Rec) => number[];          // repère doré par barre (valeur de comparaison)
  colors?: (v: Rec) => (Tone | undefined)[];
  y: FxAxis;
  xLabel?: string;
};
export type FxHeat = {
  kind: "heat"; title?: string; ar?: number;
  x: FxAxis; y: FxAxis;
  z: (x: number, y: number, v: Rec) => number;
  zLabel: string; zUnit?: string; zLog?: boolean;
  zRange?: [number, number];
  palette?: "plasma" | "spectro";
};
export type FxDraw = {
  kind: "draw"; title?: string; ar?: number; animated?: boolean;
  draw: (g: CanvasRenderingContext2D, w: number, h: number, v: Rec, t: number) => void;
};
export type FxPlot = FxCurve | FxBars | FxHeat | FxDraw;

export type FxListen = {
  label?: string;
  /** Partiels à entendre : fréquence (Hz) et amplitude relative. Hors 30 Hz – 12 kHz, un partiel est coupé. */
  parts: (v: Rec) => { f: number; a: number }[];
  note?: string;                       // ce qu'on entend, et ce qui est transposé
  slots?: number;                      // nombre maximal de partiels (défaut 12)
};

export type FxSpec = {
  vars: FxVar[];
  presets?: { label: string; set: Rec }[];
  outs: (v: Rec) => FxOut[];
  plots: FxPlot | FxPlot[];
  /** Formule avec VOS valeurs, en TeX (ex. « L_p = 20\log_{10}\frac{0{,}02}{2\times10^{-5}} = 60\ \text{dB} »). */
  sub?: (v: Rec) => string;
  /** Phrase qui commente les valeurs courantes (une ou deux phrases courtes). */
  insight?: (v: Rec) => string;
  /** Consigne fixe : quoi bouger, quoi regarder. */
  lecture?: string;
  listen?: FxListen;
  /** Ce que le modèle ne fait pas (toujours dit). */
  limits?: string;
};

export const defineFx = (s: FxSpec): FxSpec => s;

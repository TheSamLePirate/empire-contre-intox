// Enregistrements réels (S18 spectrogramme, S34 studio). Fichiers AAC publiés dans
// provoxys/son/assets/sons/, extraits tels quels des vidéos et mémos d'origine (copie du
// flux audio, sans réencodage ; métadonnées retirées). Chargés au premier choix seulement,
// décodés par le navigateur, ramenés en mono.
//
// Pour en ajouter un : déposer le .m4a dans provoxys/son/assets/sons/, ajouter une ligne
// ci-dessous, le déclarer dans config/legacy-public-manifest.json, rebâtir le bundle.

export type SonReel = { id: string; file: string; label: string; desc: string };

export const SONS_REELS: readonly SonReel[] = [
  { id: "real:chien", file: "chien.m4a", label: "Chien", desc: "voix d'un chien, 3,7 s" },
  { id: "real:bebe-pleurs", file: "bebe-pleurs.m4a", label: "Bébé, voix courte", desc: "voix de bébé, 6,1 s" },
  { id: "real:bebe-babil", file: "bebe-babil.m4a", label: "Bébé, voix longue", desc: "voix de bébé, 14,2 s" },
  { id: "real:extracteur", file: "extracteur-miel.m4a", label: "Extracteur de miel", desc: "extracteur de miel entraîné par un moteur de lave-linge, 8,5 s" },
  // NOAA Fisheries (Northeast Fisheries Science Center, Passive Acoustics Branch) — page « Sounds in the Ocean »
  { id: "real:cachalot", file: "cachalot-noaa.mp3", label: "Cachalot (NOAA)", desc: "clics de cachalot, 6,4 s, NOAA Fisheries, non transposé" },
  { id: "real:rorqual", file: "rorqual-bleu-noaa-x8.mp3", label: "Rorqual bleu (NOAA, ×8)", desc: "appel de rorqual bleu, 93 s, accéléré ×8 par la source (Cornell / NOAA)" },
];

export const isReel = (id: string | undefined): id is string => !!id && id.startsWith("real:");
export const sonReel = (id: string) => SONS_REELS.find((s) => s.id === id);

// Le bundle est publié dans assets/ (page) ou dev/ (harnais) : les sons sont dans sons/ à côté.
const BASE: string = (() => {
  const cs = document.currentScript as HTMLScriptElement | null;
  if (cs?.src) return cs.src;
  const l = document.querySelector<HTMLLinkElement>('link[data-sonviz="js"]');
  return l ? l.href : document.baseURI;
})();
export const sonUrl = (s: SonReel) => new URL(`sons/${s.file}`, BASE).href;

export type SonDecode = { data: Float32Array; fs: number };
const cache = new Map<string, Promise<SonDecode>>();

/**
 * Charge et décode un enregistrement, en mono, à la fréquence du contexte. Niveau ramené à
 * une crête de 0,7 au plus et une valeur efficace de 0,12 au plus : le moteur d'extracteur
 * (bruit large bande, très dense) ne sort pas plus fort que la voix du chien.
 */
export function loadSonReel(id: string, c: BaseAudioContext): Promise<SonDecode> {
  const key = `${id}|${c.sampleRate}`;
  let p = cache.get(key);
  if (!p) {
    const s = sonReel(id);
    if (!s) return Promise.reject(new Error(`son inconnu : ${id}`));
    p = fetch(sonUrl(s))
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); })
      .then((ab) => c.decodeAudioData(ab))
      .then((dec) => {
        const n = dec.length, mono = new Float32Array(n), k = 1 / dec.numberOfChannels;
        for (let ch = 0; ch < dec.numberOfChannels; ch++) { const d = dec.getChannelData(ch); for (let i = 0; i < n; i++) mono[i] = mono[i]! + d[i]! * k; }
        let pk = 1e-9, e = 0;
        for (let i = 0; i < n; i++) { const a = Math.abs(mono[i]!); if (a > pk) pk = a; e += mono[i]! * mono[i]!; }
        const rms = Math.sqrt(e / Math.max(1, n)) || 1e-9, g = Math.min(0.7 / pk, 0.12 / rms);
        for (let i = 0; i < n; i++) mono[i] = mono[i]! * g;
        return { data: mono, fs: dec.sampleRate };
      });
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}

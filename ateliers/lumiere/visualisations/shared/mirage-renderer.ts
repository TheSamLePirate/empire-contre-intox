/** Textures are undistorted source objects. Only the traced height yD determines
 * their apparent vertical position, inversion and magnification. */
import type { Hit } from './mirage';
export type MirageScene = 'bateau' | 'camion' | 'palmiers' | 'phare';
export type Sprite = { canvas: HTMLCanvasElement; pixels: Uint8ClampedArray; width: number; height: number; half: number };
export type Sprites = Partial<Record<MirageScene, Sprite>>;
/** Atlas des textures : WebP (≈ 260 ko) d'abord, PNG (2 Mo) en repli. Les `?v=` sont posés par scripts/build-lumiere-viz.sh. */
export const ATLAS_URLS = [
  new URL('assets/mirage-objects-hd.webp?v=087cf6c53dbb', document.baseURI).href,
  new URL('assets/mirage-objects-hd.png?v=2430cfa20eae', document.baseURI).href,
];
export const ATLAS_URL = ATLAS_URLS[1]!;
const CROPS = {
  bateau: [23, 10, 1489, 283], // waterline, not the submerged bulbous bow
  camion: [664, 344, 208, 296],
  palmiers: [370, 642, 797, 376],
} as const;
async function loadAtlas(): Promise<HTMLImageElement> {
  let error: unknown;
  for (const url of ATLAS_URLS) {
    try { const image = new Image(); image.src = url; await image.decode(); return image; }
    catch (e) { error = e; }
  }
  throw error;
}
export async function loadSprites(): Promise<Sprites> {
  const image = await loadAtlas();
  const result: Sprites = {};
  for (const [name, [x, y, width, height]] of Object.entries(CROPS)) {
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(image, x, y, width, height, 0, 0, width, height);
    result[name as MirageScene] = { canvas, pixels: ctx.getImageData(0, 0, width, height).data, width, height, half: width / height / 2 };
  }
  return result;
}
export function spriteHit(sprite: Sprite, lateral: number, y: number, H: number) {
  const x = Math.floor((lateral / H + sprite.half) / (2 * sprite.half) * sprite.width);
  const row = Math.floor((1 - y / H) * (sprite.height - 1));
  return x >= 0 && x < sprite.width && row >= 0 && row < sprite.height && sprite.pixels[(row * sprite.width + x) * 4 + 3] > 96;
}
/** Occupied height in the vertical projection used by the side diagram. */
export function spriteRowHasObject(sprite: Sprite, y: number, H: number) {
  const row = Math.floor((1 - y / H) * (sprite.height - 1));
  if (row < 0 || row >= sprite.height) return false;
  for (let x = 0; x < sprite.width; x++) if (sprite.pixels[(row * sprite.width + x) * 4 + 3] > 96) return true;
  return false;
}
/** Canvas resampling keeps the alpha edges of thin antennas and palm leaves.
 * Positive and negative transfer slopes are treated identically; no copy is
 * flipped or placed by hand. Source strips are always sampled in source space. */
export function drawRefractedSprite(ctx: CanvasRenderingContext2D, sprite: Sprite, hits: Hit[], D: number, H: number, fovRad: number) {
  const W = ctx.canvas.width, rows = hits.length;
  const width = (2 * sprite.half * H / D) / (fovRad * W / rows) * (W - 1);
  const left = (W - width) / 2;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  // Haze is applied to an isolated alpha sprite, never to its bounding rectangle.
  const faded = document.createElement('canvas'); faded.width = sprite.width; faded.height = sprite.height;
  const fc = faded.getContext('2d')!; fc.drawImage(sprite.canvas, 0, 0);
  fc.globalCompositeOperation = 'source-atop'; fc.fillStyle = `rgba(184,204,211,${Math.min(.45, 1 - Math.exp(-D / 45000))})`; fc.fillRect(0, 0, faded.width, faded.height);
  for (let r = 0; r < rows; r++) {
    const h = hits[r]; if (!h.hasD || h.yD < 0 || h.yD > H) continue;
    const sy = (1 - h.yD / H) * (sprite.height - 1);
    const next = hits[Math.min(rows - 1, r + 1)], prev = hits[Math.max(0, r - 1)];
    const dy = next.hasD && prev.hasD ? Math.min(6, Math.abs(next.yD - prev.yD) / H * sprite.height / 2) : 1;
    const sh = Math.max(.65, dy), top = Math.max(0, sy - sh / 2), bottom = Math.min(sprite.height, sy + sh / 2);
    ctx.drawImage(faded, 0, top, sprite.width, bottom - top, left, r, width, 1);
  }
}

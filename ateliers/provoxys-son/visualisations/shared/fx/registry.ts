// Magasin des labos de formule. Les lots (specs/b*.ts) s'y inscrivent via registerFx().
import type { FxSpec } from "./types";
export const FX_SPECS: Record<string, FxSpec> = {};
export function registerFx(lot: Record<string, FxSpec>) { Object.assign(FX_SPECS, lot); }

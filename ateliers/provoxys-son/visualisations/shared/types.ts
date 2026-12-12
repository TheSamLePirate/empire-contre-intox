import type { ComponentType } from "react";

/** Props reçues par chaque atelier. `seed` rend reproductible ce qui est aléatoire. */
export type VizProps = { seed?: number | undefined };

export type VizDefinition = {
  id: string;          // "S01"
  title: string;       // titre court, identique à la fiche de la page
  component: ComponentType<VizProps>;
};

export type Pt = { x: number; y: number };

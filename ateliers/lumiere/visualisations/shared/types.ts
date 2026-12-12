import type { ComponentType } from "react";

export type VizProps = {
  className?: string | undefined;
  seed?: number | undefined;
};

export type VizDefinition = {
  id: string;
  title: string;
  act: string;
  component: ComponentType<VizProps>;
};

export type Pt = { x: number; y: number };

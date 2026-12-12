// Point d'entrée de production du bundle des ateliers : inscrit TOUS les ateliers et TOUS les labos de formule.
import { registry } from "./registry.gen";
import "./shared/fx/registry.gen";
import { registerViz, installApi } from "./mount-core";

registerViz(registry);
installApi();

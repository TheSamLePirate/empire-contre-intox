#!/usr/bin/env python3
"""Génère shared/fx/registry.gen.ts : inscrit tous les lots specs/b*.ts dans le magasin (production)."""
import pathlib
here = pathlib.Path(__file__).resolve().parent
files = sorted((here / "shared" / "fx" / "specs").glob("b*.ts"))
lines = ["// FICHIER GÉNÉRÉ par gen-fx-registry.py — ne pas éditer.", 'import { registerFx } from "./registry";']
for i, f in enumerate(files): lines.append(f'import b{i} from "./specs/{f.stem}";')
for i, _ in enumerate(files): lines.append(f"registerFx(b{i});")
lines.append("export {};")
(here / "shared" / "fx" / "registry.gen.ts").write_text("\n".join(lines) + "\n", encoding="utf-8")
print(f"fx/registry.gen.ts : {len(files)} lots")

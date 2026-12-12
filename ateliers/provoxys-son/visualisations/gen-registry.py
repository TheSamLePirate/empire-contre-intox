#!/usr/bin/env python3
"""Génère registry.gen.tsx depuis components/S??*.tsx (un export default par fichier)."""
import pathlib, re
here = pathlib.Path(__file__).resolve().parent
files = sorted((here / "components").glob("S[0-9][0-9]*.tsx"))
lines = ["// FICHIER GÉNÉRÉ par gen-registry.py — ne pas éditer.", 'import type { VizDefinition } from "./shared/types";']
entries = []
for f in files:
    m = re.match(r"(S\d\d)", f.stem)
    if not m: continue
    sid = m.group(1)
    lines.append(f'import {f.stem} from "./components/{f.stem}";')
    entries.append(f'  {{ id: "{sid}", title: "{f.stem}", component: {f.stem} }},')
lines.append("export const registry: VizDefinition[] = [")
lines += entries
lines.append("];")
(here / "registry.gen.tsx").write_text("\n".join(lines) + "\n", encoding="utf-8")
print(f"registry.gen.tsx : {len(entries)} ateliers")

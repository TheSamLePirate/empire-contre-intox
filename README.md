# Branche `deploy` — écrite par la CI, jamais à la main

`compose.yml` nomme les images de production publiées par `.github/workflows/release.yml`.
Portainer (stack « empire-contre-intox-site ») surveille cette branche et recrée la stack à
chaque commit. Gabarit : `deploy/compose.yml` sur `main`.

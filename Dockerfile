FROM oven/bun:1.3.14-alpine AS bun-runtime

FROM node:24-alpine AS build
COPY --from=bun-runtime /usr/local/bin/bun /usr/local/bin/bun

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN bun install --cwd lives-service --frozen-lockfile --production
RUN bun scripts/build-lives.ts
RUN npm run build

FROM nginx:1.27-alpine

LABEL org.opencontainers.image.title="Empire contre Intox"
LABEL org.opencontainers.image.description="Site statique Empire contre Intox servi par Nginx"

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

# empire-calendrier is an independent, framework-free Git repository. It is
# deliberately absent from Astro's public manifest and is added only to the
# Portainer image, under the route linked by the main site.
COPY empire-calendrier/index.html \
     empire-calendrier/background.png \
     empire-calendrier/Logo-ECI.jpg \
     empire-calendrier/og-image.png \
     /usr/share/nginx/html/empire-calendrier/
COPY empire-calendrier/*.jpeg /usr/share/nginx/html/empire-calendrier/
COPY empire-calendrier/data/events.json /usr/share/nginx/html/empire-calendrier/data/events.json
COPY --from=build /app/empire-calendrier/admin/index.html \
     /app/empire-calendrier/admin/admin.css \
     /app/empire-calendrier/admin/admin.js \
     /app/empire-calendrier/admin/lives-admin.js \
     /app/empire-calendrier/admin/upcoming-admin.js \
     /usr/share/nginx/html/empire-calendrier/admin/

# /version.json — the version production serves (.github/workflows/release.yml passes it):
#   version  = the images' tag suffix, <sha7>-<run>.<attempt> (a re-run rebuilds the same commit
#              under a new version), the same one the `deploy` branch names;
#   sha, run, built, url = the commit, the CI run, the build date and the run's page.
# A local build says "local".
ARG BUILD_VERSION=local
ARG BUILD_SHA=local
ARG BUILD_RUN=local
ARG BUILD_DATE=local
ARG BUILD_URL=
RUN printf '{"version":"%s","sha":"%s","run":"%s","built":"%s","url":"%s"}\n' \
      "$BUILD_VERSION" "$BUILD_SHA" "$BUILD_RUN" "$BUILD_DATE" "$BUILD_URL" \
      > /usr/share/nginx/html/version.json

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1/ >/dev/null || exit 1

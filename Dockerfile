# Images de Koklo, une cible par composant du manifest (.deploy/manifest.yaml) :
#   docker build --target api    -t koklo-api .
#   docker build --target worker -t koklo-worker .
#   docker build --target web    -t koklo-web .
# Aucune variable d'environnement n'est figée au build : la même image passe du staging à la production.

FROM node:24-alpine AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true TURBO_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /repo

# 1. Tout l'espace de travail, compilé : les packages exportent leur dist, l'écran sort dans apps/web/dist.
FROM base AS build
COPY . .
RUN pnpm install --frozen-lockfile && pnpm build

# 2. Mêmes fichiers, sans les dépendances de développement.
FROM build AS runtime
RUN pnpm install --prod --frozen-lockfile && rm -rf apps/web

# API et worker exécutent leurs sources .ts directement (Node 22.18 ou plus).
FROM node:24-alpine AS api
ENV NODE_ENV=production PORT=4000
COPY --from=runtime --chown=node:node /repo /app
USER node
WORKDIR /app/apps/api
EXPOSE 4000
CMD ["node", "src/main.ts"]

FROM node:24-alpine AS worker
ENV NODE_ENV=production
RUN apk add --no-cache git
COPY --from=runtime --chown=node:node /repo /app
USER node
WORKDIR /app/apps/worker
CMD ["node", "src/main.ts"]

# L'écran : fichiers statiques. Le routage de /api, /rpc, /events et /webhooks vers l'API est fait devant (Traefik).
FROM caddy:2-alpine AS web
COPY apps/web/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /repo/apps/web/dist /srv
EXPOSE 3000

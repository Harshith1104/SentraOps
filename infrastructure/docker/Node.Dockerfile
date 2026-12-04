FROM node:24-bookworm-slim AS dependencies
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY apps/worker/package.json apps/worker/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/config/package.json packages/config/package.json
COPY packages/telemetry-sdk/package.json packages/telemetry-sdk/package.json
COPY demo/sample-application/package.json demo/sample-application/package.json
RUN npm ci

FROM dependencies AS build
COPY . .
RUN npm run build
FROM build AS production-dependencies
RUN npm prune --omit=dev

FROM node:24-bookworm-slim AS operations
WORKDIR /app
COPY --from=production-dependencies --chown=node:node /repo/node_modules ./node_modules
COPY --from=build --chown=node:node /repo/package.json ./package.json
COPY --from=build --chown=node:node /repo/dist ./dist
USER node
EXPOSE 4000
CMD ["node", "--import", "./dist/apps/api/src/tracing.js", "dist/apps/api/src/server.js"]

FROM nginxinc/nginx-unprivileged:1.28-alpine AS web
COPY infrastructure/docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html
EXPOSE 8080

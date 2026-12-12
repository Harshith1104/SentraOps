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

FROM python:3.12-slim-bookworm AS compact-python
COPY apps/ai-service/requirements.txt /tmp/requirements.txt
RUN python -m venv /opt/sentraops \
    && /opt/sentraops/bin/pip install --no-cache-dir pip==26.3 setuptools==84.2.1 \
    && /opt/sentraops/bin/pip install --no-cache-dir -r /tmp/requirements.txt \
    && /opt/sentraops/bin/pip check

FROM nginxinc/nginx-unprivileged:1.28-bookworm AS compact
USER root
COPY --from=compact-python /usr/local/bin/python3.12 /usr/local/bin/python3.12
COPY --from=compact-python /usr/local/lib/libpython3.12.so* /usr/local/lib/
COPY --from=compact-python /usr/local/lib/python3.12 /usr/local/lib/python3.12
COPY --from=compact-python /opt/sentraops /opt/sentraops
COPY --from=operations /usr/local/bin/node /usr/local/bin/node
COPY --from=operations /app /app
COPY --from=web /usr/share/nginx/html /usr/share/nginx/html
COPY apps/ai-service/main.py apps/ai-service/openai_compat.py /app/apps/ai-service/
COPY scripts/compact-demo.mjs /app/
COPY infrastructure/docker/nginx.conf /etc/nginx/conf.d/default.conf
RUN ln -s python3.12 /usr/local/bin/python \
    && ldconfig \
    && sed -i -E 's/^[[:space:]]*worker_processes[[:space:]]+[^;]+;/worker_processes 1;/' /etc/nginx/nginx.conf \
    && sed -i 's|http://api:4000|http://127.0.0.1:4000|g; /location \/api\//i\    location = /__ready { proxy_pass http://127.0.0.1:4002/; }\n' /etc/nginx/conf.d/default.conf \
    && /opt/sentraops/bin/python -c "import ssl, fastapi, uvicorn" \
    && node --version
ENV PYTHON_BIN=/opt/sentraops/bin/python PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
USER 101
EXPOSE 8080
ENTRYPOINT ["node", "compact-demo.mjs"]

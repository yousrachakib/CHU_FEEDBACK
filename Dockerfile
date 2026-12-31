FROM node:22-bookworm-slim

WORKDIR /app

COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci --no-audit --no-fund

COPY . .
RUN npm run build \
 && mkdir -p /data && chown node:node /data

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3001 \
    WEB_DIST_DIR=/app/web/dist \
    FAKE_GOOGLE_FILE=/data/fake-google.json

USER node
EXPOSE 3001
WORKDIR /app/server
CMD ["sh", "-c", "npx tsx scripts/migrate.ts && exec npx tsx src/index.ts"]

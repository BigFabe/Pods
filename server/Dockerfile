FROM node:24-alpine AS server_builder

WORKDIR /app

# Install build dependencies for native modules
RUN apk add --no-cache python3 make g++ py3-setuptools

COPY server/package.json server/package-lock.json ./
RUN npm ci --include=dev

COPY server/src ./src
COPY server/tsconfig.json ./
RUN npm run build && npm prune --omit=dev


# Static web assets are architecture-independent, so build them natively
FROM --platform=$BUILDPLATFORM node:24-alpine AS client_builder

WORKDIR /app

COPY client/package.json client/package-lock.json ./
RUN npm ci --include=dev

COPY client/ ./
RUN npm run build


FROM node:24-alpine
ENV NODE_ENV=production

WORKDIR /app

# Set timezone to Europe/Berlin (same as database)
RUN apk upgrade --no-cache && apk add --no-cache tzdata ffmpeg && \
    cp /usr/share/zoneinfo/Europe/Berlin /etc/localtime && \
    echo "Europe/Berlin" > /etc/timezone && \
    rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-v* && \
    rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg /usr/local/bin/pnpm /usr/local/bin/pnpx

COPY --from=server_builder /app/package.json ./package.json
COPY --from=server_builder /app/package-lock.json ./package-lock.json
COPY --from=server_builder /app/node_modules ./node_modules
COPY --from=server_builder /app/dist ./dist
COPY server/assets ./assets
COPY --from=client_builder /app/dist ./public

# Create data directory for SQLite database
RUN mkdir -p /app/data

EXPOSE 3001

CMD ["node", "dist/index.js"]

FROM node:20-alpine AS base
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM base AS final
WORKDIR /app
COPY --chown=root:root --from=deps /app/node_modules ./node_modules
COPY --chown=root:root package.json ./
COPY --chown=root:root server.js ./
COPY --chown=root:root src ./src
RUN chmod -R a+rX,go-w /app
USER node

ENV NODE_ENV=production
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 CMD wget -qO- "http://127.0.0.1:${PORT:-5000}/api/health" || exit 1
CMD ["node", "server.js"]

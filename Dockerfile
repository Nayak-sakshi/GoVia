FROM node:24-bookworm-slim AS base
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./

FROM base AS migrate
RUN npm ci
COPY prisma7.config.ts ./
COPY prisma ./prisma
USER node
CMD ["npm", "run", "db:deploy"]

FROM migrate AS build
USER root
COPY nest-cli.json tsconfig*.json ./
COPY src ./src
COPY web ./web
RUN npm run build && npm prune --omit=dev

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]

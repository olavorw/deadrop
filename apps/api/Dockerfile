# Stage 1: Base
FROM node:22-alpine AS base
RUN corepack enable

# Stage 2: Install dependencies
FROM base AS deps
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/types/package.json ./packages/types/
COPY packages/crypto/package.json ./packages/crypto/
COPY apps/api/package.json ./apps/api/

RUN pnpm install --frozen-lockfile

# Stage 3: Build
FROM base AS build
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=deps /app/packages/types/node_modules ./packages/types/node_modules
COPY --from=deps /app/packages/crypto/node_modules ./packages/crypto/node_modules

COPY . .

RUN npx turbo build --filter=@deadrop/api

# Stage 4: Production
FROM base AS production
WORKDIR /app

ENV NODE_ENV=production

COPY --from=build /app/apps/api/dist ./dist
COPY --from=build /app/apps/api/node_modules ./node_modules
COPY --from=build /app/apps/api/package.json ./

EXPOSE 3001

CMD ["node", "dist/index.js"]

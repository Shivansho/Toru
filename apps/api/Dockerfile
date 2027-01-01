FROM node:24-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/* && npm install -g pnpm@11.25.0
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY packages/shared packages/shared
COPY prisma prisma
RUN pnpm install --frozen-lockfile --ignore-scripts && pnpm exec prisma generate
COPY apps/api apps/api
RUN pnpm -F api run build
WORKDIR /app/apps/api
ENV NODE_ENV=production
USER node
EXPOSE 4000
CMD ["sh","-ec","node ../../node_modules/prisma/build/index.js migrate deploy --schema ../../prisma/schema.prisma && node --import tsx src/bootstrap.ts && exec node --import tsx src/index.ts"]

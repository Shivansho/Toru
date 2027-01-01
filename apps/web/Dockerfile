FROM node:24-bookworm-slim AS builder
WORKDIR /app
RUN npm install -g pnpm@11.25.0
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY apps/web apps/web
ENV INTERNAL_API_URL=http://api:4000
RUN pnpm -F web run build
FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
COPY --from=builder --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=builder --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder --chown=node:node /app/apps/web/public ./apps/web/public
COPY --from=builder --chown=node:node /app/apps/web/content ./apps/web/content
USER node
EXPOSE 3000
CMD ["node","apps/web/server.js"]

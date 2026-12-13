# Squash — image production (D9: VPS + Docker). Multi-stage, Next.js standalone.
# Build: docker build -t squash:latest .

FROM node:24-alpine AS deps
WORKDIR /app
RUN apk add --no-cache libc6-compat
COPY package.json package-lock.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./
RUN npm ci

FROM node:24-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_OUTPUT_STANDALONE=1
# DATABASE_URL giả chỉ để `prisma generate` / build không cần DB thật
# repo không có public/ → tạo rỗng để bước COPY ở runner không lỗi
RUN mkdir -p public
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" npx prisma generate \
 && DATABASE_URL="postgresql://build:build@localhost:5432/build" AUTH_SECRET="build-only-secret-not-used-at-runtime-000" npm run build

# Prisma CLI (cho `migrate deploy` lúc khởi động) cài riêng, ĐỦ cây phụ thuộc — standalone của Next không chứa CLI,
# còn chép tay node_modules/prisma + @prisma thì thiếu effect / fast-check / c12… (lỗi MODULE_NOT_FOUND).
FROM node:24-alpine AS migrator
WORKDIR /migrator
COPY package-lock.json /tmp/package-lock.json
RUN PRISMA_VERSION=$(node -p "require('/tmp/package-lock.json').packages['node_modules/prisma'].version") \
 && DOTENV_VERSION=$(node -p "require('/tmp/package-lock.json').packages['node_modules/dotenv'].version") \
 && npm init -y >/dev/null \
 && npm install --omit=dev --no-audit --no-fund "prisma@$PRISMA_VERSION" "dotenv@$DOTENV_VERSION"

FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 UPLOAD_DIR=/data/uploads
RUN addgroup -S squash && adduser -S squash -G squash && mkdir -p /data/uploads && chown -R squash:squash /data
COPY --from=build --chown=squash:squash /app/.next/standalone ./
COPY --from=build --chown=squash:squash /app/.next/static ./.next/static
COPY --from=build --chown=squash:squash /app/public ./public
# migrate deploy lúc khởi động container (skill release) — Prisma CLI ở /migrator, migrations + config ở /migrator
COPY --from=migrator --chown=squash:squash /migrator /migrator
COPY --from=build --chown=squash:squash /app/prisma /migrator/prisma
COPY --from=build --chown=squash:squash /app/prisma.config.ts /migrator/prisma.config.ts
USER squash
VOLUME ["/data/uploads"]
EXPOSE 3000
CMD ["sh", "-c", "cd /migrator && node node_modules/prisma/build/index.js migrate deploy && cd /app && exec node server.js"]

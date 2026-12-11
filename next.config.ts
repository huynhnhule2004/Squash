import type { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts')

// cacheComponents tắt (D27): mọi trang của Squash cần session, render động theo request.
const nextConfig: NextConfig = {
  // D9: deploy bằng Docker trên VPS → bản standalone (chỉ bật khi build image, Windows dev cần quyền symlink)
  ...(process.env.NEXT_OUTPUT_STANDALONE === '1' ? { output: 'standalone' as const } : {}),
  serverExternalPackages: ['@prisma/client', '@prisma/adapter-pg', 'pg'],
  // lib/storage đọc thư mục upload theo process.cwd() lúc chạy → Turbopack trace cả project.
  // Loại dữ liệu runtime / tài liệu / test khỏi bản standalone (Docker) — ảnh nằm ở volume /data/uploads.
  outputFileTracingExcludes: {
    '/*': [
      'uploads/**/*',
      'tmp/**/*',
      'tests/**/*',
      'docs/**/*',
      'deploy/**/*',
      'test-results/**/*',
      'playwright-report/**/*',
      '.claude/**/*',
      '.git/**/*',
      '*.log',
    ],
  },
  experimental: {
    // proxy.ts chạy cho /api/* và buffer body: mặc định 10MB sẽ cắt upload ảnh 20MB (SPEC §4.4) / file import 50MB.
    // Route handler vẫn tự kiểm giới hạn chính xác (uploads 20MB, import 50MB).
    proxyClientMaxBodySize: '60mb',
  },
  turbopack: {
    rules: {
      '*.css': { loaders: ['@tailwindcss/turbopack'], as: '*.css' },
    },
  },
}

export default withNextIntl(nextConfig)

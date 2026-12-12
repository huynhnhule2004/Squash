import 'server-only'
import { z } from 'zod'

// Validate biến môi trường lúc khởi động (skill release): thiếu / sai → báo lỗi rõ, không chạy sai âm thầm.
const PLACEHOLDER_SECRETS = new Set(['dev-secret-change-me', 'change-me', 'secret'])

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    DATABASE_URL: z.string().url(),
    AUTH_SECRET: z.string().min(1),
    AUTH_URL: z.string().url().optional(),
    AUTH_GOOGLE_ID: z.string().optional(),
    AUTH_GOOGLE_SECRET: z.string().optional(),
    AUTH_PASSWORD_ENABLED: z.enum(['true', 'false']).default('true'),
    // D60: danh sách email super admin, cách nhau bằng dấu phẩy (nên ≥ 2 người)
    SUPERADMIN_EMAILS: z.string().optional(),
    STORAGE_DRIVER: z.enum(['local']).default('local'),
    UPLOAD_DIR: z.string().default('./uploads'),
    // D59: GitHub App — thiếu biến nào thì tắt tính năng GitHub (lib/github/app)
    GITHUB_APP_ID: z.string().regex(/^\d*$/, 'GITHUB_APP_ID là số').optional(),
    GITHUB_APP_WEBHOOK_SECRET: z.string().optional(),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return
    if (env.AUTH_SECRET.length < 32 || PLACEHOLDER_SECRETS.has(env.AUTH_SECRET)) {
      ctx.addIssue({ code: 'custom', path: ['AUTH_SECRET'], message: 'production cần AUTH_SECRET ngẫu nhiên ≥ 32 ký tự (npx auth secret)' })
    }
    if (!env.AUTH_URL) ctx.addIssue({ code: 'custom', path: ['AUTH_URL'], message: 'production cần AUTH_URL (https://domain)' })
    if (env.GITHUB_APP_WEBHOOK_SECRET && env.GITHUB_APP_WEBHOOK_SECRET.length < 20) {
      ctx.addIssue({ code: 'custom', path: ['GITHUB_APP_WEBHOOK_SECRET'], message: 'GITHUB_APP_WEBHOOK_SECRET cần ≥ 20 ký tự ngẫu nhiên (openssl rand -hex 32)' })
    }
    if (!!env.AUTH_GOOGLE_ID !== !!env.AUTH_GOOGLE_SECRET) {
      ctx.addIssue({ code: 'custom', path: ['AUTH_GOOGLE_SECRET'], message: 'cần cả AUTH_GOOGLE_ID và AUTH_GOOGLE_SECRET (hoặc để trống cả hai)' })
    }
  })

export type Env = z.infer<typeof schema>

export function validateEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const r = schema.safeParse(source)
  if (!r.success) {
    const lines = r.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n')
    throw new Error(`[squash] Biến môi trường không hợp lệ:\n${lines}`)
  }
  return r.data
}

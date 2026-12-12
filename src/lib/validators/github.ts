import { z } from './zod-i18n'

// D59: id GitHub (installation / repo) là số nguyên dương, gửi dạng chuỗi.
const ghId = z.string().trim().regex(/^\d{1,20}$/)

export const githubRepoInput = z.object({ installationId: ghId, repoId: ghId })
export type GithubRepoInput = z.infer<typeof githubRepoInput>

export const githubInstallationQuery = z.object({ installationId: ghId })
export const githubConnectQuery = z.object({ mode: z.enum(['install', 'pick']).default('install') })

// ── Payload webhook (chỉ phần dùng tới; còn lại bỏ qua) ──
const ghUser = z.object({ login: z.string().max(100), type: z.string().optional() })
const ghRepo = z.object({ id: z.number().int(), full_name: z.string().max(200) })

export const issuesEvent = z.object({
  action: z.string(),
  issue: z.object({ number: z.number().int().positive(), html_url: z.string().max(500), state: z.string() }),
  repository: ghRepo,
  sender: ghUser,
})

export const issueCommentEvent = z.object({
  action: z.string(),
  issue: z.object({ number: z.number().int().positive(), pull_request: z.unknown().optional() }),
  comment: z.object({
    id: z.number().int(),
    body: z.string().nullable(),
    html_url: z.string().max(500),
    user: ghUser,
    created_at: z.string(),
  }),
  repository: ghRepo,
  sender: ghUser,
})

export const repositoryEvent = z.object({
  action: z.string(),
  repository: ghRepo,
})

export const installationEvent = z.object({
  action: z.string(),
  installation: z.object({ id: z.number().int() }),
  repositories_removed: z.array(z.object({ id: z.number().int() })).optional(),
})

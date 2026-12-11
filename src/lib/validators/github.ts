import { z } from './zod-i18n'

/** Chấp nhận "owner/repo" hoặc URL https://github.com/owner/repo(.git) → chuẩn hoá "owner/repo". */
export const githubRepoSchema = z
  .string()
  .trim()
  .transform((s) =>
    s
      .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
      .replace(/\/+$/, '')
      .replace(/\.git$/i, ''),
  )
  .pipe(z.string().regex(/^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/, { message: 'github.errors.repoFormat' }))

export const githubConnectInput = z.object({
  repo: githubRepoSchema,
  token: z
    .string()
    .trim()
    .min(20)
    .max(255)
    .regex(/^[A-Za-z0-9_]+$/, { message: 'github.errors.tokenFormat' }),
})
export type GithubConnectInput = z.infer<typeof githubConnectInput>

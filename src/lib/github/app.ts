import 'server-only'
import { createSign } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { GithubError, gh } from './client'

// D59: GitHub App — JWT của app (RS256), token bản cài (installation token, cache trong bộ nhớ),
// OAuth người dùng để chứng minh người bấm "Kết nối" có quyền với bản cài.

export type GithubAppConfig = {
  appId: string
  slug: string
  clientId: string
  clientSecret: string
  privateKey: string
  webhookSecret: string
}

function readPrivateKey(): string | null {
  const inline = process.env.GITHUB_APP_PRIVATE_KEY
  if (inline) return inline.includes('\\n') ? inline.replace(/\\n/g, '\n') : inline
  const path = process.env.GITHUB_APP_PRIVATE_KEY_PATH
  if (!path) return null
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return null
  }
}

/** Đủ biến môi trường mới bật tính năng; thiếu → null (giao diện báo "máy chủ chưa cấu hình"). */
export function githubAppConfig(): GithubAppConfig | null {
  const e = process.env
  const privateKey = readPrivateKey()
  if (!e.GITHUB_APP_ID || !e.GITHUB_APP_SLUG || !e.GITHUB_APP_CLIENT_ID || !e.GITHUB_APP_CLIENT_SECRET || !e.GITHUB_APP_WEBHOOK_SECRET || !privateKey) {
    return null
  }
  return {
    appId: e.GITHUB_APP_ID,
    slug: e.GITHUB_APP_SLUG,
    clientId: e.GITHUB_APP_CLIENT_ID,
    clientSecret: e.GITHUB_APP_CLIENT_SECRET,
    privateKey,
    webhookSecret: e.GITHUB_APP_WEBHOOK_SECRET,
  }
}

export function requireConfig(): GithubAppConfig {
  const c = githubAppConfig()
  if (!c) throw new GithubError('UNKNOWN')
  return c
}

function appJwt(c: GithubAppConfig): string {
  const now = Math.floor(Date.now() / 1000)
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const data = `${enc({ alg: 'RS256', typ: 'JWT' })}.${enc({ iat: now - 60, exp: now + 540, iss: c.appId })}`
  const sig = createSign('RSA-SHA256').update(data).sign(c.privateKey).toString('base64url')
  return `${data}.${sig}`
}

const tokenCache = new Map<string, { token: string; exp: number }>()

/**
 * Token bản cài (hạn 1 giờ) — cache tới 5 phút trước khi hết hạn. Có `repoId` → token chỉ có quyền với đúng repo đó
 * (phòng thủ thêm: tạo issue / đồng bộ không thể chạm repo khác của bản cài). Bản cài đã gỡ → NOT_INSTALLED.
 */
export async function installationToken(installationId: string, repoId?: string | null): Promise<string> {
  const cacheKey = repoId ? `${installationId}:${repoId}` : installationId
  const hit = tokenCache.get(cacheKey)
  if (hit && hit.exp - Date.now() > 5 * 60_000) return hit.token
  const c = requireConfig()
  try {
    const r = await gh<{ token: string; expires_at: string }>(
      appJwt(c),
      'POST',
      `/app/installations/${installationId}/access_tokens`,
      repoId ? { repository_ids: [Number(repoId)] } : {},
    )
    tokenCache.set(cacheKey, { token: r.token, exp: new Date(r.expires_at).getTime() })
    return r.token
  } catch (e) {
    if (e instanceof GithubError && (e.reason === 'NOT_FOUND' || e.reason === 'NO_ACCESS')) throw new GithubError('NOT_INSTALLED', e.httpStatus)
    throw e
  }
}

export function forgetInstallationToken(installationId: string) {
  for (const k of [...tokenCache.keys()]) if (k === installationId || k.startsWith(`${installationId}:`)) tokenCache.delete(k)
}

export type InstallationInfo = { id: string; account: string; accountType: string }

export async function getInstallation(installationId: string): Promise<InstallationInfo> {
  const c = requireConfig()
  const r = await gh<{ id: number; account: { login: string; type: string } | null }>(appJwt(c), 'GET', `/app/installations/${installationId}`)
  return { id: String(r.id), account: r.account?.login ?? '?', accountType: r.account?.type ?? 'User' }
}

export type RepoInfo = { id: string; fullName: string; private: boolean; hasIssues: boolean }

/** Các repo bản cài được cấp quyền (tối đa 1.000). */
export async function listInstallationRepos(installationId: string): Promise<RepoInfo[]> {
  const token = await installationToken(installationId)
  const out: RepoInfo[] = []
  for (let page = 1; page <= 10; page++) {
    const r = await gh<{ total_count: number; repositories: { id: number; full_name: string; private: boolean; has_issues: boolean }[] }>(
      token,
      'GET',
      `/installation/repositories?per_page=100&page=${page}`,
    )
    out.push(...r.repositories.map((x) => ({ id: String(x.id), fullName: x.full_name, private: x.private, hasIssues: x.has_issues })))
    if (out.length >= r.total_count || r.repositories.length < 100) break
  }
  return out.sort((a, b) => a.fullName.localeCompare(b.fullName))
}

/** Đổi `code` OAuth lấy token người dùng (chỉ dùng ngay trong request callback, không lưu). */
export async function userTokenFromCode(code: string): Promise<string> {
  const c = requireConfig()
  let res: Response
  try {
    res = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': 'squash-bug-tracker' },
      body: JSON.stringify({ client_id: c.clientId, client_secret: c.clientSecret, code }),
      signal: AbortSignal.timeout(10_000),
      cache: 'no-store',
    })
  } catch {
    throw new GithubError('NETWORK')
  }
  const j = (await res.json().catch(() => ({}))) as { access_token?: string }
  if (!res.ok || !j.access_token) throw new GithubError('BAD_TOKEN', res.status)
  return j.access_token
}

/** Bản cài của app này mà người dùng (token OAuth) truy cập được. */
export async function listUserInstallations(userToken: string): Promise<InstallationInfo[]> {
  const c = requireConfig()
  const r = await gh<{ installations: { id: number; app_id: number; account: { login: string; type: string } | null }[] }>(
    userToken,
    'GET',
    '/user/installations?per_page=100',
  )
  return r.installations
    .filter((i) => String(i.app_id) === c.appId)
    .map((i) => ({ id: String(i.id), account: i.account?.login ?? '?', accountType: i.account?.type ?? 'User' }))
}

/**
 * Repo của bản cài mà CHÍNH người dùng (token OAuth) có quyền — để không cho chọn repo private người đó không truy cập được
 * dù bản cài có quyền (vd tổ chức cài app cho "All repositories").
 */
export async function listUserInstallationRepoIds(userToken: string, installationId: string, max = 300): Promise<string[]> {
  const out: string[] = []
  for (let page = 1; page <= 10 && out.length < max; page++) {
    const r = await gh<{ total_count: number; repositories: { id: number }[] }>(
      userToken,
      'GET',
      `/user/installations/${installationId}/repositories?per_page=100&page=${page}`,
    )
    out.push(...r.repositories.map((x) => String(x.id)))
    if (out.length >= r.total_count || r.repositories.length < 100) break
  }
  return out.slice(0, max)
}

export function oauthAuthorizeUrl(state: string, redirectUri: string): string {
  const c = requireConfig()
  const u = new URL('https://github.com/login/oauth/authorize')
  u.searchParams.set('client_id', c.clientId)
  u.searchParams.set('redirect_uri', redirectUri)
  u.searchParams.set('state', state)
  return u.toString()
}

export function installUrl(state: string): string {
  const c = requireConfig()
  return `https://github.com/apps/${encodeURIComponent(c.slug)}/installations/new?state=${encodeURIComponent(state)}`
}

/** Tên bot của app trên GitHub (sự kiện do chính app gây ra → bỏ qua, chống vòng lặp). */
export function botLogin(): string | null {
  const slug = process.env.GITHUB_APP_SLUG
  return slug ? `${slug}[bot]` : null
}

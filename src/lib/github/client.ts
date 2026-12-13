import 'server-only'

// D47 + D59: gọi GitHub REST API bằng fetch (không thêm thư viện).
const API = 'https://api.github.com'
const TIMEOUT_MS = 10_000

export type GithubErrorReason =
  | 'BAD_TOKEN'
  | 'NO_ACCESS'
  | 'NOT_FOUND'
  | 'ISSUES_DISABLED'
  | 'RATE_LIMITED'
  | 'NETWORK'
  | 'NOT_INSTALLED'
  | 'UNKNOWN'

export class GithubError extends Error {
  constructor(
    public readonly reason: GithubErrorReason,
    public readonly httpStatus?: number,
  ) {
    super(`GitHub: ${reason}${httpStatus ? ` (${httpStatus})` : ''}`)
    this.name = 'GithubError'
  }
}

export async function gh<T>(token: string, method: string, path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(path.startsWith('https://') ? path : `${API}${path}`, {
      method,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'squash-bug-tracker',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    })
  } catch {
    throw new GithubError('NETWORK')
  }
  if (res.ok) return (res.status === 204 ? undefined : await res.json()) as T
  const s = res.status
  if (s === 401) throw new GithubError('BAD_TOKEN', s)
  if ((s === 403 || s === 429) && res.headers.get('x-ratelimit-remaining') === '0') throw new GithubError('RATE_LIMITED', s)
  if (s === 403) throw new GithubError('NO_ACCESS', s)
  if (s === 404) throw new GithubError('NOT_FOUND', s)
  if (s === 410) throw new GithubError('ISSUES_DISABLED', s)
  throw new GithubError('UNKNOWN', s)
}

type IssueResponse = { number: number; html_url: string }

export async function createGithubIssue(token: string, repo: string, input: { title: string; body: string }) {
  const r = await gh<IssueResponse>(token, 'POST', `/repos/${repo}/issues`, input)
  return { number: r.number, url: r.html_url }
}

export async function setGithubIssueState(token: string, repo: string, number: number, state: 'open' | 'closed') {
  await gh<IssueResponse>(token, 'PATCH', `/repos/${repo}/issues/${number}`, {
    state,
    ...(state === 'closed' ? { state_reason: 'completed' } : {}),
  })
}

type ContentResponse = { content: { path: string }; commit: { sha: string } }

/**
 * D63: ghi một file vào nhánh mặc định của repo (Contents API, cần quyền Contents: write).
 * Trả link ảnh gắn theo commit (blob/<sha>/…?raw=true) — GitHub ký link này khi hiển thị issue nên xem được cả ở repo private.
 */
export async function putRepoImage(token: string, repo: string, path: string, data: Buffer, message: string) {
  const r = await gh<ContentResponse>(token, 'PUT', `/repos/${repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}`, {
    message,
    content: data.toString('base64'),
  })
  const enc = r.content.path.split('/').map(encodeURIComponent).join('/')
  return `https://github.com/${repo}/blob/${r.commit.sha}/${enc}?raw=true`
}

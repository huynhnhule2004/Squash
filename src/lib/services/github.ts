import 'server-only'
import { Prisma } from '@/generated/prisma/client'
import { prisma } from '@/lib/db'
import { AppError } from '@/lib/errors'
import {
  getInstallation,
  githubAppConfig,
  installUrl,
  installationToken,
  listInstallationRepos,
  listUserInstallationRepoIds,
  listUserInstallations,
  oauthAuthorizeUrl,
  userTokenFromCode,
} from '@/lib/github/app'
import { buildGithubIssueBody, githubIssueTitle } from '@/lib/github/body'
import { GithubError, createGithubIssue, setGithubIssueState } from '@/lib/github/client'
import { signToken, verifyToken } from '@/lib/github/signing'
import { requireMember, requireOwner, type Actor } from '@/lib/permissions'
import type { GithubRepoInput } from '@/lib/validators/github'
import en from '../../../messages/en.json'
import vi from '../../../messages/vi.json'
import { fieldsOf } from './fields'
export { githubInfo } from './github-info'
import { listPeople } from './members'
import { statusesOf } from './statuses'

// D47 + D59: tích hợp GitHub Issues qua GitHub App. Không lưu token nào: mỗi lần gọi xin token bản cài (hạn 1 giờ).

export const GITHUB_ACTIVITY = {
  LINKED: 'GITHUB_LINKED',
  SYNC_FAILED: 'GITHUB_SYNC_FAILED',
} as const

type Conn = { repo: string; installationId: string; repoId: string | null }

function githubAppError(e: unknown): AppError {
  const reason = e instanceof GithubError ? e.reason : 'UNKNOWN'
  return new AppError('GITHUB_FAILED', `github.errors.${reason}`, undefined, undefined, { reason })
}

function secret(): string {
  const s = process.env.AUTH_SECRET
  if (!s) throw new Error('AUTH_SECRET missing')
  return `github-app:${s}`
}

async function connectionOf(projectId: string): Promise<Conn | null> {
  const p = await prisma.project.findUnique({
    where: { id: projectId },
    select: { githubRepo: true, githubInstallationId: true, githubRepoId: true },
  })
  if (!p?.githubRepo || !p.githubInstallationId) return null
  return { repo: p.githubRepo, installationId: p.githubInstallationId, repoId: p.githubRepoId }
}

/** Cài đặt GitHub (chỉ Owner). `allowed` = id bản cài lấy từ cookie đã ký sau bước xác minh trên GitHub. */
export async function getGithubSettings(actor: Actor, key: string, allowedCookie?: string | null) {
  const { project } = await requireOwner(actor, key)
  const p = await prisma.project.findUniqueOrThrow({
    where: { id: project.id },
    select: { githubRepo: true, githubInstallationId: true, githubAccount: true },
  })
  const allowed = allowedInstallations(actor, allowedCookie, project.key)
  return {
    configured: githubAppConfig() !== null,
    connected: !!(p.githubRepo && p.githubInstallationId),
    repo: p.githubRepo,
    account: p.githubAccount,
    installationId: p.githubInstallationId,
    // vừa cài / xác minh xong trên GitHub → có thể chọn repo của các bản cài này
    pending: allowed,
  }
}

// ── Kết nối: Owner → GitHub (cài app hoặc xác minh) → callback → chọn repo ──

type StatePayload = { k: string; u: string }
/** bản cài + id các repo người dùng GitHub thật sự có quyền trong bản cài đó */
type AllowedPayload = { k: string; u: string; i: { id: string; account: string; r: string[] }[] }
const STATE = 'gh-state'
const ALLOWED = 'gh-allowed'
export const GITHUB_ALLOWED_COOKIE = 'sq_gh_allowed'

/** Link sang GitHub: `mode=install` cài app vào tài khoản / repo mới; `mode=pick` chỉ xác minh để dùng bản cài có sẵn. */
export async function githubConnectUrl(actor: Actor, key: string, mode: 'install' | 'pick', redirectUri: string) {
  const { project } = await requireOwner(actor, key, { write: true })
  if (!githubAppConfig()) throw new AppError('GITHUB_NOT_CONFIGURED', 'github.errors.NOT_CONFIGURED')
  const state = signToken<StatePayload>(secret(), { k: project.key, u: actor.id }, 15 * 60, Date.now(), STATE)
  return mode === 'install' ? installUrl(state) : oauthAuthorizeUrl(state, redirectUri)
}

/**
 * Callback từ GitHub (sau khi cài app hoặc cấp quyền OAuth). Kiểm `state` (đúng người, đúng dự án, còn hạn),
 * đổi `code` lấy token người dùng → lấy các bản cài người này truy cập được. Không tin `installation_id` trên URL:
 * chỉ nhận nếu nằm trong danh sách GitHub trả về cho chính người dùng.
 * Trả key dự án + cookie đã ký (10 phút) chứa các bản cài được phép chọn repo.
 */
export async function githubCallback(actor: Actor, input: { state: string | null; code: string | null }) {
  const st = verifyToken<StatePayload>(secret(), input.state, Date.now(), STATE)
  if (!st || st.u !== actor.id) throw new AppError('VALIDATION', 'github.errors.badState')
  const { project } = await requireOwner(actor, st.k, { write: true })
  if (!input.code) throw new AppError('VALIDATION', 'github.errors.badState')
  let allowed: AllowedPayload['i']
  try {
    const userToken = await userTokenFromCode(input.code)
    const installs = (await listUserInstallations(userToken)).slice(0, 10)
    allowed = []
    for (const x of installs) {
      allowed.push({ id: x.id, account: x.account, r: await listUserInstallationRepoIds(userToken, x.id) })
    }
  } catch (e) {
    throw githubAppError(e)
  }
  const cookie = signToken<AllowedPayload>(secret(), { k: project.key, u: actor.id, i: allowed }, 10 * 60, Date.now(), ALLOWED)
  return { key: project.key, cookie, count: allowed.length }
}

/** Key dự án trong `state` (chỉ khi chữ ký đúng) — để callback lỗi vẫn quay về đúng trang cài đặt. */
export function githubStateProjectKey(state: string | null): string | null {
  return verifyToken<StatePayload>(secret(), state, Date.now(), STATE)?.k ?? null
}

function readAllowed(actor: Actor, key: string, cookie: string | null | undefined): AllowedPayload['i'] {
  const a = verifyToken<AllowedPayload>(secret(), cookie, Date.now(), ALLOWED)
  if (!a || a.k !== key || a.u !== actor.id || !Array.isArray(a.i)) return []
  return a.i.filter((x) => x && typeof x.id === 'string' && Array.isArray(x.r))
}

function allowedInstallations(actor: Actor, cookie: string | null | undefined, key: string): { id: string; account: string }[] {
  return readAllowed(actor, key, cookie).map(({ id, account }) => ({ id, account }))
}

/**
 * Repo id người dùng được chọn trong bản cài: chỉ những repo GitHub xác nhận người dùng có quyền (cookie ký sau OAuth).
 * Không có xác minh → chỉ còn đúng repo đang nối (đổi repo phải xác minh lại với GitHub).
 */
function allowedRepoIds(
  actor: Actor,
  key: string,
  cookie: string | null | undefined,
  installationId: string,
  current: { installationId: string | null; repoId: string | null },
): Set<string> {
  const inst = readAllowed(actor, key, cookie).find((x) => x.id === installationId)
  if (inst) return new Set(inst.r)
  if (current.installationId === installationId && current.repoId) return new Set([current.repoId])
  throw new AppError('FORBIDDEN', 'github.errors.verifyAgain')
}

/** Repo của một bản cài (để chọn) — chỉ repo người dùng GitHub có quyền (đã xác minh) hoặc repo đang nối. */
export async function listGithubRepos(actor: Actor, key: string, installationId: string, cookie?: string | null) {
  const { project } = await requireOwner(actor, key)
  if (!githubAppConfig()) throw new AppError('GITHUB_NOT_CONFIGURED', 'github.errors.NOT_CONFIGURED')
  const p = await prisma.project.findUniqueOrThrow({ where: { id: project.id }, select: { githubInstallationId: true, githubRepoId: true } })
  const ids = allowedRepoIds(actor, project.key, cookie, installationId, { installationId: p.githubInstallationId, repoId: p.githubRepoId })
  try {
    const repos = await listInstallationRepos(installationId)
    return repos
      .filter((r) => ids.has(r.id))
      .map((r) => ({ id: r.id, fullName: r.fullName, private: r.private, hasIssues: r.hasIssues }))
  } catch (e) {
    throw githubAppError(e)
  }
}

/** Chọn repo: repo phải thuộc bản cài (hỏi lại GitHub), người dùng GitHub có quyền với nó, và bật Issues. */
export async function connectGithubRepo(actor: Actor, key: string, input: GithubRepoInput, cookie?: string | null) {
  const { project } = await requireOwner(actor, key, { write: true })
  if (!githubAppConfig()) throw new AppError('GITHUB_NOT_CONFIGURED', 'github.errors.NOT_CONFIGURED')
  const p = await prisma.project.findUniqueOrThrow({ where: { id: project.id }, select: { githubInstallationId: true, githubRepoId: true } })
  const ids = allowedRepoIds(actor, project.key, cookie, input.installationId, { installationId: p.githubInstallationId, repoId: p.githubRepoId })
  if (!ids.has(input.repoId)) throw new AppError('FORBIDDEN', 'github.errors.verifyAgain')
  let repo, inst
  try {
    const repos = await listInstallationRepos(input.installationId)
    repo = repos.find((r) => r.id === input.repoId)
    inst = await getInstallation(input.installationId)
  } catch (e) {
    throw githubAppError(e)
  }
  if (!repo) throw githubAppError(new GithubError('NOT_FOUND'))
  if (!repo.hasIssues) throw githubAppError(new GithubError('ISSUES_DISABLED'))
  await prisma.project.update({
    where: { id: project.id },
    data: { githubInstallationId: input.installationId, githubAccount: inst.account, githubRepo: repo.fullName, githubRepoId: repo.id },
  })
  return { repo: repo.fullName }
}

export async function disconnectGithub(actor: Actor, key: string) {
  const { project } = await requireOwner(actor, key, { write: true })
  await prisma.project.update({
    where: { id: project.id },
    data: { githubRepo: null, githubRepoId: null, githubInstallationId: null, githubAccount: null },
  })
}

function squashBaseUrl(): string | null {
  const u = process.env.AUTH_URL
  return u ? u.replace(/\/+$/, '') : null
}

/**
 * Tạo issue GitHub cho bug (nút ở trang chi tiết, hoặc ngay sau khi log bug).
 * Không phải thành viên → 404; dự án chưa nối → 409; bug đã có issue → 409; GitHub lỗi → 502.
 */
export async function createIssueOnGithub(actor: Actor, key: string, number: number, locale = 'vi') {
  const { project } = await requireMember(actor, key, { write: true })
  const issue = await prisma.issue.findUnique({ where: { projectId_number: { projectId: project.id, number } } })
  if (!issue || issue.deletedAt) throw AppError.notFound()
  if (issue.githubIssueNumber) throw new AppError('GITHUB_ALREADY_LINKED', 'github.errors.ALREADY_LINKED')
  const conn = await connectionOf(project.id)
  if (!conn) throw new AppError('GITHUB_NOT_CONNECTED', 'github.errors.NOT_CONNECTED')

  const [fields, statuses, people, reporter] = await Promise.all([
    fieldsOf(project.id),
    statusesOf(project.id),
    listPeople(project.id),
    prisma.user.findUnique({ where: { id: issue.reporterId }, select: { name: true } }),
  ])
  const names = new Map(people.map((p) => [p.id, p.name]))
  const attachments = await prisma.attachment.findMany({ where: { issueId: issue.id }, select: { id: true, fileName: true } })
  const files = new Map(attachments.map((a) => [a.id, a.fileName]))
  const m = (locale === 'en' ? en : vi).github.body
  const code = `${project.key}-${issue.number}`
  const base = squashBaseUrl()
  const body = buildGithubIssueBody({
    code,
    title: issue.title,
    status: statuses.find((s) => s.id === issue.statusId)?.name,
    assignee: issue.assigneeId ? names.get(issue.assigneeId) : null,
    reporter: reporter?.name,
    fields,
    values: (issue.values ?? {}) as Record<string, unknown>,
    // IMAGES: chỉ tên file — "url" ở đây là chuỗi hiển thị (formatText của registry dùng .url)
    ctx: {
      memberName: (id) => names.get(id),
      attachment: (id) => (files.has(id) ? { fileName: files.get(id)!, url: files.get(id)! } : undefined),
      locale,
    },
    squashUrl: base ? `${base}/p/${project.key}/${issue.number}` : null,
    labels: m,
  })

  let created: { number: number; url: string }
  let token: string
  try {
    token = await installationToken(conn.installationId, conn.repoId)
    created = await createGithubIssue(token, conn.repo, { title: githubIssueTitle(code, issue.title), body })
  } catch (e) {
    throw githubAppError(e)
  }
  // Trường hợp hai request song song: chỉ ghi nếu bug vẫn chưa có issue
  const r = await prisma.issue.updateMany({
    where: { id: issue.id, githubIssueNumber: null },
    data: { githubIssueNumber: created.number, githubIssueUrl: created.url, githubRepoId: conn.repoId },
  })
  if (r.count === 1) {
    await prisma.activity.create({
      data: {
        issueId: issue.id,
        actorId: actor.id,
        type: GITHUB_ACTIVITY.LINKED,
        data: { number: created.number, url: created.url, repo: conn.repo },
      },
    })
  }
  // Bug đang ở trạng thái DONE → đóng luôn issue vừa tạo cho khớp
  if (statuses.find((s) => s.id === issue.statusId)?.category === 'DONE') {
    await setGithubIssueState(token, conn.repo, created.number, 'closed').catch(() => undefined)
  }
  return { number: created.number, url: created.url }
}

type StatusChange = {
  issueId: string
  githubIssueNumber: number | null
  githubRepoId?: string | null
  githubIssueUrl?: string | null
  fromStatusId: string
  toStatusId: string
}

/** Issue của bug có thuộc repo đang nối không: so id repo; bug thời D47 chưa có id → so URL. */
function sameRepo(c: Pick<StatusChange, 'githubRepoId' | 'githubIssueUrl'>, conn: Conn): boolean {
  if (c.githubRepoId) return !!conn.repoId && c.githubRepoId === conn.repoId
  const prefix = `https://github.com/${conn.repo}/issues/`.toLowerCase()
  return !!c.githubIssueUrl && c.githubIssueUrl.toLowerCase().startsWith(prefix)
}

/**
 * Đồng bộ một chiều trạng thái → GitHub (D47): sang nhóm DONE → close, rời DONE → reopen.
 * Lỗi không chặn việc đổi trạng thái: ghi Activity GITHUB_SYNC_FAILED + log.
 */
export async function syncGithubStatus(actor: Actor, projectId: string, changes: StatusChange[]) {
  const linked = changes.filter((c) => c.githubIssueNumber && c.fromStatusId !== c.toStatusId)
  if (!linked.length) return
  const statuses = await statusesOf(projectId)
  const done = new Set(statuses.filter((s) => s.category === 'DONE').map((s) => s.id))
  const todo = linked
    .map((c) => {
      const wasDone = done.has(c.fromStatusId)
      const isDone = done.has(c.toStatusId)
      return wasDone === isDone ? null : { ...c, state: isDone ? ('closed' as const) : ('open' as const) }
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
  if (!todo.length) return
  const conn = await connectionOf(projectId)
  const failed: { issueId: string; reason: string; state: string }[] = []
  for (const c of todo) {
    // issue thuộc repo khác repo đang nối (Owner đã đổi repo / bug D47 cũ của repo khác) → không đụng
    if (!conn || !sameRepo(c, conn)) {
      failed.push({ issueId: c.issueId, reason: 'NOT_CONNECTED', state: c.state })
      continue
    }
    try {
      const token = await installationToken(conn.installationId, conn.repoId)
      await setGithubIssueState(token, conn.repo, c.githubIssueNumber!, c.state)
    } catch (e) {
      const reason = e instanceof GithubError ? e.reason : 'UNKNOWN'
      console.error(`[github] sync issue #${c.githubIssueNumber} → ${c.state} failed: ${reason}`)
      failed.push({ issueId: c.issueId, reason, state: c.state })
    }
  }
  if (failed.length) {
    await prisma.activity.createMany({
      data: failed.map((f) => ({
        issueId: f.issueId,
        actorId: actor.id,
        type: GITHUB_ACTIVITY.SYNC_FAILED,
        data: { reason: f.reason, state: f.state } as Prisma.InputJsonValue,
      })),
    })
  }
}

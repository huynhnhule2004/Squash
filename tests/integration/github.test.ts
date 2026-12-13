import { createHmac, generateKeyPairSync } from 'node:crypto'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '@/lib/db'
import { signToken } from '@/lib/github/signing'
import * as github from '@/lib/services/github'
import { handleGithubWebhook } from '@/lib/services/github-webhook'
import { uploadAttachment } from '@/lib/services/attachments'
import * as issues from '@/lib/services/issues'
import { addMember, makeProject, makeUser, resetDb } from './helpers'

// D47 + D59 — giả lập GitHub (REST + OAuth + GitHub App) bằng cách thay fetch; ghi lại mọi request để kiểm.
type Call = { method: string; url: string; body?: Record<string, unknown>; auth?: string }
let calls: Call[] = []
let failNext: number | null = null
let contentsStatus = 201 // D63: mã trả về khi ghi ảnh vào repo
let nextIssue = 100
/** bản cài mà user OAuth truy cập được (GET /user/installations) */
let userInstalls: { id: number; app_id: number; account: { login: string; type: string } }[] = []
/** repo trong bản cài mà user OAuth thật sự có quyền (GET /user/installations/:id/repositories) */
let userRepoIds: number[] = []
const INSTALL = '777'
const REPOS = [
  { id: 1001, full_name: 'acme/web', private: true, has_issues: true },
  { id: 1002, full_name: 'acme/docs', private: false, has_issues: false },
  { id: 1003, full_name: 'acme/secret', private: true, has_issues: true },
]

function mockGithub() {
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET'
    const body = init.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ method, url, body, auth: (init.headers as Record<string, string>)?.Authorization })
    if (failNext) {
      const s = failNext
      failNext = null
      return new Response('{}', { status: s })
    }
    if (url === 'https://github.com/login/oauth/access_token') {
      return body?.code === 'good' ? Response.json({ access_token: 'ghu_user' }) : Response.json({ error: 'bad_verification_code' })
    }
    if (/\/user\/installations\/\d+\/repositories/.test(url)) {
      const repos = REPOS.filter((r) => userRepoIds.includes(r.id)).map((r) => ({ id: r.id }))
      return Response.json({ total_count: repos.length, repositories: repos })
    }
    if (url.includes('/user/installations')) return Response.json({ installations: userInstalls })
    const tok = /\/app\/installations\/(\d+)\/access_tokens$/.exec(url)
    if (tok && method === 'POST') {
      if (tok[1] !== INSTALL) return new Response('{}', { status: 404 })
      return Response.json({ token: `ghs_inst_${tok[1]}`, expires_at: new Date(Date.now() + 3600_000).toISOString() }, { status: 201 })
    }
    if (/\/app\/installations\/\d+$/.test(url)) return Response.json({ id: Number(INSTALL), account: { login: 'acme', type: 'Organization' } })
    if (url.includes('/installation/repositories')) return Response.json({ total_count: REPOS.length, repositories: REPOS })
    const put = /\/repos\/acme\/web\/contents\/(.+)$/.exec(url)
    if (put && method === 'PUT') {
      if (contentsStatus !== 201) return new Response('{}', { status: contentsStatus })
      return Response.json({ content: { path: decodeURIComponent(put[1]) }, commit: { sha: 'c0ffee' } }, { status: 201 })
    }
    if (method === 'POST' && url.endsWith('/repos/acme/web/issues')) {
      const n = nextIssue++
      return Response.json({ number: n, html_url: `https://github.com/acme/web/issues/${n}` }, { status: 201 })
    }
    if (method === 'PATCH') {
      const n = Number(url.split('/').pop())
      return Response.json({ number: n, html_url: `https://github.com/acme/web/issues/${n}` })
    }
    return new Response('{}', { status: 500 })
  })
}

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const PEM = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
const WH = 'w'.repeat(32)
const APP_ENV = {
  GITHUB_APP_ID: '42',
  GITHUB_APP_SLUG: 'squash-test',
  GITHUB_APP_CLIENT_ID: 'Iv1.test',
  GITHUB_APP_CLIENT_SECRET: 'secret',
  GITHUB_APP_WEBHOOK_SECRET: WH,
  GITHUB_APP_PRIVATE_KEY: PEM,
}

beforeEach(async () => {
  await resetDb()
  Object.assign(process.env, APP_ENV)
  delete process.env.GITHUB_APP_PRIVATE_KEY_PATH
  calls = []
  failNext = null
  contentsStatus = 201
  nextIssue = 100
  userInstalls = [{ id: Number(INSTALL), app_id: 42, account: { login: 'acme', type: 'Organization' } }]
  userRepoIds = [1001, 1002]
  mockGithub()
})
afterEach(() => vi.unstubAllGlobals())
afterAll(() => prisma.$disconnect())

async function setup() {
  const owner = await makeUser({ name: 'Owner' })
  const project = await makeProject(owner, { key: 'OVF', template: 'blank' })
  return { owner, project }
}

/** Đi trọn luồng: link sang GitHub → callback (code tốt) → cookie → chọn repo acme/web. */
async function connect(owner: { id: string }) {
  const url = await github.githubConnectUrl(owner, 'OVF', 'install', 'http://localhost:3000/api/github/callback')
  const state = new URL(url).searchParams.get('state')
  const cb = await github.githubCallback(owner, { state, code: 'good' })
  await github.connectGithubRepo(owner, 'OVF', { installationId: INSTALL, repoId: '1001' }, cb.cookie)
  return cb.cookie
}

describe('kết nối GitHub App (D59)', () => {
  it('Owner: link cài app → callback xác minh → liệt kê repo → chọn repo; không lưu token nào', async () => {
    const { owner, project } = await setup()
    const url = await github.githubConnectUrl(owner, 'OVF', 'install', 'http://x/cb')
    expect(url).toMatch(/^https:\/\/github\.com\/apps\/squash-test\/installations\/new\?state=/)
    const pick = await github.githubConnectUrl(owner, 'OVF', 'pick', 'http://x/cb')
    expect(pick).toMatch(/^https:\/\/github\.com\/login\/oauth\/authorize\?client_id=Iv1\.test/)
    const state = new URL(url).searchParams.get('state')
    const cb = await github.githubCallback(owner, { state, code: 'good' })
    expect(cb).toMatchObject({ key: 'OVF', count: 1 })
    const s0 = await github.getGithubSettings(owner, 'OVF', cb.cookie)
    expect(s0).toMatchObject({ configured: true, connected: false, pending: [{ id: INSTALL, account: 'acme' }] })
    const repos = await github.listGithubRepos(owner, 'OVF', INSTALL, cb.cookie)
    // acme/secret thuộc bản cài nhưng user không có quyền → không hiện
    expect(repos.map((r) => r.fullName)).toEqual(['acme/docs', 'acme/web'])
    await expect(
      github.connectGithubRepo(owner, 'OVF', { installationId: INSTALL, repoId: '1002' }, cb.cookie),
    ).rejects.toMatchObject({ details: { reason: 'ISSUES_DISABLED' } })
    expect(await github.connectGithubRepo(owner, 'OVF', { installationId: INSTALL, repoId: '1001' }, cb.cookie)).toEqual({
      repo: 'acme/web',
    })
    const row = await prisma.project.findUniqueOrThrow({ where: { id: project.id } })
    expect(row).toMatchObject({ githubInstallationId: INSTALL, githubRepoId: '1001', githubRepo: 'acme/web', githubAccount: 'acme' })
    const s = await github.getGithubSettings(owner, 'OVF')
    expect(s).toMatchObject({ connected: true, repo: 'acme/web', account: 'acme' })
    expect(JSON.stringify(s)).not.toMatch(/ghs_|ghu_/)
    // chưa xác minh lại → chỉ thấy đúng repo đang nối; đổi sang repo khác phải xác minh lại
    expect((await github.listGithubRepos(owner, 'OVF', INSTALL, null)).map((r) => r.fullName)).toEqual(['acme/web'])
    await expect(
      github.connectGithubRepo(owner, 'OVF', { installationId: INSTALL, repoId: '1002' }, null),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    // token bản cài xin riêng cho repo đang nối
    const bug = await issues.createIssue(owner, 'OVF', { title: 'X', values: {} })
    calls = []
    await github.createIssueOnGithub(owner, 'OVF', bug.number)
    expect(calls.find((c) => c.url.includes('access_tokens'))?.body).toEqual({ repository_ids: [1001] })
  })

  it('không tin installation_id lạ: bản cài không thuộc user / cookie giả / cookie của dự án khác → FORBIDDEN', async () => {
    const { owner } = await setup()
    await makeProject(owner, { key: 'OTH', template: 'blank' })
    await expect(github.listGithubRepos(owner, 'OVF', '999', null)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    const url = await github.githubConnectUrl(owner, 'OTH', 'install', 'http://x/cb')
    const cb = await github.githubCallback(owner, { state: new URL(url).searchParams.get('state'), code: 'good' })
    await expect(github.listGithubRepos(owner, 'OVF', INSTALL, cb.cookie)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    const fake = signToken('wrong-secret', { k: 'OVF', u: owner.id, i: [{ id: INSTALL, account: 'acme', r: ['1001'] }] }, 600, Date.now(), 'gh-allowed')
    await expect(
      github.connectGithubRepo(owner, 'OVF', { installationId: INSTALL, repoId: '1001' }, fake),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    // user không truy cập được bản cài nào → cookie rỗng
    userInstalls = []
    const url2 = await github.githubConnectUrl(owner, 'OVF', 'pick', 'http://x/cb')
    const cb2 = await github.githubCallback(owner, { state: new URL(url2).searchParams.get('state'), code: 'good' })
    expect(cb2.count).toBe(0)
    await expect(github.listGithubRepos(owner, 'OVF', INSTALL, cb2.cookie)).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('repo private trong bản cài mà user GitHub không có quyền → không liệt kê, chọn → FORBIDDEN', async () => {
    const { owner, project } = await setup()
    const url = await github.githubConnectUrl(owner, 'OVF', 'pick', 'http://x/cb')
    const cb = await github.githubCallback(owner, { state: new URL(url).searchParams.get('state'), code: 'good' })
    const repos = await github.listGithubRepos(owner, 'OVF', INSTALL, cb.cookie)
    expect(repos.map((r) => r.fullName)).not.toContain('acme/secret')
    await expect(
      github.connectGithubRepo(owner, 'OVF', { installationId: INSTALL, repoId: '1003' }, cb.cookie),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect((await prisma.project.findUniqueOrThrow({ where: { id: project.id } })).githubRepoId).toBeNull()
  })

  it('state dùng làm cookie (và ngược lại) → không được chấp nhận', async () => {
    const { owner } = await setup()
    const url = await github.githubConnectUrl(owner, 'OVF', 'install', 'http://x/cb')
    const state = new URL(url).searchParams.get('state')!
    await expect(github.listGithubRepos(owner, 'OVF', INSTALL, state)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect((await github.getGithubSettings(owner, 'OVF', state)).pending).toEqual([])
    const cb = await github.githubCallback(owner, { state, code: 'good' })
    await expect(github.githubCallback(owner, { state: cb.cookie, code: 'good' })).rejects.toMatchObject({ code: 'VALIDATION' })
  })

  it('state sai / của người khác / code sai → lỗi, không lưu gì', async () => {
    const { owner, project } = await setup()
    const other = await makeUser()
    await addMember(project, other, 'OWNER')
    const url = await github.githubConnectUrl(owner, 'OVF', 'install', 'http://x/cb')
    const state = new URL(url).searchParams.get('state')
    await expect(github.githubCallback(owner, { state: 'garbage', code: 'good' })).rejects.toMatchObject({ code: 'VALIDATION' })
    await expect(github.githubCallback(other, { state, code: 'good' })).rejects.toMatchObject({ code: 'VALIDATION' })
    await expect(github.githubCallback(owner, { state, code: 'bad' })).rejects.toMatchObject({ code: 'GITHUB_FAILED' })
    const row = await prisma.project.findUniqueOrThrow({ where: { id: project.id } })
    expect(row.githubInstallationId).toBeNull()
  })

  it('thiếu cấu hình app → GITHUB_NOT_CONFIGURED; cài đặt báo configured=false', async () => {
    const { owner } = await setup()
    delete process.env.GITHUB_APP_PRIVATE_KEY
    delete process.env.GITHUB_APP_PRIVATE_KEY_PATH // .env máy dev có thể đặt sẵn
    await expect(github.githubConnectUrl(owner, 'OVF', 'install', 'http://x/cb')).rejects.toMatchObject({ code: 'GITHUB_NOT_CONFIGURED' })
    expect((await github.getGithubSettings(owner, 'OVF')).configured).toBe(false)
  })

  it('Member → FORBIDDEN; người ngoài → NOT_FOUND (cài đặt, link kết nối, chọn repo, tạo issue)', async () => {
    const { owner, project } = await setup()
    const member = await makeUser()
    const stranger = await makeUser()
    await addMember(project, member)
    const cookie = await connect(owner)
    await expect(github.getGithubSettings(member, 'OVF')).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(github.githubConnectUrl(member, 'OVF', 'install', 'http://x')).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(
      github.connectGithubRepo(member, 'OVF', { installationId: INSTALL, repoId: '1001' }, cookie),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(github.getGithubSettings(stranger, 'OVF')).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(github.listGithubRepos(stranger, 'OVF', INSTALL, cookie)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    const bug = await issues.createIssue(owner, 'OVF', { title: 'Bug', values: {} })
    await expect(github.createIssueOnGithub(stranger, 'OVF', bug.number)).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('gỡ kết nối xoá bản cài + repo', async () => {
    const { owner, project } = await setup()
    await connect(owner)
    await github.disconnectGithub(owner, 'OVF')
    const row = await prisma.project.findUniqueOrThrow({ where: { id: project.id } })
    expect([row.githubRepo, row.githubRepoId, row.githubInstallationId, row.githubAccount]).toEqual([null, null, null, null])
  })
})

describe('tạo issue + đồng bộ trạng thái', () => {
  async function connected() {
    const s = await setup()
    await connect(s.owner)
    calls = []
    return s
  }

  it('Member tạo issue: tiêu đề có mã bug, lưu link, Activity GITHUB_LINKED; lần 2 → ALREADY_LINKED', async () => {
    const { owner, project } = await connected()
    const member = await makeUser()
    await addMember(project, member)
    const bug = await issues.createIssue(member, 'OVF', { title: 'Tràn chữ', values: {} })
    const r = await github.createIssueOnGithub(member, 'OVF', bug.number)
    expect(r).toEqual({ number: 100, url: 'https://github.com/acme/web/issues/100', imagesSkipped: 0 })
    const post = calls.find((c) => c.method === 'POST' && c.url.endsWith('/issues'))!
    expect(post).toMatchObject({ body: { title: '[OVF-1] Tràn chữ' }, auth: `Bearer ghs_inst_${INSTALL}` })
    const row = await prisma.issue.findUniqueOrThrow({ where: { id: bug.id }, include: { activities: true } })
    expect(row.githubIssueNumber).toBe(100)
    expect(row.githubRepoId).toBe('1001')
    expect(row.activities.map((a) => a.type)).toContain('GITHUB_LINKED')
    await expect(github.createIssueOnGithub(owner, 'OVF', bug.number)).rejects.toMatchObject({ code: 'GITHUB_ALREADY_LINKED' })
    const detail = await issues.getIssue(member, 'OVF', bug.number)
    expect(detail.github).toEqual({ connected: true, repo: 'acme/web' })
    expect(detail.issue.githubIssueUrl).toBe('https://github.com/acme/web/issues/100')
  })

  const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  )
  async function bugWithImages(owner: { id: string }, project: { id: string }) {
    await prisma.templateField.create({ data: { projectId: project.id, key: 'shots', label: 'Shots', type: 'IMAGES', order: 1 } })
    const a = await uploadAttachment(owner, { projectKey: 'OVF', fieldKey: 'shots', fileName: 'Ảnh lỗi (1).png', data: PNG })
    const b = await uploadAttachment(owner, { projectKey: 'OVF', fieldKey: 'shots', fileName: 'b.png', data: PNG })
    return { bug: await issues.createIssue(owner, 'OVF', { title: 'Có ảnh', values: { shots: [a.id, b.id] } }), a, b }
  }

  it('D63: ảnh trong trường IMAGES được ghi vào .squash/<mã>/ trong repo và chèn vào issue', async () => {
    const { owner, project } = await connected()
    const { bug, a } = await bugWithImages(owner, project)
    const r = await github.createIssueOnGithub(owner, 'OVF', bug.number)
    expect(r.imagesSkipped).toBe(0)
    const puts = calls.filter((c) => c.method === 'PUT')
    expect(puts).toHaveLength(2)
    expect(puts[0].url).toMatch(new RegExp(`/repos/acme/web/contents/\\.squash/OVF-1/${a.id}[a-z0-9]+-Anh-loi-1-\\.png$`))
    expect(puts[0].body?.content).toBe(PNG.toString('base64'))
    expect(puts[0].auth).toBe(`Bearer ghs_inst_${INSTALL}`)
    const body = String(calls.find((c) => c.method === 'POST' && c.url.endsWith('/issues'))!.body!.body)
    expect(body).toMatch(/!\[Ảnh lỗi 1 \.png\]\(https:\/\/github\.com\/acme\/web\/blob\/c0ffee\/\.squash\/OVF-1\/.+\?raw=true\)/)
    expect(body.match(/!\[/g)).toHaveLength(2)
  })

  it('D63: app thiếu quyền Contents → issue vẫn tạo, ảnh chỉ ghi tên file, báo số ảnh bỏ qua, dừng sau lỗi đầu', async () => {
    const { owner, project } = await connected()
    const { bug } = await bugWithImages(owner, project)
    contentsStatus = 403
    const r = await github.createIssueOnGithub(owner, 'OVF', bug.number)
    expect(r).toMatchObject({ number: 100, imagesSkipped: 2 })
    expect(calls.filter((c) => c.method === 'PUT')).toHaveLength(1)
    const body = String(calls.find((c) => c.method === 'POST' && c.url.endsWith('/issues'))!.body!.body)
    expect(body).toContain('Ảnh lỗi (1).png')
    expect(body).not.toContain('![')
  })

  it('dự án chưa nối → GITHUB_NOT_CONNECTED; GitHub lỗi → bug vẫn còn, không có link', async () => {
    const { owner } = await setup()
    const bug = await issues.createIssue(owner, 'OVF', { title: 'A', values: {} })
    await expect(github.createIssueOnGithub(owner, 'OVF', bug.number)).rejects.toMatchObject({ code: 'GITHUB_NOT_CONNECTED' })
    await connect(owner)
    failNext = 500
    await expect(github.createIssueOnGithub(owner, 'OVF', bug.number)).rejects.toMatchObject({ code: 'GITHUB_FAILED' })
    const row = await prisma.issue.findUniqueOrThrow({ where: { id: bug.id } })
    expect(row.githubIssueNumber).toBeNull()
    expect(row.deletedAt).toBeNull()
  })

  it('sang DONE → close; rời DONE → reopen; đổi trong cùng nhóm → không gọi; bulk cũng đồng bộ', async () => {
    const { owner, project } = await connected()
    const statuses = await prisma.status.findMany({ where: { projectId: project.id }, orderBy: { order: 'asc' } })
    const open = statuses.filter((s) => s.category !== 'DONE')
    const done = statuses.find((s) => s.category === 'DONE')!
    expect(open.length).toBeGreaterThanOrEqual(2)
    const bug = await issues.createIssue(owner, 'OVF', { title: 'A', values: {} })
    await github.createIssueOnGithub(owner, 'OVF', bug.number)
    calls = []

    await issues.updateIssue(owner, 'OVF', bug.number, { statusId: open[1].id })
    expect(calls).toHaveLength(0)
    await issues.updateIssue(owner, 'OVF', bug.number, { statusId: done.id })
    expect(calls.at(-1)).toMatchObject({ method: 'PATCH', body: { state: 'closed' } })
    expect(calls.filter((c) => c.url.includes('access_tokens'))).toHaveLength(0) // token bản cài được cache
    await issues.updateIssue(owner, 'OVF', bug.number, { statusId: open[0].id })
    expect(calls.at(-1)).toMatchObject({ method: 'PATCH', body: { state: 'open' } })

    calls = []
    await issues.bulkUpdate(owner, 'OVF', { numbers: [bug.number], statusId: done.id })
    const patches = calls.filter((c) => c.method === 'PATCH')
    expect(patches).toHaveLength(1)
    expect(patches[0].body).toMatchObject({ state: 'closed' })
  })

  it('GitHub lỗi khi đồng bộ → trạng thái vẫn đổi, ghi Activity GITHUB_SYNC_FAILED', async () => {
    const { owner, project } = await connected()
    const done = await prisma.status.findFirstOrThrow({ where: { projectId: project.id, category: 'DONE' } })
    const bug = await issues.createIssue(owner, 'OVF', { title: 'A', values: {} })
    await github.createIssueOnGithub(owner, 'OVF', bug.number)
    failNext = 403 // token bản cài đã cache → request kế tiếp là PATCH
    await issues.updateIssue(owner, 'OVF', bug.number, { statusId: done.id })
    const row = await prisma.issue.findUniqueOrThrow({ where: { id: bug.id }, include: { activities: true } })
    expect(row.statusId).toBe(done.id)
    const fail = row.activities.find((a) => a.type === 'GITHUB_SYNC_FAILED')
    expect(fail?.data).toMatchObject({ reason: 'NO_ACCESS', state: 'closed' })
  })

  it('bug không có issue GitHub → đổi trạng thái không gọi GitHub', async () => {
    const { owner, project } = await connected()
    const done = await prisma.status.findFirstOrThrow({ where: { projectId: project.id, category: 'DONE' } })
    const bug = await issues.createIssue(owner, 'OVF', { title: 'A', values: {} })
    await issues.updateIssue(owner, 'OVF', bug.number, { statusId: done.id })
    expect(calls).toHaveLength(0)
  })
})

describe('webhook GitHub → Squash (D59)', () => {
  let delivery = 0
  function hook(event: string, payload: unknown, opts: { secret?: string; id?: string } = {}) {
    const rawBody = JSON.stringify(payload)
    const signature = 'sha256=' + createHmac('sha256', opts.secret ?? WH).update(rawBody).digest('hex')
    return handleGithubWebhook({ event, deliveryId: opts.id ?? `d-${++delivery}`, signature, rawBody })
  }
  const repo = { id: 1001, full_name: 'acme/web' }
  const issuesEvt = (action: string, number: number, login = 'octocat') => ({
    action,
    issue: { number, html_url: `https://github.com/acme/web/issues/${number}`, state: action === 'closed' ? 'closed' : 'open' },
    repository: repo,
    sender: { login },
  })
  const commentEvt = (action: string, number: number, id: number, body: string, login = 'octocat') => ({
    action,
    issue: { number },
    comment: { id, body, html_url: `https://github.com/acme/web/issues/${number}#issuecomment-${id}`, user: { login }, created_at: '2026-12-12T10:00:00Z' },
    repository: repo,
    sender: { login },
  })

  async function linkedBug() {
    const s = await setup()
    await connect(s.owner)
    const bug = await issues.createIssue(s.owner, 'OVF', { title: 'Tràn chữ', values: {} })
    await github.createIssueOnGithub(s.owner, 'OVF', bug.number)
    const statuses = await prisma.status.findMany({ where: { projectId: s.project.id }, orderBy: { order: 'asc' } })
    return { ...s, bug, statuses }
  }

  it('sai chữ ký → 401, không đổi gì; thiếu cấu hình → 503; ping → pong', async () => {
    const { bug } = await linkedBug()
    expect(await hook('issues', issuesEvt('closed', 100), { secret: 'wrong' })).toMatchObject({ status: 401 })
    const row = await prisma.issue.findUniqueOrThrow({ where: { id: bug.id }, include: { status: true } })
    expect(row.status.category).not.toBe('DONE')
    expect(await hook('ping', { zen: 'hi' })).toEqual({ status: 200, result: 'pong' })
    delete process.env.GITHUB_APP_WEBHOOK_SECRET
    expect(await hook('ping', {})).toMatchObject({ status: 503 })
  })

  it('đóng issue → bug sang DONE đầu tiên (Activity từ GitHub); mở lại → trạng thái mặc định; không gọi ngược GitHub', async () => {
    const { owner, bug, statuses } = await linkedBug()
    calls = []
    expect(await hook('issues', issuesEvt('closed', 100))).toEqual({ status: 200, result: 'status:1' })
    const firstDone = statuses.find((s) => s.category === 'DONE')!
    let row = await prisma.issue.findUniqueOrThrow({ where: { id: bug.id } })
    expect(row.statusId).toBe(firstDone.id)
    expect(await hook('issues', issuesEvt('reopened', 100))).toEqual({ status: 200, result: 'status:1' })
    row = await prisma.issue.findUniqueOrThrow({ where: { id: bug.id } })
    expect(row.statusId).toBe(statuses.find((s) => s.isDefault)!.id)
    expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(0)
    const detail = await issues.getIssue(owner, 'OVF', bug.number)
    const ghActs = detail.activities.filter((a) => a.fromGithub)
    expect(ghActs.map((a) => a.type)).toEqual(['STATUS_CHANGED', 'STATUS_CHANGED'])
    expect(ghActs[0].actor.name).toBe('octocat')
    // reopen khi bug không ở DONE → không đổi
    expect(await hook('issues', issuesEvt('reopened', 100))).toEqual({ status: 200, result: 'status:0' })
  })

  it('sự kiện do chính app gây ra (bot) / repo khác / issue không liên kết → bỏ qua', async () => {
    const { bug } = await linkedBug()
    expect((await hook('issues', issuesEvt('closed', 100, 'squash-test[bot]'))).result).toBe('own-event')
    expect((await hook('issues', { ...issuesEvt('closed', 100), repository: { id: 9, full_name: 'evil/x' } })).result).toBe('status:0')
    expect((await hook('issues', issuesEvt('closed', 555))).result).toBe('status:0')
    expect((await hook('issues', issuesEvt('labeled', 100))).result).toBe('ignored')
    const row = await prisma.issue.findUniqueOrThrow({ where: { id: bug.id }, include: { status: true } })
    expect(row.status.category).not.toBe('DONE')
  })

  it('cùng delivery gửi 2 lần → lần 2 "duplicate", không đổi gì thêm', async () => {
    await linkedBug()
    expect((await hook('issue_comment', commentEvt('created', 100, 1, 'Đã xem'), { id: 'same' })).result).toBe('comment')
    expect(await hook('issue_comment', commentEvt('created', 100, 1, 'Đã xem'), { id: 'same' })).toEqual({ status: 200, result: 'duplicate' })
    expect(await prisma.comment.count()).toBe(1)
  })

  it('bình luận GitHub → bình luận bug "từ GitHub"; sửa / xoá trên GitHub đồng bộ; bình luận của bot bỏ qua; PR bỏ qua', async () => {
    const { owner, bug } = await linkedBug()
    expect((await hook('issue_comment', commentEvt('created', 100, 11, 'Repro được trên Safari'))).result).toBe('comment')
    let d = await issues.getIssue(owner, 'OVF', bug.number)
    expect(d.comments).toHaveLength(1)
    expect(d.comments[0]).toMatchObject({ body: 'Repro được trên Safari', author: null, github: { login: 'octocat' } })
    expect(d.comments[0].github?.url).toMatch(/^https:\/\/github\.com\/acme\/web\/issues\/100#issuecomment-11$/)
    // trùng comment id (gửi lại bằng delivery khác) → không nhân đôi
    expect((await hook('issue_comment', commentEvt('created', 100, 11, 'Repro được trên Safari'))).result).toBe('duplicate')
    await hook('issue_comment', commentEvt('edited', 100, 11, 'Repro được trên Safari 17'))
    d = await issues.getIssue(owner, 'OVF', bug.number)
    expect(d.comments[0].body).toBe('Repro được trên Safari 17')
    await hook('issue_comment', commentEvt('deleted', 100, 11, ''))
    d = await issues.getIssue(owner, 'OVF', bug.number)
    expect(d.comments).toHaveLength(0)
    expect((await hook('issue_comment', commentEvt('created', 100, 12, 'bot', 'squash-test[bot]'))).result).toBe('own-event')
    const pr = commentEvt('created', 100, 13, 'PR comment')
    expect((await hook('issue_comment', { ...pr, issue: { number: 100, pull_request: {} } })).result).toBe('ignored')
  })

  it('bình luận viết trong Squash không gửi lên GitHub', async () => {
    const { owner, bug } = await linkedBug()
    const { addComment } = await import('@/lib/services/comments')
    calls = []
    await addComment(owner, 'OVF', bug.number, 'Nội bộ thôi')
    expect(calls).toHaveLength(0)
  })

  it('payload sai dạng → 400 và delivery không bị đánh dấu (gửi lại được)', async () => {
    await linkedBug()
    expect(await hook('issues', { action: 'closed' }, { id: 'broken' })).toMatchObject({ status: 400 })
    expect(await prisma.githubDelivery.count({ where: { id: 'broken' } })).toBe(0)
  })

  it('repo đổi tên → cập nhật tên; gỡ app / bỏ repo khỏi bản cài / xoá repo → dự án hết kết nối', async () => {
    const { project } = await linkedBug()
    await hook('repository', { action: 'renamed', repository: { id: 1001, full_name: 'acme/website' } })
    expect((await prisma.project.findUniqueOrThrow({ where: { id: project.id } })).githubRepo).toBe('acme/website')
    await hook('installation_repositories', { action: 'removed', installation: { id: 777 }, repositories_removed: [{ id: 1001 }] })
    let row = await prisma.project.findUniqueOrThrow({ where: { id: project.id } })
    expect(row.githubInstallationId).toBeNull()
    await prisma.project.update({ where: { id: project.id }, data: { githubInstallationId: INSTALL, githubRepoId: '1001', githubRepo: 'acme/web' } })
    await hook('installation', { action: 'deleted', installation: { id: 777 } })
    row = await prisma.project.findUniqueOrThrow({ where: { id: project.id } })
    expect([row.githubRepo, row.githubInstallationId]).toEqual([null, null])
  })

  it('bug thời D47 (chưa có githubRepoId) khớp theo URL; tên repo có "_" không khớp nhầm repo khác', async () => {
    const { owner, project } = await setup()
    await connect(owner)
    await prisma.project.update({ where: { id: project.id }, data: { githubRepo: 'acme/my_web' } })
    const a = await issues.createIssue(owner, 'OVF', { title: 'A', values: {} })
    const b = await issues.createIssue(owner, 'OVF', { title: 'B', values: {} })
    await prisma.issue.update({ where: { id: a.id }, data: { githubIssueNumber: 7, githubIssueUrl: 'https://github.com/acme/my_web/issues/7' } })
    await prisma.issue.update({ where: { id: b.id }, data: { githubIssueNumber: 7, githubIssueUrl: 'https://github.com/acme/myXweb/issues/7' } })
    const r = await hook('issues', { ...issuesEvt('closed', 7), repository: { id: 1001, full_name: 'acme/my_web' } })
    expect(r.result).toBe('status:1')
    const rows = await prisma.issue.findMany({ where: { id: { in: [a.id, b.id] } }, include: { status: true } })
    expect(rows.find((x) => x.id === a.id)!.status.category).toBe('DONE')
    expect(rows.find((x) => x.id === b.id)!.status.category).not.toBe('DONE')
  })

  it('đổi trạng thái bug D47 của repo cũ → không đóng nhầm issue cùng số ở repo đang nối', async () => {
    const { owner, project } = await setup()
    await connect(owner)
    const done = await prisma.status.findFirstOrThrow({ where: { projectId: project.id, category: 'DONE' } })
    const bug = await issues.createIssue(owner, 'OVF', { title: 'Cũ', values: {} })
    await prisma.issue.update({ where: { id: bug.id }, data: { githubIssueNumber: 12, githubIssueUrl: 'https://github.com/acme/old/issues/12' } })
    calls = []
    await issues.updateIssue(owner, 'OVF', bug.number, { statusId: done.id })
    expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(0)
    // bug D47 cùng repo đang nối (theo URL) → vẫn đồng bộ
    const b2 = await issues.createIssue(owner, 'OVF', { title: 'Cùng repo', values: {} })
    await prisma.issue.update({ where: { id: b2.id }, data: { githubIssueNumber: 13, githubIssueUrl: 'https://github.com/ACME/web/issues/13' } })
    await issues.updateIssue(owner, 'OVF', b2.number, { statusId: done.id })
    expect(calls.filter((c) => c.method === 'PATCH').map((c) => c.url)).toEqual([expect.stringMatching(/\/repos\/acme\/web\/issues\/13$/)])
  })

  it('dự án lưu trữ → webhook không đổi bug', async () => {
    const { project, bug } = await linkedBug()
    await prisma.project.update({ where: { id: project.id }, data: { archivedAt: new Date() } })
    expect((await hook('issues', issuesEvt('closed', 100))).result).toBe('status:0')
    expect((await hook('issue_comment', commentEvt('created', 100, 21, 'x'))).result).toBe('no-issue')
    const row = await prisma.issue.findUniqueOrThrow({ where: { id: bug.id }, include: { status: true } })
    expect(row.status.category).not.toBe('DONE')
  })
})

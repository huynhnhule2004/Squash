#!/usr/bin/env node
// Smoke test sau deploy (skill release) — chỉ dùng HTTP, không cần trình duyệt.
//   node scripts/smoke.mjs https://squash.congty.vn
//   SMOKE_EMAIL=... SMOKE_PASSWORD=... node scripts/smoke.mjs https://squash.congty.vn
// Không có SMOKE_*: chỉ kiểm phần công khai. Có: tạo dự án tạm (key SMxxxx), log 1 bug có ảnh, xem ảnh, tìm, export,
// kiểm người chưa đăng nhập không đọc được ảnh, rồi lưu trữ dự án tạm.
const BASE = (process.argv[2] || 'http://localhost:8088').replace(/\/$/, '')
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
let failed = 0
const ok = (name, cond, extra = '') => {
  console.log(`${cond ? '✓' : '✗'} ${name}${extra ? ` — ${extra}` : ''}`)
  if (!cond) failed++
}

function client() {
  const jar = new Map()
  const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ')
  const req = async (path, init = {}) => {
    const r = await fetch(BASE + path, { redirect: 'manual', ...init, headers: { cookie: cookie(), ...(init.headers || {}) } })
    for (const c of r.headers.getSetCookie?.() ?? []) {
      const [kv] = c.split(';')
      const i = kv.indexOf('=')
      jar.set(kv.slice(0, i), kv.slice(i + 1))
    }
    return r
  }
  return { req, jar }
}

/** Đăng nhập bằng Credentials của Auth.js. Đăng ký là server action (không có API công khai) nên script dùng
 *  tài khoản thử tạo sẵn 1 lần trên môi trường đó, truyền qua SMOKE_EMAIL / SMOKE_PASSWORD. */
async function login(c, email, password) {
  const { csrfToken } = await (await c.req('/api/auth/csrf')).json()
  const r = await c.req('/api/auth/callback/credentials', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ csrfToken, email, password }),
  })
  const loc = r.headers.get('location') || ''
  return !loc.includes('error=')
}

async function main() {
  console.log(`Smoke test ${BASE}`)
  const anon = client()
  const loginPage = await anon.req('/login')
  ok('/login 200', loginPage.status === 200, String(loginPage.status))
  ok('header nosniff', loginPage.headers.get('x-content-type-options') === 'nosniff')
  const protectedApi = await anon.req('/api/projects')
  ok('API chưa đăng nhập → 401', protectedApi.status === 401, String(protectedApi.status))
  const demo = client()
  ok('tài khoản demo KHÔNG tồn tại', !(await login(demo, 'demo@squash.local', 'demo1234')))

  const email = process.env.SMOKE_EMAIL
  const password = process.env.SMOKE_PASSWORD
  if (!email || !password) {
    console.log('\n(Bỏ qua phần đăng nhập: đặt SMOKE_EMAIL / SMOKE_PASSWORD của một tài khoản thử đã đăng ký trên môi trường này.)')
    process.exit(failed ? 1 : 0)
  }
  const u = client()
  ok('đăng nhập tài khoản thử', await login(u, email, password))
  const key = 'SM' + Math.random().toString(36).replace(/[^a-z]/g, '').slice(0, 4).toUpperCase().padEnd(4, 'X')
  const json = (body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const pr = await u.req('/api/projects', json({ name: 'Smoke ' + key, key, templateId: 'web-qa' }))
  ok('tạo dự án tạm ' + key, pr.status === 201, String(pr.status))

  const fd = new FormData()
  fd.append('file', new Blob([PNG], { type: 'image/png' }), 'smoke.png')
  fd.append('projectKey', key)
  fd.append('fieldKey', 'evidence')
  const up = await u.req('/api/uploads', { method: 'POST', body: fd })
  const upJ = await up.json().catch(() => ({}))
  ok('upload ảnh', up.status === 201, String(up.status))

  const values = { screen: 'Register', steps_to_reproduce: 'B1', expected_result: 'Đúng', actual_result: 'Sai', priority: 'High', type: 'Bug', evidence: upJ.id ? [upJ.id] : [] }
  const is = await u.req(`/api/projects/${key}/issues`, json({ title: 'Tràn chữ smoke', values }))
  ok('log bug có ảnh', is.status === 201, String(is.status))

  const img = await u.req(`/api/files/${upJ.id}`)
  ok('xem ảnh (storage thật)', img.status === 200 && img.headers.get('content-type') === 'image/png', `${img.status} ${img.headers.get('content-type')}`)

  const s = await (await u.req(`/api/projects/${key}/issues?q=${encodeURIComponent('tran chu')}`)).json()
  ok('tìm "tran chu" ra bug', s.total === 1, `total=${s.total}`)

  const ex = await u.req(`/api/projects/${key}/export?format=xlsx`)
  ok('export xlsx', ex.status === 200 && (ex.headers.get('content-type') || '').includes('spreadsheetml'), String(ex.status))

  const strangerFile = await anon.req(`/api/files/${upJ.id}`)
  ok('người chưa đăng nhập đọc ảnh → 401', strangerFile.status === 401, String(strangerFile.status))

  const ar = await u.req(`/api/projects/${key}`, { method: 'DELETE' })
  ok('lưu trữ dự án tạm', ar.status === 200, String(ar.status))

  console.log(failed ? `\n${failed} mục KHÔNG ĐẠT` : '\nTẤT CẢ ĐẠT')
  process.exit(failed ? 1 : 0)
}

main().catch((e) => {
  console.error('✗ lỗi:', e.message)
  process.exit(1)
})

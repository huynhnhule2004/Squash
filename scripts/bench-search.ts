// Đo thời gian tìm kiếm ở tầng service (không tính mạng) — skill search-vi, "Xong khi" GĐ4: p95 < 300ms.
// Chạy sau `npm run seed:perf`: npm run bench:search
import 'dotenv/config'
import { prisma } from '../src/lib/db'
import { listIssues } from '../src/lib/services/issue-list'
import { findSimilarIssues, globalSearch } from '../src/lib/services/search'
import { listIssuesQuery } from '../src/lib/validators/list'

const QUERIES = [
  'tran chu',
  'tràn chữ',
  'Tràn Chữ trên Chrome',
  'khong bam duoc',
  'dang ky',
  'PERF-2',
  'PERF-9999',
  'sai font',
  'mất dấu tiếng việt',
  'che do toi',
  'module 12',
  'bao loi 500',
  'video bai giang',
  'giao vien',
  'nhap nhay',
  'lech bo cuc 1366px',
  'xyz không có',
  'ô tìm kiếm',
  'trắc nghiệm',
  'cuộn',
]

function pct(arr: number[], p: number) {
  const s = [...arr].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]
}

async function main() {
  const user = await prisma.user.findUniqueOrThrow({ where: { email: 'demo@squash.local' } })
  const total = await prisma.issue.count({ where: { project: { key: 'PERF' } } })
  // làm nóng
  await globalSearch(user, 'warm up')
  await listIssues(user, 'PERF', listIssuesQuery.parse({ q: 'warm' }))

  await findSimilarIssues(user, 'PERF', 'warm up query')
  const global: number[] = []
  const inProject: number[] = []
  const similar: number[] = []
  for (const q of QUERIES) {
    let t = performance.now()
    const g = await globalSearch(user, q)
    global.push(performance.now() - t)
    t = performance.now()
    const l = await listIssues(user, 'PERF', listIssuesQuery.parse({ q }))
    inProject.push(performance.now() - t)
    t = performance.now()
    await findSimilarIssues(user, 'PERF', q)
    similar.push(performance.now() - t)
    console.log(`${q.padEnd(24)} toàn cục ${global.at(-1)!.toFixed(0).padStart(4)}ms (${g.length}) · trong dự án ${inProject.at(-1)!.toFixed(0).padStart(4)}ms (${l.total})`)
  }
  console.log(`\n${total} bug · toàn cục p50 ${pct(global, 50).toFixed(0)}ms p95 ${pct(global, 95).toFixed(0)}ms · trong dự án p50 ${pct(inProject, 50).toFixed(0)}ms p95 ${pct(inProject, 95).toFixed(0)}ms`)
  console.log(`bug trùng (D48) p50 ${pct(similar, 50).toFixed(0)}ms p95 ${pct(similar, 95).toFixed(0)}ms`)
  const ok = pct(global, 95) < 300 && pct(inProject, 95) < 300 && pct(similar, 95) < 300
  console.log(ok ? 'ĐẠT: p95 < 300ms' : 'CHƯA ĐẠT: p95 ≥ 300ms')
  process.exitCode = ok ? 0 : 1
}

main().finally(() => prisma.$disconnect())

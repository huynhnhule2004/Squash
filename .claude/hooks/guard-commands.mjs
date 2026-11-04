// PreToolUse (Bash|PowerShell): chặn lệnh phá dữ liệu hoặc lệch quy trình.
import { readFileSync } from 'node:fs'

const input = JSON.parse(readFileSync(0, 'utf8') || '{}')
const cmd = String(input.tool_input?.command || '')
if (!cmd) process.exit(0)

const rules = [
  [/prisma\s+db\s+push/, 'Không dùng `prisma db push` — tạo migration bằng `prisma migrate dev` (skill db-change).'],
  [/prisma\s+migrate\s+reset/, '`prisma migrate reset` xoá toàn bộ dữ liệu. Hỏi người dùng trước; nếu chỉ cần DB test sạch, dùng resetDb() trong test.'],
  [/docker\s+compose\s+down\s+.*(-v\b|--volumes)/, '`docker compose down -v` xoá volume Postgres. Hỏi người dùng trước.'],
  [/git\s+push\s+.*(--force\b|-f\b)/, 'Không force push.'],
  [/git\s+(commit|push)\s+.*--no-verify/, 'Không bỏ qua hook (--no-verify). Sửa nguyên nhân lỗi.'],
  [/git\s+commit\s+.*--amend/, 'Không amend — tạo commit mới.'],
  [/git\s+reset\s+--hard/, '`git reset --hard` mất thay đổi chưa commit. Hỏi người dùng trước.'],
  [/git\s+add\s+.*settings\.local\.json/, '.claude/settings.local.json chứa token — không commit.'],
  [/git\s+add\s+(-f\s+|--force\s+).*\.env/, 'Không commit file .env.'],
  [/\b(rm|Remove-Item)\b.*docs[\\/]fixtures/, 'docs/fixtures là dữ liệu gốc — không xoá.'],
]

for (const [re, msg] of rules) {
  if (re.test(cmd)) {
    process.stderr.write(`[guard-commands] ${msg}\n`)
    process.exit(2)
  }
}
process.exit(0)

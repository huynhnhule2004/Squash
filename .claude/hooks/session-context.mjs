// SessionStart: nhắc Claude giai đoạn hiện tại + việc còn tồn, để phiên mới vào việc ngay.
// stdout của SessionStart được thêm vào ngữ cảnh.
import { readFileSync, existsSync } from 'node:fs'
import path from 'node:path'

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd()
const progressPath = path.join(root, 'docs', 'PROGRESS.md')
if (!existsSync(progressPath)) process.exit(0)

const text = readFileSync(progressPath, 'utf8')
const phases = [...text.matchAll(/^### (⬜|🟡|✅) (GĐ\d[^\n]*)/gm)].map(m => ({ mark: m[1], title: m[2] }))
const current = phases.find(p => p.mark === '🟡') || phases.find(p => p.mark === '⬜')

const logRows = text.split('\n').filter(l => /^\| \d{4}-\d{2}-\d{2} /.test(l))
const last = logRows.at(-1)

const decisions = existsSync(path.join(root, 'docs', 'DECISIONS.md'))
  ? readFileSync(path.join(root, 'docs', 'DECISIONS.md'), 'utf8').split('\n').filter(l => /\|\s*\*\*Mở\*\*\s*\|/.test(l)).map(l => l.split('|')[1].trim() + ' ' + l.split('|')[2].trim())
  : []

const lines = ['[Squash] Trạng thái dự án:']
lines.push('- Giai đoạn: ' + phases.map(p => `${p.mark} ${p.title.split(' — ')[0]}`).join(' · '))
if (current) lines.push(`- Đang/tiếp theo: ${current.title}`)
if (last) lines.push(`- Phiên gần nhất: ${last}`)
if (decisions.length) lines.push(`- Quyết định còn MỞ: ${decisions.join('; ')}`)
lines.push('- Làm giai đoạn: dùng skill `phase`. Luật: CLAUDE.md. DECISIONS.md thắng SPEC.md.')
process.stdout.write(lines.join('\n') + '\n')

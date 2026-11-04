---
name: commit
description: Commit thay đổi của Squash theo Conventional Commits, sau khi kiểm tra xanh, không lọt file bí mật. Dùng khi xong một lát cắt tính năng, xong giai đoạn, hoặc người dùng bảo commit.
---

# Commit

## Trước khi commit
1. `git status` + `git diff --stat` — đọc lại danh sách file.
2. Chặn: không có `.env`, `.claude/settings.local.json`, `uploads/`, file > 5MB, không có `console.log` debug, `.only`, `.skip`.
3. Xanh: `npm run typecheck && npm run lint && npm test` (bỏ qua nếu chưa có package.json ở GĐ0).
4. Nếu đang ở nhánh `main` và người dùng chưa nói làm thẳng trên main → vẫn được commit trên main cho dự án cá nhân này (không có remote / PR). Không push trừ khi người dùng yêu cầu.

## Message
```
<type>(<scope>): <mô tả ngắn tiếng Việt, ≤ 72 ký tự>

<vì sao / điểm đáng chú ý — tuỳ chọn>
Refs: SPEC §4.4, D2

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```
- `type`: `feat` `fix` `refactor` `test` `docs` `chore` `perf` `build`.
- `scope`: `auth` `projects` `members` `template` `statuses` `issues` `list` `search` `import` `export` `ui` `db` `infra` hoặc `phase-N`.
- Dòng `Co-Authored-By` lấy đúng theo hướng dẫn attribution trong system reminder của phiên (nếu khác dòng trên thì dùng bản trong reminder).

## Cách chạy
Dùng heredoc để message nhiều dòng (Bash):
```bash
git add <file cụ thể>          # tránh "git add -A" mù
git commit -F - <<'EOF'
feat(issues): tạo bug với số thứ tự theo dự án
...
EOF
```
Hook pre-commit lỗi → sửa nguyên nhân, commit mới. Không `--no-verify`, không `--amend` commit đã có.

// Chạy một lần khi server khởi động (Next.js instrumentation).
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const { validateEnv } = await import('@/lib/env')
  validateEnv()
  // D2: dọn ảnh mồ côi (chưa gắn bug quá 24h) + D3: file import quá hạn — best-effort
  try {
    const { cleanupOrphanAttachments } = await import('@/lib/services/attachments')
    const { cleanupImportFiles } = await import('@/lib/services/import')
    const { cleanupJobs } = await import('@/lib/services/jobs')
    const { cleanupGithubDeliveries } = await import('@/lib/services/github-webhook')
    await Promise.all([cleanupOrphanAttachments(), cleanupImportFiles(), cleanupJobs(), cleanupGithubDeliveries()])
  } catch (e) {
    console.error('[squash] cleanup lúc khởi động lỗi (bỏ qua):', e)
  }
  // D57: runner việc nền (import / export) — hàng đợi trong Postgres
  try {
    const { startJobRunner } = await import('@/lib/jobs/runner')
    startJobRunner()
  } catch (e) {
    console.error('[squash] không khởi động được runner việc nền:', e)
  }
}

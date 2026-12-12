import 'server-only'
import { claimNextJob, recoverStaleJobs, runJob } from '@/lib/services/jobs'

// D57 — runner việc nền chạy ngay trong tiến trình Node của Next (khởi động từ instrumentation.ts).
// Hỏi DB mỗi 1,5s; enqueue gọi kickJobs() để nhận việc ngay không chờ nhịp. Tối đa CONCURRENCY việc song song
// trong một tiến trình (import nặng CPU / RAM — giữ thấp).

const POLL_MS = 1500
const STALE_CHECK_MS = 60_000
const CONCURRENCY = Math.max(1, Number(process.env.JOB_CONCURRENCY) || 2)

type RunnerState = { started: boolean; running: number; timer?: NodeJS.Timeout; staleTimer?: NodeJS.Timeout; ticking: boolean }
const g = globalThis as unknown as { __squashJobRunner?: RunnerState }
const state: RunnerState = (g.__squashJobRunner ??= { started: false, running: 0, ticking: false })

async function tick() {
  if (state.ticking) return
  state.ticking = true
  try {
    while (state.running < CONCURRENCY) {
      const id = await claimNextJob()
      if (!id) break
      state.running++
      void runJob(id).finally(() => {
        state.running--
        void tick()
      })
    }
  } catch (e) {
    console.error('[squash] runner việc nền lỗi:', e)
  } finally {
    state.ticking = false
  }
}

/** Gọi sau khi xếp hàng một việc — nhận ngay nếu còn chỗ. */
export function kickJobs() {
  if (!state.started) startJobRunner()
  void tick()
}

export function startJobRunner() {
  if (state.started || process.env.JOB_RUNNER === 'off') return
  state.started = true
  state.timer = setInterval(() => void tick(), POLL_MS)
  state.staleTimer = setInterval(() => void recoverStaleJobs().catch(() => {}), STALE_CHECK_MS)
  state.timer.unref?.()
  state.staleTimer.unref?.()
  void recoverStaleJobs()
    .catch((e) => console.error('[squash] dọn việc nền gián đoạn lỗi:', e))
    .finally(() => void tick())
}

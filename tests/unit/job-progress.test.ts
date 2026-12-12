import { describe, expect, it } from 'vitest'
import { isIndeterminate, jobPercent, type JobProgressLike } from '@/lib/jobs/progress'

const j = (o: Partial<JobProgressLike>): JobProgressLike => ({ type: 'IMPORT', status: 'RUNNING', phase: null, progress: 0, total: 0, ...o })

describe('jobPercent (D57)', () => {
  it('chờ = 0, xong = 100', () => {
    expect(jobPercent(j({ status: 'QUEUED', phase: 'writing', progress: 5, total: 10 }))).toBe(0)
    expect(jobPercent(j({ status: 'DONE', phase: 'writing', progress: 3, total: 10 }))).toBe(100)
  })
  it('import: ghi bug chiếm 10–100%', () => {
    expect(jobPercent(j({ phase: 'reading' }))).toBe(0)
    expect(jobPercent(j({ phase: 'preparing', total: 50 }))).toBe(5)
    expect(jobPercent(j({ phase: 'writing', progress: 0, total: 1000 }))).toBe(10)
    expect(jobPercent(j({ phase: 'writing', progress: 500, total: 1000 }))).toBe(55)
    expect(jobPercent(j({ phase: 'writing', progress: 1000, total: 1000 }))).toBe(100)
  })
  it('export: lấy dữ liệu 0–85%, tạo file 85–99%', () => {
    expect(jobPercent(j({ type: 'EXPORT', phase: 'collecting', progress: 1000, total: 2000 }))).toBe(42)
    expect(jobPercent(j({ type: 'EXPORT', phase: 'building', total: 2000 }))).toBe(85)
  })
  it('không vượt khoảng khi progress > total hoặc total = 0', () => {
    expect(jobPercent(j({ phase: 'writing', progress: 99, total: 10 }))).toBe(100)
    expect(jobPercent(j({ phase: 'writing', progress: 5, total: 0 }))).toBe(10)
    expect(jobPercent(j({ phase: 'lạ' }))).toBe(0)
  })
  it('pha không đếm được → thanh không xác định', () => {
    expect(isIndeterminate(j({ phase: 'reading' }))).toBe(true)
    expect(isIndeterminate(j({ phase: 'building' }))).toBe(true)
    expect(isIndeterminate(j({ phase: 'writing' }))).toBe(false)
    expect(isIndeterminate(j({ status: 'DONE', phase: 'building' }))).toBe(false)
  })
})

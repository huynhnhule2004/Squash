import { describe, expect, it } from 'vitest'
import { queryToObject } from '@/lib/query'

describe('queryToObject — chống ô nhiễm prototype', () => {
  it('__proto__ / constructor / prototype không lọt vào Object.prototype', () => {
    const sp = new URLSearchParams('__proto__[status]=x&constructor[prototype][y]=1&f[__proto__]=z&prototype=1&status=a')
    const r = queryToObject(sp.entries())
    expect(({} as Record<string, unknown>).status).toBeUndefined()
    expect(({} as Record<string, unknown>).y).toBeUndefined()
    expect(Object.keys(r)).toEqual(['status'])
    expect(r.status).toBe('a')
  })

  it('key lặp → mảng; f[key]=v → nhóm', () => {
    const sp = new URLSearchParams('status=a&status=b&f[priority]=High&f[priority]=Low&q=x')
    expect(queryToObject(sp.entries())).toEqual({ status: ['a', 'b'], f: { priority: ['High', 'Low'] }, q: 'x' })
  })

  it('searchParams dạng của Next (giá trị mảng)', () => {
    expect(queryToObject(Object.entries({ 'f[a]': ['1', '2'], q: 'x', u: undefined }))).toEqual({ f: { a: ['1', '2'] }, q: 'x' })
  })
})

import { describe, expect, it } from 'vitest'
import vi from '../../messages/vi.json'
import en from '../../messages/en.json'
import { compare, icuVars } from '../../scripts/i18n-check.mjs'

describe('messages vi/en', () => {
  it('cùng bộ key, không rỗng, cùng biến ICU', () => {
    expect(compare(vi, en)).toEqual([])
  })

  it('phát hiện key thiếu và biến ICU lệch', () => {
    const problems: string[] = compare({ a: { b: 'x {n}' }, c: 'y' }, { a: { b: 'x {m}' } })
    expect(problems).toContain('thiếu trong en.json: c')
    expect(problems).toContain('biến ICU khác nhau: a.b')
  })

  it('icuVars đọc được plural lồng nhau', () => {
    expect(icuVars('{count, plural, one {# bug} other {# bugs}} trong {project}')).toBe('count,project')
  })
})

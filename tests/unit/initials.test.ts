import { describe, expect, it } from 'vitest'
import { initials } from '@/lib/initials'

describe('initials', () => {
  it('lấy chữ đầu của từ đầu và từ cuối', () => {
    expect(initials('Nguyễn Văn An')).toBe('NA')
    expect(initials('smoke test')).toBe('ST')
  })
  it('một từ → 2 ký tự đầu', () => expect(initials('Demo')).toBe('DE'))
  it('bỏ emoji, không cắt đôi ký tự', () => {
    expect(initials('QA Thứ Hai 🐞')).toBe('QH')
    expect(initials('🐞 Bug Hunter')).toBe('BH')
    expect(initials('Ánh🌸')).toBe('ÁN')
    expect(initials('Đức')).toBe('ĐỨ')
  })
  it('không còn chữ nào → ?', () => {
    expect(initials('🐞')).toBe('?')
    expect(initials('  ')).toBe('?')
    expect(initials(null)).toBe('?')
  })
})

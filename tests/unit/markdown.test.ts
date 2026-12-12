import { describe, expect, it } from 'vitest'
import { parseInline, parseMarkdown, safeHref } from '@/lib/markdown/parse'

describe('markdown tối giản (D50)', () => {
  it('đậm / nghiêng / code / xuống dòng', () => {
    expect(parseInline('a **đậm** và *nghiêng* `x*y`\nb')).toEqual([
      { t: 'text', v: 'a ' },
      { t: 'bold', c: [{ t: 'text', v: 'đậm' }] },
      { t: 'text', v: ' và ' },
      { t: 'italic', c: [{ t: 'text', v: 'nghiêng' }] },
      { t: 'text', v: ' ' },
      { t: 'code', v: 'x*y' },
      { t: 'br' },
      { t: 'text', v: 'b' },
    ])
  })

  it('không nhầm dấu * / _ lẻ hoặc trong từ', () => {
    expect(parseInline('2 * 3 * 4')).toEqual([{ t: 'text', v: '2 * 3 * 4' }])
    expect(parseInline('snake_case_name')).toEqual([{ t: 'text', v: 'snake_case_name' }])
    expect(parseInline('**chưa đóng')).toEqual([{ t: 'text', v: '**chưa đóng' }])
  })

  it('link http(s), bỏ dấu câu cuối; không nhận javascript:', () => {
    expect(parseInline('xem https://a.com/x?y=1.')).toEqual([
      { t: 'text', v: 'xem ' },
      { t: 'link', href: 'https://a.com/x?y=1', v: 'https://a.com/x?y=1' },
      { t: 'text', v: '.' },
    ])
    expect(parseInline('javascript:alert(1)')).toEqual([{ t: 'text', v: 'javascript:alert(1)' }])
    expect(safeHref('javascript:alert(1)')).toBeNull()
    expect(safeHref('data:text/html,x')).toBeNull()
  })

  it('mã bug chỉ của dự án hiện tại', () => {
    expect(parseInline('Lỗi OVF-12, ABC-3, xOVF-1', 'OVF')).toEqual([
      { t: 'text', v: 'Lỗi ' },
      { t: 'bug', key: 'OVF', number: 12, v: 'OVF-12' },
      { t: 'text', v: ', ABC-3, xOVF-1' },
    ])
    expect(parseInline('OVF-12')).toEqual([{ t: 'text', v: 'OVF-12' }])
    expect(parseInline('**OVF-1**', 'OVF')).toEqual([{ t: 'bold', c: [{ t: 'bug', key: 'OVF', number: 1, v: 'OVF-1' }] }])
  })

  it('khối: đoạn, danh sách - và 1.', () => {
    const b = parseMarkdown('Mở đầu\ndòng 2\n\n- a\n- b\n1. x\n2. y\nKết', 'OVF')
    expect(b.map((x) => x.t)).toEqual(['p', 'ul', 'ol', 'p'])
    expect(b[1]).toEqual({
      t: 'ul',
      items: [[{ t: 'text', v: 'a' }], [{ t: 'text', v: 'b' }]],
    })
    expect(parseMarkdown('')).toEqual([])
    expect(parseMarkdown('<script>alert(1)</script>')).toEqual([{ t: 'p', c: [{ t: 'text', v: '<script>alert(1)</script>' }] }])
  })
})

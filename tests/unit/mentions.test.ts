import { describe, expect, it } from 'vitest'
import { activeMentionQuery, filterMembers, findMentions, mentionedUserIds } from '@/lib/mentions'

const M = [
  { id: 'u1', name: 'Như' },
  { id: 'u2', name: 'Huỳnh Như' },
  { id: 'u3', name: 'Nam' },
  { id: 'u4', name: 'Như' }, // trùng tên
]

describe('mentions (D52)', () => {
  it('tên dài nhất trước, có / không dấu, không khớp trong từ', () => {
    expect(findMentions('@Huỳnh Như xem giúp', M).map((h) => [h.userId, h.text])).toEqual([['u2', '@Huỳnh Như']])
    expect(mentionedUserIds('hỏi @nhu nhé', M).sort()).toEqual(['u1', 'u4'])
    expect(mentionedUserIds('@Nhưng mà', M)).toEqual([])
    expect(mentionedUserIds('email a@nam.vn', M)).toEqual([])
    expect(mentionedUserIds('(@Nam), @Nam.', M)).toEqual(['u3'])
  })

  it('@all / @tất cả = mọi thành viên', () => {
    expect(mentionedUserIds('@all chú ý', M).sort()).toEqual(['u1', 'u2', 'u3', 'u4'])
    expect(mentionedUserIds('@Tất cả đọc nhé', M)).toHaveLength(4)
    expect(mentionedUserIds('@allen', M)).toEqual([])
  })

  it('vị trí khớp đúng trên văn bản có dấu (cho tô màu)', () => {
    const t = 'Chốt: @Nam và @Huỳnh Như'
    const hits = findMentions(t, M)
    expect(hits.map((h) => [...t].slice(h.start, h.end).join(''))).toEqual(['@Nam', '@Huỳnh Như'])
  })

  it('đang gõ tag ở con trỏ', () => {
    expect(activeMentionQuery('hỏi @hu', 7)).toEqual({ from: 4, query: 'hu' })
    expect(activeMentionQuery('hỏi @', 5)).toEqual({ from: 4, query: '' })
    expect(activeMentionQuery('a@b', 3)).toBeNull()
    expect(activeMentionQuery('@a\nb', 4)).toBeNull()
    expect(activeMentionQuery('không tag', 9)).toBeNull()
  })

  it('lọc gợi ý: không dấu, theo email, ưu tiên bắt đầu bằng', () => {
    const list = [
      { name: 'Huỳnh Như', email: 'nhu@x.vn' },
      { name: 'Nam', email: 'nam@x.vn' },
      { name: 'Như Ý', email: 'y@x.vn' },
    ]
    expect(filterMembers(list, 'nhu').map((m) => m.name)).toEqual(['Như Ý', 'Huỳnh Như'])
    expect(filterMembers(list, 'nam@').map((m) => m.name)).toEqual(['Nam'])
    expect(filterMembers(list, '')).toHaveLength(3)
  })
})

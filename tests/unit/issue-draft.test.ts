import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  DRAFT_FILE_TTL_MS,
  DRAFT_TTL_MS,
  type IssueDraft,
  clearAllDrafts,
  draftHasContent,
  draftKey,
  readDraft,
  sanitizeDraft,
  writeDraft,
} from '@/lib/client/issue-draft'
import type { FieldLike, MemberLike, StatusLike } from '@/lib/fields/types'

const NOW = 1_800_000_000_000
const fields: FieldLike[] = [
  { key: 'steps', label: 'Các bước', type: 'TEXTAREA', required: true, options: [] },
  {
    key: 'priority',
    label: 'Ưu tiên',
    type: 'SELECT',
    required: false,
    options: [
      { value: 'Cao', color: '#ff0000' },
      { value: 'Thấp', color: '#00ff00' },
    ],
  },
  { key: 'owner', label: 'Phụ trách', type: 'USER', required: false, options: [] },
  { key: 'shots', label: 'Ảnh', type: 'IMAGES', required: false, options: [] },
  { key: 'ok', label: 'Đã kiểm', type: 'CHECKBOX', required: false, options: [] },
]
const statuses = [{ id: 's1' }, { id: 's2' }] as StatusLike[]
const members = [
  { id: 'u1', name: 'An' },
  { id: 'u2', name: 'Bình', former: true },
] as MemberLike[]
const empty = { steps: '', priority: '', owner: '', shots: [], ok: false }
const ctx = { fields, statuses, members, empty, defaultStatus: 's1', now: NOW }

const draft = (o: Partial<IssueDraft> = {}): IssueDraft => ({
  v: 1,
  savedAt: NOW - 60_000,
  title: 'Nút Đăng ký tràn chữ',
  statusId: 's2',
  assigneeId: 'u1',
  values: { steps: '1. Mở trang', priority: 'Cao', owner: 'u1', shots: ['a1'], ok: true },
  files: { a1: { id: 'a1', url: '/f/a1', fileName: 'a.png', mimeType: 'image/png', at: NOW - 3600_000 } },
  ...o,
})

describe('sanitizeDraft (D61)', () => {
  it('giữ nguyên nháp hợp lệ', () => {
    const d = sanitizeDraft(draft(), ctx)
    expect(d).toMatchObject({ title: 'Nút Đăng ký tràn chữ', statusId: 's2', assigneeId: 'u1' })
    expect(d?.values).toEqual({ steps: '1. Mở trang', priority: 'Cao', owner: 'u1', shots: ['a1'], ok: true })
    expect(Object.keys(d!.files)).toEqual(['a1'])
  })

  it('nháp quá 7 ngày → bỏ', () => {
    expect(sanitizeDraft(draft({ savedAt: NOW - DRAFT_TTL_MS - 1 }), ctx)).toBeNull()
  })

  it('bỏ giá trị không còn hợp lệ: option đã xoá, thành viên cũ, trạng thái đã xoá, trường đã xoá', () => {
    const d = sanitizeDraft(
      draft({
        statusId: 'gone',
        assigneeId: 'u2',
        values: { steps: 'x', priority: 'Khẩn', owner: 'u2', removedField: 'abc' },
      }),
      ctx,
    )
    expect(d?.statusId).toBe('s1')
    expect(d?.assigneeId).toBeNull()
    expect(d?.values).toEqual({ ...empty, steps: 'x' })
  })

  it('ảnh quá hạn (sắp bị dọn) bị bỏ khỏi trường ảnh', () => {
    const d = sanitizeDraft(
      draft({
        files: {
          a1: { id: 'a1', url: '/f/a1', fileName: 'a.png', mimeType: 'image/png', at: NOW - DRAFT_FILE_TTL_MS - 1 },
        },
      }),
      ctx,
    )
    expect(d?.values.shots).toEqual([])
    expect(d?.files).toEqual({})
  })

  it('không còn nội dung → null', () => {
    expect(sanitizeDraft(draft({ title: '  ', values: { priority: 'Không có' } }), ctx)).toBeNull()
    expect(sanitizeDraft(null, ctx)).toBeNull()
  })

  it('draftHasContent so với form trống', () => {
    expect(draftHasContent({ title: '', values: empty }, empty)).toBe(false)
    expect(draftHasContent({ title: '', values: { ...empty, ok: true } }, empty)).toBe(true)
    expect(draftHasContent({ title: 'a', values: empty }, empty)).toBe(true)
  })
})

describe('lưu / đọc / xoá nháp', () => {
  const store = new Map<string, string>()
  beforeEach(() => {
    const ls = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      key: (i: number) => [...store.keys()][i] ?? null,
      get length() {
        return store.size
      },
    }
    Object.defineProperty(globalThis, 'window', { value: { localStorage: ls }, configurable: true })
  })
  afterEach(() => {
    store.clear()
    Reflect.deleteProperty(globalThis, 'window')
  })

  it('khoá theo user + dự án; đăng xuất xoá hết nháp, giữ key khác', () => {
    const k1 = draftKey('u1', 'WEB')
    const k2 = draftKey('u2', 'WEB')
    expect(k1).not.toBe(k2)
    writeDraft(k1, draft())
    writeDraft(k2, draft({ title: 'khác' }))
    store.set('squash:cols:WEB', '{}')
    expect(readDraft(k1)?.title).toBe('Nút Đăng ký tràn chữ')
    clearAllDrafts()
    expect(readDraft(k1)).toBeNull()
    expect(readDraft(k2)).toBeNull()
    expect(store.has('squash:cols:WEB')).toBe(true)
  })

  it('dữ liệu hỏng → null, không ném lỗi', () => {
    store.set(draftKey('u1', 'WEB'), '{not json')
    expect(readDraft(draftKey('u1', 'WEB'))).toBeNull()
  })
})

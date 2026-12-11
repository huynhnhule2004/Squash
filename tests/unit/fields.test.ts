import { describe, expect, it } from 'vitest'
import { buildValuesSchema, mergeValues } from '@/lib/fields/build-schema'
import { labelToKey, suggestProjectKey, uniqueKey } from '@/lib/fields/key'
import { fieldDef, parseLooseDate } from '@/lib/fields/registry'
import type { FieldLike } from '@/lib/fields/types'
import { normalizeVi } from '@/lib/search/normalize'
import { decodeMessage } from '@/lib/validators/zod-i18n'

describe('normalizeVi (D5)', () => {
  it('bỏ dấu, đ→d, lowercase, gộp khoảng trắng', () => {
    expect(normalizeVi('  Tràn   CHỮ ở nút Đăng ký ')).toBe('tran chu o nut dang ky')
    expect(normalizeVi('Đường đi')).toBe('duong di')
    expect(normalizeVi(null)).toBe('')
  })
})

describe('key', () => {
  it('labelToKey', () => {
    expect(labelToKey('Mức độ (Severity)')).toBe('muc_do_severity')
    expect(labelToKey('Steps to reproduce')).toBe('steps_to_reproduce')
    expect(labelToKey('1st round')).toBe('f_1st_round')
    expect(labelToKey('!!!')).toBe('field')
  })
  it('uniqueKey chống trùng + key dành riêng', () => {
    expect(uniqueKey('Screen', ['screen', 'screen_2'])).toBe('screen_3')
    expect(uniqueKey('Status', [])).toBe('status_2')
  })
  it('suggestProjectKey', () => {
    expect(suggestProjectKey('OV Friends')).toBe('OF')
    expect(suggestProjectKey('Ôn tập Sinh học')).toBe('OTSH')
    expect(suggestProjectKey('Squash')).toBe('SQU')
  })
})

const f = (p: Partial<FieldLike> & Pick<FieldLike, 'key' | 'type'>): FieldLike => ({
  label: p.key,
  required: false,
  options: [],
  ...p,
})

const issuesOf = (r: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  Object.fromEntries((r.error?.issues ?? []).map((i) => [String(i.path[0]), decodeMessage(i.message).key]))

describe('buildValuesSchema', () => {
  const fields: FieldLike[] = [
    f({ key: 'steps', type: 'TEXTAREA', required: true }),
    f({ key: 'priority', type: 'SELECT', required: true, options: [{ value: 'Low', color: '#000000' }, { value: 'High', color: '#ff0000' }] }),
    f({ key: 'tags', type: 'MULTISELECT', options: [{ value: 'ui', color: '#000000' }] }),
    f({ key: 'pr', type: 'URL' }),
    f({ key: 'test_date', type: 'DATE' }),
    f({ key: 'count', type: 'NUMBER' }),
    f({ key: 'done', type: 'CHECKBOX' }),
    f({ key: 'dev', type: 'USER' }),
    f({ key: 'old', type: 'TEXT', archivedAt: new Date() }),
  ]

  it('create: thiếu required → errors.required; sai option / URL / ngày → key lỗi tương ứng', () => {
    const s = buildValuesSchema(fields, { mode: 'create', memberIds: new Set(['u1']) })
    const r = s.safeParse({ steps: '  ', priority: 'Medium', pr: 'ftp://x', test_date: '2026-02-30', dev: 'u2' })
    expect(issuesOf(r)).toEqual({
      steps: 'errors.required',
      priority: 'errors.notInOptions',
      pr: 'errors.invalidUrl',
      test_date: 'errors.invalidDate',
      dev: 'errors.notMember',
    })
  })

  it('create: hợp lệ → bỏ key lạ, bỏ trường archive, chuẩn hoá rỗng', () => {
    const s = buildValuesSchema(fields, { mode: 'create', memberIds: new Set(['u1']) })
    const r = s.parse({ steps: 'B1', priority: 'High', tags: [], pr: '', old: 'x', hacker: 1, count: 3, done: true, dev: 'u1' })
    expect(r).toEqual({ steps: 'B1', priority: 'High', count: 3, done: true, dev: 'u1' })
  })

  it('patch: key vắng = không đổi; có mặt mà rỗng + required → lỗi; rỗng không required → null (xoá)', () => {
    const s = buildValuesSchema(fields, { mode: 'patch' })
    expect(s.parse({ pr: '' })).toEqual({ pr: null })
    expect(issuesOf(s.safeParse({ steps: '' }))).toEqual({ steps: 'errors.required' })
    expect(s.parse({})).toEqual({})
    expect(mergeValues({ steps: 'a', pr: 'http://x' }, { pr: null, priority: 'Low' })).toEqual({ steps: 'a', priority: 'Low' })
  })
})

describe('registry', () => {
  it('parseLooseDate', () => {
    expect(parseLooseDate('15/03/2026')).toBe('2026-03-15')
    expect(parseLooseDate('2026-03-15')).toBe('2026-03-15')
    expect(parseLooseDate(new Date('2026-03-15T00:00:00Z'))).toBe('2026-03-15')
    expect(parseLooseDate(46096)).toBe('2026-03-15') // serial Excel
    expect(parseLooseDate('31/02/2026')).toBeUndefined()
  })

  it('fromRaw SELECT: khớp không phân biệt hoa thường + map giá trị', () => {
    const field = f({ key: 's', type: 'SELECT', options: [{ value: 'Fixed', color: '#000000' }] })
    expect(fieldDef('SELECT').fromRaw('fixed', field, {})).toEqual({ value: 'Fixed' })
    expect(fieldDef('SELECT').fromRaw('Fixed (Đã sửa)', field, { mapOption: () => 'Fixed' })).toEqual({ value: 'Fixed' })
    expect(fieldDef('SELECT').fromRaw('Other', field, {})).toEqual({ error: 'errors.notInOptions' })
  })

  it('fromRaw URL thêm https:// cho domain trơn; CHECKBOX hiểu "x"/"có"', () => {
    expect(fieldDef('URL').fromRaw('gyazo.com/abc', f({ key: 'u', type: 'URL' }), {})).toEqual({ value: 'https://gyazo.com/abc' })
    expect(fieldDef('CHECKBOX').fromRaw('x', f({ key: 'c', type: 'CHECKBOX' }), {})).toEqual({ value: true })
    expect(fieldDef('CHECKBOX').fromRaw('có', f({ key: 'c', type: 'CHECKBOX' }), {})).toEqual({ value: true })
  })

  it('formatText DATE theo locale (D26)', () => {
    const d = f({ key: 'd', type: 'DATE' })
    expect(fieldDef('DATE').formatText('2026-03-05', d, { locale: 'vi' })).toBe('05/03/2026')
    expect(fieldDef('DATE').formatText('2026-03-05', d, { locale: 'en' })).toBe('Mar 5, 2026')
  })

  it('diff MULTISELECT không phụ thuộc thứ tự', () => {
    expect(fieldDef('MULTISELECT').diff(['a', 'b'], ['b', 'a'])).toBe(false)
    expect(fieldDef('MULTISELECT').diff(['a'], ['a', 'b'])).toBe(true)
  })
})

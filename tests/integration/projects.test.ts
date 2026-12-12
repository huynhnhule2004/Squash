import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import * as fields from '@/lib/services/fields'
import * as issues from '@/lib/services/issues'
import * as issueList from '@/lib/services/issue-list'
import * as members from '@/lib/services/members'
import * as projects from '@/lib/services/projects'
import * as statuses from '@/lib/services/statuses'
import * as templates from '@/lib/services/templates'
import { addMember, makeProject, makeUser, resetDb } from './helpers'

beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

describe('projects.createProject', () => {
  it('từ template A (web-qa) có đủ 14 trường + 8 trạng thái, New mặc định', async () => {
    const owner = await makeUser()
    const p = await projects.createProject(owner, { name: 'OV Friends', key: 'OVF', templateId: 'web-qa' }, 'vi')
    const t = await fields.getTemplate(owner, 'OVF')
    expect(t.fields).toHaveLength(14)
    expect(t.fields.map((f) => f.label)).toContain('Steps to reproduce')
    expect(t.fields.find((f) => f.key === 'priority')?.options.map((o) => o.value)).toEqual([
      'Low',
      'Medium',
      'High',
      'Critical',
    ])
    expect(t.statuses).toHaveLength(8)
    expect(t.statuses.filter((s) => s.isDefault).map((s) => s.name)).toEqual(['New'])
    const m = await prisma.projectMember.findFirstOrThrow({ where: { projectId: p.id } })
    expect(m).toMatchObject({ userId: owner.id, role: 'OWNER' })
  })

  it('D24: nhãn theo ngôn ngữ người tạo', async () => {
    const owner = await makeUser()
    await projects.createProject(owner, { name: 'QA', key: 'QAE', templateId: 'qa-dev-handoff' }, 'en')
    const t = await fields.getTemplate(owner, 'QAE')
    expect(t.fields[0].label).toBe('Module group')
    expect(t.fields[0].options.map((o) => o.value)).toContain('Biology 3D')
  })

  it('key trùng → KEY_TAKEN; key sai định dạng bị zod chặn ở route', async () => {
    const owner = await makeUser()
    await projects.createProject(owner, { name: 'A', key: 'ABC' }, 'vi')
    await expect(projects.createProject(owner, { name: 'B', key: 'ABC' }, 'vi')).rejects.toMatchObject({
      code: 'KEY_TAKEN',
    })
  })

  it('D13: tạo từ dự án khác — phải là thành viên nguồn; chép trường + trạng thái, không chép bug', async () => {
    const owner = await makeUser()
    const stranger = await makeUser()
    await projects.createProject(owner, { name: 'Src', key: 'SRC', templateId: 'bug-report' }, 'vi')
    await expect(
      projects.createProject(stranger, { name: 'X', key: 'XXX', fromProjectKey: 'SRC' }, 'vi'),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await projects.createProject(owner, { name: 'Copy', key: 'CPY', fromProjectKey: 'SRC' }, 'vi')
    const [a, b] = await Promise.all([fields.getTemplate(owner, 'SRC'), fields.getTemplate(owner, 'CPY')])
    expect(b.fields.map((f) => f.key)).toEqual(a.fields.map((f) => f.key))
    expect(b.statuses.map((s) => s.name)).toEqual(a.statuses.map((s) => s.name))
  })
})

describe('quyền thành viên', () => {
  it('user thứ hai được mời thì thấy dự án; user thứ ba nhận 404', async () => {
    const owner = await makeUser()
    const second = await makeUser({ email: 'second@example.com', verified: true })
    const third = await makeUser()
    await makeProject(owner, { key: 'OVF', template: 'web-qa' })

    expect(await members.inviteMember(owner, 'OVF', { email: 'second@example.com', role: 'MEMBER' })).toEqual({
      status: 'added',
    })
    expect((await projects.listProjectsWithStats(second)).map((p) => p.key)).toEqual(['OVF'])
    await expect(projects.getProject(second, 'OVF')).resolves.toMatchObject({ key: 'OVF', role: 'MEMBER' })

    expect(await projects.listProjectsWithStats(third)).toEqual([])
    expect(await projects.homeFeed(third)).toEqual({ assigned: [], assignedTotal: 0, latest: [] })
    await expect(projects.getProject(third, 'OVF')).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(fields.getTemplate(third, 'OVF')).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(members.listMembers(third, 'OVF')).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('member làm việc của Owner → FORBIDDEN', async () => {
    const owner = await makeUser()
    const member = await makeUser()
    const p = await makeProject(owner, { key: 'OVF' })
    await addMember(p, member)
    await expect(fields.createField(member, 'OVF', { label: 'X', type: 'TEXT', required: false, showInList: true, rememberValue: false })).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(members.inviteMember(member, 'OVF', { email: 'z@example.com', role: 'MEMBER' })).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(statuses.createStatus(member, 'OVF', { name: 'X', color: '#000000', category: 'OPEN' })).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('mời email chưa có tài khoản → invite "Đang chờ"; mời trùng thành viên → ALREADY_MEMBER', async () => {
    const owner = await makeUser({ email: 'owner@example.com' })
    await makeProject(owner, { key: 'OVF' })
    expect(await members.inviteMember(owner, 'OVF', { email: 'new@example.com', role: 'MEMBER' })).toEqual({ status: 'invited' })
    const list = await members.listMembers(owner, 'OVF')
    expect(list.pendingInvites.map((i) => i.email)).toEqual(['new@example.com'])
    await expect(members.inviteMember(owner, 'OVF', { email: 'owner@example.com', role: 'MEMBER' })).rejects.toMatchObject({
      code: 'ALREADY_MEMBER',
    })
  })

  it('D31: Owner duyệt lời mời đã được claim → thành viên', async () => {
    const owner = await makeUser()
    const p = await makeProject(owner, { key: 'OVF' })
    const pw = await makeUser({ email: 'pw@example.com' })
    const inv = await prisma.projectInvite.create({
      data: { projectId: p.id, email: 'pw@example.com', claimedById: pw.id, claimedAt: new Date() },
    })
    expect((await members.listMembers(owner, 'OVF')).awaitingApproval).toHaveLength(1)
    await expect(projects.getProject(pw, 'OVF')).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await members.approveInvite(owner, 'OVF', inv.id)
    await expect(projects.getProject(pw, 'OVF')).resolves.toMatchObject({ role: 'MEMBER' })
    expect(await prisma.projectInvite.count()).toBe(0)
  })

  it('D31: mời email đã có tài khoản mật khẩu CHƯA xác minh → chờ duyệt, không vào thẳng; không lộ email đã đăng ký', async () => {
    const owner = await makeUser()
    await makeProject(owner, { key: 'OVF' })
    const squatter = await makeUser({ email: 'dev@congty.vn' }) // đăng ký trước bằng mật khẩu
    expect(await members.inviteMember(owner, 'OVF', { email: 'dev@congty.vn', role: 'MEMBER' })).toEqual({ status: 'invited' })
    await expect(projects.getProject(squatter, 'OVF')).rejects.toMatchObject({ code: 'NOT_FOUND' })
    const list = await members.listMembers(owner, 'OVF')
    expect(list.awaitingApproval.map((i) => i.claimedBy?.id)).toEqual([squatter.id])
    expect(list.pendingInvites).toEqual([])
  })

  it('luôn còn ít nhất 1 owner', async () => {
    const owner = await makeUser()
    await makeProject(owner, { key: 'OVF' })
    await expect(members.updateMemberRole(owner, 'OVF', owner.id, 'MEMBER')).rejects.toMatchObject({ code: 'LAST_OWNER' })
    await expect(members.removeMember(owner, 'OVF', owner.id)).rejects.toMatchObject({ code: 'LAST_OWNER' })
  })

  it('D11: xoá thành viên → bug đang giao về null + Activity ASSIGNED', async () => {
    const owner = await makeUser()
    const dev = await makeUser({ name: 'Dev A' })
    const p = await makeProject(owner, { key: 'OVF' })
    await addMember(p, dev)
    const st = await prisma.status.findFirstOrThrow({ where: { projectId: p.id, isDefault: true } })
    const issue = await prisma.issue.create({
      data: { projectId: p.id, number: 1, title: 'x', statusId: st.id, reporterId: owner.id, assigneeId: dev.id },
    })
    await members.removeMember(owner, 'OVF', dev.id)
    expect((await prisma.issue.findUniqueOrThrow({ where: { id: issue.id } })).assigneeId).toBeNull()
    const act = await prisma.activity.findFirstOrThrow({ where: { issueId: issue.id } })
    expect(act).toMatchObject({ type: 'ASSIGNED', actorId: owner.id })
  })

  it('D42: xoá thành viên → trường USER tuỳ biến GIỮ người đó, hiện "đã rời", không chọn lại được', async () => {
    const owner = await makeUser()
    const an = await makeUser({ name: 'Nguyễn An' })
    const p = await makeProject(owner, { key: 'OVF' })
    await addMember(p, an)
    const f = await fields.createField(owner, 'OVF', { label: 'Người kiểm', type: 'USER', required: false, showInList: true, rememberValue: false })
    const note = await fields.createField(owner, 'OVF', { label: 'Ghi chú', type: 'TEXT', required: false, showInList: true, rememberValue: false })
    const created = await issues.createIssue(owner, 'OVF', { title: 'Lỗi A', values: { [f.key]: an.id } })
    await members.removeMember(owner, 'OVF', an.id)

    const row = await prisma.issue.findUniqueOrThrow({ where: { id: created.id } })
    expect((row.values as Record<string, unknown>)[f.key]).toBe(an.id)
    expect(await prisma.activity.count({ where: { issueId: created.id, type: 'FIELD_CHANGED' } })).toBe(0)

    const detail = await issues.getIssue(owner, 'OVF', created.number)
    expect(detail.members.find((m) => m.id === an.id)).toMatchObject({ name: 'Nguyễn An', former: true })
    // sửa trường khác không làm mất tên An trong searchText
    await issues.updateIssue(owner, 'OVF', created.number, { values: { [note.key]: 'x' } })
    const list = await issueList.listIssues(owner, 'OVF', { q: 'nguyen an' })
    expect(list.total).toBe(1)
    // lọc theo An vẫn ra bug
    expect((await issueList.listIssues(owner, 'OVF', { f: { [f.key]: [an.id] } })).total).toBe(1)
    // không chọn lại được người đã rời
    await expect(issues.updateIssue(owner, 'OVF', created.number, { values: { [f.key]: an.id } })).rejects.toThrow()
    // người không còn được nhắc ở bug nào thì không xuất hiện
    expect((await members.listFormerMembers(p.id)).map((m) => m.id)).toEqual([an.id])
    await issues.updateIssue(owner, 'OVF', created.number, { values: { [f.key]: null } })
    expect(await members.listFormerMembers(p.id)).toEqual([])
  })
})

describe('archive (D10)', () => {
  it('dự án archive: chỉ đọc, ghi → PROJECT_ARCHIVED; bỏ lưu trữ được', async () => {
    const owner = await makeUser()
    await makeProject(owner, { key: 'OVF' })
    await projects.archiveProject(owner, 'OVF')
    await expect(fields.getTemplate(owner, 'OVF')).resolves.toBeTruthy()
    await expect(
      fields.createField(owner, 'OVF', { label: 'X', type: 'TEXT', required: false, showInList: true, rememberValue: false }),
    ).rejects.toMatchObject({ code: 'PROJECT_ARCHIVED' })
    await projects.updateProject(owner, 'OVF', { archived: false })
    await expect(
      fields.createField(owner, 'OVF', { label: 'X', type: 'TEXT', required: false, showInList: true, rememberValue: false }),
    ).resolves.toBeTruthy()
  })
})

describe('fields', () => {
  const base = { required: false, showInList: true, rememberValue: false }

  it('thêm / sửa / sắp xếp / archive trường', async () => {
    const owner = await makeUser()
    await makeProject(owner, { key: 'OVF' })
    const a = await fields.createField(owner, 'OVF', { ...base, label: 'Mức độ (Severity)', type: 'SELECT', options: [{ value: 'Low', color: '#000000' }] })
    expect(a.key).toBe('muc_do_severity')
    const b = await fields.createField(owner, 'OVF', { ...base, label: 'Mức độ (Severity)', type: 'TEXT' })
    expect(b.key).toBe('muc_do_severity_2')
    const c = await fields.createField(owner, 'OVF', { ...base, label: 'Title', type: 'TEXT' })
    expect(c.key).toBe('title_2') // key dành riêng

    const renamed = await fields.updateField(owner, 'OVF', a.id, { label: 'Severity' })
    expect(renamed).toMatchObject({ key: 'muc_do_severity', label: 'Severity' })

    await fields.reorderFields(owner, 'OVF', [c.id, a.id, b.id])
    expect((await fields.getTemplate(owner, 'OVF')).fields.map((f) => f.id)).toEqual([c.id, a.id, b.id])

    await fields.archiveField(owner, 'OVF', b.id)
    expect((await fields.getTemplate(owner, 'OVF')).fields.map((f) => f.id)).toEqual([c.id, a.id])
    expect((await fields.getTemplate(owner, 'OVF', { includeArchived: true })).fields).toHaveLength(3)
  })

  it('SELECT không có option → lỗi; đổi type khi đã có dữ liệu → FIELD_HAS_DATA', async () => {
    const owner = await makeUser()
    const p = await makeProject(owner, { key: 'OVF' })
    await expect(fields.createField(owner, 'OVF', { ...base, label: 'S', type: 'SELECT', options: [] })).rejects.toMatchObject({ code: 'VALIDATION' })
    const f = await fields.createField(owner, 'OVF', { ...base, label: 'Note', type: 'TEXT' })
    await fields.updateField(owner, 'OVF', f.id, { type: 'TEXTAREA' }) // chưa có dữ liệu → được
    const st = await prisma.status.findFirstOrThrow({ where: { projectId: p.id } })
    await prisma.issue.create({ data: { projectId: p.id, number: 1, title: 'x', statusId: st.id, reporterId: owner.id, values: { note: 'hi' } } })
    await expect(fields.updateField(owner, 'OVF', f.id, { type: 'TEXT' })).rejects.toMatchObject({ code: 'FIELD_HAS_DATA' })
  })

  it('xoá option đang dùng → OPTION_IN_USE; gộp sang option khác thì cập nhật bug', async () => {
    const owner = await makeUser()
    const p = await makeProject(owner, { key: 'OVF' })
    const f = await fields.createField(owner, 'OVF', {
      ...base,
      label: 'Priority',
      type: 'SELECT',
      options: [
        { value: 'Low', color: '#000000' },
        { value: 'Lowest', color: '#000000' },
      ],
    })
    const st = await prisma.status.findFirstOrThrow({ where: { projectId: p.id } })
    const issue = await prisma.issue.create({ data: { projectId: p.id, number: 1, title: 'x', statusId: st.id, reporterId: owner.id, values: { priority: 'Lowest' } } })
    const err = await fields.updateField(owner, 'OVF', f.id, { options: [{ value: 'Low', color: '#000000' }] }).catch((e) => e)
    expect(err).toMatchObject({ code: 'OPTION_IN_USE', details: { usage: { Lowest: 1 } } })
    await fields.updateField(owner, 'OVF', f.id, { options: [{ value: 'Low', color: '#000000' }], mergeOptions: { Lowest: 'Low' } })
    expect((await prisma.issue.findUniqueOrThrow({ where: { id: issue.id } })).values).toEqual({ priority: 'Low' })
  })
})

describe('statuses', () => {
  it('thêm / sửa / sắp xếp / mặc định; chặn xoá khi còn bug → 409', async () => {
    const owner = await makeUser()
    const p = await makeProject(owner, { key: 'OVF' })
    const s = await statuses.createStatus(owner, 'OVF', { name: 'Blocked', color: '#ef4444', category: 'IN_PROGRESS' })
    await expect(statuses.createStatus(owner, 'OVF', { name: 'blocked', color: '#ef4444', category: 'OPEN' })).rejects.toMatchObject({ code: 'CONFLICT' })
    await statuses.updateStatus(owner, 'OVF', s.id, { isDefault: true })
    const list = await statuses.listStatuses(owner, 'OVF')
    expect(list.filter((x) => x.isDefault).map((x) => x.id)).toEqual([s.id])

    const ids = list.map((x) => x.id).reverse()
    await statuses.reorderStatuses(owner, 'OVF', ids)
    expect((await statuses.listStatuses(owner, 'OVF')).map((x) => x.id)).toEqual(ids)

    await expect(statuses.deleteStatus(owner, 'OVF', s.id)).rejects.toMatchObject({ code: 'STATUS_DEFAULT' })
    const other = list.find((x) => x.id !== s.id)!
    await prisma.issue.create({ data: { projectId: p.id, number: 1, title: 'x', statusId: other.id, reporterId: owner.id } })
    const err = await statuses.deleteStatus(owner, 'OVF', other.id).catch((e) => e)
    expect(err).toMatchObject({ code: 'STATUS_IN_USE', status: 409 })
  })
})

describe('template JSON (D12)', () => {
  it('xuất rồi nhập vào dự án khác: thêm key mới, bỏ qua key đã có, gộp trạng thái theo tên', async () => {
    const owner = await makeUser()
    await makeProject(owner, { key: 'SRC', template: 'web-qa' })
    await makeProject(owner, { key: 'DST', template: 'bug-report' })
    const json = await templates.exportTemplate(owner, 'SRC')
    expect(json.fields).toHaveLength(14)
    const r = await templates.importTemplate(owner, 'DST', JSON.parse(JSON.stringify(json)), 'vi')
    expect(r.skippedFields.sort()).toEqual(['actual_result', 'evidence', 'expected_result', 'test_date'])
    expect(r.addedFields).toContain('priority')
    expect(r.addedStatuses).toEqual(["Won't fix"])
    await expect(templates.importTemplate(owner, 'DST', { foo: 1 }, 'vi')).rejects.toMatchObject({ code: 'VALIDATION' })
  })
})

describe('D56 trang chủ', () => {
  it('homeFeed + mineCount: chỉ bug ở dự án mình là thành viên; "giao cho tôi" bỏ bug đã xong', async () => {
    const me = await makeUser()
    const other = await makeUser()
    const mine = await makeProject(me, { key: 'MIN', template: 'blank' })
    await makeProject(other, { key: 'OTH', template: 'blank' })
    const a = await issues.createIssue(me, 'MIN', { title: 'Bug giao cho tôi', assigneeId: me.id, values: {} })
    await issues.createIssue(me, 'MIN', { title: 'Bug chưa giao', values: {} })
    await issues.createIssue(other, 'OTH', { title: 'Bug dự án khác', assigneeId: other.id, values: {} })

    const feed = await projects.homeFeed(me)
    expect(feed.assignedTotal).toBe(1)
    expect(feed.assigned.map((i) => i.code)).toEqual([`MIN-${a.number}`])
    expect(feed.latest.map((i) => i.title).sort()).toEqual(['Bug chưa giao', 'Bug giao cho tôi'])
    expect((await projects.listProjectsWithStats(me))[0]).toMatchObject({ key: 'MIN', openCount: 2, mineCount: 1 })

    const done = await prisma.status.findFirstOrThrow({ where: { projectId: mine.id, category: 'DONE' } })
    await issues.updateIssue(me, 'MIN', a.number, { statusId: done.id })
    expect((await projects.homeFeed(me)).assignedTotal).toBe(0)
    expect((await projects.listProjectsWithStats(me))[0]).toMatchObject({ mineCount: 0 })
  })
})

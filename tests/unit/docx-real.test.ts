import { describe, expect, it } from 'vitest'
import { groupBlocks, type DocxNode } from '@/lib/docx/read'
import { suggestOption } from '@/lib/excel/suggest'

// D55 — các ca gặp trong file thật "Ghi nhận lỗi Ovstem V1.docx" (98 bug, không heading, "- Trường :" gõ tay)
const p = (text: string, extra: Partial<{ list: boolean; images: string[] }> = {}): DocxNode => ({ kind: 'p', text, heading: false, list: false, images: [], ...extra })
const L = (text: string) => p(text, { list: true })

function bug(id: string, title: string, more: DocxNode[] = []): DocxNode[] {
  return [p(`-  Bug ID : ${id}`), p('- Module: STEM Game'), p(`- Title   : ${title}`), p('- Steps : \t'), ...more, p('- Severity : Low'), p('- Evidence :'), p('', { images: [`r${id}`] }), p('')]
}

describe('docx file thật ovstem (D55)', () => {
  it('bước có dấu ":" trong danh sách Word không thành cột mới', () => {
    const { labels, blocks } = groupBlocks([
      ...bug('01', 'Đường viền đứt nét', [
        L('Truy cập bài học: https://ovstem.com/k12/x'),
        L('Mở Màn 3: Đến đúng giờ hẹn.'),
        L('Thiết lập các tham số:'),
        L('v1 = 2.3 m/s'),
      ]),
    ])
    expect(labels).toEqual(['Bug ID', 'Module', 'Title', 'Steps', 'Severity', 'Evidence'])
    expect(blocks[0].fields.get('Steps')).toBe('Truy cập bài học: https://ovstem.com/k12/x\nMở Màn 3: Đến đúng giờ hẹn.\nThiết lập các tham số:\nv1 = 2.3 m/s')
  })

  it('dòng thường "Nút 1: …" sau Actual Result được nối vào giá trị', () => {
    const { labels, blocks } = groupBlocks([p('- Bug ID : 01'), p('- Actual Result: Sai ngôn ngữ'), p('Nút 1: Z = 12'), p('Nút 2: Z = 8'), p('- Severity : Low')])
    expect(labels).toEqual(['Bug ID', 'Actual Result', 'Severity'])
    expect(blocks[0].fields.get('Actual Result')).toBe('Sai ngôn ngữ\nNút 1: Z = 12\nNút 2: Z = 8')
  })

  it('"- Device: " rỗng rồi "- Device: iPhone" → một bug, lấy giá trị sau', () => {
    const { blocks } = groupBlocks([p('- Bug ID : 04'), p('- Device: '), p('- Device: iPhone 15'), p('- Day: 7/11')])
    expect(blocks).toHaveLength(1)
    expect(blocks[0].fields.get('Device')).toBe('iPhone 15')
  })

  it('bug trước thiếu dòng Bug ID → "Bug ID" kế tiếp vẫn mở bug mới, ảnh theo đúng bug', () => {
    const nodes = [...bug('03', 'A'), p('Module: Thanh Header', { list: true }), p('Title: Đề xuất UI', { list: true }), p('', { images: ['rx'] }), ...bug('01', 'B')]
    const { blocks } = groupBlocks(nodes)
    expect(blocks.map((b) => b.fields.get('Title'))).toEqual(['A', 'Đề xuất UI', 'B'])
    expect(blocks.map((b) => b.fields.get('Bug ID') ?? null)).toEqual(['03', null, '01'])
    expect(blocks.map((b) => b.images)).toEqual([['r03'], ['rx'], ['r01']])
  })

  it('trạng thái chép nguyên quy trình → gợi ý đoạn đầu', () => {
    const opts = ['New', 'In progress', 'Fixed', 'Closed']
    expect(suggestOption('New → Open → In Progress → Fixed → Retest → Closed', opts)).toBe('New')
    expect(suggestOption('New /', opts)).toBe('New')
    expect(suggestOption('New →', opts)).toBe('New')
    expect(suggestOption('Retest', opts)).toBeUndefined()
  })
})

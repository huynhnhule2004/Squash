import JSZip from 'jszip'

// Tạo file .docx thật (OOXML tối thiểu Word mở được) cho test import Word (D51) — dữ liệu tự soạn.

export type DocItem =
  | { h: string } // đoạn Heading 2
  | { p: string; list?: boolean } // đoạn thường (list = danh sách tự động của Word, không có ký tự "-")
  | { img: Buffer; ext?: 'png' | 'jpeg' }
  | { table: string[][] }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function run(text: string) {
  return text
    .split('\n')
    .map((line, i) => `${i ? '<w:r><w:br/></w:r>' : ''}<w:r><w:t xml:space="preserve">${esc(line)}</w:t></w:r>`)
    .join('')
}

export async function buildDocx(items: DocItem[]): Promise<Buffer> {
  const zip = new JSZip()
  const rels: string[] = []
  let n = 0
  const body = items
    .map((it) => {
      if ('h' in it) return `<w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr>${run(it.h)}</w:p>`
      if ('p' in it)
        return `<w:p>${it.list ? '<w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>' : ''}${run(it.p)}</w:p>`
      if ('img' in it) {
        n++
        const ext = it.ext ?? 'png'
        zip.file(`word/media/image${n}.${ext}`, it.img)
        rels.push(`<Relationship Id="rIdImg${n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image${n}.${ext}"/>`)
        return `<w:p><w:r><w:drawing><wp:inline><wp:extent cx="952500" cy="952500"/><wp:docPr id="${n}" name="Picture ${n}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${n}" name="image${n}.${ext}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdImg${n}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="952500" cy="952500"/></a:xfrm><a:prstGeom prst="rect"/></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`
      }
      return `<w:tbl>${it.table.map((r) => `<w:tr>${r.map((c) => `<w:tc><w:p>${run(c)}</w:p></w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`
    })
    .join('')
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
  )
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
  )
  zip.file(
    'word/_rels/document.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}<Relationship Id="rIdLink" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com" TargetMode="External"/></Relationships>`,
  )
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${body}<w:sectPr/></w:body></w:document>`,
  )
  return Buffer.from(await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' }))
}

export const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)
export const PNG_B = Buffer.concat([PNG, Buffer.from([1])])

/** Bộ bug mẫu dạng ovstem C1 (template C): 3 bug, heading "Bug N: …", "- Field: value", ảnh, bước nhiều dòng. */
export function ovstemSample(): DocItem[] {
  return [
    { p: 'BÁO CÁO KIỂM THỬ – VÒNG C1' },
    { p: 'Người test: QA team · Ngày: 10/12/2026' },
    { img: PNG_B }, // logo ở phần mở đầu — không thuộc bug nào
    { h: 'Bug 1: Tràn chữ ở nút Đăng ký' },
    { p: '- Module: Đăng ký' },
    { p: '- Steps:' },
    { p: '1. Mở trang /register' },
    { p: 'Bước 2: Đổi ngôn ngữ sang Tiếng Việt' },
    { p: '- Expected result: Chữ nằm gọn trong nút' },
    { p: '- Actual result: Chữ "Đăng ký tài khoản" tràn ra ngoài' },
    { p: '- Severity: High' },
    { p: '- Environment: Chrome 131, ẩn danh + xoá cache' },
    { p: '- Data (URL): https://staging.example.com/register' },
    { p: '- Test date: 10/12/2026' },
    { p: '- Evidence:' },
    { img: PNG },
    { p: '- Round: C1' },
    { h: 'Bug 2: Không gửi được form liên hệ' },
    { p: 'Module: Liên hệ', list: true },
    { p: 'Steps: Điền đủ thông tin rồi bấm Gửi', list: true },
    { p: 'Expected result: Hiện thông báo thành công', list: true },
    { p: 'Actual result: Lỗi 500, không có thông báo', list: true },
    { p: 'Severity: Critical', list: true },
    { p: 'Evidence:', list: true },
    { img: PNG },
    { img: PNG_B },
    { p: 'Status note: Lưu ý: chỉ lỗi khi đính kèm file', list: true },
    { p: 'Round: C2', list: true },
    { h: 'Bug 3: Ảnh đại diện bị méo' },
    { p: '- Module: Hồ sơ' },
    { p: '- Steps: Tải ảnh 3:4 lên' },
    { p: '- Expected result: Ảnh cắt vuông giữa' },
    { p: '- Actual result: Ảnh bị kéo giãn' },
    { p: '- Severity: Low' },
    { p: '- Round: C1' },
    { p: '' },
  ]
}

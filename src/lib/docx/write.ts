import JSZip from 'jszip'
import { imageSize } from './image-size'

// D58 — ghi .docx danh sách bug: mỗi bug một tiêu đề (Heading 2) + các dòng "- Trường: giá trị" + ảnh nhúng.
// Cùng định dạng mà lib/docx/read.ts đọc được → file export import ngược lại được (vòng tròn như D7 với Excel).
// Viết OOXML tối thiểu bằng jszip (đã có), không thêm thư viện.

export type DocxImage = { data: Buffer; mime: string }
export type DocxField = { label: string; value: string }
export type DocxBug = {
  title: string
  fields: DocxField[]
  /** Trường ảnh: nhãn + ảnh nhúng; `links` = ảnh không nhúng được (quá giới hạn / mất file) → ghi link */
  imageFields: { label: string; images: DocxImage[]; links: string[] }[]
}
export type DocxDocument = { title: string; subtitle: string; note?: string; bugs: DocxBug[] }

const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/gif': 'gif', 'image/webp': 'webp' }
const EMU_PER_PX = 9525 // 96 dpi
const MAX_W_EMU = 5_943_600 // 6,5 inch — vừa trang A4 lề 2,54 cm
const MAX_H_EMU = 7_315_200 // 8 inch

const esc = (s: string) =>
  s
    // bỏ ký tự điều khiển XML không cho phép
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

/** Chữ nhiều dòng trong MỘT đoạn (xuống dòng mềm) — để bộ đọc coi cả giá trị là một trường. */
function runs(text: string, opts: { bold?: boolean; color?: string; size?: number } = {}) {
  const inner = `${opts.bold ? '<w:b/>' : ''}${opts.color ? `<w:color w:val="${opts.color}"/>` : ''}${opts.size ? `<w:sz w:val="${opts.size}"/><w:szCs w:val="${opts.size}"/>` : ''}`
  const rPr = inner ? `<w:rPr>${inner}</w:rPr>` : ''
  return text
    .split(/\r?\n/)
    .map((line, i) => `${i ? `<w:r>${rPr}<w:br/></w:r>` : ''}<w:r>${rPr}<w:t xml:space="preserve">${esc(line)}</w:t></w:r>`)
    .join('')
}

const para = (inner: string, style?: string) => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}${inner}</w:p>`

function fieldPara(label: string, value: string) {
  return para(`${runs(`- ${label}: `, { bold: true })}${runs(value)}`)
}

function drawing(rid: string, id: number, cx: number, cy: number) {
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Picture ${id}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="image${id}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`
}

/** Khung ảnh: giữ tỉ lệ, không vượt bề rộng trang; không đọc được kích thước → 4:3. */
export function fitEmu(data: Buffer) {
  const s = imageSize(data) ?? { width: 800, height: 600 }
  let cx = s.width * EMU_PER_PX
  let cy = s.height * EMU_PER_PX
  const k = Math.min(1, MAX_W_EMU / cx, MAX_H_EMU / cy)
  cx = Math.max(1, Math.round(cx * k))
  cy = Math.max(1, Math.round(cy * k))
  return { cx, cy }
}

export async function writeDocx(doc: DocxDocument, onBug?: (done: number, total: number) => Promise<void>): Promise<Buffer> {
  const zip = new JSZip()
  const rels: string[] = []
  const usedExt = new Set<string>()
  // Không dùng style Title: lib/docx/read coi Title là heading → tiêu đề tài liệu sẽ thành một bug thừa khi import lại
  const body: string[] = [para(runs(doc.title, { bold: true, size: 36 })), para(runs(doc.subtitle, { color: '666666' }))]
  if (doc.note) body.push(para(runs(doc.note, { color: 'B45309' })))
  let imgN = 0
  for (let i = 0; i < doc.bugs.length; i++) {
    const b = doc.bugs[i]
    // "Bug N: tiêu đề" — bộ đọc cắt đúng tiền tố "Bug N:" → tiêu đề giữ nguyên khi import lại, kể cả tiêu đề
    // tự nó bắt đầu bằng "Lỗi 500 …" (nếu để trơn, bộ đọc sẽ cắt nhầm "Lỗi 500").
    body.push(para(runs(`Bug ${i + 1}: ${b.title}`), 'Heading2'))
    // Trường trống bỏ qua: "- X:" rỗng bị bộ đọc hiểu là mở đầu giá trị nhiều dòng
    for (const f of b.fields) if (f.value.trim()) body.push(fieldPara(f.label, f.value))
    for (const f of b.imageFields) {
      if (!f.images.length && !f.links.length) continue
      body.push(fieldPara(f.label, ''))
      for (const img of f.images) {
        const ext = EXT[img.mime]
        if (!ext) continue
        imgN++
        usedExt.add(ext)
        const rid = `rIdImg${imgN}`
        zip.file(`word/media/image${imgN}.${ext}`, img.data)
        rels.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image${imgN}.${ext}"/>`)
        const { cx, cy } = fitEmu(img.data)
        body.push(`<w:p>${drawing(rid, imgN, cx, cy)}</w:p>`)
      }
      for (const url of f.links) body.push(para(runs(url, { color: '2563EB' })))
    }
    if (onBug && (i % 50 === 49 || i === doc.bugs.length - 1)) await onBug(i + 1, doc.bugs.length)
  }

  const imgTypes = [...usedExt].map((e) => `<Default Extension="${e}" ContentType="image/${e}"/>`).join('')
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${imgTypes}<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
  )
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
  )
  zip.file(
    'word/_rels/document.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${rels.join('')}</Relationships>`,
  )
  zip.file('word/styles.xml', STYLES)
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  )
  return Buffer.from(await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } }))
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="360" w:after="120"/><w:pBdr><w:bottom w:val="single" w:sz="4" w:space="4" w:color="D4D4D4"/></w:pBdr><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:color w:val="C2410C"/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr></w:style></w:styles>`

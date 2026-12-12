// D50 — markdown tối giản cho bài tri thức. Thuần, không HTML: parse thành cây token rồi React dựng.
// Hỗ trợ: đoạn, xuống dòng, **đậm**, *nghiêng*, `code`, danh sách "- " / "1. ", link http(s), mã bug KEY-n.

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'bold'; c: Inline[] }
  | { t: 'italic'; c: Inline[] }
  | { t: 'code'; v: string }
  | { t: 'link'; href: string; v: string }
  | { t: 'bug'; key: string; number: number; v: string }
  | { t: 'br' }

export type Block = { t: 'p'; c: Inline[] } | { t: 'ul'; items: Inline[][] } | { t: 'ol'; items: Inline[][] }

const URL_RE = /https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"]/y
const BUG_RE = /([A-Z][A-Z0-9]{1,5})-(\d{1,9})(?![\w-])/y

/** Chỉ nhận link http(s) — chặn javascript:, data:… */
export function safeHref(href: string): string | null {
  try {
    const u = new URL(href)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null
  } catch {
    return null
  }
}

function pushText(out: Inline[], v: string) {
  const last = out[out.length - 1]
  if (last?.t === 'text') last.v += v
  else out.push({ t: 'text', v })
}

/** Inline: `projectKey` — chỉ mã bug của chính dự án mới thành link. */
export function parseInline(src: string, projectKey?: string, depth = 0): Inline[] {
  const out: Inline[] = []
  let i = 0
  while (i < src.length) {
    const ch = src[i]
    const prevWord = i > 0 && /[\p{L}\p{N}_]/u.test(src[i - 1])

    if (ch === '\n') {
      out.push({ t: 'br' })
      i++
      continue
    }
    if (ch === '`') {
      const end = src.indexOf('`', i + 1)
      if (end > i + 1) {
        out.push({ t: 'code', v: src.slice(i + 1, end) })
        i = end + 1
        continue
      }
    }
    if (depth < 3 && src.startsWith('**', i)) {
      const end = src.indexOf('**', i + 2)
      if (end > i + 2) {
        out.push({
          t: 'bold',
          c: parseInline(src.slice(i + 2, end), projectKey, depth + 1),
        })
        i = end + 2
        continue
      }
    }
    if (depth < 3 && (ch === '*' || ch === '_') && !prevWord && src[i + 1] && !/\s/.test(src[i + 1])) {
      const end = src.indexOf(ch, i + 1)
      if (end > i + 1 && !/\s/.test(src[end - 1]) && !(ch === '_' && /[\p{L}\p{N}]/u.test(src[end + 1] ?? ''))) {
        out.push({
          t: 'italic',
          c: parseInline(src.slice(i + 1, end), projectKey, depth + 1),
        })
        i = end + 1
        continue
      }
    }
    if (ch === 'h' && !prevWord) {
      URL_RE.lastIndex = i
      const m = URL_RE.exec(src)
      if (m) {
        const href = safeHref(m[0])
        if (href) {
          out.push({ t: 'link', href, v: m[0] })
          i += m[0].length
          continue
        }
      }
    }
    if (projectKey && !prevWord && /[A-Z]/.test(ch)) {
      BUG_RE.lastIndex = i
      const m = BUG_RE.exec(src)
      if (m && m[1] === projectKey) {
        out.push({ t: 'bug', key: m[1], number: Number(m[2]), v: m[0] })
        i += m[0].length
        continue
      }
    }
    pushText(out, ch)
    i++
  }
  return out
}

const UL = /^\s*[-*]\s+(.*)$/
const OL = /^\s*\d{1,3}[.)]\s+(.*)$/

export function parseMarkdown(src: string, projectKey?: string): Block[] {
  const lines = src.replace(/\r\n?/g, '\n').split('\n')
  const blocks: Block[] = []
  let para: string[] = []
  const flush = () => {
    if (para.length) blocks.push({ t: 'p', c: parseInline(para.join('\n'), projectKey) })
    para = []
  }
  for (const line of lines) {
    const ul = UL.exec(line)
    const ol = ul ? null : OL.exec(line)
    if (ul || ol) {
      flush()
      const kind = ul ? 'ul' : 'ol'
      const item = parseInline((ul ?? ol)![1], projectKey)
      const last = blocks[blocks.length - 1]
      if (last?.t === kind) last.items.push(item)
      else blocks.push(kind === 'ul' ? { t: 'ul', items: [item] } : { t: 'ol', items: [item] })
    } else if (!line.trim()) {
      flush()
    } else {
      // dòng thường ngay sau danh sách → đoạn mới
      para.push(line)
    }
  }
  flush()
  return blocks
}

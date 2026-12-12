import { NextResponse, type NextRequest } from 'next/server'
import { handleGithubWebhook } from '@/lib/services/github-webhook'

const MAX_BODY = 5 * 1024 * 1024 // byte — sự kiện issues / comment nhỏ hơn nhiều; GitHub giới hạn 25MB

/** Đọc body theo luồng, dừng ngay khi vượt giới hạn (kể cả request chunked không có Content-Length). */
async function readLimited(req: NextRequest): Promise<string | null> {
  if (!req.body) return ''
  const reader = req.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > MAX_BODY) {
      await reader.cancel().catch(() => undefined)
      return null
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/** D59 — webhook GitHub App. Không cần đăng nhập (proxy bỏ qua route này): xác thực bằng chữ ký HMAC. */
export async function POST(req: NextRequest) {
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY) return NextResponse.json({ result: 'too-large' }, { status: 413 })
  const rawBody = await readLimited(req)
  if (rawBody === null) return NextResponse.json({ result: 'too-large' }, { status: 413 })
  try {
    const r = await handleGithubWebhook({
      event: req.headers.get('x-github-event'),
      deliveryId: req.headers.get('x-github-delivery'),
      signature: req.headers.get('x-hub-signature-256'),
      rawBody,
    })
    return NextResponse.json({ result: r.result }, { status: r.status })
  } catch (e) {
    console.error('[github] webhook lỗi:', e instanceof Error ? e.message : 'unknown')
    return NextResponse.json({ result: 'error' }, { status: 500 })
  }
}

import 'server-only'
import { NextResponse, type NextRequest } from 'next/server'
import { getLocale, getTranslations } from 'next-intl/server'
import { ZodError } from 'zod'
import { AppError, isAppError, type FieldErrors } from '@/lib/errors'
import { queryToObject } from '@/lib/query'
import { requireApiUser } from '@/lib/session'
import { decodeMessage } from '@/lib/validators/zod-i18n'

export type ApiUser = Awaited<ReturnType<typeof requireApiUser>>

type Params = Record<string, string | string[] | undefined>

export type HandlerCtx<P extends Params> = {
  req: NextRequest
  user: ApiUser
  params: P
  /** query → object; key lặp thành mảng; `f[severity]=High` → { f: { severity: ['High'] } } */
  searchParams: Record<string, unknown>
  json: () => Promise<unknown>
  locale: string
}

/** Chuyển URLSearchParams thành object (skill api-endpoint) — an toàn với __proto__ (lib/query). */
export function parseSearchParams(sp: URLSearchParams): Record<string, unknown> {
  return queryToObject(sp.entries())
}

function zodToFields(e: ZodError): FieldErrors {
  const fields: FieldErrors = {}
  for (const iss of e.issues) {
    const path = iss.path.map(String).join('.') || '_'
    if (fields[path]) continue
    const { key, params } = decodeMessage(iss.message)
    fields[path] = { key, params }
  }
  return fields
}

/**
 * Chuyển lỗi thành JSON `{ error: { code, message, fields?, details? } }` (SPEC §6, D25).
 * `message` và `fields` được dịch theo locale của request. Lỗi lạ → 500 INTERNAL (không lộ chi tiết).
 */
export async function toResponse(e: unknown): Promise<NextResponse> {
  let err: AppError
  if (isAppError(e)) err = e
  else if (e instanceof ZodError) err = AppError.validation(zodToFields(e))
  else if (prismaCode(e) === 'P2002') err = new AppError('CONFLICT', 'errors.conflict')
  else if (prismaCode(e) === 'P2025') err = AppError.notFound()
  else if (e instanceof SyntaxError) err = new AppError('VALIDATION', 'errors.invalidJson')
  else {
    console.error(e)
    err = new AppError('INTERNAL', 'errors.internal')
  }
  const t = await getTranslations()
  const tr = (key: string, params?: Record<string, string | number>) => (t.has(key) ? t(key, params) : key)
  const fields = err.fields
    ? Object.fromEntries(Object.entries(err.fields).map(([k, v]) => [k, tr(v.key, v.params)]))
    : undefined
  return NextResponse.json(
    {
      error: {
        code: err.code,
        message: tr(err.messageKey, err.params),
        ...(fields ? { fields } : {}),
        ...(err.details ? { details: err.details } : {}),
      },
    },
    { status: err.status },
  )
}

function prismaCode(e: unknown): string | undefined {
  return typeof e === 'object' && e !== null && 'code' in e && typeof (e as { code: unknown }).code === 'string'
    ? (e as { code: string }).code
    : undefined
}

/**
 * Bọc Route Handler: lấy session (401 nếu không có), await params, parse query,
 * bắt AppError / ZodError / Prisma → JSON lỗi chuẩn. Trả object → JSON; trả Response → giữ nguyên.
 */
export function handler<P extends Params = Params>(
  fn: (ctx: HandlerCtx<P>) => Promise<unknown>,
  opts: { status?: number } = {},
) {
  return async (req: NextRequest, context: { params: Promise<P> }) => {
    try {
      const user = await requireApiUser()
      const params = (await context?.params) ?? ({} as P)
      const result = await fn({
        req,
        user,
        params,
        searchParams: parseSearchParams(req.nextUrl.searchParams),
        json: () => req.json(),
        locale: await getLocale(),
      })
      if (result instanceof Response) return result
      if (result === undefined) return new NextResponse(null, { status: 204 })
      const status = Object.hasOwn(opts, 'status') && typeof opts.status === 'number' ? opts.status : 200
      return NextResponse.json(result, { status })
    } catch (e) {
      return toResponse(e)
    }
  }
}

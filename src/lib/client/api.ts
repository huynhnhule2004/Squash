'use client'

// Gọi /api từ client: trả JSON hoặc ném ApiError có code + message đã dịch (D25) + fields + details.
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly fields?: Record<string, string>,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

export async function api<T = unknown>(
  path: string,
  init: { method?: string; body?: unknown; formData?: FormData; signal?: AbortSignal } = {},
): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, {
      method: init.method ?? (init.body !== undefined || init.formData ? 'POST' : 'GET'),
      headers: init.formData ? undefined : init.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: init.formData ?? (init.body !== undefined ? JSON.stringify(init.body) : undefined),
      signal: init.signal,
      credentials: 'same-origin',
    })
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') throw e
    throw new ApiError(0, 'NETWORK', '')
  }
  if (res.status === 204) return undefined as T
  const text = await res.text()
  let data: unknown = undefined
  try {
    data = text ? JSON.parse(text) : undefined
  } catch {
    data = undefined
  }
  if (!res.ok) {
    const err = (data as { error?: { code?: string; message?: string; fields?: Record<string, string>; details?: Record<string, unknown> } })?.error
    throw new ApiError(res.status, err?.code ?? 'INTERNAL', err?.message ?? '', err?.fields, err?.details)
  }
  return data as T
}

/** Thông báo lỗi để toast: message server đã dịch, hoặc fallback qua hàm dịch. */
export function errorMessage(e: unknown, t: (key: string) => string): string {
  if (e instanceof ApiError) {
    if (e.code === 'NETWORK') return t('errors.network')
    return e.message || t('errors.internal')
  }
  return t('errors.internal')
}

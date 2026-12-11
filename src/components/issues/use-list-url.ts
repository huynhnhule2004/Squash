'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useTransition } from 'react'

/** Bộ lọc nằm trên URL (SPEC §4.5): đọc / ghi query bằng router.replace, giữ nguyên key khác. */
export function useListUrl() {
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()
  const [pending, startTransition] = useTransition()

  const get = useCallback((k: string) => sp.get(k) ?? undefined, [sp])
  const getAll = useCallback((k: string) => sp.getAll(k), [sp])

  /** patch: null/undefined/[] = xoá key; mảng = lặp key. Đổi lọc thì về trang 1. */
  const update = useCallback(
    (patch: Record<string, string | string[] | null | undefined>, opts: { keepPage?: boolean } = {}) => {
      const next = new URLSearchParams(sp.toString())
      for (const [k, v] of Object.entries(patch)) {
        next.delete(k)
        if (v === null || v === undefined || v === '') continue
        if (Array.isArray(v)) v.forEach((x) => next.append(k, x))
        else next.set(k, v)
      }
      if (!opts.keepPage && !('page' in patch)) next.delete('page')
      const qs = next.toString()
      startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }))
    },
    [sp, pathname, router],
  )

  const clear = useCallback(() => {
    startTransition(() => router.replace(pathname, { scroll: false }))
  }, [pathname, router])

  return { sp, get, getAll, update, clear, pending }
}

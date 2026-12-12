'use client'

import { useEffect, useState } from 'react'

/**
 * D52/D53 — mở từ thông báo (`…#c-<id>`): cuộn tới bình luận + trả id để tô sáng.
 * `router.push` của Next đổi URL bằng pushState (không bắn `hashchange`) và có thể đổi SAU khi trang mới
 * đã mount → đọc hash ngay, khi `hashchange` / `popstate`, và thử lại vài khung hình (tối đa ~1,5 giây)
 * cho tới khi thấy hash và phần tử bình luận.
 */
export function useCommentHash(dep: unknown): string | null {
  const [focused, setFocused] = useState<string | null>(null)
  useEffect(() => {
    let tries = 0
    let raf = 0
    const go = () => {
      const id = window.location.hash.startsWith('#c-') ? window.location.hash.slice(3) : null
      const el = id ? document.getElementById(`c-${id}`) : null
      if (id && el) {
        el.scrollIntoView({ block: 'center' })
        setFocused(id)
        return
      }
      if (++tries < 90) raf = requestAnimationFrame(go)
    }
    const again = () => {
      tries = 0
      cancelAnimationFrame(raf)
      go()
    }
    raf = requestAnimationFrame(go)
    window.addEventListener('hashchange', again)
    window.addEventListener('popstate', again)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('hashchange', again)
      window.removeEventListener('popstate', again)
    }
  }, [dep])
  return focused
}

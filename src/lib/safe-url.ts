/** Chỉ nhận đường dẫn nội bộ bắt đầu bằng một "/" — chống open redirect. */
export function safeCallbackUrl(url: string | null | undefined): string {
  if (!url || typeof url !== 'string') return '/'
  if (!url.startsWith('/') || url.startsWith('//') || url.startsWith('/\\')) return '/'
  if (url === '/login' || url.startsWith('/login?') || url === '/register') return '/'
  return url
}

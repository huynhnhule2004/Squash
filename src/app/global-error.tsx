'use client'

// Lỗi ở root layout (không có NextIntlClientProvider) — chuỗi song ngữ cố định, đọc ngôn ngữ trình duyệt.
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const en = typeof navigator !== 'undefined' && !navigator.language.toLowerCase().startsWith('vi')
  return (
    <html lang={en ? 'en' : 'vi'}>
      <body style={{ fontFamily: 'system-ui, sans-serif', display: 'grid', placeItems: 'center', minHeight: '100vh', margin: 0 }}>
        <div style={{ textAlign: 'center', padding: 24 }}>
          <h1 style={{ fontSize: 20 }}>{en ? 'Something went wrong' : 'Có lỗi xảy ra'}</h1>
          <button onClick={reset} style={{ marginTop: 12, padding: '6px 14px', borderRadius: 6, border: '1px solid #ccc', cursor: 'pointer' }}>
            {en ? 'Try again' : 'Thử lại'}
          </button>
        </div>
      </body>
    </html>
  )
}

import { getTranslations } from 'next-intl/server'
import { ColorBadge } from '@/components/common/color-badge'
import { LocaleSwitcher } from '@/components/layout/locale-switcher'
import { Logo } from '@/components/layout/logo'

// D56: ≥1024px chia 2 cột — trái là khối thương hiệu (câu giới thiệu + bảng bug mẫu, chỉ để minh hoạ), phải là form.
const SAMPLE = [
  { code: 'WEB-12', title: 'Nút Đăng ký tràn chữ trên iPhone SE', status: 'New', color: '#3b82f6', sev: 'High', sevColor: '#f97316' },
  { code: 'WEB-11', title: 'Ảnh đại diện bị méo trên Firefox', status: 'In Progress', color: '#eab308', sev: 'Medium', sevColor: '#eab308' },
  { code: 'WEB-10', title: 'Trang chủ tải chậm khi mạng 3G', status: 'Retest', color: '#14b8a6', sev: 'Low', sevColor: '#6b7280' },
  { code: 'WEB-9', title: 'OTP gửi sai ngôn ngữ', status: 'Closed', color: '#6b7280', sev: 'Critical', sevColor: '#dc2626' },
]

export default async function AuthLayout({ children }: LayoutProps<'/'>) {
  const t = await getTranslations('common')
  const tAuth = await getTranslations('auth')
  return (
    <div className="grid min-h-svh lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <aside className="relative hidden flex-col justify-between overflow-hidden border-r bg-muted/50 p-10 lg:flex">
        <Logo />
        <div className="grid max-w-lg gap-6">
          <div className="grid gap-3">
            <h2 className="text-3xl leading-tight font-semibold tracking-tight text-balance">{tAuth('heroTitle')}</h2>
            <p className="text-[15px] text-muted-foreground">{tAuth('heroSubtitle')}</p>
          </div>
          <div aria-label={tAuth('heroSample')} role="img" className="overflow-hidden rounded-lg border bg-card text-[13px] shadow-sm">
            {SAMPLE.map((r) => (
              <div key={r.code} className="flex h-[38px] items-center gap-3 border-b px-3 last:border-b-0" aria-hidden>
                <span className="w-14 shrink-0 font-mono text-xs text-muted-foreground">{r.code}</span>
                <span className="min-w-0 flex-1 truncate">{r.title}</span>
                <ColorBadge color={r.color}>{r.status}</ColorBadge>
                <ColorBadge color={r.sevColor}>{r.sev}</ColorBadge>
              </div>
            ))}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">{t('tagline')}</p>
      </aside>
      <div className="flex min-h-svh flex-col">
        <header className="flex items-center justify-between px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 sm:px-6">
          <span className="lg:invisible">
            <Logo />
          </span>
          <LocaleSwitcher />
        </header>
        <main className="flex flex-1 items-center justify-center px-4 pb-16">
          <div className="w-full max-w-sm">{children}</div>
        </main>
        <footer className="pb-6 text-center text-xs text-muted-foreground lg:hidden">{t('tagline')}</footer>
      </div>
    </div>
  )
}

import { getTranslations } from 'next-intl/server'
import { LocaleSwitcher } from '@/components/layout/locale-switcher'
import { Logo } from '@/components/layout/logo'

export default async function AuthLayout({ children }: LayoutProps<'/'>) {
  const t = await getTranslations('common')
  return (
    <div className="flex min-h-svh flex-col bg-muted/40">
      <header className="flex items-center justify-between px-4 py-3 sm:px-6">
        <Logo />
        <LocaleSwitcher />
      </header>
      <main className="flex flex-1 items-center justify-center px-4 pb-16">
        <div className="w-full max-w-sm">{children}</div>
      </main>
      <footer className="pb-6 text-center text-xs text-muted-foreground">{t('tagline')}</footer>
    </div>
  )
}

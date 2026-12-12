import { expect, test, type Page } from '@playwright/test'
import { buildDocx, ovstemSample } from '../fixtures/docx'

// D51 — import file Word bug report (template C) qua wizard import trên trình duyệt.
async function register(page: Page, name: string) {
  const email = `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`
  await page.goto('/register')
  await page.getByLabel('Họ tên').fill(name)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Mật khẩu').fill('matkhau123')
  await page.getByRole('button', { name: 'Đăng ký' }).click()
  await expect(page).toHaveURL('/', { timeout: 20_000 })
}

test('D51: import Word ovstem → 3 bug đủ trường + ảnh, tìm không dấu ra bug từ Word', async ({ page }) => {
  test.setTimeout(120_000)
  await register(page, 'Word Importer')
  const key = 'W' + Math.random().toString(36).replace(/[^a-z]/g, '').slice(0, 4).toUpperCase().padEnd(4, 'X')
  await page.getByRole('link', { name: 'Tạo dự án' }).first().click()
  await page.getByLabel('Tên dự án').fill('Ovstem')
  await page.getByLabel('Key').fill(key)
  await page.getByRole('radio', { name: /Bug report/ }).click()
  await page.getByRole('button', { name: 'Tạo dự án' }).click()
  await expect(page).toHaveURL(`/p/${key}`, { timeout: 20_000 })

  await page.goto(`/p/${key}/import`)
  await expect(page.getByText(/File Word: mỗi bug một khối/)).toBeVisible()
  await page.getByLabel('Chọn file .xlsx / .csv / .docx').setInputFiles({
    name: 'ovstem_C1.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: await buildDocx(ovstemSample()),
  })
  await expect(page.getByText('ovstem_C1.docx')).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText(/3 dòng/)).toBeVisible()
  await expect(page.getByText(/3 ảnh/)).toBeVisible()

  // bước 2 → 3 → 4 bằng nút Tiếp, dùng gợi ý mặc định
  for (let i = 0; i < 3; i++) {
    const next = page.getByRole('button', { name: 'Tiếp' })
    if (!(await next.isVisible().catch(() => false))) break
    await next.click()
  }
  const importBtn = page.getByRole('button', { name: /^Import \d+ bug$/ })
  await expect(importBtn).toHaveText('Import 3 bug', { timeout: 20_000 })
  await importBtn.click()
  await expect(page.getByText(/Đã nhập 3 bug/)).toBeVisible({ timeout: 30_000 })

  await page.goto(`/p/${key}/1`)
  await expect(page.getByRole('heading', { name: 'Tràn chữ ở nút Đăng ký' })).toBeVisible()
  await expect(page.getByText('Chrome 131, ẩn danh + xoá cache')).toBeVisible()
  await expect(page.locator('main img')).toHaveCount(1)
  await page.goto(`/p/${key}/2`)
  await expect(page.locator('main img')).toHaveCount(2)

  await page.goto(`/p/${key}?q=anh+dai+dien+meo`)
  await expect(page.getByText('1 bug', { exact: true })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole('cell', { name: 'Ảnh đại diện bị méo' })).toBeVisible()
})

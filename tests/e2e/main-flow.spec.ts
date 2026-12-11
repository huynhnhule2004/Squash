import { expect, test, type Page } from '@playwright/test'

// Luồng chính GĐ6 (SPEC §8): tạo dự án → log bug (dán ảnh) → tìm không dấu → export.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

async function register(page: Page, name: string) {
  const email = `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`
  await page.goto('/register')
  await page.getByLabel('Họ tên').fill(name)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Mật khẩu').fill('matkhau123')
  await page.getByRole('button', { name: 'Đăng ký' }).click()
  await expect(page).toHaveURL('/')
  return email
}

const randomKey = () => 'E' + Math.random().toString(36).replace(/[^a-z]/g, '').slice(0, 4).toUpperCase().padEnd(4, 'X')

async function pick(page: Page, id: string, option: string) {
  await page.locator(id).click()
  await page.getByRole('option', { name: option, exact: true }).click()
}

test('tạo dự án → log bug có ảnh → tìm "tran chu" → export xlsx + csv', async ({ page }) => {
  await register(page, 'Người Kiểm Thử E2E')
  const key = randomKey()

  // Trạng thái trống ở trang chủ
  await expect(page.getByText('Chưa có dự án nào')).toBeVisible()
  await page.getByRole('link', { name: 'Tạo dự án' }).first().click()
  await page.getByLabel('Tên dự án').fill('Dự án E2E')
  await page.getByLabel('Key').fill(key)
  await page.getByRole('radio', { name: /Web QA/ }).click()
  await page.getByRole('button', { name: 'Tạo dự án' }).click()
  await expect(page).toHaveURL(`/p/${key}`, { timeout: 20_000 })
  await expect(page.getByText('Dự án chưa có bug')).toBeVisible()

  // Log bug — form trống báo lỗi client
  await page.getByRole('link', { name: 'Log bug' }).first().click()
  await page.getByRole('button', { name: /^Lưu/ }).last().click()
  await expect(page.getByText('Bắt buộc nhập').first()).toBeVisible()

  await page.locator('#issue-title').fill('Tràn chữ ở nút Đăng ký')
  await pick(page, '#v-screen', 'Register')
  await page.locator('#v-steps_to_reproduce').fill('B1: mở /register')
  await page.locator('#v-expected_result').fill('Chữ gọn trong nút')
  await page.locator('#v-actual_result').fill('Chữ tràn ra ngoài')
  await pick(page, '#v-priority', 'High')
  await pick(page, '#v-type', 'Bug')
  // dán ảnh từ clipboard
  await page.locator('#issue-title').focus()
  await page.evaluate((b64) => {
    const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
    const dt = new DataTransfer()
    dt.items.add(new File([bin], 'image.png', { type: 'image/png' }))
    document.activeElement!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
  }, PNG)
  await expect(page.locator('ul[aria-label="File đính kèm"] img')).toHaveCount(1)
  await page.locator('#v-actual_result').press('Control+Enter')
  await expect(page).toHaveURL(`/p/${key}/1`)
  await expect(page.getByRole('heading', { name: 'Tràn chữ ở nút Đăng ký' })).toBeVisible()

  // Đổi Priority → lịch sử
  await page.locator('#e-priority').click()
  await page.getByRole('option', { name: 'Low', exact: true }).click()
  await expect(page.getByText(/đổi Priority từ High → Low/)).toBeVisible()

  // Tìm không dấu trong danh sách
  await page.goto(`/p/${key}`)
  const search = page.getByRole('searchbox')
  await search.fill('tran chu')
  await search.press('Enter')
  await expect(page).toHaveURL(/q=tran\+chu/)
  await expect(page.locator('tbody tr')).toHaveCount(1)
  await expect(page.getByText(`${key}-1`)).toBeVisible()

  // Ctrl+K toàn cục
  await page.keyboard.press('Control+k')
  await page.getByPlaceholder('Tìm bug trong mọi dự án…').last().fill(`${key}-1`)
  await expect(page.getByRole('option').first()).toContainText('Tràn chữ ở nút Đăng ký')
  await page.keyboard.press('Escape')

  // Export (theo bộ lọc hiện tại)
  await page.getByRole('button', { name: 'Export' }).click()
  const [xlsx] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'Excel (.xlsx)' }).click()])
  expect(xlsx.suggestedFilename()).toMatch(new RegExp(`^${key}-\\d{8}-\\d{4}\\.xlsx$`))
  await page.getByRole('button', { name: 'Export' }).click()
  const [csv] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'CSV (UTF-8)' }).click()])
  const text = await (await csv.createReadStream()).toArray().then((c) => Buffer.concat(c as Buffer[]).toString('utf8'))
  expect(text.charCodeAt(0)).toBe(0xfeff)
  expect(text).toContain('Tràn chữ ở nút Đăng ký')
})

test('log bug dạng modal từ danh sách (SPEC §5) → panel chi tiết mở bug mới', async ({ page }) => {
  await register(page, 'Modal Tester')
  const key = randomKey()
  await page.getByRole('link', { name: 'Tạo dự án' }).first().click()
  await page.getByLabel('Tên dự án').fill('Modal')
  await page.getByLabel('Key').fill(key)
  await page.getByRole('radio', { name: /Trống/ }).click()
  await page.getByRole('button', { name: 'Tạo dự án' }).click()
  await expect(page).toHaveURL(`/p/${key}`, { timeout: 20_000 })
  // bug đầu tiên qua trang /new để danh sách có bảng (nút Log bug ở đầu trang mở modal)
  await page.getByRole('button', { name: 'Log bug' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'Log bug' })).toBeVisible()
  await dialog.locator('#issue-title').fill('Bug từ modal')
  await dialog.locator('#issue-title').press('Control+Enter')
  await expect(page).toHaveURL(new RegExp(`/p/${key}\\?issue=1$`))
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Bug từ modal' })).toBeVisible()
  // Huỷ trong modal đóng modal, không rời trang
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Log bug' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Huỷ' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('tbody tr')).toHaveCount(1)
})

test('luồng chính bằng tiếng Anh: không có key thiếu dạng "issues.xxx"', async ({ page, context }) => {
  await context.addCookies([{ name: 'NEXT_LOCALE', value: 'en', url: 'http://localhost:3000' }])
  await page.goto('/register')
  await page.getByLabel('Full name').fill('E2E English')
  await page.getByLabel('Email').fill(`e2e-en-${Date.now()}@example.com`)
  await page.getByLabel('Password').fill('matkhau123')
  await page.getByRole('button', { name: 'Sign up' }).click()
  await expect(page).toHaveURL('/')
  const key = randomKey()
  await page.getByRole('link', { name: 'New project' }).first().click()
  await page.getByLabel('Project name').fill('EN project')
  await page.getByLabel('Key').fill(key)
  await page.getByRole('button', { name: 'Create project' }).click()
  await expect(page).toHaveURL(`/p/${key}`, { timeout: 20_000 })
  for (const path of [`/p/${key}`, `/p/${key}/new`, `/p/${key}/settings/template`, `/p/${key}/settings/statuses`, `/p/${key}/settings/members`, `/p/${key}/settings/github`, `/p/${key}/import`]) {
    await page.goto(path)
    const body = await page.locator('body').innerText()
    expect(body, path).not.toMatch(/\b(common|auth|nav|home|projects|members|template|statuses|issues|list|search|import|export|errors|fieldTypes|activity|github)\.[a-zA-Z]+\b/)
  }
})

test('D48: gõ tiêu đề gần giống → cảnh báo bug trùng (trang + modal), khác hẳn → không; vẫn lưu được', async ({ page }) => {
  await register(page, 'Dup Tester')
  const key = randomKey()
  await page.getByRole('link', { name: 'Tạo dự án' }).first().click()
  await page.getByLabel('Tên dự án').fill('Dup')
  await page.getByLabel('Key').fill(key)
  await page.getByRole('radio', { name: /Trống/ }).click()
  await page.getByRole('button', { name: 'Tạo dự án' }).click()
  await expect(page).toHaveURL(`/p/${key}`, { timeout: 20_000 })

  await page.goto(`/p/${key}/new`)
  await page.locator('#issue-title').fill('Tràn chữ ở nút Đăng ký trên màn hình Register')
  await page.locator('#issue-title').press('Control+Enter')
  await expect(page).toHaveURL(`/p/${key}/1`)

  // trang /new: gõ không dấu, đảo thứ tự → cảnh báo có ${key}-1, link mở tab mới
  await page.goto(`/p/${key}/new`)
  await page.locator('#issue-title').pressSequentially('nut dang ky bi tran chu', { delay: 20 })
  const warn = page.getByRole('status').filter({ hasText: 'Có thể trùng với 1 bug đã có' })
  await expect(warn).toBeVisible()
  await expect(warn.getByRole('link', { name: new RegExp(`${key}-1`) })).toHaveAttribute('target', '_blank')
  // khác hẳn → cảnh báo biến mất
  await page.locator('#issue-title').fill('Sai màu biểu đồ doanh thu tháng')
  await expect(page.getByText('Có thể trùng với')).toHaveCount(0)
  // chỉ cảnh báo, không chặn: lưu bản gần giống vẫn được
  await page.locator('#issue-title').fill('Nút Đăng ký bị tràn chữ trên iPhone')
  await expect(warn).toBeVisible()
  await page.locator('#issue-title').press('Control+Enter')
  await expect(page).toHaveURL(`/p/${key}/2`)

  // modal từ danh sách cũng có cảnh báo
  await page.goto(`/p/${key}`)
  await page.getByRole('button', { name: 'Log bug' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.locator('#issue-title').fill('tran chu nut dang ky')
  await expect(dialog.getByText(/Có thể trùng với 2 bug đã có/)).toBeVisible()
})

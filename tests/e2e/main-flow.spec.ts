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
  await expect(page).toHaveURL('/', { timeout: 20_000 }) // bcrypt chậm khi nhiều worker chạy song song
  return email
}

const randomKey = () => 'E' + Math.random().toString(36).replace(/[^a-z]/g, '').slice(0, 4).toUpperCase().padEnd(4, 'X')

async function pick(page: Page, id: string, option: string) {
  await page.locator(id).click()
  await page.getByRole('option', { name: option, exact: true }).click()
}

test('tạo dự án → log bug có ảnh → tìm "tran chu" → export xlsx + csv', async ({ page }) => {
  test.setTimeout(90_000)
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
  await expect(page).toHaveURL(`/p/${key}/1`, { timeout: 20_000 }) // lần đầu mở trang chi tiết: dev server còn biên dịch
  await expect(page.getByRole('heading', { name: 'Tràn chữ ở nút Đăng ký' })).toBeVisible()

  // Đổi Priority → lịch sử
  await page.locator('#e-priority').click()
  await page.getByRole('option', { name: 'Low', exact: true }).click()
  await page.getByRole('tab', { name: /Lịch sử/ }).click()
  await expect(page.getByText(/đổi Priority từ High → Low/)).toBeVisible()

  // Tìm không dấu trong danh sách
  await page.goto(`/p/${key}`)
  const search = page.getByRole('searchbox')
  await search.fill('tran chu')
  await search.press('Enter')
  await expect(page).toHaveURL(/q=tran\+chu/)
  await expect(page.locator('tbody tr')).toHaveCount(1)
  await expect(page.locator('tbody').getByText(`${key}-1`)).toBeVisible()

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
  for (const path of [`/p/${key}`, `/p/${key}/new`, `/p/${key}/settings/template`, `/p/${key}/settings/statuses`, `/p/${key}/settings/members`, `/p/${key}/settings/github`, `/p/${key}/import`, `/p/${key}/knowledge`, `/p/${key}/knowledge/new`]) {
    await page.goto(path)
    const body = await page.locator('body').innerText()
    expect(body, path).not.toMatch(/\b(common|auth|nav|home|projects|members|template|statuses|issues|list|search|import|export|errors|fieldTypes|activity|github|annotate|knowledge|notifications)\.(?!com\b)[a-zA-Z]+\b/)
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

test('D49: chú thích ảnh — cắt, che mờ, khoanh, mũi tên, chữ, hoàn tác → thay ảnh gốc, lưu bug, mở lại ở chi tiết', async ({ page }) => {
  test.setTimeout(120_000)
  await register(page, 'Annotate Tester')
  const key = randomKey()
  await page.getByRole('link', { name: 'Tạo dự án' }).first().click()
  await page.getByLabel('Tên dự án').fill('Annotate')
  await page.getByLabel('Key').fill(key)
  await page.getByRole('radio', { name: /Web QA/ }).click()
  await page.getByRole('button', { name: 'Tạo dự án' }).click()
  await expect(page).toHaveURL(`/p/${key}`, { timeout: 20_000 })
  await page.goto(`/p/${key}/new`)

  // ảnh mẫu 1200×700 có dòng email "nhạy cảm"
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 1200
    c.height = 700
    const g = c.getContext('2d')!
    g.fillStyle = '#f3f4f6'
    g.fillRect(0, 0, 1200, 700)
    g.fillStyle = '#2563eb'
    g.fillRect(450, 300, 220, 60)
    g.fillStyle = '#111'
    g.font = '28px sans-serif'
    g.fillText('Email: khachhang.vip@congty.vn  Mật khẩu: 123456', 80, 120)
    return c.toDataURL('image/png').split(',')[1]
  })
  await page.locator('input[type=file]').first().setInputFiles({ name: 'shot.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') })
  const pen = page.getByRole('button', { name: /Chú thích ảnh/ })
  await expect(pen).toHaveCount(1)
  const oldSrc = await page.locator('ul img').first().getAttribute('src')
  await pen.click()

  const cv = page.getByTestId('annotate-canvas')
  await expect(cv).toBeVisible()
  await expect(page.getByRole('button', { name: 'Lưu ảnh' })).toBeDisabled() // chưa vẽ gì
  const drag = async (box: { x: number; y: number; width: number; height: number }, W: number, H: number, a: [number, number], b: [number, number]) => {
    await page.mouse.move(box.x + (a[0] * box.width) / W, box.y + (a[1] * box.height) / H)
    await page.mouse.down()
    await page.mouse.move(box.x + (b[0] * box.width) / W, box.y + (b[1] * box.height) / H, { steps: 6 })
    await page.mouse.up()
  }
  // chờ hiệu ứng mở dialog (zoom) xong rồi mới đo khung — đo giữa chừng làm toạ độ lệch vài px
  await expect
    .poll(async () => {
      const a = await cv.boundingBox()
      await page.waitForTimeout(100)
      const b = await cv.boundingBox()
      return a && b && a.width === b.width && a.x === b.x
    })
    .toBe(true)
  let box = (await cv.boundingBox())!
  // D54: khung cắt hiện sẵn cả ảnh → kéo góc trên trái + góc dưới phải vào trong
  await page.getByRole('button', { name: 'Cắt', exact: true }).click()
  await expect(page.getByTestId('crop-box')).toContainText('1200 × 700')
  // Esc chỉ thoát chế độ cắt, không đóng trình sửa
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('crop-box')).toHaveCount(0)
  await expect(cv).toBeVisible()
  await page.getByRole('button', { name: 'Cắt', exact: true }).click()
  await drag(box, 1200, 700, [1, 1], [40, 40])
  await drag(box, 1200, 700, [1199, 699], [1160, 660])
  await expect(page.getByTestId('crop-box')).toContainText('1120 × 620')
  await page.getByRole('button', { name: 'Áp dụng' }).click()
  await expect.poll(() => cv.evaluate((c: HTMLCanvasElement) => `${c.width}x${c.height}`)).toBe('1120x620')
  box = (await cv.boundingBox())!
  await page.getByRole('button', { name: 'Che mờ', exact: true }).click()
  await drag(box, 1120, 620, [30, 45], [800, 100])
  // vùng chữ email bị pixel hoá: một ô 8×8 chỉ còn ≤ 2 màu (ô có thể nằm vắt qua ranh giới khối)
  expect(
    await cv.evaluate((c: HTMLCanvasElement) => {
      const d = c.getContext('2d')!.getImageData(100, 60, 8, 8).data
      const s = new Set<string>()
      for (let i = 0; i < d.length; i += 4) s.add(`${d[i]},${d[i + 1]},${d[i + 2]}`)
      return s.size
    }),
  ).toBeLessThanOrEqual(4)
  await page.getByRole('button', { name: 'Khoanh', exact: true }).click()
  await drag(box, 1120, 620, [380, 230], [700, 350])
  await page.getByRole('button', { name: 'Mũi tên', exact: true }).click()
  await drag(box, 1120, 620, [950, 520], [720, 330])
  await page.getByRole('button', { name: 'Chữ', exact: true }).click()
  await page.mouse.click(box.x + (760 * box.width) / 1120, box.y + (540 * box.height) / 620)
  await page.getByPlaceholder('Nhập chữ…').fill('Chữ tràn')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Control+z')
  await expect(page.getByRole('button', { name: /Làm lại/ })).toBeEnabled()
  await page.keyboard.press('Control+Shift+z')
  await expect(page.getByRole('button', { name: /Làm lại/ })).toBeDisabled()

  await page.getByRole('button', { name: 'Lưu ảnh' }).click()
  await expect(page.getByText('Đã lưu ảnh chú thích')).toBeVisible()
  await expect(page.locator('ul img')).toHaveCount(1)
  const newSrc = await page.locator('ul img').first().getAttribute('src')
  expect(newSrc).not.toBe(oldSrc)
  // ảnh mới đúng kích thước sau cắt; ảnh gốc đã bị xoá (no-store để không lấy cache)
  expect(
    await page.evaluate(async (u) => {
      const bm = await createImageBitmap(await (await fetch(u!)).blob())
      return `${bm.width}x${bm.height}`
    }, newSrc),
  ).toBe('1120x620')
  // DELETE ảnh gốc chạy nền (không chờ) → poll
  await expect.poll(() => page.evaluate(async (u) => (await fetch(u!, { cache: 'no-store' })).status, oldSrc)).toBe(404)

  // lưu bug
  await page.getByLabel('Tiêu đề').fill('Bug có ảnh chú thích')
  await pick(page, '#v-screen', 'Register')
  await page.locator('#v-steps_to_reproduce').fill('B1')
  await page.locator('#v-expected_result').fill('OK')
  await page.locator('#v-actual_result').fill('Lỗi')
  await pick(page, '#v-priority', 'High')
  await pick(page, '#v-type', 'Bug')
  await page.getByLabel('Tiêu đề').press('Control+Enter')
  await expect(page).toHaveURL(new RegExp(`/p/${key}/1$`))
  await expect(page.locator('main img').first()).toHaveAttribute('src', newSrc!)

  // trang chi tiết: chú thích tiếp lên ảnh đã lưu → thay ảnh, ảnh trước đó bị xoá
  await page.getByRole('button', { name: /Chú thích ảnh/ }).first().click()
  await expect(page.getByTestId('annotate-canvas')).toBeVisible()
  box = (await page.getByTestId('annotate-canvas').boundingBox())!
  await page.getByRole('button', { name: 'Khung', exact: true }).click()
  await drag(box, 1120, 620, [100, 300], [300, 500])
  await page.getByRole('button', { name: 'Lưu ảnh' }).click()
  await expect(page.getByText('Đã lưu ảnh chú thích')).toBeVisible()
  await expect.poll(async () => page.locator('main img').first().getAttribute('src')).not.toBe(newSrc)
  await expect.poll(() => page.evaluate(async (u) => (await fetch(u!, { cache: 'no-store' })).status, newSrc)).toBe(404)
})

test('D50: tri thức — Member đăng bài "Đã chốt" có link bug + ảnh; người khác thấy chưa đọc, Owner ghim, bình luận, tìm không dấu', async ({ browser }) => {
  test.setTimeout(120_000)
  const ownerCtx = await browser.newContext()
  const memberCtx = await browser.newContext()
  const owner = await ownerCtx.newPage()
  const member = await memberCtx.newPage()
  const memberEmail = await register(member, 'Thành Viên Mai')
  await register(owner, 'Chủ Dự Án')

  const key = randomKey()
  await owner.getByRole('link', { name: 'Tạo dự án' }).first().click()
  await owner.getByLabel('Tên dự án').fill('Tri thức')
  await owner.getByLabel('Key').fill(key)
  await owner.getByRole('radio', { name: /Trống/ }).click()
  await owner.getByRole('button', { name: 'Tạo dự án' }).click()
  await expect(owner).toHaveURL(`/p/${key}`, { timeout: 20_000 })
  await owner.goto(`/p/${key}/new`)
  await owner.locator('#issue-title').fill('Nút Đăng ký bị tràn chữ')
  await owner.locator('#issue-title').press('Control+Enter')
  await expect(owner).toHaveURL(`/p/${key}/1`, { timeout: 20_000 })
  await owner.goto(`/p/${key}/settings/members`)
  await owner.locator('#invite-email').fill(memberEmail)
  await owner.getByRole('button', { name: 'Mời' }).click()
  // user đã có tài khoản → chờ Owner duyệt (luồng mời sẵn có)
  await owner.getByRole('button', { name: 'Duyệt' }).click({ timeout: 20_000 })
  await expect(owner.getByRole('button', { name: 'Duyệt' })).toHaveCount(0, { timeout: 20_000 })

  // Member viết bài
  await member.goto(`/p/${key}/knowledge`)
  await expect(member.getByText('Chưa có bài nào')).toBeVisible()
  await member.getByRole('link', { name: 'Viết bài' }).click()
  await member.getByRole('radio', { name: 'Đã chốt' }).click()
  await member.getByLabel('Tiêu đề').fill('Chốt thiết kế nút Đăng ký')
  await member.locator('#post-body').fill(`Đã thống nhất **rút gọn chữ** cho ${key}-1.\n\n- Dùng nhãn ngắn\n- Xem https://example.com/spec`)
  await member.locator('input[type=file]').first().setInputFiles({ name: 'mock.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') })
  await expect(member.locator('ul img')).toHaveCount(1)
  await member.getByRole('button', { name: 'Đăng bài' }).click()
  await expect(member).toHaveURL(new RegExp(`/p/${key}/knowledge/c[a-z0-9]{20,}$`), { timeout: 20_000 })
  const postUrl = member.url()
  await expect(member.getByRole('heading', { name: 'Chốt thiết kế nút Đăng ký' })).toBeVisible()
  await expect(member.getByTestId('post-body').locator('strong')).toHaveText('rút gọn chữ')
  await expect(member.getByTestId('post-body').getByRole('link', { name: `${key}-1` })).toHaveAttribute('href', `/p/${key}/1`)
  await expect(member.getByRole('link', { name: 'https://example.com/spec' })).toHaveAttribute('target', '_blank')
  await expect(member.locator('main img')).toHaveCount(1)
  // Member không phải Owner: không có nút ghim; là tác giả nên có sửa / xoá
  await expect(member.getByRole('button', { name: 'Ghim' })).toHaveCount(0)
  await expect(member.getByRole('link', { name: 'Sửa bài' })).toBeVisible()

  // Owner thấy chưa đọc
  await owner.goto(`/p/${key}`)
  await expect(owner.getByTestId('knowledge-unread')).toHaveText('1')
  await owner.goto(`/p/${key}/knowledge`)
  await expect(owner.getByText('MỚI')).toBeVisible()
  await owner.getByRole('link', { name: /Chốt thiết kế nút Đăng ký/ }).click()
  await expect(owner.getByRole('heading', { name: 'Chốt thiết kế nút Đăng ký' })).toBeVisible()
  await expect(owner.getByTestId('knowledge-unread')).toHaveCount(0)
  // Owner ghim → hiện ở đầu danh sách bug
  await owner.getByRole('button', { name: 'Ghim' }).click()
  await expect(owner.getByRole('button', { name: 'Bỏ ghim' })).toBeVisible()
  await owner.goto(`/p/${key}`)
  await expect(owner.getByTestId('pinned-posts').getByRole('link', { name: 'Chốt thiết kế nút Đăng ký' })).toBeVisible()

  // Bình luận
  await owner.goto(postUrl)
  await owner.getByPlaceholder(/Viết bình luận/).fill('Đồng ý, triển khai luôn')
  await owner.getByRole('button', { name: 'Gửi' }).click()
  await expect(owner.getByRole('heading', { name: 'Bình luận (1)' })).toBeVisible({ timeout: 15_000 })
  await expect(owner.locator('li').getByText('Đồng ý, triển khai luôn')).toBeVisible()
  await member.reload()
  await expect(member.getByText('Đồng ý, triển khai luôn')).toBeVisible()
  await expect(member.getByText('Đã ghim')).toBeVisible()

  // Tìm không dấu trong trang + Ctrl+K
  await member.goto(`/p/${key}/knowledge`)
  await member.getByPlaceholder('Tìm trong tri thức…').fill('thiet ke')
  await expect(member).toHaveURL(/q=thiet/)
  await expect(member.getByTestId('post-list').getByText('Chốt thiết kế nút Đăng ký')).toBeVisible()
  await member.getByPlaceholder('Tìm trong tri thức…').fill('khong co gi ca')
  await expect(member.getByText('Không có bài phù hợp')).toBeVisible()
  await member.keyboard.press('ControlOrMeta+k')
  await member.getByRole('dialog').getByRole('combobox').fill('thiet ke nut')
  await member.getByRole('option', { name: /Chốt thiết kế nút Đăng ký/ }).click()
  await expect(member).toHaveURL(postUrl)

  // Member khác (chính owner không phải tác giả) — API: Member không ghim được
  const postId = postUrl.split('/').pop()
  const res = await member.request.put(`/api/projects/${key}/posts/${postId}/pin`, { data: { pinned: false } })
  expect(res.status()).toBe(403)

  await ownerCtx.close()
  await memberCtx.close()
})

test('D52: tag @tên trong câu hỏi + bình luận → người được tag thấy chuông, bấm mở đúng bài / bình luận', async ({ browser }) => {
  test.setTimeout(120_000)
  const ownerCtx = await browser.newContext()
  const memberCtx = await browser.newContext()
  const owner = await ownerCtx.newPage()
  const member = await memberCtx.newPage()
  const memberEmail = await register(member, 'Huỳnh Như')
  await register(owner, 'Trưởng Nhóm QA')
  const key = randomKey()
  await owner.getByRole('link', { name: 'Tạo dự án' }).first().click()
  await owner.getByLabel('Tên dự án').fill('Tag tên')
  await owner.getByLabel('Key').fill(key)
  await owner.getByRole('radio', { name: /Trống/ }).click()
  await owner.getByRole('button', { name: 'Tạo dự án' }).click()
  await expect(owner).toHaveURL(`/p/${key}`, { timeout: 20_000 })
  await owner.goto(`/p/${key}/settings/members`)
  await owner.locator('#invite-email').fill(memberEmail)
  await owner.getByRole('button', { name: 'Mời' }).click()
  await owner.getByRole('button', { name: 'Duyệt' }).click({ timeout: 20_000 })
  await expect(owner.getByRole('button', { name: 'Duyệt' })).toHaveCount(0, { timeout: 20_000 })

  // Owner viết câu hỏi, gõ "@nhu" (không dấu) → chọn trong gợi ý
  await owner.goto(`/p/${key}/knowledge/new`)
  await owner.getByRole('radio', { name: 'Hỏi đáp' }).click()
  await owner.getByLabel('Tiêu đề').fill('Token đăng nhập hết hạn sau bao lâu?')
  const body = owner.locator('#post-body')
  await body.click()
  await body.pressSequentially('Nhờ @nhu', { delay: 20 })
  const option = owner.getByRole('option', { name: /Huỳnh Như/ })
  await expect(option).toBeVisible()
  await owner.keyboard.press('Enter')
  await expect(body).toHaveValue('Nhờ @Huỳnh Như ')
  await body.pressSequentially('trả lời giúp', { delay: 10 })
  await owner.getByRole('button', { name: 'Đăng bài' }).click()
  await expect(owner).toHaveURL(new RegExp(`/p/${key}/knowledge/c[a-z0-9]{20,}$`), { timeout: 20_000 })
  const postUrl = owner.url()
  await expect(owner.getByTestId('post-body').locator('[data-mention]')).toHaveText('@Huỳnh Như')
  await expect(owner.getByTestId('notification-count')).toHaveCount(0) // không tự báo mình

  // Member thấy chuông có 1, bấm mở đúng bài → hết số
  await member.goto('/')
  await expect(member.getByTestId('notification-count')).toHaveText('1', { timeout: 20_000 })
  await member.getByRole('button', { name: /Thông báo/ }).click()
  await member.getByRole('button', { name: /Trưởng Nhóm QA đã nhắc bạn trong bài “Token đăng nhập hết hạn sau bao lâu\?”/ }).click()
  await expect(member).toHaveURL(postUrl)
  await expect(member.getByRole('heading', { name: 'Token đăng nhập hết hạn sau bao lâu?' })).toBeVisible()
  await expect(member.getByTestId('notification-count')).toHaveCount(0, { timeout: 15_000 })

  // Member trả lời, tag lại Owner bằng gợi ý chuột
  const box = member.getByPlaceholder(/Viết bình luận/)
  await box.click()
  await box.pressSequentially('@Trư', { delay: 20 })
  await member.getByRole('option', { name: /Trưởng Nhóm QA/ }).click()
  await box.pressSequentially('30 phút nhé', { delay: 10 })
  await member.getByRole('button', { name: 'Gửi' }).click()
  await expect(member.getByRole('heading', { name: 'Bình luận (1)' })).toBeVisible({ timeout: 15_000 })
  await expect(member.locator('li [data-mention]').first()).toHaveText('@Trưởng Nhóm QA')

  await owner.goto(`/p/${key}`)
  await expect(owner.getByTestId('notification-count')).toHaveText('1', { timeout: 20_000 })
  await owner.getByRole('button', { name: /Thông báo/ }).click()
  await owner.getByRole('button', { name: /Huỳnh Như đã nhắc bạn trong bình luận/ }).click()
  await expect(owner).toHaveURL(new RegExp(`${postUrl.split('/').pop()}#c-`))
  await expect(owner.locator('li[data-focused]')).toContainText('30 phút nhé')

  await ownerCtx.close()
  await memberCtx.close()
})

test('D53: bình luận bug tag @tên → người được tag thấy chuông, bấm mở đúng bug + bình luận', async ({ browser }) => {
  test.setTimeout(120_000)
  const ownerCtx = await browser.newContext()
  const devCtx = await browser.newContext()
  const owner = await ownerCtx.newPage()
  const dev = await devCtx.newPage()
  const devEmail = await register(dev, 'Lập Trình Viên Bảo')
  await register(owner, 'Tester Hà')
  const key = randomKey()
  await owner.getByRole('link', { name: 'Tạo dự án' }).first().click()
  await owner.getByLabel('Tên dự án').fill('Tag bug')
  await owner.getByLabel('Key').fill(key)
  await owner.getByRole('radio', { name: /Trống/ }).click()
  await owner.getByRole('button', { name: 'Tạo dự án' }).click()
  await expect(owner).toHaveURL(`/p/${key}`, { timeout: 20_000 })
  await owner.goto(`/p/${key}/settings/members`)
  await owner.locator('#invite-email').fill(devEmail)
  await owner.getByRole('button', { name: 'Mời' }).click()
  await owner.getByRole('button', { name: 'Duyệt' }).click({ timeout: 20_000 })
  await expect(owner.getByRole('button', { name: 'Duyệt' })).toHaveCount(0, { timeout: 20_000 })
  await owner.goto(`/p/${key}/new`)
  await owner.locator('#issue-title').fill('Nút Thanh toán không bấm được')
  await owner.locator('#issue-title').press('Control+Enter')
  await expect(owner).toHaveURL(`/p/${key}/1`, { timeout: 20_000 })

  // bình luận: gõ "@bao" (không dấu) → Enter chọn
  const box = owner.getByPlaceholder(/Viết bình luận/)
  await box.click()
  await box.pressSequentially('@bao', { delay: 20 })
  await expect(owner.getByRole('option', { name: /Lập Trình Viên Bảo/ })).toBeVisible()
  await owner.keyboard.press('Enter')
  await expect(box).toHaveValue('@Lập Trình Viên Bảo ')
  await box.pressSequentially('xem giúp lỗi này', { delay: 10 })
  await owner.getByRole('button', { name: 'Gửi' }).click()
  await expect(owner.locator('li [data-mention]')).toHaveText('@Lập Trình Viên Bảo', { timeout: 15_000 })

  await dev.goto('/')
  await expect(dev.getByTestId('notification-count')).toHaveText('1', { timeout: 20_000 })
  await dev.getByRole('button', { name: /Thông báo/ }).click()
  await dev.getByRole('button', { name: new RegExp(`Tester Hà đã nhắc bạn trong bình luận ở bug ${key}-1 Nút Thanh toán không bấm được`) }).click()
  await expect(dev).toHaveURL(new RegExp(`/p/${key}/1#c-`))
  await expect(dev.locator('li[data-focused]')).toContainText('xem giúp lỗi này')
  await expect(dev.getByTestId('notification-count')).toHaveCount(0, { timeout: 15_000 })

  await ownerCtx.close()
  await devCtx.close()
})

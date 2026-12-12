import 'dotenv/config'
import { expect, test } from '@playwright/test'
import pg from 'pg'

// Luồng "Xong khi" GĐ1: đăng ký, đăng xuất, đăng nhập; trang cần đăng nhập thì chuyển về /login.

test('chưa đăng nhập vào trang trong → chuyển /login kèm callbackUrl', async ({ page }) => {
  await page.goto('/p/OVF')
  await expect(page).toHaveURL(/\/login\?callbackUrl=%2Fp%2FOVF$/)
  await expect(page.getByRole('button', { name: 'Đăng nhập', exact: true })).toBeVisible()
})

test('đăng ký → đăng xuất → đăng nhập lại', async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`

  await page.goto('/register')
  await page.getByLabel('Họ tên').fill('Người Kiểm Thử')
  await page.getByLabel('Email').fill(email.toUpperCase())
  await page.getByLabel('Mật khẩu').fill('matkhau123')
  await page.getByRole('button', { name: 'Đăng ký' }).click()

  await expect(page).toHaveURL('/')
  await expect(page.getByRole('heading', { name: 'Xin chào, Người Kiểm Thử' })).toBeVisible()

  await page.getByRole('button', { name: 'Tài khoản' }).click()
  await page.getByRole('menuitem', { name: 'Đăng xuất' }).click()
  await expect(page).toHaveURL(/\/login/)

  await page.goto('/')
  await expect(page).toHaveURL(/\/login/)

  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Mật khẩu').fill('sai-mat-khau')
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
  await expect(page.getByText('Email hoặc mật khẩu không đúng')).toBeVisible()

  await page.getByLabel('Mật khẩu').fill('matkhau123')
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click()
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('heading', { name: 'Xin chào, Người Kiểm Thử' })).toBeVisible()
})

test('user bị xoá khi JWT còn hạn → về /login, không lặp redirect', async ({ page }) => {
  const email = `e2e-del-${Date.now()}@example.com`
  await page.goto('/register')
  await page.getByLabel('Họ tên').fill('Sẽ Bị Xoá')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Mật khẩu').fill('matkhau123')
  await page.getByRole('button', { name: 'Đăng ký' }).click()
  await expect(page).toHaveURL('/')

  const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
  await db.connect()
  await db.query('DELETE FROM "User" WHERE email = $1', [email])
  await db.end()

  await page.goto('/')
  await expect(page).toHaveURL(/\/login$/)
  await page.goto('/')
  await expect(page).toHaveURL(/\/login$/)
})

test('đăng nhập user demo bằng tiếng Anh (cookie NEXT_LOCALE=en)', async ({ page, context }) => {
  await context.addCookies([{ name: 'NEXT_LOCALE', value: 'en', url: 'http://localhost:3000' }])
  await page.goto('/login')
  await page.getByLabel('Email').fill('demo@squash.local')
  await page.getByLabel('Password').fill('demo1234')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL('/')
  // User demo có locale 'vi' lưu trong DB → ưu tiên hơn cookie (D21)
  await expect(page.getByRole('heading', { name: /^Xin chào, / })).toBeVisible()
})

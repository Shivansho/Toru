import { test, expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

async function login(page: Page, email: string, admin = false) {
  await page.goto(admin ? '/admin/login' : '/login');
  await page.locator('input[type=email]').fill(email);
  await page.getByRole('button', { name: admin ? /Request Access/ : /Send login code/ }).click();
  const input = page.locator('input[maxlength="6"]').first();
  await expect(input).toBeVisible();
  let code = '';
  await expect
    .poll(
      async () => {
        const response = await page.request.get('http://127.0.0.1:8025/api/v1/messages');
        const { messages } = await response.json();
        const mail = messages.find((m: { To: { Address: string }[] }) =>
          m.To.some((t) => t.Address === email),
        );
        if (!mail) return false;
        const message = await page.request.get('http://127.0.0.1:8025/api/v1/message/' + mail.ID);
        code = (await message.json()).Text.match(/code is: (\d{6})/)?.[1] || '';
        return !!code;
      },
      { timeout: 10000 },
    )
    .toBe(true);
  await input.fill(code);
  await page.getByRole('button', { name: admin ? /Verify & Login/ : /Verify code/ }).click();
}
const student = () =>
  randomUUID().split('-')[0] +
  '.demo_cs.' +
  String(new Date().getUTCFullYear() - 1).slice(-2) +
  '@college.example';
async function enter(page: Page) {
  await login(page, student());
  await page.locator('input[type=date]').fill('2000-05-02');
  await page.getByRole('button', { name: /Confirm age/ }).click();
  await page.getByRole('button', { name: /Generate my alias/ }).click();
  await page.getByRole('button', { name: /Keep this alias/ }).click();
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: /Enter Toru/ }).click();
  await expect(page.getByText(/online ·/)).toBeVisible();
}
test('age check blocks activation', async ({ page }) => {
  await login(page, student());
  await page.locator('input[type=date]').fill(new Date().getUTCFullYear() - 14 + '-01-02');
  await page.getByRole('button', { name: /Confirm age/ }).click();
  await expect(page.locator('form [role=alert]')).toContainText('cannot activate');
  await page.goto('/app');
  await expect(page).toHaveURL(/\/login$/);
});
test('campus and private chat, safety controls, logout and admin review', async ({
  browser,
  page: a,
}) => {
  const b = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await enter(a);
  await enter(b);
  const send = async (p: Page, other: Page, text: string) => {
    await p.getByLabel('Message', { exact: true }).fill(text);
    await p.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(other.getByText(text, { exact: true })).toBeVisible();
  };
  await send(a, b, 'Library opening hours ' + randomUUID().slice(0, 6));
  for (const page of [a, b]) {
    await page.getByRole('button', { name: 'One to one' }).click();
    await page.getByRole('button', { name: /Find someone/ }).click();
  }
  await expect(a.getByText(/You’re connected/)).toBeVisible();
  await send(b, a, 'Hello from the campus');
  await a.getByRole('button', { name: 'Safety' }).click();
  await a.getByRole('button', { name: 'Send report' }).click();
  await expect(a.getByRole('status')).toContainText('Report sent');
  await a.getByRole('button', { name: 'End chat' }).click();
  await b.getByRole('button', { name: 'Report or block' }).click();
  await b.getByRole('button', { name: 'Block student' }).click();
  await expect(b.getByRole('status')).toContainText('Student blocked');
  await a.getByRole('button', { name: 'Sign out' }).click();
  await expect(a).toHaveURL(/\/login$/);
  await b.close();
  await login(a, 'superadmin@college.example', true);
  await expect(a.getByText('PLATFORM OVERVIEW')).toBeVisible();
  await a.getByRole('link', { name: 'Reports', exact: true }).click();
  await expect(a.getByText(/harassment/i).first()).toBeVisible();
});

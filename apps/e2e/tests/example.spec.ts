import { test, expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

import { readFileSync } from 'node:fs';
const password = randomUUID();
async function signIn(page: Page, email: string, secret: string, admin = false) {
  await page.goto(admin ? '/admin/login' : '/login');
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(secret);
  await page.getByRole('button', { name: /Sign in/ }).click();
}
async function login(page: Page, email: string, reset = false) {
  await page.goto('/login');
  await page.getByRole('button', { name: reset ? /Forgot password/ : /Create account/ }).click();
  await page.locator('input[type=email]').fill(email);
  await page.getByRole('button', { name: reset ? /Send reset link/ : /Send verification link/ }).click();
  await expect(page.getByText('Check your inbox')).toBeVisible();
  let link = '';
  await expect
    .poll(
      async () => {
        const response = await page.request.get('http://127.0.0.1:8025/api/v1/messages');
        const { messages } = await response.json();
        const mail = messages.find(
          (m: { To: { Address: string }[]; Subject: string }) =>
            m.To.some((t) => t.Address === email) && m.Subject.startsWith(reset ? 'Reset' : 'Verify'),
        );
        if (!mail) return false;
        const message = await page.request.get('http://127.0.0.1:8025/api/v1/message/' + mail.ID);
        link =
          (await message.json()).Text.match(/https?:\/\/[^\s]+\/account#setup=[A-Za-z0-9_-]{43}/)?.[0] ||
          '';
        return !!link;
      },
      { timeout: 10000 },
    )
    .toBe(true);
  expect(new URL(link).origin).toBe(new URL(page.url()).origin);
  await page.goto(link);
  await expect(page.getByText('Choose a password')).toBeVisible();
  await expect(page).toHaveURL(/\/account$/);
  await page.locator('input[type=password]').fill(reset ? password + '!' : password);
  await page.getByRole('button', { name: 'Save password' }).click();
}
const student = () =>
  randomUUID().split('-')[0] +
  '.demo_cs.h' +
  String(new Date().getUTCFullYear() - 1).slice(-2) +
  '@college.example';
async function enter(page: Page, email = student()) {
  await login(page, email);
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
  await signIn(a, 'superadmin@college.example', readFileSync('../../.env.owner', 'utf8').trim(), true);
  await expect(a.getByText('PLATFORM OVERVIEW')).toBeVisible();
  await a.getByRole('link', { name: 'Reports', exact: true }).click();
  await expect(a.getByText(/harassment/i).first()).toBeVisible();
  await a
    .getByRole('link', { name: /Review →/ })
    .first()
    .click();
  await expect(a.getByText('Hello from the campus')).toBeVisible();
  await expect(a.getByText(/Reported User/).first()).toBeVisible();
  await a.getByPlaceholder(/Provide a reason/).fill('Reviewed test conversation');
  await a.getByRole('button', { name: 'DISMISS', exact: true }).click();
  await expect(a.getByText(/This report is DISMISSED/)).toBeVisible();
});

test('student signs back in and recovers a forgotten password', async ({ page }) => {
  const email = student();
  await enter(page, email);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await signIn(page, email, password);
  await expect(page.getByText(/online ·/)).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await login(page, email, true);
  await expect(page.getByText(/Password updated/)).toBeVisible();
  await signIn(page, email, password + '!');
  await expect(page.getByText(/online ·/)).toBeVisible();
});

test('privacy and complaint notices are readable before login', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('link', { name: 'Help and complaints' }).click();
  await expect(page.getByRole('heading', { name: 'Help and complaints' })).toBeVisible();
  if (process.env.E2E_LOCAL_TLS)
    await expect(page.getByRole('link', { name: 'support@college.example' })).toBeVisible();
  await page.getByRole('link', { name: 'Privacy', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your privacy on Toru' })).toBeVisible();
});

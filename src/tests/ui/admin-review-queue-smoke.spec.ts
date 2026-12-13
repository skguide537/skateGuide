import { expect, test } from '@playwright/test';
import type { AdminPendingParksResponse } from '../../types/admin';
import { adminFixture } from './test-database';

const pendingPath = '/api/admin/parks/pending';
const spot = {
  _id: '66a000000000000000000090',
  title: 'Synthetic Pending Ledge',
  createdBy: '66a000000000000000000001',
  createdAt: '2026-05-15T12:00:00.000Z',
  link: '/parks/66a000000000000000000090',
};
const empty: AdminPendingParksResponse = { data: [], pagination: { page: 1, limit: 6, total: 0 } };
const populated: AdminPendingParksResponse = { data: [spot], pagination: { page: 1, limit: 6, total: 1 } };

test.use({ serviceWorkers: 'block' });

test('Pending Approvals refresh shows the submitted spot summary', async ({ page, baseURL }) => {
  const app = new URL(baseURL ?? '');
  expect(app.protocol).toBe('http:');
  expect(['localhost', '127.0.0.1', '[::1]']).toContain(app.hostname);
  const blockedWrites: string[] = [];
  let pendingResponse = empty;

  await page.context().route(/^https?:\/\//, (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method) &&
        !(url.origin === app.origin && method === 'POST' && url.pathname === '/api/auth/login')) {
      blockedWrites.push(method + ' ' + url.pathname);
      return route.abort();
    }
    if (url.origin !== app.origin || /^\/(?:_next\/image|parks|profile)(?:\/|$)/.test(url.pathname)) {
      return route.abort();
    }
    if (url.pathname === pendingPath && method === 'GET') {
      return route.fulfill({ json: pendingResponse });
    }
    return route.continue();
  });

  await page.goto('/login');
  await page.getByRole('textbox', { name: 'Email *' }).fill(adminFixture.email);
  await page.getByLabel('Password *').fill(adminFixture.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL('/');
  await page.getByRole('banner').locator('a[href="/admin-panel"]:visible').click();
  await expect(page).toHaveURL('/admin-panel');

  const pendingTab = page.getByRole('tab', { name: 'Pending Approvals', exact: true });
  await pendingTab.click();
  await expect(pendingTab).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'Pending Approvals', exact: true })).toBeVisible();
  const emptyMessage = page.getByText('No pending parks.', { exact: false });
  await expect(emptyMessage).toBeVisible();
  await expect(page.getByText('0 pending', { exact: true })).toBeVisible();
  const refresh = page.getByRole('button', { name: 'Refresh', exact: true });
  await expect(refresh).toBeEnabled();

  pendingResponse = populated;
  await Promise.all([
    page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.origin === app.origin && url.pathname === pendingPath && response.request().method() === 'GET';
    }),
    refresh.click(),
  ]);
  await expect(page.getByText('1 pending', { exact: true })).toBeVisible();
  await expect(emptyMessage).toBeHidden();
  await expect(page.getByRole('heading', { name: spot.title, exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Playwright Test Skater', exact: true })).toBeVisible();
  await expect(page.getByText(/^Submitted: \d{2} May 2026$/)).toBeVisible();
  await expect(page).toHaveURL('/admin-panel');
  expect(blockedWrites).toEqual([]);
});

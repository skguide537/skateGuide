import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import mongoose from 'mongoose';
import User from '../../models/User';
import { adminFixture, connectToTestDatabase } from './test-database';

test.use({ serviceWorkers: 'block' });

test('the admin user list names its row actions and exposes them in keyboard order', async ({ page, baseURL }) => {
  const id = randomUUID().slice(0, 8);
  const prefix = `Action Fixture ${id}`;
  const rows = [
    { name: `${prefix} Skater`, email: `playwright.e2e.actions.${id}.user@example.com`, role: 'user' },
    { name: `${prefix} Admin`, email: `playwright.e2e.actions.${id}.admin@example.com`, role: 'admin' },
  ];
  const mutations: string[] = [];

  await page.route(/^https?:\/\//, (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== baseURL || url.pathname === '/_next/image') return route.abort();
    if (url.pathname.startsWith('/api/admin/users/') && request.method() !== 'GET') {
      mutations.push(request.method());
      return route.abort();
    }
    return route.continue();
  });

  try {
    await connectToTestDatabase();
    await User.create(rows.map(row => ({ ...row, password: adminFixture.password })));
    await mongoose.disconnect();

    await page.goto('/login');
    await page.getByRole('textbox', { name: 'Email *' }).fill(adminFixture.email);
    await page.getByLabel('Password *').fill(adminFixture.password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL('/');

    await page.goto('/admin-panel');
    await page.getByRole('tab', { name: 'Users', exact: true }).click();
    await page.getByPlaceholder('Search by name or email').fill(prefix);
    await expect(page.getByText('2 users', { exact: true })).toBeVisible();

    for (const { name, email, role } of rows) {
      const row = page.getByRole('row').filter({ has: page.getByRole('cell', { name: email, exact: true }) });
      const roleActionName = role === 'admin' ? `Remove admin privileges from ${name}` : `Promote ${name} to admin`;
      await row.getByRole('link', { name, exact: true }).focus();
      await page.keyboard.press('Tab');
      await expect(row.getByRole('button', { name: roleActionName, exact: true })).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(row.getByRole('button', { name: `Delete ${name}`, exact: true })).toBeFocused();
    }

    expect(mutations).toEqual([]);
  } finally {
    await connectToTestDatabase();
    try {
      await User.deleteMany({ email: { $in: rows.map(({ email }) => email) } });
    } finally {
      await mongoose.disconnect();
    }
  }
});

import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('profile retry restores the header even when comments are unavailable', async ({ page, baseURL }) => {
  const id = '66a000000000000000000099';
  const path = '/api/users/' + id;
  let retry = false;
  await page.route(/^https?:\/\//, route => {
    const url = new URL(route.request().url());
    if (url.origin !== baseURL || url.pathname === '/_next/image') return route.abort();
    if (url.pathname === path) return retry
      ? route.fulfill({ json: { _id: id, name: 'Synthetic Rider', role: 'user', createdAt: '2025-01-01' } })
      : route.fulfill({ status: 503, json: { error: 'Profile unavailable' } });
    if (url.pathname === path + '/spots') return route.fulfill({ json: { data: [] } });
    if (url.pathname === path + '/comments') return route.fulfill({ status: 503, json: {} });
    if (url.pathname === path + '/stats') {
      return route.fulfill({ json: { totalSpots: 0, totalComments: 0, avgRating: 0 } });
    }
    if (url.pathname === '/api/auth/me') return route.fulfill({ status: 401, json: {} });
    if (url.pathname.startsWith('/api/')) return route.abort();
    return route.continue();
  });
  await page.goto('/profile/' + id);
  await expect(page.getByRole('alert').filter({ hasText: 'Profile unavailable' })).toBeVisible();
  retry = true;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Synthetic Rider' })).toBeVisible();
  await expect(page.getByText(/Profile unavailable/)).toHaveCount(0);
});

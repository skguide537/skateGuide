import { expect, test } from '@playwright/test';

const parkTitle = 'E2E Tel Aviv Plaza';

test.use({ serviceWorkers: 'block' });

test('spot photos can be selected with the keyboard', async ({ page, baseURL }) => {
  await page.route(/^https?:\/\//, (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== baseURL) return route.abort();

    const imagePath = url.pathname === '/_next/image' ? url.searchParams.get('url') : url.pathname;
    if (imagePath === '/e2e-plaza-1.svg' || imagePath === '/e2e-plaza-2.svg') {
      const color = imagePath === '/e2e-plaza-1.svg' ? 'teal' : 'purple';
      return route.fulfill({
        contentType: 'image/svg+xml',
        body: `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="${color}"/></svg>`,
      });
    }
    return url.pathname === '/_next/image' ? route.abort() : route.continue();
  });

  await page.goto('/');
  const card = page.locator('.MuiCard-root').filter({
    has: page.getByRole('button', { name: `View details for ${parkTitle}`, exact: true }),
  });
  const previous = card.getByRole('button', { name: 'Previous photo', exact: true });
  const next = card.getByRole('button', { name: 'Next photo', exact: true });
  const first = card.getByRole('button', { name: 'Show photo 1 of 2', exact: true });
  const second = card.getByRole('button', { name: 'Show photo 2 of 2', exact: true });
  const currentDot = card.locator('button[aria-current="true"]');

  await expect(currentDot).toHaveCount(1);
  await expect(first).toHaveAttribute('aria-current', 'true');
  for (let step = 0; step < 30 && !(await previous.and(page.locator(':focus')).count()); step++) {
    await page.keyboard.press('Tab');
  }
  await expect(previous).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(next).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(second).toHaveAttribute('aria-current', 'true');
  await expect(first).not.toHaveAttribute('aria-current', 'true');

  await page.keyboard.press('Tab');
  await expect(first).toBeFocused();
  await expect(first).toHaveCSS('outline-style', 'solid');
  await expect(first).toHaveCSS('outline-width', '2px');
  await page.keyboard.press('Space');
  await expect(first).toHaveAttribute('aria-current', 'true');
  await expect(second).not.toHaveAttribute('aria-current', 'true');
  await page.keyboard.press('Tab');
  await expect(second).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(second).toHaveAttribute('aria-current', 'true');

  const photo = card.getByRole('img', { name: `${parkTitle} 2`, exact: true });
  await expect.poll(() => photo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await expect(card.getByText('2/2', { exact: true })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

import { expect, test } from '@playwright/test';
import { adminFixture } from './test-database';

const parkTitle = 'E2E Tel Aviv Plaza';

test.use({
  isMobile: true,
  hasTouch: true,
  serviceWorkers: 'block',
});

for (const width of [320, 390]) {
  test(`mobile admin can tap the carousel arrows and cancel deletion at ${width}px`, async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    const deleteRequests: string[] = [];
    await page.route(/^https?:\/\//, (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (request.method() === 'DELETE') {
        deleteRequests.push(url.pathname);
        return route.abort();
      }
      if (url.origin !== baseURL) return route.abort();

      const imagePath = url.pathname === '/_next/image' ? url.searchParams.get('url') : url.pathname;
      const colors = { '/e2e-plaza-1.svg': 'teal', '/e2e-plaza-2.svg': 'purple' };
      if (imagePath === '/e2e-plaza-1.svg' || imagePath === '/e2e-plaza-2.svg') {
        return route.fulfill({
          contentType: 'image/svg+xml',
          body: `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="${colors[imagePath]}"/></svg>`,
        });
      }
      return url.pathname === '/_next/image' ? route.abort() : route.continue();
    });

    await page.goto('/login');
    await page.getByRole('textbox', { name: 'Email *' }).fill(adminFixture.email);
    await page.getByLabel('Password *').fill(adminFixture.password);
    await page.getByRole('button', { name: 'Sign in' }).tap();
    await expect(page).toHaveURL(/\/$/);

    const card = page.locator('.MuiCard-root').filter({
      has: page.getByRole('button', { name: `View details for ${parkTitle}`, exact: true }),
    });
    const dialog = page.getByRole('dialog');
    const deleteAction = card.getByRole('button', { name: 'Delete skate spot', exact: true });

    await expect(card.getByText('1/2', { exact: true })).toBeVisible();
    const firstPhoto = card.getByRole('img', { name: `${parkTitle} 1`, exact: true });
    await expect.poll(() => firstPhoto.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
    await expect(deleteAction).toBeVisible();
    await card.getByRole('button', { name: 'Next photo', exact: true }).tap();
    await expect(card.getByText('2/2', { exact: true })).toBeVisible();
    await expect(dialog).toHaveCount(0);

    await card.getByRole('button', { name: 'Previous photo', exact: true }).tap();
    await expect(card.getByText('1/2', { exact: true })).toBeVisible();
    await expect(dialog).toHaveCount(0);

    await deleteAction.tap();
    await expect(dialog).toContainText(parkTitle);
    await expect(dialog.getByRole('button', { name: 'Delete Spot', exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).tap();
    await expect(dialog).toHaveCount(0);
    await expect(card.getByText('1/2', { exact: true })).toBeVisible();
    expect(deleteRequests).toEqual([]);
  });
}

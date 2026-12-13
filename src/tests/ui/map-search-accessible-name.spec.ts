import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });

test('the mobile map search keeps its accessible name while filtering spots', async ({ page, baseURL }) => {
  await page.route(/^https?:\/\//, (route) => {
    const url = new URL(route.request().url());
    return url.origin === baseURL && url.pathname !== '/_next/image'
      ? route.continue()
      : route.abort();
  });
  await page.route('https://tile.openstreetmap.org/**', (route) => route.fulfill({
    contentType: 'image/png',
    body: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGN4AAAA4gDhFXZEAAAAAABJRU5ErkJggg==',
      'base64',
    ),
  }));

  const title = 'סקייטפארק Quarter Pipe 12';
  const distractor = 'E2E Tel Aviv Ledge';
  await page.route(
    (url) => url.origin === baseURL && url.pathname === '/api/skateparks',
    async (route) => {
      if (route.request().method() !== 'GET') return route.abort();
      const response = await route.fetch({ maxRedirects: 0 });
      const data = await response.json();
      await route.fulfill({
        response,
        json: data.map((spot: { title: string }) =>
          spot.title === 'E2E Tel Aviv Plaza' ? { ...spot, title } : spot),
      });
    },
  );

  await page.goto('/map');
  const drawer = page.locator('.MuiDrawer-paper');
  await expect(drawer.getByRole('heading', { name: 'Skate Spots', exact: true })).toBeVisible();
  await expect(drawer.getByRole('textbox')).toBeVisible();
  const markers = page.locator('#map-container .leaflet-marker-icon');
  await expect(markers).toHaveCount(2);

  const search = drawer.getByRole('textbox', { name: 'Search spots', exact: true });
  await expect(search).toBeVisible();
  await expect(search).toHaveAttribute('placeholder', 'Search names, descriptions, and tags');
  const matchingSpot = drawer.getByText(title, { exact: true });
  const otherSpot = drawer.getByText(distractor, { exact: true });
  await expect(matchingSpot).toBeVisible();
  await expect(otherSpot).toBeVisible();

  for (const fragment of ['סקייט', 'quarter pipe']) {
    await search.fill(fragment);
    await expect(search).toHaveValue(fragment);
    await expect(markers).toHaveCount(1);
    await expect(matchingSpot).toBeVisible();
    await expect(otherSpot).toHaveCount(0);

    await search.clear();
    await expect(search).toHaveValue('');
    await expect(markers).toHaveCount(2);
    await expect(matchingSpot).toBeVisible();
    await expect(otherSpot).toBeVisible();
  }
});

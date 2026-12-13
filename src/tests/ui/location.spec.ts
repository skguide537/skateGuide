import { expect, test } from '@playwright/test';

const parkTitle = 'E2E Tel Aviv Plaza';
const parkRoute = '/parks/66a000000000000000000010';
const userMarker = 'img[src$="/marker-my-location.png"]';

declare global {
  interface Window {
    locationProbe: {
      calls: number;
      timeout?: number;
      finish?: (errorCode?: number) => void;
    };
  }
}

test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\//, (route) => {
    const url = new URL(route.request().url());
    return url.origin === 'http://localhost:3000' && url.pathname !== '/_next/image'
      ? route.continue()
      : route.abort();
  });
  await page.addInitScript(() => {
    const probe: Window['locationProbe'] = { calls: 0 };
    window.locationProbe = probe;

    Object.defineProperties(navigator.geolocation, {
      getCurrentPosition: {
        value: (success: PositionCallback, failure: PositionErrorCallback, options: PositionOptions) => {
          probe.calls++;
          probe.timeout = options?.timeout;
          probe.finish = (errorCode) => {
            if (errorCode === undefined) {
              success({
                coords: { latitude: 32.073, longitude: 34.789 },
              } as GeolocationPosition);
              return;
            }
            failure({
              code: errorCode,
              PERMISSION_DENIED: 1,
              POSITION_UNAVAILABLE: 2,
              TIMEOUT: 3,
            } as GeolocationPositionError);
          };
        },
      },
      watchPosition: { value: () => ++probe.calls },
    });
  });
});

test('listing, map and spot details load without requesting device location', async ({ page }) => {
  for (const [path, ready] of [
    ['/', page.getByRole('heading', { name: parkTitle })],
    ['/map', page.locator('#map-container .leaflet-container')],
    [parkRoute, page.getByText('Deterministic browser-test plaza with ledges and rails.')],
  ] as const) {
    await page.goto(path);
    await expect(ready).toBeVisible();
    await expect(page.getByRole('button', { name: 'Use my location' })).toBeEnabled();
    expect(await page.evaluate(() => window.locationProbe.calls)).toBe(0);
    await expect(page.locator(userMarker)).toHaveCount(0);
    await expect(page.getByText(/\d(?:km|m) away/)).toHaveCount(0);
  }
});

test('keyboard opt-in centers the existing map and shares distances across navigation', async ({ page }) => {
  await page.goto('/map');
  const map = page.locator('#map-container .leaflet-container');
  await expect(map.locator('.leaflet-marker-icon')).toHaveCount(2);

  const useLocation = page.getByRole('button', { name: 'Use my location' });
  await useLocation.press('Enter');
  await expect(page.getByRole('status').filter({ hasText: 'Requesting device location' })).toBeVisible();

  // An additional activation while the native callback is pending must not start a second request.
  await useLocation.press('Enter');
  expect(await page.evaluate(() => window.locationProbe.calls)).toBe(1);
  await page.evaluate(() => window.locationProbe.finish?.());

  const marker = map.locator(userMarker);
  await expect(marker).toBeVisible();
  await expect.poll(async () => {
    const mapBounds = (await map.boundingBox())!;
    const markerBounds = (await marker.boundingBox())!;
    // Leaflet positions the marker using its bottom anchor offset by 12 pixels.
    return Math.hypot(
      markerBounds.x + 12 - (mapBounds.x + mapBounds.width / 2),
      markerBounds.y + 41 - (mapBounds.y + mapBounds.height / 2)
    );
  }).toBeLessThan(3);

  await page.getByText('🛹 SkateGuide', { exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText('📍 0m away', { exact: true })).toBeVisible();

  await page.getByRole('heading', { name: parkTitle }).click();
  await page.getByRole('link', { name: 'View Full Park Details' }).click();
  await expect(page).toHaveURL(new RegExp(parkRoute + '$'));
  await expect(page.getByText('0m away', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.locationProbe.calls)).toBe(1);
});

for (const { name, code, message } of [
  { name: 'denied', code: 1, message: 'Location permission denied' },
  { name: 'timed out', code: 3, message: 'Location request timed out' },
]) {
  test(`location ${name} preserves the map and search fallback`, async ({ page }) => {
    await page.goto('/map');
    const map = page.locator('#map-container .leaflet-container');
    await expect(map.locator('.leaflet-marker-icon')).toHaveCount(2);

    const useLocation = page.getByRole('button', { name: 'Use my location' });
    await useLocation.click();
    const timeout = await page.evaluate(() => window.locationProbe.timeout);
    expect(timeout).toBeGreaterThan(0);
    expect(Number.isFinite(timeout)).toBe(true);

    const search = page.getByRole('textbox', { name: 'Search spots', exact: true });
    await search.fill('E2E Tel Aviv Ledge');
    await expect(map.locator('.leaflet-marker-icon')).toHaveCount(1);
    await page.evaluate((errorCode) => window.locationProbe.finish?.(errorCode), code);

    await expect(page.getByRole('status').filter({ hasText: message })).toBeVisible();
    await expect(useLocation).toBeEnabled();
    await expect(map).toBeVisible();
    await expect(search).toHaveValue('E2E Tel Aviv Ledge');
    await expect(map.locator('.leaflet-marker-icon')).toHaveCount(1);
    await expect(map.locator(userMarker)).toHaveCount(0);
    expect(await page.evaluate(() => window.locationProbe.calls)).toBe(1);
  });
}

import { expect, test } from '@playwright/test';
import { loginFixture } from './test-database';

const addresses = [
  { formatted: 'Synthetic Second Street', lat: 32.09, lon: 34.82, placeId: 'second', resultType: 'street' },
];
const tile = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGN4AAAA4gDhFXZEAAAAAABJRU5ErkJggg==',
  'base64',
);

test.use({ serviceWorkers: 'block' });

test('Add Spot keeps a newer address when an earlier GPS request finishes', async ({ page, baseURL }) => {
  const blockedWrites: string[] = [];
  await page.route(/^https?:\/\//, (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === 'https://tile.openstreetmap.org') {
      return route.fulfill({ contentType: 'image/png', body: tile });
    }
    if (url.origin !== baseURL || url.pathname === '/_next/image') return route.abort();
    if (url.pathname === '/api/skateparks' && request.method() === 'POST') {
      blockedWrites.push(url.pathname);
      return route.abort();
    }
    if (url.pathname === '/api/geoapify/autocomplete') return route.fulfill({ json: addresses });
    if (url.pathname === '/api/geoapify/reverse') {
      return route.fulfill({ json: { formatted: addresses[0].formatted } });
    }
    return route.continue();
  });

  await page.addInitScript(() => {
    let pending: PositionCallback | undefined;
    const fixture = {
      calls: 0,
      async finish() {
        if (!pending) throw new Error('No pending GPS request');
        const success = pending;
        pending = undefined;
        success({ coords: { latitude: 32.101, longitude: 34.811 } } as GeolocationPosition);
        // Allow the GPS promise continuation and resulting render to complete.
        await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      },
    };
    Object.assign(window, { addSpotGpsFixture: fixture });
    Object.defineProperty(navigator.geolocation, 'getCurrentPosition', {
      value: (success: PositionCallback) => {
        fixture.calls += 1;
        pending = success;
      },
    });
  });

  type GpsFixture = { addSpotGpsFixture?: { calls: number; finish: () => Promise<void> } };
  const gpsCalls = () => page.evaluate(() => (window as Window & GpsFixture).addSpotGpsFixture?.calls);

  await page.goto('/login');
  await page.getByRole('textbox', { name: 'Email *' }).fill(loginFixture.email);
  await page.getByLabel('Password *').fill(loginFixture.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL('/');

  await page.goto('/add-spot');
  await expect(page.getByRole('heading', { name: 'Add New Skate Spot' })).toBeVisible();
  const form = page.locator('form');
  const gps = form.getByRole('button', { name: /Use My Location [(]GPS[)]/ });
  const search = form.getByRole('combobox', { name: 'Search address', exact: true });
  const coords = form.getByText(/Location set:/);
  await expect(gps).toBeVisible();
  expect(await gpsCalls()).toBe(0);
  await gps.click();
  expect(await gpsCalls()).toBe(1);
  await expect(coords).toHaveCount(0);

  await search.fill('Synthetic Second');
  const option = page.getByRole('listbox').getByRole('option').filter({
    has: page.getByText(addresses[0].formatted, { exact: true }),
  });
  await expect(option).toBeVisible();
  await option.click();
  await expect(coords).toHaveText(/Location set: 32[.]090000, 34[.]820000$/);
  await expect(search).toHaveValue(addresses[0].formatted);

  await page.evaluate(() => {
    const fixture = (window as Window & GpsFixture).addSpotGpsFixture;
    if (!fixture) throw new Error('GPS fixture was not installed');
    return fixture.finish();
  });
  await expect(coords).toHaveText(/Location set: 32[.]090000, 34[.]820000$/);
  await expect(search).toHaveValue(addresses[0].formatted);
  await expect(page.getByText('Location set: 32.1010, 34.8110', { exact: true })).toHaveCount(0);
  await expect(form.getByRole('button', { name: 'Hide Map', exact: true })).toBeVisible();
  expect(await gpsCalls()).toBe(1);
  expect(blockedWrites).toEqual([]);
});

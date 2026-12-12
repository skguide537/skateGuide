import { expect, test } from '@playwright/test';
import { loginFixture } from './test-database';

declare global {
  interface Window {
    addSpotLocation: { calls: number; finish?: (coords: { latitude: number; longitude: number } | null) => void };
  }
}

const tile = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGN4AAAA4gDhFXZEAAAAAABJRU5ErkJggg==',
  'base64',
);

test.use({ serviceWorkers: 'block' });

test('Add Spot centers on device location only after keyboard opt-in without selecting a spot', async ({ page, baseURL }) => {
  const spotPosts: string[] = [];
  await page.route(/^https?:\/\//, (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === 'https://tile.openstreetmap.org') {
      return route.fulfill({ contentType: 'image/png', body: tile });
    }
    if (url.origin !== baseURL || url.pathname === '/_next/image') return route.abort();
    if (url.pathname === '/api/skateparks' && request.method() === 'POST') {
      spotPosts.push(url.pathname);
      return route.abort();
    }
    if (url.pathname === '/api/geoapify/autocomplete') return route.fulfill({ json: [] });
    if (url.pathname === '/api/geoapify/reverse') {
      return route.fulfill({ json: { formatted: 'Synthetic Map Point' } });
    }
    return route.continue();
  });

  await page.addInitScript(() => {
    const probe: Window['addSpotLocation'] = { calls: 0 };
    window.addSpotLocation = probe;
    Object.defineProperties(navigator.geolocation, {
      getCurrentPosition: {
        value: (success: PositionCallback, failure: PositionErrorCallback) => {
          probe.calls++;
          probe.finish = (coords) => {
            if (coords) {
              success({ coords: { ...coords, accuracy: 5 } } as GeolocationPosition);
            } else {
              failure({ code: 1, message: 'Permission denied' } as GeolocationPositionError);
            }
          };
        },
      },
      watchPosition: { value: () => ++probe.calls },
      clearWatch: { value: () => {} },
    });
  });

  await page.goto('/login');
  await page.getByRole('textbox', { name: 'Email *' }).fill(loginFixture.email);
  await page.getByLabel('Password *').fill(loginFixture.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL('/');

  await page.goto('/add-spot');
  await expect(page.getByRole('heading', { name: 'Add New Skate Spot' })).toBeVisible();
  const form = page.locator('form');
  const map = form.locator('.leaflet-container');
  const center = map.getByRole('button', { name: 'Center on my location', exact: true });
  const currentLocation = map.locator('.my-location-marker');
  const deviceMarkerOffset = () => currentLocation.evaluate((marker) => {
    const icon = marker.getBoundingClientRect();
    const viewport = marker.closest('.leaflet-container')!.getBoundingClientRect();
    return Math.hypot(
      icon.x + icon.width / 2 - (viewport.x + viewport.width / 2),
      icon.y + icon.height / 2 - (viewport.y + viewport.height / 2),
    );
  });
  const markers = map.locator('.leaflet-marker-icon');
  const locationSet = form.getByText(/Location set:/);
  const calls = () => page.evaluate(() => window.addSpotLocation.calls);
  const loadedTile = (zoom: number) => map.locator(`img.leaflet-tile-loaded[src*="tile.openstreetmap.org/${zoom}/"]`).first();

  const showMap = form.getByRole('button', { name: 'Show Map', exact: true });
  await expect(showMap).toBeVisible();
  expect(await calls()).toBe(0);
  await showMap.press('Enter');
  await expect(center).toBeVisible();
  await expect(loadedTile(13)).toHaveJSProperty('naturalWidth', 1);
  await expect(markers).toHaveCount(0);
  await expect(locationSet).toHaveCount(0);
  expect(await calls()).toBe(0);

  for (let step = 0; step < 40 && !(await center.and(page.locator(':focus')).count()); step++) {
    await page.keyboard.press('Tab');
  }
  await expect(center).toBeFocused();
  expect(await calls()).toBe(0);
  await page.keyboard.press('Enter');
  expect(await calls()).toBe(1);
  // Keep checking the callback and write guard if activation itself selected a spot.
  expect.soft(await markers.count(), 'markers before the location callback').toBe(0);
  await page.evaluate(() => window.addSpotLocation.finish?.({ latitude: 32.091, longitude: 34.811 }));

  await expect(loadedTile(16)).toHaveJSProperty('naturalWidth', 1);
  await expect(currentLocation).toBeVisible();
  await expect.poll(deviceMarkerOffset).toBeLessThan(3);
  expect.soft(await markers.count(), 'only the device location marker is present').toBe(1);
  expect.soft(await locationSet.count(), 'no spot location is selected').toBe(0);
  await expect(form.getByRole('combobox', { name: 'Search address', exact: true })).toHaveValue('');
  expect(await calls()).toBe(1);

  await map.click({ position: { x: 100, y: 100 } });
  await expect(locationSet).toBeVisible();
  const selected = await locationSet.innerText();
  await expect(markers).toHaveCount(2);

  await center.click();
  expect(await calls()).toBe(2);
  await expect(locationSet).toHaveText(selected);
  await page.evaluate(() => window.addSpotLocation.finish?.({ latitude: 32.116, longitude: 34.84 }));
  await expect.poll(deviceMarkerOffset).toBeLessThan(3);
  await expect(locationSet).toHaveText(selected);
  await expect(markers).toHaveCount(2);

  await center.press('Space');
  expect(await calls()).toBe(3);
  await page.evaluate(() => window.addSpotLocation.finish?.(null));
  await expect(locationSet).toHaveText(selected);
  await expect(currentLocation).toBeVisible();
  await expect(markers).toHaveCount(2);
  await expect(page).toHaveURL('/add-spot');
  expect(await calls()).toBe(3);
  expect(spotPosts).toEqual([]);
});

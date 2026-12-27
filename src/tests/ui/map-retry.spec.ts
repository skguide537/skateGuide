import { expect, test } from '@playwright/test';
import { localeCookie } from '../../i18n/locale';
import { Size, SkaterLevel, Tag } from '../../types/enums';

const tile = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGN4AAAA4gDhFXZEAAAAAABJRU5ErkJggg==',
  'base64',
);
const plaza = {
  _id: '66a000000000000000000010',
  title: 'Synthetic Retry Plaza',
  description: 'Test plaza',
  location: { type: 'Point', coordinates: [34.789, 32.073] },
  tags: [Tag.Ledge], levels: [SkaterLevel.AllLevels], size: Size.Large,
  isPark: true, avgRating: 0, photoNames: [],
};

test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: 'block', permissions: [], viewport: { width: 1280, height: 800 } });

for (const scenario of [
  { locale: 'en', error: 'Unable to load skateparks', retry: 'Try again', spots: [] },
  { locale: 'he', error: 'לא הצלחנו לטעון את הספוטים', retry: 'נסו שוב', spots: [plaza] },
]) {
  test(`map recovers from an initial load failure by keyboard (${scenario.locale})`, async ({ page, baseURL }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.context().addCookies([{ name: localeCookie, value: scenario.locale, url: baseURL! }]);
    let available = false;
    await page.route(/^https?:\/\//, route => {
      const url = new URL(route.request().url());
      if (url.origin === 'https://tile.openstreetmap.org') {
        return route.fulfill({ body: tile, contentType: 'image/png' });
      }
      if (url.origin !== baseURL || /^\/(?:_next\/image|api\/geoapify)(?:\/|$)/.test(url.pathname)) {
        return route.abort();
      }
      if (url.pathname === '/api/skateparks') {
        return available
          ? route.fulfill({ json: scenario.spots })
          : route.fulfill({ status: 503, json: { error: 'Unavailable' } });
      }
      return route.continue();
    });

    await page.goto('/map');
    const container = page.locator('#map-container');
    const alert = container.getByRole('alert');
    await expect(alert).toContainText(scenario.error);
    const retry = container.getByRole('button', { name: scenario.retry, exact: true });
    await expect(retry).toBeEnabled();
    available = true;
    await retry.press('Enter');
    await expect(alert).toHaveCount(0);
    const map = container.locator('.leaflet-container');
    await expect(map).toBeVisible();
    await expect(map.locator('.leaflet-marker-icon')).toHaveCount(scenario.spots.length);
    if (scenario.spots.length) {
      await map.locator('.leaflet-marker-icon').press('Enter');
      await expect(map.locator('.leaflet-popup-content')).toContainText(plaza.title);
    } else {
      await expect(container.getByText('No spots found matching your filters.')).toBeVisible();
    }
    expect(errors).toEqual([]);
  });
}

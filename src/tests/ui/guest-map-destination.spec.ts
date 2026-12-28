import { expect, test } from '@playwright/test';
import { localeCookie } from '../../i18n/locale';
import { Size, SkaterLevel, Tag } from '../../types/enums';

const plaza = {
  _id: '66a000000000000000000010', title: 'Fixture Plaza', description: 'A synthetic spot',
  location: { type: 'Point', coordinates: [34.789, 32.073] },
  tags: [Tag.Ledge], levels: [SkaterLevel.AllLevels], size: Size.Large,
  isPark: true, avgRating: 0, photoNames: [], externalLinks: [],
};
const tile = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGN4AAAA4gDhFXZEAAAAAABJRU5ErkJggg==',
  'base64',
);

test.use({ storageState: { cookies: [], origins: [] }, permissions: [], serviceWorkers: 'block',
  viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

for (const locale of ['en', 'he']) {
  test(`guest selects a mobile map destination without sharing location (${locale})`, async ({ page, baseURL }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.context().addCookies([{ name: localeCookie, value: locale, url: baseURL! }]);
    await page.addInitScript(() => {
      const requested = () => { sessionStorage.setItem('location-called', 'yes'); };
      Object.defineProperties(navigator.geolocation, {
        getCurrentPosition: { value: requested }, watchPosition: { value: requested },
      });
    });
    await page.route(/^https?:\/\//, route => {
      const url = new URL(route.request().url());
      if (url.origin === 'https://tile.openstreetmap.org') {
        return route.fulfill({ body: tile, contentType: 'image/png' });
      }
      if (url.origin !== baseURL || url.pathname === '/_next/image' || url.pathname.startsWith('/api/geoapify')) {
        return route.abort();
      }
      if (url.pathname === '/api/skateparks') {
        return route.fulfill({ json: [
          { ...plaza, _id: 'missing', location: null },
          { ...plaza, _id: 'invalid', location: { coordinates: [35, 125] } },
          plaza,
        ] });
      }
      if (url.pathname === '/api/skateparks/' + plaza._id) {
        // A newer detail read can invalidate the marker destination.
        return route.fulfill({ json: locale === 'he' ? { ...plaza, location: null } : plaza });
      }
      return route.continue();
    });

    await page.goto('/map');
    await expect(page.locator('#map-container')).toHaveAttribute('dir', locale === 'he' ? 'rtl' : 'ltr');
    const drawer = page.locator('.MuiDrawer-paper');
    const result = drawer.getByRole('button', { name: /Fixture Plaza/ });
    if (locale === 'he') await result.tap();
    else await result.press('Enter');
    await expect(drawer).toBeHidden();
    const marker = page.locator('.leaflet-marker-icon');
    await expect(marker).toHaveCount(1);
    await expect(marker).toHaveAttribute('title', plaza.title);
    await marker.press('Enter');
    await page.locator('.leaflet-popup-content').getByRole('button', {
      name: locale === 'he' ? 'הצגת פרטים' : 'View Details',
    }).press('Enter');
    const dialog = page.getByRole('dialog');
    const destination = 'https://www.google.com/maps?q=32.073,34.789&hl=es;z=14&output=embed';
    if (locale === 'he') {
      await expect(dialog.getByText('המיקום אינו זמין')).toBeVisible();
      await expect(dialog.locator('iframe')).toHaveCount(0);
    } else {
      await expect(dialog.locator('iframe')).toHaveAttribute('title', 'Map of Fixture Plaza');
      await expect(dialog.locator('iframe')).toHaveAttribute('src', destination);
    }
    await dialog.getByRole('link', { name: 'View Full Park Details' }).press('Enter');
    await expect(page).toHaveURL('/parks/' + plaza._id);
    await expect(page.getByRole('heading', { name: plaza.title, exact: true })).toBeVisible();
    if (locale === 'he') await expect(page.locator('iframe')).toHaveCount(0);
    else await expect(page.locator('iframe')).toHaveAttribute('src', destination);
    expect(await page.evaluate(() => sessionStorage.getItem('location-called'))).toBeNull();
    expect(errors).toEqual([]);
  });
}

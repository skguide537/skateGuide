import { expect, test, type Page } from '@playwright/test';

const tile = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGN4AAAA4gDhFXZEAAAAAABJRU5ErkJggg==',
  'base64',
);
const title = 'סקייטפארק Quarter Pipe 12';

async function expectMobileMap(page: Page, detailsLabel: string) {
  const map = page.locator('#map-container .leaflet-container');
  await expect(map).toBeVisible();
  await expect(map).toBeInViewport({ ratio: 0.95 });
  await expect.poll(async () => (await map.boundingBox())?.height ?? 0).toBeGreaterThan(700);

  const tiles = map.locator('.leaflet-tile-loaded');
  await expect(tiles.first()).toBeVisible();
  await expect.poll(() => tiles.evaluateAll((images) => images.some((image) => {
    const rect = image.getBoundingClientRect();
    return (image as HTMLImageElement).naturalWidth === 1 &&
      rect.width > 0 && rect.height > 0 && rect.right > 0 && rect.bottom > 0 &&
      rect.left < window.innerWidth && rect.top < window.innerHeight;
  }))).toBe(true);
  const attribution = map.locator('.leaflet-control-attribution').getByRole('link', {
    name: 'OpenStreetMap',
    exact: true,
  });
  await expect(attribution).toBeInViewport({ ratio: 1 });
  await expect(attribution).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');

  await expect(map.locator('.leaflet-marker-icon')).toHaveCount(2);
  await map.locator('.leaflet-marker-icon').first().press('Enter');
  const popup = map.locator('.leaflet-popup-content');
  await expect(popup.getByText(title, { exact: true })).toBeVisible();
  await popup.getByRole('button', { name: detailsLabel, exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('link', { name: 'View Full Park Details' })).toHaveAttribute(
    'href', '/parks/66a000000000000000000010',
  );
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
}

test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: 'block', permissions: [] });

for (const mobile of [false, true]) {
  test.describe(mobile ? 'mobile' : 'desktop', () => {
    test.use(mobile
      ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
      : { viewport: { width: 1280, height: 800 } });

    test('Hebrew map discovery and the persistent English switch', async ({ page, baseURL }) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error' && /hydrat|Minified React error/i.test(message.text())) {
          errors.push(message.text());
        }
      });
      await page.context().route(/^https?:\/\//, async (route) => {
        const url = new URL(route.request().url());
        if (route.request().method() !== 'GET') return route.abort();
        if (url.origin === 'https://tile.openstreetmap.org') {
          return route.fulfill({ body: tile, contentType: 'image/png' });
        }
        if (url.origin !== baseURL || /^\/(?:_next\/image|api\/geoapify)(?:\/|$)/.test(url.pathname)) {
          return route.abort();
        }
        if (url.pathname === '/api/skateparks' && !url.search) {
          const result = await route.fetch({ maxRedirects: 0 });
          const spots: { title: string }[] = await result.json();
          return route.fulfill({
            response: result,
            json: spots.map((spot) => spot.title === 'E2E Tel Aviv Plaza' ? { ...spot, title } : spot),
          });
        }
        return route.continue();
      });

      await page.addInitScript(() => {
        const noteRequest = () => { throw new Error('Unexpected device location request'); };
        Object.defineProperties(navigator.geolocation, {
          getCurrentPosition: { value: noteRequest },
          watchPosition: { value: noteRequest },
        });
      });

      const response = await page.goto('/');
      expect(await response!.text()).toMatch(/<html\b[^>]*lang="he"[^>]*dir="rtl"/);
      const root = page.locator('html');
      await expect(root).toHaveAttribute('lang', 'he');
      await expect(root).toHaveAttribute('dir', 'rtl');
      const header = page.getByRole('banner');
      await expect(header).toHaveCSS('direction', 'rtl');
      await expect(header.getByRole('button', { name: 'English', exact: true })).toBeVisible();

      if (mobile) {
        await header.getByRole('button', { name: 'פתיחת תפריט ניווט' }).press('Enter');
        await page.getByRole('menu').getByRole('link', { name: 'מפה', exact: true }).press('Enter');
      } else {
        await header.getByRole('link', { name: 'פתיחת המפה', exact: true }).press('Enter');
      }
      await expect(page).toHaveURL('/map');
      const sidebar = mobile ? page.locator('.MuiDrawer-paper') : page.locator('#map-container');
      const search = sidebar.getByRole('textbox', { name: 'חיפוש ספוטים', exact: true });
      await expect(search).toBeVisible();
      const mapHeading = sidebar.getByRole('heading', { name: 'ספוטים לסקייט', exact: true });
      await expect(mapHeading).toHaveCSS('direction', 'rtl');
      if (!mobile) {
        const heading = await mapHeading.boundingBox();
        expect(heading?.x).toBeGreaterThan(640);
      }
      await search.fill('סקייט');
      await expect(sidebar.getByText(title, { exact: true })).toBeVisible();
      await expect(sidebar.getByText('E2E Tel Aviv Ledge', { exact: true })).toHaveCount(0);
      await expect(sidebar.getByText('1 מתוך 2 ספוטים', { exact: true })).toBeVisible();
      await search.clear();
      await expect(sidebar.getByText('E2E Tel Aviv Ledge', { exact: true })).toBeVisible();
      await sidebar.getByRole('button', { name: 'הצגת מסננים', exact: true }).press('Enter');
      await expect(sidebar.getByRole('button', { name: 'הסתרת מסננים', exact: true })).toHaveAttribute('aria-expanded', 'true');

      if (mobile) {
        await sidebar.getByRole('button', { name: 'סגירת רשימת הספוטים', exact: true }).press('Enter');
        await expect(sidebar).toBeHidden();
        await expectMobileMap(page, 'הצגת פרטים');
      }
      await header.getByRole('button', { name: 'English', exact: true }).press('Enter');
      await expect(root).toHaveAttribute('lang', 'en');
      await expect(root).toHaveAttribute('dir', 'ltr');
      await expect(header).toHaveCSS('direction', 'ltr');
      await expect(sidebar.getByRole('textbox', { name: 'Search spots', exact: true })).toBeVisible();
      if (mobile) {
        await sidebar.getByRole('button', { name: 'Close skate spots', exact: true }).press('Enter');
        await expect(sidebar).toBeHidden();
        await expectMobileMap(page, 'View Details');
      }

      await page.goto('/');
      const reloaded = await page.reload();
      expect(await reloaded!.text()).toMatch(/<html\b[^>]*lang="en"[^>]*dir="ltr"/);
      await expect(root).toHaveAttribute('dir', 'ltr');
      await header.getByRole('button', { name: 'עברית', exact: true }).press('Enter');
      await expect(root).toHaveAttribute('lang', 'he');
      await expect(root).toHaveAttribute('dir', 'rtl');
      expect(errors).toEqual([]);
    });
  });
}

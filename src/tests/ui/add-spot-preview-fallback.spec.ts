import { expect, test } from '@playwright/test';
import { loginFixture } from './test-database';

const tile = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGN4AAAA4gDhFXZEAAAAAABJRU5ErkJggg==',
  'base64',
);

test.use({ serviceWorkers: 'block' });

test('Add Spot allows manual map selection when address search is unavailable', async ({ page, baseURL }) => {
  const blockedWrites: string[] = [];
  const searches: string[] = [];

  await page.route(/^https?:\/\//, (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method) &&
        !(url.origin === baseURL && method === 'POST' && url.pathname === '/api/auth/login')) {
      blockedWrites.push(method + ' ' + url.pathname);
      return route.abort();
    }
    if (url.origin === 'https://tile.openstreetmap.org') {
      return route.fulfill({ contentType: 'image/png', body: tile });
    }
    if (url.origin !== baseURL || url.pathname === '/_next/image') return route.abort();
    if (url.pathname === '/api/geoapify/autocomplete') {
      searches.push(url.searchParams.get('text') ?? '');
      return route.fulfill({ status: 503, json: { error: 'Service unavailable' } });
    }
    if (url.pathname.startsWith('/api/geoapify/')) return route.abort();
    return route.continue();
  });

  await page.goto('/login');
  await page.getByRole('textbox', { name: 'Email *' }).fill(loginFixture.email);
  await page.getByLabel('Password *').fill(loginFixture.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL('/');
  await page.getByRole('banner').getByRole('link', { name: 'Add New Spot', exact: true }).click();
  await expect(page).toHaveURL('/add-spot');
  await expect(page.getByRole('heading', { name: 'Add New Skate Spot' })).toBeVisible();

  const form = page.locator('form');
  const title = 'Synthetic Manual Map Spot';
  const description = 'A concrete ledge with a clear approach.';
  const query = 'Synthetic Unavailable Street';
  const titleInput = form.getByRole('textbox', { name: 'Title' });
  const descriptionInput = form.getByRole('textbox', { name: 'Description' });
  const size = form.getByRole('combobox', { name: 'Size', exact: true });
  const levels = form.getByRole('combobox', { name: 'Difficulty Levels', exact: true });
  const address = form.getByRole('combobox', { name: 'Search address', exact: true });
  const submit = form.getByRole('button', { name: 'Submit Skate Spot' });
  const selectedPoint = form.getByText(/Location set: -?\d+\.\d{6}, -?\d+\.\d{6}/);

  await titleInput.fill(title);
  await descriptionInput.fill(description);
  await size.click();
  await page.getByRole('option', { name: 'Medium', exact: true }).click();
  await levels.click();
  await page.getByRole('option', { name: 'Beginner', exact: true }).click();
  await page.keyboard.press('Escape');

  await address.fill(query);
  await expect(page.getByRole('alert').getByText('Search failed: Service Unavailable', { exact: true })).toBeVisible();
  await expect(address).toHaveValue(query);
  await expect(submit).toBeDisabled();

  await form.getByRole('button', { name: 'Show Map', exact: true }).click();
  const map = form.locator('.leaflet-container');
  const markers = map.locator('.leaflet-marker-icon');
  await expect(map.locator('img.leaflet-tile-loaded').first()).toHaveJSProperty('naturalWidth', 1);
  await expect(markers).toHaveCount(0);
  await expect(selectedPoint).toHaveCount(0);
  await expect(submit).toBeDisabled();

  await map.click({ position: { x: 120, y: 100 } });
  await expect(selectedPoint).toBeVisible();
  await expect(markers).toHaveCount(1);
  await expect(titleInput).toHaveValue(title);
  await expect(descriptionInput).toHaveValue(description);
  await expect(size).toHaveText('Medium');
  await expect(levels).toHaveText('Beginner');
  await expect(submit).toBeEnabled();
  await expect(page).toHaveURL('/add-spot');
  expect(searches).toEqual([query]);
  expect(blockedWrites).toEqual([]);
});

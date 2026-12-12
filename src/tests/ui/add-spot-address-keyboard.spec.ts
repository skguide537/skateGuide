import { expect, test } from '@playwright/test';
import { loginFixture } from './test-database';

const addresses = [
  { formatted: 'Synthetic First Street', lat: 32.07, lon: 34.78, placeId: 'first', resultType: 'street' },
  { formatted: 'Synthetic Second Street', lat: 32.09, lon: 34.82, placeId: 'second', resultType: 'street' },
];
const tile = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGN4AAAA4gDhFXZEAAAAAABJRU5ErkJggg==',
  'base64',
);

test.use({ serviceWorkers: 'block' });

test('Add Spot selects an address by keyboard without submitting', async ({ page, baseURL }) => {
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
    if (url.pathname === '/api/geoapify/autocomplete') return route.fulfill({ json: addresses });
    if (url.pathname === '/api/geoapify/reverse') {
      return route.fulfill({ json: { formatted: addresses[1].formatted } });
    }
    return route.continue();
  });

  await page.goto('/login');
  await page.getByRole('textbox', { name: 'Email *' }).fill(loginFixture.email);
  await page.getByLabel('Password *').fill(loginFixture.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL('/');

  await page.goto('/add-spot');
  await expect(page.getByRole('heading', { name: 'Add New Skate Spot' })).toBeVisible();
  const form = page.locator('form');
  await expect(form.getByPlaceholder(/^Type at least 3 characters/)).toBeVisible();
  const address = form.getByRole('combobox', { name: 'Search address', exact: true });
  await expect(address).toBeVisible();

  await form.getByRole('textbox', { name: 'Title' }).fill('Synthetic Keyboard Spot');
  for (const [label, option] of [['Size', 'Medium'], ['Difficulty Levels', 'Beginner']]) {
    await form.locator('.MuiFormControl-root').filter({
      has: page.locator('label').getByText(label, { exact: true }),
    }).getByRole('combobox').click();
    await page.getByRole('option', { name: option, exact: true }).click();
  }
  await page.keyboard.press('Escape');

  await address.fill('Synthetic');
  const list = page.getByRole('listbox');
  await expect(list.getByRole('option')).toHaveCount(2);
  for (const { formatted } of addresses) {
    const option = list.getByRole('option').filter({ hasText: formatted });
    await expect(option).toHaveAttribute('id', /\S+/);
    await page.keyboard.press('ArrowDown');
    await expect(address).toHaveAttribute('aria-activedescendant', (await option.getAttribute('id')) ?? '');
  }
  await page.keyboard.press('Enter');

  await expect(address).toBeFocused();
  await expect(address).toHaveValue(addresses[1].formatted);
  await expect(list).toBeHidden();
  await expect(form.getByText('Location set: 32.090000, 34.820000')).toBeVisible();
  await expect(form.getByRole('button', { name: 'Submit Skate Spot' })).toBeEnabled();
  await expect(page).toHaveURL('/add-spot');
  expect(spotPosts).toEqual([]);
});

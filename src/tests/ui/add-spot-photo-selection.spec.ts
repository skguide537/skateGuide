import { expect, test } from '@playwright/test';
import { loginFixture } from './test-database';

const syntheticPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGN4AAAA4gDhFXZEAAAAAABJRU5ErkJggg==',
  'base64',
);

test.use({ serviceWorkers: 'block' });

test('Add Spot updates the photo count when the chooser selection changes', async ({ page, baseURL }) => {
  const photoOrCreateRequests: string[] = [];

  await page.route(/^https?:\/\//, (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const isWrite = !['GET', 'HEAD', 'OPTIONS'].includes(method);

    if (isWrite && (
      url.origin !== baseURL ||
      /^\/api\/(?:skateparks|upload)(?:\/|$)/.test(url.pathname) ||
      request.headers()['content-type']?.startsWith('multipart/form-data')
    )) {
      photoOrCreateRequests.push(`${method} ${url.pathname}`);
      return route.abort();
    }

    return url.origin === baseURL && !/^\/(?:_next\/image|api\/geoapify)(?:\/|$)/.test(url.pathname)
      ? route.continue()
      : route.abort();
  });

  await page.goto('/login');
  await page.getByRole('textbox', { name: 'Email *' }).fill(loginFixture.email);
  await page.getByLabel('Password *').fill(loginFixture.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL('/');

  await page.goto('/add-spot');
  await expect(page.getByRole('heading', { name: 'Add New Skate Spot' })).toBeVisible();

  const chooser = page.locator('input#file-upload[type="file"]');
  await expect(chooser).toHaveAccessibleName('Choose Files');
  const status = page.locator('label[for="file-upload"]').getByRole('status');
  const emptyPrompt = 'Click to select photos or drag and drop';
  const submit = page.getByRole('button', { name: 'Submit Skate Spot' });
  const firstPhoto = { name: 'synthetic-first.png', mimeType: 'image/png', buffer: syntheticPng };
  const secondPhoto = { ...firstPhoto, name: 'synthetic-second.png' };

  await expect(chooser).toHaveAttribute('accept', 'image/*');
  await expect(chooser).toHaveJSProperty('multiple', true);
  await expect(status).toBeVisible();
  await expect(status).toHaveText(emptyPrompt);

  await chooser.setInputFiles([firstPhoto, secondPhoto]);
  await expect(chooser).toHaveAccessibleName('Choose Files');
  await expect(status).toBeVisible();
  await expect(status).toHaveText('2 file(s) selected');
  await expect(submit).toBeDisabled();

  await chooser.setInputFiles(secondPhoto);
  await expect(chooser).toHaveAccessibleName('Choose Files');
  await expect(status).toBeVisible();
  await expect(status).toHaveText('1 file(s) selected');

  await chooser.setInputFiles([]);
  await expect(chooser).toHaveAccessibleName('Choose Files');
  await expect(status).toBeVisible();
  await expect(status).toHaveText(emptyPrompt);
  await expect(page).toHaveURL('/add-spot');
  expect(photoOrCreateRequests).toEqual([]);
});

test('Add Spot shows keyboard focus on the photo picker and opens the native chooser', async ({ page, baseURL }) => {
  const writes: string[] = [];
  await page.route(/^https?:\/\//, (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== baseURL || /^\/(?:_next\/image|api\/geoapify)(?:\/|$)/.test(url.pathname)) {
      return route.abort();
    }
    if (request.method() === 'POST' && /^\/api\/(?:skateparks|upload)(?:\/|$)/.test(url.pathname)) {
      writes.push(url.pathname);
      return route.abort();
    }
    return route.continue();
  });

  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/login');
  await page.getByRole('textbox', { name: 'Email *' }).fill(loginFixture.email);
  await page.getByLabel('Password *').fill(loginFixture.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL('/');

  await page.goto('/add-spot');
  await expect(page.getByRole('heading', { name: 'Add New Skate Spot' })).toBeVisible();
  const chooser = page.locator('input#file-upload[type="file"]');
  await expect(chooser).toHaveAccessibleName('Choose Files');
  const surface = page.locator('label[for="file-upload"]');
  const addLink = page.getByRole('button', { name: 'Add', exact: true });
  await expect(surface).toBeVisible();
  await expect(surface).toHaveCSS('outline-style', 'none');

  await page.getByPlaceholder(/^Add a link/).focus();
  await page.keyboard.press('Tab');
  await expect(addLink).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(chooser).toBeFocused();
  await expect(surface).toHaveCSS('outline-style', 'solid');
  await expect(surface).toHaveCSS('outline-width', '2px');
  await expect(surface).toHaveCSS('outline-color', 'rgb(52, 152, 219)');
  await expect(surface).toHaveCSS('outline-offset', '2px');

  const [dialog] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.keyboard.press('Space'),
  ]);
  expect(dialog.isMultiple()).toBe(true);
  await expect(chooser).toHaveValue('');
  await page.keyboard.press('Shift+Tab');
  await expect(addLink).toBeFocused();
  await expect(surface).toHaveCSS('outline-style', 'none');
  await expect(page).toHaveURL('/add-spot');
  expect(writes).toEqual([]);
});

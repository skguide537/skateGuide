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

  const chooser = page.getByLabel(/Choose Files/);
  const emptyPrompt = page.getByText('Click to select photos or drag and drop');
  const submit = page.getByRole('button', { name: 'Submit Skate Spot' });
  const firstPhoto = { name: 'synthetic-first.png', mimeType: 'image/png', buffer: syntheticPng };
  const secondPhoto = { ...firstPhoto, name: 'synthetic-second.png' };

  await expect(chooser).toHaveAttribute('accept', 'image/*');
  await expect(chooser).toHaveJSProperty('multiple', true);
  await expect(emptyPrompt).toBeVisible();

  await chooser.setInputFiles([firstPhoto, secondPhoto]);
  await expect(page.getByText('2 file(s) selected', { exact: true })).toBeVisible();
  await expect(submit).toBeDisabled();

  await chooser.setInputFiles(secondPhoto);
  await expect(page.getByText('1 file(s) selected', { exact: true })).toBeVisible();

  await chooser.setInputFiles([]);
  await expect(emptyPrompt).toBeVisible();
  await expect(page).toHaveURL('/add-spot');
  expect(photoOrCreateRequests).toEqual([]);
});

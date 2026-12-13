import { expect, test, type Request } from '@playwright/test';
import { loginFixture } from './test-database';

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGN4AAAA4gDhFXZEAAAAAABJRU5ErkJggg==',
  'base64',
);
const photo = { name: 'synthetic-ledge.png', mimeType: 'image/png', buffer: png };
const address = { formatted: 'Synthetic Photo Street', lat: 32.073, lon: 34.789, placeId: 'photo-address', resultType: 'street' };
const title = 'Synthetic Photo Ledge';
const description = 'A low concrete ledge and a smooth approach.';
const pending = 'Spot submitted for review.';

test.use({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  serviceWorkers: 'block',
});

async function summarizeSubmission(request: Request) {
  const contentType = request.headers()['content-type'];
  const body = request.postDataBuffer();
  if (!contentType?.startsWith('multipart/form-data;') || !body) return null;
  const submission = await new Response(new Uint8Array(body), {
    headers: { 'content-type': contentType },
  }).formData();
  const file = submission.get('photos');
  return {
    parts: [...submission.keys()],
    spot: JSON.parse(String(submission.get('data'))) as unknown,
    photo: file instanceof File ? {
      name: file.name,
      type: file.type,
      size: file.size,
      matchesFixture: Buffer.from(await file.arrayBuffer()).equals(png),
    } : null,
  };
}

test('mobile Add Spot retains a selected photo for manual retry after a transient failure', async ({ page, baseURL }) => {
  const submissions: Awaited<ReturnType<typeof summarizeSubmission>>[] = [];
  const blockedWrites: string[] = [];
  let attempts = 0;

  await page.route(/^https?:\/\//, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const write = !['GET', 'HEAD', 'OPTIONS'].includes(method);

    if (url.origin === baseURL && method === 'POST' && url.pathname === '/api/skateparks') {
      const attempt = ++attempts;
      if (attempt > 2) return route.abort();
      submissions.push(await summarizeSubmission(request));
      return route.fulfill(attempt === 1
        ? { status: 500, json: { error: 'Synthetic transient upload failure' } }
        : { status: 201, json: { title, isApproved: false } });
    }

    if (write && !(url.origin === baseURL && method === 'POST' && url.pathname === '/api/auth/login')) {
      blockedWrites.push(method + ' ' + url.pathname);
      return route.abort();
    }
    if (url.origin === 'https://tile.openstreetmap.org') {
      return route.fulfill({ contentType: 'image/png', body: png });
    }
    if (url.origin !== baseURL || url.pathname === '/_next/image') return route.abort();
    if (url.pathname === '/api/geoapify/autocomplete') return route.fulfill({ json: [address] });
    if (url.pathname === '/api/geoapify/reverse') return route.fulfill({ json: { formatted: address.formatted } });
    return route.continue();
  });

  await page.goto('/login');
  await page.getByRole('textbox', { name: 'Email *' }).fill(loginFixture.email);
  await page.getByLabel('Password *').fill(loginFixture.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).tap();
  await expect(page).toHaveURL('/');
  await page.getByRole('button', { name: 'Open navigation menu' }).tap();
  await page.getByRole('menu').getByRole('link', { name: 'Add Spot', exact: true }).tap();
  await expect(page).toHaveURL('/add-spot');
  await expect(page.getByRole('heading', { name: 'Add New Skate Spot' })).toBeVisible();

  const form = page.locator('form');
  const titleInput = form.getByRole('textbox', { name: 'Title' });
  const descriptionInput = form.getByRole('textbox', { name: 'Description' });
  const size = form.getByRole('combobox', { name: 'Size', exact: true });
  const levels = form.getByRole('combobox', { name: 'Difficulty Levels', exact: true });
  const addressInput = form.getByRole('combobox', { name: 'Search address', exact: true });
  const location = form.getByText('Location set: 32.073000, 34.789000');
  const photoCount = form.getByText('1 file(s) selected', { exact: true });
  const submit = form.getByRole('button', { name: 'Submit Skate Spot' });
  const pendingToast = page.getByRole('alert').getByText(pending, { exact: true });
  const addedToast = page.getByRole('alert').getByText('Skatepark added!', { exact: true });

  await form.getByLabel(/Choose Files/).setInputFiles(photo);
  await expect(photoCount).toBeVisible();
  await titleInput.fill(title);
  await descriptionInput.fill(description);
  await size.tap();
  await page.getByRole('option', { name: 'Medium', exact: true }).tap();
  await levels.tap();
  await page.getByRole('option', { name: 'Beginner', exact: true }).tap();
  await page.keyboard.press('Escape');
  await addressInput.fill(address.formatted);
  await page.getByRole('option', { name: address.formatted }).tap();
  await expect(location).toBeVisible();
  await expect(submit).toBeEnabled();
  expect(attempts).toBe(0);

  await submit.tap();
  await expect(page.getByRole('alert').getByText('Failed to create skatepark: Internal Server Error', { exact: true })).toBeVisible();
  await expect(pendingToast).toBeHidden();
  await expect(addedToast).toBeHidden();
  await expect(page).toHaveURL('/add-spot');
  await expect(titleInput).toHaveValue(title);
  await expect(descriptionInput).toHaveValue(description);
  await expect(size).toHaveText('Medium');
  await expect(levels).toHaveText('Beginner');
  await expect(location).toBeVisible();
  await expect(photoCount).toBeVisible();
  await expect(submit).toBeEnabled();
  expect(attempts).toBe(1);

  await submit.tap();
  await expect(pendingToast).toBeVisible();
  await expect(addedToast).toBeHidden();
  await expect(page).toHaveURL('/');
  expect(attempts).toBe(2);
  expect(blockedWrites).toEqual([]);
  expect(submissions).toHaveLength(2);
  for (const submission of submissions) {
    expect(submission).toMatchObject({
      parts: ['data', 'photos'],
      spot: {
        title,
        description,
        size: 'Medium',
        levels: ['Beginner'],
        location: { type: 'Point', coordinates: [address.lon, address.lat] },
      },
      photo: { name: photo.name, type: photo.mimeType, size: png.length, matchesFixture: true },
    });
  }
});

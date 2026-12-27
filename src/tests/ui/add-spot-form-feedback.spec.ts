import { expect, test, type Page, type Request } from '@playwright/test';
import { loginFixture } from './test-database';

const address = 'Synthetic Test Street';
const latitude = 32.073;
const longitude = 34.789;
const tile = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGN4AAAA4gDhFXZEAAAAAABJRU5ErkJggg==',
  'base64',
);

test.use({ serviceWorkers: 'block' });

for (const outcome of [
  { name: 'approval unspecified', isApproved: undefined, message: 'Skatepark added!' },
  { name: 'pending review', isApproved: false, message: 'Spot submitted for review.' },
]) {
  test(`signed-in skater corrects a required field and retries a no-photo submission (${outcome.name})`, ({ page, baseURL }) =>
    checkSubmissionFeedback(page, baseURL, outcome.isApproved, outcome.message));
}

test('rapid submits and blocked storage leave a confirmed spot protected until navigation', async ({ page, baseURL }) => {
  await page.clock.install();
  await checkSubmissionFeedback(page, baseURL, false, 'Spot submitted for review.', 'blocked storage');
});

async function checkSubmissionFeedback(
  page: Page,
  baseURL: string | undefined,
  isApproved: boolean | undefined,
  successMessage: string,
  scenario: 'retry' | 'blocked storage' = 'retry',
) {
  const title = 'Synthetic Ledge Submission';
  const description = 'A curb-height ledge with a smooth approach.';
  const failure = 'Could not save your spot. Please try again.';
  const submissions: Request[] = [];

  await page.route(/^https?:\/\//, (route) => {
    const url = new URL(route.request().url());
    return url.origin === baseURL && url.pathname !== '/_next/image'
      ? route.continue()
      : route.abort();
  });
  await page.route('https://tile.openstreetmap.org/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: tile }));
  await page.route((url) => url.origin === baseURL && url.pathname === '/api/geoapify/autocomplete', (route) =>
    route.fulfill({
      json: [{
        formatted: address,
        lat: latitude,
        lon: longitude,
        placeId: 'synthetic-address',
        resultType: 'street',
      }],
    }));
  await page.route((url) => url.origin === baseURL && url.pathname === '/api/geoapify/reverse', (route) =>
    route.fulfill({ json: { formatted: address } }));
  await page.route((url) => url.origin === baseURL && url.pathname === '/api/skateparks', async (route) => {
    const request = route.request();
    if (request.method() !== 'POST') return route.fallback();

    submissions.push(request);
    await route.fulfill(scenario === 'retry' && submissions.length === 1
      ? { status: 500, json: { message: failure } }
      : { status: 201, json: { title, isApproved } });
  });

  await page.goto('/login');
  await page.getByRole('textbox', { name: 'Email *' }).fill(loginFixture.email);
  await page.getByLabel('Password *').fill(loginFixture.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL('/');

  await page.goto('/add-spot');
  await expect(page.getByRole('heading', { name: 'Add New Skate Spot' })).toBeVisible();

  const form = page.locator('form');
  const titleInput = form.getByRole('textbox', { name: 'Title' });
  const descriptionInput = form.getByRole('textbox', { name: 'Description' });
  const size = form.getByRole('combobox', { name: 'Size', exact: true });
  const levels = form.getByRole('combobox', { name: 'Difficulty Levels', exact: true });
  const addressInput = form.getByPlaceholder(/^Type at least 3 characters/);
  const location = form.getByText('Location set: 32.073000, 34.789000');
  const submit = form.getByRole('button', { name: 'Submit Skate Spot' });

  await descriptionInput.fill(description);
  await size.click();
  await page.getByRole('option', { name: 'Medium', exact: true }).click();
  await levels.click();
  await page.getByRole('option', { name: 'Beginner', exact: true }).click();
  await page.keyboard.press('Escape');
  await addressInput.fill(address);
  await page.getByRole('option', { name: address }).click();
  await expect(location).toBeVisible();

  await expect(titleInput).toHaveValue('');
  await expect(submit).toBeDisabled();
  await titleInput.press('Enter');
  await titleInput.fill(title);
  await expect(submit).toBeEnabled();
  expect(submissions).toHaveLength(0);

  if (scenario === 'blocked storage') {
    // Keep the redirect window open even on a slow worker.
    await page.clock.pauseAt(new Date(Date.now() + 5000));
    await form.evaluate(node => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (this: Storage, key: string, value: string) {
        if (key === 'spotJustAdded') {
          node.setAttribute('data-storage-blocked', 'true');
          throw new DOMException('Synthetic storage failure', 'QuotaExceededError');
        }
        original.call(this, key, value);
      };
      const target = node as HTMLFormElement;
      target.requestSubmit();
      target.requestSubmit();
    });
    await expect(form).toHaveAttribute('data-storage-blocked', 'true');
    await page.clock.runFor(150);
    await expect(page.getByRole('alert').getByText(successMessage, { exact: true })).toBeVisible();
    await expect(form.locator('button[type="submit"]')).toBeDisabled();
    await form.evaluate(node => (node as HTMLFormElement).requestSubmit());
    await page.clock.resume();
    await expect(page).toHaveURL('/');
    expect(submissions).toHaveLength(1);
    return;
  }

  await submit.click();
  await expect(page.getByRole('alert').filter({ hasText: failure })).toBeVisible();
  await expect(page).toHaveURL('/add-spot');
  await expect(titleInput).toHaveValue(title);
  await expect(descriptionInput).toHaveValue(description);
  await expect(size).toHaveText('Medium');
  await expect(levels).toHaveText('Beginner');
  await expect(location).toBeVisible();
  await expect(submit).toBeEnabled();
  expect(submissions).toHaveLength(1);

  await submit.click();
  await expect(page.getByRole('alert').getByText(successMessage, { exact: true })).toBeVisible();
  await expect(page).toHaveURL('/');
  expect(submissions).toHaveLength(2);
  for (const request of submissions) {
    const submission = await new Response(new Uint8Array(request.postDataBuffer()!), {
      headers: { 'content-type': request.headers()['content-type'] },
    }).formData();
    expect([...submission.keys()]).toEqual(['data']);
    expect(JSON.parse(String(submission.get('data')))).toMatchObject({
      title,
      description,
      size: 'Medium',
      levels: ['Beginner'],
      location: { type: 'Point', coordinates: [longitude, latitude] },
    });
  }
}

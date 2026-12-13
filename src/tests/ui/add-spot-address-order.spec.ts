import { expect, test } from '@playwright/test';
import { loginFixture } from './test-database';

const endpoint = '/api/geoapify/autocomplete';
const older = 'Synthetic Old';
const newer = 'Synthetic New';
const cleared = 'Synthetic Clear';
const resultName = (query: string) => query + ' Street';

test.use({ serviceWorkers: 'block' });

test('Add Spot keeps autocomplete suggestions tied to the latest address input', async ({ page, baseURL }) => {
  const gates = new Map([
    [older, Promise.withResolvers<void>()],
    [cleared, Promise.withResolvers<void>()],
  ]);
  const queries: string[] = [];
  const blockedWrites: string[] = [];
  await page.route(/^https?:\/\//, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method) &&
        !(url.origin === baseURL && method === 'POST' && url.pathname === '/api/auth/login')) {
      blockedWrites.push(method + ' ' + url.pathname);
      return route.abort();
    }
    if (url.origin !== baseURL || url.pathname === '/_next/image') return route.abort();
    if (url.pathname === '/api/geoapify/reverse') return route.abort();
    if (url.pathname !== endpoint) return route.continue();
    const query = url.searchParams.get('text') ?? '';
    queries.push(query);
    await gates.get(query)?.promise;
    return route.fulfill({
      json: [{ formatted: resultName(query), lat: 32.073, lon: 34.789, placeId: query, resultType: 'street' }],
    });
  });

  // A network response event alone can precede JSON parsing and the resulting render.
  await page.addInitScript((path) => {
    const readJson = Response.prototype.json;
    Response.prototype.json = async function () {
      const body = await readJson.call(this);
      const url = new URL(this.url || location.href);
      if (url.pathname === path) {
        requestAnimationFrame(() => requestAnimationFrame(() => {
          document.documentElement.dataset.addressResponse = url.searchParams.get('text') ?? '';
        }));
      }
      return body;
    };
  }, endpoint);

  await page.goto('/login');
  await page.getByRole('textbox', { name: 'Email *' }).fill(loginFixture.email);
  await page.getByLabel('Password *').fill(loginFixture.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL('/');
  await page.getByRole('banner').getByRole('link', { name: 'Add New Spot', exact: true }).click();
  await expect(page).toHaveURL('/add-spot');

  const address = page.getByRole('combobox', { name: 'Search address', exact: true });
  const progress = page.locator('form').getByRole('progressbar');
  const option = (query: string) => page.getByRole('option', { name: resultName(query) });
  const waitForQuery = (query: string) => page.waitForRequest((request) => {
    const url = new URL(request.url());
    return url.pathname === endpoint && url.searchParams.get('text') === query;
  });
  const release = async (query: string) => {
    gates.get(query)!.resolve();
    await expect(page.locator('html')).toHaveAttribute('data-address-response', query);
  };

  try {
    await Promise.all([waitForQuery(older), address.fill(older)]);
    await expect(progress).toBeVisible();
    await address.fill(newer);
    await expect(option(newer)).toBeVisible();
    await expect(progress).toBeHidden();

    await release(older);
    expect.soft(await option(newer).count(), 'the newer suggestion survives the older response').toBe(1);
    expect.soft(await option(older).count(), 'the older suggestion never replaces it').toBe(0);

    await Promise.all([waitForQuery(cleared), address.fill(cleared)]);
    await expect(progress).toBeVisible();
    await address.clear();
    await expect(address).toHaveValue('');
    await release(cleared);
    await address.press('ArrowDown');
    await expect(progress).toBeHidden();
    await expect(address).toHaveValue('');
    expect.soft(await page.getByRole('option').count(), 'clearing leaves no late suggestions').toBe(0);
    expect(queries).toEqual([older, newer, cleared]);
    expect(blockedWrites).toEqual([]);
  } finally {
    for (const gate of gates.values()) gate.resolve();
  }
});

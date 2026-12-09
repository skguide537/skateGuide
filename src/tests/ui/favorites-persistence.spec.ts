import { randomUUID } from 'node:crypto';
import { expect, test, type Locator } from '@playwright/test';
import mongoose from 'mongoose';
import User from '../../models/User';
import { connectToTestDatabase, loginFixture } from './test-database';

const spotId = '66a000000000000000000010';
const spotTitle = 'E2E Tel Aviv Plaza';

test.use({ serviceWorkers: 'block' });

test('a signed-in skater keeps a saved spot in their profile until removing it', async ({ page, baseURL }) => {
  const email = `playwright.e2e.favorites.${randomUUID()}@example.com`;
  await connectToTestDatabase();
  let userId: string;
  try {
    const user = await User.create({
      email,
      name: 'Favorites Test Skater',
      password: loginFixture.password,
      role: 'user',
    });
    userId = user.id;
  } finally {
    await mongoose.disconnect();
  }

  await page.context().route(/^https?:\/\//, (route) => {
    const url = new URL(route.request().url());
    // Block the optimizer too so it cannot fetch provider images server-side.
    return url.origin === baseURL && url.pathname !== '/_next/image'
      ? route.continue()
      : route.abort();
  });

  const waitForFavorites = (method: 'GET' | 'POST') => page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.origin === baseURL && url.pathname === '/api/favorites' &&
      url.search === '' && response.request().method() === method;
  });

  const toggleFavorite = async (button: Locator, action: 'added' | 'removed') => {
    const [response] = await Promise.all([waitForFavorites('POST'), button.click()]);
    expect(response.status()).toBe(200);
    expect(response.request().postDataJSON()).toEqual({ spotId });
    expect(await response.json()).toMatchObject({ action });
  };

  const favoritesTab = page.getByRole('tab', { name: 'Favorites', exact: true });
  const reloadFavorites = async (expected: string[]) => {
    const [response] = await Promise.all([waitForFavorites('GET'), page.reload()]);
    expect(response.status()).toBe(200);
    expect(await response.json()).toMatchObject({ favorites: expected });
    await favoritesTab.click();
  };

  await page.goto('/login');
  await page.getByRole('textbox', { name: 'Email *' }).fill(email);
  await page.getByLabel('Password *').fill(loginFixture.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);

  const discoveryCard = page.locator('.MuiCard-root').filter({
    has: page.getByRole('button', { name: `View details for ${spotTitle}`, exact: true }),
  });
  await toggleFavorite(discoveryCard.getByRole('button', { name: 'Add to favorites', exact: true }), 'added');
  await expect(discoveryCard.getByRole('button', { name: 'Remove from favorites', exact: true })).toBeVisible();

  const profilePath = `/profile/${userId}`;
  await page.locator(`a[href="${profilePath}"]:visible`).click();
  await expect(page).toHaveURL(`${baseURL}${profilePath}`);
  await expect(favoritesTab).toBeVisible();
  await reloadFavorites([spotId]);

  const savedSpot = page.getByText(spotTitle, { exact: true });
  await expect(savedSpot).toBeVisible();
  await savedSpot.click();
  const details = page.getByRole('dialog');
  await toggleFavorite(details.getByRole('button', { name: 'Remove from favorites', exact: true }), 'removed');
  await expect(page.getByText('No favorites yet.', { exact: true })).toBeVisible();

  await reloadFavorites([]);
  await expect(page.getByText('No favorites yet.', { exact: true })).toBeVisible();
  await expect(savedSpot).toHaveCount(0);
});

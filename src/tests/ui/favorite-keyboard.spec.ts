import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import mongoose from 'mongoose';
import User from '../../models/User';
import { connectToTestDatabase, loginFixture } from './test-database';

const spotId = '66a000000000000000000010';
const spotPath = `/parks/${spotId}`;

test.use({ serviceWorkers: 'block' });

test('a signed-in skater can add and remove a favorite with the keyboard on spot details', async ({ page, baseURL }) => {
  const email = `playwright.e2e.favorite-keyboard.${randomUUID()}@example.com`;
  await connectToTestDatabase();
  try {
    await User.create({ email, name: 'Keyboard Test Skater', password: loginFixture.password, role: 'user' });
  } finally {
    await mongoose.disconnect();
  }

  await page.context().route(/^https?:\/\//, (route) => {
    const url = new URL(route.request().url());
    return url.origin === baseURL && url.pathname !== '/_next/image' ? route.continue() : route.abort();
  });

  const favoritesURL = `${baseURL}/api/favorites`;
  const mutations: unknown[] = [];
  page.on('request', (request) => {
    if (request.url() === favoritesURL && request.method() === 'POST') {
      mutations.push(request.postDataJSON());
    }
  });
  const waitForFavorites = (method: 'GET' | 'POST') => page.waitForResponse(
    (response) => response.url() === favoritesURL && response.request().method() === method,
  );

  await page.goto('/login');
  await page.getByRole('textbox', { name: 'Email *' }).fill(email);
  await page.getByLabel('Password *').fill(loginFixture.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('button', { name: 'Add to favorites', exact: true }).first()).toBeVisible();

  const [initial] = await Promise.all([waitForFavorites('GET'), page.goto(spotPath)]);
  expect(initial.status()).toBe(200);
  expect(await initial.json()).toEqual({ favorites: [] });
  await expect(page.getByRole('heading', { name: 'E2E Tel Aviv Plaza', exact: true })).toBeVisible();

  const add = page.getByRole('button', { name: 'Add to favorites', exact: true });
  await expect(add).toBeVisible();
  const keyboardFocus = add.and(page.locator(':focus-visible'));
  for (let step = 0; step < 30 && !(await keyboardFocus.count()); step++) {
    await page.keyboard.press('Tab');
  }
  expect(mutations).toEqual([]);
  await expect(add).toBeFocused();
  await expect(keyboardFocus).toHaveCSS('outline-style', 'solid');
  await expect(keyboardFocus).toHaveCSS('outline-width', '2px');

  const [added] = await Promise.all([waitForFavorites('POST'), page.keyboard.press('Enter')]);
  expect(added.status()).toBe(200);
  expect(await added.json()).toMatchObject({ action: 'added', favorites: [spotId] });
  expect(mutations).toEqual([{ spotId }]);
  await expect(page.getByRole('alert').getByText('Added to favorites!', { exact: true })).toBeVisible();
  const remove = page.getByRole('button', { name: 'Remove from favorites', exact: true });
  await expect(remove).toBeFocused();

  const [removed] = await Promise.all([waitForFavorites('POST'), page.keyboard.press('Space')]);
  expect(removed.status()).toBe(200);
  expect(await removed.json()).toMatchObject({ action: 'removed', favorites: [] });
  await expect(page.getByRole('alert').getByText('Removed from favorites', { exact: true })).toBeVisible();
  await expect(add).toBeFocused();

  const [reloaded] = await Promise.all([waitForFavorites('GET'), page.reload()]);
  expect(reloaded.status()).toBe(200);
  expect(await reloaded.json()).toEqual({ favorites: [] });
  await expect(add).toBeVisible();
  expect(mutations).toEqual([{ spotId }, { spotId }]);
});

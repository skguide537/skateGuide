import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { loginFixture } from './test-database';

const parkTitle = 'E2E Tel Aviv Plaza';
const spotDescription = 'Deterministic browser-test plaza with ledges and rails.';

const osmTileHost = /^https?:\/\/(?:[^/]+\.)?tile\.openstreetmap\.org(?::\d+)?\//;
const syntheticTile = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGN4AAAA4gDhFXZEAAAAAABJRU5ErkJggg==',
  'base64',
);

test.beforeEach(async ({ page, baseURL }) => {
  await page.route(/^https?:\/\//, (route) => {
    const url = new URL(route.request().url());
    return url.origin === baseURL && url.pathname !== '/_next/image'
      ? route.continue()
      : route.abort();
  });
  await page.route(osmTileHost, (route) => route.fulfill({
    contentType: 'image/png',
    body: syntheticTile,
  }));
});

test('desktop View Map is a single keyboard link that opens the map', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('search-filter-bar')).toBeVisible();
  await expect(page.getByRole('heading', { name: parkTitle })).toBeVisible();

  const header = page.getByRole('banner');
  const map = header.getByRole('link', { name: 'View Map', exact: true });
  await expect(header.locator('a[href="/map"]:visible')).toHaveCount(1);
  await expect(map).toHaveAttribute('href', '/map');
  await expect(map).toHaveJSProperty('tagName', 'A');
  await expect(map.locator('a, button, input, select, textarea, [tabindex], [role="button"], [role="link"]')).toHaveCount(0);

  await header.getByRole('button', { name: /^Switch to (dark|light) mode$/ }).focus();
  await page.keyboard.press('Tab');
  await expect(map).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(header.getByRole('link', { name: 'Login to your account', exact: true })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(map).toBeFocused();

  await page.evaluate(() => { document.documentElement.dataset.testMapNavigation = 'same-document'; });
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/map$/);
  await expect(page.locator('html')).toHaveAttribute('data-test-map-navigation', 'same-document');
  await expect(page.locator('#map-container .leaflet-container')).toBeVisible();
});

test('desktop Add Spot is a single keyboard link for signed-in skaters', async ({ page }) => {
  const header = page.getByRole('banner');
  const addSpot = header.getByRole('link', { name: 'Add New Spot', exact: true });
  const hintText = 'You need to login to add a spot';
  const spotPosts: string[] = [];
  await page.route('**/api/skateparks', (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    spotPosts.push(route.request().url());
    return route.abort();
  });

  await page.goto('/');
  const hint = header.getByLabel(hintText, { exact: true });
  await expect(header.locator('a[href="/add-spot"]:visible')).toHaveCount(0);
  await expect(hint.getByRole('button')).toBeDisabled();
  await hint.hover();
  await expect(page.getByRole('tooltip')).toHaveText(hintText);

  await page.goto('/login');
  await page.getByRole('textbox', { name: 'Email *' }).fill(loginFixture.email);
  await page.getByLabel('Password *').fill(loginFixture.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL('/');

  await expect(header.locator('a[href="/add-spot"]:visible')).toHaveCount(1);
  await expect(addSpot).toHaveAttribute('href', '/add-spot');
  await expect(addSpot).toHaveJSProperty('tagName', 'A');
  await expect(addSpot.locator('a, button, input, select, textarea, [tabindex], [role="button"], [role="link"]')).toHaveCount(0);

  await page.mouse.move(0, 0);
  await header.getByRole('button', { name: /^Switch to (dark|light) mode$/ }).focus();
  await page.keyboard.press('Tab');
  await expect(addSpot).toBeFocused();
  await expect(page.getByRole('tooltip').filter({ hasText: /^Add New Spot$/ })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(header.getByRole('link', { name: 'View Map', exact: true })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(addSpot).toBeFocused();

  await page.evaluate(() => { document.documentElement.dataset.testAddSpotNavigation = 'same-document'; });
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/add-spot');
  await expect(page.locator('html')).toHaveAttribute('data-test-add-spot-navigation', 'same-document');
  await expect(page.getByRole('heading', { name: 'Add New Skate Spot' })).toBeVisible();
  expect(spotPosts).toEqual([]);
});

test.describe('mobile map entry', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('opens a usable map from the homepage navigation menu', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: parkTitle })).toBeVisible();
    await page.getByRole('button', { name: 'Open navigation menu' }).tap();
    await page.getByRole('menu').getByRole('link', { name: 'Map', exact: true }).tap();
    await expect(page).toHaveURL(/\/map$/);

    const drawer = page.locator('.MuiDrawer-paper');
    await expect(drawer.getByRole('heading', { name: 'Skate Spots' })).toBeVisible();
    await drawer.getByRole('button', { name: 'Close skate spots', exact: true }).tap();
    await expect(drawer).toBeHidden();

    const map = page.locator('#map-container .leaflet-container');
    await expect(map).toBeInViewport({ ratio: 1 });
    const tile = map.locator('img.leaflet-tile-loaded').first();
    await expect(tile).toBeVisible();
    expect(await tile.evaluate(async (img: HTMLImageElement) => {
      await img.decode();
      return img.naturalWidth;
    })).toBeGreaterThan(0);
  });
});

for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
  test(`map filter selects have accessible names at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/map');
    const mobile = viewport.width === 390;
    const sidebar = mobile ? page.locator('.MuiDrawer-paper') : page;
    const show = sidebar.getByRole('button', { name: 'Show Filters', exact: true });
    const hide = sidebar.getByRole('button', { name: 'Hide Filters', exact: true });
    await expect(show).toBeVisible();
    await expect(show).toHaveAttribute('aria-expanded', 'false');
    await expect(show).toHaveAttribute('aria-controls', /\S+/);
    const panelId = (await show.getAttribute('aria-controls')) ?? '';
    const panel = page.locator(`[id=${JSON.stringify(panelId)}]`);
    await expect(panel).toHaveCount(1);
    await expect(panel).toBeHidden();

    await show.focus();
    await page.keyboard.press('Enter');
    await expect(hide).toHaveAttribute('aria-expanded', 'true');
    await expect(hide).toHaveAttribute('aria-controls', panelId);
    await expect(hide).toBeFocused();
    await expect(panel).toBeVisible();
    await expect(panel.getByRole('combobox')).toHaveCount(4);
    for (const name of ['Type', 'Size', 'Level', 'Tags']) {
      await expect(sidebar.getByRole('combobox', { name, exact: true })).toHaveAccessibleName(name);
    }

    if (mobile) {
      const labelIds = await page.locator('[role="combobox"]').evaluateAll((selects) =>
        selects.map((select) => select.getAttribute('aria-labelledby')),
      );
      expect(labelIds.every(Boolean)).toBe(true);
      expect(new Set(labelIds).size).toBe(labelIds.length);
    }

    const markers = page.locator('#map-container .leaflet-marker-icon');
    await expect(markers).toHaveCount(2);
    const type = sidebar.getByRole('combobox', { name: 'Type', exact: true });
    await type.press('Enter');
    await expect(page.getByRole('option', { name: 'All Types', exact: true })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('option', { name: 'Parks Only', exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(type).toHaveText('Parks Only');
    await expect(type).toHaveAccessibleName('Type');
    await expect(markers).toHaveCount(1);

    await hide.focus();
    await page.keyboard.press('Space');
    await expect(show).toHaveAttribute('aria-expanded', 'false');
    await expect(show).toHaveAttribute('aria-controls', panelId);
    await expect(show).toBeFocused();
    await expect(panel).toBeHidden();
  });
}

test('homepage restores the selected theme and its toggle after reload', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');

  const body = page.locator('body');
  const switchToDark = page.getByRole('button', { name: 'Switch to dark mode', exact: true });
  const switchToLight = page.getByRole('button', { name: 'Switch to light mode', exact: true });
  const moon = switchToDark.locator('svg path');
  const sun = switchToLight.locator('svg path');

  await expect(body).toHaveAttribute('data-theme', 'light');
  const moonPath = await moon.getAttribute('d');
  expect(moonPath).toBeTruthy();

  await switchToDark.click();
  await expect(body).toHaveAttribute('data-theme', 'dark');
  const sunPath = await sun.getAttribute('d');
  expect(sunPath).toBeTruthy();
  expect(sunPath).not.toBe(moonPath);

  await page.reload();
  await expect(body).toHaveAttribute('data-theme', 'dark');
  await expect(switchToLight).toBeVisible();
  await expect(sun).toHaveAttribute('d', sunPath!);

  await switchToLight.click();
  await expect(body).toHaveAttribute('data-theme', 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.reload();
  await expect(body).toHaveAttribute('data-theme', 'light');
  await expect(switchToDark).toBeVisible();
  await expect(moon).toHaveAttribute('d', moonPath!);
});

test('homepage follows a dark system preference when there is no saved theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');

  await expect(page.locator('body')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('button', { name: 'Switch to light mode', exact: true })).toBeVisible();
});

test('homepage shows an accessible 3D loading indicator without renderer errors', async ({ page }) => {
  let requestStarted!: () => void;
  let allowModelResponse!: () => void;
  const modelRequestStarted = new Promise<void>((resolve) => {
    requestStarted = resolve;
  });
  const modelResponseAllowed = new Promise<void>((resolve) => {
    allowModelResponse = resolve;
  });
  const pageErrors: string[] = [];

  await page.route('**/models/Skateboard.glb', async (route) => {
    requestStarted();
    await modelResponseAllowed;
    await route.fulfill({ path: path.resolve('public/models/Skateboard.glb') });
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));

  try {
    await page.goto('/');
    await modelRequestStarted;
    await expect(page.getByRole('status', { name: 'Loading skateboard animation' })).toBeVisible();

    allowModelResponse();
    await expect(page.getByRole('status', { name: 'Loading skateboard animation' })).toHaveCount(0);
    await expect(page.getByTestId('search-filter-bar')).toBeVisible();
    expect(pageErrors).toEqual([]);
  } finally {
    allowModelResponse();
  }
});

test('homepage spot details support keyboard activation and restore focus', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: parkTitle })).toBeVisible();

  const trigger = page.getByRole('button', { name: `View details for ${parkTitle}`, exact: true });
  const focusedTrigger = trigger.and(page.locator(':focus-visible'));
  for (let step = 0; step < 30 && !(await focusedTrigger.count()); step++) {
    await page.keyboard.press('Tab');
  }
  await expect(focusedTrigger).toBeFocused();
  await expect(trigger).toHaveJSProperty('tagName', 'BUTTON');
  await expect(trigger).toHaveCSS('outline-style', 'solid');
  await expect(trigger).toHaveCSS('outline-width', '2px');

  const details = page.getByRole('dialog');
  for (const key of ['Enter', 'Space']) {
    await page.keyboard.press(key);
    await expect(details).toBeVisible();
    await expect(details).toContainText(spotDescription);

    await page.keyboard.press('Escape');
    await expect(details).toBeHidden();
    await expect(trigger).toBeFocused();
  }
});

test('homepage filters disclose their panel with the keyboard', async ({ page }) => {
  await page.goto('/');
  const filterBar = page.getByTestId('search-filter-bar');
  const show = filterBar.getByRole('button', { name: 'Show Filters', exact: true });
  const hide = filterBar.getByRole('button', { name: 'Hide Filters', exact: true });
  await expect(show).toHaveAttribute('aria-expanded', 'false');
  await expect(show).toHaveAttribute('aria-controls', /\S+/);
  const panelId = (await show.getAttribute('aria-controls')) ?? '';
  const panel = page.locator(`[id=${JSON.stringify(panelId)}]`);
  await expect(panel).toHaveCount(1);
  await expect(panel).toBeHidden();

  await show.focus();
  await expect(show).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(hide).toHaveAttribute('aria-expanded', 'true');
  await expect(hide).toHaveAttribute('aria-controls', panelId);
  await expect(panel).toBeVisible();
  await expect(hide).toBeFocused();

  await page.keyboard.press('Space');
  await expect(show).toHaveAttribute('aria-expanded', 'false');
  await expect(show).toHaveAttribute('aria-controls', panelId);
  await expect(panel).toBeHidden();
  await expect(show).toBeFocused();
});

test('spot listing filters by text and opens full spot details', async ({ page }) => {
  await page.goto('/');
  const search = page.getByRole('textbox', { name: 'Search spots', exact: true });
  await expect(page.getByRole('heading', { name: parkTitle })).toBeVisible();
  await expect(search).toBeVisible();
  await expect(search).toHaveAttribute('placeholder', 'Search names, descriptions, and tags');

  await search.fill('Tel Aviv Ledge');
  await expect(search).toHaveValue('Tel Aviv Ledge');
  await expect(page.getByRole('heading', { name: 'E2E Tel Aviv Ledge' })).toBeVisible();
  await expect(page.getByRole('heading', { name: parkTitle })).toHaveCount(0);

  await search.fill('with ledges and rails');
  await expect(search).toHaveValue('with ledges and rails');
  await expect(page.getByRole('heading', { name: parkTitle })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'E2E Tel Aviv Ledge' })).toHaveCount(0);

  await search.fill(parkTitle);
  const title = page.getByRole('heading', { name: parkTitle });
  await expect(title).toBeVisible();
  await title.click();

  const detailsDialog = page.getByRole('dialog');
  await expect(detailsDialog).toBeVisible();
  await expect(detailsDialog).toContainText(spotDescription);
  await detailsDialog.getByRole('link', { name: 'View Full Park Details' }).click();
  await expect(page).toHaveURL(/\/parks\/66a000000000000000000010$/);
  await expect(page.getByRole('heading', { name: parkTitle })).toBeVisible();
  await expect(page.getByText(spotDescription)).toBeVisible();
});

test('the full spot details map frame is named for the spot', async ({ page }) => {
  await page.goto('/parks/66a000000000000000000010');
  await expect(page.getByRole('heading', { name: parkTitle, exact: true })).toBeVisible();

  const frame = page.locator('iframe');
  await expect(frame).toHaveAttribute(
    'src',
    'https://www.google.com/maps?q=32.073,34.789&hl=es;z=14&output=embed',
  );
  await expect(frame).toHaveAttribute('title', `Map of ${parkTitle}`);
});

test('spot details comments disclose with the keyboard and stay expanded after reload', async ({ page }) => {
  await page.goto('/parks/66a000000000000000000010');
  await expect(page.getByRole('heading', { name: parkTitle, exact: true })).toBeVisible();

  const toggle = page.getByRole('button', { name: 'Comments', exact: true });
  const comments = page.getByText('No comments yet. Be the first to comment!', { exact: true });
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(comments).toHaveCount(0);

  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(comments).toBeVisible();
  await expect(toggle).toBeFocused();

  await page.keyboard.press('Space');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(comments).toHaveCount(0);
  await expect(toggle).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(comments).toBeVisible();
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(comments).toBeVisible();
});

test('mobile map uses canonical OSM tiles, shows attribution and opens spot details', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const tileUrls: string[] = [];
  page.on('request', (request) => {
    if (osmTileHost.test(request.url())) tileUrls.push(request.url());
  });

  await page.goto('/map');
  await expect(page.getByRole('heading', { name: 'Skate Spots' })).toBeVisible();
  await page.keyboard.press('Escape');
  const map = page.locator('#map-container .leaflet-container');
  await expect(map).toBeVisible();
  await expect(map.locator('.leaflet-tile-loaded').first()).toBeVisible();
  const attribution = map.locator('.leaflet-control-attribution').getByRole('link', {
    name: 'OpenStreetMap',
    exact: true,
  });
  await expect(attribution).toBeVisible();
  await expect(attribution).toBeInViewport({ ratio: 1 });
  await expect(attribution).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');
  await expect(map.locator('.leaflet-marker-icon')).toHaveCount(2);

  await map.locator('.leaflet-marker-icon').first().press('Enter');
  const popup = page.locator('.leaflet-popup-content');
  await expect(popup).toBeVisible();
  await expect(popup).toContainText(parkTitle);
  await popup.getByRole('button', { name: 'View Details' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('link', { name: 'View Full Park Details' }).click();
  await expect(page).toHaveURL(/\/parks\/66a000000000000000000010$/);

  expect(tileUrls.length).toBeGreaterThan(0);
  for (const url of tileUrls) {
    expect(url).toMatch(/^https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/);
  }
});

test('registration creates an account and completes the registration journey', async ({ page }) => {
  const email = `playwright.e2e.${randomUUID()}@example.com`;
  await page.goto('/register');
  await page.getByRole('textbox', { name: 'Name *' }).fill('Browser Test Skater');
  await page.getByRole('textbox', { name: 'Email *' }).fill(email);
  await page.getByLabel('Password *').fill('SkateGuide-E2E-2026!');

  const registrationResponse = page.waitForResponse((response) =>
    response.url().endsWith('/api/auth/register') && response.request().method() === 'POST'
  );
  await page.getByRole('button', { name: 'Sign up' }).click();
  const response = await registrationResponse;
  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({ email });
  await expect(page).toHaveURL(/\/map$/);
});

test('the seeded session survives reload and logout stays anonymous on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/login');
  await page.getByRole('textbox', { name: 'Email *' }).fill(loginFixture.email);
  await page.getByLabel('Password *').fill(loginFixture.password);
  await page.getByRole('button', { name: 'Sign in' }).click();

  await expect(page).toHaveURL(/\/$/);
  const openMenu = page.getByRole('button', { name: 'Open navigation menu' });
  const profile = page.getByRole('menuitem', { name: 'Profile', exact: true });
  const logout = page.getByRole('menuitem', { name: 'Logout', exact: true });
  await openMenu.click();
  await expect(profile).toBeVisible();
  await expect(page.getByTestId('search-filter-bar')).toBeVisible();

  const dimensions = await page.evaluate(() => ({
    viewportWidth: document.documentElement.clientWidth,
    contentWidth: document.documentElement.scrollWidth,
  }));
  expect(dimensions.contentWidth).toBeLessThanOrEqual(dimensions.viewportWidth);

  await page.reload();
  await openMenu.click();
  await expect(profile).toBeVisible();
  await logout.click();
  await expect(page).toHaveURL(/\/login$/);

  const sessionResponse = page.waitForResponse((response) =>
    new URL(response.url()).pathname === '/api/auth/me' && response.request().method() === 'GET'
  );
  await page.reload();
  expect((await sessionResponse).status()).toBe(401);
  await openMenu.click();
  await expect(page.getByRole('menuitem', { name: 'Login', exact: true })).toBeVisible();
  await expect(profile).toHaveCount(0);
  await expect(logout).toHaveCount(0);
});

test.describe('homepage storage recovery', () => {
  test.use({ serviceWorkers: 'block', colorScheme: 'light' });

  for (const blocked of [true, false]) {
    test(`browse and change preferences with storage ${blocked ? 'blocked' : 'available'}`, async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      if (blocked) {
        await page.addInitScript(() => {
          Object.defineProperty(window, 'localStorage', {
            get() { throw new DOMException('Synthetic storage denial', 'SecurityError'); },
          });
        });
      }

      await page.goto('/');
      const plaza = page.getByRole('heading', { name: parkTitle });
      await expect(plaza).toBeVisible();
      await page.getByRole('button', { name: 'Switch to dark mode' }).click();
      await expect(page.locator('body')).toHaveAttribute('data-theme', 'dark');
      await page.getByRole('button', { name: 'Switch to light mode' }).click();
      await expect(page.locator('body')).toHaveAttribute('data-theme', 'light');

      const welcome = page.locator('#home-welcome-heading');
      await expect(welcome).toBeVisible();
      await welcome.locator('xpath=ancestor::div[button][1]/button').click();
      await expect(welcome).toBeHidden();
      await page.getByRole('button', { name: 'Show Welcome Message' }).click();
      await expect(welcome).toBeVisible();

      const search = page.getByRole('textbox', { name: 'Search spots', exact: true });
      await search.fill('Tel Aviv Ledge');
      await expect(page.getByRole('heading', { name: 'E2E Tel Aviv Ledge' })).toBeVisible();
      await expect(plaza).toHaveCount(0);
      await search.clear();
      await expect(plaza).toBeVisible();
      await page.getByRole('banner').getByRole('link', { name: 'View Map', exact: true }).click();
      await expect(page.locator('#map-container .leaflet-container')).toBeVisible();
      expect(errors).toEqual([]);
    });
  }
});

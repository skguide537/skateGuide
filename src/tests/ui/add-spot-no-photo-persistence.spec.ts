import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import mongoose from 'mongoose';
import { ActivityModel, ActivityType } from '../../models/activity.model';
import { SkateparkModel } from '../../models/skatepark.model';
import User from '../../models/User';
import { connectToTestDatabase, loginFixture } from './test-database';

const tile = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGN4AAAA4gDhFXZEAAAAAABJRU5ErkJggg==',
  'base64',
);

test.use({ serviceWorkers: 'block' });

test('Add Spot persists one pending spot without photos', async ({ page, baseURL }) => {
  const app = new URL(baseURL ?? '');
  expect(app.protocol).toBe('http:');
  expect(['localhost', '127.0.0.1', '[::1]']).toContain(app.hostname);
  const providerVariables = [
    'GEOAPIFY_API_KEY', 'CLOUDINARY_URL', 'CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET',
  ];
  expect(providerVariables.filter((name) => Boolean(process.env[name]))).toEqual([]);

  const token = randomUUID().replaceAll('-', '');
  const title = 'E2E Pin ' + token.slice(0, 22);
  const blockedWrites: string[] = [];
  let spotPosts = 0;
  let cleanupFilter: { title: string; createdBy: mongoose.Types.ObjectId } | undefined;

  try {
    await connectToTestDatabase();
    const author = await User.findOne({ email: loginFixture.email, role: 'user' }).orFail();
    cleanupFilter = { title, createdBy: author._id as mongoose.Types.ObjectId };
    expect(await SkateparkModel.countDocuments({ title })).toBe(0);

    await page.context().route(/^https?:\/\//, async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const method = request.method();

      if (url.origin === app.origin && method === 'POST' && url.pathname === '/api/skateparks') {
        spotPosts += 1;
        const body = request.postDataBuffer();
        const contentType = request.headers()['content-type'];
        if (spotPosts === 1 && body && contentType?.startsWith('multipart/form-data;')) {
          const parts = await new Response(new Uint8Array(body), {
            headers: { 'content-type': contentType },
          }).formData();
          const data = parts.get('data');
          if ([...parts.keys()].join() === 'data' && typeof data === 'string' && JSON.parse(data).title === title) {
            return route.continue();
          }
        }
        blockedWrites.push(method + ' ' + url.pathname);
        return route.abort();
      }
      if (!['GET', 'HEAD', 'OPTIONS'].includes(method) &&
          !(url.origin === app.origin && method === 'POST' && url.pathname === '/api/auth/login')) {
        blockedWrites.push(method + ' ' + url.pathname);
        return route.abort();
      }
      if (url.origin === 'https://tile.openstreetmap.org') {
        return route.fulfill({ contentType: 'image/png', body: tile });
      }
      if (url.origin !== app.origin || /^\/(?:_next\/image|api\/geoapify)(?:\/|$)/.test(url.pathname)) {
        return route.abort();
      }
      return route.continue();
    });

    await page.goto('/login');
    await page.getByRole('textbox', { name: 'Email *' }).fill(loginFixture.email);
    await page.getByLabel('Password *').fill(loginFixture.password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL('/');
    await page.getByRole('banner').getByRole('link', { name: 'Add New Spot', exact: true }).click();
    await expect(page).toHaveURL('/add-spot');

    const form = page.locator('form');
    await form.getByRole('textbox', { name: 'Title' }).fill(title);
    await form.getByRole('textbox', { name: 'Description' }).fill('A synthetic concrete ledge with a clear approach.');
    for (const [label, value] of [['Size', 'Medium'], ['Difficulty Levels', 'Beginner']]) {
      await form.getByRole('combobox', { name: label, exact: true }).click();
      await page.getByRole('option', { name: value, exact: true }).click();
    }
    await page.keyboard.press('Escape');
    await expect(form.locator('input#file-upload[type="file"]')).toHaveValue('');

    await form.getByRole('button', { name: 'Show Map', exact: true }).click();
    const map = form.locator('.leaflet-container');
    await expect(map.locator('img.leaflet-tile-loaded').first()).toHaveJSProperty('naturalWidth', 1);
    await map.click({ position: {
      x: 120 + parseInt(token.slice(0, 2), 16) % 80,
      y: 100 + parseInt(token.slice(2, 4), 16) % 80,
    } });
    const coordinates = /Location set: (-?\d+\.\d{6}), (-?\d+\.\d{6})/;
    const point = form.getByText(coordinates);
    await expect(point).toBeVisible();
    const [, latitude, longitude] = coordinates.exec(await point.innerText())!;

    const submit = form.getByRole('button', { name: 'Submit Skate Spot' });
    await expect(submit).toBeEnabled();
    expect(spotPosts).toBe(0);
    const [response] = await Promise.all([
      page.waitForResponse((response) => response.url() === new URL('/api/skateparks', app).href &&
        response.request().method() === 'POST'),
      submit.click(),
    ]);
    expect(response.status()).toBe(201);
    const created = await response.json();
    expect(created).toMatchObject({ title, isApproved: false, createdBy: { _id: String(author._id) } });
    expect(created._id).toMatch(/^[a-f0-9]{24}$/);
    await expect(page.getByRole('alert').getByText('Spot submitted for review.', { exact: true })).toBeVisible();

    const rows = await SkateparkModel.find({ title }).lean();
    expect(rows).toHaveLength(1);
    const [row] = rows;
    expect(String(row._id)).toBe(created._id);
    expect(String(row.createdBy)).toBe(String(author._id));
    expect(row.isApproved).toBe(false);
    expect(row.location).toEqual(created.location);
    expect(row.location.type).toBe('Point');
    expect(row.location.coordinates.map((coordinate: number) => coordinate.toFixed(6))).toEqual([longitude, latitude]);
    expect(spotPosts).toBe(1);
    expect(blockedWrites).toEqual([]);
  } finally {
    try {
      if (cleanupFilter) {
        await ActivityModel.deleteMany({
          type: ActivityType.PARK_CREATED,
          actorUserId: cleanupFilter.createdBy,
          targetType: 'park',
          'metadata.title': title,
        });
        await SkateparkModel.deleteMany(cleanupFilter);
      }
    } finally {
      await mongoose.disconnect();
    }
  }
});

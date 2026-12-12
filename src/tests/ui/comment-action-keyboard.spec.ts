import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import mongoose from 'mongoose';
import { CommentModel } from '../../models/comment.model';
import User from '../../models/User';
import { connectToTestDatabase, loginFixture } from './test-database';

const spotId = '66a000000000000000000010';
const body = 'A synthetic comment for keyboard testing.';

test.use({ serviceWorkers: 'block' });

test('the comment author can reach and cancel both comment actions by keyboard', async ({ page, baseURL }) => {
  const email = `playwright.e2e.comment-keyboard.${randomUUID()}@example.com`;
  const userId = new mongoose.Types.ObjectId();
  const commentId = new mongoose.Types.ObjectId();

  try {
    await connectToTestDatabase();
    try {
      await User.create({
        _id: userId, email, name: 'Keyboard Commenter', password: loginFixture.password, role: 'user',
      });
      await CommentModel.create({ _id: commentId, skateparkId: spotId, userId, body });
    } finally {
      await mongoose.disconnect();
    }

    await page.context().route(/^https?:\/\//, (route) => {
      const url = new URL(route.request().url());
      return url.origin === baseURL && url.pathname !== '/_next/image' ? route.continue() : route.abort();
    });
    const commentWrites: string[] = [];
    page.on('request', request => {
      if (new URL(request.url()).pathname.startsWith('/api/comments') && request.method() !== 'GET') {
        commentWrites.push(request.method());
      }
    });

    await page.goto('/login');
    await page.getByRole('textbox', { name: 'Email *' }).fill(email);
    await page.getByLabel('Password *').fill(loginFixture.password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/$/);

    await page.mouse.move(0, 0);
    await page.goto(`/parks/${spotId}`);
    const disclosure = page.getByRole('heading', { name: /Comments \(\d+\)/ }).locator('..').getByRole('button');
    await disclosure.press('Enter');
    const comment = page.getByText(body, { exact: true });
    await expect(comment).toBeVisible();
    const authorLinks = comment.locator('..').getByRole('link');
    await expect(authorLinks).toHaveCount(2);
    await page.keyboard.press('Tab');
    await expect(authorLinks.first()).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(authorLinks.last()).toBeFocused();

    await page.keyboard.press('Tab');
    await expect(page.locator(':focus')).toHaveAccessibleName('Edit comment');
    const edit = page.getByRole('button', { name: 'Edit comment', exact: true });
    const remove = page.getByRole('button', { name: 'Delete comment', exact: true });
    await expect(edit.and(page.locator(':focus-visible'))).toHaveCSS('outline-style', 'solid');
    await expect(edit).toHaveCSS('outline-width', '2px');
    await page.keyboard.press('Tab');
    await expect(remove).toBeFocused();
    await expect(remove.and(page.locator(':focus-visible'))).toHaveCSS('outline-style', 'solid');
    await expect(remove).toHaveCSS('outline-width', '2px');

    await page.keyboard.press('Shift+Tab');
    await expect(edit).toBeFocused();
    await page.keyboard.press('Enter');
    const editor = page.getByRole('textbox').and(page.locator('textarea:not([placeholder])'));
    const cancel = page.getByRole('button', { name: 'Cancel', exact: true });
    await expect(editor).toHaveValue(body);
    await expect(edit).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(remove).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(editor).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(cancel).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(editor).toHaveCount(0);
    await expect(edit).toBeFocused();

    await page.keyboard.press('Tab');
    await expect(remove).toBeFocused();
    await page.keyboard.press('Space');
    const confirmation = page.getByText('Are you sure you want to delete this comment? This action cannot be undone.');
    await expect(confirmation).toBeVisible();
    await expect(remove).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(cancel).toBeFocused();
    await page.keyboard.press('Space');
    await expect(confirmation).toHaveCount(0);
    await expect(remove).toBeFocused();
    await expect(comment).toBeVisible();
    expect(commentWrites).toEqual([]);
  } finally {
    await connectToTestDatabase();
    try {
      await CommentModel.deleteOne({ _id: commentId });
      await User.deleteOne({ _id: userId });
    } finally {
      await mongoose.disconnect();
    }
  }
});

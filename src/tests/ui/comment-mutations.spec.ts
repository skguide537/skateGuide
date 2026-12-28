import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('comment drafts survive rejection and confirmed writes survive a list failure', async ({ page, baseURL }) => {
  const skateparkId = '66a000000000000000000010';
  const userId = '66a000000000000000000011';
  const id = '66a000000000000000000012';
  const writes: string[] = [];
  let body = '';
  let offline = false;
  const item = () => ({
    id, skateparkId, userId, body, userName: 'Rider', userRole: 'user', userPhotoUrl: '',
    createdAt: '2025-01-01', updatedAt: '2025-01-01', canEdit: true, canDelete: true,
  });
  await page.route(/^https?:\/\//, route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== baseURL || url.pathname === '/_next/image') return route.abort();
    const path = url.pathname;
    if (path === '/api/auth/me') return route.fulfill({ json: { _id: userId, name: 'Rider', role: 'user' } });
    if (path === '/api/favorites') return route.fulfill({ json: { favorites: [], counts: {} } });
    if (path === '/api/skateparks/' + skateparkId) {
      return route.fulfill({ json: { _id: skateparkId, title: 'Test park', avgRating: 0, photoNames: [] } });
    }
    if (path === '/api/comments' || path === '/api/comments/' + id) {
      const method = request.method();
      if (method === 'GET') return offline
        ? route.fulfill({ status: 503, json: {} })
        : route.fulfill({ json: { items: body ? [item()] : [], total: body ? 1 : 0, page: 1, limit: 20 } });
      const payload = method === 'DELETE' ? null : request.postDataJSON();
      if (method === 'POST') {
        expect(path).toBe('/api/comments');
        expect(payload).toEqual({ skateparkId, commentBody: 'My draft' });
      } else if (method === 'PATCH') {
        expect(path).toBe('/api/comments/' + id);
        expect(payload).toEqual({ commentBody: 'Changed' });
      }
      const reject = !writes.includes(method);
      writes.push(method);
      if (reject) return route.fulfill({ status: 503, json: { error: method + ' unavailable' } });
      if (method === 'DELETE') {
        body = '';
        offline = true;
        return route.fulfill({ json: { success: true, message: 'Comment deleted successfully' } });
      }
      body = payload.commentBody;
      return route.fulfill({ status: method === 'POST' ? 201 : 200, json: item() });
    }
    if (path.startsWith('/api/')) return route.abort();
    return route.continue();
  });
  await page.goto('/parks/' + skateparkId);
  const composer = page.getByRole('textbox').and(page.getByPlaceholder('Write a comment…'));
  await expect(page.getByRole('button', { name: 'Comments', exact: true })).toHaveAttribute('aria-expanded', 'false');
  await composer.fill('My draft');
  await page.getByRole('button', { name: 'Comments', exact: true }).press('Enter');
  await expect(composer).toHaveValue('My draft');
  await composer.evaluate(node => {
    for (let i = 0; i < 2; i++) {
      node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
    }
  });
  await expect(page.getByText('POST unavailable', { exact: true }).first()).toBeVisible();
  expect(writes).toEqual(['POST']);
  await expect(composer).toHaveValue('My draft');
  await composer.press('Control+Enter');
  await expect(page.getByText('Comment posted.', { exact: true })).toBeVisible();
  await expect(composer).toHaveValue('');
  await page.getByText('My draft', { exact: true }).hover();
  await page.getByRole('button', { name: 'Edit comment', exact: true }).press('Enter');
  const editor = page.getByRole('textbox', { name: 'Edit comment text' });
  await editor.fill('   ');
  await editor.press('Control+Enter');
  await editor.fill('Changed');
  await editor.press('Control+Enter');
  await expect(page.getByText('PATCH unavailable', { exact: true }).first()).toBeVisible();
  await expect(editor).toHaveValue('Changed');
  await editor.press('Control+Enter');
  await expect(page.getByText('Changed', { exact: true })).toBeVisible();
  await page.getByText('Changed', { exact: true }).hover();
  await page.getByRole('button', { name: 'Delete comment', exact: true }).press('Enter');
  const remove = page.getByRole('button', { name: 'Delete', exact: true });
  await remove.press('Enter');
  await expect(page.getByText('DELETE unavailable', { exact: true }).first()).toBeVisible();
  await remove.press('Enter');
  await expect(page.getByText('Comment deleted.', { exact: true })).toBeVisible();
  const retry = page.getByRole('button', { name: 'Try again', exact: true });
  await expect(retry).toBeVisible();
  await expect(page.getByText('Changed', { exact: true })).toHaveCount(0);
  offline = false;
  await retry.press('Enter');
  await expect(page.getByText('No comments yet. Be the first to comment!')).toBeVisible();
  expect(writes).toEqual(['POST', 'POST', 'PATCH', 'PATCH', 'DELETE', 'DELETE']);
});

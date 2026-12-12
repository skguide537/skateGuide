import { expect, test } from '@playwright/test';
import { loginFixture } from './test-database';

test.use({ serviceWorkers: 'block' });

test('sign-in rejects malformed email and accepts the fixture via Enter', async ({ page, baseURL }) => {
  let signInPosts = 0;
  let allowSignIn = false;

  await page.route(/^https?:\/\//, (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== baseURL || url.pathname === '/_next/image') return route.abort();
    if (url.pathname === '/api/auth/login' && request.method() === 'POST') {
      signInPosts++;
      if (!allowSignIn) return route.abort();
    }
    return route.continue();
  });

  await page.goto('/login');
  const email = page.getByRole('textbox', { name: 'Email *', exact: true });
  const password = page.getByLabel('Password *');
  await email.fill('invalid-email');
  await email.evaluate((input: HTMLInputElement) => {
    input.addEventListener('invalid', () => {
      input.dataset.testTypeMismatch = String(input.validity.typeMismatch);
    }, { once: true });
  });
  await page.keyboard.press('Tab');
  await expect(password).toBeFocused();
  await password.fill(loginFixture.password);
  await page.keyboard.press('Enter');

  await expect(email).toHaveAttribute('data-test-type-mismatch', 'true');
  await expect(email).toBeFocused();
  await expect(page).toHaveURL('/login');
  expect(signInPosts).toBe(0);

  await email.fill(loginFixture.email);
  allowSignIn = true;
  const [response] = await Promise.all([
    page.waitForResponse((result) =>
      result.url() === baseURL + '/api/auth/login' && result.request().method() === 'POST'),
    page.keyboard.press('Enter'),
  ]);
  expect(response.status()).toBe(200);
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('link', { name: 'View Profile', exact: true })).toBeVisible();
  expect(signInPosts).toBe(1);
});

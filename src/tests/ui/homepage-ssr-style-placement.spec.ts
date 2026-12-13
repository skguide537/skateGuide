import { expect, test } from '@playwright/test';

test('homepage SSR places registered Emotion styles in the document head', async ({ request, page, baseURL }) => {
  const home = new URL('/', baseURL);
  expect(home.protocol).toBe('http:');
  expect(['localhost', '127.0.0.1', '[::1]']).toContain(home.hostname);

  const response = await request.get(home.href, { maxRedirects: 0, maxRetries: 0 });
  expect(response.ok()).toBe(true);
  expect(response.headers()['content-type']).toContain('text/html');

  let assetRequests = 0;
  await page.route('**/*', (route) => {
    assetRequests += 1;
    return route.abort();
  });

  // Keep the parsed document detached so its scripts and assets never load.
  const placement = await page.evaluate((html) => {
    const document = new DOMParser().parseFromString(html, 'text/html');
    const header = document.body.querySelector(':scope > header');
    const hasRegisteredHeadStyles = Array.from(document.head.querySelectorAll('style[data-emotion]'))
      .some((style) => /\S\s+\S/.test(style.getAttribute('data-emotion') ?? '') && Boolean(style.textContent?.trim()));
    const hasBodyStylesBeforeHeader = header !== null && Array.from(document.body.children).some(
      (node) => node.matches('style[data-emotion]') &&
        Boolean(node.compareDocumentPosition(header) & Node.DOCUMENT_POSITION_FOLLOWING),
    );
    return { hasRootHeader: header !== null, hasRegisteredHeadStyles, hasBodyStylesBeforeHeader };
  }, await response.text());

  expect(assetRequests).toBe(0);
  expect(placement).toEqual({
    hasRootHeader: true,
    hasRegisteredHeadStyles: true,
    hasBodyStylesBeforeHeader: false,
  });
});

import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';

const chunk = 'vendors-ff30e0d3-a09a028c0051be65.js';
const reviewedDigest = '8b1edc696118d39cfc5bd8905b3771ae27b642581281f580947e800aae616865';
const attachTimeoutMs = 2_000;
const signature = 'l||r4(n)),eu(n),l=n.type';
const tags = new Set((
  'html head body main header footer nav section article aside div span p h1 h2 h3 h4 h5 h6 ' +
  'a button input label form select option textarea ul ol li dl dt dd img picture source canvas ' +
  'script style link meta title template noscript svg g path circle rect line polygon polyline ' +
  'table thead tbody tr th td dialog strong em small br hr next-route-announcer ' +
  '#text #comment #document #document-fragment'
).split(' '));

type Claim = {
  expected: string | null;
  candidate: string | null;
  parent: string | null;
  markers: Record<'previous' | 'next' | 'firstChild' | 'lastChild' | 'boundary', boolean>;
};
type Report = {
  vendorSha256: string | null;
  status: 'unavailable' | 'unsupported' | 'attached';
  resolved: boolean;
  paused: boolean;
  claims: Claim[];
};

function tag(value: unknown) {
  if (value === null) return null;
  const name = typeof value === 'string' ? value.toLowerCase() : '';
  return tags.has(name) ? name : 'other';
}

export function hostClaimEnabled() {
  return process.env.GITHUB_ACTIONS === 'true' && process.env.SKATEGUIDE_HYDRATION_PROBE === '1';
}

export async function attachHostClaim(page: Page, scriptUrl: URL, source: string, report: Report, update: () => void, signal?: AbortSignal) {
  if (scriptUrl.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(scriptUrl.hostname)) {
    throw new Error('Host claim requires a loopback script');
  }
  const index = source.indexOf(signature);
  if (index === -1 || index !== source.lastIndexOf(signature)) throw new Error('Unrecognized host claim');
  const offset = index + 'l||'.length;
  const lineNumber = source.slice(0, offset).split('\n').length - 1;
  const columnNumber = offset - source.lastIndexOf('\n', offset - 1) - 1;
  const binding = 'hostClaim_' + randomUUID().replaceAll('-', '');
  signal?.throwIfAborted();
  const client = await page.context().newCDPSession(page);
  let active = true;
  const detach = () => {
    if (!active) return;
    active = false;
    signal?.removeEventListener('abort', detach);
    void client.detach().catch(() => {});
  };
  signal?.addEventListener('abort', detach, { once: true });

  // This condition is static except for a locally generated binding identifier.
  // Source bytes only locate the breakpoint. The condition always returns false.
  const condition = `(() => {
    try {
      if (!l) {
        const candidate = rJ;
        const boundary = rZ?.memoizedState?.dehydrated;
        const parent = candidate?.parentNode || boundary?.parentNode ||
          (rZ?.stateNode?.nodeType === 1 ? rZ.stateNode : null);
        const marker = node => node?.nodeType === 8 &&
          ['$', '$?', '$!', '$~', '/$', '&', '/&'].includes(node.data);
        globalThis[${JSON.stringify(binding)}](JSON.stringify({
          expected: n.type,
          candidate: candidate?.nodeName ?? null,
          parent: parent?.nodeName ?? null,
          previous: marker(candidate?.previousSibling),
          next: marker(candidate?.nextSibling),
          firstChild: marker(parent?.firstChild),
          lastChild: marker(parent?.lastChild),
          boundary: marker(boundary),
        }));
      }
    } catch {}
    return false;
  })()`;

  client.on('Runtime.bindingCalled', ({ name, payload }) => {
    if (!active || name !== binding || payload.length > 2048 || report.claims.length >= 4) return;
    try {
      const claim = JSON.parse(payload);
      if (!claim || typeof claim !== 'object') return;
      report.claims.push({
        expected: tag(claim.expected),
        candidate: tag(claim.candidate),
        parent: tag(claim.parent),
        markers: {
          previous: claim.previous === true,
          next: claim.next === true,
          firstChild: claim.firstChild === true,
          lastChild: claim.lastChild === true,
          boundary: claim.boundary === true,
        },
      });
      update();
    } catch {
      // Diagnostic messages never change the browser test outcome.
    }
  });
  const resolve = (location: { lineNumber: number; columnNumber?: number }) => {
    if (!active || location.lineNumber !== lineNumber || location.columnNumber !== columnNumber) return;
    report.resolved = true;
    update();
  };
  client.on('Debugger.breakpointResolved', ({ location }) => resolve(location));
  client.on('Debugger.paused', () => {
    if (!active) return;
    report.paused = true;
    void client.send('Debugger.resume').catch(() => {});
    update();
  });
  try {
    signal?.throwIfAborted();
    await client.send('Runtime.enable');
    signal?.throwIfAborted();
    await client.send('Runtime.addBinding', { name: binding });
    signal?.throwIfAborted();
    await client.send('Debugger.enable');
    signal?.throwIfAborted();
    const { locations } = await client.send('Debugger.setBreakpointByUrl', {
      url: scriptUrl.href, lineNumber, columnNumber, condition,
    });
    signal?.throwIfAborted();
    for (const location of locations) resolve(location);
    return detach;
  } catch (error) {
    detach();
    throw error;
  }
}

export async function startHostClaim(page: Page, baseURL: string | undefined, attempt: number) {
  const dir = path.resolve('playwright-hydration-diagnostics');
  const report: Report = { vendorSha256: null, status: 'unavailable', resolved: false, paused: false, claims: [] };
  const update = () => {
    try {
      mkdirSync(dir, { recursive: true });
      writeFileSync(path.join(dir, `attempt-${attempt}.json`), JSON.stringify(report) + '\n');
    } catch {
      console.warn('Hydration host-claim report could not be saved.');
    }
  };
  let detach: (() => void) | undefined;
  try {
    const source = readFileSync(path.join('.next/static/chunks', chunk));
    report.vendorSha256 = createHash('sha256').update(source).digest('hex');
    if (report.vendorSha256 !== reviewedDigest) {
      report.status = 'unsupported';
    } else if (baseURL) {
      const url = new URL('/_next/static/chunks/' + chunk, baseURL);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), attachTimeoutMs);
      try {
        const expired = new Promise<undefined>((resolve) => {
          controller.signal.addEventListener('abort', () => resolve(undefined), { once: true });
        });
        detach = await Promise.race([
          attachHostClaim(page, url, source.toString('utf8'), report, update, controller.signal),
          expired,
        ]);
        if (detach) report.status = 'attached';
      } finally {
        clearTimeout(timer);
      }
    }
  } catch {
    // Keep the unavailable status and run the original smoke.
  }
  update();
  return () => {
    detach?.();
    update();
  };
}

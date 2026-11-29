import { expect, test, type Page } from '@playwright/test';
import { labels } from '../../src/ui/labels';
import { fixtureTask, seed, taskDocument } from './helpers';

/**
 * Install and offline, in a real browser, at both bound widths (AC 1, AC 2,
 * AC 5).
 *
 * AC 3 (the worker never names the Anthropic host) and AC 4 (the built CSP)
 * are asserted elsewhere — `scripts/check-sw-host.mjs` against the built
 * artifact, and `first-run.spec.ts`'s exact-equality CSP check — because
 * neither needs a browser to prove. What only a browser can show is the pair
 * this file covers: that the manifest and icons the install affordance reads
 * are actually reachable, and that a Task captured on one visit survives a
 * cold reload with the network cut (AC 2's "nothing on screen admits the
 * missing network").
 */

/**
 * The worker has to be this page's **active** controller before "offline"
 * means anything — otherwise a reload while offline would simply fail to
 * navigate, which would prove nothing about the precache. This is the
 * install half of AC 2, not a race with it: the matrix's "cold offline open"
 * scenario is explicitly a *second* visit, after the worker installed.
 */
async function waitForActiveWorker(page: Page): Promise<void> {
  await page.waitForFunction(async () => {
    if (!('serviceWorker' in navigator)) return false;
    const registration = await navigator.serviceWorker.getRegistration();
    return registration?.active?.state === 'activated';
  });
  // `registration.active.state` turns `'activated'` a moment before the
  // browser's own navigation-controller bookkeeping has caught up with it —
  // reloading immediately on that first observation lands the controller
  // race and the reload goes to the network instead of the worker. There is
  // no event to await for that internal handshake, so the short, fixed wait
  // is the pragmatic close: it needs to outlast a timing race, not a fixed
  // amount of real work.
  await page.waitForTimeout(500);
}

test.describe('install and offline', () => {
  test('carries a manifest naming the app, with two reachable icons', async ({
    page,
    baseURL,
  }) => {
    await page.goto('/');

    const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
    expect(manifestHref, 'no manifest link in the built document').not.toBeNull();

    const manifestResponse = await page.request.get(new URL(manifestHref!, baseURL).toString());
    expect(manifestResponse.ok()).toBe(true);
    const manifest = (await manifestResponse.json()) as {
      name: string;
      short_name: string;
      description: string;
      start_url: string;
      scope: string;
      display: string;
      icons: { src: string; sizes: string; type: string }[];
    };

    // name/short_name/description come from labels.ts, not a second copy of
    // the product's name (AD-9) — and start_url/scope/display are the exact
    // values the spec pins.
    expect(manifest.name).toBe(labels.appName);
    expect(manifest.short_name).toBe(labels.wordmark);
    expect(manifest.description).toBe(labels.appDescription);
    expect(manifest.start_url).toBe('/');
    expect(manifest.scope).toBe('/');
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons).toHaveLength(2);

    for (const icon of manifest.icons) {
      const iconResponse = await page.request.get(new URL(icon.src, baseURL).toString());
      expect(iconResponse.ok(), `${icon.src} is not reachable`).toBe(true);
      expect(iconResponse.headers()['content-type']).toContain('image/png');
    }
  });

  test('renders existing Tasks on a cold offline reload, admitting nothing about the network', async ({
    page,
    context,
    baseURL,
  }) => {
    await seed(page, taskDocument([fixtureTask(0, { text: 'Offline fixture task' })]));
    await page.goto('/');

    // Online, first: the Task is there and first run is not.
    await expect(page.getByText('Offline fixture task')).toBeVisible();
    await expect(page.getByText(labels.firstRun.state)).toHaveCount(0);

    await waitForActiveWorker(page);

    const noise: string[] = [];
    page.on('console', (message) => {
      // Every type, as in first-run.spec.ts's console check: nothing in the
      // shipped app logs (AD-11), and a worker that fell back to the network
      // while offline reports itself here rather than as a silent defect.
      noise.push(`${message.type()}: ${message.text()}`);
    });
    page.on('pageerror', (error) => {
      noise.push(`pageerror: ${error.message}`);
    });
    const requests: string[] = [];
    page.on('request', (request) => {
      requests.push(request.url());
    });

    await context.setOffline(true);
    await page.reload();

    // The shell, from precache; the Task, from storage, which the worker
    // never touches (AD-6); and the one thing a missing network would
    // otherwise cause — a spinner, an error, an empty state — which is
    // nothing (NFR-3, UX-DR23).
    await expect(page.getByText('Offline fixture task')).toBeVisible();
    await expect(page.getByText(labels.firstRun.state)).toHaveCount(0);
    expect(noise).toEqual([]);

    // A page served entirely from precache still fires `request` events for
    // its same-origin resources — those are expected. This only fails if one
    // of them actually left the origin, which `context.setOffline` would have
    // refused anyway; it is asserted here as the more legible failure.
    const origin = new URL(baseURL!).origin;
    const offOrigin = requests.filter((url) => new URL(url).origin !== origin);
    expect(offOrigin, 'a request left the origin while offline').toEqual([]);
  });
});

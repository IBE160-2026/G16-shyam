import { expect, test, type Page } from '@playwright/test';
import { labels } from '../../src/ui/labels';
import { accessibilityViolations, expectNoHorizontalScroll, expectTargetFloor } from './helpers';

/**
 * Settings, in a real browser, at both bound widths (Story 2.6).
 *
 * AC 1 (the no-key wording), AC 5 (Settings is reachable as a hash route
 * through the existing shell, not a second one), and AC 6 (`axe-core` reports
 * no violations and nothing scrolls horizontally at 360 px or 1280 px).
 *
 * AC 3 (the install offer) is not reachable here: a headless Playwright run
 * never fires `beforeinstallprompt`, so the only provable behaviour in this
 * environment is the matrix row that matters most for a correctness gate —
 * that no install button is rendered when the event has not fired. AC 4
 * (storage status) is a unit-level concern — `storageFailureMessage`'s three
 * cases are deterministic string mappings with no DOM involved — so it is
 * exercised directly in `tests/unit/settings.test.ts` rather than by
 * injecting a failing storage adapter here, which no existing e2e spec does
 * either.
 *
 * `axe-core` here is **evidence, not a conformance claim** — it covers a
 * subset of WCAG 2.2 AA, so a green run says the mechanical checks found
 * nothing. It does not say the app conforms, and nothing in this repository
 * may say that (AD-17).
 */

/** Navigates to Settings the way a person does: the chrome's own link. */
async function openSettings(page: Page): Promise<void> {
  await page.goto('/');
  // Both the rail (1280 px) and the tab bar (360 px) render an anchor to the
  // same hash; exactly one is visible at any bound width, and Playwright's
  // `:visible` filters to it regardless of which project is running.
  await page.locator('a[href="#/settings"]:visible').click();
}

test.describe('settings tells the truth with no key', () => {
  test('is reached from the existing shell, as a hash route (AC 5)', async ({ page }) => {
    await openSettings(page);
    await expect(page).toHaveURL(/#\/settings$/);
    await expect(page.locator('[data-surface="settings"]')).toBeVisible();
    await expect(
      page.getByRole('heading', { name: labels.settings.headings.engine }),
    ).toBeVisible();
  });

  test('states plainly that no key is configured and the Rule Engine is serving (AC 1, AC 2)', async ({
    page,
  }) => {
    await openSettings(page);
    await expect(page.getByText(labels.settings.engineStatus.noKeyConfigured)).toBeVisible();
    await expect(page.getByText(labels.settings.engineStatus.ruleEngineServing)).toBeVisible();
  });

  test('offers no install control when beforeinstallprompt has not fired', async ({ page }) => {
    await openSettings(page);
    // A headless run never dispatches the event, which is the normal case
    // this assertion covers: there is nothing to offer, so nothing is
    // rendered (AD-17's "no control that does nothing").
    await expect(page.locator('[data-action="install"]')).toHaveCount(0);
  });

  test('does not scroll horizontally', async ({ page }) => {
    await openSettings(page);
    await expectNoHorizontalScroll(page);
  });

  test('reports no axe-core violations', async ({ page }) => {
    await openSettings(page);
    expect(
      await accessibilityViolations(page),
      'axe-core is evidence, never a conformance claim',
    ).toEqual([]);
    await expectTargetFloor(page);
  });
});

/**
 * Save and clear the API Key (Story 6.1, AC 1, AC 2, AC 3), in a real
 * browser. AC 4 (never a build-time variable, never in the bundle) is a
 * static check (`scripts/check-bundle-key.mjs`, exercised in
 * `tests/unit/ci-checks.test.ts`); AC 5 (never touching the task document) is
 * exercised directly against the adapter in `tests/unit/local-storage.test.ts`.
 */
test.describe('settings: save and clear the API Key', () => {
  const TYPED_KEY = 'sk-ant-e2e-example-not-a-real-key';

  test('typing a key and saving stores it, states that it is stored, and survives a reload (AC 1, AC 2)', async ({
    page,
  }) => {
    await openSettings(page);

    const field = page.getByLabel(labels.settings.apiKey.fieldLabel);
    await expect(field).toHaveAttribute('type', 'password');
    await field.fill(TYPED_KEY);
    await page.locator('[data-action="save-api-key"]').click();

    await expect(page.getByText(labels.settings.engineStatus.keyStored)).toBeVisible();
    await expect(page.getByText(labels.settings.engineStatus.noKeyConfigured)).toHaveCount(0);
    // The field is gone entirely once a key is stored — there is no "view"
    // affordance anywhere, and the typed value never appears again.
    await expect(page.locator('[data-field="api-key"]')).toHaveCount(0);
    await expect(page.getByText(TYPED_KEY)).toHaveCount(0);

    await page.reload();
    await expect(page.getByText(labels.settings.engineStatus.keyStored)).toBeVisible();
  });

  test('clearing a stored key returns Settings to the no-key wording (AC 3)', async ({ page }) => {
    await openSettings(page);
    await page.getByLabel(labels.settings.apiKey.fieldLabel).fill(TYPED_KEY);
    await page.locator('[data-action="save-api-key"]').click();
    await expect(page.getByText(labels.settings.engineStatus.keyStored)).toBeVisible();

    await page.locator('[data-action="clear-api-key"]').click();

    await expect(page.getByText(labels.settings.engineStatus.noKeyConfigured)).toBeVisible();
    await expect(page.getByText(labels.settings.engineStatus.keyStored)).toHaveCount(0);
    await expect(page.locator('[data-field="api-key"]')).toBeVisible();

    await page.reload();
    await expect(page.getByText(labels.settings.engineStatus.noKeyConfigured)).toBeVisible();
  });

  test('saving a blank field is a no-op: Settings still shows no key configured', async ({
    page,
  }) => {
    await openSettings(page);
    await page.locator('[data-action="save-api-key"]').click();

    await expect(page.getByText(labels.settings.engineStatus.noKeyConfigured)).toBeVisible();
    await expect(page.getByText(labels.settings.engineStatus.keyStored)).toHaveCount(0);
  });
});

/**
 * Cloud Suggestions: the toggle and its disclosure (Story 6.2, AC 1, AC 2,
 * AC 5, FR-18).
 *
 * `todo.settings.v1`'s own persistence is covered directly in
 * `tests/unit/local-storage.test.ts`; this spec drives the matrix end to end
 * through the real control, which is the only way to prove the toggle's
 * *visibility* rule (gated on `hasApiKey`, never on its own value) and the
 * "clearing a key never resets it" rule together.
 */
test.describe('settings: Cloud Suggestions', () => {
  const TYPED_KEY = 'sk-ant-e2e-example-not-a-real-key';
  const TOGGLE = '[data-action="toggle-cloud-suggestions"]';

  async function saveKey(page: Page): Promise<void> {
    await page.getByLabel(labels.settings.apiKey.fieldLabel).fill(TYPED_KEY);
    await page.locator('[data-action="save-api-key"]').click();
  }

  test('is absent entirely with no key (AC 1)', async ({ page }) => {
    await openSettings(page);
    await expect(page.locator(TOGGLE)).toHaveCount(0);
    await expect(page.getByText(labels.settings.cloudSuggestions.disclosure)).toHaveCount(0);
  });

  test('appears off, with its disclosure, once a key is saved (AC 2)', async ({ page }) => {
    await openSettings(page);
    await saveKey(page);

    const toggle = page.locator(TOGGLE);
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    await expect(toggle).toHaveAttribute('role', 'switch');
    await expect(page.getByText(labels.settings.cloudSuggestions.disclosure)).toBeVisible();
  });

  test('turning it on persists across reload', async ({ page }) => {
    await openSettings(page);
    await saveKey(page);

    await page.locator(TOGGLE).click();
    await expect(page.locator(TOGGLE)).toHaveAttribute('aria-checked', 'true');

    await page.reload();
    await expect(page.locator(TOGGLE)).toHaveAttribute('aria-checked', 'true');
  });

  test('turning it off persists across reload', async ({ page }) => {
    await openSettings(page);
    await saveKey(page);

    await page.locator(TOGGLE).click();
    await page.reload();
    await expect(page.locator(TOGGLE)).toHaveAttribute('aria-checked', 'true');

    await page.locator(TOGGLE).click();
    await expect(page.locator(TOGGLE)).toHaveAttribute('aria-checked', 'false');
    await page.reload();
    await expect(page.locator(TOGGLE)).toHaveAttribute('aria-checked', 'false');
  });

  test('clearing the key hides the toggle without resetting todo.settings.v1', async ({
    page,
  }) => {
    await openSettings(page);
    await saveKey(page);
    await page.locator(TOGGLE).click();
    await expect(page.locator(TOGGLE)).toHaveAttribute('aria-checked', 'true');

    await page.locator('[data-action="clear-api-key"]').click();
    await expect(page.locator(TOGGLE)).toHaveCount(0);

    // Reload before re-saving: a fresh App construction re-reads
    // todo.settings.v1 from storage rather than reusing in-memory React
    // state, so this actually proves persistence rather than a value that
    // merely survived because nothing ever unmounted (Boundaries).
    await page.reload();
    await saveKey(page);
    await expect(page.locator(TOGGLE)).toHaveAttribute('aria-checked', 'true');
  });

  test('re-saving a key after having turned it off does not re-enable it (AC 5)', async ({
    page,
  }) => {
    await openSettings(page);
    await saveKey(page);
    await page.locator(TOGGLE).click(); // on
    await page.locator(TOGGLE).click(); // off again
    await expect(page.locator(TOGGLE)).toHaveAttribute('aria-checked', 'false');

    await page.locator('[data-action="clear-api-key"]').click();
    // Reload before re-saving, same reason as the sibling test above: this
    // must prove todo.settings.v1 was never flipped back, not merely that
    // stale React state was never invalidated.
    await page.reload();
    await saveKey(page);

    await expect(page.locator(TOGGLE)).toHaveAttribute('aria-checked', 'false');
  });

  test('saving a key never enables Cloud Suggestions on its own (AC 5)', async ({ page }) => {
    await openSettings(page);
    await saveKey(page);
    await expect(page.locator(TOGGLE)).toHaveAttribute('aria-checked', 'false');
  });

  test('reports no axe-core violations with the toggle on screen', async ({ page }) => {
    await openSettings(page);
    await saveKey(page);
    expect(
      await accessibilityViolations(page),
      'axe-core is evidence, never a conformance claim',
    ).toEqual([]);
    await expectTargetFloor(page);
  });
});

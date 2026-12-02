import { expect, test, type Page, type Route } from '@playwright/test';
import { labels } from '../../src/ui/labels';
import { accessibilityViolations, capture, expectNoHorizontalScroll, expectTargetFloor } from './helpers';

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

/**
 * The retention window control (Story 8.2, FR-16, AD-7) — the one numeric
 * input `Settings.tsx` carries, present with no key stored (unlike the
 * Cloud Suggestions toggle, this is not gated on `hasApiKey`) and committed
 * on blur, like the key field's commit-on-submit.
 *
 * `todo.settings.v1`'s own persistence is covered directly in
 * `tests/unit/local-storage.test.ts`; this spec drives the matrix through
 * the real control, and `tests/e2e/archive.spec.ts` proves the cross-surface
 * consequence of a changed window.
 */
test.describe('settings: the retention window', () => {
  const FIELD = '[data-field="retention-days"]';

  function retentionField(page: Page) {
    return page.getByLabel(labels.settings.retention.fieldLabel);
  }

  test('renders with the shipped default of 30 days, with no key required (AC 3)', async ({
    page,
  }) => {
    await openSettings(page);
    await expect(page.getByText(labels.settings.engineStatus.noKeyConfigured)).toBeVisible();
    const field = retentionField(page);
    await expect(field).toBeVisible();
    await expect(field).toHaveAttribute('type', 'number');
    await expect(field).toHaveValue('30');
  });

  test('changing it to a valid value persists across reload (AC 1)', async ({ page }) => {
    await openSettings(page);
    const field = retentionField(page);
    await field.fill('7');
    await field.blur();
    await expect(field).toHaveValue('7');

    await page.reload();
    await expect(retentionField(page)).toHaveValue('7');
  });

  test('rejects zero: the field reverts to the last valid value (Boundaries)', async ({ page }) => {
    await openSettings(page);
    const field = retentionField(page);
    await field.fill('0');
    await field.blur();
    await expect(field).toHaveValue('30');

    await page.reload();
    await expect(retentionField(page)).toHaveValue('30');
  });

  test('rejects a negative value: the field reverts to the last valid value (Boundaries)', async ({
    page,
  }) => {
    await openSettings(page);
    const field = retentionField(page);
    await field.fill('-5');
    await field.blur();
    await expect(field).toHaveValue('30');
  });

  test('rejects an emptied field: the field reverts to the last valid value (Boundaries)', async ({
    page,
  }) => {
    await openSettings(page);
    const field = retentionField(page);
    // A `type="number"` input refuses non-digit characters at the keyboard
    // (Chromium will not even let `.fill()` type letters into one), so the
    // one way a person actually produces a non-numeric value here is
    // deleting everything — and an empty string is exactly as invalid as
    // "0" or a negative number (Boundaries' matrix: "non-numeric text").
    await field.fill('');
    await field.blur();
    await expect(field).toHaveValue('30');

    await page.reload();
    await expect(retentionField(page)).toHaveValue('30');
  });

  test('a changed window survives unrelated settings activity (Cloud Suggestions), the read-merge-write regression', async ({
    page,
  }) => {
    await openSettings(page);
    await retentionField(page).fill('7');
    await retentionField(page).blur();

    await page.getByLabel(labels.settings.apiKey.fieldLabel).fill('sk-ant-e2e-example-not-a-real-key');
    await page.locator('[data-action="save-api-key"]').click();
    await page.locator('[data-action="toggle-cloud-suggestions"]').click();

    await page.reload();
    await expect(retentionField(page)).toHaveValue('7');
    await expect(page.locator('[data-action="toggle-cloud-suggestions"]')).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  test('reports no axe-core violations', async ({ page }) => {
    await openSettings(page);
    expect(
      await accessibilityViolations(page),
      'axe-core is evidence, never a conformance claim',
    ).toEqual([]);
    await expectNoHorizontalScroll(page);
  });

  test('the field is reachable by its own data attribute', async ({ page }) => {
    await openSettings(page);
    await expect(page.locator(FIELD)).toBeVisible();
  });
});

/**
 * The Model Engine's persistent-failure status (Story 6.5, FR-11, UX-DR18).
 *
 * Driving `modelEngineFailure` into each non-`null` state needs a real
 * captured Task against an intercepted Anthropic response, so this reuses
 * `tests/e2e/model-engine.spec.ts`'s `page.route` interception pattern rather
 * than inventing a second one — the real `createAnthropicEngine` adapter
 * classifies the intercepted HTTP status and body into one of the three named
 * reasons (`src/adapters/anthropic-engine.ts`'s `classifyFailure`).
 */
test.describe('settings: the Model Engine persistent-failure status (Story 6.5)', () => {
  const TYPED_KEY = 'sk-ant-e2e-example-not-a-real-key';
  const SENTENCE = 'Email the professor about the group project';

  /** Saves a key, turns Cloud Suggestions on, and lands on Today (Story 6.3's own helper, reused). */
  async function enableCloudSuggestions(page: Page): Promise<void> {
    await page.goto('/');
    await page.locator('a[href="#/settings"]:visible').click();
    await page.getByLabel(labels.settings.apiKey.fieldLabel).fill(TYPED_KEY);
    await page.locator('[data-action="save-api-key"]').click();
    await page.locator('[data-action="toggle-cloud-suggestions"]').click();
    await page.locator('a[href="#/today"]:visible').click();
  }

  /** Fulfils the one Anthropic request with a controlled HTTP error, shaped the way the real API would send it. */
  async function interceptAnthropicError(page: Page, status: number, apiMessage: string): Promise<void> {
    await page.route('https://api.anthropic.com/v1/messages', async (route: Route) => {
      await route.fulfill({
        status,
        contentType: 'application/json',
        body: JSON.stringify({ type: 'error', error: { type: 'error', message: apiMessage } }),
      });
    });
  }

  /**
   * Captures a Task against the intercepted failure and waits for the
   * Model Engine call to actually settle — the Rule Engine's own chip
   * appearing on the fallback Suggestion is the signal, exactly as
   * `model-engine.spec.ts`'s own failure case waits — then opens Settings,
   * where `modelEngineFailure` is now readable.
   */
  async function triggerFailureThenOpenSettings(page: Page): Promise<void> {
    await enableCloudSuggestions(page);
    await capture(page, SENTENCE);
    const record = page.locator('li').filter({ hasText: SENTENCE });
    const chip = record.locator('[data-slot="engine-chip"]');
    await expect(chip).toContainText(labels.coursePanel.engine.rule);
    await page.locator('a[href="#/settings"]:visible').click();
  }

  test('with no persistent failure, Settings renders neither new sentence', async ({ page }) => {
    await openSettings(page);
    await expect(page.getByText(labels.settings.modelEngineStatus.notUsed)).toHaveCount(0);
    await expect(page.getByText(labels.settings.modelEngineStatus.reasons.invalidKey)).toHaveCount(0);
    await expect(page.getByText(labels.settings.modelEngineStatus.reasons.quotaExhausted)).toHaveCount(0);
    await expect(page.getByText(labels.settings.modelEngineStatus.reasons.orgForbidsBrowser)).toHaveCount(0);
  });

  test('an invalid key states the Model Engine is not being used and that the saved key was rejected (AC 1)', async ({
    page,
  }) => {
    await interceptAnthropicError(page, 401, 'invalid x-api-key');
    await triggerFailureThenOpenSettings(page);

    await expect(page.getByText(labels.settings.modelEngineStatus.notUsed)).toBeVisible();
    await expect(page.getByText(labels.settings.modelEngineStatus.reasons.invalidKey, { exact: true })).toBeVisible();
    await expect(page.getByText(labels.settings.engineStatus.ruleEngineServing)).toBeVisible();
    // Worded apart from the other two reasons (AC 3).
    await expect(page.getByText(labels.settings.modelEngineStatus.reasons.quotaExhausted)).toHaveCount(0);
    await expect(page.getByText(labels.settings.modelEngineStatus.reasons.orgForbidsBrowser)).toHaveCount(0);
  });

  test('an exhausted quota states that the key has run out of credit (AC 1, AC 3)', async ({ page }) => {
    await interceptAnthropicError(page, 402, 'insufficient credit');
    await triggerFailureThenOpenSettings(page);

    await expect(page.getByText(labels.settings.modelEngineStatus.notUsed)).toBeVisible();
    await expect(
      page.getByText(labels.settings.modelEngineStatus.reasons.quotaExhausted, { exact: true }),
    ).toBeVisible();
    await expect(page.getByText(labels.settings.engineStatus.ruleEngineServing)).toBeVisible();
    // Worded apart from the other two reasons (AC 3).
    await expect(page.getByText(labels.settings.modelEngineStatus.reasons.invalidKey)).toHaveCount(0);
    await expect(page.getByText(labels.settings.modelEngineStatus.reasons.orgForbidsBrowser)).toHaveCount(0);
  });

  test('an organization that forbids browser calls is worded with no suggestion of a fix (AC 2)', async ({
    page,
  }) => {
    await interceptAnthropicError(page, 401, 'Your organization does not permit browser-based API calls.');
    await triggerFailureThenOpenSettings(page);

    await expect(page.getByText(labels.settings.modelEngineStatus.notUsed)).toBeVisible();
    // The exact string, not a substring — a later edit that quietly added a
    // second clause suggesting a fix must fail this assertion.
    const sentence = page.getByText(labels.settings.modelEngineStatus.reasons.orgForbidsBrowser, { exact: true });
    await expect(sentence).toBeVisible();
    await expect(sentence).toHaveText(labels.settings.modelEngineStatus.reasons.orgForbidsBrowser);
    await expect(page.getByText(labels.settings.engineStatus.ruleEngineServing)).toBeVisible();
    // Worded apart from the other two reasons (AC 3).
    await expect(page.getByText(labels.settings.modelEngineStatus.reasons.invalidKey)).toHaveCount(0);
    await expect(page.getByText(labels.settings.modelEngineStatus.reasons.quotaExhausted)).toHaveCount(0);
  });

  test('a persistent failure is surfaced only in Settings, never on Today (AC 4)', async ({ page }) => {
    await interceptAnthropicError(page, 401, 'invalid x-api-key');
    await enableCloudSuggestions(page);
    await capture(page, SENTENCE);
    const record = page.locator('li').filter({ hasText: SENTENCE });
    const chip = record.locator('[data-slot="engine-chip"]');
    await expect(chip).toContainText(labels.coursePanel.engine.rule);

    // Still on Today: no popup, banner, toast or badge anywhere on the page.
    await expect(page.getByText(labels.settings.modelEngineStatus.notUsed)).toHaveCount(0);
    await expect(page.getByText(labels.settings.modelEngineStatus.reasons.invalidKey)).toHaveCount(0);

    // Settings itself does state it, confirming the failure really was recorded.
    await page.locator('a[href="#/settings"]:visible').click();
    await expect(page.getByText(labels.settings.modelEngineStatus.notUsed)).toBeVisible();
  });

  test('the status clears once the cause resolves, with nothing to dismiss (AC 5)', async ({ page }) => {
    // The first call fails with an invalid key; every call after it
    // succeeds — the same single `page.route` handler answers both, so this
    // is one continuing session reading its own corrected state, not two
    // independent runs.
    let calls = 0;
    await page.route('https://api.anthropic.com/v1/messages', async (route: Route) => {
      calls += 1;
      if (calls === 1) {
        await route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({ type: 'error', error: { type: 'error', message: 'invalid x-api-key' } }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'msg_e2e_recover',
          type: 'message',
          role: 'assistant',
          model: 'claude-haiku-4-5',
          content: [{ type: 'text', text: JSON.stringify({ tags: [], priority: 'medium', summary: 'ok' }) }],
          stop_reason: 'end_turn',
          stop_sequence: null,
          usage: { input_tokens: 10, output_tokens: 10 },
        }),
      });
    });

    await enableCloudSuggestions(page);
    await capture(page, SENTENCE);
    const firstRecord = page.locator('li').filter({ hasText: SENTENCE });
    await expect(firstRecord.locator('[data-slot="engine-chip"]')).toContainText(labels.coursePanel.engine.rule);

    await page.locator('a[href="#/settings"]:visible').click();
    await expect(page.getByText(labels.settings.modelEngineStatus.notUsed)).toBeVisible();

    // A second capture succeeds — the cause is resolved.
    await page.locator('a[href="#/today"]:visible').click();
    const secondSentence = 'Second task, after the key works again';
    await capture(page, secondSentence);
    const secondRecord = page.locator('li').filter({ hasText: secondSentence });
    await expect(secondRecord.locator('[data-slot="engine-chip"]')).toContainText(labels.coursePanel.engine.model);

    // The status is gone — nothing was clicked to dismiss it.
    await page.locator('a[href="#/settings"]:visible').click();
    await expect(page.getByText(labels.settings.modelEngineStatus.notUsed)).toHaveCount(0);
    await expect(page.getByText(labels.settings.modelEngineStatus.reasons.invalidKey)).toHaveCount(0);
  });
});

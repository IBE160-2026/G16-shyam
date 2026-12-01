import { expect, test, type Page, type Route } from '@playwright/test';
import { labels } from '../../src/ui/labels';
import { capture } from './helpers';

/**
 * The Model Engine's real wiring, end to end, in a real browser (Story 6.3).
 *
 * `page.route` intercepts the one network call the app may ever issue
 * (`https://api.anthropic.com/v1/messages`, AD-11) and fulfils it with a
 * crafted response — no source code is mocked or stubbed, so this proves the
 * actual composition shipped in `src/main.tsx`: the real `StoreProvider`, the
 * real `createTaskFromText` branch, the real `anthropic-engine.ts` adapter
 * and its zod bounding, and the real `EngineChip`.
 *
 * It also proves the synchronous-return property `tests/unit/store.test.ts`'s
 * "the capture path is synchronous" check cannot see across an `async`
 * boundary: the record and the cleared field appear before the intercepted
 * response is even allowed to resolve.
 */

const TYPED_KEY = 'sk-ant-e2e-example-not-a-real-key';
const SENTENCE = 'Email the professor about the group project';

async function enableCloudSuggestions(page: Page): Promise<void> {
  await page.goto('/');
  await page.locator('a[href="#/settings"]:visible').click();
  await page.getByLabel(labels.settings.apiKey.fieldLabel).fill(TYPED_KEY);
  await page.locator('[data-action="save-api-key"]').click();
  await page.locator('[data-action="toggle-cloud-suggestions"]').click();
  await page.locator('a[href="#/today"]:visible').click();
}

/** Fulfils the one Anthropic request with a controlled, delayed response. */
async function interceptAnthropic(
  page: Page,
  respond: (route: Route) => Promise<void> | void,
): Promise<void> {
  await page.route('https://api.anthropic.com/v1/messages', async (route) => {
    await respond(route);
  });
}

function messagesResponse(body: Record<string, unknown>): Record<string, unknown> {
  return {
    id: 'msg_e2e_test',
    type: 'message',
    role: 'assistant',
    model: 'claude-haiku-4-5',
    content: [{ type: 'text', text: JSON.stringify(body) }],
    stop_reason: 'end_turn',
    stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 10 },
  };
}

test.describe('the Model Engine proposes, against a real call shape', () => {
  test('a successful response is bounded, attributed to the Model Engine, and arrives after the record is already visible', async ({
    page,
  }) => {
    let resolveRequest: () => void = () => undefined;
    const requestArrived = new Promise<void>((resolve) => {
      resolveRequest = resolve;
    });

    await interceptAnthropic(page, async (route) => {
      resolveRequest();
      // A short, deliberate delay — long enough that the assertions below,
      // made immediately after `capture()` returns, are provably racing a
      // still-pending request rather than a call that happened to finish
      // first.
      await new Promise((resolve) => setTimeout(resolve, 150));
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(
          messagesResponse({ tags: ['SCHOOL', 'urgent'], priority: 'High', summary: '  Email the professor  ' }),
        ),
      });
    });

    await enableCloudSuggestions(page);
    await capture(page, SENTENCE);

    // The record and the cleared field are already there — proven before
    // awaiting the request below, not after.
    // The `<li>` wraps both the 46 px row (`[data-record]`) and the course
    // panel beside/below it — the chip lives in the latter, which is a
    // sibling of `[data-record]`, not a descendant of it.
    const record = page.locator('li').filter({ hasText: SENTENCE });
    await expect(record).toHaveCount(1);
    await expect(page.locator('[data-capture="field"]')).toHaveValue('');
    const chip = record.locator('[data-slot="engine-chip"]');
    await expect(chip).toHaveCount(0); // pending: no Suggestion attached yet

    await requestArrived;

    await expect(chip).toContainText(labels.coursePanel.engine.model);
    await expect(chip).not.toContainText(labels.coursePanel.engine.rule);

    // Bounding itself (Tag dropping/lowercasing, Priority case-match, Summary
    // trim/cap) is proven at the unit level (`tests/unit/suggestion.test.ts`)
    // — an `open` control shows only its name and Punch/Edit/Strike here, not
    // its proposed value (Story 2.3's own design: nothing is applied, and
    // nothing but the control's name is shown, until the user acts on it).
  });

  test('a failed/malformed response falls back to the Rule Engine, with no error anywhere', async ({ page }) => {
    await interceptAnthropic(page, async (route) => {
      await route.fulfill({ status: 500, contentType: 'application/json', body: '{}' });
    });

    await enableCloudSuggestions(page);
    await capture(page, SENTENCE);

    // The `<li>` wraps both the 46 px row (`[data-record]`) and the course
    // panel beside/below it — the chip lives in the latter, which is a
    // sibling of `[data-record]`, not a descendant of it.
    const record = page.locator('li').filter({ hasText: SENTENCE });
    const chip = record.locator('[data-slot="engine-chip"]');
    await expect(chip).toContainText(labels.coursePanel.engine.rule);
    await expect(chip).not.toContainText(labels.coursePanel.engine.model);
  });

  test('going genuinely offline mid-flight (key present, consent on) still falls back to the Rule Engine, with no error anywhere', async ({
    page,
  }) => {
    // No `page.route` here on purpose — this proves a real offline failure in
    // the browser's own network layer, distinct from `capture.spec.ts`'s AC 11
    // test, which goes offline *before* a key is ever saved and therefore
    // proves the consent/no-key gate rather than an in-flight failure.
    await enableCloudSuggestions(page);
    await page.context().setOffline(true);

    await capture(page, SENTENCE);

    const record = page.locator('li').filter({ hasText: SENTENCE });
    await expect(record).toHaveCount(1);
    const chip = record.locator('[data-slot="engine-chip"]');
    await expect(chip).toContainText(labels.coursePanel.engine.rule);
    await expect(chip).not.toContainText(labels.coursePanel.engine.model);
    await expect(page.locator('[role="alert"], [role="status"]')).toHaveCount(0);

    await page.context().setOffline(false);
  });

  test('with Cloud Suggestions off, a key present, no request containing task text is ever issued (FR-18, NFR-8)', async ({
    page,
    baseURL,
  }) => {
    const requests: string[] = [];
    page.on('request', (request) => {
      requests.push(request.url());
    });

    // Key saved, Cloud Suggestions left off: `enableCloudSuggestions` saves
    // the key and then toggles it on, so the toggle is undone here to land on
    // exactly the state this test needs — a key present, consent withheld.
    await enableCloudSuggestions(page);
    await page.locator('a[href="#/settings"]:visible').click();
    await page.locator('[data-action="toggle-cloud-suggestions"]').click();
    await page.locator('a[href="#/today"]:visible').click();

    requests.length = 0;
    await capture(page, SENTENCE);

    const record = page.locator('li').filter({ hasText: SENTENCE });
    await expect(record).toHaveCount(1);
    const chip = record.locator('[data-slot="engine-chip"]');
    await expect(chip).toContainText(labels.coursePanel.engine.rule);

    // The proof NFR-8 names explicitly: not just that the `api.anthropic.com`
    // route was never fulfilled, but that nothing off this page's own origin
    // was ever requested — a route nobody registers would pass just as
    // vacuously if the app happened not to call it for an unrelated reason.
    const origin = new URL(baseURL ?? '').origin;
    const offOrigin = requests.filter((url) => new URL(url).origin !== origin);
    expect(offOrigin, 'a request was issued with Cloud Suggestions off').toEqual([]);
  });
});

import { expect, test, type Page } from '@playwright/test';
import { STORAGE_KEYS } from '../../src/adapters/local-storage';
import { DEFAULT_RETENTION_DAYS, TASK_SCHEMA_VERSION } from '../../src/core/constants';
import { formatFullDate } from '../../src/core/localdate';
import { labels } from '../../src/ui/labels';
import {
  accessibilityViolations,
  capture,
  completedDocument,
  expectNoHorizontalScroll,
  expectTargetFloor,
  fixtureTask,
  localDaysAgo,
  seed,
  storedItems,
  taskDocument,
  tokenColour,
} from './helpers';

/**
 * Completing and un-completing a Task, in a real browser at both bound widths
 * (FR-5, Story 1.6).
 *
 * The record's checkbox was a drawn, deliberately dead glyph for four stories.
 * This is the spec that it is a control now: that ticking it completes the Task
 * in place (AC 1), that only `completedAt` is persisted and only as a day
 * (AC 2, AC 6), that unticking clears it (AC 3), and that a completed Task
 * stays in the list and in the count until it archives (AC 4).
 *
 * **Nothing here computes today's date.** The built artifact reads the real
 * clock, so a test deriving the expected completion date would be reading a
 * second clock and would disagree with the app across midnight and across any
 * UTC offset (NFR-10). Self-consistency is asserted instead: the stored
 * `completedAt` is a well-formed `LocalDate`, it is the same date Today's
 * `REFERENCE DATE` line shows, and Task detail renders that same date in prose.
 * `localDaysAgo` stays the tool for *seeded* ages, where the retention boundary
 * is what is under test.
 *
 * **A reload test cannot use `seed`.** `seed` registers an init script that
 * re-runs on every navigation, so a reload would restore the seeded bytes and
 * silently discard what the app wrote — the test would assert the init script
 * rather than the product. Every row that survives a reload therefore captures
 * its Task the way a person does.
 *
 * `axe-core` here is **evidence, not a conformance claim** — it covers a subset
 * of WCAG 2.2 AA, so a green run says the mechanical checks found nothing. It
 * does not say the app conforms, and nothing in this repository may say that
 * (AD-17).
 */

/** A sentence with no date word in it, so the due pill stays out of the way. */
const SENTENCE = 'Submit the lab report';

/** The shipped retention window, read from the constant rather than spelled. */
const RETENTION_DAYS = DEFAULT_RETENTION_DAYS;

/** `YYYY-MM-DD` and nothing else: a day, with no time of day in it (AC 6). */
const LOCAL_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Every record on screen, in the order they are listed. */
function records(page: Page) {
  return page.locator('[data-record]');
}

/** One record's completion checkbox — the live control, not the drawn box. */
function checkbox(page: Page, index = 0) {
  return records(page).nth(index).locator('[data-slot="complete"]');
}

/** One record's sentence. */
function sentence(page: Page, index = 0) {
  return records(page).nth(index).locator('[data-slot="sentence"]');
}

/** The stored Task document, as the app last wrote it. */
async function storedTasks(page: Page): Promise<Record<string, unknown>[]> {
  const raw = (await storedItems(page))[STORAGE_KEYS.tasks] ?? '';
  const document = JSON.parse(raw) as { schemaVersion: number; tasks: Record<string, unknown>[] };
  expect(document.schemaVersion).toBe(TASK_SCHEMA_VERSION);
  return document.tasks;
}

/** A captured Task, ticked, with the record on screen and the write landed. */
async function captureAndComplete(page: Page): Promise<string> {
  await page.goto('/');
  await capture(page, SENTENCE);
  await expect(records(page)).toHaveCount(1);
  await checkbox(page).check();
  await expect(checkbox(page)).toBeChecked();

  const stored = await storedTasks(page);
  const completedAt = String(stored[0]?.completedAt);
  expect(completedAt, 'the completion is a day, and a well-formed one').toMatch(LOCAL_DATE);
  return completedAt;
}

test.describe('completing a Task', () => {
  test('completes in place, without navigating and without moving the list', async ({ page }) => {
    await seed(page, taskDocument([fixtureTask(0), fixtureTask(1), fixtureTask(2)]));
    await page.goto('/');
    await expect(records(page)).toHaveCount(3);
    const before = await records(page).evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute('data-record')),
    );

    // The middle one, so "the list does not move" has two directions to be
    // wrong in.
    await checkbox(page, 1).check();
    await expect(checkbox(page, 1)).toBeChecked();

    // In place: the surface is the one we were on, the address did not change,
    // and the record is where it was (AC 1). Newest-first is a capture order,
    // not a modified order.
    expect(new URL(page.url()).hash).toBe('#/today');
    await expect(page.locator('[data-surface="task-detail"]')).toHaveCount(0);
    await expect(records(page)).toHaveCount(3);
    expect(
      await records(page).evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute('data-record')),
      ),
    ).toEqual(before);
  });

  test('stamps the reference date the rest of the app is computed against', async ({ page }) => {
    const completedAt = await captureAndComplete(page);

    // The date is not computed here — it is read back out of storage and then
    // checked against the one date the surface itself publishes. Today's meta
    // line says what everything below it was computed against, so a completion
    // stamped from any other clock would disagree with it.
    await expect(page.locator('[data-today="reference-date"]')).toHaveText(
      `${labels.today.referenceDate} ${formatFullDate(completedAt, labels.dates)}`,
    );
  });

  test('persists only completedAt, on a Task with every other field set', async ({ page }) => {
    const full = fixtureTask(0, {
      id: 'task-full',
      text: 'Submit assignment in IBE160',
      dueDate: '2026-11-20',
      notes: 'Hand in the PDF, not the .docx',
      tags: ['school', 'group'],
      priority: 'high',
      summary: 'Submit assignment in IBE160',
    });
    await seed(page, taskDocument([full]));
    await page.goto('/');
    await checkbox(page).check();
    await expect(checkbox(page)).toBeChecked();

    const stored = await storedTasks(page);
    const completedAt = String(stored[0]?.completedAt);
    expect(completedAt).toMatch(LOCAL_DATE);
    // Field for field: one date arrived and nothing else moved (AC 2). And no
    // `completed` boolean, no `archived` flag — `completedAt` is the whole of
    // what the document says about completion, and every list derives the rest
    // of it on every render (AD-7).
    expect(stored[0]).toEqual({ ...full, completedAt });
    expect(Object.keys(stored[0] ?? {}).sort()).toEqual(Object.keys(full).sort());
  });

  test('leaves every other Task byte for byte as it was', async ({ page }) => {
    const three = [fixtureTask(0), fixtureTask(1), fixtureTask(2)];
    await seed(page, taskDocument(three));
    await page.goto('/');
    await expect(records(page)).toHaveCount(3);

    await checkbox(page, 1).check();
    await expect(checkbox(page, 1)).toBeChecked();

    const stored = await storedTasks(page);
    expect(stored[0]).toEqual(three[0]);
    expect(stored[2]).toEqual(three[2]);
    expect(stored[1]?.completedAt).toMatch(LOCAL_DATE);
  });

  test('survives a reload, and so does taking it back', async ({ page }) => {
    const completedAt = await captureAndComplete(page);

    await page.reload();
    await expect(records(page)).toHaveCount(1);
    await expect(checkbox(page)).toBeChecked();
    expect((await storedTasks(page))[0]?.completedAt).toBe(completedAt);

    // Un-completing is the whole of the recovery — no confirmation, no undo, no
    // toast — so it has to survive a reload exactly as the completion does
    // (AC 3, UX-DR21).
    await checkbox(page).uncheck();
    await expect(checkbox(page)).not.toBeChecked();
    expect((await storedTasks(page))[0]?.completedAt).toBeNull();

    await page.reload();
    await expect(records(page)).toHaveCount(1);
    await expect(checkbox(page)).not.toBeChecked();
    expect((await storedTasks(page))[0]?.completedAt).toBeNull();
  });

  test('returns the Task to its ordinary state when un-completed', async ({ page }) => {
    await captureAndComplete(page);
    await checkbox(page).uncheck();

    // Ordinary again, in both renderings: no tick, and the sentence back at
    // full strength with nothing struck through (AC 3).
    await expect(checkbox(page)).not.toBeChecked();
    await expect(records(page).locator('[data-slot="checkbox-tick"]')).toHaveCount(0);
    await expect(sentence(page)).toHaveAttribute('data-completed', 'false');
    await expect(sentence(page)).toHaveCSS('text-decoration-line', 'none');
    await expect(sentence(page)).toHaveCSS('color', await tokenColour(page, '--color-ink'));
  });

  test('reaches no network, and proposes nothing new', async ({ page, baseURL }) => {
    // FR-3 and AD-15: completion is not a Suggestion, and does not call an
    // engine of its own — the capture that precedes it already did, which is
    // why the Rule Engine's own proposal (Story 2.1) is on the record both
    // before and after completion, unmoved by it either way.
    const requests: string[] = [];
    page.on('request', (request) => {
      requests.push(request.url());
    });

    await page.goto('/');
    await capture(page, SENTENCE);
    await expect(records(page)).toHaveCount(1);
    const triangle = records(page).locator('[data-slot="start-triangle"]');
    await expect(triangle).toHaveAttribute('data-open', 'true');

    requests.length = 0;
    await checkbox(page).check();
    await checkbox(page).uncheck();
    await checkbox(page).check();

    const origin = new URL(baseURL ?? '').origin;
    expect(requests.filter((url) => new URL(url).origin !== origin)).toEqual([]);
    // Unmoved by completion in either direction — still exactly the state the
    // Rule Engine's own proposal left it in, not reset and not re-triggered.
    await expect(triangle).toHaveAttribute('data-open', 'true');
  });

  test('logs nothing to the console, warning included', async ({ page }) => {
    // A `checked` without an `onChange` is React's controlled-input warning, and
    // the one way this component can be half-built without a visible symptom.
    const noise: string[] = [];
    page.on('console', (message) => {
      noise.push(`${message.type()}: ${message.text()}`);
    });
    page.on('pageerror', (error) => {
      noise.push(`pageerror: ${error.message}`);
    });

    await captureAndComplete(page);
    await checkbox(page).uncheck();

    expect(noise).toEqual([]);
  });
});

test.describe('a completed record', () => {
  test('draws the tick and strikes the sentence, as d6 draws it', async ({ page }) => {
    await captureAndComplete(page);

    // Two renderings of one state, never the ink alone (UX-DR20). The tick is
    // the first: a token-coloured mark inside the 12 px box, `aria-hidden`
    // because the checkbox already announces what it means.
    const tick = records(page).locator('[data-slot="checkbox-tick"]');
    await expect(tick).toHaveCount(1);
    await expect(tick).toHaveAttribute('aria-hidden', 'true');
    await expect(records(page).locator('[data-slot="checkbox"]')).toHaveAttribute(
      'data-checked',
      'true',
    );

    // The second: the sentence at secondary strength with a line through it —
    // `d6-archive.svg`'s treatment, which UX-DR2 makes Archive's too.
    await expect(sentence(page)).toHaveAttribute('data-completed', 'true');
    await expect(sentence(page)).toHaveCSS('text-decoration-line', 'line-through');
    await expect(sentence(page)).toHaveCSS(
      'color',
      await tokenColour(page, '--color-ink-secondary'),
    );

    // And the state is in the accessibility tree, not only in the drawing.
    expect(await records(page).first().ariaSnapshot()).toContain('checked');
  });

  test('keeps its place, its row and the count', async ({ page }) => {
    await seed(page, taskDocument([fixtureTask(0), fixtureTask(1), fixtureTask(2)]));
    await page.goto('/');
    await checkbox(page, 1).check();
    await expect(checkbox(page, 1)).toBeChecked();

    // Still listed and still counted for the whole retention window (AC 4): a
    // completed Task leaves the list in Epic 3's Archive, not here.
    await expect(records(page)).toHaveCount(3);
    await expect(page.locator('[data-today="count"]')).toHaveText(`3 ${labels.today.onFile}`);
    // The 46 px pitch is unchanged — the strike is a text decoration and the
    // tick is inside the box that was already drawn.
    await expect(records(page).nth(1)).toHaveCSS('height', '46px');
  });

  test('keeps the list when the only Task is the one completed', async ({ page }) => {
    await captureAndComplete(page);

    // First run does not come back. Today filters on `isArchived` alone, so a
    // Task completed today is still on file — and the surface that claims
    // nothing is on file would be lying (AC 4, UX-DR22).
    await expect(records(page)).toHaveCount(1);
    await expect(page.locator('[data-today="count"]')).toHaveText(`1 ${labels.today.onFile}`);
    await expect(page.getByText(labels.firstRun.state)).toHaveCount(0);
  });

  test('shows its date in Task detail, in prose and as data', async ({ page }) => {
    const completedAt = await captureAndComplete(page);

    await records(page).locator('[data-slot="open"]').click();
    await expect(page.locator('[data-surface="task-detail"]')).toBeVisible();

    // The row that had nothing to show until this story. It is still read-only
    // — completion is the record's act — and it is still a date and never a
    // boolean (AD-7).
    const completed = page.locator('[data-field="completed"] dd');
    await expect(completed).not.toHaveText(labels.taskDetail.notCompleted);
    await expect(completed.locator('time')).toHaveAttribute('datetime', completedAt);
    await expect(completed).toHaveText(formatFullDate(completedAt, labels.datesProse));
    await expect(page.locator('[data-field="completed"] [data-edit]')).toHaveCount(0);
  });

  test('is still absent from Today once it has archived, which this story did not change', async ({
    page,
  }) => {
    // The retention boundary itself is proved arithmetically in
    // `tests/unit/selectors.test.ts`; what is checked here is that giving
    // `completedAt` a writer did not give Today a second membership rule.
    await seed(
      page,
      completedDocument([localDaysAgo(RETENTION_DAYS + 1), localDaysAgo(RETENTION_DAYS), null]),
    );
    await page.goto('/');

    await expect(records(page)).toHaveCount(2);
    await expect(records(page).first()).toHaveAttribute('data-record', 'fixture-1');
    await expect(checkbox(page, 0)).toBeChecked();
    await expect(checkbox(page, 1)).not.toBeChecked();
  });
});

test.describe('the checkbox as a control', () => {
  test('toggles from the keyboard, with a visible ring, and does not open the Task', async ({
    page,
  }) => {
    await page.goto('/');
    await capture(page, SENTENCE);
    await expect(records(page)).toHaveCount(1);

    // Tabbed to, not focused programmatically: `:focus-visible` is what paints
    // the ring, and reaching the box with the key a person would use is also
    // the proof that it is in the tab order at all.
    await page.locator('[data-capture="field"]').focus();
    for (let press = 0; press < 12; press += 1) {
      if (await checkbox(page).evaluate((node) => node === document.activeElement)) break;
      await page.keyboard.press('Tab');
    }
    await expect(checkbox(page)).toBeFocused();
    await expect(checkbox(page)).toHaveCSS('outline-width', '2px');

    // Space toggles it, both ways, in place.
    await page.keyboard.press('Space');
    await expect(checkbox(page)).toBeChecked();
    expect(new URL(page.url()).hash).toBe('#/today');

    await page.keyboard.press('Space');
    await expect(checkbox(page)).not.toBeChecked();

    // Enter does not: the overlay beside it is the link, and the checkbox is
    // outside it. A press that opened Task detail would mean the control is
    // nested in the anchor after all.
    await page.keyboard.press('Enter');
    await expect(checkbox(page)).not.toBeChecked();
    expect(new URL(page.url()).hash).toBe('#/today');
    await expect(page.locator('[data-surface="task-detail"]')).toHaveCount(0);
  });

  test('is above the open overlay and outside it, so the tap reaches the box', async ({ page }) => {
    await page.goto('/');
    await capture(page, SENTENCE);
    await expect(records(page)).toHaveCount(1);

    // Not nested in the link: a control inside an anchor is invalid HTML, and
    // the overlay would otherwise swallow the tap.
    await expect(records(page).locator('a input')).toHaveCount(0);

    // A press at the middle of the drawn box reaches the input, not the anchor
    // over the row. This is the assertion that the stacking is right — the
    // overlay is `inset-0` and covers this point too.
    const box = await records(page).locator('[data-slot="checkbox"]').boundingBox();
    const hit = await page.evaluate(
      ([x, y]) =>
        document.elementFromPoint(x as number, y as number)?.getAttribute('data-slot') ?? null,
      [(box?.x ?? 0) + (box?.width ?? 0) / 2, (box?.y ?? 0) + (box?.height ?? 0) / 2],
    );
    expect(hit, 'the tap at the checkbox does not reach the checkbox').toBe('complete');

    // And the 24 px target stays inside its own row: a box centred on the 12 px
    // glyph would hang into the record above and cover its open overlay.
    const row = await records(page).boundingBox();
    const target = await checkbox(page).boundingBox();
    expect(target?.y ?? -1).toBeGreaterThanOrEqual(row?.y ?? 0);
    expect((target?.y ?? 0) + (target?.height ?? 0)).toBeLessThanOrEqual(
      (row?.y ?? 0) + (row?.height ?? 0),
    );
  });

  test('holds the AD-17 target floor and reports no axe-core violations', async ({ page }) => {
    await seed(page, taskDocument([fixtureTask(0), fixtureTask(1), fixtureTask(2)]));
    await page.goto('/');
    await checkbox(page, 0).check();
    await expect(checkbox(page, 0)).toBeChecked();

    // `expectTargetFloor` sweeps `input`, so the new checkbox is measured the
    // moment it exists — measured rather than left to `axe-core`, which grants
    // a spacing exception AD-17 denies and ships `target-size` disabled anyway.
    await expectTargetFloor(page);
    expect(
      await accessibilityViolations(page),
      'axe-core is evidence, never a conformance claim',
    ).toEqual([]);
    await expectNoHorizontalScroll(page);
  });
});

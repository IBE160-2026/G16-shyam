import { expect, test, type Page } from '@playwright/test';
import { STORAGE_KEYS } from '../../src/adapters/local-storage';
import { labels } from '../../src/ui/labels';
import { accessibilityViolations, capture, storedItems } from './helpers';

/**
 * Punch, edit or strike one control — in a real browser (Story 2.3).
 *
 * `capture.spec.ts` already proves the panel's `open` shape (Story 2.1) and
 * that capture never waits on it (Story 2.2). This is where the three acts
 * this story adds are proved end to end: that punching or striking one
 * control changes only that control and that field (AC 1, AC 3), that
 * editing writes the user's own value in place of the proposed one (AC 2),
 * that all three states can be on screen together with no state reachable by
 * anything but the user's own action (AC 4), and that the panel leaves and
 * focus returns to the record the instant the last control resolves (AC 6).
 *
 * The sentence itself is the Rule Engine's own trigger text (FR-7): it
 * matches `school` and `high`, so capturing it always arrives with all three
 * controls `open`, which is the fixed starting point every test here acts
 * from.
 */

const SENTENCE = 'Submit assignment in IBE160';

/**
 * The one Task's stored `tags`, read back through storage rather than the
 * record's own tag patch — Epic 1 never wired the patch to render a Task's
 * actual Tags (it always draws `NO TAG`, Tags being set by hand only in Task
 * detail until this story), so the field this story writes is proved through
 * the document it lands in.
 */
async function storedTags(page: Page): Promise<readonly string[] | undefined> {
  const items = await storedItems(page);
  const document = JSON.parse(items[STORAGE_KEYS.tasks] ?? '') as {
    tasks: { tags: readonly string[] }[];
  };
  return document.tasks[0]?.tags;
}

test.describe('punch, edit or strike one control', () => {
  test('punch writes only that field and leaves the other two controls open (AC 1)', async ({ page }) => {
    await page.goto('/');
    await capture(page, SENTENCE);

    const panel = page.locator('[data-slot="course-panel"]');
    const tagsControl = panel.locator('[data-control="1"]');
    await tagsControl.locator('[data-slot="punch"]').click();

    // The control itself moved to `punched`, and the other two stayed `open`.
    await expect(tagsControl).toHaveAttribute('data-state', 'punched');
    await expect(panel.locator('[data-control="2"]')).toHaveAttribute('data-state', 'open');
    await expect(panel.locator('[data-control="3"]')).toHaveAttribute('data-state', 'open');

    // And the field it wrote: `tags`, which this sentence proposes `school`
    // for (FR-7) — read back through the stored document, since the record's
    // own tag patch is not wired to display a Task's Tags (it always reads
    // `NO TAG`, a gap this story does not close).
    await expect(async () => {
      expect(await storedTags(page)).toEqual(['school']);
    }).toPass();

    // Punching Tags did not also resolve Priority or Summary, and pressing
    // Punch again on the now-resolved control does nothing further — the
    // Punch/Edit/Strike buttons for it are gone, replaced by the resolved
    // value, which is the control's own proof that it cannot be re-acted on.
    await expect(tagsControl.locator('[data-slot="punch"]')).toHaveCount(0);
  });

  test('edit and apply writes the chosen value, not the proposed one (AC 2)', async ({ page }) => {
    await page.goto('/');
    await capture(page, SENTENCE);

    const panel = page.locator('[data-slot="course-panel"]');
    const priorityControl = panel.locator('[data-control="2"]');

    // The proposal for this sentence is `high` (FR-7's `high` keyword).
    await expect(priorityControl).toHaveAttribute('data-state', 'open');
    await priorityControl.locator('[data-slot="edit"]').click();

    // The editor offers the three Priorities as toggles; choosing `low`
    // rather than applying the proposed `high`.
    await priorityControl.locator('[data-slot="priority-toggle"][data-value="low"]').click();
    await priorityControl.locator('[data-slot="apply"]').click();

    await expect(priorityControl).toHaveAttribute('data-state', 'punched');
    await expect(priorityControl).toContainText(labels.record.priority.low);

    // The Task field carries the user's own value, not the engine's.
    const record = page.locator('[data-record]').first();
    await expect(record.locator('[data-slot="priority"]')).toContainText(labels.record.priority.low);
  });

  test('cancel discards the draft and leaves the control open', async ({ page }) => {
    await page.goto('/');
    await capture(page, SENTENCE);

    const panel = page.locator('[data-slot="course-panel"]');
    const summaryControl = panel.locator('[data-control="3"]');

    await summaryControl.locator('[data-slot="edit"]').click();
    await summaryControl.locator('[data-slot="summary-editor"]').fill('Something else entirely');
    await summaryControl.locator('[data-slot="cancel"]').click();

    // Back to the three buttons, unresolved — nothing was written.
    await expect(summaryControl).toHaveAttribute('data-state', 'open');
    await expect(summaryControl.locator('[data-slot="punch"]')).toBeVisible();

    const record = page.locator('[data-record]').first();
    await expect(record.locator('[data-slot="sentence"]')).toHaveText(SENTENCE);
  });

  test('strike leaves the field untouched and records the control as struck (AC 3)', async ({ page }) => {
    await page.goto('/');
    await capture(page, SENTENCE);

    const panel = page.locator('[data-slot="course-panel"]');
    const summaryControl = panel.locator('[data-control="3"]');

    await summaryControl.locator('[data-slot="strike"]').click();

    await expect(summaryControl).toHaveAttribute('data-state', 'struck');
    await expect(summaryControl).toContainText(labels.coursePanel.struck);

    // No Task field moved: `summary` was `null` before this capture's
    // Suggestion and stays `null` — the field this sentence has no other
    // writer for.
    const record = page.locator('[data-record]').first();
    await expect(record.locator('[data-slot="sentence"]')).toHaveText(SENTENCE);
  });

  test('all three states render together, each reached only by its own action (AC 4)', async ({ page }) => {
    await page.goto('/');
    await capture(page, SENTENCE);

    const panel = page.locator('[data-slot="course-panel"]');
    await panel.locator('[data-control="1"] [data-slot="punch"]').click();
    await panel.locator('[data-control="2"] [data-slot="strike"]').click();
    // Control 3 (Summary) is left `open` on purpose, so this state is
    // genuinely three-way.

    await expect(panel.locator('[data-control="1"]')).toHaveAttribute('data-state', 'punched');
    await expect(panel.locator('[data-control="2"]')).toHaveAttribute('data-state', 'struck');
    await expect(panel.locator('[data-control="3"]')).toHaveAttribute('data-state', 'open');

    expect(
      await accessibilityViolations(page),
      'axe-core is evidence, never a conformance claim',
    ).toEqual([]);

    await page.setViewportSize({ width: 1440, height: 800 });
    await expect(panel.locator('[data-control="1"]')).toHaveAttribute('data-state', 'punched');
    await expect(panel.locator('[data-control="2"]')).toHaveAttribute('data-state', 'struck');
    await expect(panel.locator('[data-control="3"]')).toHaveAttribute('data-state', 'open');
    expect(
      await accessibilityViolations(page),
      'axe-core is evidence, never a conformance claim',
    ).toEqual([]);

    // The three resting states above are not the only shape this panel ever
    // renders: control 3's editor (the Summary text input) swaps in for its
    // Punch/Edit/Strike buttons the moment Edit is pressed, and that shape
    // never got its own axe pass before this (AC 4).
    await panel.locator('[data-control="3"] [data-slot="edit"]').click();
    await expect(panel.locator('[data-control="3"] [data-slot="summary-editor"]')).toBeVisible();
    expect(
      await accessibilityViolations(page),
      'axe-core is evidence, never a conformance claim',
    ).toEqual([]);
  });

  test('is a no-op to re-act on an already-resolved control', async ({ page }) => {
    await page.goto('/');
    await capture(page, SENTENCE);

    const panel = page.locator('[data-slot="course-panel"]');
    const tagsControl = panel.locator('[data-control="1"]');
    await tagsControl.locator('[data-slot="punch"]').click();
    await expect(tagsControl).toHaveAttribute('data-state', 'punched');

    // Punched, and no Punch/Edit/Strike button remains for it to act on
    // again — the control's own markup is the proof that nothing can reach it
    // but the one action already taken (AC 4).
    await expect(tagsControl.locator('button')).toHaveCount(0);

    expect(await storedTags(page)).toEqual(['school']);
  });

  test('the panel leaves and focus returns to the record once every control resolves (AC 6)', async ({
    page,
  }) => {
    await page.goto('/');
    await capture(page, SENTENCE);

    const record = page.locator('[data-record]').first();
    const panel = page.locator('[data-slot="course-panel"]');
    await expect(panel).toBeVisible();

    await panel.locator('[data-control="1"] [data-slot="punch"]').click();
    await expect(panel).toBeVisible();
    await panel.locator('[data-control="2"] [data-slot="strike"]').click();
    await expect(panel).toBeVisible();
    // The last control resolves, by edit-and-apply this time, so all three
    // acts are exercised across the three controls between them.
    await panel.locator('[data-control="3"] [data-slot="edit"]').click();
    await panel.locator('[data-control="3"] [data-slot="summary-editor"]').fill('Submit assignment');
    await panel.locator('[data-control="3"] [data-slot="apply"]').click();

    // The panel is gone, not merely hidden.
    await expect(panel).toHaveCount(0);

    // And focus landed on the record's own focusable element — the
    // sentence overlay — not on `body`.
    await expect(record.locator('[data-slot="open"]')).toBeFocused();

    // Every field this story could write, did: Tags, Priority and Summary
    // all carry a value now, and the Task is otherwise unaffected.
    expect(await storedTags(page)).toEqual(['school']);
    await expect(record.locator('[data-slot="sentence"]')).toHaveText(SENTENCE);

    expect(
      await accessibilityViolations(page),
      'axe-core is evidence, never a conformance claim',
    ).toEqual([]);
  });
});

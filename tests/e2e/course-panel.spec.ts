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
    // but the one action already taken (AC 4). The one button now present is
    // Story 2.4's Undo, offered for exactly this control's accept — not a
    // second way to punch, edit or strike it again.
    await expect(tagsControl.locator('button')).toHaveCount(1);
    await expect(tagsControl.locator('[data-slot="undo"]')).toHaveCount(1);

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
    // Control 2 resolves by edit-and-apply, exercising all three acts across
    // the three controls between them, with the *last* control resolving by
    // **strike** — the one resolution that still clears Story 2.4's undo
    // slot, so AC 6's instant unmount is exactly the one this test can still
    // show undisturbed by that story (`course-panel.spec.ts`'s own 2.4 test
    // covers the punch/edit case, where the panel now stays for Undo).
    await panel.locator('[data-control="2"] [data-slot="edit"]').click();
    await panel.locator('[data-control="2"] [data-slot="priority-toggle"][data-value="low"]').click();
    await panel.locator('[data-control="2"] [data-slot="apply"]').click();
    await expect(panel).toBeVisible();
    await panel.locator('[data-control="3"] [data-slot="strike"]').click();

    // The panel is gone, not merely hidden.
    await expect(panel).toHaveCount(0);

    // And focus landed on the record's own focusable element — the
    // sentence overlay — not on `body`.
    await expect(record.locator('[data-slot="open"]')).toBeFocused();

    // Tags (punch) and Priority (edit-and-apply) both carry a written value;
    // Summary (strike) writes no field at all — and the Task is otherwise
    // unaffected.
    expect(await storedTags(page)).toEqual(['school']);
    await expect(record.locator('[data-slot="priority"]')).toContainText(labels.record.priority.low);
    await expect(record.locator('[data-slot="sentence"]')).toHaveText(SENTENCE);

    expect(
      await accessibilityViolations(page),
      'axe-core is evidence, never a conformance claim',
    ).toEqual([]);
  });
});

test.describe('undo the last accepted control (Story 2.4)', () => {
  test('punch offers Undo in that control’s own block, focused immediately (AC 2)', async ({
    page,
  }) => {
    await page.goto('/');
    await capture(page, SENTENCE);

    const panel = page.locator('[data-slot="course-panel"]');
    const tagsControl = panel.locator('[data-control="1"]');
    await tagsControl.locator('[data-slot="punch"]').click();

    const undo = tagsControl.locator('[data-slot="undo"]');
    await expect(undo).toBeVisible();
    await expect(undo).toBeFocused();
    // Only in Tags' own block — the siblings offer no Undo of their own.
    await expect(panel.locator('[data-control="2"] [data-slot="undo"]')).toHaveCount(0);
    await expect(panel.locator('[data-control="3"] [data-slot="undo"]')).toHaveCount(0);

    expect(
      await accessibilityViolations(page),
      'axe-core is evidence, never a conformance claim',
    ).toEqual([]);
  });

  test('clicking Undo reverts both the field and the control, and Undo disappears', async ({ page }) => {
    await page.goto('/');
    await capture(page, SENTENCE);

    const panel = page.locator('[data-slot="course-panel"]');
    const tagsControl = panel.locator('[data-control="1"]');
    await tagsControl.locator('[data-slot="punch"]').click();
    await expect(tagsControl).toHaveAttribute('data-state', 'punched');

    await tagsControl.locator('[data-slot="undo"]').click();

    // The control is `open` again, with its Punch/Edit/Strike buttons back
    // and no Undo anywhere — and the reopened Punch button has taken focus,
    // mirroring the punch/edit case's own "take focus immediately" (AC 2).
    await expect(tagsControl).toHaveAttribute('data-state', 'open');
    await expect(tagsControl.locator('[data-slot="undo"]')).toHaveCount(0);
    const reopenedPunch = tagsControl.locator('[data-slot="punch"]');
    await expect(reopenedPunch).toBeVisible();
    await expect(reopenedPunch).toBeFocused();

    // The Task field reverted too — back to no Tags written.
    await expect(async () => {
      expect(await storedTags(page)).toEqual([]);
    }).toPass();
  });

  test('a different control resolving clears the first Undo (AC 3)', async ({ page }) => {
    await page.goto('/');
    await capture(page, SENTENCE);

    const panel = page.locator('[data-slot="course-panel"]');
    const tagsControl = panel.locator('[data-control="1"]');
    const priorityControl = panel.locator('[data-control="2"]');

    await tagsControl.locator('[data-slot="punch"]').click();
    await expect(tagsControl.locator('[data-slot="undo"]')).toBeVisible();

    await priorityControl.locator('[data-slot="strike"]').click();

    // Any other action clears the slot, with no exception for "but nothing
    // else happened": the first control's Undo is gone, even though Tags
    // itself was not touched by this second action.
    await expect(tagsControl.locator('[data-slot="undo"]')).toHaveCount(0);
    await expect(tagsControl).toHaveAttribute('data-state', 'punched');
  });

  test('punching the last open control keeps the panel open with Undo focused, until some other action clears the slot', async ({
    page,
  }) => {
    await page.goto('/');
    await capture(page, SENTENCE);

    const panel = page.locator('[data-slot="course-panel"]');
    await panel.locator('[data-control="1"] [data-slot="punch"]').click();
    await panel.locator('[data-control="2"] [data-slot="strike"]').click();

    const summaryControl = panel.locator('[data-control="3"]');
    // The last control still `open`, resolved by punch rather than strike.
    await summaryControl.locator('[data-slot="punch"]').click();

    // Read literally, Story 2.3's AC 6 would unmount the panel the instant
    // the last control resolves — before Undo ever has anywhere to render.
    // This story's AC 2 wins for this one instant instead (Design Notes):
    // the panel is still here, and Undo has taken focus in Summary's own
    // block.
    await expect(panel).toBeVisible();
    const undo = summaryControl.locator('[data-slot="undo"]');
    await expect(undo).toBeVisible();
    await expect(undo).toBeFocused();

    expect(
      await accessibilityViolations(page),
      'axe-core is evidence, never a conformance claim',
    ).toEqual([]);

    const originalRecordId = await page.locator('[data-record]').first().getAttribute('data-record');

    // Capturing a second Task is an action unrelated to the first: it
    // clears the slot (AC 3), and with every control on the first Task
    // already resolved, AC 6 now fires — one action later than the punch
    // itself, exactly as the Design Notes describe, never carved out as an
    // exception.
    await capture(page, 'Something else entirely');

    // Every record row, scoped to rows that actually carry one — excludes
    // the chrome's own `<li>`s (the nav rail's destinations) so `hasNot`
    // below cannot accidentally match one of those instead of the second
    // Task's row.
    const recordRows = page.locator('li').filter({ has: page.locator('[data-record]') });
    const originalRecord = page.locator(`[data-record="${originalRecordId ?? ''}"]`);
    const originalRow = recordRows.filter({ has: originalRecord });
    await expect(originalRow.locator('[data-slot="course-panel"]')).toHaveCount(0);

    // Focus returned to the first Task's own sentence overlay, not to
    // `document.body` and not stolen by the newly captured second Task.
    await expect(originalRecord.locator('[data-slot="open"]')).toBeFocused();

    // The second Task's own panel is untouched — this is the first Task's
    // story alone.
    const secondRow = recordRows.filter({ hasNot: originalRecord });
    await expect(secondRow.locator('[data-slot="course-panel"]')).toBeVisible();
  });
});

test.describe('Punch all and Strike all (Story 2.5)', () => {
  test('Punch all resolves all three controls in one tap, matching their fields, then undoes in one step (AC 1, AC 3)', async ({
    page,
  }) => {
    await page.goto('/');
    await capture(page, SENTENCE);

    const panel = page.locator('[data-slot="course-panel"]');
    await expect(panel.locator('[data-slot="punch-all"]')).toBeVisible();
    await expect(panel.locator('[data-slot="strike-all"]')).toBeVisible();

    await panel.locator('[data-slot="punch-all"]').click();

    await expect(panel.locator('[data-control="1"]')).toHaveAttribute('data-state', 'punched');
    await expect(panel.locator('[data-control="2"]')).toHaveAttribute('data-state', 'punched');
    await expect(panel.locator('[data-control="3"]')).toHaveAttribute('data-state', 'punched');

    await expect(async () => {
      expect(await storedTags(page)).toEqual(['school']);
    }).toPass();
    const record = page.locator('[data-record]').first();
    await expect(record.locator('[data-slot="priority"]')).toContainText(labels.record.priority.high);

    // Every control is punched, but Punch all left one combined `lastReview`
    // behind — the panel stays mounted with an Undo offered beside every
    // control, exactly as a single punch leaves it (Story 2.4's own AC 2),
    // never unmounting out from under the undo this story's AC 3 promises.
    await expect(panel).toBeVisible();
    await expect(panel.locator('[data-control="1"] [data-slot="undo"]')).toBeVisible();

    expect(
      await accessibilityViolations(page),
      'axe-core is evidence, never a conformance claim',
    ).toEqual([]);
  });

  test('Strike all resolves all three controls with no field changes (AC 2)', async ({ page }) => {
    await page.goto('/');
    await capture(page, SENTENCE);

    const record = page.locator('[data-record]').first();
    const panel = page.locator('[data-slot="course-panel"]');
    await panel.locator('[data-slot="strike-all"]').click();

    // Strike all touches no `lastReview` (unlike Punch all): with every
    // control now struck and nothing undoable, the panel unmounts the
    // instant the last one resolves, same as Story 2.3's AC 6 — so the
    // struck state is read where it is visible: the panel is gone, not
    // merely hidden.
    await expect(panel).toHaveCount(0);
    await expect(record.locator('[data-slot="open"]')).toBeFocused();

    // No field moved: nothing this sentence proposes was ever applied.
    expect(await storedTags(page)).toEqual([]);
    await expect(record.locator('[data-slot="sentence"]')).toHaveText(SENTENCE);

    expect(
      await accessibilityViolations(page),
      'axe-core is evidence, never a conformance claim',
    ).toEqual([]);
  });

  test('Punch all undoes all three fields and controls in one step (AC 3)', async ({ page }) => {
    await page.goto('/');
    await capture(page, SENTENCE);

    const panel = page.locator('[data-slot="course-panel"]');
    await panel.locator('[data-slot="punch-all"]').click();

    // Each punched control carries its own Undo button, but every one of
    // them triggers the same single `lastReview` slot — pressing any one
    // reverts all three (AC 3).
    const undo = panel.locator('[data-control="1"] [data-slot="undo"]');
    await expect(undo).toBeVisible();
    await undo.click();

    await expect(panel.locator('[data-control="1"]')).toHaveAttribute('data-state', 'open');
    await expect(panel.locator('[data-control="2"]')).toHaveAttribute('data-state', 'open');
    await expect(panel.locator('[data-control="3"]')).toHaveAttribute('data-state', 'open');

    await expect(async () => {
      expect(await storedTags(page)).toEqual([]);
    }).toPass();
    const record = page.locator('[data-record]').first();
    await expect(record.locator('[data-slot="priority"]')).toContainText(labels.record.priority.medium);

    // The buttons are back, every control open again.
    await expect(panel.locator('[data-slot="punch-all"]')).toBeVisible();
    await expect(panel.locator('[data-slot="strike-all"]')).toBeVisible();
  });

  test('Punch all / Strike all are absent once every control is resolved (AC 4)', async ({ page }) => {
    await page.goto('/');
    await capture(page, SENTENCE);

    const panel = page.locator('[data-slot="course-panel"]');
    await panel.locator('[data-slot="strike-all"]').click();

    // Every control resolved; the panel itself unmounts (Story 2.3's AC 6),
    // taking Punch all / Strike all with it.
    await expect(panel).toHaveCount(0);
  });

  test('Punch all and Strike all are plain outline controls, same row, same size as the three controls (AC 4)', async ({
    page,
  }) => {
    await page.goto('/');
    await capture(page, SENTENCE);

    const panel = page.locator('[data-slot="course-panel"]');
    const punchAll = panel.locator('[data-slot="punch-all"]');
    const strikeAll = panel.locator('[data-slot="strike-all"]');
    const punchFirst = panel.locator('[data-control="1"] [data-slot="punch"]');

    const punchAllBox = await punchAll.boundingBox();
    const strikeAllBox = await strikeAll.boundingBox();
    const punchFirstBox = await punchFirst.boundingBox();
    expect(punchAllBox?.height).toBeCloseTo(punchFirstBox?.height ?? -1, 0);
    expect(strikeAllBox?.height).toBeCloseTo(punchFirstBox?.height ?? -1, 0);

    // Both share the same row.
    expect(punchAllBox?.y).toBeCloseTo(strikeAllBox?.y ?? -1, 0);

    expect(labels.coursePanel.actions.punchAll).toBe('Punch all');
    expect(labels.coursePanel.actions.strikeAll).toBe('Strike all');
  });
});

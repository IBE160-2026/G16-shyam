import { expect, test, type Page } from '@playwright/test';
import { STORAGE_KEYS } from '../../src/adapters/local-storage';
import { TASK_SCHEMA_VERSION } from '../../src/core/constants';
import { labels } from '../../src/ui/labels';
import {
  accessibilityViolations,
  capture,
  expectNoHorizontalScroll,
  expectTargetFloor,
  fixtureTask,
  seed,
  storedItems,
  taskDocument,
  tokenColour,
} from './helpers';

/**
 * Deleting a Task, in a real browser at both bound widths (FR-4, Story 1.7).
 *
 * The one destructive act in the product, and the first thing in the app that
 * can take a Task off the list: Story 1.5 can empty every field of one and
 * Story 1.6 can tick it off, but completion deliberately keeps it for the whole
 * retention window. What is proved here is that deletion is permanent and
 * total (AC 1), that it is distinct from completion and from Archive in both
 * wording and reach (AC 2), and that it is never reachable by accident — not
 * from the checkbox, not from the record body, and not from a single press
 * (AC 3).
 *
 * **The two-step control is the confirmation, and there is no other.** The
 * first press turns `DELETE` into `CONFIRM DELETE`; the second removes the
 * Task. No `window.confirm`, no dialog, no confirm row: this world draws no box
 * inside a box and has no overlay component. The armed state is carried by the
 * **word** — never by a colour and never by a change of shape (UX-DR20) — which
 * is why every assertion below reads the button's text rather than its style.
 *
 * **A reload row cannot use `seed`.** `seed` registers an init script that
 * re-runs on every navigation, so a reload would restore the seeded bytes and
 * silently discard what the app wrote — the test would assert the init script
 * rather than the product, which is the same trap Story 1.6's spec records.
 * Every row that survives a reload therefore captures its Tasks the way a
 * person does.
 *
 * `axe-core` here is **evidence, not a conformance claim** — it covers a subset
 * of WCAG 2.2 AA, so a green run says the mechanical checks found nothing. It
 * does not say the app conforms, and nothing in this repository may say that
 * (AD-17).
 */

/** Sentences with no date word in them, so no due pill is in the way. */
const SENTENCES = ['Submit the lab report', 'Pay rent', 'Book the group room'];

/** The three seeded Tasks most rows work with. */
const THREE = [fixtureTask(0), fixtureTask(1), fixtureTask(2)];

/** Every record on screen, in the order they are listed. */
function records(page: Page) {
  return page.locator('[data-record]');
}

/** The delete control — one button, at rest or armed. */
function deleteControl(page: Page) {
  return page.locator('[data-action="delete-task"]');
}

/** The stored Task document, as the app last wrote it. */
async function storedTasks(page: Page): Promise<Record<string, unknown>[]> {
  const raw = (await storedItems(page))[STORAGE_KEYS.tasks] ?? '';
  const document = JSON.parse(raw) as { schemaVersion: number; tasks: Record<string, unknown>[] };
  expect(document.schemaVersion).toBe(TASK_SCHEMA_VERSION);
  return document.tasks;
}

/** Task detail for a seeded id, open and with the control at rest. */
async function openDetail(page: Page, id: string): Promise<void> {
  await page.goto(`/#/task/${id}`);
  await expect(page.locator('[data-surface="task-detail"]')).toBeVisible();
  await expect(deleteControl(page)).toHaveText(labels.taskDetail.actions.delete);
}

/** Both presses, on the Task whose detail is open. */
async function pressTwice(page: Page): Promise<void> {
  await deleteControl(page).click();
  await expect(deleteControl(page)).toHaveText(labels.taskDetail.actions.confirmDelete);
  await deleteControl(page).click();
}

test.describe('the ACTIONS block', () => {
  test('opens with a heading and a rule, and carries one control', async ({ page }) => {
    await seed(page, taskDocument(THREE));
    await openDetail(page, 'fixture-0');

    const block = page.locator('[data-task-detail="actions"]');
    await expect(block).toBeVisible();
    await expect(block.getByRole('heading', { name: labels.taskDetail.actions.heading })).toBeVisible();

    // Two controls now: Epic 1's `DELETE` and Story 8.1's `SUGGEST AGAIN`.
    // `COMPLETE` would be a second completion control, which the record
    // already owns, and stays absent.
    await expect(block.locator('button')).toHaveCount(2);
    await expect(page.locator('[data-surface="task-detail"] button')).toHaveCount(2);
  });

  test('draws the control as the frames draw it — quiet, outlined, 26 px', async ({ page }) => {
    await seed(page, taskDocument(THREE));
    await openDetail(page, 'fixture-0');
    const control = deleteControl(page);

    // The visible text *is* the accessible name, as on `CLEAR DATE`: an
    // `aria-label` that did not contain it would fail
    // `label-content-name-mismatch`.
    await expect(control).toHaveAccessibleName(labels.taskDetail.actions.delete);

    // 26 px, the frames' control height and the `button-height-max` token —
    // above AD-17's 24 px floor, which `expectTargetFloor` measures below.
    const box = await control.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(24);
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(24);

    // Never filled, never primary, never a colour of its own: there is no
    // destructive ink in this world and none was invented (UX-DR20). The fill
    // is `surface`, the hairline is one pixel of `ink-secondary` and the text
    // is `ink` — each read off `:root` rather than spelled here, since a hex
    // literal outside theme.css fails lint.
    await expect(control).toHaveCSS('border-top-width', '1px');
    await expect(control).toHaveCSS('background-color', await tokenColour(page, '--color-surface'));
    await expect(control).toHaveCSS(
      'border-top-color',
      await tokenColour(page, '--color-ink-secondary'),
    );
    await expect(control).toHaveCSS('color', await tokenColour(page, '--color-ink'));
  });
});

test.describe('the two-step control', () => {
  test('arms on the first press, and writes nothing', async ({ page }) => {
    await seed(page, taskDocument(THREE));
    await openDetail(page, 'fixture-1');
    const before = await storedItems(page);

    await deleteControl(page).click();

    // The word changed and nothing else did: still the same two buttons,
    // still this Task's detail surface, still three Tasks in the document.
    await expect(deleteControl(page)).toHaveText(labels.taskDetail.actions.confirmDelete);
    await expect(deleteControl(page)).toHaveAccessibleName(
      labels.taskDetail.actions.confirmDelete,
    );
    await expect(page.locator('[data-surface="task-detail"] button')).toHaveCount(2);
    expect(new URL(page.url()).hash).toBe('#/task/fixture-1');
    expect(await storedItems(page), 'arming reached storage').toEqual(before);
  });

  test('disarms on blur, leaving the Task untouched', async ({ page }) => {
    await seed(page, taskDocument(THREE));
    await openDetail(page, 'fixture-1');

    await deleteControl(page).click();
    await expect(deleteControl(page)).toHaveText(labels.taskDetail.actions.confirmDelete);

    // Clicking elsewhere on the surface blurs the control, which is what keeps
    // an armed control from waiting silently for a press the user has
    // forgotten about.
    await page.locator('[data-field="text"] [data-edit]').click();
    await expect(deleteControl(page)).toHaveText(labels.taskDetail.actions.delete);
    expect((await storedTasks(page)).map((task) => task.id)).toEqual([
      'fixture-0',
      'fixture-1',
      'fixture-2',
    ]);
  });

  test('cannot carry its arming off the surface', async ({ page }) => {
    await seed(page, taskDocument(THREE));
    await openDetail(page, 'fixture-1');
    await deleteControl(page).click();
    await expect(deleteControl(page)).toHaveText(labels.taskDetail.actions.confirmDelete);

    // Away and back. The arming is local and transient: nothing about it
    // reaches the store or the document, so there is nothing for the surface to
    // come back to.
    await page.goto('/#/today');
    await expect(records(page)).toHaveCount(3);
    await openDetail(page, 'fixture-1');
    await expect(deleteControl(page)).toHaveText(labels.taskDetail.actions.delete);
  });
});

test.describe('deleting a Task', () => {
  test('removes it from the document and from the list', async ({ page }) => {
    await seed(page, taskDocument(THREE));
    await openDetail(page, 'fixture-1');

    await pressTwice(page);

    // Gone from the document, and the other two still listed.
    await expect(records(page)).toHaveCount(2);
    expect((await storedTasks(page)).map((task) => task.id)).toEqual(['fixture-0', 'fixture-2']);
    await expect(page.locator('[data-today="count"]')).toHaveText(`2 ${labels.today.onFile}`);
  });

  test('leaves every other Task byte for byte, in order', async ({ page }) => {
    await seed(page, taskDocument(THREE));
    await openDetail(page, 'fixture-1');

    await pressTwice(page);

    const stored = await storedTasks(page);
    expect(stored).toEqual([THREE[0], THREE[2]]);
  });

  test('takes the address with it, and adds no history entry', async ({ page }) => {
    await seed(page, taskDocument(THREE));
    await page.goto('/#/today');
    await expect(records(page)).toHaveCount(3);
    await records(page).nth(1).locator('[data-slot="open"]').click();
    await expect(deleteControl(page)).toBeVisible();

    await pressTwice(page);

    // The surface is Today, the Task is absent from it, and the address says
    // so: `#/task/<a deleted id>` would render Today correctly and still be
    // false, and a reload or a share would carry the falsehood.
    await expect(page.locator('[data-surface="task-detail"]')).toHaveCount(0);
    await expect(records(page)).toHaveCount(2);
    expect(new URL(page.url()).hash).toBe('#/today');

    // `replaceState`, not `pushState`: Back leaves the app the way Story 1.4
    // built it rather than returning to a Task that no longer exists.
    await page.goBack();
    expect(new URL(page.url()).hash).toBe('#/today');
    await expect(page.locator('[data-surface="task-detail"]')).toHaveCount(0);
  });

  test('stays deleted through a reload', async ({ page }) => {
    // Captured, not seeded: `seed` re-runs on every navigation, so a seeded
    // Task would reappear after `page.reload()` and this would assert the init
    // script rather than the product.
    await page.goto('/');
    for (const sentence of SENTENCES) await capture(page, sentence);
    await expect(records(page)).toHaveCount(3);

    // Newest first, so the middle record is the middle sentence.
    await records(page).nth(1).locator('[data-slot="open"]').click();
    await expect(deleteControl(page)).toBeVisible();
    await pressTwice(page);
    await expect(records(page)).toHaveCount(2);

    await page.reload();
    await expect(records(page)).toHaveCount(2);
    const texts = (await storedTasks(page)).map((task) => task.text);
    expect(texts).toEqual([SENTENCES[2], SENTENCES[0]]);
    // Nothing restores it, and nothing kept it: no trash, no `deletedAt`, and
    // no second key anywhere under this origin (AC 1, AC 2).
    expect(Object.keys(await storedItems(page))).toEqual([STORAGE_KEYS.tasks]);
    expect(JSON.stringify(await storedTasks(page))).not.toContain(String(SENTENCES[1]));
  });

  test('deletes a completed Task like any other', async ({ page }) => {
    await page.goto('/');
    await capture(page, SENTENCES[0] ?? '');
    await expect(records(page)).toHaveCount(1);

    // Ticked first: completion is neither a precondition for deletion nor a
    // shield against it, and Archive is not where a deleted Task goes (AC 2).
    await records(page).locator('[data-slot="complete"]').check();
    await expect(records(page).locator('[data-slot="complete"]')).toBeChecked();
    expect((await storedTasks(page))[0]?.completedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    await records(page).locator('[data-slot="open"]').click();
    await pressTwice(page);

    await expect(page.locator('[data-surface="task-detail"]')).toHaveCount(0);
    expect(await storedTasks(page)).toEqual([]);
  });

  test('brings first run back when the last Task is deleted', async ({ page }) => {
    await page.goto('/');
    await capture(page, SENTENCES[0] ?? '');
    await expect(records(page)).toHaveCount(1);
    await records(page).locator('[data-slot="open"]').click();

    await pressTwice(page);

    // The accepted reading: `NOTHING ON FILE YET` / `0 TASKS` is literally true
    // of a list the user emptied, so no copy is lying. There is no persisted
    // "has had a Task" flag — the document holds zero Tasks and nothing else.
    await expect(records(page)).toHaveCount(0);
    await expect(page.getByText(labels.firstRun.state)).toBeVisible();
    await expect(page.getByText(labels.firstRun.count)).toBeVisible();
    expect(await storedTasks(page)).toEqual([]);

    await page.reload();
    await expect(page.getByText(labels.firstRun.state)).toBeVisible();
    expect(await storedTasks(page)).toEqual([]);
  });

  test('renders Today for a deleted id left in the hash', async ({ page }) => {
    const noise: string[] = [];
    page.on('console', (message) => {
      noise.push(`${message.type()}: ${message.text()}`);
    });
    page.on('pageerror', (error) => {
      noise.push(`pageerror: ${error.message}`);
    });

    await page.goto('/');
    for (const sentence of SENTENCES) await capture(page, sentence);
    await records(page).nth(1).locator('[data-slot="open"]').click();
    const hash = new URL(page.url()).hash;
    await pressTwice(page);

    // The link a user kept, re-opened. `findRoutedTask` answers `null`, so
    // Today renders: no empty detail surface, no error panel, nothing thrown
    // (UX-DR21).
    await page.goto(`/${hash}`);
    await expect(records(page)).toHaveCount(2);
    await expect(page.locator('[data-surface="task-detail"]')).toHaveCount(0);
    await expect(page.getByText(labels.recovery.heading)).toHaveCount(0);
    expect(noise).toEqual([]);
  });

  test('reaches no network, and proposes nothing', async ({ page, baseURL }) => {
    // FR-3 and AD-15: deletion is not a Suggestion and re-proposes nothing.
    const requests: string[] = [];
    page.on('request', (request) => {
      requests.push(request.url());
    });

    await seed(page, taskDocument(THREE));
    await openDetail(page, 'fixture-1');
    await pressTwice(page);
    await expect(records(page)).toHaveCount(2);

    const origin = new URL(baseURL ?? '').origin;
    expect(requests.filter((url) => new URL(url).origin !== origin)).toEqual([]);
  });

  test('logs nothing to the console, warning included', async ({ page }) => {
    const noise: string[] = [];
    page.on('console', (message) => {
      noise.push(`${message.type()}: ${message.text()}`);
    });
    page.on('pageerror', (error) => {
      noise.push(`pageerror: ${error.message}`);
    });

    await seed(page, taskDocument(THREE));
    await openDetail(page, 'fixture-1');
    await deleteControl(page).click();
    await page.locator('[data-field="text"] [data-edit]').click();
    await openDetail(page, 'fixture-1');
    await pressTwice(page);
    await expect(records(page)).toHaveCount(2);

    expect(noise).toEqual([]);
  });
});

test.describe('the record offers no deletion', () => {
  test('keeps exactly the two controls Story 1.6 left it', async ({ page }) => {
    await seed(page, taskDocument(THREE));
    await page.goto('/#/today');
    await expect(records(page)).toHaveCount(3);

    // No delete anywhere on the record — not on the checkbox, not on the row,
    // and nothing behind a long-press or a context menu to find, because there
    // is no handler to find (AC 3).
    await expect(records(page).locator('button')).toHaveCount(0);
    await expect(records(page).locator('[data-action]')).toHaveCount(0);
    await expect(page.locator('[data-action="delete-task"]')).toHaveCount(0);

    const controls = await records(page)
      .first()
      .locator('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-slot')));
    expect(controls).toEqual(['open', 'complete']);

    // And the checkbox still only completes: ticking it leaves all three on
    // file, which is the distinctness AC 2 asks for, measured rather than
    // asserted in prose.
    await records(page).first().locator('[data-slot="complete"]').check();
    await expect(records(page)).toHaveCount(3);
    expect((await storedTasks(page)).map((task) => task.id)).toEqual([
      'fixture-0',
      'fixture-1',
      'fixture-2',
    ]);
  });
});

test.describe('the delete control from the keyboard', () => {
  test('arms and deletes on two presses of Enter, with the ring visible', async ({ page }) => {
    await seed(page, taskDocument(THREE));
    await openDetail(page, 'fixture-1');

    // Tabbed to, not focused programmatically: `:focus-visible` is what paints
    // the ring, and reaching the control with the key a person would use is
    // also the proof that it is in the tab order at all — one stop, because the
    // armed state is a word inside the same button.
    await page.locator('[data-field="text"] [data-edit]').focus();
    for (let press = 0; press < 20; press += 1) {
      if (await deleteControl(page).evaluate((node) => node === document.activeElement)) break;
      await page.keyboard.press('Tab');
    }
    await expect(deleteControl(page)).toBeFocused();
    await expect(deleteControl(page)).toHaveCSS('outline-width', '2px');

    await page.keyboard.press('Enter');
    await expect(deleteControl(page)).toHaveText(labels.taskDetail.actions.confirmDelete);
    await expect(deleteControl(page)).toBeFocused();
    await expect(deleteControl(page)).toHaveCSS('outline-width', '2px');

    await page.keyboard.press('Enter');
    await expect(records(page)).toHaveCount(2);
    expect((await storedTasks(page)).map((task) => task.id)).toEqual(['fixture-0', 'fixture-2']);
    expect(new URL(page.url()).hash).toBe('#/today');
  });

  test('disarms when the focus leaves it', async ({ page }) => {
    await seed(page, taskDocument(THREE));
    await openDetail(page, 'fixture-1');

    await deleteControl(page).focus();
    await page.keyboard.press('Enter');
    await expect(deleteControl(page)).toHaveText(labels.taskDetail.actions.confirmDelete);

    await page.keyboard.press('Shift+Tab');
    await expect(deleteControl(page)).toHaveText(labels.taskDetail.actions.delete);
    expect((await storedTasks(page)).map((task) => task.id)).toEqual([
      'fixture-0',
      'fixture-1',
      'fixture-2',
    ]);
  });
});

test.describe('the accessibility floor with the control on screen', () => {
  test('holds the target floor and reports no axe-core violations', async ({ page }) => {
    await seed(page, taskDocument(THREE));
    await openDetail(page, 'fixture-0');

    // `expectTargetFloor` sweeps `button`, so the new control is measured the
    // moment it exists — measured rather than left to `axe-core`, which grants
    // a spacing exception AD-17 denies and ships `target-size` disabled anyway.
    await expectTargetFloor(page);
    expect(
      await accessibilityViolations(page),
      'axe-core is evidence, never a conformance claim',
    ).toEqual([]);
    await expectNoHorizontalScroll(page);
  });

  test('holds them armed, too', async ({ page }) => {
    // The longer word is the state, so the armed control is a wider control: at
    // 360 px it is the one that can push the composition sideways.
    await seed(page, taskDocument(THREE));
    await openDetail(page, 'fixture-0');
    await deleteControl(page).click();
    await expect(deleteControl(page)).toHaveText(labels.taskDetail.actions.confirmDelete);

    await expectTargetFloor(page);
    expect(
      await accessibilityViolations(page),
      'axe-core is evidence, never a conformance claim',
    ).toEqual([]);
    await expectNoHorizontalScroll(page);
  });
});

import { expect, test, type Page } from '@playwright/test';
import { labels } from '../../src/ui/labels';
import {
  accessibilityViolations,
  completedDocument,
  expectNoHorizontalScroll,
  seed,
  taskDocument,
  fixtureTask,
  tokenColour,
} from './helpers';

/**
 * The Archive destination, in a real browser (Story 3.4, AC 1, AC 3, AC 4,
 * AC 7).
 *
 * `tests/unit/selectors.test.ts` already proves `isArchived`'s boundary —
 * exactly `retentionDays` ago is not archived, one day past it is — against
 * literal Tasks and an injected reference date (AC 5, AC 6). This is where
 * the things only a browser can show are proved instead: that an archived
 * Task is absent from Today and Lists (AC 1), present and retrievable in
 * Archive (AC 3), restorable with its completion date cleared and its
 * punched controls intact (AC 4), and that Archive renders with the
 * archive-blue ink through the shared `Record` component (AC 7).
 *
 * Every test fixes the browser's clock so a seeded `completedAt` lands on a
 * known side of the retention boundary, the same reason `today-lists.spec.ts`
 * and `capture.spec.ts`'s due-date tests do it.
 */

/** Monday 2026-11-16, the same reference date `tests/unit/selectors.test.ts` fixes `isArchived` against. */
const MONDAY = new Date(2026, 10, 16, 9, 0, 0);

/** 31 days before the reference date — one day past the 30-day default window. */
const ARCHIVED_COMPLETION = '2026-10-16';

/** 6 days before the reference date — completed, but still inside the window. */
const RECENT_COMPLETION = '2026-11-10';

function archiveDestinationLink(page: Page) {
  return page.locator('a[href="#/archive"]:visible');
}

test.describe('absent from default views (AC 1)', () => {
  test('an archived Task is excluded from Today and Lists; a recently-completed one is not', async ({
    page,
  }) => {
    await page.clock.install({ time: MONDAY });
    await seed(
      page,
      completedDocument([ARCHIVED_COMPLETION, RECENT_COMPLETION, null]),
    );
    await page.goto('/');

    // Only the recent completion and the never-completed Task render on
    // Today — the archived one is gone from every list there.
    await expect(page.locator('[data-today="count"]')).toHaveText(`2 ${labels.today.onFile}`);

    await page.goto('/#/lists');
    const allRow = page.locator('[data-list-row="all"] [data-slot="band-count"]');
    await expect(allRow).toHaveText('2');
  });
});

test.describe('present and retrievable in Archive (AC 3, AC 7)', () => {
  test('an archived Task renders through the shared Record component, in the archive-blue band', async ({
    page,
  }) => {
    await page.clock.install({ time: MONDAY });
    await seed(
      page,
      completedDocument([ARCHIVED_COMPLETION, RECENT_COMPLETION]),
    );
    await page.goto('/#/archive');

    await expect(page.locator('[data-slot="archive"] [data-record]')).toHaveCount(1);
    await expect(
      page.locator('[data-slot="archive"] [data-slot="band"]'),
    ).toHaveAttribute('data-tint', 'archive');
    await expect(page.locator('[data-slot="archive"] [data-slot="band-count"]')).toHaveText('1');
    await expect(page.locator('[data-slot="archive"] [data-slot="band"]')).toHaveCSS(
      'background-color',
      await tokenColour(page, '--color-inert-pale'),
    );
  });

  test('a document with no archived Tasks still renders the band at a count of zero (UX-DR22)', async ({
    page,
  }) => {
    await seed(page, taskDocument([fixtureTask(0, { id: 'active', text: 'Still active' })]));
    await page.goto('/#/archive');

    await expect(page.locator('[data-slot="archive"] [data-record]')).toHaveCount(0);
    await expect(page.locator('[data-slot="archive"] [data-slot="band-count"]')).toHaveText('0');
  });
});

test.describe('restore (AC 4)', () => {
  test('unchecking an archived Task’s checkbox clears its completion date and returns it to Today, keeping its punched controls', async ({
    page,
  }) => {
    await page.clock.install({ time: MONDAY });
    await seed(
      page,
      taskDocument([
        {
          id: 'archived-tagged',
          text: 'An archived task with a tag',
          dueDate: null,
          notes: null,
          tags: ['work'],
          priority: 'high',
          summary: null,
          completedAt: ARCHIVED_COMPLETION,
          suggestion: null,
        },
      ]),
    );
    await page.goto('/#/archive');
    await expect(page.locator('[data-slot="archive"] [data-record]')).toHaveCount(1);

    // The punched marks a restored Task must keep (AC 4): its Tag patch and
    // its Priority ladder, neither of which the restore act touches. Scoped
    // to `[data-record]`, not just `[data-slot="archive"]` — the legend this
    // surface also closes with (Story 3.3) renders its own representative
    // ladder and tag-free swatches, which would otherwise double the match.
    await expect(page.locator('[data-record] [data-slot="tag-patch"]')).toContainText('work');
    await expect(page.locator('[data-record] [data-slot="priority-ladder"]')).toHaveAttribute(
      'data-level',
      'high',
    );

    // `.click()`, not `.uncheck()`: unchecking removes the Task from this
    // filtered list at once, and `.uncheck()`'s own post-click verification
    // then waits on a node this surface has already unmounted.
    await page.locator('[data-slot="archive"] [data-slot="complete"]').click();

    // Gone from Archive at once — no reload.
    await expect(page.locator('[data-slot="archive"] [data-record]')).toHaveCount(0);

    // Back on Today, with the same Tag and Priority, and no completion date.
    await page.goto('/#/today');
    await expect(page.locator('[data-record]')).toHaveCount(1);
    await expect(page.locator('[data-record] [data-slot="tag-patch"]')).toContainText('work');
    await expect(page.locator('[data-record] [data-slot="priority-ladder"]')).toHaveAttribute(
      'data-level',
      'high',
    );
    await expect(page.locator('[data-record] [data-slot="checkbox"]')).toHaveAttribute(
      'data-checked',
      'false',
    );
  });
});

test.describe('the accessibility floor on Archive', () => {
  test('reports no axe-core violations with an archived Task present', async ({ page }) => {
    await page.clock.install({ time: MONDAY });
    await seed(page, completedDocument([ARCHIVED_COMPLETION]));
    await page.goto('/#/archive');
    await expect(page.locator('[data-slot="archive"] [data-record]')).toHaveCount(1);
    expect(
      await accessibilityViolations(page),
      'axe-core is evidence, never a conformance claim',
    ).toEqual([]);
    await expectNoHorizontalScroll(page);
  });

  test('reports no axe-core violations on the empty Archive (count of zero)', async ({ page }) => {
    await seed(page, taskDocument([fixtureTask(0, { id: 'active', text: 'Still active' })]));
    await page.goto('/#/archive');
    await expect(page.locator('[data-slot="archive"] [data-record]')).toHaveCount(0);
    expect(
      await accessibilityViolations(page),
      'axe-core is evidence, never a conformance claim',
    ).toEqual([]);
    await expectNoHorizontalScroll(page);
  });
});

test.describe('the Archive destination (AC 3)', () => {
  test('is reachable from the chrome and keeps the current destination marked', async ({
    page,
  }) => {
    await page.goto('/');
    await archiveDestinationLink(page).click();
    await expect(page).toHaveURL(/#\/archive$/);
    await expect(archiveDestinationLink(page)).toHaveAttribute('aria-current', 'page');
  });
});

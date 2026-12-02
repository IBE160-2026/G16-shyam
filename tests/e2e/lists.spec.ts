import { expect, test, type Page } from '@playwright/test';
import { labels } from '../../src/ui/labels';
import {
  accessibilityViolations,
  capture,
  expectNoHorizontalScroll,
  fixtureTask,
  localDaysAgo,
  seed,
  taskDocument,
} from './helpers';

/**
 * The Lists destination, in a real browser (Story 3.2, AC 1–6).
 *
 * `tests/unit/selectors.test.ts` already proves `isUntagged`, `hasTag`,
 * `tagsInUse` and `isActiveHighPriority` against literal Tasks, and
 * `tests/unit/router.test.ts` already proves the `lists`/`list` route kinds
 * round-trip and fall back correctly. This is where the things only a
 * browser can show are proved instead: that a Tag in use actually gets a
 * list on screen and one not in use does not (AC 1, AC 2), that punching a
 * proposal that adds a new Tag makes that Tag's list available with no
 * reload (AC 3), that the index enumerates every list and opening one shows
 * its records (AC 4), that a Tag literally named `all` or `untagged` is
 * routed and rendered distinctly from the two fixed lists of the same name
 * (Boundaries), and that a Tag renders on a record as a named terrain patch
 * rather than as colour alone (AC 6).
 */

/** The Rule Engine's own `school` trigger (FR-7) — proposes `tags: ['school']`. */
const SCHOOL_SENTENCE = 'Submit assignment in IBE160';

/** One list row on the index, found by its own `data-list-row` hook. */
function listRow(page: Page, id: string) {
  return page.locator(`[data-list-row="${id}"]`);
}

/** The destination link in whichever composition is visible at this width. */
function listsDestinationLink(page: Page) {
  return page.locator('a[href="#/lists"]:visible');
}

test.describe('Tag membership on the index (AC 1, AC 2)', () => {
  test('a Tag carried by a non-archived Task gets its own list, with a live count; a Tag no Task carries gets none', async ({
    page,
  }) => {
    await seed(
      page,
      taskDocument([
        fixtureTask(0, { id: 'tagged-a', text: 'Tagged A', tags: ['school'] }),
        fixtureTask(1, { id: 'tagged-b', text: 'Tagged B', tags: ['school'] }),
        fixtureTask(2, { id: 'untagged', text: 'No tags here', tags: [] }),
      ]),
    );
    await page.goto('/#/lists');

    await expect(listRow(page, 'tag:school')).toBeVisible();
    await expect(listRow(page, 'tag:school').locator('[data-slot="band-count"]')).toHaveText('2');
    await expect(listRow(page, 'tag:school').locator('[data-slot="band-label"]')).toHaveText(
      'school',
    );

    // No Task carries `work`, `group` or `personal` — none of the four FR-7
    // Tags not in use gets a list.
    for (const unused of ['tag:work', 'tag:group', 'tag:personal']) {
      await expect(listRow(page, unused)).toHaveCount(0);
    }
  });
});

test.describe('a newly-accepted Tag appears live, with no reload (AC 3)', () => {
  test('punching a proposal that adds a Tag makes that Tag’s list available on the next visit to Lists, no reload', async ({
    page,
  }) => {
    await page.goto('/');
    await capture(page, SCHOOL_SENTENCE);
    await expect(page.locator('[data-record]')).toHaveCount(1);

    // Before the control is punched, the Task carries no Tags yet (FR-1's
    // default), so Lists has no `school` list.
    await listsDestinationLink(page).click();
    await expect(listRow(page, 'tag:school')).toHaveCount(0);

    // Back to Today, through the chrome — never a reload.
    await page.locator('a[href="#/today"]:visible').click();
    const tagsControl = page.locator('[data-slot="course-panel"] [data-control="1"]');
    await tagsControl.locator('[data-slot="punch"]').click();

    // Straight back to Lists, same page, same JS runtime: the new Tag's list
    // is there without the app having reloaded anything.
    await listsDestinationLink(page).click();
    await expect(listRow(page, 'tag:school')).toBeVisible();
    await expect(listRow(page, 'tag:school').locator('[data-slot="band-count"]')).toHaveText('1');
  });
});

test.describe('All tasks and Untagged (AC 4)', () => {
  test('All tasks lists every non-archived Task, completed-but-unarchived included; Untagged lists only the Task with no Tags', async ({
    page,
  }) => {
    await seed(
      page,
      taskDocument([
        fixtureTask(0, { id: 'tagged', text: 'Tagged task', tags: ['work'] }),
        fixtureTask(1, { id: 'bare', text: 'Bare task', tags: [] }),
        fixtureTask(2, {
          id: 'completed',
          text: 'Completed recently',
          tags: ['work'],
          completedAt: localDaysAgo(1),
        }),
      ]),
    );
    await page.goto('/#/lists');

    await expect(listRow(page, 'all').locator('[data-slot="band-count"]')).toHaveText('3');
    await expect(listRow(page, 'all').locator('[data-slot="band-label"]')).toHaveText(
      labels.lists.allTasks,
    );
    await expect(listRow(page, 'untagged').locator('[data-slot="band-count"]')).toHaveText('1');
    await expect(listRow(page, 'untagged').locator('[data-slot="band-label"]')).toHaveText(
      labels.lists.untagged,
    );

    await listRow(page, 'all').click();
    await expect(page.locator('[data-list="all"] [data-record]')).toHaveCount(3);

    await page.goBack();
    await listRow(page, 'untagged').click();
    await expect(page.locator('[data-list="untagged"] [data-record]')).toHaveCount(1);
    await expect(page.locator('[data-list="untagged"] [data-slot="sentence"]')).toHaveText(
      'Bare task',
    );
  });
});

test.describe('the `tag:` collision guard', () => {
  test('a Tag literally named `all` or `untagged` is routed and rendered distinctly from the fixed lists of the same name', async ({
    page,
  }) => {
    await seed(
      page,
      taskDocument([
        fixtureTask(0, { id: 'named-all', text: 'Carries the Tag all', tags: ['all'] }),
        fixtureTask(1, {
          id: 'named-untagged',
          text: 'Carries the Tag untagged',
          tags: ['untagged'],
        }),
      ]),
    );
    await page.goto('/#/lists');

    // Four distinct rows: the two fixed lists, and the two Tag-derived ones.
    await expect(listRow(page, 'all').locator('[data-slot="band-label"]')).toHaveText(
      labels.lists.allTasks,
    );
    await expect(listRow(page, 'tag:all').locator('[data-slot="band-label"]')).toHaveText('all');
    await expect(listRow(page, 'untagged').locator('[data-slot="band-label"]')).toHaveText(
      labels.lists.untagged,
    );
    await expect(listRow(page, 'tag:untagged').locator('[data-slot="band-label"]')).toHaveText(
      'untagged',
    );

    // "All tasks" counts every non-archived Task — both of the two seeded —
    // never conflated with the one Task actually carrying the Tag `all`.
    await expect(listRow(page, 'all').locator('[data-slot="band-count"]')).toHaveText('2');
    await expect(listRow(page, 'tag:all').locator('[data-slot="band-count"]')).toHaveText('1');

    // Opening the Tag-derived one lands on its own, correctly-filtered list.
    await listRow(page, 'tag:all').click();
    await expect(page.locator('[data-list="tag:all"] [data-record]')).toHaveCount(1);
    await expect(page.locator('[data-list="tag:all"] [data-slot="sentence"]')).toHaveText(
      'Carries the Tag all',
    );
  });
});

test.describe('opening a list from the index (AC 4, AC 5)', () => {
  test('navigates to that list’s own hash and renders its band and records', async ({ page }) => {
    await seed(
      page,
      taskDocument([fixtureTask(0, { id: 'tagged', text: 'A tagged task', tags: ['personal'] })]),
    );
    await page.goto('/#/lists');

    await listRow(page, 'tag:personal').click();
    await expect(page).toHaveURL(/#\/lists\/tag%3Apersonal$/);
    await expect(page.locator('[data-list="tag:personal"] [data-slot="band"]')).toBeVisible();
    await expect(
      page.locator('[data-list="tag:personal"] [data-slot="band-label"]'),
    ).toHaveText('personal');
    await expect(page.locator('[data-list="tag:personal"] [data-record]')).toHaveCount(1);
  });
});

test.describe('unknown and malformed list ids fall back to the index (Boundaries)', () => {
  test('an unknown fixed id and a `tag:` id naming a Tag no longer in use both render the index, address bar untouched', async ({
    page,
  }) => {
    await seed(page, taskDocument([fixtureTask(0, { id: 'plain', text: 'Plain task' })]));

    await page.goto('/#/lists/bogus');
    await expect(page.locator('[data-lists="index"]')).toBeVisible();
    await expect(page).toHaveURL(/#\/lists\/bogus$/);

    await page.goto('/#/lists/tag:nonexistent');
    await expect(page.locator('[data-lists="index"]')).toBeVisible();
  });

  test('an undecodable id renders the index rather than throwing', async ({ page }) => {
    const noise: string[] = [];
    page.on('pageerror', (error) => noise.push(error.message));

    await seed(page, taskDocument([fixtureTask(0, { id: 'plain', text: 'Plain task' })]));
    await page.goto('/#/lists/%');

    await expect(page.locator('[data-lists="index"]')).toBeVisible();
    expect(noise).toEqual([]);
  });
});

test.describe('the tag patch names a Task’s Tag(s) (AC 6)', () => {
  test('one Tag renders as a named terrain-patch rectangle, and multiple Tags join into one rectangle', async ({
    page,
  }) => {
    await seed(
      page,
      taskDocument([
        fixtureTask(0, { id: 'one-tag', text: 'Single tag task', tags: ['work'] }),
        fixtureTask(1, {
          id: 'two-tags',
          text: 'Multi tag task',
          tags: ['school', 'group'],
        }),
        fixtureTask(2, { id: 'no-tags', text: 'No tag task', tags: [] }),
      ]),
    );
    await page.goto('/');

    const oneTagPatch = page.locator('[data-record="one-tag"] [data-slot="tag-patch"]');
    await expect(oneTagPatch).toHaveText('work');
    await expect(oneTagPatch).toHaveAttribute('data-tags', '1');
    await expect(oneTagPatch).toHaveCSS(
      'background-color',
      await page.evaluate(() => {
        const raw = getComputedStyle(document.documentElement)
          .getPropertyValue('--color-attention-pale')
          .trim();
        const digits = raw.replace('#', '');
        const hex =
          digits.length === 3 ? [...digits].map((d) => `${d}${d}`).join('') : digits;
        const channel = (at: number) => Number.parseInt(hex.slice(at, at + 2), 16);
        return `rgb(${String(channel(0))}, ${String(channel(2))}, ${String(channel(4))})`;
      }),
    );

    const twoTagsPatch = page.locator('[data-record="two-tags"] [data-slot="tag-patch"]');
    await expect(twoTagsPatch).toHaveText(`school${labels.taskDetail.tagSeparator}group`);
    await expect(twoTagsPatch).toHaveAttribute('data-tags', '2');

    // Unchanged: no Tags still names the absence in plain text, no rectangle.
    const noTagsPatch = page.locator('[data-record="no-tags"] [data-slot="tag-patch"]');
    await expect(noTagsPatch).toHaveText(labels.record.noTag);
    await expect(noTagsPatch).toHaveAttribute('data-tags', '0');
  });

  test('a long Tag, or several Tags, truncates rather than breaking the no-horizontal-scroll invariant at 360 px', async ({
    page,
  }) => {
    await seed(
      page,
      taskDocument([
        fixtureTask(0, {
          id: 'long-tag',
          text: 'Task with a very long tag',
          tags: ['a-tag-name-long-enough-to-overflow-the-dense-row-by-itself'],
        }),
        fixtureTask(1, {
          id: 'many-tags',
          text: 'Task with several tags',
          tags: ['school', 'work', 'personal', 'group'],
        }),
      ]),
    );
    await page.goto('/');

    await expectNoHorizontalScroll(page);

    // The patch is still there, just truncated — not simply hidden.
    await expect(page.locator('[data-record="long-tag"] [data-slot="tag-patch"]')).toBeVisible();
    await expect(page.locator('[data-record="many-tags"] [data-slot="tag-patch"]')).toBeVisible();
  });

  test('a duplicate Tag on one Task shows each distinct Tag name once', async ({ page }) => {
    await seed(
      page,
      taskDocument([
        fixtureTask(0, {
          id: 'dup-tags',
          text: 'Task with a duplicate tag',
          tags: ['school', 'school'],
        }),
      ]),
    );
    await page.goto('/');

    const patch = page.locator('[data-record="dup-tags"] [data-slot="tag-patch"]');
    await expect(patch).toHaveText('school');
  });
});

test.describe('a Tag containing whitespace keeps a valid accessible name (`sentenceId` encoding)', () => {
  test('a Task filed under a Tag with a space in it still resolves a single-token accessible name on its list', async ({
    page,
  }) => {
    await seed(
      page,
      taskDocument([
        fixtureTask(0, { id: 'spaced-tag', text: 'Task under a spaced tag', tags: ['school work'] }),
      ]),
    );
    await page.goto('/#/lists');

    await listRow(page, 'tag:school work').click();
    await expect(page.locator('[data-list="tag:school work"] [data-record]')).toHaveCount(1);

    const overlay = page.locator('[data-list="tag:school work"] [data-slot="open"]');
    const labelledBy = await overlay.getAttribute('aria-labelledby');
    expect(labelledBy).not.toBeNull();
    // Exactly one token — a space in it would split into two, neither of
    // which would resolve to an element, and the overlay would lose its
    // accessible name.
    expect((labelledBy ?? '').split(' ')).toHaveLength(1);
    await expect(overlay).toHaveAccessibleName('Task under a spaced tag');
  });
});

test.describe('the accessibility floor on Lists', () => {
  test('reports no axe-core violations on the index or an opened list', async ({ page }) => {
    await seed(
      page,
      taskDocument([
        fixtureTask(0, { id: 'tagged', text: 'A tagged task', tags: ['school'], priority: 'high' }),
        fixtureTask(1, { id: 'bare', text: 'Bare task' }),
      ]),
    );
    await page.goto('/#/lists');
    await expect(page.locator('[data-lists="index"]')).toBeVisible();
    expect(
      await accessibilityViolations(page),
      'axe-core is evidence, never a conformance claim',
    ).toEqual([]);
    await expectNoHorizontalScroll(page);

    await listRow(page, 'all').click();
    await expect(page.locator('[data-list="all"]')).toBeVisible();
    expect(
      await accessibilityViolations(page),
      'axe-core is evidence, never a conformance claim',
    ).toEqual([]);
    await expectNoHorizontalScroll(page);
  });
});

test.describe('the published legend closes Lists (Story 3.3, AC 1)', () => {
  test('the legend renders on the index and on an opened list, naming every entry', async ({
    page,
  }) => {
    await seed(page, taskDocument([fixtureTask(0, { id: 'bare', text: 'Bare task' })]));
    await page.goto('/#/lists');

    await expect(page.locator('[data-lists="index"]')).toBeVisible();
    await expect(page.locator('[data-slot="legend"]')).toHaveCount(1);
    for (const name of Object.values(labels.legend.entries)) {
      await expect(page.locator('[data-slot="legend"]')).toContainText(name);
    }

    await listRow(page, 'all').click();
    await expect(page.locator('[data-list="all"]')).toBeVisible();
    await expect(page.locator('[data-slot="legend"]')).toHaveCount(1);
  });
});

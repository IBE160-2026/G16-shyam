import { expect, test, type Page } from '@playwright/test';
import { labels } from '../../src/ui/labels';
import { capture, fixtureTask, seed, taskDocument, tokenColour } from './helpers';

/**
 * The three Smart Lists on Today, in a real browser (Story 3.1).
 *
 * `tests/unit/selectors.test.ts` already proves `isDueThisWeek`, `isPastDue`
 * and `isHighPriority` against literal reference dates — this is where the
 * things only a browser can show are proved instead: that each predicate's
 * membership reaches a rendered `Band` and its own `<ul>` (AC 1, AC 3, AC 4),
 * that the band carries the right colour, label and count (AC 6), that a
 * list with no members still renders a band reading `0` (AC 7), that a
 * priority change through a punched or edited control moves a Task into and
 * out of High priority with no reload (AC 5), that "Need Attention" is the
 * only spelling on screen (AC 9), that every band and the remainder render
 * from storage on a cold offline open (AC 10), and that the due pill's year
 * rule holds across all four of its states (AC 11).
 *
 * Most tests here fix the browser's clock (`page.clock.install`) so a
 * seeded `dueDate` lands on a known side of the week boundary without
 * depending on which real-world day the gate happens to run — the same
 * reason `capture.spec.ts`'s own due-date tests do it.
 */

const SENTENCE = 'Submit assignment in IBE160';

/** Monday 2026-11-16, the same reference date `tests/unit/selectors.test.ts` specifies the week against. */
const MONDAY = new Date(2026, 10, 16, 9, 0, 0);

/** One Smart List's `<ul>` of records, found by its own `data-smart-list` hook. */
function smartList(page: Page, name: 'due-this-week' | 'need-attention' | 'high-priority') {
  return page.locator(`[data-smart-list="${name}"]`);
}

function band(page: Page, name: 'due-this-week' | 'need-attention' | 'high-priority') {
  return smartList(page, name).locator('[data-slot="band"]');
}

test.describe('Smart List membership', () => {
  test('Due this week includes the current week’s Sunday and excludes the following Monday (AC 1, AC 2)', async ({
    page,
  }) => {
    await page.clock.install({ time: MONDAY });
    await seed(
      page,
      taskDocument([
        fixtureTask(0, { id: 'in-week', text: 'Due this Sunday', dueDate: '2026-11-22' }),
        fixtureTask(1, { id: 'next-week', text: 'Due next Monday', dueDate: '2026-11-23' }),
      ]),
    );
    await page.goto('/');

    await expect(smartList(page, 'due-this-week').locator('[data-record]')).toHaveCount(1);
    await expect(
      smartList(page, 'due-this-week').locator('[data-slot="sentence"]'),
    ).toHaveText('Due this Sunday');

    // The next-Monday Task is excluded from the window, and still on screen
    // in the unbanded remainder (FR-2's guarantee).
    await expect(page.locator('[data-today="list"] [data-slot="sentence"]')).toHaveText(
      'Due next Monday',
    );
  });

  test('Need Attention includes a past due, not-completed Task (AC 3)', async ({ page }) => {
    await page.clock.install({ time: MONDAY });
    await seed(
      page,
      taskDocument([fixtureTask(0, { id: 'overdue', text: 'Overdue task', dueDate: '2026-11-10' })]),
    );
    await page.goto('/');

    await expect(smartList(page, 'need-attention').locator('[data-record]')).toHaveCount(1);
    await expect(
      smartList(page, 'need-attention').locator('[data-slot="sentence"]'),
    ).toHaveText('Overdue task');
  });

  test('excludes a completed Task and a Task with no due date from either due-window list (AC 4)', async ({
    page,
  }) => {
    await page.clock.install({ time: MONDAY });
    await seed(
      page,
      taskDocument([
        fixtureTask(0, {
          id: 'completed-overdue',
          text: 'Completed overdue task',
          dueDate: '2026-11-10',
          completedAt: '2026-11-15',
        }),
        fixtureTask(1, { id: 'no-date', text: 'No due date task', dueDate: null }),
      ]),
    );
    await page.goto('/');

    await expect(smartList(page, 'due-this-week').locator('[data-record]')).toHaveCount(0);
    await expect(smartList(page, 'need-attention').locator('[data-record]')).toHaveCount(0);

    // Both still rendered — the completed one for the retention window
    // (Story 1.6), the dateless one as the ordinary remainder case.
    await expect(page.locator('[data-today="list"] [data-record]')).toHaveCount(2);
  });

  test('a Task overdue and inside the current week appears in both bands, with attention taking the pill (overlap case)', async ({
    page,
  }) => {
    // Due last Monday, read on Wednesday of the same week (Boundaries'
    // precedence note): past due, and still inside the current week by
    // `startOfWeek`/`endOfWeek`'s own definition.
    await page.clock.install({ time: new Date(2026, 10, 18, 9, 0, 0) }); // Wednesday 2026-11-18
    await seed(
      page,
      taskDocument([
        fixtureTask(0, { id: 'overlap', text: 'Overlap task', dueDate: '2026-11-16' }),
      ]),
    );
    await page.goto('/');

    await expect(smartList(page, 'due-this-week').locator('[data-record]')).toHaveCount(1);
    await expect(smartList(page, 'need-attention').locator('[data-record]')).toHaveCount(1);
    // Never duplicated in the remainder.
    await expect(page.locator('[data-today="list"] [data-record]')).toHaveCount(0);

    // Both pills carry the one ink the Task can show at once: `attention`,
    // the more urgent of the two, never `due-week`.
    const pills = page.locator('[data-slot="due-pill"]');
    await expect(pills).toHaveCount(2);
    const dueAttrs = await pills.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-due')));
    expect(dueAttrs).toEqual(['attention', 'attention']);
    for (const pill of await pills.all()) {
      await expect(pill).toHaveCSS('background-color', await tokenColour(page, '--color-attention'));
    }

    // Two `Record`s for one Task id must never collide on a DOM id: each
    // overlay's `aria-labelledby` has to resolve to its *own* sentence, not
    // whichever one happened to render second.
    const overlays = page.locator('[data-slot="open"]');
    await expect(overlays).toHaveCount(2);
    const labelledByIds = await overlays.evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute('aria-labelledby')),
    );
    expect(new Set(labelledByIds).size).toBe(2);

    const sentenceIds = await page.locator('[data-slot="sentence"]').evaluateAll((nodes) =>
      nodes.map((node) => node.id),
    );
    expect(new Set(sentenceIds).size).toBe(2);
    expect(labelledByIds.sort()).toEqual(sentenceIds.sort());
  });
});

test.describe('High priority, live', () => {
  test('a Task punched to high priority joins the list immediately, with no reload, and leaves it on completion (AC 5)', async ({
    page,
  }) => {
    await page.goto('/');
    // `SENTENCE` matches FR-7's `high` keyword, so the Rule Engine proposes
    // `high` Priority — but a captured Task starts at the FR-1 default,
    // `medium` (Story 1.1): nothing is High priority until the control is
    // acted on.
    await capture(page, SENTENCE);
    await expect(page.locator('[data-record]')).toHaveCount(1);
    await expect(band(page, 'high-priority').locator('[data-slot="band-count"]')).toHaveText('0');
    await expect(smartList(page, 'high-priority').locator('[data-record]')).toHaveCount(0);

    const priorityControl = page.locator('[data-slot="course-panel"] [data-control="2"]');
    await priorityControl.locator('[data-slot="punch"]').click();

    // Joined at once — no reload, no navigation.
    await expect(smartList(page, 'high-priority').locator('[data-record]')).toHaveCount(1);
    await expect(band(page, 'high-priority').locator('[data-slot="band-count"]')).toHaveText('1');

    // Completing it removes it immediately too. `click`, not `check`: the
    // instant this fires, the Task leaves the High priority list and this
    // very element is unmounted — `check` would keep waiting on the
    // now-detached checkbox to report itself checked, which it never will.
    await smartList(page, 'high-priority').locator('[data-slot="complete"]').click();
    await expect(smartList(page, 'high-priority').locator('[data-record]')).toHaveCount(0);
    await expect(band(page, 'high-priority').locator('[data-slot="band-count"]')).toHaveText('0');
  });

  test('editing a control to high priority joins the list the same way', async ({ page }) => {
    await page.goto('/');
    await capture(page, 'Pay rent'); // no FR-7 keyword match: every control proposes nothing, open
    await expect(page.locator('[data-record]')).toHaveCount(1);

    const priorityControl = page.locator('[data-slot="course-panel"] [data-control="2"]');
    await priorityControl.locator('[data-slot="edit"]').click();
    await priorityControl.locator('[data-slot="priority-toggle"][data-value="high"]').click();
    await priorityControl.locator('[data-slot="apply"]').click();

    await expect(smartList(page, 'high-priority').locator('[data-record]')).toHaveCount(1);
    await expect(band(page, 'high-priority').locator('[data-slot="band-count"]')).toHaveText('1');
  });
});

test.describe('band rendering', () => {
  test('each band carries its colour, label, live count and the rule-strong hairline (AC 6)', async ({
    page,
  }) => {
    await page.clock.install({ time: MONDAY });
    await seed(
      page,
      taskDocument([
        fixtureTask(0, { id: 'due-week', text: 'Due this week task', dueDate: '2026-11-20' }),
        fixtureTask(1, { id: 'attention', text: 'Attention task', dueDate: '2026-11-10' }),
        fixtureTask(2, { id: 'high', text: 'High priority task', priority: 'high' }),
      ]),
    );
    await page.goto('/');

    await expect(band(page, 'due-this-week').locator('[data-slot="band-label"]')).toHaveText(
      labels.today.bands.dueThisWeek,
    );
    await expect(band(page, 'due-this-week').locator('[data-slot="band-count"]')).toHaveText('1');
    await expect(band(page, 'due-this-week')).toHaveCSS(
      'background-color',
      await tokenColour(page, '--color-due-week-pale'),
    );
    await expect(band(page, 'due-this-week')).toHaveCSS(
      'border-bottom-color',
      await tokenColour(page, '--color-rule-strong'),
    );
    // The 1.2 px rule is declared (`border-b-[1.2px]`); the browser is free to
    // round a sub-pixel border to the device pixel grid at 1x DPR, so this
    // proves the hairline renders at all rather than pinning the exact
    // reported width.
    await expect(band(page, 'due-this-week')).not.toHaveCSS('border-bottom-width', '0px');
    await expect(band(page, 'due-this-week')).toHaveCSS('border-bottom-style', 'solid');

    await expect(band(page, 'need-attention').locator('[data-slot="band-label"]')).toHaveText(
      labels.today.bands.needAttention,
    );
    await expect(band(page, 'need-attention').locator('[data-slot="band-count"]')).toHaveText('1');
    await expect(band(page, 'need-attention')).toHaveCSS(
      'background-color',
      await tokenColour(page, '--color-attention-pale'),
    );

    // High priority carries no tint — "none for the rest" (DESIGN.md).
    await expect(band(page, 'high-priority').locator('[data-slot="band-label"]')).toHaveText(
      labels.today.bands.highPriority,
    );
    await expect(band(page, 'high-priority').locator('[data-slot="band-count"]')).toHaveText('1');
    for (const token of ['--color-due-week-pale', '--color-attention-pale']) {
      await expect(band(page, 'high-priority'), token).not.toHaveCSS(
        'background-color',
        await tokenColour(page, token),
      );
    }

    // Each Smart List's own `<ul>` is named, same as the remainder's
    // `[data-today="list"]` (`capture.spec.ts`) — a screen-reader user gets a
    // list name for every one of the four lists on Today, not just the last.
    await expect(smartList(page, 'due-this-week').locator('ul')).toHaveAttribute(
      'aria-label',
      labels.today.bands.dueThisWeek,
    );
    await expect(smartList(page, 'need-attention').locator('ul')).toHaveAttribute(
      'aria-label',
      labels.today.bands.needAttention,
    );
    await expect(smartList(page, 'high-priority').locator('ul')).toHaveAttribute(
      'aria-label',
      labels.today.bands.highPriority,
    );
  });

  test('a list with no members still renders its band at a count of zero, never an empty state (AC 7)', async ({
    page,
  }) => {
    await page.goto('/');
    await capture(page, 'Pay rent'); // medium priority, no due date: no Smart List

    for (const name of ['due-this-week', 'need-attention', 'high-priority'] as const) {
      await expect(smartList(page, name).locator('[data-record]')).toHaveCount(0);
      await expect(band(page, name).locator('[data-slot="band-count"]')).toHaveText('0');
    }

    // No empty-state copy anywhere on Today — first run is the product's only
    // one, and this is the populated surface (UX-DR22).
    await expect(page.getByText(labels.firstRun.state)).toHaveCount(0);
  });
});

test.describe('"Need Attention" is the only spelling (AC 9)', () => {
  test('never renders "Needs Attention", on an empty or a populated band', async ({ page }) => {
    await page.clock.install({ time: MONDAY });
    await seed(
      page,
      taskDocument([fixtureTask(0, { id: 'overdue', dueDate: '2026-11-10' })]),
    );
    await page.goto('/');

    await expect(band(page, 'need-attention').locator('[data-slot="band-label"]')).toHaveText(
      'Need Attention',
    );
    expect(await page.content()).not.toContain('Needs Attention');
  });
});

test.describe('due pill year rule (AC 11)', () => {
  test('carries no year for an in-year due date, in all three dated states', async ({ page }) => {
    await page.clock.install({ time: MONDAY });
    await seed(
      page,
      taskDocument([
        // `date`: later than this week, future, same year.
        fixtureTask(0, { id: 'outlined', dueDate: '2026-12-01' }),
        // `due-week`: inside the current week.
        fixtureTask(1, { id: 'due-week', dueDate: '2026-11-20' }),
        // `attention`: past due, not completed.
        fixtureTask(2, { id: 'attention', dueDate: '2026-11-10' }),
      ]),
    );
    await page.goto('/');

    const outlined = page.locator('[data-today="list"] [data-slot="due-pill"]');
    await expect(outlined).toHaveAttribute('data-due', 'date');
    await expect(outlined).toHaveText('TUE 01 DEC');

    const dueWeek = smartList(page, 'due-this-week').locator('[data-slot="due-pill"]');
    await expect(dueWeek).toHaveAttribute('data-due', 'due-week');
    await expect(dueWeek).toHaveText('FRI 20 NOV');

    const attention = smartList(page, 'need-attention').locator('[data-slot="due-pill"]');
    await expect(attention).toHaveAttribute('data-due', 'attention');
    await expect(attention).toHaveText('TUE 10 NOV');
  });

  test('carries the year for a due date outside the current year, in all three dated states', async ({
    page,
  }) => {
    // The current week spans the year boundary: Monday 2026-12-28 through
    // Sunday 2027-01-03.
    await page.clock.install({ time: new Date(2026, 11, 28, 9, 0, 0) });
    await seed(
      page,
      taskDocument([
        // `date`: later than this week, into 2027.
        fixtureTask(0, { id: 'outlined', dueDate: '2027-02-01' }),
        // `due-week`: inside the current week, already 2027.
        fixtureTask(1, { id: 'due-week', dueDate: '2027-01-02' }),
        // `attention`: past due, from the year before last.
        fixtureTask(2, { id: 'attention', dueDate: '2025-12-01' }),
      ]),
    );
    await page.goto('/');

    const outlined = page.locator('[data-today="list"] [data-slot="due-pill"]');
    await expect(outlined).toHaveAttribute('data-due', 'date');
    await expect(outlined).toHaveText('MON 01 FEB 2027');

    const dueWeek = smartList(page, 'due-this-week').locator('[data-slot="due-pill"]');
    await expect(dueWeek).toHaveAttribute('data-due', 'due-week');
    await expect(dueWeek).toHaveText('SAT 02 JAN 2027');

    const attention = smartList(page, 'need-attention').locator('[data-slot="due-pill"]');
    await expect(attention).toHaveAttribute('data-due', 'attention');
    await expect(attention).toHaveText('MON 01 DEC 2025');
  });
});

test.describe('offline cold open (AC 10)', () => {
  /**
   * The worker has to be this page's **active** controller before "offline"
   * means anything — the matrix's "cold offline open" scenario is a *second*
   * visit, after the worker installed (`offline-install.spec.ts`'s own
   * helper, duplicated here rather than exported across spec files).
   */
  async function waitForActiveWorker(page: Page): Promise<void> {
    await page.waitForFunction(async () => {
      if (!('serviceWorker' in navigator)) return false;
      const registration = await navigator.serviceWorker.getRegistration();
      return registration?.active?.state === 'activated';
    });
    await page.waitForTimeout(500);
  }

  test('renders every band and the remainder from storage, with nothing attributable to the missing network', async ({
    page,
    context,
  }) => {
    await page.clock.install({ time: MONDAY });
    await seed(
      page,
      taskDocument([
        fixtureTask(0, { id: 'due-week', text: 'Due week task', dueDate: '2026-11-20' }),
        fixtureTask(1, { id: 'attention', text: 'Attention task', dueDate: '2026-11-10' }),
        fixtureTask(2, { id: 'high', text: 'High task', priority: 'high' }),
        fixtureTask(3, { id: 'bare', text: 'Bare task' }),
      ]),
    );
    await page.goto('/');
    await expect(page.locator('[data-record]')).toHaveCount(4);
    await waitForActiveWorker(page);

    const noise: string[] = [];
    page.on('console', (message) => noise.push(`${message.type()}: ${message.text()}`));
    page.on('pageerror', (error) => noise.push(`pageerror: ${error.message}`));

    await context.setOffline(true);
    await page.reload();

    await expect(smartList(page, 'due-this-week').locator('[data-record]')).toHaveCount(1);
    await expect(smartList(page, 'need-attention').locator('[data-record]')).toHaveCount(1);
    await expect(smartList(page, 'high-priority').locator('[data-record]')).toHaveCount(1);
    await expect(page.locator('[data-today="list"] [data-record]')).toHaveCount(1);
    await expect(page.getByText(labels.firstRun.state)).toHaveCount(0);
    await expect(page.locator('[role="alert"], [role="status"]')).toHaveCount(0);
    expect(noise).toEqual([]);
  });
});

test.describe('the published legend closes Today (Story 3.3, AC 1, AC 2)', () => {
  test('the legend renders once on the populated surface, naming every entry, and never on first run', async ({
    page,
  }) => {
    await seed(page, taskDocument([fixtureTask(0, { id: 'bare', text: 'Bare task' })]));
    await page.goto('/');

    await expect(page.locator('[data-record]')).toHaveCount(1);
    await expect(page.locator('[data-slot="legend"]')).toHaveCount(1);
    for (const name of Object.values(labels.legend.entries)) {
      await expect(page.locator('[data-slot="legend"]')).toContainText(name);
    }
  });

  test('first run shows no legend', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByText(labels.firstRun.state)).toBeVisible();
    await expect(page.locator('[data-slot="legend"]')).toHaveCount(0);
  });
});

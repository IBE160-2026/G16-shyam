import { execFileSync, execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { arraysEqual, makeReport, matchesTags, record } from '../../harness/run';

/**
 * Story 4.2: standing checks for the one command that reports Rule Engine
 * accuracy against the Fixture (FR-20, SM-1).
 *
 * The run itself is the AC: it spawns the real `tsx harness/run.ts` as a
 * child process with no `ANTHROPIC_API_KEY`, which is the only way to prove
 * the command runs with no Key and no network and still prints every line
 * (AC 1-3). Story 4.1's Fixture was hand-verified correct, so this asserts
 * `13/13` on every field with no `Failed:` section — a mismatch here is a
 * harness bug, not a Fixture bug.
 *
 * The static assertions (same `readFileSync` style `ci-checks.test.ts`
 * already uses) are the only way to pin AC 4-6 as standing checks: a run can
 * report `13/13` by accident through a copied implementation, but it cannot
 * accidentally import `../src/core/rule-engine` by name, and it cannot
 * accidentally avoid every spelling of `Date.now()` and `new Date(`.
 */

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

function readHarness(): string {
  return readFileSync(join(ROOT, 'harness', 'run.ts'), 'utf8');
}

describe('harness/run.ts, statically', () => {
  const source = readHarness();

  it('imports proposeSuggestion, parseDateWord and the two selectors from src/core/ directly', () => {
    expect(source).toContain('../src/core/rule-engine');
    expect(source).toContain('../src/core/date-words');
    expect(source).toContain('../src/core/selectors');
  });

  it('never reads the system clock', () => {
    expect(source).not.toContain('Date.now()');
    expect(source).not.toMatch(/new Date\(/);
  });

  // AC 6 / intent-contract boundary: the harness reads the Rule Engine
  // directly and never goes through app/suggestion-service.ts, which is
  // where a Model Engine call could be reached. Prose alone does not catch a
  // regression here, so this pins both the import and the fetch spelling.
  it('never imports the suggestion service or the Model Engine adapter, and never calls fetch', () => {
    // Matched against an actual `from '...'` specifier, not prose — the
    // file's own comments name `app/suggestion-service.ts` in backticks to
    // explain why it is bypassed, which a plain substring check would trip on.
    expect(source).not.toMatch(/from\s+['"][^'"]*app\/suggestion-service['"]/);
    expect(source).not.toMatch(/from\s+['"][^'"]*adapters\/anthropic-engine['"]/);
    expect(source).not.toContain('fetch(');
  });
});

describe('harness comparison logic, directly', () => {
  it('arraysEqual is order-sensitive across multiple elements', () => {
    expect(arraysEqual(['school', 'group'], ['group', 'school'])).toBe(false);
    expect(arraysEqual(['school', 'group'], ['school', 'group'])).toBe(true);
  });

  it('reports a synthetic mismatch as failed, with the right text, instead of always passing', () => {
    const report = makeReport('Tags');

    // A harness bug that always marks entries correct would still pass a
    // test that never exercises a real disagreement — this one does: the
    // Fixture's own tag order, swapped, must not match.
    record(report, matchesTags(['group', 'school'], ['school', 'group']), 'buy milk at the school group');

    expect(report.correct).toBe(0);
    expect(report.failed).toEqual(['buy milk at the school group']);
  });
});

describe('npm run harness', () => {
  it('runs the Rule Engine over the whole Fixture with no API Key, exits 0, and scores 13/13 on every field', () => {
    // `ANTHROPIC_API_KEY` is dropped from the child's environment rather than
    // merely left unset in this process — proof the command needs no Key,
    // not just an accident of this machine's environment.
    const env = { ...process.env };
    delete env.ANTHROPIC_API_KEY;

    const tsxBinary = join(
      ROOT,
      'node_modules',
      '.bin',
      process.platform === 'win32' ? 'tsx.cmd' : 'tsx',
    );

    // No argument carries anything but a literal, repo-relative path, so a
    // single pre-built command string is safe here — it is what avoids the
    // shell:true + argument-array combination Node warns about on Windows,
    // where `tsx.cmd` cannot be run with `execFileSync` directly.
    const output =
      process.platform === 'win32'
        ? execSync(`"${tsxBinary}" harness/run.ts`, { cwd: ROOT, encoding: 'utf8', env })
        : execFileSync(tsxBinary, ['harness/run.ts'], { cwd: ROOT, encoding: 'utf8', env });

    expect(output).toContain('Tags: 13/13 (100.0%)');
    expect(output).toContain('Priority: 13/13 (100.0%)');
    expect(output).toContain('Due date: 13/13 (100.0%)');
    expect(output).toContain('Smart List placement: 13/13 (100.0%)');
    expect(output).toContain('Summary: not scored against the Fixture');
    expect(output).not.toContain('Failed:');
  });
});

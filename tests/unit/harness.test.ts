import { execFileSync, execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

import Anthropic from '@anthropic-ai/sdk';
import { createAnthropicEngine } from '../../src/adapters/anthropic-engine';
import { labels } from '../../src/ui/labels';

import {
  arraysEqual,
  checkFloor,
  FLOORS,
  makeReport,
  matchesTags,
  meetsFloor,
  record,
  runModelEnginePass,
} from '../../harness/run';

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
  // directly for its own pass and never goes through
  // app/suggestion-service.ts. Story 7.1 adds the one permitted import of
  // the Model Engine adapter itself (for the second measurement pass), so
  // only the suggestion-service import and a direct `fetch(` call stay
  // forbidden — the harness must still reach the network only through that
  // one adapter, never on its own.
  it('never imports the suggestion service and never calls fetch directly, but does import the Model Engine adapter (Story 7.1)', () => {
    // Matched against an actual `from '...'` specifier, not prose — the
    // file's own comments name `app/suggestion-service.ts` in backticks to
    // explain why it is bypassed, which a plain substring check would trip on.
    expect(source).not.toMatch(/from\s+['"][^'"]*app\/suggestion-service['"]/);
    expect(source).toMatch(/from\s+['"][^'"]*adapters\/anthropic-engine['"]/);
    expect(source).not.toContain('fetch(');
  });
});

describe('Story 4.4: FLOORS, statically', () => {
  const expectedFields = ['Tags', 'Priority', 'Due date', 'Smart List placement'];

  it('carries exactly one entry per scored field, each with a numeric floor and a justification', () => {
    expect(FLOORS.map((entry) => entry.field)).toEqual(expectedFields);
    for (const entry of FLOORS) {
      expect(typeof entry.floor, entry.field).toBe('number');
      expect(typeof entry.justification, entry.field).toBe('string');
      expect(entry.justification.length, entry.field).toBeGreaterThan(0);
    }
  });

  it('never phrases a justification as a target drawn from research (AC 6) — the baseline is the justification', () => {
    for (const entry of FLOORS) {
      expect(entry.justification.toLowerCase(), entry.field).not.toContain('target');
    }
  });

  it('never gives Summary a floor — it stays separate from the gate (AC 6)', () => {
    expect(FLOORS.map((entry) => entry.field)).not.toContain('Summary');
  });
});

describe('Story 4.4: meetsFloor, directly', () => {
  it('is true when the percentage meets or exceeds the floor', () => {
    expect(meetsFloor(100, 100)).toBe(true);
  });

  it('is false when the percentage drops below the floor (synthetic, since the real Fixture may not be forced below its floor)', () => {
    expect(meetsFloor(92.3, 100)).toBe(false);
  });
});

describe('Story 4.4: checkFloor, directly', () => {
  it('throws when field matches no FLOORS entry, rather than silently no-opping', () => {
    expect(() => checkFloor('Not A Real Field', 0)).toThrow();
  });

  it('prints a Breach: line and sets process.exitCode = 1 when a real field drops below its synthetic floor', () => {
    const priorExitCode = process.exitCode;
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    try {
      checkFloor('Tags', 50);

      expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('Breach:'));
      expect(process.exitCode).toBe(1);
    } finally {
      logSpy.mockRestore();
      process.exitCode = priorExitCode;
    }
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
    // Story 4.4: every field meets its floor today, so no breach line prints
    // and the command still exits 0 — proven by execSync/execFileSync not
    // throwing above, since both reject a non-zero child exit.
    expect(output).not.toContain('Breach:');
  });

  // Story 7.1, FR-21 AC2: with no Key, the Model Engine pass is skipped with a
  // plain message rather than an error, and the Rule Engine pass and exit
  // code above are unaffected by it — proven by the same child run that
  // already dropped `ANTHROPIC_API_KEY` from its environment above.
  it('skips the Model Engine pass with a plain message when ANTHROPIC_API_KEY is absent, never an error', () => {
    const env = { ...process.env };
    delete env.ANTHROPIC_API_KEY;

    const tsxBinary = join(
      ROOT,
      'node_modules',
      '.bin',
      process.platform === 'win32' ? 'tsx.cmd' : 'tsx',
    );

    const output =
      process.platform === 'win32'
        ? execSync(`"${tsxBinary}" harness/run.ts`, { cwd: ROOT, encoding: 'utf8', env })
        : execFileSync(tsxBinary, ['harness/run.ts'], { cwd: ROOT, encoding: 'utf8', env });

    expect(output).toContain(
      `${labels.settings.engineStatus.noKeyConfigured} Skipping the Model Engine measurement pass.`,
    );
    expect(output).not.toContain('Model Engine:');
  });
});

/**
 * Story 7.1: `runModelEnginePass`, with a stubbed `Anthropic` client injected
 * through `createAnthropicEngine`'s own `clientFor` seam (the same pattern
 * `tests/unit/anthropic-engine.test.ts` uses) — never a real client, never a
 * network call, in CI (Boundaries).
 */
describe('runModelEnginePass (Story 7.1)', () => {
  const today = '2026-11-25';
  // One due-date fact per Fixture entry is required; the Fixture itself has
  // 13, so a fact list this short only needs to cover however many entries
  // each stub below actually reaches before the loop ends — a longer array
  // than entries used is harmless, so the full 13 is supplied once and reused.
  const dueDateFacts = Array.from({ length: 13 }, () => ({ actual: null, expected: null }));

  function fakeClient(
    parse: (params: Record<string, unknown>) => Promise<unknown>,
  ): Pick<Anthropic, 'messages'> {
    return { messages: { parse } } as unknown as Pick<Anthropic, 'messages'>;
  }

  it('prints a Model Engine report in the same per-field format as the Rule Engine pass on a successful run', async () => {
    const engine = createAnthropicEngine(() =>
      fakeClient(async () => ({
        stop_reason: 'end_turn',
        // Matches the Fixture's first entry's own expected tags/priority
        // closely enough that this is primarily a format/shape check, not an
        // accuracy claim about a fixed stub.
        parsed_output: { tags: [], priority: 'medium', summary: 'x' },
      })),
    );

    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    let printed: string[] = [];
    try {
      await runModelEnginePass(engine, 'sk-fake', today, dueDateFacts);
      // Captured before `mockRestore()`, which clears `.mock.calls` as part of
      // its own reset (it behaves like `mockReset` + restoring the original
      // implementation) — reading history after it would always see `[]`.
      printed = logSpy.mock.calls.map((call) => String(call[0]));
    } finally {
      logSpy.mockRestore();
    }

    expect(printed).toContain('Model Engine:');
    expect(printed.some((line) => /^Tags: \d+\/13 \(\d+\.\d%\)$/.test(line))).toBe(true);
    expect(printed.some((line) => /^Priority: \d+\/13 \(\d+\.\d%\)$/.test(line))).toBe(true);
    expect(printed.some((line) => /^Due date: \d+\/13 \(\d+\.\d%\)$/.test(line))).toBe(true);
    expect(printed.some((line) => /^Smart List placement: \d+\/13 \(\d+\.\d%\)$/.test(line))).toBe(true);
  });

  it('never reaches a real network call — the stub is the only thing invoked', async () => {
    let calls = 0;
    const engine = createAnthropicEngine(() =>
      fakeClient(async () => {
        calls += 1;
        return { stop_reason: 'end_turn', parsed_output: { tags: [], priority: 'medium', summary: 'x' } };
      }),
    );

    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      await runModelEnginePass(engine, 'sk-fake', today, dueDateFacts);
    } finally {
      logSpy.mockRestore();
    }

    expect(calls).toBe(13);
  });

  it('a transient failure (engine.propose throws) is recorded as a miss for Tags and Priority, never thrown out of the pass', async () => {
    const engine = createAnthropicEngine(() =>
      fakeClient(async () => {
        throw new Error('network down');
      }),
    );

    const priorExitCode = process.exitCode;
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    let printed: string[] = [];
    try {
      await expect(runModelEnginePass(engine, 'sk-fake', today, dueDateFacts)).resolves.toBeUndefined();
      printed = logSpy.mock.calls.map((call) => String(call[0]));

      // A 0/13 score on Tags and Priority would trip a floor if
      // runModelEnginePass ever called checkFloor — it must not (Story 7.1
      // Boundaries: the Model Engine pass is never floor-gated).
      expect(process.exitCode).toBe(priorExitCode);
      expect(printed.some((line) => line.startsWith('Breach:'))).toBe(false);
    } finally {
      logSpy.mockRestore();
      process.exitCode = priorExitCode;
    }

    expect(printed).toContain('Tags: 0/13 (0.0%)');
    expect(printed).toContain('Priority: 0/13 (0.0%)');
  });

  it('a persistent failure (AuthenticationError) is recorded as a miss for Tags and Priority, never thrown out of the pass', async () => {
    const engine = createAnthropicEngine(() =>
      fakeClient(async () => {
        throw new Anthropic.AuthenticationError(401, { error: { message: 'invalid x-api-key' } }, undefined, new Headers());
      }),
    );

    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    let printed: string[] = [];
    try {
      await expect(runModelEnginePass(engine, 'sk-fake', today, dueDateFacts)).resolves.toBeUndefined();
      printed = logSpy.mock.calls.map((call) => String(call[0]));
    } finally {
      logSpy.mockRestore();
    }

    expect(printed).toContain('Tags: 0/13 (0.0%)');
    expect(printed).toContain('Priority: 0/13 (0.0%)');
  });

  it('skips with a plain no-key message and prints no report when apiKey is undefined', async () => {
    const engine = createAnthropicEngine(() => fakeClient(async () => ({ stop_reason: 'end_turn', parsed_output: null })));

    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    let printed: string[] = [];
    try {
      await runModelEnginePass(engine, undefined, today, dueDateFacts);
      printed = logSpy.mock.calls.map((call) => String(call[0]));
    } finally {
      logSpy.mockRestore();
    }

    expect(printed).toContain(
      `${labels.settings.engineStatus.noKeyConfigured} Skipping the Model Engine measurement pass.`,
    );
    expect(printed).not.toContain('Model Engine:');
  });
});

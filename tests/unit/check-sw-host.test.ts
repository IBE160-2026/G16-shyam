import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * `scripts/check-sw-host.mjs`, as a standing check (Story 1.8, AD-11).
 *
 * Same synthetic-temp-dir pattern as `tests/unit/ci-checks.test.ts`'s coverage
 * of `check-bundle-key.mjs` and `check-hex.mjs`: a scanner nobody tests is a
 * scanner that silently stops reporting, which is the exact failure mode
 * AD-19 exists to prevent one level up. This is a separate file rather than a
 * new `describe` in `ci-checks.test.ts` because the scanner it covers ships in
 * this story, not Story 1.1's.
 */

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

/** Runs the scanner and reports what a CI job would see. */
function runScanner(argument: string): { status: number; output: string } {
  try {
    const output = execFileSync(
      process.execPath,
      [join(ROOT, 'scripts', 'check-sw-host.mjs'), argument],
      { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    );
    return { status: 0, output };
  } catch (error) {
    const failure = error as { status?: number; stdout?: string; stderr?: string };
    return {
      status: failure.status ?? -1,
      output: `${failure.stdout ?? ''}${failure.stderr ?? ''}`,
    };
  }
}

describe('scripts/check-sw-host.mjs', () => {
  it('fails rather than passing when the directory does not exist', () => {
    const result = runScanner(join(tmpdir(), 'no-such-dist-directory'));
    // A check that scanned nothing has proved nothing.
    expect(result.status).not.toBe(0);
  });

  it('fails rather than passing when the directory exists but has no sw.js', () => {
    const directory = mkdtempSync(join(tmpdir(), 'check-sw-host-empty-'));
    try {
      writeFileSync(join(directory, 'index.html'), '<!doctype html>');
      const result = runScanner(directory);
      expect(result.status).not.toBe(0);
      expect(result.output).toContain('no "sw.js" found');
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('passes a worker that never names the Anthropic host', () => {
    const directory = mkdtempSync(join(tmpdir(), 'check-sw-host-clean-'));
    try {
      writeFileSync(
        join(directory, 'sw.js'),
        "self.addEventListener('fetch', () => {});\n",
      );
      const result = runScanner(directory);
      expect(result.status, result.output).toBe(0);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('fails on the Anthropic host, naming the file and line', () => {
    const directory = mkdtempSync(join(tmpdir(), 'check-sw-host-hit-'));
    try {
      writeFileSync(
        join(directory, 'sw.js'),
        ["self.origin;", 'const host = "api.anthropic.com";', ''].join('\n'),
      );
      const result = runScanner(directory);

      expect(result.status).not.toBe(0);
      expect(result.output).toContain('sw.js:2');
      expect(result.output).toContain('1 time');
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('finds the worker at any depth under the given root', () => {
    const directory = mkdtempSync(join(tmpdir(), 'check-sw-host-nested-'));
    try {
      mkdirSync(join(directory, 'assets'), { recursive: true });
      writeFileSync(
        join(directory, 'assets', 'sw.js'),
        'const host = "api.anthropic.com";\n',
      );
      const result = runScanner(directory);

      expect(result.status).not.toBe(0);
      expect(result.output).toContain('assets/sw.js:1');
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('pluralises every hit across every worker file found', () => {
    const directory = mkdtempSync(join(tmpdir(), 'check-sw-host-plural-'));
    try {
      writeFileSync(
        join(directory, 'sw.js'),
        ['const a = "api.anthropic.com";', 'const b = "api.anthropic.com";', ''].join('\n'),
      );
      const result = runScanner(directory);

      expect(result.status).not.toBe(0);
      expect(result.output).toContain('2 times');
      expect(result.output).toContain('sw.js:1');
      expect(result.output).toContain('sw.js:2');
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

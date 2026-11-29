// The sixth line of CI's gate: the generated service worker must never name
// the Anthropic host (AD-11, AC 3).
//
// `generateSW` builds the worker from whatever `workbox.globPatterns` and the
// absence of `runtimeCaching` leave it with. The absence is what is supposed
// to keep it off `api.anthropic.com` — this is what actually checks that, by
// looking at what was built rather than trusting the configuration that
// produced it. Modeled on scripts/check-bundle-key.mjs: the host is not a
// secret, so unlike that scanner this one prints every hit in full.
//
// Usage: node scripts/check-sw-host.mjs [dist]

import { readdirSync, readFileSync, statSync } from 'node:fs';

const HOST = 'api.anthropic.com';
const WORKER_FILENAME = 'sw.js';

function* walk(directory, prefix) {
  for (const entry of readdirSync(directory).sort()) {
    const absolute = `${directory}/${entry}`;
    const relative = prefix === '' ? entry : `${prefix}/${entry}`;
    if (statSync(absolute).isDirectory()) {
      yield* walk(absolute, relative);
    } else {
      yield { absolute, relative };
    }
  }
}

const target = (process.argv[2] ?? 'dist').replace(/[\\/]+$/, '');

// A missing directory is a failure, not a pass — the same reasoning
// check-bundle-key.mjs uses: a check that scanned nothing has proved nothing.
let stats;
try {
  stats = statSync(target);
} catch {
  console.error(
    `check-sw-host: no such directory "${target}". Run \`npm run build\` first — a check that scanned nothing has proved nothing.`,
  );
  process.exit(1);
}
if (!stats.isDirectory()) {
  console.error(`check-sw-host: "${target}" is not a directory.`);
  process.exit(1);
}

const workers = [];
for (const file of walk(target, '')) {
  if (file.relative === WORKER_FILENAME || file.relative.endsWith(`/${WORKER_FILENAME}`)) {
    workers.push(file);
  }
}

// No worker found is the same failure as a missing dist: `generateSW` did not
// run, which a green scan must not be able to claim credit for.
if (workers.length === 0) {
  console.error(
    `check-sw-host: no "${WORKER_FILENAME}" found under "${target}". Run \`npm run build\` first — a check that scanned nothing has proved nothing.`,
  );
  process.exit(1);
}

const findings = [];
for (const worker of workers) {
  const lines = readFileSync(worker.absolute, 'utf8').split(/\r?\n/);
  lines.forEach((line, index) => {
    if (line.toLowerCase().includes(HOST)) {
      findings.push({ file: worker.relative, line: index + 1 });
    }
  });
}

if (findings.length > 0) {
  console.error(
    `check-sw-host: "${HOST}" appears ${findings.length} time${findings.length === 1 ? '' : 's'} in the generated worker.`,
  );
  for (const finding of findings) {
    console.error(`  ${finding.file}:${finding.line}`);
  }
  console.error(
    '\nThe worker must never intercept or cache api.anthropic.com (AD-11) — check for a runtimeCaching rule.',
  );
  process.exit(1);
}

console.log(
  `check-sw-host: "${HOST}" does not appear in ${String(workers.length)} worker file${workers.length === 1 ? '' : 's'} under "${target}".`,
);

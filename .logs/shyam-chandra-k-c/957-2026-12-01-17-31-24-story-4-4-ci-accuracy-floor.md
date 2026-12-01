# Story 4.4: CI fails below the committed floor

## 2026-12-01 kl. 17:31 — Shyam Chandra K C

### Oppgave
Implementer `.docs/implementation-artifacts/spec-4-4-ci-fails-below-the-committed-floor.md`
fullt ut: Story 4.2s harness rapporterer accuracy men feiler aldri, og CI kjører aldri harnessen.
Gjør Story 4.2s første kjøring (13/13 på alle fire felt) til en committet baseline-som-gulv i
`harness/run.ts`, legg til en ren `meetsFloor`-sjekk som gir ikke-null exit-kode ved brudd, og la
CI kjøre `npm run harness` som et nytt steg, uten nøkkel og uten nettverk.

### Plan
- `harness/run.ts`: la `printReport` returnere prosenten, legg til `FLOORS`-tabellen (ett
  oppføring per felt: Tags/Priority/Due date/Smart List placement, alle `floor: 100`, med
  begrunnelse knyttet til faktisk 13/13-resultat og feltets deterministiske natur — ikke et
  forsknings-mål), eksporter `meetsFloor(percent, floor)`, og en `checkFloor` som printer en
  `Breach:`-linje og setter `process.exitCode = 1` ved brudd.
- `.github/workflows/ci.yml`: legg til steget `Check 3b — Rule Engine accuracy floor (FR-20,
  SM-1)` (`npm run harness`) rett etter `Check 3 — unit tests` og før `Build`; oppdater
  toppkommentarens "five" til "six"; fjern den nå innløste Epic-4-fremover-referansen på slutten
  av fila. Steg 1–5 beholder navn og nummer uendret, som spec krever.
- `tests/unit/harness.test.ts`: nye `describe`-blokker for `FLOORS` (statisk sjekk: ett
  oppføring per felt, ingen "target"-ord i begrunnelsen, Summary har ingen floor) og for
  `meetsFloor` (syntetisk passerende og syntetisk feilende prosent), pluss en ekstra
  `expect(output).not.toContain('Breach:')` i den eksisterende ekte-kjøring-testen.
- `fixture/tasks.json`, `tests/unit/fixture.test.ts`, `tests/unit/fixture-placement.test.ts` og
  `src/core/` ble ikke rørt, som Boundaries krever.

### Resultat
Endrede filer (ikke committet av denne skillen — kun loggfila committes):
- `harness/run.ts` — `FLOORS`, `meetsFloor`, `checkFloor`, `printReport` returnerer prosent.
- `.github/workflows/ci.yml` — nytt steg `Check 3b`, toppkommentar oppdatert til "six", gammel
  Epic-4-referanse fjernet.
- `tests/unit/harness.test.ts` — nye tester for `FLOORS` og `meetsFloor`, pluss en
  `Breach:`-sjekk på den ekte kjøringen.

Verifisert:
- `npm run typecheck` — ingen feil.
- `npx vitest run tests/unit/harness.test.ts` — 11 tester, alle grønne.
- `npm run harness` — uendret output (alle fire felt 100%), exit code 0.
- `npm run lint` — ingen nye feil.
- `npm test` — 20 testfiler, 444 tester, alle grønne.
- Manuell lesing av `.github/workflows/ci.yml` — nytt steg ligger etter unit-tester, før build,
  refererer ingen secret, ingen nettverk utover hva `npm ci` allerede gjør.

### Åpne punkter
Ingen.

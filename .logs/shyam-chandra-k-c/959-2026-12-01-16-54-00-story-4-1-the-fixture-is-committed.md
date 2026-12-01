# Story 4.1: The Fixture is committed

## 2026-12-01 kl. 16:54 — Shyam Chandra K C

### Oppgave
Implementer Story 4.1 etter `spec-4-1-the-fixture-is-committed.md`
(`.docs/implementation-artifacts/`): commit `fixture/tasks.json` — en fast referansedato
(`2026-11-16`, en mandag) og 10–15 håndskrevne oppføringer, hver med forventet Tags, Priority,
parset forfallsdato og Smart List-plassering — samt en unit-test som garanterer filens form,
størrelse og påkrevd dekning (SM-C2 anti-drift). Specen er eneste sannhetskilde; `core/rule-engine.ts`,
`core/date-words.ts`, `core/selectors.ts` skal ikke endres.

### Plan
- Les specen fullt ut, pluss hele context-settet den peker til: `core/rule-engine.ts` (TAG_KEYWORDS,
  HIGH_KEYWORDS, LOW_KEYWORDS), `core/date-words.ts` (DATE_WORDS, WEEKDAYS, `resolve()`),
  `core/selectors.ts` (`startOfWeek`/`endOfWeek`, `isDueThisWeek`, `isActiveHighPriority`),
  `core/suggestion.ts` (Tag/TAGS), `core/task.ts` (Priority), `core/tokenize.ts`
  (`findFirstPhrase`s whole-word, case-insensitive match), og eksisterende testers stil
  (`tests/unit/rule-engine.test.ts`, `selectors.test.ts`).
- Design 13 oppføringer i hånden mot de tre tabellene: today, tomorrow, hver ukedag mandag–fredag,
  next week, ingen nøkkelordtreff, uforstått frase («end of month»), forkortet ukedag («fri»),
  navngitt lørdag, og to gjenkjente datoord der det første vinner.
- Skriv `tests/unit/fixture.test.ts`: form (10–15 oppføringer, alle fire felt populert med gyldige
  verdier), referansedato, dekningssjekk per nødvendig form, `need-attention` aldri i noen
  `placement`, og de to navngitte oppføringene (IBE160/Friday og den separate Monday-oppføringen).

### Resultat
- Opprettet `fixture/tasks.json` (prosjektrot, utenfor `src/` og `tests/`, AD-12): `referenceDate:
  "2026-11-16"` og 13 oppføringer som dekker alle påkrevde former.
- Opprettet `tests/unit/fixture.test.ts`: 11 asserts for form/størrelse/dekning/de to navngitte
  oppføringene; rører aldri regelmotoren eller selektorene selv (Story 4.2s harness er ikke
  implementert her, iht. specens Never-liste).
- **Verifisert hver oppføring mot faktisk kode før commit**, ikke bare i hånden: et engangsskript
  (kjørt med `npx tsx`, slettet etter bruk, aldri committet) kalte `parseDateWord`,
  `proposeSuggestion`, `isDueThisWeek` og `isActiveHighPriority` direkte fra `src/core/` på alle 13
  oppføringer og sammenlignet mot de forventede verdiene i fixturen — alle 13 stemte (`All entries
  verified.`). Dette er en ekstra trygghet utover det specen ba om, ikke en implementert harness.
- `npm run typecheck`: ingen feil. `npm run lint`: ingen nye feil (eslint + check-hex, begge grønne).
- `npm test` (hele suiten): **420 av 420 tester grønne** (opp fra 409 før denne økten), inkludert de
  11 nye i `fixture.test.ts`.
- Ingen av `core/rule-engine.ts`, `core/date-words.ts`, `core/selectors.ts` er rørt.
- Ikke committet selve arbeidet (fixture + test) — kun denne loggen og `issues.md` committes av
  skillen, iht. prosjektets regel om at commit kun skjer når brukeren ber om det.

### Åpne punkter
- Story 4.2 (harness/run.ts, accuracy-rapportering mot denne fixturen) er neste i Epic 4 — ikke
  startet.
- Ingen kjente mangler i selve Story 4.1-leveransen.

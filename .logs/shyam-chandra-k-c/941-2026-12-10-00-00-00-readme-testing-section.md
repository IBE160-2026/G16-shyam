# README testing-seksjon

## 2026-12-10 kl. 00:00 — Shyam Chandra K C

### Oppgave
Brukeren ba om å oppdatere README.md (kun denne fila): legge til instruksjoner for å kjøre
enhetstester og end-to-end-tester (inkl. nødvendig oppsett og build), instruksjoner for lint og
typecheck, og en kort trinnvis guide for å teste offline-funksjonalitet. Ingen annen fil, ingen
applikasjonskode, tester, dependencies eller konfig skulle endres; ingen commit/push i første
omgang.

### Plan
- Les README.md og package.json for å finne de faktiske scriptene (`npm test`, `npm run test:e2e`,
  `npm run typecheck`, `npm run lint`).
- Les `playwright.config.ts` for å bekrefte at e2e kjører mot bygget `dist/` via `vite preview`
  (ikke dev-serveren), og at Playwright selv starter/stopper serverne.
- Les `.github/workflows/ci.yml` for å bekrefte rekkefølgen CI faktisk bruker (install →
  typecheck → lint → unit → harness → build → playwright install → e2e).
- Sjekk `vite.config.ts` for PWA-oppsettet (`vite-plugin-pwa`, `registerType: 'autoUpdate'`) for å
  skrive en korrekt offline-testguide (service worker genereres kun ved build, ikke `npm run dev`).
- Sett inn en ny `## Testing`-seksjon i README.md mellom "Run" og "User guide", med fire
  underseksjoner: Unit tests, End-to-end tests, Lint and typecheck, Testing offline functionality.

### Resultat
- Lagt til `## Testing`-seksjon i `README.md` (78 linjer), ingen annen fil rørt. All eksisterende
  README-tekst bevart uendret.
- Deretter ba brukeren om commit og push: commitet som `ae91adb`
  ("docs: add testing instructions (unit, e2e, lint/typecheck, offline)") og pushet til
  `origin/main` (`64bcf5c..ae91adb`).

### Åpne punkter
Ingen.

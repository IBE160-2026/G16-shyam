# Story 5.3: README carries the architecture section

## 2026-12-01 kl. 18:23 — Shyam Chandra K C

### Oppgave
Implementer `.docs/implementation-artifacts/spec-5-3-the-readme-carries-the-architecture-section.md`:
den arkitekturoppsummeringen en grader trenger bodde kun i en planleggingsmappe-fil
(`README-ARCHITECTURE-SECTION.md`) som ingen leser README-en ville åpne. Specen ba om å lime
innholdet inn i `README.md`, med de tre mekaniske endringene fila selv navngir i sin egen
`on_paste`-frontmatter.

### Plan
- Les specen fullt, pluss `README.md`, `README-ARCHITECTURE-SECTION.md` og
  `issues.md:57` (de tre context-filene Code Map navngir).
- Lim kildefilas brødtekst (etter frontmatter) inn i `README.md` rett etter "AI decision"-
  seksjonen (Story 5.2s siste seksjon), med nøyaktig tre endringer:
  1. Frontmatter-blokken (de to `---`-linjene og alt mellom) droppet.
  2. Hver overskrift dempet ett nivå, kaskadert over hele brødteksten (H1→H2, H2→H3, H3→H4),
     slik at kildas opprinnelige `# Architecture` blir selve `## Architecture`-overskriften
     README-en trenger, og alle dens underoverskrifter flytter med.
  3. Lenka `./ARCHITECTURE-SPINE.md` repekt til
     `.docs/planning-artifacts/architecture/architecture-To-Do-List-2026-11-18/ARCHITECTURE-SPINE.md`.
- Ikke rør kildefila, ikke rør Story 5.1/5.2s eksisterende seksjoner, ikke legg til en fjerde
  endring (f.eks. ikke fjern den tematiske overlappen med "AI decision").
- Marker `issues.md:57` løst.

### Resultat
- `README.md`: ny `## Architecture`-seksjon lagt til etter "AI decision" (linje 126-304).
  Overskriftsutfallet: `## Architecture` → ni `##`-overskrifter i kilden ble `###`, fire
  `###`-overskrifter ble `####`. Lenken til spinen peker nå til
  `.docs/planning-artifacts/architecture/architecture-To-Do-List-2026-11-18/ARCHITECTURE-SPINE.md`,
  bekreftet at fila faktisk ligger der. Verifisert med `Grep` av `^#{1,4} ` at utfallet er: ett H1
  i hele dokumentet (`# To-Do-List`), `## Architecture` som en søster-seksjon til `## AI decision`,
  og alle underoverskrifter korrekt nestet H3/H4 under den.
- Kildefila `README-ARCHITECTURE-SECTION.md` og `ARCHITECTURE-SPINE.md` ikke endret (read-only
  per spec).
- `.logs/shyam-chandra-k-c/issues.md:57` markert `[x]` med løsningsnotat.
- Ingen kjørbar verifikasjon finnes for denne storyen (specens egen "Verification"-seksjon sier
  "None — this story adds prose only"); verifikasjonen var manuell lesing av det ferdige
  `README.md` og `Grep` av overskriftsutfallet.

### Åpne punkter
- Overskriften "Two engines, one interface" forekommer verbatim i både "AI decision" (linje 64)
  og den nye "Architecture"-seksjonen (linje 147, dempet fra kildas `## Two engines, one
  interface`). Specens Never-klausul sier eksplisitt at "no duplicated section" (AC 3) betyr "no
  heading/section duplicated verbatim" i betydningen hele seksjonen (overskrift + innhold) kopiert,
  ikke at to seksjoner med forskjellig formål (produktbegrunnelse vs. ingeniørform) som dekker
  samme tema og får samme overskriftstekst er forbudt. Innholdet under de to overskriftene er
  forskjellig (produktbegrunnelse vs. ports-and-adapters-formen), så dette tolkes som innenfor
  specens egen pre-besvarte lesning — ikke et gap, men ført her for synlighet hvis en fremtidig
  reviewer leser AC 3 strengere.

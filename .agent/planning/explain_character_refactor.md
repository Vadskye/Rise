# Explain Character Refactor Plan

Companion reference: [explain_character_refactor_reference.md](./explain_character_refactor_reference.md)

## §0 Baseline, Session Protocol & Execution Plan

- **Baseline `HEAD`:** `0533441da` (clean working tree)
- **Baseline Gate (verified):** `Set-Location typescript; npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` → PASS (`eol` 573 LF files, `feats-lock` OK, `typecheck` 0 errors, `lint` 0 errors/0 warnings).
- **Stop-and-Flag Rules:**
  - Stop and report if `HEAD` or any `§2` contract type diverges unexpectedly from `build_loader.ts` or `combat_scenario.ts`.
  - Do not edit `typescript/src/builds/build_loader.ts`, `typescript/src/combat/combat_scenario.ts`, or `typescript/src/scripts/explain_monster.ts`.
- **Checkbox Tracking:** Use `npm.cmd run plan:check -- [--section <heading>] .agent/planning/explain_character_refactor.md [match-substring...]` from `typescript/` to flip checkboxes deterministically.
- **Session Hygiene:** Do not re-read `*_reference.md` or unrelated skills during inline execution. Run `npx.cmd prettier --write` on touched files before targeted tests.

### Execution Plan (`Coordinator` vs. `Worker`)

Follow the **Mode** column strictly when invoked with `"Implement .agent/planning/explain_character_refactor.md"`:

- **`inline`:** Execute directly in this session; run the listed gate before advancing.

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1 | `inline` | — | — | `inherit` | prettier + typecheck |
| 2 | Step 2 | `inline` | Wave 1 | — | `inherit` | prettier + typecheck + negative `rg` |
| 3 | Step 3 | `inline` | Wave 2 | — | `inherit` | prettier + vitest + CLI smoke + full verify |

---

## §1 Goal, Non-Goals & High-Level Design

### Goal
Unify stock-character and build-file character reporting in `explain_character.ts` around a single `CombatantSnapshot` path, eliminate the `"snapshot"` naming collision between `CombatantSnapshot` and `CharacterBuildSpec.sheetSnapshot`, align verbosity/header rules, and split pure `string[]`-returning formatters into `explain_character_formatters.ts`.

### Acceptance Criteria
1. Both stock characters and build-file characters render `CombatantSnapshot` actions, ranked Action AI EV preview, and Weapons & Strikes through the exact same formatter functions.
2. `explainCreatureAttacks(creature)` runs only when `--legacy-attacks` (or `options.legacyAttacks: true`) is passed.
3. Zero ambiguous `"snapshot"` identifiers remain in `explain_character_formatters.ts` or `explain_character.ts` for `CombatantSnapshot` values (use `combatant`), while Roll20 parity JSON helpers explicitly use `sheetSnapshot` / `SheetSnapshot`.
4. `Monster`, `Elite`, and `Monster Type` are hidden when falsy for both stock and build characters; `Repeating Modifier Rows Registered On Sheet` is gated behind `--verbose` for both.
5. `explain_character_formatters.ts` exports pure `string[]`-returning helpers with zero `console.log`, file I/O, or `process.exit`.
6. CLI passes `--verbose` and `--legacy-attacks` through for stock characters (and `--legacy-attacks` for build characters as well).
7. `explain_character.test.ts` covers the renamed formatters, unified stock-vs-build report lines, and legacy-action summary check; both stock and build CLI smoke commands exit `0`.

### Non-Goals
- Changing `build_loader.ts` or how `LoadedBuild.snapshot` is constructed.
- Changing `explain_monster.ts` or `buildSnapshotForCreature`.
- Adding backward-compatibility re-export aliases (`explain_character.test.ts` is the sole importer in `typescript/src/`).

### Why
`explain_character.ts` (1,037 lines) currently conflates two unrelated concepts under the word `"snapshot"`: the compiled runtime `CombatantSnapshot` (`loaded.snapshot`) and the optional parity-only Roll20 JSON (`spec.sheetSnapshot`). Because stock characters never receive a `CombatantSnapshot`, they silently take a completely different rendering path (`explainCreatureAttacks`), omit the AI preview and Weapons & Strikes sections, always print falsy monster flags, and ignore `--verbose`.

### Risks & Reversibility
- **Low risk, fully reversible:** Self-contained refactor in `typescript/src/scripts/`. No game-mechanics math changes, no generated LaTeX changes, no external callers outside `explain_character.test.ts`.

---

## §2 Concrete Contracts

### §2.1 Shared Context & Options Types (`explain_character_formatters.ts`)

```ts
export interface BuildExplainContext {
  readonly spec: CharacterBuildSpec;
  readonly diagnostics: readonly BuildDiagnostic[];
  readonly parityDiffs: readonly ParityDiffEntry[];
  readonly combatant?: CombatantSnapshot;
  readonly augmentMetadata?: readonly AugmentRuntimeMetadata[];
  readonly compiled?: CompiledBuildIR;
  readonly combatState?: BuildCombatState;
}

export interface ExplainCharacterOptions {
  readonly label?: string;
  readonly combatant?: CombatantSnapshot;
  readonly buildContext?: BuildExplainContext;
  readonly verbose?: boolean;
  readonly legacyAttacks?: boolean;
}
```

Invariant: `combatant` is the runtime `CombatantSnapshot` (for both stock characters and build files); `spec.sheetSnapshot` is strictly the optional Roll20 character-sheet JSON used only for parity inspection.

### §2.2 Pure Formatter Exports (`explain_character_formatters.ts`)

All exported helpers are module-scope pure functions returning `string[]` (or `string` for `formatSigned`) with zero `console.log` calls:

- `formatSigned(value: number): string`
- `formatBuildMetadataLines(spec: CharacterBuildSpec): string[]`
- `formatCombatantActions(combatant: CombatantSnapshot, augmentMetadata?: readonly AugmentRuntimeMetadata[]): string[]`
- `formatActionAiPreviewLines(combatant: CombatantSnapshot): string[]`
- `formatCombatantWeaponsLines(combatant: CombatantSnapshot): string[]`
- `formatBuildDiagnosticsLines(diagnostics: readonly BuildDiagnostic[], hideParityMismatches?: boolean, verbose?: boolean): string[]`
- `formatSheetSnapshotModifiersLines(spec: CharacterBuildSpec): string[]`
- `formatSheetSnapshotAbilitiesLines(spec: CharacterBuildSpec): string[]`
- `formatParityDiffLines(creature: Creature, spec: CharacterBuildSpec, parityDiffs: readonly ParityDiffEntry[]): string[]`
- `formatCompilerSummaryLines(ctx: BuildExplainContext, verbose?: boolean): string[]`
- `formatRepeatingModifierRowsLines(creature: Creature, compactEmptyRows: boolean): string[]`
- `formatCharacterReportLines(creature: Creature, combatant: CombatantSnapshot, options?: ExplainCharacterOptions): string[]`

### §2.3 Orchestration & CLI (`explain_character.ts`)

- `explainCharacter(creature: Creature, options?: ExplainCharacterOptions): void`
  - Resolves `const combatant = options.combatant ?? options.buildContext?.combatant ?? buildSnapshotForCreature(creature, 'Party');`
  - Prints every line returned by `formatCharacterReportLines(creature, combatant, options)`.
  - If `options.legacyAttacks` is `true`, prints `\n--- Legacy Creature Attack Breakdown ---` and calls `explainCreatureAttacks(creature)`.
- `explainBuildFile(buildPath: string, options?: { combatState?: BuildCombatState; verbose?: boolean; legacyAttacks?: boolean }): void`
  - Maps `loaded.snapshot` → `buildContext.combatant` and forwards `legacyAttacks: Boolean(options.legacyAttacks)`.
- CLI flags (`commander`):
  - Existing: `-b, --build <path>`, `--combat-state <state>`, `-v, --verbose`, `-c, --character <name>`, `--class <string>`, `-l, --level <number>`
  - Updated `--verbose` description: `'Show verbose sheetSnapshot, modifier, diagnostic, and compiler details'`
  - New: `--legacy-attacks` with description `'Include legacy explainCreatureAttacks breakdown'`

---

## §3 Ordered Steps

### Step 1: Extract Pure Formatters to `explain_character_formatters.ts`
- **Contracts:** `§2.1, §2.2`
- **Files:**
  - `typescript/src/scripts/explain_character_formatters.ts` [new]
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/scripts/explain_character_formatters.ts; npm.cmd run verify -- --gates typecheck,lint`
- **Wave / Final Gate:** None
- **Model:** `inherit`

Checklist:
- [x] Create `typescript/src/scripts/explain_character_formatters.ts` with `BuildExplainContext` and `ExplainCharacterOptions` from `§2.1` (using `combatant?: CombatantSnapshot` instead of `snapshot?: CombatantSnapshot`).
- [x] Move pure helpers out of `explain_character.ts`: `ATTRIBUTE_NAMES`, `NON_APPLIED_PASSIVE_KINDS`, `PARITY_STAT_TO_CREATURE_EXPLANATION`, `formatSigned`, `formatAttackFlags`, `getFeatSubChoice`, `makePreviewRuntimeState`, `getPreviewLeaderTarget`, `scoreAttackActionsAgainstTarget`, `formatActionAiPreviewLines`, `formatCompilerSummaryLines` (updating `ctx.snapshot` → `ctx.combatant`).
- [x] Convert void `console.log` formatters into pure `string[]`-returning functions with unambiguous names: `formatBuildMetadataLines`, `formatCombatantActions` (renamed from `formatSnapshotActions`), `formatCombatantWeaponsLines` (lifted from nested `formatSnapshotWeapons`, heading `--- Combatant Weapons & Strikes ---`), `formatBuildDiagnosticsLines`, `formatSheetSnapshotModifiersLines`, `formatSheetSnapshotAbilitiesLines`, `formatParityDiffLines`, `formatRepeatingModifierRowsLines`.
- [x] Add `formatCharacterReportLines(creature, combatant, options)` that:
  - Hides `Monster`, `Elite`, and `Monster Type` when falsy for **both** stock and build characters.
  - Always renders `--- Attack Accuracy & Damage ---` via `formatCombatantActions(combatant, options.buildContext?.augmentMetadata)` + `formatActionAiPreviewLines(combatant)`.
  - Always renders `formatCombatantWeaponsLines(combatant)`.
  - Gates `--- Repeating Modifier Rows Registered On Sheet ---` behind `Boolean(options.verbose)` for **both** stock and build characters.
  - Preserves the `--- Custom Modifier Status ---` warning when `magPermMod === 0 && hasMagPowerPermRow`.
  - When `options.buildContext` is set, appends `formatSheetSnapshotAbilitiesLines` (if `verbose`), `formatSheetSnapshotModifiersLines` (if `verbose`), `formatBuildDiagnosticsLines`, `formatParityDiffLines`, and `formatCompilerSummaryLines`.
- [x] Include 1-line JSDoc comments noting the invariant that `combatant` is the runtime `CombatantSnapshot` and `spec.sheetSnapshot` is parity-only.

---

### Step 2: Slim Down `explain_character.ts` to Unified Orchestration & CLI
- **Contracts:** `§2.1, §2.2, §2.3`
- **Files:**
  - `typescript/src/scripts/explain_character.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/scripts/explain_character.ts; npm.cmd run verify -- --gates typecheck,lint`
- **Wave / Final Gate:** Negative `rg` check (0 matches): `rg -n "\b(formatSnapshotActions|formatSnapshotWeapons|formatSnapshotModifiers|formatSnapshotAbilities)\b" typescript/src/scripts/explain_character.ts typescript/src/scripts/explain_character_formatters.ts`
- **Model:** `inherit`

Checklist:
- [x] Replace inline formatter implementations in `explain_character.ts` with imports from `./explain_character_formatters` (re-export `BuildExplainContext`, `ExplainCharacterOptions` only if convenient for external callers; keep `explainCharacter` and `explainBuildFile` exported).
- [x] Update `explainCharacter(creature, options)` per `§2.3`: resolve `combatant = options.combatant ?? options.buildContext?.combatant ?? buildSnapshotForCreature(creature, 'Party')`, print `formatCharacterReportLines(creature, combatant, options)`, and invoke `explainCreatureAttacks(creature)` only when `options.legacyAttacks` is `true`.
- [x] Update `explainBuildFile(buildPath, options)` to pass `combatant: loaded.snapshot` in `buildContext` and forward `legacyAttacks: Boolean(options.legacyAttacks)`.
- [x] Update `main()`: add `--legacy-attacks` flag, update `--verbose` help text, and pass both `verbose: Boolean(cli.verbose)` and `legacyAttacks: Boolean(cli.legacyAttacks)` to **both** `explainBuildFile` and stock `explainCharacter`.
- [x] Confirm `main()` remains guarded behind `if (require.main === module)`.

---

### Step 3: Migrate & Expand `explain_character.test.ts` + Smoke Verify
- **Contracts:** `§2.1, §2.2, §2.3`
- **Files:**
  - `typescript/src/scripts/explain_character.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/scripts/explain_character.test.ts; npx.cmd vitest run src/scripts/explain_character.test.ts`
- **Wave / Final Gate:**
  - `Set-Location typescript; npx.cmd tsx --tsconfig tsconfig.json src/scripts/explain_character.ts -c "Fighter 1"`
  - `Set-Location typescript; npx.cmd tsx --tsconfig tsconfig.json src/scripts/explain_character.ts -c "Fighter 1" --verbose`
  - `Set-Location typescript; npx.cmd tsx --tsconfig tsconfig.json src/scripts/explain_character.ts -c "Fighter 1" --legacy-attacks`
  - `Set-Location typescript; npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint,prettier-check,test`
  - Update `explain_character_refactor_reference.md` `Status:` to `Completed (<commit>)` and check off plan steps with `plan:check`.
- **Model:** `inherit`

Checklist:
- [x] Update imports in `explain_character.test.ts` from `./explain_character` to `./explain_character_formatters` and rename `formatSnapshotActions` → `formatCombatantActions` and `ctx.snapshot` → `ctx.combatant`.
- [x] Add focused tests for `formatCombatantWeaponsLines` (with weapon and empty weapons).
- [x] Add focused tests for `formatCharacterReportLines` verifying:
  - Stock character (no `buildContext`) renders `Attack Accuracy & Damage`, `Action AI Scoring Preview`, and `Combatant Weapons & Strikes` using the supplied `combatant`.
  - Falsy `Monster` / `Elite` / `Monster Type` lines are omitted for stock characters.
  - `Repeating Modifier Rows Registered On Sheet` is omitted when `verbose` is false and included when `verbose` is true for stock characters.
- [x] Run the full Worker Gate and Final Gate commands (including CLI smoke commands on stock character).

---

## §4 Retrospective

### What Went Well
- **Caught the real naming collision before coding:** Grounded discovery confirmed `loaded.snapshot` (`CombatantSnapshot`) is built by `buildSnapshotForCreature` + compiler output in `build_loader.ts`, while `spec.sheetSnapshot` is strictly parity-only Roll20 JSON. Disambiguating them as `combatant` vs. `sheetSnapshot` resolved the root cause cleanly.
- **Clean pure/CLI split:** Extracting pure `string[]`-returning helpers into `explain_character_formatters.ts` shrank `explain_character.ts` from 1,037 lines to ~140 lines and made `formatCharacterReportLines` directly unit-testable with zero `console.log` mocking.
- **Fast, clean verification:** The negative `rg` gate hit `0` matches, `explain_character.test.ts` passed 11/11 on the first run, and the full suite passed (`427/427` suites, `1,358/1,358` tests) with `0` typecheck/lint errors.
- **Right-sized `inline` Mode A plan:** Keeping all 3 tightly coupled steps `inline` with a compact Mode A reference ledger avoided cold-start subagent overhead and kept context warm throughout. `plan:check --all` flipped every checkbox deterministically.

### What Went Poorly
- **Initial wrong target path in Step 1:** `explain_character_formatters.ts` was written to `.agent/planning/explain_character_formatters.ts` instead of `typescript/src/scripts/explain_character_formatters.ts`, requiring an extra `Move-Item` turn.
- **Late discovery of pre-existing `prettier-check` failures:** Baseline verification only ran `eol,feats-lock,typecheck,lint`, so 5 unrelated pre-existing unformatted files in `src/character_sheet/stock_characters/` (`clerics.ts`, `druids.ts`, `paladins.ts`, `votives.ts`, `wizards.ts`) surfaced only at the final gate.
- **PowerShell `Select-Object -First 45` exit-code noise:** Truncating the stock CLI smoke output caused an early-pipe exit code `1` despite clean output.
- **No build-file CLI smoke run:** Step 3's checklist verified `-c "Fighter 1"` (default, `--verbose`, `--legacy-attacks`) but did not include a smoke command against a real build JSON file (e.g., `-b <build.json>`).

### Opportunities for Future Work

#### Rise Project Code
- **Rename `LoadedBuild.snapshot` → `combatant` in `build_spec_types.ts` / `build_loader.ts`:** Removes the `snapshot` vs. `sheetSnapshot` naming collision across the whole build pipeline (larger caller fan-out than this script-only refactor).
- **Format the 5 pre-existing stock-character files:** Run `npx.cmd prettier --write` on `clerics.ts`, `druids.ts`, `paladins.ts`, `votives.ts`, and `wizards.ts` in a dedicated commit so repo-wide `prettier-check` passes green.
- **Check stock-character weapon rebinding parity:** `build_loader.ts` applies `bindWeaponIndicesOnSnapshot` and `rebindUnboundStrikeActions` on top of `buildSnapshotForCreature`; audit whether stock characters need the same step for unbound strike actions.
- **Convert `explain_monster.ts` to pure `string[]` helpers:** `explainCreatureAttacks` (422 lines) still prints via `console.log`; making it pure would allow unit-testing `--legacy-attacks` output directly.

#### Token Efficiency & Project Planning
- **Include `prettier-check` in baseline checks (or check `--changed`):** Recording pre-existing formatting drift in `§0` avoids late false-alarm gate failures on untouched files.
- **Smoke-test both branches of dual-path CLI scripts:** When unifying two code paths (stock vs. build file), include one smoke command per path in Step 3.
- **Avoid `Select-Object -First N` as a pass/fail CLI smoke command on PowerShell 5.1:** Use `Select-String` or capture output before slicing so early pipe closure does not produce exit code `1`.
- **Double-check absolute `write_file` paths before issuing edits:** Prevents wasted move/retry turns on newly created files.


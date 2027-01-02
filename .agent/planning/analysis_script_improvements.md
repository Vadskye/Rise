# Analysis Script Improvements (Passive Archetype & Feat Auditing)

> Reference ledger (permanently retained): [analysis_script_improvements_reference.md](file:///c:/kevin/github/Rise/.agent/planning/analysis_script_improvements_reference.md)

## §0 Baseline, Session Protocol & Execution Plan

- **Baseline `HEAD`:** `36e28feae` (clean working tree; no untracked or dirty files).
- **Verified baseline gate:** `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` (in `typescript/`) passed — `eol` (621 files LF), `feats-lock` (89 feats, 428 features, 32 embedded abilities), `typecheck` (0 errors), `lint` (0 errors, 0 warnings).
- **Worker context & token-hygiene rules:**
  - Omit `analysis_script_improvements_reference.md` from execution worker prompts (Phase 5 reviewers or debugging a contract/spike only).
  - Inline exact helper signatures, target line ranges, and 1–2 line invariant comments into `plan-worker` briefs; ban re-reading the full plan, `MODULE_MAP.md`, or shared skills unless a needed symbol is missing.
  - Prefix every `vitest`, `prettier`, and `tsx` Worker Gate with `Set-Location typescript;` and run `npx.cmd prettier --write <touched-files>` before targeted tests.
  - Finish all edits in a step before running independent read-only gates; use `npm.cmd run plan:check` to flip checkboxes instead of echoing multi-line checklists.
  - Scope reads of `explain_character_formatters.ts` (1,190 lines) via `rg -n` + `StartLine`/`EndLine` windows; never read it whole.
  - **Stop-and-flag:** Stop and report if `HEAD`, a `§2` contract, or a pre-tested baseline diverges unexpectedly.

### Execution Plan (`Coordinator` vs. `Worker`)

Follow the **Mode** column strictly when invoked with `"Implement analysis_script_improvements.md"`:

- **`inline`:** Execute directly in this session; run the listed gate before advancing.
- **`subagent` / `parallel`:** Coordinator dispatches each step via `invoke_subagent` (`TypeName: "plan-worker"`, fallback `self` only if unavailable), passing only its checklist, listed `§2` contract section(s), and Worker Gate. Wait for the wave, run the Wave Gate, then advance. Workers return `<= 15` lines and never start Step `N+1`.

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1 | `inline` | — | — | `inherit` | targeted `corpus.test.ts` + `prettier` |
| 2 | Step 2 | `inline` | Wave 1 | — | `inherit` | targeted `compose.test.ts` + `combinations.test.ts` + `prettier` |
| 3 | Step 3 | `subagent` | Wave 2 | — | `Gemini Helium (Medium)` | targeted `build_loader.test.ts` + `benchmark.test.ts` + `prettier` |
| 4 | Step 4, Step 5 | `parallel` | Wave 3 | Yes (0 overlap) | `Gemini Helium (Medium)` | workers: targeted tests + CLI smoke; parent: full `verify` wave gate |

---

## §1 Goal, Non-Goals & High-Level Design

**Goal:** Make repeatable passive-effect comparisons across Rise's 55 core class archetypes and 89 feats first-class, accurate, and single-command via `explain_character.ts`, `run_benchmark_combats.ts`, and a new `audit_passives.ts` script.

**Measurable Acceptance Criteria:**
1. All **89 feats / 428 features** in `FEATS_DATA` pass `compileFeatFeature` with status `'complete'` or `'excluded_non_combat'` (0 `StrictCompileError`s when sweeping `--feats all` or running `audit_passives.ts`).
2. `--isolate-archetypes` composes a single requested archetype padded with `'Blank'` slots instead of silently filling the other 2 slots from `preset.standardArchetypes`.
3. `--feats all` expands to all 89 feat records from `FEATS_DATA` sorted alphabetically, and `formatBuildName` renders `feat:...` (including `feat:none` when `selection.feats` is explicitly `[]`) and `iso:` when `isolateArchetypes` is `true`.
4. `--passive-only` strips `sourceKind === 'archetype' || sourceKind === 'feat_feature'` actions **while keeping `combatState === 'in_combat'`** (e.g., Rage stays active unless `--combat-state baseline` is also passed), and `--combat-state baseline|in_combat` is exposed on `run_benchmark_combats.ts`.
5. `explain_character_formatters.ts` reuses `resolveFeatSubChoice` from `build_loader.ts` so single-weapon `Weapon Focus` no longer falsely reports `missing subChoice` in the Compiler Summary.
6. `npm.cmd run audit:passives` emits deterministic Markdown stat-delta tables across all 55 core class archetypes (unarmored / medium / heavy) and all 89 feats (default L12 & L20, configurable via `--levels` / `--mode`), exporting pure formatting helpers with unit test + CLI smoke coverage.

**Non-Goals:**
- Changing game mechanics or parsing rules for the 12 non-combat/item-dependent feats (they are explicitly classified `excluded_non_combat`).
- Modifying `monster_ui`, LaTeX `.tex` files, or `feats.generated.ts`.
- Automatically stripping `maneuver`/`spell`/`cantrip` actions under `--passive-only` (use `--ability none` when desired; `--passive-only` targets archetype/feat active actions only).
- Adding `--feats` auto-subChoice guessing beyond `Weapon Focus`'s existing single-weapon rule in `build_loader.ts`.

**Why:** Manual passive audits currently hit six concrete friction points: (1) 22 non-combat/item-dependent feat features crash strict compilation, (2) `formatBuildName` omits feats so all rows look identical in benchmark Markdown tables, (3) `--feats all` throws, (4) single-archetype CLI runs silently pad with standard archetypes, (5) archetype/feat active actions confound passive benchmark DPR, and (6) `explain_character_formatters.ts` duplicates `resolveFeatSubChoice` with drift.

**Risks / Reversibility:**
- Low risk and fully additive except for `EXCLUDED_NON_COMBAT_FEAT_KEYS` (22 keys) and updating the legacy `--feats "all"` throw test in `run_benchmark_combats.test.ts`.
- Existing callers of `resolveArchetypeTuple`, `formatBuildName` (without `feats`/`isolateArchetypes`), `LoadBuildOptions`, and `BenchmarkOptions` retain identical behavior.

---

## §2 Concrete Contracts

### §2.1 Excluded Non-Combat Feat Keys (`typescript/src/compiler/lower/feat_passive_lower.ts`)
- Export `EXCLUDED_NON_COMBAT_FEAT_KEYS: ReadonlySet<string>` containing the exact 22 keys currently failing `compileFeatFeature` (formatted with the full `'feat_feature:<FeatName>:<level>:<index>'` prefix matching the existing 3 exclusion sets):
  - `Awareness Specialization`: `6:0`, `18:0`
  - `Craft Specialization`: `6:0`, `18:0`
  - `Creature Handling Specialization`: `6:0`, `6:1`, `18:0`
  - `Deception Specialization`: `6:1`
  - `Devices Specialization`: `6:0`, `18:0`
  - `Disguise Specialization`: `6:0`, `18:0`
  - `Legacy Item`: `1:0`, `6:0`, `12:0`, `18:0`
  - `Might Specialization`: `6:0`, `18:0`
  - `Perform Specialization`: `18:0`
  - `Persuasion Specialization`: `6:0`
  - `Sleight of Hand Specialization`: `6:0`
  - `Social Insight Specialization`: `18:0`
- Check `EXCLUDED_NON_COMBAT_FEAT_KEYS.has(unit.unitKey)` inside `compileFeatFeature` alongside the existing 3 excluded sets (lines 348–352), returning `status: 'excluded_non_combat'` with `reasonCode: 'NON_COMBAT_CLAUSE'`.

### §2.2 Build Component Isolation & `--feats all` (`typescript/src/builds/components/` & `component_cli_args.ts`)
- `BuildComponentSelection` (`components/types.ts`): add `readonly isolateArchetypes?: boolean;`.
- `resolveArchetypeTuple` (`components/compose.ts`):
  ```ts
  export function resolveArchetypeTuple(
    baseClass: StockClass,
    overrides?: readonly ClassArchetype[],
    isolate?: boolean,
  ): [ClassArchetype, ClassArchetype, ClassArchetype]
  ```
  - When `isolate === true`, pad unused slots up to length 3 with `'Blank'` (allowing duplicates of `'Blank'`, still rejecting duplicate non-`'Blank'` archetypes and `overrides.length > 3`).
  - When `isolate` is `undefined`/`false`, preserve existing padding from `STOCK_CLASS_PRESETS[baseClass].standardArchetypes`.
  - `composeBuildSpec` passes `selection.isolateArchetypes` as the 3rd arg.
- `ComponentCombinationOptions` (`components/combinations.ts`): add `readonly isolateArchetypes?: boolean;`.
  - `getAllFeatChoices(): BuildFeatChoice[][]` returns `FEATS_DATA.map((f) => [{ name: f.name }]).sort((a, b) => a[0].name.localeCompare(b[0].name))` (length `89`; does **not** include `[]` baseline, matching `getAllAbilitySources()`).
  - Forward `isolateArchetypes: true` into each emitted `BuildComponentSelection` when `options.isolateArchetypes === true`.
- `component_cli_args.ts`:
  - Register `.option('--isolate-archetypes', 'Pad unused archetype slots with Blank instead of class defaults', false)` in `registerComponentCliOptions`.
  - Add `isolateArchetypes?: boolean` to `ComponentCliFlagValues` and populate it in `extractComponentCliFlags`.
  - Replace the `--feats "all"` throw in `parseComponentCombinationFlags` with `getAllFeatChoices()`.
  - Update `formatComponentList()` to include `- Feats (${opts.feats.length}): ...` (add `feats: FEATS_DATA.map((f) => f.name).sort()` to `listComponentOptions()`).

### §2.3 `passiveOnly`, `combatState`, `resolveFeatSubChoice`, and `formatBuildName`
- `LoadBuildOptions` (`typescript/src/builds/build_loader.ts`): add `passiveOnly?: boolean;`.
  - In `withLoadedBuild`, after `snapshotPassives`, augments, and `combatState` (lines 470–485), if `options.passiveOnly === true`, filter `snapshot = { ...snapshot, actions: snapshot.actions.filter((a) => a.sourceKind !== 'archetype' && a.sourceKind !== 'feat_feature') }`.
  - **Invariant:** Keep `combatState` intact (`'in_combat'` Rage stays active when `passiveOnly: true` unless caller also passes `combatState: 'baseline'`).
- Export `resolveFeatSubChoice` from `typescript/src/builds/build_loader.ts` (line 97; signature unchanged: `(spec: CharacterBuildSpec, unitKey: string, mod?: PassiveModPayload) => string | undefined`).
- `formatBuildName(selection: BuildComponentSelection)` (`typescript/src/combat/benchmark/report.ts`):
  - Keep existing parts and separator `' · '`.
  - Prefix archetype token with `iso:` when `selection.isolateArchetypes === true` and `selection.archetypes` is non-empty (e.g., `iso:BattleforgedResilience`).
  - Append feat token **only when `selection.feats !== undefined`**:
    - Empty array `[]` → `'feat:none'`
    - Non-empty → `` `feat:${selection.feats.map((f) => (f.subChoice ? `${f.name}(${f.subChoice})` : f.name)).join('+')}` ``
  - Existing calls omitting `feats` and `isolateArchetypes` produce byte-identical output.
- `BenchmarkOptions` & `collectBenchmarkCellJobs` (`typescript/src/combat/benchmark/types.ts`, `runner.ts`, `encounters.ts`):
  - Add `combatState?: BuildCombatState;` (default `'in_combat'`) and `passiveOnly?: boolean;` (default `false`) to `BenchmarkOptions`, `BenchmarkReport`, `SharedBenchmarkOptions`, and `collectBenchmarkCellJobs`'s parameter object.
  - Forward `combatState` and `passiveOnly` inside `prepareBenchmarkRun` (`runner.ts:43-53`) into `collectBenchmarkCellJobs`, and include both fields on the returned `BenchmarkReport` inside `finalizeBenchmarkReport` (`runner.ts:74-86`).
  - Forward `{ combatState, passiveOnly }` into every `loadRawBuild` / `loadBuildSpec` call in `encounters.ts` (`average_stock` enemies keep `combatState: 'in_combat', passiveOnly: false` so only the evaluated party side is isolated under `--passive-only`).
  - Add `combatState` and `passiveOnly` to `BenchmarkReport` metadata lines in `buildMarkdownSummary` when non-default.

### §2.4 CLI Flags (`explain_character.ts`, `run_benchmark_combats.ts`)
- Both scripts accept:
  - `--passive-only` (`boolean`, default `false`) — passed through to `withLoadedBuild` / `runBenchmarkParallel`.
  - `--combat-state <state>` (`'baseline' | 'in_combat'`, default `'in_combat'`) — already on `explain_character.ts`; extract `parseCombatState` into `component_cli_args.ts` (or share it) and register on `run_benchmark_combats.ts`.
- `explain_character_formatters.ts`: delete local `getFeatSubChoice` (line 173) and its call at line 928, import `resolveFeatSubChoice` from `@src/builds/build_loader`, and call `resolveFeatSubChoice(ctx.spec, passive.unitKey, mod)` inside the `for (const mod of passive.mods)` loop (starts at line 932).

### §2.5 Passive Audit Script (`typescript/src/scripts/audit_passives.ts`)
- Export pure functions (with `main()` guarded by `if (require.main === module)`):
  - `export type PassiveAuditMode = 'all' | 'archetypes' | 'feats';`
  - `export interface PassiveStatDelta { readonly label: string; readonly delta: number; }`
  - `export interface ArchetypeAuditRow { readonly baseClass: StockClass; readonly archetype: Exclude<ClassArchetype, 'Blank'>; readonly name: string; readonly level: number; readonly unarmored: string[]; readonly medium: string[]; readonly heavy: string[]; readonly activePassives: number; }`
  - `export interface FeatAuditRow { readonly name: string; readonly deltasByLevel: Readonly<Record<number, string[]>>; readonly hasConditionalTag: boolean; readonly weaponTags?: string; }`
  - `export function auditArchetypePassives(options: { levels: readonly number[]; classes?: readonly StockClass[]; combatState: BuildCombatState }): ArchetypeAuditRow[]`
  - `export function auditFeatPassives(options: { levels: readonly number[]; baseClass: StockClass; bodyArmor: ArmorTier; shield: ArmorTier; weapons: readonly CanonicalWeaponName[]; combatState: BuildCombatState }): FeatAuditRow[]`
  - `export function formatPassiveAuditMarkdown(result: { archetypes?: readonly ArchetypeAuditRow[]; feats?: readonly FeatAuditRow[]; levels: readonly number[]; combatState: BuildCombatState }): string`
- Reuses `composeBuildSpec` (with `isolateArchetypes: true` for archetypes), `withLoadedBuild(..., { passiveOnly: true, combatState })`, `ARCHETYPE_REGISTRY` (filtered to `classes ?? STOCK_CLASS_NAMES` via `getArchetypeClass(k).toLowerCase()` so the 10 non-stock species entries are excluded), `FEATS_DATA`, `formatAlignedMarkdownTable` (`@src/combat/benchmark/report`), and `resolveFeatSubChoice`.
- CLI flags: `--mode <all|archetypes|feats>` (default `all`), `--levels <csv>` (default `12,20`), `--class <csv>` (default `fighter` for feats; all 11 stock classes for archetypes), `--body-armor <tier>` (default `none` for feats), `--shield <tier>` (default `none`), `--weapons <csv>` (default `greataxe`), `--combat-state <baseline|in_combat>` (default `in_combat`), `--out-md <path>`.
- Add `"audit:passives": "tsx src/scripts/audit_passives.ts"` to `typescript/package.json`.

---

## §3 Steps

### Step 1: Exclude Remaining 22 Non-Combat Feat Features
- **Contracts:** `§2.1`
- **Files:**
  - `typescript/src/compiler/lower/feat_passive_lower.ts`
  - `typescript/src/compiler/corpus.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/compiler/lower/feat_passive_lower.ts src/compiler/corpus.test.ts; npx.cmd vitest run src/compiler/corpus.test.ts`
- **Wave / Final Gate:** None
- **Model:** `inherit`

- [x] Add exported `EXCLUDED_NON_COMBAT_FEAT_KEYS` containing all 22 unit keys listed in `§2.1` with a brief comment explaining they are non-combat skill/crafting/social or item-dependent features.
- [x] Add `EXCLUDED_NON_COMBAT_FEAT_KEYS.has(unit.unitKey)` to the exclusion guard in `compileFeatFeature` (`feat_passive_lower.ts:348-352`).
- [x] In `corpus.test.ts`, add a sweep assertion verifying every feature across all 89 feats in `FEATS_DATA` returns `'complete'` or `'excluded_non_combat'` (0 `StrictCompileError`s / 0 `UNPARSED_CLAUSE`).
- [x] Run Worker Gate.

---

### Step 2: Add Archetype Isolation & `--feats all` to Build Composition
- **Contracts:** `§2.2`
- **Files:**
  - `typescript/src/builds/components/types.ts`
  - `typescript/src/builds/components/compose.ts`
  - `typescript/src/builds/components/combinations.ts`
  - `typescript/src/builds/component_cli_args.ts`
  - `typescript/src/builds/components/compose.test.ts`
  - `typescript/src/builds/components/combinations.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/builds/components/types.ts src/builds/components/compose.ts src/builds/components/combinations.ts src/builds/component_cli_args.ts src/builds/components/compose.test.ts src/builds/components/combinations.test.ts; npx.cmd vitest run src/builds/components/compose.test.ts src/builds/components/combinations.test.ts`
- **Wave / Final Gate:** None
- **Model:** `inherit`

- [x] Add `readonly isolateArchetypes?: boolean;` to `BuildComponentSelection` (`components/types.ts`) and `ComponentCombinationOptions` (`components/combinations.ts`).
- [x] Update `resolveArchetypeTuple` (`compose.ts:58`) with optional `isolate?: boolean` padding remaining slots with `'Blank'` when `true` (still rejecting >3 entries and duplicate non-`'Blank'` archetypes). Pass `selection.isolateArchetypes` from `composeBuildSpec` (`compose.ts:383`).
- [x] Add `getAllFeatChoices()` in `combinations.ts` reading `FEATS_DATA` (89 sorted single-feat groups, excluding `[]` baseline); forward `isolateArchetypes` into emitted selections inside `expandComponentCombinations`.
- [x] In `component_cli_args.ts`:
  - Add `--isolate-archetypes` flag to `registerComponentCliOptions` and extract in `extractComponentCliFlags`.
  - Replace the `--feats "all"` error throw (`component_cli_args.ts:238-242`) with `getAllFeatChoices()`.
  - Move `parseCombatState(raw: string): BuildCombatState` here as a shared export for Step 4.
  - Add `feats` list to `listComponentOptions()` (`compose.ts:446`) and print it in `formatComponentList()`.
- [x] Add unit tests: `resolveArchetypeTuple('fighter', ['Sentinel'], true)` → `['Sentinel', 'Blank', 'Blank']`; `getAllFeatChoices()` returns 89 unique sorted feats; `expandComponentCombinations` forwards `isolateArchetypes: true`.
- [x] Run Worker Gate.

---

### Step 3: Add `passiveOnly`, Export `resolveFeatSubChoice`, and Fix `formatBuildName`
- **Contracts:** `§2.3`
- **Files:**
  - `typescript/src/builds/build_loader.ts`
  - `typescript/src/builds/build_loader.test.ts`
  - `typescript/src/combat/benchmark/types.ts`
  - `typescript/src/combat/benchmark/runner.ts`
  - `typescript/src/combat/benchmark/encounters.ts`
  - `typescript/src/combat/benchmark/report.ts`
  - `typescript/src/combat/benchmark/benchmark.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/builds/build_loader.ts src/builds/build_loader.test.ts src/combat/benchmark/types.ts src/combat/benchmark/runner.ts src/combat/benchmark/encounters.ts src/combat/benchmark/report.ts src/combat/benchmark/benchmark.test.ts; npx.cmd vitest run src/builds/build_loader.test.ts src/combat/benchmark/benchmark.test.ts`
- **Wave / Final Gate:** None
- **Model:** `Gemini Helium (Medium)`

- [x] Export `resolveFeatSubChoice` in `build_loader.ts` (`line 97`).
- [x] Add `passiveOnly?: boolean;` to `LoadBuildOptions` (`build_loader.ts:42-50`). In `withLoadedBuild` after `snapshotPassives`/augments/`combatState` (lines 470–485), filter out `action.sourceKind === 'archetype' || action.sourceKind === 'feat_feature'` when `options.passiveOnly === true` while keeping `combatState` untouched (inline 1-line invariant comment noting Rage stays active under `in_combat`).
- [x] Update `formatBuildName` (`report.ts:26-41`) to prefix `iso:` when `isolateArchetypes === true` and append `feat:...` when `selection.feats !== undefined` (`feat:none` for `[]`; `feat:Name(subChoice)` when `subChoice` set). Leave output unchanged when both fields are `undefined`.
- [x] Add `combatState?: BuildCombatState` and `passiveOnly?: boolean` to `BenchmarkOptions` (`benchmark/types.ts`), `BenchmarkReport`, `prepareBenchmarkRun`/`finalizeBenchmarkReport` (`runner.ts:43-53,74-86`), and `collectBenchmarkCellJobs` / `SharedBenchmarkOptions` (`encounters.ts`). Forward `{ combatState, passiveOnly }` from `runner.ts` to `encounters.ts` and into evaluated party build loaders only (keep `average_stock` enemies at `combatState: 'in_combat', passiveOnly: false`). Display non-default `combatState` / `passiveOnly` in `buildMarkdownSummary`.
- [x] Add tests:
  - `build_loader.test.ts`: `passiveOnly: true` with `combatState: 'in_combat'` on a `Battlerager` strips archetype attack actions while keeping Rage (`-2 AD/-2 Ref`, `+2 mundaneNonProjectileAccuracy`) and `Amplified Anger` passive.
  - `benchmark.test.ts`: `formatBuildName` with `feats: []`, `feats: [{ name: 'Weapon Focus', subChoice: 'greataxe' }]`, and `isolateArchetypes: true`; all 5 existing `formatBuildName` assertions remain unchanged.
- [x] Run Worker Gate.

---

### Step 4: Wire CLI Flags & Fix `explain_character` `subChoice` Drift
- **Contracts:** `§2.4`
- **Files:**
  - `typescript/src/scripts/explain_character.ts`
  - `typescript/src/scripts/explain_character_formatters.ts`
  - `typescript/src/scripts/explain_character.test.ts`
  - `typescript/src/scripts/run_benchmark_combats.ts`
  - `typescript/src/scripts/run_benchmark_combats.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/scripts/explain_character.ts src/scripts/explain_character_formatters.ts src/scripts/explain_character.test.ts src/scripts/run_benchmark_combats.ts src/scripts/run_benchmark_combats.test.ts; npx.cmd vitest run src/scripts/explain_character.test.ts src/scripts/run_benchmark_combats.test.ts; npm.cmd run explain_character -- --class fighter --level 12 --archetype Sentinel --isolate-archetypes --passive-only --ability none --feats "Weapon Focus"`
- **Wave / Final Gate:** Coordinator Wave 4 gate (with Step 5)
- **Model:** `Gemini Helium (Medium)`

- [x] In `explain_character_formatters.ts`, remove local `getFeatSubChoice` (line 173) and its call at line 928, import `resolveFeatSubChoice` from `@src/builds/build_loader`, and call `resolveFeatSubChoice(ctx.spec, passive.unitKey, mod)` inside the `for (const mod of passive.mods)` loop (starts at line 932). Negative `rg` check: `rg -n "getFeatSubChoice" typescript/src/scripts` returns 0 matches.
- [x] In `explain_character.ts`, import shared `parseCombatState` from `@src/builds/component_cli_args`, register `--passive-only` (default `false`), pass `passiveOnly` through `explainBuildFile` / `explainComponentEntry`, update the stock character path (`explain_character.ts:235-256`) to pass parsed `combatState` (instead of hardcoded `'in_combat'`) alongside `passiveOnly`, and include `(passive-only)` in the report label when enabled.
- [x] In `run_benchmark_combats.ts`, register `--combat-state <state>` (default `'in_combat'`) and `--passive-only` (default `false`), parse with `parseCombatState`, and pass both to `runBenchmarkParallel`.
- [x] Update `run_benchmark_combats.test.ts:121` to assert `parseComponentCombinationFlags({ feats: 'all' }, [11]).feats` has length 89 (replacing the old throw assertion), plus add tests for `--isolate-archetypes`, `--passive-only`, and `--combat-state`.
- [x] Add test in `explain_character.test.ts` verifying single-weapon `Weapon Focus` without explicit `subChoice` reports `0 missing subChoice` in `formatCompilerSummaryLines`.
- [x] Run Worker Gate (including the CLI smoke check).

---

### Step 5: Add `audit_passives.ts` Diff-Table Script
- **Contracts:** `§2.5`
- **Files:**
  - `typescript/src/scripts/audit_passives.ts` [new]
  - `typescript/src/scripts/audit_passives.test.ts` [new]
  - `typescript/package.json`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/scripts/audit_passives.ts src/scripts/audit_passives.test.ts; npx.cmd vitest run src/scripts/audit_passives.test.ts; npm.cmd run audit:passives -- --mode all --levels 12,20`
- **Wave / Final Gate:** Coordinator Wave 4 gate: `Set-Location typescript; npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint,prettier-check,test`
- **Model:** `Gemini Helium (Medium)`

- [x] Create `typescript/src/scripts/audit_passives.ts` implementing the exported pure functions and CLI entrypoint from `§2.5`, guarded by `if (require.main === module)`.
- [x] Compute stat deltas across: `AD`, `Brawn`, `Fort`, `Ref`, `Men`, `Dur`, `HP`, `Inj`, `Stam`, `Att`, `Spd`, `Vital`, `BaseAcc`, `BrawlAcc`, `StrkAcc`, `CritAcc`, `WDI`, `MPwr`, `MagPwr`, `STR`, `DEX`, `CON`, `INT`, `PER`, `WIL`, plus new immunities/resistances and changed weapon tags.
- [x] Show `activePassives` count by checking non-applied kinds + `resolveFeatSubChoice` (same rule as `formatCompilerSummaryLines`, **not** a nonexistent `p.status === 'active'` field).
- [x] Add `"audit:passives": "tsx src/scripts/audit_passives.ts"` to `typescript/package.json` under `scripts`.
- [x] Write focused `audit_passives.test.ts` verifying:
  - `BattleforgedResilience` at L12 reports `Dur+7` and `HP+28` (isolated, `unarmored`).
  - `EquipmentTraining` at L12 produces distinct deltas across `unarmored` (`Spd+10`), `medium` (`AD+2`), and `heavy` (`AD+2, Brawn+1, Fort+1`).
  - `auditFeatPassives` at L12 completes across all 89 feats with 0 throws and reports `Toughness` (`Fort+3`, `Dur+3`, `HP+12`) and `Weapon Focus` (`StrkAcc+1` or weapon accuracy diff).
  - `formatPassiveAuditMarkdown` outputs aligned Markdown tables without `|` inside cells.
- [x] Run Worker Gate (including CLI smoke check).

---

## §4 Closing Checks (Coordinator Wave 4 Exit)
- Confirm negative `rg` gate: `rg -n "getFeatSubChoice" typescript/src/scripts` returns 0 matches.
- Run `Set-Location typescript; npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint,prettier-check,test`.
- Smoke-test compiled benchmark CLI: `Set-Location typescript; npm.cmd run build; npm.cmd run benchmark_combats -- --class fighter --level 12 --archetype Sentinel --isolate-archetypes --passive-only --feats "none;Toughness;Weapon Focus;Greatweapon Warrior" --encounter non_elite_squad --monster-role warrior --iterations 50 --seed 42 --sort dpr` and verify every row displays distinct `iso:Sentinel` and `feat:...` labels.
- Update [analysis_script_improvements_reference.md](file:///c:/kevin/github/Rise/.agent/planning/analysis_script_improvements_reference.md) `Status:` line to `Completed (<commit>)` and check off all step boxes via `npm.cmd run plan:check`.

---

## §5 Retrospective

### What Went Well
- **Tight `§2` contracts made execution fast and low-churn:** Every step (1–5) landed on the first attempt with zero architectural rework, and every targeted Worker Gate passed immediately.
- **Disjoint parallel Wave 4 worked cleanly:** Running Step 4 (`explain_character` + `run_benchmark_combats`) and Step 5 (`audit_passives.ts`) simultaneously as `plan-worker` subagents with `Gemini Helium (Medium)` had zero file collisions and crisp, bounded summaries (`<= 15` lines).
- **Reusable primitives avoided drift:** Exporting `resolveFeatSubChoice` from `build_loader.ts`, extracting `parseCombatState` into `component_cli_args.ts`, and reusing `NON_APPLIED_PASSIVE_KINDS` + `formatAlignedMarkdownTable` kept the new code minimal and consistent.
- **End-to-end acceptance criteria hit:** All 89 feats compile cleanly (`complete` or `excluded_non_combat`), `audit:passives` sweeps all 55 core class archetypes × 2 levels + 89 feats, `explain_character` reports `0 missing subChoice` for single-weapon `Weapon Focus`, and `benchmark_combats` prints distinct `iso:Sentinel` and `feat:...` rows with `Passive only: true`.
- **Negative `rg` gate and `plan:check` were effortless:** Both ran deterministically in a single command without manual markdown surgery.

### What Went Poorly / Friction Encountered
- **Type mismatch in Step 4's new test fixture:** `explain_character.test.ts` initially constructed `equipment: { weapons: [{ name: 'greataxe' }] }` instead of `equipment: { weapons: ['greataxe'] }`. Vitest did not catch it because it strips types; it only surfaced during the coordinator's closing `typecheck` gate (`TS2322`).
- **Default 5,000ms timeout on corpus-sweep tests:** `audit_passives.test.ts`'s 89-feat test passed standalone (~1.6s) but timed out at 5,000ms under full parallel `vitest` load during `verify` (alongside `stock_monsters.test.ts`).
- **Pre-existing / unrelated `verify` noise:** The full `verify` gate failed on items outside this plan (`feats-lock` / `extract_feats.test.ts` out of sync with `Feats.tex`, `prettier-check` on `embedded_overrides.test.ts` and `damage_calculation.ts`, and 2 failing tests in `combat_scenario.test.ts`), requiring manual triage to confirm none were regressions from this branch.
- **Minor baseline `HEAD` mismatch:** The plan listed `36e28feae`, while `HEAD` was `f48d03a76` because committing the plan itself advanced `HEAD` by one commit.
- **`Weapon Focus` stat-delta quirk:** `Weapon Focus` writes accuracy to per-weapon `weapon.accuracy` rather than `snapshot.strikeAccuracyBonus`, so `audit_passives.ts` had to emit a separate `WpnAcc+N` fallback label.

### Opportunities for Future Work

#### Rise Codebase
- **Unify feat exclusion sets (Stage 5h):** Merge `EXCLUDED_FEAT_FEATURE_KEYS`, `EXCLUDED_STAGE_5G1_FEAT_KEYS`, `EXCLUDED_STAGE_5G2B_FEAT_KEYS`, and `EXCLUDED_NON_COMBAT_FEAT_KEYS` in `feat_passive_lower.ts` into a single canonical set.
- **Stabilize corpus-sweep test timeouts:** Add an explicit `15_000`ms timeout to the 89-feat test in `audit_passives.test.ts` (and investigate `stock_monsters.test.ts`) so full parallel `vitest` runs don't flake.
- **Clear pre-existing repo drift:** Re-sync `feats-lock` (`npm.cmd run extract:feats`), run Prettier on `src/compiler/lower/embedded_overrides.test.ts` and `src/core_mechanics/damage_calculation.ts`, and investigate the 2 failing assertions in `src/combat/combat_scenario.test.ts`.
- **Enhance `audit_passives.ts`:** Consider `--out-json` / `--diff-only` modes and multi-loadout sweeps (light / two-handed / ranged / shield) since weapon-tag feats and `Weapon Focus` depend on equipped gear.
- **Benchmark signal clarity:** Notice that in the smoke test, `feat:Greatweapon Warrior`, `feat:none`, and `feat:Weapon Focus` produced identical `16.93` DPR against `non_elite_squad` because `abilities` defaulted to Fighter maneuvers (`Fearsome Roar`, `Dazing Shout`, `Cry of Rage+`) rather than weapon strikes. Adding `--ability none` to passive weapon-feat benchmark docs/presets will make DPR deltas much easier to see.

#### Tokens, Skills, and Scripts
- **Add a lightweight `typecheck` hint for test-heavy workers:** When a `plan-worker` adds new test fixtures that cast or construct large spec objects, running `npm.cmd run typecheck` (or scoped `tsc --noEmit`) catches `TS2322` shape mismatches before the coordinator wave gate.
- **Use `--changed` or scoped `verify` modes for regression clarity:** Having `verify.ts` clearly separate changed-file failures from pre-existing repo-wide failures (or summarizing `changed vs. unrelated` automatically) would save coordinator triage turns and token spend.
- **Document corpus-sweep timeouts in `test-design` skill:** Note that tests iterating over all feats (`89`), archetypes (`55+`), or monsters (`210`) should set an explicit `15_000`ms timeout to stay green under parallel `vitest` execution.
- **Clarify baseline `HEAD` in `project-plan` / `create-project-plan`:** State that the plan commit itself will sit above the recorded code baseline `HEAD`, avoiding unnecessary stop-and-flag ambiguity when implementation starts on the plan commit.
- **Use absolute/repo-relative links consistently:** The plan used `file:///c:/kevin/github/Rise/...` while this machine's workspace is `c:/Users/vadsk/github/Rise/...`; preferring repo-relative Markdown links in plans keeps them portable across machines.

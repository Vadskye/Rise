# Benchmark & Build-Component Architecture Refactor

> Companion reference ledger (baseline evidence, equivalence matrix, decisions): [benchmark_architecture_refactor_reference.md](benchmark_architecture_refactor_reference.md)

## §0 Baseline, Session Protocol & Execution Plan

- **Baseline `HEAD`:** `d897c0ef3` (`add combinatorial options`)
- **Dirty working tree (preserve):** `M typescript/src/scripts/balance_diagnostics.ts` (`MAX_ABILITIES_COLUMN_WIDTH = 80` → `60` at L923 — preserve `60` in `src/combat/benchmark/report.ts`).
- **Baseline gates (passing in 13s):** `Set-Location typescript; npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` → `eol` OK (604 files LF), `feats-lock` OK, `typecheck` 0 errors, `lint` 0 errors / 0 warnings.
- **Stop-and-flag rules:** Stop and report if `HEAD`, any `§2` contract, or a pre-tested baseline diverges unexpectedly. Do not alter combat simulation math, RNG seeding, or build-composition outputs.
- **Token-hygiene notes:** Scope reads to listed files/line ranges; run `npx.cmd prettier --write <touched-files>` before targeted tests; use `npm.cmd run plan:check` to flip checkboxes instead of echoing multi-line checklists.

### Execution Plan

Every wave is committed to **`inline`** (4 tightly coupled sequential steps in one cohesive refactor; warm cache avoids redundant cold-start overhead).

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1 | `inline` | — | — | `inherit` | prettier + `eslint` + `combinations.test.ts` + `typecheck` |
| 2 | Step 2 | `inline` | Wave 1 | — | `inherit` | prettier + `typecheck` + `lint` |
| 3 | Step 3 | `inline` | Wave 2 | — | `inherit` | prettier + `benchmark.test.ts` + `run_benchmark_combats.test.ts` + `profile_benchmark_combats.test.ts` |
| 4 | Step 4 | `inline` | Wave 3 | — | `inherit` | negative `rg` gates + `npm.cmd run build` + CLI smoke + full `verify` |

---

## §1 Goal, Non-Goals & High-Level Design

**Goal:** Untangle CLI flag parsing, build-component Cartesian expansion, display naming, and combat benchmark orchestration into an acyclic, cleanly scoped module layout:
- `typescript/src/builds/components/` owns pure build composition & combination enumeration only (zero CLI parsing, zero report strings, zero `WeakMap` side effects).
- `typescript/src/combat/benchmark/` owns the simulation grid, worker pool, outlier analysis, and Markdown reporting (with a single `BUILD_NAME_SEPARATOR` / `formatBuildName()` source of truth).
- `typescript/src/scripts/run_benchmark_combats.ts` is a thin CLI shell owning all `commander` flags and flag-to-option parsers.

**Acceptance criteria (1:1 with Steps 1–4):**
1. `eslint.config.mjs` allows `src/combat/benchmark/**/*.ts` to import from `src/builds/` (while keeping non-benchmark `src/combat/` restricted) and forbids `src/builds/components/` from importing `src/combat/benchmark/` or `commander`.
2. `src/builds/components/combinations.ts` replaces `matrix.ts` with explicit `WeaponLoadout` / `BuildComponentSelection.weaponGroup`, `focusAttributes`, and `maxCombinations` (no `weaponGroupLabels` `WeakMap`, no `' | '` display string, no CLI parsers).
3. `src/combat/benchmark/` splits `balance_diagnostics.ts` (1,180 LOC), `balance_cell_runner.ts` (154 LOC), and `balance_cell_worker.ts` (75 LOC) into 7 acyclic modules (`types.ts`, `analysis.ts`, `report.ts`, `cell_runner.ts`, `cell_worker.ts`, `encounters.ts`, `runner.ts`), preserving `MAX_ABILITIES_COLUMN_WIDTH = 60`, deduplicating sync/parallel runner setup, and standardizing all symbols/headings on `benchmark` (`BenchmarkReport`, `BenchmarkCellResult`, `BenchmarkOptions`, `ParallelBenchmarkOptions`, `BenchmarkSortKey`, `runBenchmark`, `runBenchmarkParallel`, `sortBenchmarkCells`, `kind: 'component_solo'`, `# Combat Benchmark`, `## Benchmark Results`).
4. `BUILD_NAME_SEPARATOR = ' · '` and `formatBuildName()` live exclusively in `src/combat/benchmark/report.ts`; `formatBuildName(axesSelection)` produces `'Fighter · wpn:Axes'` (fixing the broken Markdown table column delimiter).
5. `src/scripts/run_benchmark_combats.ts` owns all CLI flag parsing, uses `--max-combinations` (replacing `--max-cells`) and `flags.attributes` (replacing `flags.focus`), and fixes the `--attributes` error message (`Invalid --attributes value`).
6. Legacy files deleted (`matrix.ts`, `matrix.test.ts`, `balance_diagnostics.ts`, `balance_diagnostics.test.ts`, `balance_cell_runner.ts`, `balance_cell_worker.ts`); negative `rg` gates return 0 matches; compiled worker smoke test and full `verify` pass.

**Non-Goals:**
- Modifying `apply_preset.ts` or any of the 11 `character_sheet/stock_characters/*.ts` files.
- Changing simulation RNG math or combat rules (output formatting and symbol/JSON field names *are* intentionally standardized for maximum consistency).

**Why:**
- Eliminates the circular import (`balance_diagnostics.ts` ↔ `balance_cell_runner.ts`), retires both the overloaded `"matrix"` term and the `"balance"`/`"benchmark"` split completely, fixes broken Markdown table rows caused by `' | '` inside build names, removes hidden mutable state (`weaponGroupLabels` `WeakMap`), aligns ESLint boundaries with the real dependency direction, and puts benchmark library code out of `src/scripts/`.

---

## §2 Concrete Contracts

### §2.1 ESLint Boundaries (`typescript/eslint.config.mjs`)

Split the existing `src/combat/**/*.ts` block so:
- `no-restricted-syntax` (`Math.random`, `setCurrentCharacterSheet`) and `CURRENT_SHEET_RELATIVE_IMPORT_PATTERN` continue applying to **all** `src/combat/**/*.ts` (excluding `*.test.ts`).
- `NO_BUILDS_IMPORT_PATTERN` applies to `src/combat/**/*.ts` with `ignores: ['src/combat/**/*.test.ts', 'src/combat/benchmark/**/*.ts']`.
- New block for `src/builds/components/**/*.ts` (`ignores: ['src/builds/components/**/*.test.ts']`) includes `CURRENT_SHEET_RELATIVE_IMPORT_PATTERN` (flat-config `no-restricted-imports` replaces earlier blocks) and additionally forbids:
  - Path `'commander'` (CLI flag parsing belongs in `src/scripts/`).
  - Pattern `^(?:@src/combat/benchmark/|\.\.?/(?:.*/)?combat/benchmark/)` (build components must not depend on benchmark orchestration).

### §2.2 Explicit Weapon Group & Pure Combination Expansion (`src/builds/components/`)

Add one optional field to `BuildComponentSelection` in `src/builds/components/types.ts`:

```ts
readonly weaponGroup?: string; // Optional weapon group label (e.g. 'Axes') for display naming
```

Define in `src/builds/components/combinations.ts`:

```ts
export const DEFAULT_MAX_COMBINATIONS = 250;

export interface WeaponLoadout {
  readonly weapons: readonly CanonicalWeaponName[];
  readonly group?: string;
}

export interface ComponentCombinationOptions {
  readonly classes?: readonly StockClass[];
  readonly levels: readonly number[];
  readonly focusAttributes?: readonly (readonly [RiseAttribute, RiseAttribute])[];
  readonly archetypes?: readonly (readonly ClassArchetype[])[] | 'all';
  readonly bodyArmor?: readonly ArmorTier[];
  readonly shield?: readonly ArmorTier[];
  readonly weapons?: readonly WeaponLoadout[];
  readonly abilities?: readonly string[];
  readonly feats?: readonly (readonly BuildFeatChoice[])[];
  readonly maxCombinations?: number;
}

export interface ComponentCombinationEntry {
  readonly selection: BuildComponentSelection;
  readonly draft: NormalizedBuildDraft;
  readonly warnings: readonly BuildDiagnostic[];
  readonly warningCount: number;
}

export function getAllAttributePairs(): Array<[RiseAttribute, RiseAttribute]>;
export function getAllArchetypeCombinations(baseClass: StockClass): ClassArchetype[][];
export function getAllWeaponGroupLoadouts(): Array<Required<WeaponLoadout>>;
export function getAllAbilitySources(): string[];
export function expandComponentCombinations(
  options: ComponentCombinationOptions,
): ComponentCombinationEntry[];
```

Invariant: `expandComponentCombinations` sets `weaponGroup: loadout.group` when `loadout.group !== undefined`, and does **not** synthesize `selection.name`. `composeBuildSpec` retains its existing fallback `Level ${selection.level} ${formatClassLabel(selection.baseClass)}`.

### §2.3 Acyclic Benchmark Package (`typescript/src/combat/benchmark/`)

Strict import DAG (no cycles):

```text
types.ts        (imports: @src/builds/components/combinations type, @src/builds/components/types, @src/character_sheet/rise_data, @src/combat/combat_types)
  ↑
analysis.ts     (types.ts)
  ↑
report.ts       (types.ts + analysis.ts [getCellDpr] + components/types)
cell_runner.ts  (types.ts + combat/combat_scenario)
  ↑
cell_worker.ts  (cell_runner.ts + core_mechanics/dice_pool)
encounters.ts   (types.ts + report.ts [formatBuildName] + builds/* + monsters/stock_monsters + combat/combat_scenario + combat/dice)
  ↑
runner.ts       (types.ts + encounters.ts + cell_runner.ts + analysis.ts; spawns ./cell_worker.js)
```

Key new/centralized signatures:

```ts
// report.ts
export const BUILD_NAME_SEPARATOR = ' · ';
export const MAX_ABILITIES_COLUMN_WIDTH = 60;
export function formatBuildName(selection: BuildComponentSelection): string;
export function buildMarkdownSummary(report: BenchmarkReport): string;

// types.ts — standardized on Benchmark* and componentSelections / 'component_solo'
export type BenchmarkSortKey = 'build' | 'dpr' | 'winrate' | 'accuracy' | 'cv';
export const BENCHMARK_SORT_KEYS: readonly BenchmarkSortKey[];
export const DEFAULT_BENCHMARK_SORT: BenchmarkSortKey = 'build';

export interface BenchmarkCellResult {
  // ...same fields as BalanceCellResult, except:
  kind: 'stock_party' | 'stock_solo' | 'outlier_solo' | 'component_solo';
}

export interface BenchmarkReport { /* same shape with cells/outliers: BenchmarkCellResult[] */ }

export interface BenchmarkOptions {
  buildGroups?: string[];
  encounter?: EncounterKind;
  iterations?: number;
  levels?: readonly number[];
  componentSelections?: readonly ComponentCombinationEntry[];
  monsterRoles?: readonly RiseMonsterRole[];
  seed: number;
  thresholds?: Partial<OutlierThresholds>;
  verbose?: boolean;
}

export interface ParallelBenchmarkOptions extends BenchmarkOptions {
  workers?: number;
}

// analysis.ts
export function getCellDpr(cell: BenchmarkCellResult): number;
export function classifyOutliers(
  cells: readonly BenchmarkCellResult[],
  thresholds?: Partial<OutlierThresholds>,
): BenchmarkCellResult[];
export function sortBenchmarkCells(
  cells: readonly BenchmarkCellResult[],
  sortKey?: BenchmarkSortKey,
  sortByBuild?: boolean,
): BenchmarkCellResult[];

// runner.ts — single shared setup/teardown for sync & parallel
export function runBenchmark(options: BenchmarkOptions): BenchmarkReport;
export async function runBenchmarkParallel(
  options: ParallelBenchmarkOptions,
): Promise<BenchmarkReport>;
```

`formatBuildName(selection)` preserves the `selection.weapons` guard from `matrix.ts`: when `selection.weapons` is defined, it formats `wpn:${selection.weaponGroup ?? (selection.weapons.join('+') || 'none')}`; when `selection.weapons === undefined`, it omits the `wpn:` part. Non-empty parts are joined with `BUILD_NAME_SEPARATOR`. `encounters.ts` computes `const buildName = entry.selection.name ?? formatBuildName(entry.selection)` for `componentSelections` and uses it for **both** the cell's `buildName` and the load-failure `catch` warning message.

### §2.4 CLI Entrypoint & Exported Pure Parsers (`src/scripts/run_benchmark_combats.ts`)

Rename CLI flag `--max-cells` → `--max-combinations` (default `String(DEFAULT_MAX_COMBINATIONS)`). Move and export at module scope (with `main()` behind `require.main === module`):
- `parseEncounterKind(value: string): EncounterKind`
- `parseMonsterRoles(value: string): RiseMonsterRole[]`
- `parseBenchmarkSort(value: string): BenchmarkSortKey`
- `parseArchetypeTuple(raw: string): ClassArchetype[]`
- `hasComponentCombinationFlag(flags: { classes?: unknown; attributes?: unknown; archetypes?: unknown; bodyArmor?: unknown; shield?: unknown; weapons?: unknown; abilities?: unknown; feats?: unknown }): boolean`
- `parseComponentCombinationFlags(flags: { classes?: string; attributes?: string; archetypes?: string; bodyArmor?: string; shield?: string; weapons?: string; abilities?: string; feats?: string; maxCombinations?: number }, levels: readonly number[]): ComponentCombinationOptions`
  - Uses `flags.attributes` (mapping directly to `ComponentCombinationOptions.focusAttributes`) and throws `Invalid --attributes value` on bad input.
  - Maps `flags.maxCombinations` directly to `ComponentCombinationOptions.maxCombinations`.
  - `--feats all` continues throwing an error mentioning `--feats "all"`.
- `formatComponentList(): string`

---

## §3 Ordered Steps

### Step 1: Update ESLint Boundaries & Add `combinations.ts`
- **Contracts:** `§2.1, §2.2`
- **Files:**
  - `typescript/eslint.config.mjs`
  - `typescript/src/builds/components/types.ts`
  - `typescript/src/builds/components/combinations.ts` [new]
  - `typescript/src/builds/components/combinations.test.ts` [new]
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write eslint.config.mjs src/builds/components/types.ts src/builds/components/combinations.ts src/builds/components/combinations.test.ts; npx.cmd vitest run src/builds/components/combinations.test.ts; npm.cmd run verify -- --gates typecheck,lint`
- **Wave / Final Gate:** None
- **Model:** `inherit`

- [x] Update `typescript/eslint.config.mjs` per `§2.1` (keep `no-restricted-syntax` and `CURRENT_SHEET_RELATIVE_IMPORT_PATTERN` active on all `src/combat/**/*.ts`; exempt `src/combat/benchmark/**/*.ts` from `NO_BUILDS_IMPORT_PATTERN`; block `commander` and `combat/benchmark` imports in `src/builds/components/**/*.ts`).
- [x] Add `readonly weaponGroup?: string;` to `BuildComponentSelection` in `typescript/src/builds/components/types.ts`.
- [x] Create `typescript/src/builds/components/combinations.ts` implementing `§2.2` cleanly (using `focusAttributes` and `maxCombinations`, with error message `exceeding --max-combinations`) with zero CLI parsers, zero `WeakMap`, and zero `buildMatrixDisplayName`. Add concise JSDoc noting why `weaponGroup` is stored explicitly instead of a `WeakMap`.
- [x] Create `typescript/src/builds/components/combinations.test.ts` covering Cartesian expansion, `maxCombinations` rejection (`/exceeding --max-combinations/i`), `getAllAttributePairs` (15), `getAllArchetypeCombinations` (10 each for fighter/wizard), `getAllWeaponGroupLoadouts` (12, asserting `axesLoadout.group === 'Axes'`, 2 `handaxe`, 1 `greataxe`), `expandComponentCombinations` propagating `selection.weaponGroup === 'Axes'` (including when `weapons` arrays are passed/cloned via `WeaponLoadout`), `getAllAbilitySources` (32, contains `'generic_spells'`, excludes `'none'`), and that `selection.name` is left `undefined`.

---

### Step 2: Create Acyclic `src/combat/benchmark/` Package
- **Contracts:** `§2.3`
- **Files:**
  - `typescript/src/combat/benchmark/types.ts` [new]
  - `typescript/src/combat/benchmark/report.ts` [new]
  - `typescript/src/combat/benchmark/analysis.ts` [new]
  - `typescript/src/combat/benchmark/cell_runner.ts` [new]
  - `typescript/src/combat/benchmark/cell_worker.ts` [new]
  - `typescript/src/combat/benchmark/encounters.ts` [new]
  - `typescript/src/combat/benchmark/runner.ts` [new]
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/combat/benchmark/*.ts; npm.cmd run verify -- --gates typecheck,lint`
- **Wave / Final Gate:** None
- **Model:** `inherit`

- [x] Create `types.ts` holding all shared benchmark types & constants (`EncounterKind`, `ENCOUNTER_KINDS`, `STANDARD_MONSTER_PARTY_ROLES`, `DEFAULT_ELITE_ROLE`, `SQUAD_SIZE`, `OutlierThresholds`, `DEFAULT_OUTLIER_THRESHOLDS`, `DEFAULT_LEVELS`, `BenchmarkSortKey`, `BENCHMARK_SORT_KEYS`, `DEFAULT_BENCHMARK_SORT`, `BenchmarkCellResult` with `'component_solo'`, `BenchmarkReport`, `BenchmarkOptions` with `componentSelections`, `ParallelBenchmarkOptions`, `SnapshotCellJob`).
- [x] Create `report.ts` exporting `BUILD_NAME_SEPARATOR = ' · '`, `formatBuildName(selection)` (preserving the `selection.weapons` guard so `undefined` omits `wpn:`), `MAX_ABILITIES_COLUMN_WIDTH = 60` (preserving dirty tree edit), `fmtCvPct`, `fmtAccPct`, `fmtStandardActions`, `formatAlignedMarkdownTable`, and `buildMarkdownSummary` (importing `getCellDpr` from `./analysis`, using headings `# Combat Benchmark` and `## Benchmark Results`). Add a 1-line comment on `BUILD_NAME_SEPARATOR` noting it is the single source of truth for component build display names and intentionally avoids `'|'` so Markdown tables stay valid.
- [x] Create `analysis.ts` moving `getCellDpr`, `baselineKey`, `classifyOutliers`, and `sortBenchmarkCells` from `balance_diagnostics.ts` (exporting `getCellDpr` for `./report`).
- [x] Create `cell_runner.ts` and `cell_worker.ts` moving verbatim from `src/scripts/balance_cell_runner.ts` and `balance_cell_worker.ts`, pointing imports at `./types` (`BenchmarkCellResult`) and `./cell_runner` (breaking the circular import).
- [x] Create `encounters.ts` moving `withUniqueMemberIds`, stock singleton loaders (`getSharedStock`, `getSharedStockMonsters`), `buildStockMonsterSnapshot`, `getAverageStockSquad`, `collectEncounterCellJobsForTeam`, `collectLevelBasedCellJobs`, `collectBuildGroupCellJobs`, `loadBuildsFromBuildGroup`, and `collectBenchmarkCellJobs` (renaming `Shared*`/`LevelBased*`/`BuildGroup*` options to `*BenchmarkOptions`, setting `kind: 'component_solo'`, and computing `const buildName = entry.selection.name ?? formatBuildName(entry.selection)` for `componentSelections` in both job creation and the `catch` warning message).
- [x] Create `runner.ts` with top-down `prepareBenchmarkRun` and `finalizeBenchmarkReport` helpers shared by `runBenchmark` and `runBenchmarkParallel`, resolving worker path via `path.resolve(__dirname, 'cell_worker.js')` and guarding `worker_threads` launch with `__filename.endsWith('.js') && fs.existsSync(workerScriptPath)`.

---

### Step 3: Migrate Callers & Tests to New Layout
- **Contracts:** `§2.3, §2.4`
- **Files:**
  - `typescript/src/scripts/run_benchmark_combats.ts`
  - `typescript/src/scripts/run_benchmark_combats.test.ts` [new]
  - `typescript/src/scripts/profile_benchmark_combats.ts`
  - `typescript/src/scripts/profile_benchmark_combats.test.ts`
  - `typescript/src/combat/benchmark/benchmark.test.ts` [new]
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/scripts/run_benchmark_combats.ts src/scripts/run_benchmark_combats.test.ts src/scripts/profile_benchmark_combats.ts src/scripts/profile_benchmark_combats.test.ts src/combat/benchmark/benchmark.test.ts; npx.cmd vitest run src/combat/benchmark/benchmark.test.ts src/scripts/run_benchmark_combats.test.ts src/scripts/profile_benchmark_combats.test.ts`
- **Wave / Final Gate:** None
- **Model:** `inherit`

- [x] Update `typescript/src/scripts/run_benchmark_combats.ts` to import from `@src/builds/components/combinations` and `@src/combat/benchmark/{types,runner,analysis,report}`, rename `--max-cells` → `--max-combinations`, inline and export the pure CLI parsers listed in `§2.4`, use `flags.attributes` / `Invalid --attributes value`, pass `componentSelections` to `runBenchmarkParallel`, call `sortBenchmarkCells`, and preserve `if (require.main === module)`.
- [x] Update `typescript/src/scripts/profile_benchmark_combats.ts` and `profile_benchmark_combats.test.ts` to import `BenchmarkCellResult`, `BenchmarkReport`, `runBenchmark`, and `DEFAULT_OUTLIER_THRESHOLDS` from `@src/combat/benchmark/types` and `@src/combat/benchmark/runner`.
- [x] Create `typescript/src/combat/benchmark/benchmark.test.ts` migrating all non-CLI `describe` blocks from `balance_diagnostics.test.ts` (`classifyOutliers`, `withUniqueMemberIds`, `randomizeTeamSizes`, `runBenchmark`, `buildMarkdownSummary` asserting `# Combat Benchmark` / `## Benchmark Results`, `sortBenchmarkCells`) and adding `formatBuildName` assertions (`'Fighter · wpn:Axes'` with `weaponGroup`, fallback `'handaxe+greataxe'` without `weaponGroup`, `'none'` for empty `weapons: []`, and omitting `wpn:` when `weapons` is `undefined`).
- [x] Create `typescript/src/scripts/run_benchmark_combats.test.ts` covering `parseEncounterKind`, `parseMonsterRoles`, `parseBenchmarkSort`, `parseArchetypeTuple`, `hasComponentCombinationFlag`, `parseComponentCombinationFlags` (including `'all'`, `attributes` → `focusAttributes`, `Invalid --attributes value`, `maxCombinations`, and `--feats "all"` rejection), and `formatComponentList`.

---

### Step 4: Delete Legacy Files, Run Negative Gates & Full Verification
- **Contracts:** `§1`
- **Files:**
  - `typescript/src/builds/components/matrix.ts` [delete]
  - `typescript/src/builds/components/matrix.test.ts` [delete]
  - `typescript/src/scripts/balance_diagnostics.ts` [delete]
  - `typescript/src/scripts/balance_diagnostics.test.ts` [delete]
  - `typescript/src/scripts/balance_cell_runner.ts` [delete]
  - `typescript/src/scripts/balance_cell_worker.ts` [delete]
- **Worker Gate:** None (final inline gate)
- **Wave / Final Gate:** Negative `rg` gates + `npm.cmd run build` + compiled CLI smoke (including worker pool path) + `npm.cmd run verify`
- **Model:** `inherit`

- [x] Delete the 6 legacy files listed above.
- [x] Run negative `rg` gates (all must return 0 matches):
  - `rg -n 'balance_diagnostics|balance_cell_runner|balance_cell_worker|components/matrix|buildMatrixDisplayName|weaponGroupLabels' . --glob '!node_modules' --glob '!dist' --glob '!rust/target' --glob '!.agent/planning/**'`
  - `rg -n 'BalanceMatrix|runBalanceMatrix|BalanceCellResult|BalanceSortKey|BALANCE_SORT_KEYS|DEFAULT_BALANCE_SORT|parseBalanceSort|sortBalanceCells|matrix_solo|matrixSpecs|max-cells|maxCells|Invalid --focus value|Balance Diagnostics Matrix|## Matrix Results' typescript/src/`
- [x] Run `Set-Location typescript; npm.cmd run build; npm.cmd run benchmark_combats -- --list-components; npm.cmd run benchmark_combats -- --classes fighter --levels 5 --weapons all --iterations 5 --seed 42 --encounter solo_elite --workers 2` (confirms compiled `dist/combat/benchmark/cell_worker.js` loads and executes in worker threads, and prints `Fighter · wpn:Axes` inside a valid Markdown table).
- [x] Run full gate: `Set-Location typescript; npm.cmd run verify`.
- [x] Update `benchmark_architecture_refactor_reference.md` `Status:` to `Completed (<commit>)` and mark all checkboxes done via `npm.cmd run plan:check -- --all .agent/planning/benchmark_architecture_refactor.md`.

---

## §4 Retrospective

### What Went Well

- **Pre-grounded contracts eliminated design churn:** Having the exact import DAG (`§2.3`), ESLint flat-config split (`§2.1`), exported signatures (`§2.2`–`§2.4`), and negative `rg` gates specified upfront meant zero circular imports, zero lint errors/warnings, and 0 stray legacy references on the first pass.
- **Inline execution with warm context was fast and clean:** Steps 1–3 passed their targeted gates immediately (`combinations.test.ts` 6/6, Step 2 `typecheck` + `lint` 0 errors, Step 3 43/43 tests), and full `verify` passed 438/438 test suites (1,426/1,426 tests), `eol`, all lock checks, `validate:stamina`, `validate:monsters`, and `lint:latex`.
- **Dirty-tree & edge-case invariants were preserved:** Calling out `MAX_ABILITIES_COLUMN_WIDTH = 60` in `§0` and the `selection.weapons` guard in `§2.3` prevented accidental regressions during the file split.
- **Deterministic helper scripts saved turns:** `npm.cmd run plan:check -- --all` updated all 19 checkboxes cleanly in one call, and the negative `rg` gates provided immediate binary verification that no legacy symbols remained.

### What Went Poorly

- **Rejected `read_file` slices on `balance_diagnostics.ts`:** Even though `balance_diagnostics.ts` was 1,180 LOC, attempting two parallel 600-line slices (`1–600`, `601–1250`) hit the Rise pre-tool hook's strict 400-line cap, wasting a turn and triggering the `[Budget Guard] Repeated read_file churn` warning before re-reading in 400-line chunks.
- **Planned worker-pool smoke test only produced 1 runnable cell:** `--classes fighter --levels 5 --weapons all --iterations 5 --seed 42 --encounter solo_elite --workers 2` failed to load 11 of 12 weapon groups (`Could not add fifth weapon '...'`), leaving only 1 runnable cell (`Fighter · wpn:Armor weapons`). Because `canUseWorkers` requires `jobs.length > 1`, `dist/combat/benchmark/cell_worker.js` was never actually spawned by the planned command; a second 2-cell smoke test (`--classes fighter,wizard --levels 5 ... --workers 2`) was needed to verify real worker-pool execution.
- **Unchecked domain literal in a new test:** In `benchmark.test.ts`, the new `formatBuildName` test used `'Sage'` (not a valid `ClassArchetype`), causing the only `typecheck` failure in the full `verify` run and requiring an extra fix-and-reverify cycle. Step 3's worker gate ran `prettier` + `vitest` without `typecheck`, so the error surfaced late.

### Opportunities for Future Work

#### Rise Combat Simulation & Benchmark Tooling

- **Weapon-group loadouts vs. weapon slot limits:** 11 of 12 `--weapons all` groups fail to load for a Level 5 Fighter with `"Could not add fifth weapon '...'"`. Cap/filter weapon-group loadouts to the build's slot limit (or group them into representative sub-loadouts) so `--weapons all` produces runnable cells across all weapon groups instead of warning and dropping 11/12.
- **Unit test coverage for `componentSelections` in `encounters.ts`:** `benchmark.test.ts` covers `stock`, `outliers`, and `levels`, but `kind: 'component_solo'` and its load-failure warning path (using `formatBuildName`) are currently only exercised by the CLI smoke test.
- **Direct test coverage for worker-pool `DicePool` rehydration:** `cell_worker.ts`'s `rehydrateDicePools` and `worker_threads` dispatch path have no unit tests; exporting/testing `rehydrateDicePools` directly would protect against silent serialization bugs that `vitest` running on TS source won't catch.
- **Surface load-failure counts in the Markdown header:** The smoke test printed `Compatibility warnings: 1` while 11 component builds failed to load in `## Warnings`. Adding a `Load failures` count (or optional `--strict` flag) to the summary header makes partial runs immediately obvious.

#### Rules & Skills (`user_global`, `create-project-plan`, `project-plan`)

- **Reconcile the read-slice limit wording with the pre-tool hook:** The global rule advises `> 400–500` lines and "2 parallel full reads if needing most of a `~1–1.6k`-line file", while the Rise hook strictly enforces ≤ 400 lines per `read_file`. Stating the hard 400-line cap in Rise's `project-plan` / rules prevents wasted rejected reads.
- **Require smoke tests to prove non-fallback execution:** In `create-project-plan`, when a smoke test is meant to exercise a guarded path (e.g. `workers > 1 && jobs.length > 1`), require the plan to verify both the input yields enough jobs and the output proves the branch ran — not just that the flag was passed.
- **Include `typecheck` in test-authoring step gates:** Adding `typecheck` to Step 3's worker gate (when creating new `*.test.ts` files with string-union domain types like `ClassArchetype`) would have caught the `'Sage'` literal in ~7s instead of during the full Step 4 `verify` pass.
- **Ground new test fixture literals in the plan:** When a plan adds new unit tests using narrow string unions (`ClassArchetype`, `CanonicalWeaponName`, etc.), either reuse existing fixture values verbatim or cite the defining types file so implementers don't invent plausible but invalid literals.

# Reference Ledger: Benchmark & Build-Component Architecture Refactor

- **Status:** Completed (uncommitted on `d897c0ef3`)
- **Plan Date:** 2027-01-01
- **Baseline `HEAD`:** `Rise` `d897c0ef3` (`add combinatorial options`); dirty tree: `M typescript/src/scripts/balance_diagnostics.ts` (`MAX_ABILITIES_COLUMN_WIDTH = 80` → `60` at L923)
- **Summary:** Standalone architectural evidence ledger for moving combat benchmark orchestration out of `typescript/src/scripts/` into an acyclic `typescript/src/combat/benchmark/` package, stripping CLI parsing / `WeakMap` state / display naming out of `typescript/src/builds/components/matrix.ts` into `combinations.ts`, and enforcing the boundary via ESLint. Retain permanently even if the paired plan is later deleted.

---

## 1. Canonical Domain / Spec Citations

N/A — pure software architecture refactor with zero changes to Rise game mechanics, combat math, RNG, or build-composition rules.

## 2. Grounded Codebase Snapshot (`HEAD`)

| File | Lines | Key Symbols / Verified Behavior |
| --- | ---: | --- |
| `typescript/src/scripts/run_benchmark_combats.ts` | 196 | CLI entrypoint (`commander`); maps `--attributes` → `focus` (L98, L141); referenced by `typescript/package.json:37` (`benchmark_combats`) |
| `typescript/src/scripts/balance_diagnostics.ts` | 1,180 | Fuses types, `classifyOutliers` (L234), `collectBalanceCellJobs` (L314), `runBalanceMatrix` (L384), `runBalanceMatrixParallel` (L527), worker pool, job builders (L656–L907), formatters (`MAX_ABILITIES_COLUMN_WIDTH = 60` dirty at L923), `sortBalanceCells` (L1051), `buildMarkdownSummary` (L1110). Imports & re-exports `balance_cell_runner.ts` (L19–L21). |
| `typescript/src/scripts/balance_cell_runner.ts` | 154 | `SnapshotCellJob`, `buildCellFromResult`, `runSnapshotCell`; imports types `BalanceCellResult`, `EncounterKind` back from `balance_diagnostics.ts` (L10) — circular import |
| `typescript/src/scripts/balance_cell_worker.ts` | 75 | `rehydrateDicePools`, `worker_threads` loop; imports `balance_cell_runner.ts` (L3); resolved as `path.resolve(__dirname, 'balance_cell_worker.js')` in `balance_diagnostics.ts:560` |
| `typescript/src/scripts/balance_diagnostics.test.ts` | 801 | Tests `classifyOutliers`, `withUniqueMemberIds`, `randomizeTeamSizes`, `parseMonsterRoles`, `parseEncounterKind`, `runBalanceMatrix`, `buildMarkdownSummary`, `parseBalanceSort`, `sortBalanceCells` |
| `typescript/src/scripts/profile_benchmark_combats.ts` | 352 | Imports `BalanceCellResult`, `BalanceMatrixReport`, `runBalanceMatrix` from `./balance_diagnostics` (L5) |
| `typescript/src/scripts/profile_benchmark_combats.test.ts` | 147 | Imports `BalanceCellResult`, `BalanceMatrixReport`, `DEFAULT_OUTLIER_THRESHOLDS` from `./balance_diagnostics` (L2, L9) |
| `typescript/src/builds/components/matrix.ts` | 420 | Bundles CLI parsers (`parseComponentMatrixFlags`, `parseArchetypeTuple`, `parseFocusList`, `parseWeaponGroups`, `parseFeatGroups`, `hasComponentMatrixFlag`, `formatComponentList`), hidden `weaponGroupLabels` `WeakMap` (L132, L188, L282), `buildMatrixDisplayName` with `' \| '` separator (L280–L296), and `expandComponentMatrix` (L302) |
| `typescript/src/builds/components/matrix.test.ts` | 125 | Asserts `e.selection.name === 'Fighter \| wpn:Axes'` (L118), 15 focus pairs, 10 archetypes per class, 12 weapon groups, 32 ability sources, `--feats "all"` error |
| `typescript/src/builds/components/types.ts` | 59 | `StockClass`, `ArmorTier`, `BuildComponentSelection`, `StockClassPreset` |
| `typescript/eslint.config.mjs` | 192 | `NO_BUILDS_IMPORT_PATTERN` (L11–L14) applied to `src/combat/**/*.ts` (L63–L70); `no-restricted-syntax` forbids `Math.random` & `setCurrentCharacterSheet` (L71–L86) |

**Pre-tested negative `rg` gate on `HEAD`:**
- `rg -n 'balance_diagnostics|balance_cell_runner|balance_cell_worker|components/matrix|buildMatrixDisplayName|weaponGroupLabels' . --glob '!node_modules' --glob '!dist' --glob '!rust/target'` → 17 matches across 8 files (`matrix.ts`, `balance_diagnostics.ts`, `balance_diagnostics.test.ts`, `balance_cell_worker.ts`, `balance_cell_runner.ts`, `run_benchmark_combats.ts`, `profile_benchmark_combats.ts`, `profile_benchmark_combats.test.ts`).
- `rg -n 'Invalid --focus value' typescript/src/` → 1 match (`matrix.ts:67`).
- `rg -n 'builds/components/' typescript/src/` confirms all 11 `character_sheet/stock_characters/*.ts` files import only `apply_preset.ts` (zero touch needed).

**Baseline verify run (`HEAD` `d897c0ef3`):** `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` → all 4 PASS (13s; 604 LF files, 0 typecheck errors, 0 lint errors/warnings).

## 3. Enforcement-Tier Decisions

| Concern / Invariant | Chosen Tier | Why This Tier |
| --- | --- | --- |
| Non-benchmark `src/combat/` must not import `src/builds/` | `ESLint` (`eslint.config.mjs`) | Existing repo convention; exempt only `src/combat/benchmark/**/*.ts` while keeping `Math.random` / singleton guards active |
| `src/builds/components/` must not import `src/combat/benchmark/` or `commander` | `ESLint` (`eslint.config.mjs`) | Blocks CLI parsing and benchmark display logic from creeping back into build composition |
| `weaponGroup` preserved without `WeakMap` identity coupling | `Type` + unit test (`combinations.test.ts`, `benchmark.test.ts`) | Explicit `WeaponLoadout` / `BuildComponentSelection.weaponGroup` eliminates silent fallback on cloned arrays |
| No dangling references to retired filenames or symbols | `verify` / negative `rg` gate | Guarantees clean cutover with zero dead shims |

## 4. Replacement Equivalence Matrix

| Old (`X`) | New (`Y`) | Behavioral Diff / Edge Cases | Parity / Gate |
| --- | --- | --- | --- |
| `src/builds/components/matrix.ts` (`expandComponentMatrix`, `weaponGroupLabels` `WeakMap`, `buildMatrixDisplayName`) | `src/builds/components/combinations.ts` (`expandComponentCombinations`, explicit `WeaponLoadout` / `selection.weaponGroup`, `focusAttributes`, `maxCombinations`) + `src/combat/benchmark/report.ts` (`formatBuildName`, `BUILD_NAME_SEPARATOR = ' · '`) | `combinations.ts` leaves `selection.name` `undefined` (so `composeBuildSpec` fallback applies if used directly without `formatBuildName`). `formatBuildName` preserves the `selection.weapons` guard so `undefined` omits `wpn:`, and switches `' \| '` → `' · '` to stop breaking Markdown table columns. `encounters.ts` resolves `entry.selection.name ?? formatBuildName(entry.selection)` for both `buildName` and load-failure warnings, producing `'Fighter · wpn:Axes'`. Cloned weapon arrays no longer lose `weaponGroup`. | `combinations.test.ts` + `benchmark.test.ts` (`formatBuildName` parity assertions) + compiled CLI smoke |
| `matrix.ts` CLI parsers (`parseComponentMatrixFlags`, `parseArchetypeTuple`, `formatComponentList`) | `src/scripts/run_benchmark_combats.ts` exported pure helpers | Renames `--max-cells` → `--max-combinations`, `flags.focus` → `flags.attributes`, `ComponentCombinationOptions.focus` → `focusAttributes`, and fixes error string `Invalid --focus value` → `Invalid --attributes value`. All other parsing semantics identical. | `run_benchmark_combats.test.ts` |
| `src/scripts/balance_diagnostics.ts` + `balance_cell_runner.ts` + `balance_cell_worker.ts` (circular import) | `src/combat/benchmark/{types,analysis,report,cell_runner,cell_worker,encounters,runner}.ts` (strict DAG) | Standardizes all symbols/headings on `benchmark` (`BenchmarkCellResult`, `BenchmarkReport`, `BenchmarkOptions`, `ParallelBenchmarkOptions`, `BenchmarkSortKey`, `BENCHMARK_SORT_KEYS`, `DEFAULT_BENCHMARK_SORT`, `parseBenchmarkSort`, `sortBenchmarkCells`, `runBenchmark`, `runBenchmarkParallel`, `kind: 'component_solo'`, `componentSelections`, `# Combat Benchmark`, `## Benchmark Results`). `runBenchmark` and `runBenchmarkParallel` share `prepareBenchmarkRun`/`finalizeBenchmarkReport`. Preserves `MAX_ABILITIES_COLUMN_WIDTH = 60`. | `benchmark.test.ts` (migrated 801-LOC suite) + `profile_benchmark_combats.test.ts` + compiled `--workers 2` smoke |

## 5. Helper-Body & Cross-Ref Spot-Checks

- `weaponGroupLabels` at `matrix.ts:132,188,282`: module-level `WeakMap` populated only as a side effect of `getAllWeaponGroupLoadouts()` and read by object identity inside `buildMatrixDisplayName`. Replaced by explicit `WeaponLoadout.group` → `BuildComponentSelection.weaponGroup`.
- `balance_diagnostics.ts:560` worker resolution: `path.resolve(__dirname, 'balance_cell_worker.js')` guarded by `__filename.endsWith('.js') && fs.existsSync(workerScriptPath)`. Must be updated to `'cell_worker.js'` inside `src/combat/benchmark/runner.ts`.
- `typescript/scripts/run_compiled.mjs:92–96`: resolves only the CLI entry inside `dist/scripts/`; `src/combat/benchmark/cell_worker.ts` compiles naturally to `dist/combat/benchmark/cell_worker.js`.
- `typescript/package.json:37`: `"benchmark_combats": "node scripts/run_compiled.mjs run_benchmark_combats"` — unchanged because `run_benchmark_combats.ts` stays in `src/scripts/`.
- `matrix.test.ts:118`: exact assertion `e.selection.name === 'Fighter | wpn:Axes'` splits cleanly into `e.selection.weaponGroup === 'Axes'` (`combinations.test.ts`) and `formatBuildName(e.selection) === 'Fighter | wpn:Axes'` (`benchmark.test.ts`).
- `balance_diagnostics.ts:923`: dirty working-tree change `MAX_ABILITIES_COLUMN_WIDTH = 60` (vs `80` at `HEAD`) must be preserved in `src/combat/benchmark/report.ts`.
- `.agent/planning/composable_build_components_reference.md:32`: historical note explaining why `matrix.ts` was originally placed in `src/builds/components/` (to avoid growing `balance_diagnostics.ts` beyond 1,141 LOC).

## 6. Prior-Art / Cross-Repo Pitfalls

- `eslint.config.mjs:63–70` previously applied `NO_BUILDS_IMPORT_PATTERN` across all of `src/combat/**/*.ts`. Placing `benchmark/` under `src/combat/` without exempting `src/combat/benchmark/**/*.ts` would fail lint immediately on `@src/builds/*` imports in `encounters.ts` and `types.ts`.
- `balance_diagnostics.ts` and `balance_cell_runner.ts` had a circular import (value import one way, type import back); placing shared contracts in `src/combat/benchmark/types.ts` breaks it cleanly.
- Do not forget to update worker thread script filename (`cell_worker.js`) and test compiled mode (`npm.cmd run build` + `--workers 2`) because `vitest` runs from `.ts` source and silently skips the worker-thread branch (`__filename.endsWith('.js')`).

## 7. Key Trade-Offs, Rejected Alternatives & Multi-Part Headroom

- **Pre-tested negative `rg` gate additions (`HEAD`):**
  - `rg -n "BalanceMatrix|runBalanceMatrix|matrix_solo|matrixSpecs|DEFAULT_BALANCE_SORT|BALANCE_SORT_KEYS|parseBalanceSort" typescript/src/ --glob "!*.md"` → hits only `balance_diagnostics.ts`, `balance_diagnostics.test.ts`, `run_benchmark_combats.ts`, `profile_benchmark_combats.ts`, `profile_benchmark_combats.test.ts`.
  - `rg -n "max-cells|maxCells|Matrix Results|Balance Diagnostics Matrix" typescript/src/ --glob "!*.md"` → hits only `matrix.ts`, `matrix.test.ts`, `balance_diagnostics.ts`, `balance_diagnostics.test.ts`, `run_benchmark_combats.ts`.
- **Decisions:**
  - `typescript/src/combat/benchmark/` over `src/benchmark/` or `src/scripts/benchmark/` — user preference to keep combat simulation benchmarking co-located under `src/combat/`, with a scoped ESLint exception for `benchmark/` only.
  - Clean cutover over deprecated re-export shims — only 4 internal files (all in `src/scripts/`) import the legacy paths and 0 external callers exist.
  - Change `BUILD_NAME_SEPARATOR` from `' | '` to `' · '` immediately — `' | '` collides with the Markdown table column delimiter in `formatAlignedMarkdownTable` (`balance_diagnostics.ts:1022`), breaking rendered tables.
  - Standardize on `benchmark` everywhere (rather than keeping `BalanceMatrix*` / `'matrix_solo'` / `# Balance Diagnostics Matrix`) — user explicitly prioritized maximal consistency and readability over schema/caller stability, and every reference lives inside the 4 files already being edited or replaced.
  - Align CLI flags and option types (`--max-cells` → `--max-combinations`, `maxCells` → `maxCombinations`, `flags.focus` → `flags.attributes`, `ComponentCombinationOptions.focus` → `focusAttributes`) — matches `combinations.ts`, `--attributes`, and `BuildComponentSelection.focusAttributes`.
  - Keep `getCellDpr` in `analysis.ts` and import it from `report.ts` — keeps the DAG strictly acyclic without duplicating DPR selection logic or adding an extra tiny utility file.
  - Add ESLint boundary rule blocking `commander` and `combat/benchmark` imports in `src/builds/components/` — prevents drift back into monolithic coupling.
- **Post-Refactor LOC Breakdown (approximate):**
  - `balance_diagnostics.ts` (1,180) + `balance_cell_runner.ts` (154) + `balance_cell_worker.ts` (75) = 1,409 LOC → 7 focused modules totaling ~1,380 LOC (`types.ts` ~130, `analysis.ts` ~170, `report.ts` ~220, `cell_runner.ts` ~150, `cell_worker.ts` ~75, `encounters.ts` ~460, `runner.ts` ~175).
  - `matrix.ts` (420) → `combinations.ts` (~210) + CLI parsers in `run_benchmark_combats.ts` (~410 total, combining existing 196 LOC + ~180 LOC from `matrix.ts` + ~30 LOC from `balance_diagnostics.ts`).

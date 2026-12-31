# Reference Ledger: Standardized Compiled Script Runner

- **Status:** Completed (uncommitted; pre-existing syntax error in `src/scripts/audit_rules_coverage.test.ts:133` from `7857c03b2`)
- **Plan Date:** 2026-12-30
- **Execution `HEAD`:** `Rise` `7857c03b2` (`remove slow tests`, one commit past baseline `5f8f3d757674afb6d9697293b6c4d3bc05b7fb6c`); pre-existing syntax error in `typescript/src/scripts/audit_rules_coverage.test.ts:133` (extra `});`).
- **Baseline `HEAD`:** `Rise` `5f8f3d757674afb6d9697293b6c4d3bc05b7fb6c` (`fix balance diagnostic tests`); Node `v24.13.0`; pre-existing dirty files (unrelated): `M typescript/src/character_sheet/stock_characters.test.ts`, `M typescript/src/scripts/audit_rules.test.ts`, `M typescript/src/scripts/audit_rules_coverage.test.ts`.
- **Summary:** Replaces the single-script `typescript/scripts/run_benchmark_combats.mjs` wrapper with one generic, stamp-cached, linted, JSDoc-documented, and unit-tested launcher (`typescript/scripts/run_compiled.mjs`), adds `npm run build` / `npm run run:compiled`, replaces raw `tsc --incremental` in `bin/rtgen:8` with `npm run build`, removes duplicate `balance:matrix`, migrates 13 CPU-heavy or repeated `package.json` scripts off `tsx` (leaving 24 quick/source-reading CLIs on `tsx`), and extends `lint`, `prettier`, `prettier:check`, and `verify.ts` (`eol`, `lint`, `prettier-check`) to cover `scripts/**/*.mjs`. Retain permanently even if the paired plan is later deleted.

---

## 1. Canonical Domain / Spec Citations

`N/A` — build/tooling infrastructure change; no tabletop RPG rules or `.tex` rulebook semantics are affected.

---

## 2. Grounded Codebase Snapshot (`HEAD`)

| File | Lines | Key Symbols / Verified Behavior |
| --- | ---: | --- |
| `typescript/scripts/run_benchmark_combats.mjs` | 71 | One-off wrapper hardcoded to `dist/scripts/run_benchmark_combats.js`; checks mtime against entry JS rather than a build stamp; fails `prettier --check` |
| `typescript/package.json` | 81 | `47` scripts total (`9` tooling/test, `24` quick/source-reading `tsx`, `13` CPU-heavy/repeated, `1` duplicate `balance:matrix`); `clean` removes `dist` and `tsconfig.tsbuildinfo`; `lint`/`prettier`/`prettier:check` only target `src/**/*.ts` |
| `typescript/tsconfig.json` | 78 | `target: ES2021`, `module: commonjs`, `outDir: ./dist`, `rootDir: ./src`, `paths: { "@src/*": ["./src/*"] }` (1,258 `@src/` matches in `src/`); `src/` contains 3 `enum` declarations (`SkillCategory`, `StandardWeapon`, `CombatStepStatus`) |
| `typescript/tsconfig.test.json` | 11 | `extends: ./tsconfig.json`, `module: ESNext`, `moduleResolution: bundler`, `noEmit: true`; does not enable `allowJs` |
| `typescript/vitest.config.ts` | 16 | `test.include: ['src/**/*.test.ts']` — Vitest does not discover tests inside `typescript/scripts/` |
| `typescript/eslint.config.mjs` | 180 | Already matches `**/*.{js,mjs,cjs,ts,tsx}` with `globals.node` |
| `typescript/.prettierrc.yaml` | 10 | `arrowParens: always`, `printWidth: 100`, `singleQuote: true`, `trailingComma: all`, `endOfLine: lf`, plugin `prettier-plugin-curly` |
| `typescript/src/scripts/verify.ts` | 1,327 | `checkRepoEol` (`:688`) scans `['typescript/src', '.agent', 'bin']` (misses `typescript/scripts`); `runLintGate` (`:999`) & `runPrettierCheckGate` (`:1041`) only target `src/**/*.ts`; `runValidateStaminaGate` (`:1129`) & `runValidateMonstersGate` (`:1152`) invoke `runTsxScript` |
| `typescript/src/scripts/verify.test.ts` | 472 | `describe('checkRepoEol')` at `:187-219` asserts `expect(result.totalChecked).toBe(5)` (`:217`) and exact CRLF list `['typescript/src/crlf.ts', '.agent/note.md']` (`:218`) |
| `typescript/src/scripts/balance_diagnostics.ts` | 941 | `runBalanceMatrixParallel` (`:537-547`) enables `worker_threads` only when `__filename.endsWith('.js') && fs.existsSync(workerScriptPath)` (`balance_cell_worker.js`) |
| `character_sheet/sheet_worker.py` | — | Line `5` reads `../typescript/dist/character_sheet/sheet_worker.js` directly (external consumer requiring `dist/` layout preservation) |
| `.gitignore` | 249 | Already ignores `typescript/dist/` (`:236`) and `typescript/tsconfig.tsbuildinfo` (`:229`) |
| `bin/rtgen` / `bin/rtgen.ps1` | — | `bin/rtgen:8` runs raw `tsc --incremental; or exit 1` right before `npm run validate_stamina` (`:9`) without `tsc-alias` or updating `.build-stamp`; `bin/rtgen` invokes `npm run generate_latex` 27 times sequentially; `bin/rtgen.ps1` loops over tasks invoking `npm run generate_latex` |

### Measured `tsx` vs. Compiled `node dist/` Baseline (`HEAD`)

| Script | `tsx` | `node dist/` | Delta | Exit |
| --- | ---: | ---: | ---: | --- |
| `validate_stamina` | 1,354 ms | 984 ms | −27% (−370 ms) | 0 / 0 |
| `validate_monsters` | 2,618 ms | 1,713 ms | −35% (−905 ms) | 0 / 0 |
| `validate_spells --all` | 1,095 ms | 531 ms | −52% (−564 ms) | 0 / 0 |
| `generate_latex -t modules` | 1,336 ms | 602 ms | −55% (−734 ms) | 0 / 0 |
| `player_self_hit_rate` | 8,526 ms | 6,279 ms | −26% (−2,247 ms) | 0 / 0 |
| `determine_damage_scaling` | 1,413 ms | 736 ms | −48% (−677 ms) | 0 / 0 |
| `determine_power_scaling` | 1,433 ms | 838 ms | −42% (−595 ms) | 0 / 0 |
| `run_benchmark_combats` *(from `benchmark_combats_perf_reference.md`, pre-opt)* | 21,710 ms | 13,319 ms | −39% (−8,391 ms) | 0 / 0 |

### Pre-Tested Negative `rg` Targets (`HEAD`)

- `rg -n "run_benchmark_combats\.mjs" typescript .agent/rules .agent/skills` → matches `typescript/package.json:36` (expected `0` after migration).
- `rg -n "balance:matrix" typescript .agent/rules .agent/skills bin` → matches `typescript/package.json:35` (expected `0` after removal).
- `rg -n "tsc --incremental" bin/rtgen` → matched line 6 (`monster_ui`) and line 8 (`typescript/`). After updating line 8 to `npm run build`, only line 6 remains (expected; `monster_ui` was out of scope).

### `package.json` Script Partition (`47` total → `48` total)

| Category | Count | Scripts |
| --- | ---: | --- |
| Added | +2 | `build`, `run:compiled` |
| Removed | −1 | `balance:matrix` |
| Migrated to `run_compiled.mjs` | 13 | `benchmark_combats`, `generate_latex`, `generate_uncommon_species_classes`, `validate_spells`, `validate_roles`, `validate_scaling`, `validate_stamina`, `validate_monsters`, `player_self_hit_rate`, `damage_scaling`, `power_scaling`, `simulate_fight`, `identify_outliers` |
| Kept on `tsx` | 24 | `audit:rules`, `check:patterns` (reads `.ts` via `__dirname`), `explain_monster`, `extract:armor`, `extract:armor:check`, `extract:feats`, `extract:feats:check`, `extract:materials`, `extract:materials:check`, `extract:weapons`, `extract:weapons:check`, `maneuver_ranks`, `maneuver_roles`, `spell_ranks`, `ritual_ranks`, `spell_roles`, `lint:latex`, `parse_latex_log`, `plan:check`, `verify`, `format_archetype` (reads `.ts` via `__dirname`), `explain_character`, `find_damage_and_injury`, `find_boring_spells` |
| Unchanged tooling/test | 9 | `clean`, `test`, `test:verbose`, `test:watch`, `test:file`, `prettier`, `prettier:check`, `lint`, `typecheck` (`prettier`, `prettier:check`, `lint` globs extended to include `scripts/**/*.mjs`) |

---

## 3. Enforcement-Tier Decisions

| Concern / Invariant | Chosen Tier | Why This Tier |
| --- | --- | --- |
| `dist/` freshness, file-count delta, corrupt stamp, stale `tsconfig.tsbuildinfo`, path-traversal guard | `Script` (`typescript/scripts/run_compiled.mjs`) + unit test (`run_compiled.test.ts`) | Deterministic runtime gate before executing compiled JS; tests verify all invalidation transitions without touching repo `dist/` |
| Formatting, lint, and LF endings for `scripts/**/*.mjs` | `ESLint/Prettier/verify` (`package.json` + `verify.ts`) | Automated check prevents drift that previously left `run_benchmark_combats.mjs` failing `prettier --check` |
| `build` / `run:compiled` usage convention | `Rule` (`.agent/rules/system_prompt.md`, 1 bullet) | Lightweight discoverability for future scripts and agents |

---

## 4. Replacement Equivalence Matrix

| Old (`X`) | New (`Y`) | Behavioral Diff / Edge Cases | Golden Snapshot / Parity Gate |
| --- | --- | --- | --- |
| `node scripts/run_benchmark_combats.mjs` | `node scripts/run_compiled.mjs run_benchmark_combats` | Same `tsc --incremental` + `tsc-alias` + `node dist/scripts/run_benchmark_combats.js` flow, upgraded with `dist/.build-stamp` (`fileCount`, `newestSourceMtimeMs`, `tsconfigMtimeMs`), `!==` mtime comparison (catches rollbacks), `dist/` wipe on `fileCount` decrease (no stale `.js`), `--noEmitOnError`, `--enable-source-maps`, caller `cwd` for target scripts, PID-unique `.tmp` stamp writes, and `..` traversal guard | Cold/warm/stale/rollback/delete/error-exit smoke + `run_compiled.test.ts` |
| `bin/rtgen:8` raw `tsc --incremental; or exit 1` | `npm run build; or exit 1` | Ensures `tsc-alias` and `.build-stamp` stay in sync before `validate_stamina` (`:9`) instead of triggering a second rebuild or leaving unrewritten `@src/` imports | Negative `rg` gate (`0` matches for `tsc --incremental` in `bin/rtgen`) |
| `tsx src/scripts/run_benchmark_combats.ts` (`balance:matrix`) | Removed (`npm run benchmark_combats`) | Single entry point; pass `--workers 1` or `--verbose` when single-threaded debug output is needed | Negative `rg` gate (`0` matches in `typescript`, `.agent/rules`, `.agent/skills`, `bin`) |
| `tsx src/scripts/<name>.ts` for 12 other CPU-heavy/repeated scripts | `node scripts/run_compiled.mjs <name>` | Identical CLI args, stdout/stderr, and exit codes; `generate_uncommon_species_classes.ts:11` (`../../../comprehensive_codex/generated/`) and `validate_stamina.ts:147` (`../../..`) sit at identical depth in `dist/scripts/` as `src/scripts/`; `simulate_fight.ts:77` and `identify_monster_outliers.ts:246` resolve relative to `process.cwd()` | Smoke runs for `validate_spells`, `validate_roles`, `validate_scaling`, `validate_stamina`, `validate_monsters`, `generate_latex -t modules` |

---

## 5. Helper-Body & Cross-Ref Spot-Checks

- `balance_diagnostics.ts:537-547`: uses `path.resolve(__dirname, 'balance_cell_worker.js')` and checks `__filename.endsWith('.js')`. Compiled `dist/scripts/balance_cell_worker.js` is emitted automatically by `tsc -p tsconfig.json`.
- `check_patterns.ts:49` (`path.resolve(__dirname, '..', 'compiler', 'parser', 'patterns')`) and `format_archetype_description.ts:18` (`path.join(__dirname, '../classes/archetypes', ...)`) read `.ts` files relative to `__dirname` and must stay on `tsx`.
- `validate_stamina.ts:51,147,154`: resolves `projectRoot = path.resolve(__dirname, '../../..')` and scans `typescript/src` for `.ts`, so running from `dist/scripts/` behaves identically.
- `generate_latex.ts:1-120`: pure `@src/*` imports + `fs.writeFileSync(outputFilename, latex)` with zero `__dirname` assumptions.
- `build_file_paths.ts:4` (verified previously in `benchmark_combats_perf_reference.md`): `DEFAULT_BUILDS_DIR` resolves `../../data/builds` identically from `dist/builds/`.
- `verify.ts:169-184`: `EOL_TEXT_EXTENSIONS` already includes `.mjs`, so adding `'typescript/scripts'` to `checkRepoEol` (`:688`) is sufficient.
- `verify.ts:1049`: currently hardcodes `'all TS files formatted cleanly'`; update to `'all checked files formatted cleanly'` once `.mjs` is included.
- `esbuild` is not a direct dependency (`Test-Path typescript/node_modules/esbuild` → `False`).

---

## 6. Prior-Art / Cross-Repo Pitfalls

- **`tsc --incremental` silently skips missing outputs & does not prune deletes** (recorded in `benchmark_combats_perf.md:314`): deleting `dist/` outputs while keeping `tsconfig.tsbuildinfo` causes `tsc --incremental` to exit `0` without re-emitting; deleting a `.ts` file leaves its old `.js` in `dist/`. Deleting `tsconfig.tsbuildinfo` on missing/corrupt stamp, missing entry, or `forceBuild`, and wiping `dist/` + `tsconfig.tsbuildinfo` on `fileCount` decrease, closes both gaps.
- **`tsc` emits JS on type errors by default:** Without `--noEmitOnError`, a failed compile still overwrites `dist/` (affecting direct consumers like `sheet_worker.py`). Passing `--noEmitOnError` avoids partial/broken emits.
- **Entry-file mtime trap & rollback blind spot** (`run_benchmark_combats.mjs:33-43`): comparing `src/**/*.ts` mtimes against one entry JS file causes perpetual rebuilds on unrelated edits; using `>` instead of `!==` misses `git checkout`/rollback mtime decreases.
- **Node 24 native type-stripping is inapplicable**: `src/` contains 3 `enum` declarations and 1,258 `@src/*` path-alias references that Node's built-in type-stripping does not resolve.
- **Source maps generated but unused by default**: `tsconfig.json` sets `"sourceMap": true`, so passing `--enable-source-maps` to target scripts preserves `.ts` line numbers in stack traces (no runtime penalty on the happy path).

---

## 7. Key Trade-Offs, Rejected Alternatives & Multi-Part Headroom

- **Generic `scripts/run_compiled.mjs` + `dist/.build-stamp` (chosen)** over:
  - *Unconditional `npm run build && node dist/...`*: rejected because warm `tsc --incremental` takes ~4.5s on every invocation even with zero source edits.
  - *`esbuild` runner/bundler*: rejected because it adds a new direct devDependency and needs extra wiring for `worker_threads` (`balance_cell_worker.js`) while `tsc` is already required for `character_sheet/sheet_worker.py`.
  - *Keeping per-script `.mjs` wrappers*: rejected as duplicated, unscalable boilerplate.
  - *Switching `verify.ts` internal validators off `runTsxScript`*: rejected so `npm run verify` remains read-only with respect to `dist/` and avoids triggering a cold build during targeted checks.
  - *Enabling `allowJs` in `tsconfig.test.json` / adding `run_compiled.d.ts`*: deferred in favor of JSDoc `@typedef`/`@param`/`@returns` in `run_compiled.mjs` to avoid altering `tsconfig.test.json`.
  - *Refactoring the 27-run `generate_latex` loops in `bin/rtgen` / `bin/rtgen.ps1`*: deferred as a follow-up (fixing `bin/rtgen:8` raw `tsc --incremental` is included now).
  - *Bumping `tsconfig.json` `target: ES2021` → `ES2022`/`ES2023`*: deferred since `tsconfig.json` changes are out of scope.
- **Deleting `balance:matrix` (chosen)** over keeping a duplicate `tsx` alias: keeps one canonical benchmark command (`benchmark_combats`); `--workers 1` / `--verbose` cover debugging.
- **Multi-Part LOC Headroom:** Single standalone plan; no oversized monoliths touched (`verify.ts` receives a 4-line targeted edit).

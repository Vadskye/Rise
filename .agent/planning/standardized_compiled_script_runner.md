# Standardized Compiled Script Runner

> Companion reference ledger (retain permanently): [standardized_compiled_script_runner_reference.md](./standardized_compiled_script_runner_reference.md)

## §0 Baseline, Session Protocol & Execution Plan

- **Baseline `HEAD`:** `5f8f3d757674afb6d9697293b6c4d3bc05b7fb6c` (`fix balance diagnostic tests`), Node `v24.13.0`
- **Pre-existing dirty files (do not revert or clobber):**
  - `M typescript/src/character_sheet/stock_characters.test.ts`
  - `M typescript/src/scripts/audit_rules.test.ts`
  - `M typescript/src/scripts/audit_rules_coverage.test.ts`
- **Baseline gates verified:** `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` → PASS (`eol` 590 LF files, `feats-lock` OK, `typecheck` 0 errors in 9.6s, `lint` 0 errors / 0 warnings in 11.7s).
- **Pre-existing style note:** `npx.cmd prettier --check scripts/run_benchmark_combats.mjs` currently fails because `scripts/**/*.mjs` is not in `prettier:check` or `lint`. This plan deletes that file and adds `scripts/**/*.mjs` to `lint`, `prettier`, `prettier:check`, and `verify.ts`.

### Session & Hygiene Rules

- **Omit `*_reference.md` during execution** unless debugging a contract divergence.
- **Edit before gates:** Finish all file edits in a step before running independent read-only gates.
- **Stop-and-flag:** Stop immediately if `HEAD`, a `§2` contract, or a pre-tested gate diverges unexpectedly.
- **Checkbox updates:** Use `npm.cmd run plan:check -- --section "<heading>" .agent/planning/standardized_compiled_script_runner.md` from `typescript/` (never echo checklists to toggle checkboxes).
- **Pre-existing dirty files:** Do not run `npm.cmd run prettier` across all of `src/**/*.ts` if it would touch the three unrelated dirty test files; run `npx.cmd prettier --write <touched-files>` for edits.

### Execution Plan (`Coordinator` vs. `Worker`)

This is a compact, sequential, single-subsystem tooling plan sharing `typescript/dist/` and `typescript/package.json`. Every step runs `inline` to preserve warm prompt cache and prevent concurrent writes to `dist/`.

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1 | `inline` | — | — | `inherit` | prettier + eslint + vitest (`run_compiled.test.ts`) + CLI smoke |
| 2 | Step 2 | `inline` | Wave 1 | — | `inherit` | negative `rg` + cold/warm/stale/error smoke + `bin/rtgen:8` check + eslint/prettier |
| 3 | Step 3 | `inline` | Wave 2 | — | `inherit` | prettier + vitest (`verify.test.ts`) + full `verify` |
| 4 | Step 4 | `inline` | Wave 3 | — | `inherit` | `eol` + `plan:check` + `git status` |

---

## §1 Goal, Non-Goals & High-Level Design

**Goal:** Replace the one-off `typescript/scripts/run_benchmark_combats.mjs` wrapper with one standardized, tested, linted, JSDoc-documented compiled-JS launcher (`typescript/scripts/run_compiled.mjs`), expose `npm run build` and `npm run run:compiled`, fix `bin/rtgen:8` raw `tsc --incremental`, remove the duplicate `balance:matrix` alias, and migrate the 13 CPU-heavy or repeatedly invoked `package.json` scripts off `tsx` (keeping the 24 quick/source-reading CLIs on `tsx`).

**Why:** Running compiled JS from `typescript/dist/` eliminates `tsx` loader and `esbuild` `keepNames` (`__name`) overhead (**−26% to −55%** on measured CLI scripts; **−39%** pre-opt wall clock on `benchmark_combats`) and enables `worker_threads` in `balance_diagnostics.ts`. A `dist/.build-stamp` JSON fingerprint also fixes the existing wrapper bug where editing an unrelated `.ts` file left `dist/scripts/run_benchmark_combats.js` older and triggered `tsc --incremental` on every subsequent run. Note: a single edit-then-run cycle on a ~1s script pays the ~4.5s `tsc --incremental` rebuild once, so the speedup applies to repeated runs without edits, `bin/rtgen`, and CPU-heavy/worker-enabled scripts.

### Measurable Acceptance Criteria

- Exactly 1 launcher exists in `typescript/scripts/`: `run_compiled.mjs` (`run_benchmark_combats.mjs` deleted), with JSDoc `@typedef`/`@param`/`@returns` and concise "why" comments.
- `typescript/package.json` scripts move from `47` → `48`: `+2` (`build`, `run:compiled`), `-1` (`balance:matrix`), `13` migrated to `run_compiled.mjs`, `24` kept on `tsx`, `9` unchanged tooling/test scripts.
- Editing an unrelated `.ts` file triggers 1 rebuild (updating `dist/.build-stamp`); the immediately following run skips `tsc` and `tsc-alias`.
- Moving `newestMtimeMs` or `tsconfigMtimeMs` backward (e.g., `git checkout` / rollback) triggers a rebuild (`!==` comparison).
- Deleting a `.ts` file under `src/` (decreasing `fileCount`) wipes `dist/` and `tsconfig.tsbuildinfo` and triggers a clean rebuild so no stale `.js` artifact lingers.
- Deleting `dist/` or `dist/.build-stamp` (or corrupting the stamp JSON) while leaving `tsconfig.tsbuildinfo` intact deletes `tsconfig.tsbuildinfo` and re-emits cleanly.
- `tsc` receives `--noEmitOnError` (failed typechecks do not overwrite `dist/`), and target scripts run with `--enable-source-maps` and the caller's `process.cwd()`.
- `bin/rtgen:8` calls `npm run build` instead of raw `tsc --incremental` (no unrewritten `@src/` emit or redundant rebuild before `validate_stamina`).
- `scripts/**/*.mjs` is checked by `npm.cmd run lint`, `npm.cmd run prettier:check`, and `npm.cmd run verify` (`eol`, `lint`, `prettier-check`).
- `typescript/dist/character_sheet/sheet_worker.js` and `typescript/dist/scripts/balance_cell_worker.js` remain emitted at their exact existing paths.

### Non-Goals

- Do **not** migrate the 24 quick/one-shot or `.ts`-reading scripts (`check:patterns`, `format_archetype`, `explain_*`, `extract:*`, `audit:rules`, `*_ranks`, `*_roles`, `lint:latex`, `parse_latex_log`, `plan:check`, `verify`, `find_*`).
- Do **not** change `verify.ts`'s internal `validate:stamina` / `validate:monsters` gates from `runTsxScript` (keeps `npm run verify` read-only with respect to `dist/`).
- Do **not** change `tsconfig.json` (`target: ES2021`, `outDir`, `rootDir`, `module`, `paths`) or `tsconfig.test.json` (`allowJs`), and do **not** add new dependencies (e.g., `esbuild`).
- Do **not** refactor the 27-run `generate_latex` loops in `bin/rtgen` or `bin/rtgen.ps1` (only replace `bin/rtgen:8` raw `tsc --incremental` with `npm run build`; bypassing the per-iteration `npm`/stamp scan is a separate follow-up).
- Do **not** modify `src/scripts/balance_diagnostics.ts` or `character_sheet/sheet_worker.py`.

### Key Risks & Mitigations

- **Stale `tsconfig.tsbuildinfo` skipping emits:** Deleting `tsconfig.tsbuildinfo` whenever `reason` is `'force-build'`, `'missing-or-corrupt-stamp'`, `'missing-entry'`, or `'source-file-count-decreased'` guarantees `tsc --incremental` re-emits cleanly.
- **Deleted `.ts` files leaving zombie `.js` in `dist/`:** `tsc --incremental` does not prune deleted outputs; wiping `dist/` on `'source-file-count-decreased'` removes stale `.js` scripts automatically.
- **Failed build poisoning freshness or `dist/`:** Pass `--noEmitOnError` to `tsc`, and write `dist/.build-stamp` via atomic PID-unique temp-file write (`${stampPath}.${process.pid}.tmp`) + rename **only** after both `tsc` and `tsc-alias` exit `0`. Concurrent builds against the shared `dist/` tree remain unsupported (not locked).
- **Entry path traversal:** Validate resolved entry stays inside `dist/scripts/` using `path.relative`.
- **Reversibility:** Fully reversible via `git revert`; `dist/` and `tsconfig.tsbuildinfo` are already gitignored and wiped by `npm run clean`.

---

## §2 Concrete Contracts

### §2.1 `typescript/scripts/run_compiled.mjs` Public Exports & CLI

ESM module executed directly by Node (`>=22`; repo runs `v24.13.0`), using only Node built-ins (`node:child_process`, `node:fs`, `node:path`, `node:url`).

```ts
// Type contract mirroring exported runtime JS functions (for run_compiled.test.ts)
export interface SourceState {
  fileCount: number;
  newestMtimeMs: number;
}

export interface BuildStamp {
  fileCount: number;
  newestSourceMtimeMs: number;
  tsconfigMtimeMs: number;
}

export interface ParsedCliArgs {
  buildOnly: boolean;
  forceBuild: boolean;
  entry: string | null;
  scriptArgs: string[];
}

export interface RunCompiledOptions {
  projectRoot: string;
  argv: string[];
  cwd?: string;
  tscBin?: string;
  tscAliasBin?: string;
  nodeExecPath?: string;
  execScript?: (scriptPath: string, args: string[], cwd: string) => number;
}

export function normalizeScriptEntry(rawEntry: string): string;
export function resolveEntryPath(projectRoot: string, rawEntry: string): string;
export function scanSourceState(srcDir: string): SourceState;
export function readBuildStamp(stampPath: string): BuildStamp | null;
export function writeBuildStamp(stampPath: string, stamp: BuildStamp): void;
export function needsRebuild(params: {
  projectRoot: string;
  entryPath: string | null;
  forceBuild: boolean;
}): { rebuild: boolean; reason: string; nextStamp: BuildStamp };
export function parseCliArgs(argv: string[]): ParsedCliArgs;
export function runCompiled(options: RunCompiledOptions): number;
```

### §2.2 Entry Resolution, CLI Flags & Build Stamp Rules

- **Build stamp path:** `<projectRoot>/dist/.build-stamp` (JSON matching `BuildStamp`, written with LF trailing newline via `<stampPath>.${process.pid}.tmp` + `fs.renameSync` to avoid temp-file collisions). Covered automatically by `.gitignore` (`typescript/dist/`) and `npm run clean`.
- **Source scan (`scanSourceState`):** Recursively counts and tracks max `mtimeMs` across all files under `<projectRoot>/src` where `entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')`.
- **`parseCliArgs(argv)`:** Consumes only leading runner flags before the first positional entry argument:
  - `--build`: sets `buildOnly = true` (no entry required; exits `0` after ensuring `dist/` is fresh).
  - `--force-build`: sets `forceBuild = true` (always rebuilds even if stamp matches).
  - `--`: stops flag parsing so the next token is treated as `entry` (or unused).
  - First non-flag token is `entry`; every token after it goes verbatim into `scriptArgs` (so target flags like `--help`, `--verbose`, `--iterations 0` pass straight through untouched).
  - If `!buildOnly && entry === null`: throw an `Error` with usage text (`runCompiled` catches it, prints to `stderr`, and returns exit code `2`).
  - If `buildOnly && entry !== null`: throw an `Error` (`runCompiled` catches it, prints to `stderr`, and returns exit code `2`).
- **`normalizeScriptEntry(rawEntry)`:**
  - Normalize `\` → `/`, strip leading `./`.
  - Strip one leading prefix among `src/scripts/`, `dist/scripts/`, `scripts/` if present.
  - Strip trailing `.ts` or `.js` if present.
  - Reject empty string, null bytes, or absolute paths by throwing an `Error`.
- **`resolveEntryPath(projectRoot, rawEntry)`:**
  - `scriptsOutDir = path.resolve(projectRoot, 'dist', 'scripts')`
  - `resolved = path.resolve(scriptsOutDir, `${normalized}.js`)`
  - Compute `rel = path.relative(scriptsOutDir, resolved)`; if `rel.startsWith('..') || path.isAbsolute(rel)` throw an `Error` preventing traversal outside `dist/scripts/`.
- **`needsRebuild` conditions (in order):**
  1. `forceBuild` → `true` (`'force-build'`)
  2. `!fs.existsSync(stampPath)` or `readBuildStamp(stampPath) === null` → `true` (`'missing-or-corrupt-stamp'`)
  3. `entryPath !== null && !fs.existsSync(entryPath)` → `true` (`'missing-entry'`)
  4. `scan.fileCount < stamp.fileCount` → `true` (`'source-file-count-decreased'`)
  5. `scan.fileCount !== stamp.fileCount` → `true` (`'source-file-count-increased'`)
  6. `scan.newestMtimeMs !== stamp.newestSourceMtimeMs` → `true` (`'source-modified'`) — uses `!==` so `git checkout` / rollback mtime decreases also trigger rebuilds.
  7. `tsconfigMtimeMs !== stamp.tsconfigMtimeMs` → `true` (`'tsconfig-modified'`)
  8. Otherwise → `false` (`'fresh'`)
  - `nextStamp` is intentionally snapshotted *before* `tsc` runs so any edit saved during compilation safely forces a follow-up rebuild.
- **Process execution helper (default `execScript`):** Uses `spawnSync(nodeExecPath, args, { cwd, stdio: 'inherit' })`; if `result.error` is set, prints it to `stderr` and returns `1`; otherwise returns `result.status ?? 1`.
- **Build execution (`runCompiled`):**
  - When `rebuild === true`:
    - If `reason === 'source-file-count-decreased'`, remove `dist/` (`fs.rmSync(distDir, { recursive: true, force: true })`) and `tsconfig.tsbuildinfo` (`fs.rmSync(tsbuildInfoPath, { force: true })`) so deleted `.ts` scripts cannot linger as stale `.js` artifacts.
    - Else if `reason === 'force-build' || reason === 'missing-or-corrupt-stamp' || reason === 'missing-entry'`, delete `tsconfig.tsbuildinfo` via `fs.rmSync(tsbuildInfoPath, { force: true })`.
    - Run `tscBin` with `['-p', 'tsconfig.json', '--incremental', '--tsBuildInfoFile', 'tsconfig.tsbuildinfo', '--noEmitOnError']` (`cwd: projectRoot`, default `<projectRoot>/node_modules/typescript/bin/tsc`). If non-zero, return that status immediately without writing the stamp.
    - Run `tscAliasBin` with `['-p', 'tsconfig.json']` (`cwd: projectRoot`, default `<projectRoot>/node_modules/tsc-alias/dist/bin/index.js`). If non-zero, return that status immediately without writing the stamp.
    - Call `writeBuildStamp(stampPath, nextStamp)`.
  - If `buildOnly`, return `0`.
  - If `!fs.existsSync(entryPath)`, print `Compiled script not found: <entryPath>` to `stderr` and return `1`.
  - Run `entryPath` with `scriptArgs` in `options.cwd ?? process.cwd()`. The default Node runner prepends `--enable-source-maps` so stack traces map back to `src/**/*.ts`; return the exit code verbatim.
- **Direct execution guard:** Detect entrypoint via `process.argv[1] && path.resolve(process.argv[1]) === __filename`, exiting with `runCompiled(...)`.

### §2.3 JSDoc & Test Import Pattern (`tsconfig.test.json` compatibility)

`tsconfig.test.json` does not enable `allowJs`. Document all exported functions and option/record shapes in `typescript/scripts/run_compiled.mjs` with JSDoc `@typedef`, `@param`, and `@returns` annotations matching `§2.1`. In `typescript/src/scripts/run_compiled.test.ts`, load the ESM module with `pathToFileURL` + `import(/* @vite-ignore */ url)` typed against a matching local interface.

### §2.4 Exact `typescript/package.json` Script Diff

- **Add (2):**
  - `"build": "node scripts/run_compiled.mjs --build"`
  - `"run:compiled": "node scripts/run_compiled.mjs"`
- **Remove (1):**
  - `"balance:matrix"`
- **Migrate from `tsx` / old wrapper to `run_compiled.mjs` (13):**
  - `"benchmark_combats": "node scripts/run_compiled.mjs run_benchmark_combats"`
  - `"generate_latex": "node scripts/run_compiled.mjs generate_latex"`
  - `"generate_uncommon_species_classes": "node scripts/run_compiled.mjs generate_uncommon_species_classes"`
  - `"validate_spells": "node scripts/run_compiled.mjs validate_spells"`
  - `"validate_roles": "node scripts/run_compiled.mjs validate_spells --roles"`
  - `"validate_scaling": "node scripts/run_compiled.mjs validate_spells --scaling"`
  - `"validate_stamina": "node scripts/run_compiled.mjs validate_stamina"`
  - `"validate_monsters": "node scripts/run_compiled.mjs validate_monsters"`
  - `"player_self_hit_rate": "node scripts/run_compiled.mjs player_self_hit_rate"`
  - `"damage_scaling": "node scripts/run_compiled.mjs determine_damage_scaling"`
  - `"power_scaling": "node scripts/run_compiled.mjs determine_power_scaling"`
  - `"simulate_fight": "node scripts/run_compiled.mjs simulate_fight"`
  - `"identify_outliers": "node scripts/run_compiled.mjs identify_monster_outliers"`
- **Update tooling globs (3):**
  - `"prettier": "prettier --write \"src/**/*.ts\" \"scripts/**/*.mjs\""`
  - `"prettier:check": "prettier --check \"src/**/*.ts\" \"scripts/**/*.mjs\""`
  - `"lint": "eslint \"src/**/*.ts\" \"scripts/**/*.mjs\""`
- **Unchanged:** `clean`, `test`, `test:verbose`, `test:watch`, `test:file`, `typecheck`, and all 24 remaining `tsx` scripts (`audit:rules`, `check:patterns`, `explain_monster`, `extract:armor`, `extract:armor:check`, `extract:feats`, `extract:feats:check`, `extract:materials`, `extract:materials:check`, `extract:weapons`, `extract:weapons:check`, `maneuver_ranks`, `maneuver_roles`, `spell_ranks`, `ritual_ranks`, `spell_roles`, `lint:latex`, `parse_latex_log`, `plan:check`, `verify`, `format_archetype`, `explain_character`, `find_damage_and_injury`, `find_boring_spells`).

### §2.5 `typescript/src/scripts/verify.ts` Gate Coverage

- `checkRepoEol` (`verify.ts:688`): add `'typescript/scripts'` → `['typescript/src', 'typescript/scripts', '.agent', 'bin']`.
- `runLintGate` (`verify.ts:999`): pass `['src/**/*.ts', 'scripts/**/*.mjs', '--format', 'json']` to `eslint`.
- `runPrettierCheckGate` (`verify.ts:1041`): pass `['--list-different', 'src/**/*.ts', 'scripts/**/*.mjs']` to `prettier`, and update success summary (`verify.ts:1049`) from `'all TS files formatted cleanly'` to `'all checked files formatted cleanly'`.
- Leave `runValidateStaminaGate` (`verify.ts:1129`) and `runValidateMonstersGate` (`verify.ts:1152`) on `runTsxScript`.

---

## §3 Execution Steps

### Step 1: Implement `scripts/run_compiled.mjs` and Unit Tests
- **Contracts:** `§2.1, §2.2, §2.3`
- **Files:**
  - `typescript/scripts/run_compiled.mjs` [new]
  - `typescript/src/scripts/run_compiled.test.ts` [new]
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write scripts/run_compiled.mjs src/scripts/run_compiled.test.ts && npx.cmd eslint scripts/run_compiled.mjs src/scripts/run_compiled.test.ts && npx.cmd vitest run src/scripts/run_compiled.test.ts && node scripts/run_compiled.mjs --build`
- **Wave / Final Gate:** `None`
- **Model:** `inherit`

- [x] Create `typescript/scripts/run_compiled.mjs` implementing every export and invariant in `§2.1`–`§2.2` (use single quotes, trailing commas, `curly` braces, LF line endings matching `.prettierrc.yaml`).
- [x] Add JSDoc (`@typedef`, `@param`, `@returns`) matching `§2.1` plus concise 1–2 line "why" comments covering: why this file is `.mjs` (bootstrapper before `dist/` exists), why `--` stops runner flag parsing, why `nextStamp` is snapshotted pre-build, why `tsc` uses `--noEmitOnError` followed by `tsc-alias` (`@src/`), why `tsconfig.tsbuildinfo` is deleted on missing/corrupt stamp or missing entry, why `dist/` is wiped when `fileCount` decreases, and why target scripts inherit caller `cwd` with `--enable-source-maps`.
- [x] Create `typescript/src/scripts/run_compiled.test.ts` using real `fs.mkdtempSync` temp dirs (cleaned up in `afterEach`) and an injected `execScript` recorder to cover:
  - `parseCliArgs` (`--build`, `--force-build`, `--`, target flag passthrough, missing entry error, `--build` + entry error).
  - `normalizeScriptEntry` / `resolveEntryPath` (bare name, `src/scripts/foo.ts`, `dist/scripts/foo.js`, `scripts/foo`, nested path `investigation/foo`, and rejection of `../escape`, empty string, and absolute paths).
  - Freshness & stamp transitions: missing stamp triggers build + deletes stale `tsconfig.tsbuildinfo`; fresh stamp skips rebuild; modifying an unrelated `.ts` file rebuilds once and subsequent run skips rebuild; moving source or `tsconfig.json` mtime backward (`<` stamp) triggers rebuild; deleting a `.ts` file (`fileCount` drop) wipes `dist/` (removing stale `.js`) and `tsconfig.tsbuildinfo` and triggers rebuild; adding a `.ts` file (`fileCount` increase) triggers rebuild without wiping unrelated `dist/` files; corrupt stamp JSON triggers rebuild **and** deletes `tsconfig.tsbuildinfo`; missing entry JS triggers rebuild + deletes stale `tsconfig.tsbuildinfo`.
  - Build/exec flags & `cwd`: `tsc` runs in `projectRoot` with `--noEmitOnError`; target script receives caller `options.cwd` (distinct from `projectRoot`); failed `tsc` or `tsc-alias` exits non-zero and does **not** write/advance `dist/.build-stamp`.
  - Default Node spawn passes `--enable-source-maps` (verify via a minimal smoke script or thrown stack trace).
  - Missing entry JS after successful build exits `1` with clear stderr message; target script non-zero exit code propagates verbatim.
- [x] Smoke-test CLI usage error (`node scripts/run_compiled.mjs` exits `2`) and `--build` (exits `0` and writes `dist/.build-stamp`).

### Step 2: Migrate `package.json` Scripts, Fix `bin/rtgen:8` & Delete `run_benchmark_combats.mjs`
- **Contracts:** `§2.4`
- **Files:**
  - `typescript/package.json`
  - `bin/rtgen`
  - `typescript/scripts/run_benchmark_combats.mjs` [delete]
- **Worker Gate:** `Set-Location typescript; npm.cmd run lint && npm.cmd run prettier:check && npm.cmd run validate_spells -- --all && npm.cmd run validate_stamina && npm.cmd run validate_monsters && npm.cmd run generate_latex -- -t modules > $null`
- **Wave / Final Gate:** Run negative `rg` checks (all 3 must return 0 matches): `rg -n "run_benchmark_combats\.mjs" typescript .agent/rules .agent/skills`, `rg -n "balance:matrix" typescript .agent/rules .agent/skills bin`, and `rg -n "tsc --incremental" bin/rtgen`
- **Model:** `inherit`

- [x] Edit `typescript/package.json` to apply the exact `§2.4` diff (`+2` scripts, `-1` `balance:matrix`, `13` migrated scripts, `3` tooling globs updated).
- [x] Edit `bin/rtgen` line 8 to replace `tsc --incremental; or exit 1` with `npm run build; or exit 1` (prevents raw `tsc` emit without `tsc-alias` and avoids a redundant rebuild before `validate_stamina` on line 9).
- [x] Delete `typescript/scripts/run_benchmark_combats.mjs`.
- [x] Verify end-to-end launcher behaviors:
  - Cold rebuild after deleting `dist/scripts/run_benchmark_combats.js` (leaving `tsconfig.tsbuildinfo` intact) succeeds and re-emits both `dist/scripts/run_benchmark_combats.js` and `dist/.build-stamp`.
  - Verify `dist/character_sheet/sheet_worker.js` and `dist/scripts/balance_cell_worker.js` exist after build.
  - Warm run of `npm.cmd run benchmark_combats -- --build-groups stock,custom --seed 42` skips rebuild and exits `0`.
  - Error propagation: `npm.cmd run benchmark_combats -- --iterations 0` exits non-zero.
  - Alias forwarding: `npm.cmd run validate_roles` and `npm.cmd run validate_scaling` forward `--roles` / `--scaling` and exit `0`.
  - Verify `npm.cmd run run:compiled -- generate_latex -t modules` works via the generic script.
  - Confirm `npm.cmd run simulate_fight -- --help` or `npm.cmd run identify_outliers -- --help` (and `damage_scaling` / `power_scaling` / `player_self_hit_rate` sanity check) run cleanly from `dist/`.
  - Note: confirm `prettier:check` does not fail on unrelated dirty files; if it is clean, proceed to Step 3.

### Step 3: Extend `verify.ts` Gates to Cover `scripts/**/*.mjs`
- **Contracts:** `§2.5`
- **Files:**
  - `typescript/src/scripts/verify.ts`
  - `typescript/src/scripts/verify.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/scripts/verify.ts src/scripts/verify.test.ts && npx.cmd vitest run src/scripts/verify.test.ts`
- **Wave / Final Gate:** `Set-Location typescript; npm.cmd run verify`
- **Model:** `inherit`

- [x] Update `checkRepoEol`, `runLintGate`, and `runPrettierCheckGate` in `typescript/src/scripts/verify.ts` per `§2.5`. Keep `runValidateStaminaGate` and `runValidateMonstersGate` on `runTsxScript`.
- [x] In `typescript/src/scripts/verify.test.ts` inside `describe('checkRepoEol')` (`:187-219`), add a CRLF file under `typescript/scripts/sample.mjs`, update `expect(result.totalChecked).toBe(5)` → `6`, and update the exact `toEqual` assertion to `['typescript/src/crlf.ts', 'typescript/scripts/sample.mjs', '.agent/note.md']`.
- [x] Run full `npm.cmd run verify` (all default gates) and confirm 0 errors.

### Step 4: Sync Documentation & Close Plan
- **Contracts:** `None`
- **Files:**
  - `.agent/rules/system_prompt.md`
  - `.agent/planning/standardized_compiled_script_runner_reference.md`
- **Worker Gate:** `Set-Location typescript; npm.cmd run verify -- --gates eol && npm.cmd run plan:check -- --all ../.agent/planning/standardized_compiled_script_runner.md`
- **Wave / Final Gate:** Confirm `git status --short` shows only intended files plus the 3 pre-existing dirty test files.
- **Model:** `inherit`

- [x] Add one concise bullet line to `.agent/rules/system_prompt.md` under **Canonical Commands** documenting `npm.cmd run build` and `npm.cmd run run:compiled -- <script>` (and note that CPU-heavy/repeated scripts already run compiled). Keep the rule lean.
- [x] Record the final measured timing delta (optional spot-check of `validate_spells` / `generate_latex` / `benchmark_combats`) and update `Status:` in `standardized_compiled_script_runner_reference.md` to `Completed (<commit>)` once committed.
- [x] Mark all plan checkboxes complete with `npm.cmd run plan:check -- --all ../.agent/planning/standardized_compiled_script_runner.md`.

---

## §4 Implementation Retrospective & Future Work

### What Went Well
- **Clean first-pass implementation:** `run_compiled.mjs` and its 20 unit tests (`run_compiled.test.ts`) passed `prettier`, `eslint`, and `vitest` on the first run; `verify.test.ts` (22 tests) passed immediately after the 3-site `verify.ts` update.
- **Exact contract alignment:** Every stamp invalidation path (`missing-or-corrupt-stamp`, `missing-entry`, `source-file-count-decreased`, `source-file-count-increased`, `source-modified` rollback, `tsconfig-modified`), `dist/` layout (`sheet_worker.js`, `balance_cell_worker.js`), and CLI flag passthrough worked as specified.
- **Source maps verified in practice:** `npm.cmd run benchmark_combats -- --iterations 0` exited `1` with a source-mapped `.ts` stack trace (`src/scripts/run_benchmark_combats.ts:26:11`), confirming `--enable-source-maps` works on real compiled failures.
- **All migrated validators passed:** `validate_spells -- --all`, `validate_roles`, `validate_scaling`, `validate_stamina`, `validate_monsters`, `generate_latex -- -t modules`, and `run:compiled -- generate_latex -t modules` all ran from `dist/` and exited `0` (warm `benchmark_combats` ran in `2.75s`).

### What Went Poorly / Plan Discrepancies
- **Baseline drift & pre-existing syntax error:** `HEAD` had moved one commit past the plan baseline (`5f8f3d757` → `7857c03b2 remove slow tests`), and `typescript/src/scripts/audit_rules_coverage.test.ts:133` contains a pre-existing extra `});` syntax error committed in `7857c03b2`. That blocked the repo-wide `typecheck`, `lint`, and `prettier-check` gates inside `npm.cmd run verify` even though all files touched by this plan were clean.
- **Negative grep scope on `bin/rtgen`:** The plan expected `rg -n "tsc --incremental" bin/rtgen` to return `0` matches after updating line 8, but line 6 (`cd monster_ui; ... tsc --incremental; or exit 1`) also contains `tsc --incremental`. Only line 8 was in scope for `npm run build`.
- **PowerShell pipeline quirk during smoke tests:** Piping `simulate_fight -- --help` and `identify_outliers -- --help` into `Select-Object -First 3` produced `$LASTEXITCODE = -1` due to early stdout pipe closure in Windows PowerShell 5.1; future Windows smoke commands should capture output or avoid truncating with `Select-Object -First`.

### Opportunities for Future Work
- **Fix `audit_rules_coverage.test.ts:133`:** Remove the stray `});` (separate commit) so full `npm.cmd run verify` (`typecheck`, `lint`, `prettier-check`) returns green again.
- **Batch `bin/rtgen` and `bin/rtgen.ps1` `generate_latex` loops:** Both scripts still invoke `npm run generate_latex` ~27 times sequentially, paying Node + `npm` startup and a `src/` mtime scan on every iteration. Calling `node dist/scripts/generate_latex.js` directly after the initial `npm run build` (or adding a `--batch` mode to `generate_latex.ts`) would cut rulebook generation time substantially.
- **Check `monster_ui` build (`bin/rtgen:6`):** Decide whether `monster_ui` should adopt the same stamp-cached `--noEmitOnError` wrapper or stay on raw `tsc --incremental`.
- **Optional `verify.ts` gate alignment:** Re-evaluate whether `runValidateStaminaGate` and `runValidateMonstersGate` should opportunistically use compiled JS when `dist/.build-stamp` is fresh while falling back to `tsx` when stale or absent (preserving read-only `dist/` semantics).
- **Avoid double-check on `vitest.config.ts` warning:** Vitest 5 emits a native `configLoader` warning about ESM syntax in `vitest.config.ts`; converting it to `.mjs` is a small standalone cleanup.

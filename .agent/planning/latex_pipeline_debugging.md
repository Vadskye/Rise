# LaTeX Pipeline & Debugging Reliability Plan

Companion reference: [latex_pipeline_debugging_reference.md](file:///home/vadskye/github/Rise/.agent/planning/latex_pipeline_debugging_reference.md)

**Goal:** Eliminate drift between Unix/Windows generation scripts, prevent silent empty-`generated/` cascades, catch `monster_ui` type errors and undefined LaTeX macros before `latexrun`, and update debugging rules to match the actual build chain.

## Decisions (from design quiz)
- **Unify `rtgen` / `rtgen.ps1`:** Single Node/TS script (`npm run rtgen`) called by thin `bin/rtgen` and `bin/rtgen.ps1` wrappers.
- **`monster_ui` typechecking:** Add a default gate in `typescript/src/scripts/verify.ts` covering both client and server (`tsc -p tsconfig.json --noEmit` and `tsc -p tsconfig.server.json --noEmit`), and fix the pre-existing `server/preview.ts:50` error.
- **Macro linting:** Extend `typescript/src/scripts/lint_latex.ts` to scan `lib/*.tex` definitions (`\newcommand`, `\renewcommand`, `\NewDocumentCommand`, `\DeclareDocumentCommand`, `\def`, etc.) and flag undefined macros with a compact allowlist for standard LaTeX/package macros.
- **LaTeX & `rtgen` diagnostics:**
  - Write verbose `rtgen` warnings to `rtgen.log` and print only summary counts + errors to stdout.
  - Add a preflight check verifying all `\input{generated/...}` files exist and are non-empty before `latexrun`.
  - Auto-run `parse_latex_log` when `latexrun` fails in `bin/rcompile`.
- **Deferred / out of scope (not selected):** Fast `rcompile --check` / preflight-only mode (no `pdflatex`).

## Baseline
- `HEAD`: `a81ebd86e`
- Uncommitted fixes already applied in working tree from initial `bin/rcompile` investigation:
  - `bin/rcompile`, `bin/rgen`, `bin/rtgen` (added `; or exit 1` and `npm run extract:all`)
  - `comprehensive_codex/feats/combat_feats.tex` (`\level` → `\featlevel`)
  - `typescript/monster_ui/server/creature_builder.ts`, `typescript/monster_ui/src/components/CombatAndGearTab.tsx` (`@src/monsters/equipment` → `@src/equipment/armor`)

---

## Step 1: Unify `rtgen` into a single TS script & make `rgen` safe

**Files:**
- `typescript/src/scripts/rtgen.ts` (new)
- `typescript/src/scripts/rtgen.test.ts` (new)
- `typescript/package.json` (add `"rtgen": "tsx src/scripts/rtgen.ts"`)
- `bin/rtgen` (thin fish wrapper)
- `bin/rtgen.ps1` (thin PowerShell wrapper)
- `bin/rgen` (fix `rm -f rgen.log` placement and defer clearing `generated/` until after `rtgen` succeeds)

**Checklist:**
- [x] Export pure helpers from `typescript/src/scripts/rtgen.ts` (e.g., `LATEX_GEN_TASKS`, `buildStepPlan()`) and guard `main()` behind `require.main === module` (matching `lint_latex.ts`).
- [x] Run steps in strict dependency order with fail-fast exit on first non-zero status:
  1. `npm run extract:all` (in `typescript/`)
  2. `npm run monster_ts` (in `typescript/monster_ui/`)
  3. `npm run typecheck` (in `typescript/monster_ui/` — client + server)
  4. `npm run build` (in `typescript/`)
  5. `npm run validate_stamina` (in `typescript/`)
  6. Generate into staging dirs or only clean `core_book/generated/` and `comprehensive_codex/generated/` *after* steps 1–5 succeed, then run all `generate_latex` tasks and `generate_uncommon_species_classes`.
- [x] Write full verbose stdout/stderr from generation tasks to `rtgen.log`, and print only summary warning counts (e.g., validation warnings, compiler fallbacks, strictly-superior warnings) plus hard errors to stdout via a pure `summarizeRtgenLog(output: string)` helper.
- [x] Add `typescript/src/scripts/rtgen.test.ts` covering task list uniqueness/output paths, step ordering, and `summarizeRtgenLog()`.
- [x] Replace `bin/rtgen` body with a thin fish wrapper invoking `npm --prefix typescript run rtgen; or exit 1` (resolving repo root from script path, not assuming `g rts`).
- [x] Replace `bin/rtgen.ps1` body with a thin PowerShell wrapper invoking `npm --prefix "$repoRoot\typescript" run rtgen` and propagating `$LASTEXITCODE`.
- [x] In `bin/rgen`: move `rm -f rgen.log` to repo root before `cd "Rise Art"`, and remove the pre-`rtgen` `rm -rf core_book/generated` / `comprehensive_codex/generated` calls (now handled safely by `rtgen`).

**Worker Gate:**
- `cd typescript && npx prettier --write src/scripts/rtgen.ts src/scripts/rtgen.test.ts && npx vitest run src/scripts/rtgen.test.ts && npm run typecheck`

---

## Step 2: Fix `monster_ui/server/preview.ts:50` & add `monster-ui-typecheck` verify gate

**Files:**
- `typescript/monster_ui/server/preview.ts`
- `typescript/src/scripts/verify.ts`
- `typescript/src/scripts/verify.test.ts` (update if gate list is asserted)

**Checklist:**
- [x] Inspect the type of `existingSheet.cachedValidationResult` (and `CharacterSheet` definition) in `typescript/monster_ui/server/preview.ts` around line 50; narrow/type-guard or fix the cached return type so spreading `...existingSheet.cachedValidationResult` compiles cleanly under `tsconfig.server.json`.
- [x] Add `'monster-ui-typecheck'` to `GateName`, `ALL_GATES`, and `DEFAULT_GATES` in `typescript/src/scripts/verify.ts`.
- [x] Implement the gate runner invoking `npm run typecheck` inside `typescript/monster_ui` (which runs both `tsc -p tsconfig.json --incremental --noEmit` and `tsc -p tsconfig.server.json --incremental --noEmit`), reusing the existing `tsc` error grouping helper in `verify.ts`.
- [x] Update any exhaustive gate-list assertions in `typescript/src/scripts/verify.test.ts`.

**Worker Gate:**
- `cd typescript/monster_ui && npm run typecheck`
- `cd typescript && npx prettier --write monster_ui/server/preview.ts src/scripts/verify.ts && npm run verify -- --gates typecheck,monster-ui-typecheck,lint`

---

## Step 3: Add `lib/*.tex` custom-macro check to `lint_latex.ts`

**Files:**
- `typescript/src/scripts/lint_latex.ts`
- `typescript/src/scripts/lint_latex.test.ts`

**Checklist:**
- [x] Export a pure helper `loadDefinedMacros(libDir?: string): Set<string>` in `typescript/src/scripts/lint_latex.ts` that scans `lib/*.tex` for `\newcommand`, `\renewcommand`, `\providecommand`, `\NewDocumentCommand`, `\RenewDocumentCommand`, `\DeclareDocumentCommand`, `\def`, `\gdef`, `\edef`, `\xdef`, and `\DeclareRobustCommand`.
- [x] Add a compact allowlist of standard LaTeX/package macros (and any book-local definitions loaded from target book preambles if needed) so running against `comprehensive_codex` and `core_book` produces zero false positives.
- [x] Keep the check fast and focused: flag unknown control sequences (e.g. rule `'undefined-macro'`) while ignoring comments (`stripLatexComments`), escaped literals, math-only symbols, and `\begin{...}`/`\end{...}` environment names.
- [x] Add unit tests in `typescript/src/scripts/lint_latex.test.ts` covering:
  - macro extraction from `\newcommand`, `\DeclareDocumentCommand`, and `\def`
  - catching `\level{9}` as undefined when `\featlevel` is defined
  - skipping commented-out macros and allowlisted LaTeX commands.
- [x] Run `npm run lint:latex` across both `comprehensive_codex` and `core_book` and tune the allowlist until it reports 0 false positives (while catching real typos).

**Worker Gate:**
- `cd typescript && npx prettier --write src/scripts/lint_latex.ts src/scripts/lint_latex.test.ts && npx vitest run src/scripts/lint_latex.test.ts && npm run lint:latex`

---

## Step 4: Add preflight `\input{generated/...}` check & auto-run `parse_latex_log` in `bin/rcompile`

**Files:**
- `typescript/src/scripts/check_generated_inputs.ts` (new)
- `typescript/src/scripts/check_generated_inputs.test.ts` (new)
- `typescript/package.json` (add `"check:generated": "tsx src/scripts/check_generated_inputs.ts"`)
- `bin/rcompile`

**Checklist:**
- [x] Export pure helpers from `typescript/src/scripts/check_generated_inputs.ts` (e.g., `findGeneratedInputs(texContent: string)` and `validateGeneratedInputs(bookDir: string, entryTex: string)`) with `main()` guarded behind `require.main === module`.
- [x] Recursively follow `\input{...}` / `\include{...}` from each book entrypoint (`core_book/Rise.tex`, `core_book/TomeOfGuidance.tex`, `comprehensive_codex/ComprehensiveCodex.tex`), ignoring commented lines (`stripLatexComments` from `lint_latex.ts`), and fail non-zero with a clear list of any missing or 0-byte `generated/*.tex` files (pointing back to `npm run rtgen`).
- [x] Add unit tests in `typescript/src/scripts/check_generated_inputs.test.ts` covering missing, empty, present, and commented-out `\input{generated/...}` entries.
- [x] Update `bin/rcompile` to:
  1. Run `npm --prefix typescript run check:generated; or exit 1` before invoking `latexrun`.
  2. When any `latexrun <Book>.tex` exits non-zero, automatically invoke `npm --prefix ../typescript run parse_latex_log -- ../<book>/latex.out/<Book>.log` and exit 1.

**Worker Gate:**
- `cd typescript && npx prettier --write src/scripts/check_generated_inputs.ts src/scripts/check_generated_inputs.test.ts && npx vitest run src/scripts/check_generated_inputs.test.ts && npm run check:generated`

---

## Step 5: Update `.agent/rules/debug_latex.md`

**Files:**
- `.agent/rules/debug_latex.md`

**Checklist:**
- [x] Document the full pipeline dependency chain: `extract:all` → `monster_ui` (`monster_ts` + `typecheck`) → `typescript` (`build` + `validate_stamina`) → `generate_latex` → `check:generated` → `latexrun` (with automatic `parse_latex_log` on failure).
- [x] Add a quick-triage note: when `latexrun` or `check:generated` reports missing `generated/*.tex`, check whether `core_book/generated/` or `comprehensive_codex/generated/` is empty first (signaling an early `rgen`/`rtgen` failure) before debugging LaTeX paths.
- [x] Note Unix vs Windows command parity (`npm` vs `npm.cmd`, `bin/rtgen` vs `bin/rtgen.ps1`) and that both now delegate to `npm run rtgen`.
- [x] Note that `parse_latex_log` exits non-zero when errors are found and that verbose `rtgen` warnings are written to `rtgen.log`.

**Worker Gate:**
- Review diff and confirm links/commands match repo paths.

---

## Step 6: Final Verification

**Checklist:**
- [x] Run `cd typescript && npm run verify` (all default gates including `monster-ui-typecheck` and updated `lint:latex`).
- [x] Run `bin/rtgen` (or `npm --prefix typescript run rtgen`) end-to-end and verify `core_book/generated/` and `comprehensive_codex/generated/` are populated and `rtgen.log` is written cleanly.
- [x] Spot-check `git status --short` and `git diff --stat`.
- [x] Mark all completed steps in this plan with `npm run plan:check` and update `Status` in `latex_pipeline_debugging_reference.md` to `Completed`.

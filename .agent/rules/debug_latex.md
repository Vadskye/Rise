---
trigger: model_decision
description: Guidelines, log locations, and step-by-step procedures for debugging LaTeX and latexrun compilation failures in Rise rulebooks.
---

# Debugging LaTeX Compilation Failures

Rise compiles books via `bin/rcompile`: `bin/rgen` (art → `rgen.log`) → `rtgen` (unified `npm run rtgen` script → `generated/` & `rtgen.log`) → `check:generated` (preflight verifying all referenced `generated/*.tex` exist and are non-empty) → `latexrun` (`pdflatex` wrapper outputting into `<book>/latex.out/`, automatically running `parse_latex_log` on failure).

## Pipeline Dependency Chain

Both `bin/rtgen` (Unix/fish) and `bin/rtgen.ps1` (Windows/PowerShell) are thin wrappers that delegate to `npm --prefix typescript run rtgen`, which runs in strict fail-fast order:

1. `extract:all` (`typescript/`)
2. `monster_ts` (`typescript/monster_ui/`)
3. `typecheck` (`typescript/monster_ui/` — client + server)
4. `build` (`typescript/`)
5. `validate_stamina` (`typescript/`)
6. Clean `core_book/generated/` and `comprehensive_codex/generated/` (only after steps 1–5 succeed)
7. Run all `generate_latex` targets and `generate_uncommon_species_classes` (verbose output written to `rtgen.log`; summary warning counts and hard errors printed to stdout)
8. `check:generated` (`typescript/` — runs automatically in `bin/rcompile` before `latexrun`)
9. `latexrun` (`core_book/Rise.tex`, `core_book/TomeOfGuidance.tex`, `comprehensive_codex/ComprehensiveCodex.tex`; auto-runs `parse_latex_log` on non-zero exit)

Use `npm` on Unix/macOS and `npm.cmd` on Windows when invoking scripts manually.

## Log Locations

| Build | Log Path |
| :--- | :--- |
| Comprehensive Codex | `comprehensive_codex/latex.out/ComprehensiveCodex.log` |
| Rise / Player's Primer | `core_book/latex.out/Rise.log` |
| Tome of Guidance | `core_book/latex.out/TomeOfGuidance.log` |
| Omnibook (HTML) | `html_book/latex.out/Omnibook.log` |
| TypeScript generation | `rtgen.log` (verbose warnings & generator output) |
| Image generation | `rgen.log` |

## Triage Workflow

1. **Check `generated/` first on missing-file errors**: When `latexrun` or `check:generated` reports missing `generated/*.tex`, check whether `core_book/generated/` or `comprehensive_codex/generated/` is empty first (signaling an early `rgen`/`rtgen` failure) before debugging LaTeX paths.
2. **Parse errors deterministically**: Run `npm run parse_latex_log -- <log-path>` (or `npm.cmd` on Windows) from `typescript/` (never read an entire raw `.log`). It resolves the active `(` file stack for each `^!` error, prints context, flags `generated/` origins, and exits non-zero when errors are found. `bin/rcompile` runs this automatically when `latexrun` fails.
3. **Isolate the book** if needed: run `latexrun Rise.tex`, `latexrun TomeOfGuidance.tex`, or `latexrun ComprehensiveCodex.tex` inside its directory.
4. **Trace `generated/` back to source**: Edit the upstream `typescript/src/` or `rust/src/` file, run `npm run verify`, regenerate via `bin/rtgen` / `bin/rtgen.ps1` (or `npm --prefix typescript run rtgen`), inspect `rtgen.log` if warnings/errors appeared, and re-check.
5. **Clear stale auxiliaries**: If an error persists after fixing source syntax, run `latexrun --clean-all` in the book directory before recompiling.
6. **Common root causes**: missing graphic/image file (check `.jpg`/`.png` mismatch from `rgen`), malformed table row column counts (`&` / `\\`), macro typos (caught by `npm run lint:latex`; check `lib/*.tex`), or compilation timeouts on `ComprehensiveCodex.tex` (~30–90s; run asynchronously).

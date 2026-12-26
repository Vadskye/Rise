---
trigger: model_decision
description: Guidelines, log locations, and step-by-step procedures for debugging LaTeX and latexrun compilation failures in Rise rulebooks.
---

# Debugging LaTeX Compilation Failures

Rise compiles books via `bin/rcompile`: `bin/rgen` (art → `rgen.log`), `bin/rtgen` (TypeScript → `generated/` → `rtgen.log`), and `latexrun` (`pdflatex` wrapper outputting into `<book>/latex.out/`).

## Log Locations

| Build | Log Path |
| :--- | :--- |
| Comprehensive Codex | `comprehensive_codex/latex.out/ComprehensiveCodex.log` |
| Rise / Player's Primer | `core_book/latex.out/Rise.log` |
| Tome of Guidance | `core_book/latex.out/TomeOfGuidance.log` |
| Omnibook (HTML) | `html_book/latex.out/Omnibook.log` |
| TypeScript generation | `rtgen.log` |
| Image generation | `rgen.log` |

## Triage Workflow

1. **Parse errors deterministically**: Run `npm.cmd run parse_latex_log -- <log-path>` from `typescript/` (never read an entire raw `.log`). It resolves the active `(` file stack for each `^!` error, prints context, and flags `generated/` origins.
2. **Isolate the book** if needed: run `latexrun Rise.tex`, `latexrun TomeOfGuidance.tex`, or `latexrun ComprehensiveCodex.tex` inside its directory.
3. **Trace `generated/` back to source**: Edit the upstream `typescript/src/` or `rust/src/` file, run `npm.cmd run verify`, regenerate via `bin/rtgen.ps1` (or `bin/rcompile`), and re-check.
4. **Clear stale auxiliaries**: If an error persists after fixing source syntax, run `latexrun --clean-all` in the book directory before recompiling.
5. **Common root causes**: missing graphic/image file (check `.jpg`/`.png` mismatch from `rgen`), malformed table row column counts (`&` / `\\`), macro typos (check `lib/packages.tex`, `lib/macros.tex`, `lib/buffs_and_debuffs.tex`), or compilation timeouts on `ComprehensiveCodex.tex` (~30–90s; run asynchronously).

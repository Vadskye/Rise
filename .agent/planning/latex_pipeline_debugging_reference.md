# LaTeX Pipeline & Debugging Reliability — Reference

- **Plan:** [latex_pipeline_debugging.md](file:///home/vadskye/github/Rise/.agent/planning/latex_pipeline_debugging.md)
- **Status:** Completed
- **Created:** 2027-01-01
- **Baseline HEAD:** `a81ebd86e`

## Key Findings from Incident (`bin/rcompile` Failure)
1. Commit `a38d4bc00` removed `typescript/src/generated/*.generated.ts` from git and gitignored them, but neither `bin/rtgen` nor `bin/rtgen.ps1` ran `npm run extract:all`.
2. `bin/rgen` wiped `core_book/generated/` and `comprehensive_codex/generated/` before calling `rtgen`, and ignored `rtgen`'s exit code (and `bin/rcompile` ignored `rgen`'s exit code). Subsequent `latexrun` runs failed with misleading `File 'generated/everything_table.tex' not found` and `File 'generated/classes.tex' not found`.
3. `typescript/monster_ui` had stale `@src/monsters/equipment` imports in `src/components/CombatAndGearTab.tsx` and `server/creature_builder.ts` (moved to `@src/equipment/armor`), plus a pre-existing type error in `server/preview.ts:50`. `verify.ts` did not typecheck `monster_ui`.
4. `comprehensive_codex/feats/combat_feats.tex` lines 211–215 used undefined `\level{...}` instead of `\featlevel{...}`, which wasn't caught until ~2 minutes into `latexrun ComprehensiveCodex.tex`.
5. `bin/rgen` ran `rm -f rgen.log` inside `Rise Art` instead of repo root, causing `rgen.log` to append across runs.

## Relevant Files
- `bin/rcompile`, `bin/rgen`, `bin/rtgen`, `bin/rtgen.ps1`
- `typescript/package.json`
- `typescript/src/scripts/verify.ts` (`DEFAULT_GATES` at line 40)
- `typescript/src/scripts/lint_latex.ts` (`loadBuffMacroNames` at line 91, `stripLatexComments` at line 105, `main` at line 309)
- `typescript/monster_ui/package.json` (`typecheck` runs client + server)
- `typescript/monster_ui/server/preview.ts` (lines 49–52)
- `lib/*.tex` (`active_abilities.tex`, `buffs_and_debuffs.tex`, `commands.tex`, `damage.tex`, `environments.tex`, `formatting.tex`, `html.tex`, `links.tex`, `packages.tex`, `pdf.tex`, `tags.tex`, `version.tex`)
- `.agent/rules/debug_latex.md`

## Deferred Items (Not in Scope for This Plan)
- Fast `rcompile --check` / preflight mode (no `pdflatex`)

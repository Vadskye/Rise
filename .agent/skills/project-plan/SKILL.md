---
name: project-plan
description: Rise-specific conventions and overrides for authoring, grounding, and verifying multi-step project plans in Rise/.agent/planning/. Use alongside the global create-project-plan skill.
---

# Rise Project Planning

Follow the global `create-project-plan` skill (`C:\Users\vadsk\.gemini\config\skills\create-project-plan\SKILL.md`), with these Rise-specific overrides:

1. **Plan Location**: Pair `Rise/.agent/planning/<slug>.md` with a permanently retained `Rise/.agent/planning/<slug>_reference.md`. Never invent plans inside `docs/` unless asked (that folder holds design docs). Update the reference file's `Status` line to `Completed` at plan exit alongside `plan:check`.
2. **Baseline Checks**: Ground every plan against actual `HEAD`, `git status --short`, and `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` (in `typescript/`).
3. **Oversized File Discipline**: Never propose reading or rewriting `typescript/src/character_sheet/creature.ts` or `sheet_worker.ts` whole. Cite `rg -n` line ranges and design minimal, targeted changes.
4. **Canonical Domain Specs**: Ground rules and flag code-vs-`.tex` discrepancies (bug vs. intentional simplification) against `comprehensive_codex/combat/`, `characters/resources.tex`, `characters/calculation_guidelines.tex`, `comprehensive_codex/feats/`, `core_book/Glossary.tex`, and `core_book/Reference.tex`.
5. **Verification Gates in Plans**: Specify exact `npm.cmd run verify -- --gates ...` commands (and `npm.cmd run lint:latex` / `parse_latex_log` when touching `.tex` files). Prefix every `vitest`/`prettier`/`tsx` Worker Gate with `Set-Location typescript;` and include `npx.cmd prettier --write <touched-files>` before targeted tests.
6. **Checkbox Progress Tracking**: Use `npm.cmd run plan:check -- [--uncheck] [--all | --section <heading>] <plan-file> [match-substring...]` to toggle plan checkboxes deterministically instead of ad-hoc edits.
7. **Boundary & Roadmap Sync**: Respect pure-module rules in `typescript/eslint.config.mjs`. When revising or completing a phase of a staged parent roadmap (e.g., `combat_simulator_roadmap.md`), confirm all deliverables are completed or explicitly deferred and sync its status/notes before closing.
8. **Worker Briefs & Compiler Module Map**: Inline the step checklist, exact file paths, and relevant helper/type signatures into subagent prompts, and explicitly tell workers not to re-read the full plan file or `rules-compiler/MODULE_MAP.md` unless locating, adding, or moving a module. For pattern-stage plans, require a Wave 0 single `audit:rules --unparsed` dump (reused via `--names` / `--terms`), inlined DSL/test cheatsheet signatures (plus `npm.cmd run check:patterns`), and exact `MODULE_MAP.md` / `skill_map.test.ts` length delta hints instead of full reads.
9. **Helper Reuse & Invariant Comments**: Before specifying inline math or parsing in a plan, check the surrounding block and shared modules (e.g., `combat_math.ts`, `build_loader.ts`, `sheet_worker.ts`) for existing helpers to reuse. Add concise 1–2 line JSDoc/inline invariant-comment bullets inside relevant step checklists matching existing rule-delta helper style (e.g., in `compiler_adapter.ts`).
10. **Scripts, Explainers & Build JSON Fidelity**: For `typescript/src/scripts/` explainers or formatters, export pure string-returning helpers at module scope (with `main()` guarded behind `require.main === module`) and include both a focused `*.test.ts` and a CLI smoke command in the step's Worker Gate. Quote exact literal strings from `typescript/data/builds/**/*.json` (including emoji prefixes and singular/plural values) rather than paraphrasing, and note `build_normalizer.ts` deduplication when moving entries out of `unmappedRaw`.

---
name: project-plan
description: Rise-specific conventions and overrides for authoring, grounding, and verifying multi-step project plans in Rise/.agent/planning/. Use alongside the global create-project-plan skill.
---

# Rise Project Planning

Follow the global `create-project-plan` skill (`C:\Users\vadsk\.gemini\config\skills\create-project-plan\SKILL.md`), with these Rise-specific overrides:

1. **Plan Location**: Store plans in `c:\Users\vadsk\github\Rise\.agent\planning\<slug>.md`. Never invent plans inside `docs/` unless asked (that folder holds design docs).
2. **Baseline Checks**: Ground every plan against actual `HEAD`, `git status --short`, and `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` (in `typescript/`).
3. **Oversized File Discipline**: Never propose reading or rewriting `typescript/src/character_sheet/creature.ts` or `sheet_worker.ts` whole. Cite `rg -n` line ranges and design minimal, targeted changes.
4. **Rule Precedence**: When code and `.tex` disagree, cite the canonical `.tex` source (`comprehensive_codex/Combat.tex`, `Feats.tex`, `characters/resources.tex`, `core_book/Reference.tex`, `core_book/Glossary.tex`) and document whether the difference is a bug or intentional simplification.
5. **Verification Gates in Plans**: Specify exact `npm.cmd run verify -- --gates ...` commands (and `npm.cmd run lint:latex` / `parse_latex_log` when touching `.tex` files).
6. **Checkbox Progress Tracking**: Use `npm.cmd run plan:check -- [--uncheck] [--all | --section <heading>] <plan-file> [match-substring...]` to toggle plan checkboxes deterministically instead of ad-hoc edits.
7. **Master Roadmap Sync**: When completing a phase from `combat_simulator_roadmap.md`, confirm all roadmap deliverables for the phase are completed (or explicitly deferred) and update its status/notes before closing the session.

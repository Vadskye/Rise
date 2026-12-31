# Reference Ledger: Explain Character Refactor

- **Status:** Completed (uncommitted on base `0533441da`) — `eol`, `feats-lock`, `typecheck`, `lint`, and full `test` (427/427 suites, 1358/1358 tests) PASS; `prettier-check` reported 5 unrelated pre-existing `stock_characters/` files.
- **Plan Date:** 2026-12-31
- **Baseline `HEAD`:** `0533441da` (clean working tree)
- **Summary:** Unifies stock-character and build-file reporting in `explain_character.ts` around a single `CombatantSnapshot` path, disambiguates `combatant` (`CombatantSnapshot`) vs. `sheetSnapshot` (`CharacterBuildSpec.sheetSnapshot`), aligns header/verbosity behavior, and splits pure `string[]`-returning formatters into `explain_character_formatters.ts`. Retain permanently even if the paired plan is later deleted.

---

## 1. Grounded File / LOC Baseline

| File | Size / Lines | Verified Role / Notes |
| --- | --- | --- |
| `typescript/src/scripts/explain_character.ts` | 1,037 lines | Mixes pure `string[]` formatters, `console.log` void formatters, nested `formatSnapshotWeapons`, `explainCharacter`, `explainBuildFile`, and `main()` CLI. |
| `typescript/src/scripts/explain_character.test.ts` | 335 lines | Sole importer of `explain_character.ts` across `typescript/src/`. Imports `formatActionAiPreviewLines`, `formatCompilerSummaryLines`, `formatSnapshotActions`. |
| `typescript/src/builds/build_loader.ts` | 568 lines | Read-only context. Line 193 confirms `spec.sheetSnapshot.modifiers` is strictly parity-only. Line 436 constructs `LoadedBuild.snapshot` via `buildSnapshotForCreature(creature, teamName, spec.simHints)` + compiled actions/passives/materials/augments. |
| `typescript/src/combat/combat_scenario.ts` | 677 lines | Read-only context. Line 59 defines `buildSnapshotForCreature(creature, teamName, simHints?): CombatantSnapshot`, tagging active abilities with `provenance: 'legacy'`. |
| `typescript/src/scripts/explain_monster.ts` | 422 lines | Read-only context. Exports `explainCreatureAttacks(monster: Creature)` (retained behind `--legacy-attacks`). |

## 2. Caller & Test Impact

- Runtime callers (`rg` over `typescript/src/`): zero runtime callers outside `explain_character.ts` itself.
- Test callers: `typescript/src/scripts/explain_character.test.ts` lines 10–13 import `formatActionAiPreviewLines`, `formatCompilerSummaryLines`, `formatSnapshotActions` and invoke them at lines 131, 154, 194, 219, 243, 279, 285, 303, 328.
- Pre-tested negative `rg` targets (currently matching in `explain_character.ts`): `formatSnapshotActions` (lines 95, 833), `formatSnapshotWeapons` (lines 904, 926), `formatSnapshotModifiers` (lines 524, 929), `formatSnapshotAbilities` (lines 570, 847).

## 3. Key Decisions & Inapplicable Sections

- **Unified `CombatantSnapshot` path**: Always build a `CombatantSnapshot` for stock characters via `buildSnapshotForCreature(creature, 'Party')` so stock and build characters share actions, AI EV preview, and Weapons & Strikes rendering; gate `explainCreatureAttacks` behind `--legacy-attacks` (rejected side-by-side default and stock-only fallback because they preserve the discrepancy).
- **Disambiguate `combatant` vs. `sheetSnapshot`**: Rename `BuildExplainContext.snapshot` → `combatant` and `formatSnapshotActions`/`Weapons` → `formatCombatantActions`/`WeaponsLines`, and rename Roll20 parity helpers to `formatSheetSnapshot*` (no compatibility aliases needed since `explain_character.test.ts` is the sole importer).
- **Align stock and build verbosity/headers**: Hide falsy `Monster`/`Elite`/`Monster Type` for both, gate `Repeating Modifier Rows Registered On Sheet` behind `--verbose` for both, and forward `--verbose` / `--legacy-attacks` in `main()` for both.
- **Two-file split**: Extract pure `string[]`-returning helpers into `typescript/src/scripts/explain_character_formatters.ts` and keep `explain_character.ts` as the thin CLI/orchestration entry point (per user preference and Rise `project-plan` rule #10).
- Inapplicable sections: `Domain Specs / Equivalence Matrix / Prior-Art`: `N/A — internal diagnostic CLI refactor; no game-mechanics rules or cross-repo prior art apply.`

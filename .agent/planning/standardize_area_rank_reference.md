# Standardize Area Rank Calculation — Reference

- **Status:** Implemented (1 scenario balance assertion flagged for review: `combat_scenario.test.ts` Frostweb Spider avg turns `5.50` vs `4 ± 1.00`)
- **Baseline:** `39165738e7eb22446a6cad2b2d300dd381465d82` (`simplify cone targeting`)
- **Domain Source of Truth:** `docs/standard_area_ranks.md`

## Problem Summary

`typescript/src/combat/action_ir_translator.ts:568` hardcoded `areaRank: ir.areaSize ? 1 : null` for every compiled area attack. As a result, `Reflex Cone Rank 4` (a `\medarea cone from you`, `areaRank = 2` per `docs/standard_area_ranks.md` and `expected_damage_rank.ts`) evaluated to `areaRank = 1` and displayed `targets=2` in `explain_character -- -c "Sorcerer 11"`.

Additionally, commit `39165738e` simplified `resolveMaxTargets()` in `src/combat/action_ai.ts:688-692` to `1 + action.areaRank` while leaving:
1. An unused `AreaSizeCode` import lint error at `src/combat/action_ai.ts:1`.
2. Stale cone target-count assertions (`2`/`4`/`6` instead of `1`/`3`/`5`) in `src/combat/action_ai.test.ts:915-944` and `src/scripts/explain_character.test.ts:403-411`.

## Architecture Decision

- **Pure leaf location:** `typescript/src/core_mechanics/area_rank.ts` (zero imports from `abilities/`, `combat/`, `compiler/`, `builds/`, `character_sheet/`).
- **Rationale:** `expected_damage_rank.ts` depends on `spell_profile.ts` → `mystic_spheres`, which cannot be imported by pure compiler/combat modules. Placing `computeAreaRank()` in `src/core_mechanics/` matches existing shared leaves (`tag_utils.ts`, `effect_ids.ts`).
- **IR contract:** `CompiledActionIR` (`kind: 'attack'`) carries declarative area metadata (`areaShape`, `areaSize`, `areaRange`, `areaEnemiesOnly`). `action_ir_translator.ts` calls `computeAreaRank()` instead of hardcoding `1`.
- **Shape/selector mappings:**
  - `areaShape: 'burst'` is treated as `'radius'`.
  - `areaSize: 'med'` is normalized to `'medium'`.
  - `parsed.areaSpec.selector === 'enemies'` maps to `areaEnemiesOnly: true`.
  - `parsed.areaSpec.range` (not attack/cast `ir.range`) maps to `areaRange`, defaulting to `'self'` when omitted.
  - `material_lower.ts` (`Dragonfang Breath`) intentionally omits `areaEnemiesOnly` because it targets everything in a cone/line.

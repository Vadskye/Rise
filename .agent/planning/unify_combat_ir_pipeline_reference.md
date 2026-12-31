# Unify Combat IR Pipeline — Permanent Reference

- **Status:** Completed (verified in working tree against baseline `968c5fa31` — all 12 default `npm.cmd run verify` gates pass: 427 suites / 1366 tests, 0 typecheck/lint/prettier errors, 0 negative `rg` hits)
- **Scope:** Remove `typescript/src/builds/compiler_adapter.ts` (1,330 LOC), eliminate the `src/combat/` → `src/builds/` layering inversion, deduplicate `PLURAL_WEAPONS` and pre/post-recalc passive loops, share pure IR/runtime types, and replace `mergeCompiledActions` with a single-pass snapshot builder.

## 1. Decision Record

1. **Delete `compiler_adapter.ts` completely** rather than keeping a slim adapter: each of its 4 responsibilities belongs in a distinct existing layer (`core_mechanics/`, `compiler/lower/ir.ts`, `combat/`, and `builds/`).
2. **Single-pass snapshot builder** over `mergeCompiledActions`: skipping `adaptActiveAbilityToActionSpec` for abilities already owned by `CompiledActionIR[]` removes the fragile string-matching and regex `Parent (Variant)` merge layer that necessitated patches like `968c5fa31`.
3. **ESLint boundary enforcement**: forbid `src/combat/` (non-test `.ts`) from importing `@src/builds/` or `../builds/`, making the DAG strictly `core_mechanics/` → `compiler/` → `combat/` → `builds/`.
4. **Share overlapping IR/runtime types**: export `MovementMode`, `OneShotEnhancementAppliesTo`, `SelfBuffSharedFlags`, and `ZoneSharedFlags` from `src/compiler/lower/ir.ts` and reuse them alongside existing `DamageReductionFlags`, `DefenseModifierSpec`, `NaturalWeaponOverlaySpec`, and `CompiledDelayedReactiveAttackIR` in `src/combat/combat_types.ts`.

## 2. Responsibility & File Ownership Map (Before → After)

| Responsibility | Before (`HEAD` `968c5fa31`) | After |
| :--- | :--- | :--- |
| Weapon plural normalization | Duplicated in `src/monsters/weapons.ts:53`, `src/combat/ability_adapter.ts:39-45`, `src/builds/compiler_adapter.ts:69-75` | `src/core_mechanics/weapon_names.ts` |
| Shared IR/runtime types | Duplicated inline between `src/compiler/lower/ir.ts` and `src/combat/combat_types.ts` | `src/compiler/lower/ir.ts` (imported by `combat_types.ts`) |
| `bindWeaponIndicesOnSnapshot` | `src/builds/material_augment_adapter.ts:156` (imported by `combat_scenario.ts`) | `src/combat/weapon_selection.ts` |
| Pure IR→`CombatActionSpec` / `CombatHookEntry` translation + variant expansion | `src/builds/compiler_adapter.ts:461-1117` | `src/combat/action_ir_translator.ts` |
| Build passive translation + drift delta evaluators + pre/post-recalc loops | `src/builds/compiler_adapter.ts:127-459` (plus duplicated loops in `build_loader.ts` and `stock_character_grants.ts`) | `src/builds/passive_mod_translator.ts` |
| Build compile input extraction | `src/builds/compiler_adapter.ts:1268-1330` (plus duplicated archetype loop in `stock_character_grants.ts`) | `src/builds/extract_build_input.ts` |
| Dual-pipeline action merging (`mergeCompiledActions` / `mergeAttackActionSpec`) | `src/builds/compiler_adapter.ts:1119-1266` | Deleted; replaced by single-pass `buildSnapshotForCreature` in `src/combat/combat_scenario.ts` |

## 3. Caller Inventory (`HEAD` `968c5fa31`)

Every import of `compiler_adapter.ts` across `typescript/src/`:
- `src/combat/ability_adapter.ts:20` — `translateActionIr`
- `src/combat/combat_scenario.ts:1` — `expandActionIrVariants`, `mergeCompiledActions`
- `src/builds/build_loader.ts:26-36` — `expandActionIrVariants`, `extractBuildCompileInput`, `mergeCompiledActions`, `resolveArmorExpertiseDelta`, `resolveGhostbladeHpDelta`, `resolveMageArmorDelta`, `resolveSanctifiedGarbDelta`, `translateActionIr`, `translatePassiveMod`
- `src/builds/stock_character_grants.ts:13-18` — `resolveArmorExpertiseDelta`, `resolveGhostbladeHpDelta`, `resolveMageArmorDelta`, `translatePassiveMod`
- `src/builds/build_loader.test.ts:21` — `translatePassiveMod`
- `src/builds/compiler_adapter.test.ts:11` — `expandActionIrVariants`, `mergeCompiledActions`, `translateActionIr`
- `src/builds/loonette_features.test.ts:7` — `resolveSanctifiedGarbDelta`
- `src/builds/materials_augments.test.ts:18` — `translateActionIr`
- `src/compiler/corpus.test.ts:7` — `extractBuildCompileInput`
- `src/compiler/lower/action_lower.test.ts:3` — `translateActionIr`

Every import of `@src/builds/` inside `typescript/src/combat/`:
- `src/combat/ability_adapter.ts:20` (`@src/builds/compiler_adapter`)
- `src/combat/combat_scenario.ts:1` (`@src/builds/compiler_adapter`)
- `src/combat/combat_scenario.ts:2` (`@src/builds/material_augment_adapter` — `bindWeaponIndicesOnSnapshot`)

## 4. Replacement Equivalence Matrix

| Behavior | Legacy (`mergeCompiledActions`) | Unified Single-Pass |
| :--- | :--- | :--- |
| Compiled strike (e.g. `Rogue 11` `Sneak Attack`) | Adapted by `adaptActiveAbilityToActionSpec`, then overlaid by `mergeAttackActionSpec` preserving `damageDice` and `powerMultiplier: 0.5` | Skipped in `adaptActiveAbilityToActionSpec`; expanded with `weaponBinding: 'auto'`; hydrated via `enrichCompiledAttackFromAbility` (tags, `scalingAccuracyBonus`, `extraDamageFlat`, `\(damage|hp)rank` dice, explicit weapon); bound via `rebindUnboundStrikeActions` to weapon dice and `powerMultiplier: 0.5` |
| Variant expansion `Parent (Variant)` | Legacy `Parent` adapted first, then regex-deleted when variant added | `Parent` prefix added to `compiledOwnedNames` so legacy `Parent` is skipped upfront |
| Build with `specialMaterials` | `buildSnapshotForCreature` → `mergeCompiledActions` → `applyCompiledMaterialsToSnapshot` → `rebindUnboundStrikeActions` | `buildSnapshotForCreature(..., compiled?.actions)` → `applyCompiledMaterialsToSnapshot` → `rebindUnboundStrikeActions` (idempotent on `weaponBinding: 'auto'`) |
| `provenance` on `adaptActiveAbilityToActionSpec` output | Unconditionally overwritten to `'legacy'` by `buildSnapshotForCreature` | Reports `'compiled'` when `tryCompileAttackAction` succeeded, `'legacy'` only on fallback |
| `explain_character_formatters.ts` summary note | Checks `compiled.actions.length === 0 && hasLegacyActions` | Unchanged semantics, more accurate per-action labels |

## 5. Known `.tex`-vs-Legacy Code Drifts Preserved in `passive_mod_translator.ts`

- **Mage Armor** (`wizard.ts:614-621`): legacy grants +2 Armor / +2 durability; rules text grants +1 Armor / +1 durability plus optional buckler (+1 Armor / 0 durability) when a hand is free.
- **Armor Expertise** (`fighter.ts:573-582`): legacy hardcodes Light (+10 speed); evaluator checks all 3 `usageClass` tiers from `src/equipment/armor.ts` (heavy shield still halves Dex on Medium).
- **Savage Precision** (`barbarian.ts:631-639`): legacy omits +1 Brawn; compiler IR emits both +1 Brawn and +1 brawling accuracy.
- **Battle-Scarred** (`barbarian.ts:527-541`): legacy omits Con >= 4 +2 durability rider; evaluated post-recalc via `minConstitution`.
- **Ghostblade:1:0**: post-recalc `hit_points_max` delta `(max(con, min(dex, wil)) - con) * rank` without mutating `durability`.
- **Ascetic:1:3 (`Sanctified Garb`)**: post-recalc barding-adjusted `max()` between equipped body armor and Sanctified Garb.

## 6. Key Edge Cases

1. **Duplicate dual-wield weapon binding:** `bindWeaponIndicesOnSnapshot` in `src/combat/weapon_selection.ts` must continue isolating dual-wielded identical weapons using `usedIndices`.
2. **Stock character `compiledArchetypeActions`:** `buildSnapshotForCreature(creature, teamName)` with no 4th argument must still read `creature.compiledArchetypeActions` so `Rogue 11` and other stock characters work unchanged.
3. **Variant parent matching:** Only strip parent prefix when `name` matches `/^(.+) \([^()]+\)$/` and an exact compiled entry with that parent name does not exist.
4. **Module purity:** `src/core_mechanics/weapon_names.ts` has zero imports; `src/compiler/lower/ir.ts` imports zero `src/combat/` or `src/builds/` modules; `src/combat/` imports zero `src/builds/` modules (enforced by ESLint in both the `src/combat/**/*.ts` and `PURE_COMBAT_MODULES` blocks).
5. **Natural-weapon overlay collision:** Synthetic `:natural_weapon` overlay attacks emitted by `expandActionIrVariants` are excluded from `compiledOwnedNames` so they never suppress an unrelated creature `ActiveAbility`.

## 7. Verification Gates (Negative `rg` Checks)

All 3 must match 0 lines after Step 4:
- `rg -n "compiler_adapter" typescript/src` (currently 13 matches on `HEAD`)
- `rg -n "mergeCompiledActions|mergeAttackActionSpec" typescript/src` (currently 16+ matches on `HEAD`)
- `rg -n "from '@src/builds/|from '\.\./builds/" typescript/src/combat` (currently 3 matches on `HEAD`)

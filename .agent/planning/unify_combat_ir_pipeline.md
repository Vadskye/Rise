# Unify Combat IR Pipeline & Delete `compiler_adapter.ts`

> Permanent rationale, inventories, equivalence matrix, and edge cases: [unify_combat_ir_pipeline_reference.md](unify_combat_ir_pipeline_reference.md)

## §0 Baseline, Session Protocol & Execution Plan

- **Baseline `HEAD`:** `968c5fa31` (`allow keeping existing power mult`), clean working tree.
- **Verified baseline gates** (`Set-Location typescript; npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint`):
  - `eol`: PASS (576 LF files)
  - `feats-lock`: PASS (89 feats, 428 features, 32 embedded abilities)
  - `typecheck`: PASS (0 errors)
  - `lint`: PASS (0 errors, 0 warnings)
- **Verified baseline tests** (`Set-Location typescript; npx.cmd vitest run src/builds/compiler_adapter.test.ts src/builds/build_loader.test.ts src/builds/loonette_features.test.ts src/builds/materials_augments.test.ts src/combat/ability_adapter.test.ts src/combat/combat_scenario.test.ts src/compiler/lower/action_lower.test.ts src/compiler/skill_map.test.ts`):
  - 8 test files, 126 tests PASS (2.00s).
- **Stop-and-flag rules:** Stop and report if a step discovers a caller not listed in §3+, if `Rogue 11` `Sneak Attack` or any build parity test regresses unexpectedly, or if ESLint/typecheck surfaces a circular dependency between `src/compiler/`, `src/combat/`, and `src/builds/`.
- **Session handoff:** Run `npm.cmd run plan:check` to mark step checkboxes after each step. Workers execute only the assigned step checklist and do not re-read `*_reference.md` or `rules-compiler/MODULE_MAP.md` unless adding/moving a `src/compiler/` file.

| Step | Mode | Model | Worker Gate | Wave / Exit Gate |
| :--- | :--- | :--- | :--- | :--- |
| 1. Share weapon names, pure IR types & weapon binding | `inline` | inherit | `prettier --write` + targeted vitest + `typecheck` | `eol,typecheck,lint` |
| 2. Move IR→action translation to `combat/` & add ESLint rule | `inline` | inherit | `prettier --write` + targeted vitest + `typecheck` | `eol,typecheck,lint` |
| 3. Extract `passive_mod_translator.ts` & `extract_build_input.ts` | `inline` | inherit | `prettier --write` + targeted vitest + `typecheck` | `eol,typecheck,lint` |
| 4. Single-pass snapshot builder & delete `compiler_adapter.ts` | `inline` | inherit | `prettier --write` + targeted vitest + negative `rg` gates | `eol,typecheck,lint` |
| 5. Full verification & reference sync | `inline` | inherit | negative `rg` gates + `npm.cmd run verify` | all default gates green |

## §1 Goal, Non-Goals & High-Level Design

**Goal:** Eliminate the `typescript/src/builds/compiler_adapter.ts` (1,330 LOC) god-file and fix the `combat/` → `builds/` layering inversion by moving each responsibility to its owning layer, sharing pure weapon-name and IR/combat types, deduplicating pre/post-recalc passive loops, and replacing the dual-pipeline `mergeCompiledActions` hack with a single-pass snapshot builder.

**Acceptance criteria:**
1. `typescript/src/builds/compiler_adapter.ts` and `typescript/src/builds/compiler_adapter.test.ts` are deleted (0 references to `compiler_adapter` in `typescript/src/`).
2. Zero imports from `@src/builds/` or `../builds/` remain inside `typescript/src/combat/`, enforced by ESLint (`typescript/eslint.config.mjs`).
3. `mergeCompiledActions` and `mergeAttackActionSpec` are deleted (0 references in `typescript/src/`).
4. `PLURAL_WEAPONS` is defined once in `src/core_mechanics/weapon_names.ts` and reused by `src/monsters/weapons.ts` and `src/combat/ability_adapter.ts`.
5. Shared IR/runtime types (`MovementMode`, `OneShotEnhancementAppliesTo`, `SelfBuffSharedFlags`, `ZoneSharedFlags`, plus existing `DamageReductionFlags`, `DefenseModifierSpec`, `NaturalWeaponOverlaySpec`, `CompiledDelayedReactiveAttackIR`) are defined once in `src/compiler/lower/ir.ts` and reused in `src/combat/combat_types.ts`.
6. `build_loader.ts` and `stock_character_grants.ts` share `extractActiveArchetypeUnits`, `collectPreRecalcCompiledPassives`, and `collectPostRecalcCompiledPassives`.
7. `adaptActiveAbilityToActionSpec` reports `provenance: 'compiled'` when `tryCompileAttackAction` succeeded, and `'legacy'` otherwise.
8. All default `npm.cmd run verify` gates pass with 0 errors and 0 warnings.

**Non-goals:**
- Changing compiler parsing/lowering behavior, combat math formulas, or `.tex` rules text.
- Moving or renaming `src/compiler/` files (only `src/compiler/lower/ir.ts` gains shared type exports).
- Refactoring `src/character_sheet/creature.ts` or `sheet_worker.ts` (untouched).

**Why:**
- `compiler_adapter.ts` currently mixes 4 unrelated layers (pure IR→runtime translation, build-specific passive delta evaluators, build input extraction, and legacy/compiled name-matching action merges), causing `src/combat/` to import from `src/builds/` and forcing recurring merge patches (e.g. `968c5fa31`).
- Putting IR translation in `src/combat/` makes the dependency DAG strictly acyclic: `core_mechanics/` → `compiler/` → `combat/` → `builds/`.

**Key risks:**
- `Rogue 11` `Sneak Attack` currently relies on `mergeAttackActionSpec` to preserve weapon dice/`powerMultiplier: 0.5`; mitigated in Step 4 by keeping `weaponBinding: 'auto'` and running `rebindUnboundStrikeActions`.
- `build_loader.ts` applies `compiledSnapshotPassives` and materials *after* `buildSnapshotForCreature`; mitigated because `rebindUnboundStrikeActions` is idempotent on `weaponBinding: 'auto'`.

## §2 Concrete Contracts

### 2.1 `src/core_mechanics/weapon_names.ts` (new pure leaf, zero imports)

```ts
export const PLURAL_WEAPONS: Readonly<Record<string, string>> = {
  claws: 'claw',
  smallswords: 'smallsword',
  talons: 'talon',
  darts: 'dart',
  fists: 'fist',
};

export function toSingularWeaponName(name: string): string {
  const lower = name.trim().toLowerCase();
  return PLURAL_WEAPONS[lower] ?? lower;
}

export function expandPluralWeapon(name: string): string[] {
  const lower = name.trim().toLowerCase();
  const singular = PLURAL_WEAPONS[lower];
  return singular ? [singular, singular] : [lower];
}
```

### 2.2 Shared pure types in `src/compiler/lower/ir.ts`

```ts
export type MovementMode =
  | 'fly'
  | 'hover'
  | 'swim'
  | 'climb'
  | 'burrow'
  | 'burrow_stone'
  | 'glide';

export type OneShotEnhancementAppliesTo =
  | 'strike'
  | 'non_attunable_spell'
  | 'fire_ability'
  | 'magical_ability'
  | 'any_attack';

export interface SelfBuffSharedFlags extends DamageReductionFlags {
  readonly groundedAnchorImmunity?: boolean;
  readonly groundedOptimal?: boolean;
  readonly conditionImmunity?: readonly EngineEffectId[];
  readonly immunePartiallyUnaware?: boolean;
  readonly autoResistPoison?: boolean;
  readonly rangedDefenseBonus?: number;
  readonly magicDefenseBonus?: number;
  readonly weaponTagGrant?: readonly string[];
  readonly spellRangeBonusFt?: number;
  readonly chainRangeBonusFt?: number;
  readonly chainBonus?: number;
  readonly dualChoiceBuff?: readonly [EngineEffectId, EngineEffectId];
  readonly ignoreVitalWoundEffect?: boolean;
  readonly grantedStandardAction?: boolean;
  readonly metallicWeaponAndTarget?: boolean;
  readonly movementModes?: readonly MovementMode[];
  readonly flightUnsteady?: boolean;
  readonly ignoresDifficultTerrain?: boolean;
  readonly phasing?: 'creatures' | 'creatures_and_thin_objects';
  readonly flickerActive?: boolean;
  readonly teleportDelayAura?: boolean;
  readonly pushDistanceBonusFt?: number;
  readonly gravityAnchorActive?: boolean;
  readonly swimDefenseBonus?: number;
  readonly grappleEscapeFree?: boolean;
  readonly sizeDelta?: -2 | -1 | 1 | 2;
  readonly naturalWeaponOverlay?: NaturalWeaponOverlaySpec;
}

export interface ZoneSharedFlags {
  readonly grantCoverToTeam?: boolean;
  readonly grantConcealmentToTeam?: boolean;
  readonly rangedStrikePenalty?: number;
  readonly fireDestroys?: boolean;
  readonly growsOverTime?: boolean;
  readonly blocksMagicAbilities?: boolean;
  readonly selfDamagePerTurn?: number;
  readonly detonationAttack?: CompiledDelayedReactiveAttackIR;
  readonly requiresShadowed?: boolean;
  readonly injuredOnly?: boolean;
  readonly oncePerTurnPerTarget?: boolean;
  readonly defenses?: readonly RiseDefense[];
  readonly halfOnMiss?: boolean;
  readonly isMagical?: boolean;
  readonly accuracyBonus?: number;
}
```

### 2.3 Single-pass `buildSnapshotForCreature` (`src/combat/combat_scenario.ts`)

```ts
export function buildSnapshotForCreature(
  creature: Creature,
  teamName: string,
  simHints?: SimHints,
  compiledActions?: readonly CompiledActionIR[],
): CombatantSnapshot
```

- Resolves `activeCompiled = compiledActions ?? creature.compiledArchetypeActions ?? []`.
- Expands `activeCompiled` via `expandActionIrVariants(ir, actionCtx)`.
- Collects lowercase `compiledOwnedNames` containing every expanded action's exact `name` (excluding synthetic `natural_weapon` overlay attacks whose `unitKey` ends with `:natural_weapon`), plus the parent prefix before ` (...)` when an expanded action uses the `Parent (Variant)` naming pattern (provided no exact compiled entry matches that parent name).
- Builds a `Map<string, ActiveAbility>` from `creature.getActiveAbilities()` keyed by trimmed lowercase `name`.
- For compiled `attack` specs matching an `ActiveAbility` (exact name or `Parent` prefix), calls `enrichCompiledAttackFromAbility(spec, ability, creature, weapons)` (exported from `src/combat/ability_adapter.ts`) to hydrate creature/ability-owned metadata without running the legacy parser or `mergeAttackActionSpec`:
  - `scalingAccuracyBonus` (`excessRank` / `2 * excessRank`)
  - `extraDamageFlat` (`2 * excessRank` for `scaling === 'damage'`)
  - creature-scaled `damageDice` via `calculateDamage` when `ability.attack?.hit` or non-strike `effect` contains `\(damage|hp)rank`
  - `isBrawling`, `tags`, `isRanged` (from ability tags/`areaRank`), `isSubdual`/`critAccuracyBonus`/`impactMissThreshold` (from ability tags), and explicit `weaponBinding: 'explicit'` + `weaponIndex` when `ability.weapon` is set.
- Skips `adaptActiveAbilityToActionSpec` for any ability in `compiledOwnedNames`; adapts only the remaining abilities (with `adaptActiveAbilityToActionSpec` now setting `provenance: compiled ? 'compiled' : 'legacy'` itself).
- Runs `bindWeaponIndicesOnSnapshot` and then `rebindUnboundStrikeActions` once so auto-bound compiled strikes (e.g. `Rogue 11` `Sneak Attack`) receive weapon dice, `weaponAccuracy`, `powerMultiplier`, and weapon tags in a single pass.

### 2.4 Shared passive collection helpers (`src/builds/passive_mod_translator.ts`)

```ts
export function extractActiveArchetypeUnits(
  archetypes: readonly BuildArchetypeChoice[],
): IntermediateUnit[];

export function collectPreRecalcCompiledPassives(
  spec: CharacterBuildSpec,
  compiled: CompiledBuildIR,
): CreaturePassiveMod[];

export function collectPostRecalcCompiledPassives(
  spec: CharacterBuildSpec,
  speciesDef: SpeciesDefinition | undefined,
  creature: Creature,
  compiled: CompiledBuildIR,
): CreaturePassiveMod[];
```

## §3 Step 1 — Share Weapon Names, Pure IR Types & Weapon Binding

- **Contracts:** §2.1, §2.2
- **Files:** `src/core_mechanics/weapon_names.ts` (new), `src/monsters/weapons.ts`, `src/combat/ability_adapter.ts`, `src/builds/compiler_adapter.ts`, `src/compiler/lower/ir.ts`, `src/combat/combat_types.ts`, `src/combat/weapon_selection.ts`, `src/builds/material_augment_adapter.ts`
- **Model:** inherit
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/core_mechanics/weapon_names.ts src/monsters/weapons.ts src/combat/ability_adapter.ts src/builds/compiler_adapter.ts src/compiler/lower/ir.ts src/combat/combat_types.ts src/combat/weapon_selection.ts src/builds/material_augment_adapter.ts; npx.cmd vitest run src/combat/ability_adapter.test.ts src/combat/weapon_selection.test.ts src/builds/compiler_adapter.test.ts src/builds/materials_augments.test.ts; npm.cmd run verify -- --gates eol,typecheck,lint`

Checklist:
- [ ] Create `src/core_mechanics/weapon_names.ts` with `PLURAL_WEAPONS`, `toSingularWeaponName`, and `expandPluralWeapon`.
- [ ] Replace local `PLURAL_WEAPONS` in `src/monsters/weapons.ts:53`, `src/combat/ability_adapter.ts:39-101`, and `src/builds/compiler_adapter.ts:69-119` with imports from `@src/core_mechanics/weapon_names` (keeping `normalizeWeaponName` re-exported from `compiler_adapter.ts` until Step 3).
- [ ] Export `MovementMode`, `OneShotEnhancementAppliesTo`, `SelfBuffSharedFlags`, and `ZoneSharedFlags` in `src/compiler/lower/ir.ts`; extend `CompiledActionIR` (`kind: 'self_buff'`) from `SelfBuffSharedFlags` and `CompiledZoneIR` from `ZoneSharedFlags`.
- [ ] Update `src/combat/combat_types.ts` to import and reuse `DamageReductionFlags`, `DefenseModifierSpec`, `NaturalWeaponOverlaySpec`, `MovementMode`, `OneShotEnhancementAppliesTo`, `SelfBuffSharedFlags`, `ZoneSharedFlags`, and `CompiledDelayedReactiveAttackIR` (aliasing `DelayedReactiveAttackSpec = CompiledDelayedReactiveAttackIR`). Making `ActiveZone` shared flags `readonly` is safe (`src/combat/zones.ts:180` only mutates `zone.hp`).
- [ ] Move `bindWeaponIndicesOnSnapshot` from `src/builds/material_augment_adapter.ts:156` to `src/combat/weapon_selection.ts` and re-export it from `material_augment_adapter.ts` during transition.

## §4 Step 2 — Move IR→Action Translation to `src/combat/` & Add ESLint Boundary

- **Contracts:** §2.2
- **Files:** `src/combat/action_ir_translator.ts` (new), `src/combat/action_ir_translator.test.ts` (new), `src/combat/ability_adapter.ts`, `src/combat/combat_scenario.ts`, `src/builds/build_loader.ts`, `src/builds/compiler_adapter.ts`, `src/builds/compiler_adapter.test.ts`, `src/builds/materials_augments.test.ts`, `src/compiler/lower/action_lower.test.ts`, `eslint.config.mjs`
- **Model:** inherit
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/combat/action_ir_translator.ts src/combat/action_ir_translator.test.ts src/combat/ability_adapter.ts src/combat/combat_scenario.ts src/builds/build_loader.ts src/builds/compiler_adapter.ts src/builds/compiler_adapter.test.ts src/builds/materials_augments.test.ts src/compiler/lower/action_lower.test.ts; npx.cmd vitest run src/combat/action_ir_translator.test.ts src/combat/ability_adapter.test.ts src/combat/combat_scenario.test.ts src/builds/compiler_adapter.test.ts src/builds/materials_augments.test.ts src/compiler/lower/action_lower.test.ts; npm.cmd run verify -- --gates eol,typecheck,lint`

Checklist:
- [ ] Create `src/combat/action_ir_translator.ts` moving `TranslateActionContext`, `IR_DURATION_TO_ABILITY_DURATION`, `mapUsageTime`, `mapDurationType`, `mapConditionalSecondaryDefense`, `translateHookIr`, `translateActionIr`, and `expandActionIrVariants` from `src/builds/compiler_adapter.ts`.
- [ ] Move the `translateActionIr` and `expandActionIrVariants` test cases from `src/builds/compiler_adapter.test.ts` into `src/combat/action_ir_translator.test.ts` (retain `mergeCompiledActions` tests temporarily until Step 4).
- [ ] Update `src/combat/ability_adapter.ts:20` to import `translateActionIr` from `@src/combat/action_ir_translator`.
- [ ] Update `src/combat/combat_scenario.ts:1-2` to import `expandActionIrVariants` from `@src/combat/action_ir_translator` and `bindWeaponIndicesOnSnapshot` from `@src/combat/weapon_selection`.
- [ ] Update `src/builds/build_loader.ts`, `src/builds/materials_augments.test.ts`, and `src/compiler/lower/action_lower.test.ts` to import `translateActionIr` / `expandActionIrVariants` from `@src/combat/action_ir_translator`.
- [ ] Add shared `NO_BUILDS_IMPORT_PATTERN` (`^(?:@src/builds/|\.\.?/(?:.*/)?builds/)`) in `typescript/eslint.config.mjs`: add `no-restricted-imports` with **both** `CURRENT_SHEET_RELATIVE_IMPORT_PATTERN` and `NO_BUILDS_IMPORT_PATTERN` in the `src/combat/**/*.ts` non-test block, and also append `NO_BUILDS_IMPORT_PATTERN` to the `PURE_COMBAT_MODULES` `no-restricted-imports` block (flat-config blocks replace rather than merge rules).

## §5 Step 3 — Extract `passive_mod_translator.ts` & `extract_build_input.ts`

- **Contracts:** §2.4
- **Files:** `src/builds/passive_mod_translator.ts` (new), `src/builds/extract_build_input.ts` (new), `src/builds/build_loader.ts`, `src/builds/stock_character_grants.ts`, `src/builds/build_loader.test.ts`, `src/builds/loonette_features.test.ts`, `src/compiler/corpus.test.ts`, `src/builds/compiler_adapter.ts`
- **Model:** inherit
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/builds/passive_mod_translator.ts src/builds/extract_build_input.ts src/builds/build_loader.ts src/builds/stock_character_grants.ts src/builds/build_loader.test.ts src/builds/loonette_features.test.ts src/compiler/corpus.test.ts src/builds/compiler_adapter.ts; npx.cmd vitest run src/builds/build_loader.test.ts src/builds/loonette_features.test.ts src/builds/compiler_adapter.test.ts src/compiler/corpus.test.ts; npm.cmd run verify -- --gates eol,typecheck,lint`

Checklist:
- [ ] Create `src/builds/passive_mod_translator.ts` moving `TranslatedPassiveMods`, `TranslatePassiveContext`, `normalizeWeaponName` (thin wrapper over `toSingularWeaponName`), `resolveArmorExpertiseDelta`, `resolveMageArmorDelta`, `resolveGhostbladeHpDelta`, `resolveSanctifiedGarbDelta`, and `translatePassiveMod` with their existing JSDoc drift comments.
- [ ] Add shared `extractActiveArchetypeUnits`, `collectPreRecalcCompiledPassives`, and `collectPostRecalcCompiledPassives` to `src/builds/passive_mod_translator.ts` (preserving `Ascetic:1:3` / `Sanctified Garb` post-recalc handling when `speciesDef` is passed).
- [ ] Create `src/builds/extract_build_input.ts` moving `extractBuildCompileInput` and reusing `extractActiveArchetypeUnits`.
- [ ] Replace the duplicate pre/post-recalc and archetype-unit extraction loops in `src/builds/build_loader.ts` and `src/builds/stock_character_grants.ts` with imports from `./passive_mod_translator` and `./extract_build_input`.
- [ ] Update test imports in `src/builds/build_loader.test.ts:21`, `src/builds/loonette_features.test.ts:7`, and `src/compiler/corpus.test.ts:7`.

## §6 Step 4 — Single-Pass Snapshot Builder & Delete `compiler_adapter.ts`

- **Contracts:** §2.3
- **Files:** `src/combat/ability_adapter.ts`, `src/combat/combat_scenario.ts`, `src/combat/combat_scenario.test.ts`, `src/builds/build_loader.ts`, `src/builds/material_augment_adapter.ts`, `src/compiler/lower/ir.ts`, `src/builds/compiler_adapter.ts` (delete), `src/builds/compiler_adapter.test.ts` (delete)
- **Model:** inherit
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/combat/ability_adapter.ts src/combat/combat_scenario.ts src/combat/combat_scenario.test.ts src/builds/build_loader.ts src/builds/material_augment_adapter.ts src/compiler/lower/ir.ts; npx.cmd vitest run src/combat/ability_adapter.test.ts src/combat/combat_scenario.test.ts src/combat/action_ir_translator.test.ts src/builds/build_loader.test.ts src/builds/materials_augments.test.ts src/scripts/explain_character.test.ts; npm.cmd run verify -- --gates eol,typecheck,lint`

Checklist:
- [ ] In `src/combat/ability_adapter.ts`, set `provenance: compiled ? 'compiled' : 'legacy'` on both strike and non-strike return objects of `adaptActiveAbilityToActionSpec` (instead of letting `buildSnapshotForCreature` overwrite every adapted action with `'legacy'`), and export `enrichCompiledAttackFromAbility(spec, ability, creature, weapons)` to hydrate `scalingAccuracyBonus`, `extraDamageFlat`, creature-scaled `\(damage|hp)rank` `damageDice`, `isBrawling`, `tags`, `isRanged`, ability-tag `isSubdual`/`critAccuracyBonus`/`impactMissThreshold`, and explicit `weaponBinding`/`weaponIndex` directly onto compiled `AttackActionSpec` entries.
- [ ] In `src/combat/combat_scenario.ts`, refactor `buildSnapshotForCreature` to accept optional `compiledActions?: readonly CompiledActionIR[]`, expand them (excluding synthetic `:natural_weapon` overlay attacks from `compiledOwnedNames`), enrich matching compiled `attack` specs via `enrichCompiledAttackFromAbility`, skip `adaptActiveAbilityToActionSpec` for abilities in `compiledOwnedNames` (including `Parent` prefixes of `Parent (Variant)` expansions), and run `bindWeaponIndicesOnSnapshot` + `rebindUnboundStrikeActions`.
- [ ] Remove the `mergeCompiledActions` import and call from `src/combat/combat_scenario.ts` and `src/builds/build_loader.ts`; pass `compiled?.actions` directly into `buildSnapshotForCreature(creature, teamName, spec.simHints, compiled?.actions)`.
- [ ] Add focused single-pass tests in `src/combat/combat_scenario.test.ts` verifying: (a) `Rogue 11` `Sneak Attack` retains `rank: 4`, `provenance: 'compiled'`, `powerMultiplier: 0.5`, `weaponMultiplier: 2`, `globalMultiplier: 1`, `extraDamageDice: '1d10'`, `extraDamageRequires: 'unaware_or_ally'`; (b) a compiled `Parent (Variant)` replaces the unadapted `Parent` ability with zero duplicate parent; (c) an ability compiled via `tryCompileAttackAction` reports `provenance: 'compiled'` while a fallback-only ability reports `provenance: 'legacy'`; (d) a compiled attack hydrated via `enrichCompiledAttackFromAbility` preserves `scalingAccuracyBonus`, `extraDamageFlat`, creature-scaled `damageDice` for `\(damage|hp)rank`, `isBrawling`, `tags`, and explicit `weaponIndex`; (e) a synthetic `:natural_weapon` overlay attack does not suppress an unrelated creature ability with the same name.
- [ ] Remove the transitional `bindWeaponIndicesOnSnapshot` re-export from `src/builds/material_augment_adapter.ts` (confirming 0 callers import it from there).
- [ ] Update the `compiler_adapter.ts` doc comments in `src/compiler/lower/ir.ts:4,206` to reference `src/combat/action_ir_translator.ts`.
- [ ] Delete `src/builds/compiler_adapter.ts` and `src/builds/compiler_adapter.test.ts`.
- [ ] Negative `rg` gates (all must return 0 matches):
  - `rg -n "compiler_adapter" typescript/src`
  - `rg -n "mergeCompiledActions|mergeAttackActionSpec" typescript/src`
  - `rg -n "from '@src/builds/|from '\.\./builds/" typescript/src/combat`

## §7 Step 5 — Full Verification & Reference Sync

- **Files:** `.agent/planning/unify_combat_ir_pipeline.md`, `.agent/planning/unify_combat_ir_pipeline_reference.md`
- **Model:** inherit
- **Worker Gate:** `Set-Location typescript; npm.cmd run verify`

Checklist:
- [ ] Run `Set-Location typescript; npm.cmd run verify` (all default gates: `eol,feats-lock,armor-lock,materials-lock,weapons-lock,typecheck,lint,prettier-check,test,validate:stamina,validate:monsters,lint:latex`).
- [ ] Run `npm.cmd run plan:check -- --all ../.agent/planning/unify_combat_ir_pipeline.md` from `typescript/` (or relative path from repo root).
- [ ] Update `unify_combat_ir_pipeline_reference.md` `Status:` line to `Completed (<commit>)` with a brief verification summary.

# Stage 5d: Weapon Special Materials & Archetype Augments

> **Type:** Grounded sub-plan for Stage `5d` of [rules_compiler_plan.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_plan.md).
> **Companion Reference:** [rules_compiler_materials_augments_reference.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_materials_augments_reference.md) _(permanently retained ledger of inventories, drift, and enforcement tiers; omit from execution worker prompts by default)_.

---

## §0 Baseline, Session Protocol & Execution Plan

- **Verified `HEAD` (Rise):** `10a342057` (`implement outlier slice`).
- **Verified baseline gate:** `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` (in `typescript/`):
  - `eol`: PASS (`443` checked files use LF)
  - `feats-lock`: PASS (`89` feats, `428` features, `32` embedded abilities, `sha256=f68c42d9a830`)
  - `typecheck`: PASS (`0` errors on `tsconfig.json` & `tsconfig.test.json`)
  - `lint`: PASS (`0` errors, `0` warnings)
- **Live corpus baseline (`audit:rules`):** `15` weapon special materials (`Equipment.tex:718–815`), `12` `Dragon Types` (`Feats.tex:670`), `51` `5d` augment units across `28` unique titles (`8` non-augment combat-relevant `\parhead` headers stay in `5g`; `11` excluded).
- **Session & stop-and-flag rules:**
  - Never read or rewrite `creature.ts` or `sheet_worker.ts` whole.
  - Keep all `src/compiler/` modules strictly pure and acyclic (ESLint `typescript/eslint.config.mjs:75–148`).
  - Keep all 8 existing `typescript/data/builds/*.json` files untouched (preserving `5c` parity baselines).
  - Do **not** expand `parser/passive_parser.ts` (850L), `parser/ability_parser.ts` (920L), `parser/clause_patterns.ts` (1256L), `builds/compiler_adapter.ts` (738L), or `builds/build_validator.ts` (660L); put new logic into small, cohesive modules (`lower/material_lower.ts`, `parser/augment_parser.ts`, `lower/augment_lower.ts`, `builds/material_augment_adapter.ts`).
  - Update `Rise/.agent/skills/rules-compiler/SKILL.md` and `src/compiler/skill_map.test.ts` in the same step whenever adding a file under `src/compiler/` so intermediate states never fail.
  - Toggle checkboxes with `npm.cmd run plan:check`; workers return `<= 15` lines and never start Step `N+1`.

### Execution Plan (`Coordinator` vs. `Worker`)

- **Mode:** Sequential **`subagent`** across Steps 1–7 (`Model: inherit`, Coordinator runs post-step gates and the final `npm.cmd run verify`). Do **not** attach `*_reference.md` to execution worker prompts unless debugging a contract mismatch.

| Wave | Step | Title                                                     | Mode       | Depends On | Model     | Gate                                    |
| ---- | ---- | --------------------------------------------------------- | ---------- | ---------- | --------- | --------------------------------------- |
| 1    | 1    | Locked Materials Generator & `audit_rules.ts` Reuse       | `subagent` | —          | `inherit` | targeted + `materials-lock,typecheck`   |
| 2    | 2    | Pure Material Lowerer & `Dragonfang Breath` Slice         | `subagent` | Wave 1     | `inherit` | targeted + `typecheck,lint`             |
| 3    | 3    | Augment IR & Maneuver Augments (`14` Unique Titles)       | `subagent` | Wave 2     | `inherit` | targeted + `typecheck,lint`             |
| 4    | 4    | Spell Augments (`14` Unique), `compile_build` & `51/51`   | `subagent` | Wave 3     | `inherit` | targeted + `corpus.test.ts`             |
| 5    | 5    | Build Schema & Strict Material/Augment Validation         | `subagent` | Wave 4     | `inherit` | targeted + `typecheck,lint`             |
| 6    | 6    | Combat Types, Dual-Wield Isolation & Runtime Adapter      | `subagent` | Wave 5     | `inherit` | targeted + `typecheck,lint`             |
| 7    | 7    | Integration Tests, Corpus Ratchet & Exit Verification     | `subagent` | Wave 6     | `inherit` | full `npm.cmd run verify`               |

---

## §1 Goal, Non-Goals & High-Level Design

### Goal

Compile all **`15/15` weapon special materials** (plus **`12/12` `Dragon Types`**) via a SHA-256 locked generated table reused by `audit_rules.ts`, and all **`51/51` `5d` archetype augment units** (`28` unique titles) via pure, fail-closed compiler modules wired cleanly into build validation, isolated dual-wield weapon snapshots, and the existing combat attribution pipeline.

### Measurable Acceptance Criteria

1. `materials.generated.ts` + `materials.lock.json` exist, cover `15/15` materials and `12/12` `Dragon Types`, pass the new `materials-lock` gate in `npm.cmd run verify`, and `audit_rules.ts` reads them instead of maintaining a duplicate `.tex` parser.
2. `compileMaterial()` lowers all `15` materials (`Dragonfang Breath` lowered as `CompiledActionIR` with `sourceKind: 'material'`, `globalMultiplier: 2`, `halfOnMiss: true`, `cannotDualStrike: true`, and `cooldown: 1`).
3. `parseAugment()` + `lowerAugment()` compile all `51/51` real `5d` archetype `\parhead` units strictly as `complete` with zero `UNPARSED_CLAUSE` using discriminated maneuver/spell augment IR.
4. `build_validator.ts` strictly errors on unknown `material` names, missing/invalid `dragonType` for `Dragonfang`/`Ancient Dragonfang`, invalid `abilities.augments` entries (unknown augment, missing `targetAbility`, cross-kind targeting, duplicate augment on same target, negative `excessRank`), and warns (does not error) when Strength is below a material's minimum STR requirement or `dragonType` is supplied on a non-Dragonfang weapon.
5. `material_augment_adapter.ts` + `static_passives.ts` apply material tag flips, element tags, crit accuracy, `Dragonfang Breath` actions (`sourceKind: 'material'`), and `onAttackRoll` `extra_damage` hooks (`source: 'material' | 'augment'`) **isolated per `weaponIndex`** even on dual-wielded identical weapons (`['smallsword', 'smallsword']`).
6. All 8 existing `typescript/data/builds/*.json` remain unmodified, `skill_map.test.ts` matches `24` pure modules 1:1, `corpus.test.ts` ratchets `MIN_COMPILED`, and full `npm.cmd run verify` passes.

### Non-Goals

- Modifying the 8 starter/outlier build JSONs in `typescript/data/builds/` (exercised via dedicated `5d` integration tests).
- Compiling the `8` combat-relevant non-augment `\parhead` headers (`Soulwoven Spell`, `Arcane Tattoo`, `Expanded Sphere Access`, `Sphere Specialization`, `Covenant of ...`, `Explosive Construction`) — owned by **`5g`**.
- Adding full `src/combat/` runtime hooks for turn-history/spatial conditions (`Counter` attacked-since-last-turn, `Ambush` not-attacked-since-start-of-last-turn, `Mobile` 5 ft walk, `Grounded Spell` grounded state, `Spellfused Maneuver` reactive spell cast) — represented as typed `CompiledAugmentIR` metadata in `5d`.
- Magic items & consumables compilation (deferred past Phase 5).

### Design Rationale ("Why")

- **Single-source locked table for materials + `Dragon Types`:** Mirrors `feats.generated.ts` / `feats-lock` so prose inheritance (`"as voidstone"`, `"It is also silver"`), reversed comma names (`Adamantine, Pure`), and `Equipment.tex:764,766` → `Feats.tex:670` cross-references are resolved once at extraction time and reused by `audit_rules.ts`.
- **Discriminated `CompiledAugmentIR` (`maneuver` vs `spell`):** Prevents contradictory combinations across the 28 unique titles and makes adapter translation exhaustive.
- **Reuse existing `onAttackRoll` `extra_damage` attribution hooks:** `hook_dispatch.ts:169` and `combat_turn.ts:715–716` already route `source: 'material' | 'augment'` into `DprAttribution.materialBonus` / `augmentBonus`; no parallel flat-damage buckets needed on `DamageBreakdown`.
- **Lossless `BaseActionSpec['sourceKind']` widening:** Adding `'material'` to `BaseActionSpec['sourceKind']` (`combat_types.ts:378`) is a 1-line change that avoids lossy mapping to `'default'`/`'weapon'`.
- **Dedicated `material_augment_adapter.ts`:** Avoids growing `compiler_adapter.ts` (738L) toward 1,000L.
- **Rise rounding rule (`combat-math.md`):** `Defensive Maneuver` uses `Math.max(1, Math.floor(excessRank / 2))` (min 1).

### Risks & Mitigations

- **Existing test fixtures use `dragonType: 'fire'`:** `build_validator.test.ts:311` and `static_passives.test.ts:45` will fail once strict validation lands in Step 5 — updated to `dragonType: 'Red'` in Step 5 and Step 6 respectively.
- **Dual-wield identical weapon leak:** `matchesWeaponAction` (`static_passives.ts:127–140`) matches by substring of weapon name, leaking index-`0` material mods onto index-`1` weapons of the same name. Fixed in Step 6 by binding `weaponIndex` on weapon `AttackActionSpec` entries.
- **`Dragonbreath Spell` source typo (`"increases to to the next"`):** Handled in `augment_parser.ts` without modifying `.tex`.
- **Zero existing `.augments` callers on `HEAD`:** Confirmed via `rg`; changing `BuildAbilities.augments?: string[]` → `BuildAugmentEntry[]` breaks zero existing files.

---

## §2 Concrete Contracts

### §2.1 Generated Materials Schema (`src/generated/materials.generated.ts`)

```ts
export type MaterialInheritanceKey = 'voidstone' | 'silver' | 'mithral';

export type MaterialExtraDamage =
  | { readonly kind: 'flat'; readonly value: number }
  | { readonly kind: 'dice'; readonly pool: string };

export interface MaterialRecord {
  readonly id: string; // Lowercase canonical ID, e.g. 'pure diamondsteel'
  readonly name: string; // Canonical display name, e.g. 'Pure Diamondsteel'
  readonly rawTitle: string; // Raw Equipment.tex \parhead title, e.g. 'Diamondsteel, Pure'
  readonly itemRank: number;
  readonly costGp: number;
  readonly summary: string; // Table Special Effect column (comments stripped)
  readonly descriptionRaw: string; // Full prose body (comments stripped)
  readonly inheritsFrom?: MaterialInheritanceKey;
  readonly extraDamage?: MaterialExtraDamage;
  readonly accuracyBonus?: number;
  readonly critAccuracyBonus?: number;
  readonly addElementTag?: string; // e.g. 'Earth' for Voidstone / Pure Voidstone
  readonly weightClass?: 'normal' | 'not_lightweight' | 'heavyweight';
  readonly minStrNormal?: number; // e.g. 2 for Voidstone / Pure Voidstone
  readonly minStrHeavy?: number; // e.g. 2 for Adamantine/Starmetal, 5 for Voidstone
  readonly doubleObjectDamage?: boolean;
  readonly vulnerabilityMaterial?: 'cold iron' | 'silver';
  readonly requiresDragonType?: boolean;
  readonly embeddedBreathRaw?: string; // Raw \begin{activeability}{Dragonfang Breath}... block
  readonly tableProseMismatchNote?: string;
}

export interface DragonTypeRecord {
  readonly dragon: string; // e.g. 'Red', 'Gold', 'Blue'
  readonly tag: string; // Canonical tag without \at, e.g. 'Fire', 'Cold', 'Acid'
  readonly source: 'Mundane' | 'Magical';
  readonly breathShape: 'line' | 'cone';
  readonly breathAreaSize: 'small' | 'med';
  readonly breathLineWidthFt?: number; // 5 for standard Dragon Types line rows
  readonly defense: 'Armor' | 'Brawn' | 'Fortitude' | 'Mental';
}
```

### §2.2 Pure Compiler IR Extensions (`src/compiler/lower/ir.ts`)

Add `'material'` to `CompiledActionIR['sourceKind']` (`kind: 'attack'`) and optional `cannotDualStrike?: boolean`, `cooldown?: number`, and `lineWidthFt?: number`. Add:

```ts
export type AugmentCondition =
  | { readonly kind: 'injured_target' }
  | { readonly kind: 'attacked_self_since_last_turn' }
  | { readonly kind: 'not_attacked_since_start_of_last_turn' }
  | { readonly kind: 'lower_strength_target' }
  | { readonly kind: 'lower_dexterity_target' }
  | { readonly kind: 'lower_rank_target' }
  | { readonly kind: 'grounded_caster' };

export type CompiledManeuverAugmentEffect =
  | { readonly kind: 'extra_damage_per_excess'; readonly perRank: number }
  | { readonly kind: 'accuracy_per_excess'; readonly perRank: number }
  | { readonly kind: 'damage_multiplier'; readonly multiplier: 0.5 }
  | { readonly kind: 'extra_strike'; readonly strikeDamageMultiplier: 0.5; readonly extraDamagePerExcess: number }
  | { readonly kind: 'longshot_reduction_per_excess'; readonly perRank: number }
  | { readonly kind: 'walk_feet_per_excess'; readonly feetPerRank: number }
  | { readonly kind: 'brief_all_defenses_half_excess_min_1' } // Math.max(1, Math.floor(excessRank / 2))
  | { readonly kind: 'brief_all_defenses_flat'; readonly value: number }
  | { readonly kind: 'spellfused_reactive_spell' };

export type CompiledSpellAugmentEffect =
  | { readonly kind: 'range_step_delta'; readonly delta: 1 }
  | { readonly kind: 'area_step_delta'; readonly delta: 1 }
  | { readonly kind: 'force_cone_area' }
  | { readonly kind: 'extra_damage_per_archetype_rank'; readonly perRank: number }
  | { readonly kind: 'accuracy_flat'; readonly value: number }
  | { readonly kind: 'add_tag_options'; readonly tags: readonly string[] }
  | { readonly kind: 'power_attr_override'; readonly attribute: 'intelligence' }
  | { readonly kind: 'ally_immune' }
  | { readonly kind: 'calculated_roll' }
  | { readonly kind: 'desperate_exertion_boost'; readonly staminaCost: 1 }
  | { readonly kind: 'incendiary_zone_repeat'; readonly repeatDamageMultiplier: 0.5 };

export type CompiledAugmentIR =
  | {
      readonly targetKind: 'maneuver';
      readonly unitKey: string;
      readonly name: string;
      readonly effects: readonly CompiledManeuverAugmentEffect[];
      readonly condition?: AugmentCondition;
      readonly conditionDoublesBonus?: boolean;
      readonly eligibilityNote?: string;
    }
  | {
      readonly targetKind: 'spell';
      readonly unitKey: string;
      readonly name: string;
      readonly tradition?: 'arcane' | 'divine' | 'nature' | 'pact';
      readonly effects: readonly CompiledSpellAugmentEffect[];
      readonly condition?: AugmentCondition;
      readonly eligibilityNote?: string;
    };

export type CompiledMaterialExtraDamage =
  | { readonly kind: 'flat'; readonly value: number }
  | { readonly kind: 'dice'; readonly pool: DicePool };

export interface CompiledMaterialIR {
  readonly materialId: string;
  readonly name: string;
  readonly dragonType?: string;
  readonly extraDamage?: CompiledMaterialExtraDamage;
  readonly accuracyBonus?: number;
  readonly critAccuracyBonus?: number;
  readonly elementTag?: string;
  readonly tagFlips: readonly (
    | { readonly when: 'non_heavy'; readonly addTag: 'Light' }
    | { readonly when: 'heavy'; readonly removeTag: 'Heavy'; readonly addTag: 'Versatile Grip' }
    | { readonly when: 'light'; readonly removeTag: 'Light' }
    | { readonly when: 'non_heavy_non_projectile'; readonly addTag: 'Heavy' }
    | { readonly when: 'heavy_or_projectile'; readonly accuracyDelta: -1 }
  )[];
  readonly minStrNormal?: number;
  readonly minStrHeavy?: number;
  readonly doubleObjectDamage?: boolean;
  readonly vulnerabilityMaterial?: 'cold iron' | 'silver';
  readonly embeddedAction?: Extract<CompiledActionIR, { kind: 'attack' }>;
}
```

### §2.3 Build Spec, Validation & Combat Adapter Contracts

```ts
// src/builds/build_spec_types.ts
export interface BuildAugmentEntry {
  augment: string; // e.g. 'Mighty Maneuver', 'Distant Spell'
  targetAbility: string; // Canonical name in abilities.maneuvers / abilities.spells
  archetype?: ClassArchetype; // Optional disambiguator when multiple archetypes grant the augment
  excessRank?: number; // Non-negative int; derived as (archetypeRank - abilityRank) when omitted
}
```

- Replace `BuildAbilities.augments?: string[]` with `BuildAbilities.augments?: BuildAugmentEntry[]`.
- Add `'UNKNOWN_MATERIAL'`, `'INVALID_DRAGON_TYPE'`, `'MATERIAL_STRENGTH_WARNING'`, and `'UNKNOWN_AUGMENT'` to `BuildDiagnostic['code']`.
- Widen `BaseActionSpec['sourceKind']` (`src/combat/combat_types.ts:378`) to include `'material'`, and add optional `weaponIndex?: number` on `AttackActionSpec` so `static_passives.ts` matches dual-wielded identical weapons by index rather than substring.
- Extend `AttackActionSpec` (`src/combat/combat_types.ts`) with optional `rangeStepDelta?: number`, `areaStepDelta?: number`, `forceConeArea?: boolean`, and `powerAttrOverride?: 'intelligence'` for direct spell-augment wiring; deliver material/augment flat & dice extra damage via `onAttackRoll` `extra_damage` hooks (`effect.source: 'material' | 'augment'`).

---

## §3 Ordered Implementation Steps

### Step 1 — Locked Materials Generator & `audit_rules.ts` Reuse

- **Contracts:** `§2.1`
- **Files:** `typescript/src/scripts/extract_materials.ts` [new], `typescript/src/generated/materials.generated.ts` [new], `typescript/src/generated/materials.lock.json` [new], `typescript/src/scripts/audit_rules.ts`, `typescript/src/scripts/verify.ts`, `typescript/package.json`, `typescript/src/scripts/extract_materials.test.ts` [new]
- **Worker Gate:** `npx.cmd vitest run src/scripts/extract_materials.test.ts src/scripts/audit_rules.test.ts` + `npm.cmd run verify -- --gates eol,materials-lock,typecheck,lint`
- **Model:** `inherit`
- **Checklist:**
  - [x] Implement `extract_materials.ts` mirroring `extract_feats.ts` (`--check` flag + deterministic SHA-256 lockfile; reuse `stripLatexComments` from `extract_feats.ts`).
  - [x] Parse all `15` weapon special materials from `comprehensive_codex/Equipment.tex` L718–815: normalize comma-inverted titles (`Diamondsteel, Pure` → `Pure Diamondsteel`), resolve inheritance (`Pure Voidstone` → `voidstone`; `Sanctified Silver` → `silver`; `Pure Mithral` → `mithral` noted as inferred), extract `Dragonfang Breath` verbatim, and log `Adamantine` table-vs-prose mismatch note.
  - [x] Parse all `12` `Dragon Types` rows from `comprehensive_codex/Feats.tex:670` into typed `DragonTypeRecord[]`.
  - [x] Update `audit_rules.ts:1147` to consume `MATERIALS_DATA` / `DRAGON_TYPES_DATA` from `materials.generated.ts` (deleting the duplicate `parseMaterialSources` `.tex` parsing logic).
  - [x] Generate `materials.generated.ts` + `materials.lock.json`; add `extract:materials` / `extract:materials:check` to `typescript/package.json`; register `materials-lock` in `verify.ts`.
  - [x] Add `extract_materials.test.ts` verifying `15/15` materials, `12/12` `Dragon Types`, inheritance resolution, `Dragonfang Breath` extraction, `--check` pass, and lock-mismatch failure.

### Step 2 — Pure Material Lowerer & `Dragonfang Breath` Slice

- **Contracts:** `§2.1`, `§2.2` (`CompiledMaterialIR`, `CompiledActionIR` extensions)
- **Files:** `typescript/src/compiler/lower/ir.ts`, `typescript/src/compiler/lower/material_lower.ts` [new], `typescript/src/compiler/lower/material_lower.test.ts` [new], `.agent/skills/rules-compiler/SKILL.md`, `typescript/src/compiler/skill_map.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/lower/material_lower.test.ts src/compiler/skill_map.test.ts` + `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`
- **Checklist:**
  - [x] Extend `CompiledActionIR` (`kind: 'attack'`) in `ir.ts` with `sourceKind: 'material'`, optional `cannotDualStrike?: boolean`, `cooldown?: number`, and `lineWidthFt?: number`; add `CompiledMaterialExtraDamage` and `CompiledMaterialIR`.
  - [x] Implement pure `material_lower.ts` exposing `compileMaterial(record, dragonType?)` for all `15` materials (tag flips, STR thresholds, vulnerability tag, and `Ancient Dragonfang` `Dragonfang Breath`: `globalMultiplier: 2`, `halfOnMiss: true`, `cannotDualStrike: true`, `cooldown: 1`, `isMagical` from `DragonTypeRecord.source`, element tag from `tag`, `line` → `large` 10 ft wide vs. `cone` → `med`).
  - [x] Update `SKILL.md` module map (`22` pure files) and `skill_map.test.ts` (`toHaveLength(22)`).
  - [x] Add `material_lower.test.ts` covering all `15` materials, `Red` (mundane cone) vs. `Gold` (magical line) vs. `Blue` (mundane line), and missing-`dragonType` error rejection.

### Step 3 — Augment IR & Maneuver Augments (`14` Unique Titles)

- **Contracts:** `§2.2` (`CompiledAugmentIR` maneuver branch)
- **Files:** `typescript/src/compiler/lower/ir.ts`, `typescript/src/compiler/parser/augment_parser.ts` [new], `typescript/src/compiler/lower/augment_lower.ts` [new], `typescript/src/compiler/augment.test.ts` [new], `.agent/skills/rules-compiler/SKILL.md`, `typescript/src/compiler/skill_map.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/augment.test.ts src/compiler/skill_map.test.ts` + `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`
- **Checklist:**
  - [x] Add `AugmentCondition`, `CompiledManeuverAugmentEffect`, `CompiledSpellAugmentEffect`, and discriminated `CompiledAugmentIR` to `ir.ts`.
  - [x] Implement maneuver augment parsing in `augment_parser.ts` covering all `14` unique maneuver augment titles (incl. `Reckless Maneuver` cross-archetype phrasing variant and `Flurry Maneuver` combined extra strike + `0.5x` + `+1x` extra damage).
  - [x] Implement maneuver augment lowering in `augment_lower.ts` (strict fail-closed) plus pure `resolveManeuverAugmentDelta(ir, excessRank)` committing `Defensive Maneuver` to `Math.max(1, Math.floor(excessRank / 2))`.
  - [x] Update `SKILL.md` module map (`24` pure files) and `skill_map.test.ts` (`toHaveLength(24)`).
  - [x] Add maneuver augment tests in `augment.test.ts` verifying every maneuver augment unit across the live corpus compiles `complete`, testing `excessRank` scaling, and rejecting malformed prose.

### Step 4 — Spell Augments (`14` Unique), `compile_build.ts` Wiring & `51/51` Corpus Gate

- **Contracts:** `§2.2` (`CompiledAugmentIR` spell branch)
- **Files:** `typescript/src/compiler/parser/augment_parser.ts`, `typescript/src/compiler/lower/augment_lower.ts`, `typescript/src/compiler/compile_build.ts`, `typescript/src/compiler/augment.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/augment.test.ts src/compiler/corpus.test.ts` + `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`
- **Checklist:**
  - [x] Extend `augment_parser.ts` and `augment_lower.ts` with all `14` unique spell augment titles (tradition keywords `arcane`/`divine`/`nature`/`pact`, `Dragonbreath Spell`'s `"to to"` typo, `archetypeRank` scaling for `Energetic`/`Powerful`/`Smiting`, and `flat` scaling for the rest).
  - [x] Extend `BuildCompileInput` & `CompiledBuildIR` in `compile_build.ts` with optional `materialEntries` and `augmentUnits` (default empty for backward compatibility).
  - [x] Expand `augment.test.ts` to assert **all `51/51` real `5d` archetype `\parhead` units** compile strictly `complete`, verify `archetypeRank` vs `excessRank` scaling, and reject unknown/malformed spell augment prose.

### Step 5 — Build Schema & Strict Material/Augment Validation

- **Contracts:** `§2.3`
- **Files:** `typescript/src/builds/build_spec_types.ts`, `typescript/src/builds/material_augment_validator.ts` [new], `typescript/src/builds/build_validator.ts`, `typescript/src/builds/build_validator.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/builds/build_validator.test.ts` + `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`
- **Checklist:**
  - [x] Update `build_spec_types.ts`: replace `augments?: string[]` with `BuildAugmentEntry[]` and add `UNKNOWN_MATERIAL`, `INVALID_DRAGON_TYPE`, `MATERIAL_STRENGTH_WARNING`, and `UNKNOWN_AUGMENT` to `BuildDiagnostic['code']`.
  - [x] Create cohesive `material_augment_validator.ts` (keeping `build_validator.ts` lean at ~660L) enforcing: valid `material` IDs (case-insensitive vs. `MATERIALS_DATA`), required valid `dragonType` for `Dragonfang`/`Ancient Dragonfang` (warning if supplied otherwise), `MATERIAL_STRENGTH_WARNING` when STR < material minimum, and `abilities.augments[]` checks (known augment name, `targetAbility` exists in `maneuvers`/`spells`, no cross-kind maneuver↔spell targeting, no duplicate augment on the same target, non-negative `excessRank`, and derived `excessRank >= 0`).
  - [x] Wire `material_augment_validator.ts` into `build_validator.ts` and remove informational-only comments.
  - [x] Update `build_validator.test.ts:311` (`dragonType: 'fire'` → `'Red'`) and add unit tests for every new error/warning code.

### Step 6 — Combat Types, Dual-Wield Isolation & Runtime Adapter

- **Contracts:** `§2.2`, `§2.3`
- **Files:** `typescript/src/combat/combat_types.ts`, `typescript/src/builds/static_passives.ts`, `typescript/src/builds/material_augment_adapter.ts` [new], `typescript/src/builds/compiler_adapter.ts`, `typescript/src/builds/build_loader.ts`, `typescript/src/builds/static_passives.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/builds/static_passives.test.ts src/builds/starter_builds.test.ts` + `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`
- **Checklist:**
  - [x] Widen `BaseActionSpec['sourceKind']` (`combat_types.ts:378`) with `'material'`; add optional `weaponIndex`, `rangeStepDelta`, `areaStepDelta`, `forceConeArea`, and `powerAttrOverride` to `AttackActionSpec`.
  - [x] Update `static_passives.ts` `matchesWeaponAction` to match by `action.weaponIndex === mod.weaponIndex` when both are defined (fixing dual-wield identical-weapon material bleed), falling back to name matching only when `weaponIndex` is absent.
  - [x] Create cohesive `material_augment_adapter.ts` (avoiding growth in `compiler_adapter.ts` 738L): extract material entries and `\parhead` augment units (using `splitParheadSections` and PascalCase `archetypeId` matching `audit_rules.ts`), translate `CompiledMaterialIR` (`tagFlips`, element tags, `critAccuracyBonus`, `accuracyBonus`, `Dragonfang Breath` with `cannotDualStrike: true`, and `onAttackRoll` `extra_damage` hooks with `source: 'material'`), and translate direct `CompiledAugmentIR` combat modifiers (`onAttackRoll` `extra_damage` hooks with `source: 'augment'`, accuracy, `damageMultiplier`, `extraStrike`, `rangeStepDelta`, `areaStepDelta`, `forceConeArea`, `powerAttrOverride`, `Precise Spell`). Leave deferred conditional effects (`Counter`, `Ambush`, `Mobile`, `Grounded Spell`, `Spellfused Maneuver`) as metadata only.
  - [x] Wire `material_augment_adapter.ts` into `compiler_adapter.ts` (`extractBuildCompileInput`, `'material'` `sourceKind` forwarding, `cannotDualStrike` forwarding in `translateActionIr` & `mergeCompiledActions`) and `build_loader.ts`.
  - [x] Update `static_passives.test.ts:45` (`dragonType: 'fire'` → `'Red'`) and add dual-wield identical-weapon isolation tests.

### Step 7 — Integration Tests, Corpus Ratchet & Exit Verification

- **Contracts:** `§1` acceptance criteria
- **Files:** `typescript/src/builds/materials_augments.test.ts` [new], `typescript/src/compiler/corpus.test.ts`, `.agent/planning/rules_compiler_plan.md`, `.agent/planning/rules_compiler_materials_augments_reference.md`
- **Final Gate:** `npm.cmd run verify` (full default suite incl. `materials-lock`)
- **Model:** `inherit`
- **Checklist:**
  - [x] Add `materials_augments.test.ts` covering: Diamondsteel/Pure Diamondsteel crit-accuracy ordering, Adamantine/Starmetal/Voidstone extra damage (`source: 'material'` hook → `DprAttribution.materialBonus`) + accuracy + tag flips + STR warning, Mithral/Pure Mithral tag flips, Dragonfang/Ancient Dragonfang (`Red`/`Gold`/`Blue` + `cannotDualStrike`), dual-wielded identical weapons (`['smallsword', 'smallsword']`) with distinct materials isolated per index, maneuver augments (`excessRank` scaling + `DprAttribution.augmentBonus` + `Defensive Maneuver` `floor(x/2)` min 1), and spell augments (`archetypeRank` scaling).
  - [x] Confirm all `8` existing `typescript/data/builds/*.json` files remain untouched; assert `15/15` materials, `12/12` `Dragon Types`, and `51/51` augments compile strictly `complete` in `corpus.test.ts`, and ratchet `MIN_COMPILED` from `100` to `166` (`+15` materials `+51` augments, or exact verified compiled floor).
  - [x] Run full `npm.cmd run verify` (`0` errors across all default gates incl. `materials-lock`).
  - [x] Mark Stage `5d` **Done** in `rules_compiler_plan.md` and update `Status:` to `Completed (<commit>)` in `rules_compiler_materials_augments_reference.md`.

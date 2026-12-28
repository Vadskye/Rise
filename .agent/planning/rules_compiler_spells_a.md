# Stage 5f-a: Spell Foundations, Unified `functionsLike` Resolver & Instant Attacks/Debuffs/Buffs

> **Type:** Grounded sub-plan (Part 1 of 3) for Stage `5f` of [rules_compiler_plan.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_plan.md). Followed by [rules_compiler_spells_b.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_spells_b.md) and [rules_compiler_spells_c.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_spells_c.md).
> **Companion Reference:** [rules_compiler_spells_reference.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_spells_reference.md) _(permanently retained shared ledger for `5f-a`/`5f-b`/`5f-c`; omit from execution worker prompts by default)_.

---

## §0 Baseline, Session Protocol & Execution Plan

- **Verified `HEAD` (Rise):** `bc199ab24` (working tree clean prior to untracked plan files).
- **Verified baseline gate:** `npm.cmd --prefix typescript run verify -- --gates eol,feats-lock,typecheck,lint` → `eol` PASS (`490` baseline LF; `494` incl. 4 plan files), `feats-lock` PASS (`sha256=f68c42d9a830`), `typecheck` PASS (`0` errors), `lint` PASS (`0` errors, `0` warnings).
- **Live `5f` baseline:** `927` combat-relevant units (`11` cantrips + `916` spells; `51` excluded); **`63/927` parsed** (`864` failing: `390/448` `.attack`, `474/479` non-attack, `135/136` `functionsLike`). Pure modules under `src/compiler/`: **`41`** (`skill_map.test.ts`).
- **Session & stop-and-flag rules:**
  - Never read or rewrite `creature.ts` or `sheet_worker.ts` whole.
  - Keep `src/compiler/` strictly pure and acyclic (`typescript/eslint.config.mjs:75-148`). Do **not** touch `src/combat/`.
  - Edit `typescript/src/abilities/mystic_spheres/*.ts` **only** for the `3` confirmed latent bugs in Step 1 (`nonsphere_spells.ts`, `fabrication.ts`, `telekinesis.ts`).
  - Update `Rise/.agent/skills/rules-compiler/SKILL.md` and `src/compiler/skill_map.test.ts` in the same step whenever adding a file under `src/compiler/` (`41 → 44 → 45 → 46 → 47`).
  - Toggle checkboxes with `npm.cmd run plan:check`. Omit `*_reference.md` from execution worker prompts by default. Run `typecheck` before parallel `vitest` on schema/registry edits.
  - Workers return `<= 15` lines and never start Step `N+1`. Stop and flag if `HEAD`, a `§2` contract, or baseline diverges.

### Execution Plan (`Coordinator` vs. `Worker`)

Follow the **Mode** column strictly when invoked with `"Implement rules_compiler_spells_a.md"`:

| Wave | Step | Title | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1 | Fix 3 Corpus Bugs, Widen Header Metadata & `IrDurationType` | `subagent` | — | — | `inherit` | targeted + `audit:rules` + `typecheck,lint,eol` |
| 2 | Step 2 | Split Monolithic `ability_parser.ts` (`1174L → 4 files`, `41 → 44`) | `subagent` | Wave 1 | — | `inherit` | targeted + `typecheck,lint` |
| 3 | Step 3 | Unified `functionsLike` Base + `exceptThat` Delta Merger (`44 → 45`) | `subagent` | Wave 2 | — | `inherit` | targeted + `typecheck,lint` |
| 4 | Step 4 | Spell Metadata, Casting Costs, Non-Sphere & Universal Spells (`45 → 46`) | `subagent` | Wave 3 | — | `inherit` | targeted + `typecheck,lint` |
| 5 | Step 5 | Instant Spell Attacks, Composite Dice, Higher Power & Debuffs (`46 → 47`) | `subagent` | Wave 4 | — | `inherit` | targeted + `typecheck,lint` |
| 6 | Step 6 | Intermediate `5f-a` Audit Dump, Ratchet Bump & Full Gate | `subagent` | Wave 5 | — | `inherit` | full `npm.cmd run verify` |

---

## §1 Goal, Non-Goals & High-Level Design

### Goal

Eliminate the `3` confirmed Stage `5a` spell corpus bugs, expand `sentence_segmenter.ts` + `IrDurationType` verbatim for all `8` observed non-instant spell `type` values and top `cost` forms, decompose the `1,174L` `ability_parser.ts` monolith with zero behavioral change, introduce one unified lossless `functionsLike` base+delta merger covering **all `136` combat `functionsLike` spells and all `13` maneuvers**, and parse/lower instant spell attacks, composite dice (`XdY+ZdW`), `higher_of_mundane_or_magical`, `Non-Sphere Spells`, `Universal` spells, metadata/cost clauses, and instant debuff/boon spells (`src/compiler/` pure files `41 → 47`).

### Measurable Acceptance Criteria

1. `audit_rules.test.ts` asserts `excludedFunctionsLikeGaps` is `[]` and `unmappedMacros.find(m => m.macro === 'damagerankundefined')` is `undefined` (`nonsphere_spells.ts`, `fabrication.ts`, `telekinesis.ts` fixed).
2. `stripHeaderMetadata`, `IrDurationType`, `IR_DURATION_TO_ABILITY_DURATION` (`compiler_adapter.ts:93-101`), and `effectDuration` (`action_lower.ts:310-315`) preserve all `8` non-instant `type` variants verbatim (`Attune`, `Attune (deep)`, `Attune (target)`, `Attune (deep, target)`, `Sustain (minor)`, `Sustain (standard)`, `Sustain (attunable, minor)`, `Sustain (attunable, standard)`), plus spell `cost` forms (`BARRIER_COOLDOWN`, stamina from target / each target / creature, ice crystal incl. double period, brief/short-rest cooldown, dazed+cooldown, optional stamina-for-minor, vital wound).
3. `parser/ability_parser.ts` drops from `1,174L` to `<= ~400L` via clean 1-way DAG extraction (`ability_parser.ts` → `ability_clause_folder.ts` → `ability_parser_helpers.ts` → `ability_parser_types.ts`), preserving `ability_parser.ts:42` type re-exports and keeping all `301/302` maneuvers and Stage `5c` builds unchanged.
4. `parser/functions_like_delta.ts` resolves and merges all `136` combat `functionsLike` spells (incl. caller `cost`/`type` override on the `6` `mass: true` spells: `Attune` → `Attune (target)`) **and** all `13` maneuver `functionsLike` entries (`dirty_fighting.ts` ×8, `flurry_of_blows.ts`, `mobile_hunter.ts`, `unbreakable_defense.ts` ×3) via one shared path; `ClassifiedUnit` carries `metadata` so `audit_rules_unparsed.ts` uses the structured path.
5. `Non-Sphere Spells` (`47/47`), `Universal` (`5/5` generic-defense/tag metadata), `spark`, `fortifying boon`, `true strike`, and `empowered true strike` parse cleanly.
6. Composite dice (`2d6+1d6 damage`, `25×`), `higher_of_mundane_or_magical` (`18×`), corrode/acid DoTs, and instant single/multi/area spell attack/debuff patterns parse cleanly in `parser/patterns/spell_attacks_debuffs.ts` with zero registry collisions.
7. `skill_map.test.ts` passes with **`47`** pure non-test `.ts` files, `corpus.test.ts` raises `MIN_COMPILED`, `$env:TEMP/rise_5fa_remaining.json` records remaining failures for `5f-b`, and full `npm.cmd run verify` passes.

### Non-Goals

- Zones, walls with HP, repeating/escalating hazards, poison stage progression, and sustain/attune maintenance rules (Stage `5f-b`).
- Movement/flight/swim/glide speeds, polymorph natural weapons, summons/companions, and long-tail niche spheres (Stage `5f-c`).
- Rewriting `src/combat/` hooks or deleting legacy parsers (`parse_attack_effect.ts` retires in Stage `5h`).

---

## §2 Concrete Contracts

### §2.1 Expanded `AbilityTypeSpec`, `AbilityCostSpec` & `IrDurationType`

```ts
// parser/sentence_segmenter.ts
export type AbilityTypeSpec =
  | { readonly kind: 'sustain'; readonly action: 'standard' | 'minor' | 'move'; readonly attunable?: boolean }
  | { readonly kind: 'attune'; readonly deep?: boolean; readonly target?: boolean };

export type AbilityCostSpec =
  | {
      readonly kind: 'stamina';
      readonly amount: number;
      readonly fromTarget?: boolean;
      readonly perTarget?: boolean;
      readonly onlyIfCreature?: boolean;
      readonly exertionCondition?: 'unless_vital_wound' | 'only_if_hits';
    }
  | { readonly kind: 'no_move_rest_of_turn' }
  | { readonly kind: 'barrier_cooldown' }
  | { readonly kind: 'brief_cooldown'; readonly dazed?: boolean }
  | { readonly kind: 'stamina_dazed_short_rest_cooldown'; readonly amount: number }
  | { readonly kind: 'ice_crystal'; readonly amount: number; readonly optional?: boolean; readonly alsoBarrierCooldown?: boolean }
  | { readonly kind: 'optional_stamina_for_minor' }
  | { readonly kind: 'vital_wound_no_effect' }
  | { readonly kind: 'see_text' };

// lower/ir.ts — match ActiveAbilityDurationType verbatim (active_abilities.ts:93-101)
export type IrDurationType =
  | 'instant'
  | 'sustain_minor'
  | 'sustain_standard'
  | 'sustain_attunable_minor'
  | 'sustain_attunable_standard'
  | 'attune'
  | 'attune_deep'
  | 'attune_target'
  | 'attune_deep_target';
```

### §2.2 Unified `parser/functions_like_delta.ts`

```ts
export interface FunctionsLikeDeltaInput {
  readonly base: ParsedAbility;
  readonly exceptThatChain: readonly string[];
  readonly mass?: boolean;
  readonly callerKey: string;
  readonly callerRank?: number;
  readonly callerCost?: AbilityCostSpec;
  readonly callerType?: AbilityTypeSpec;
}

export type FunctionsLikeDeltaResult =
  | { readonly ok: true; readonly ability: ParsedAbility }
  | { readonly ok: false; readonly sourceKey: string; readonly reasonCode: 'UNPARSED_CLAUSE'; readonly unparsedClauses: readonly string[]; readonly message: string };

export function applyFunctionsLikeDeltas(input: FunctionsLikeDeltaInput): FunctionsLikeDeltaResult;
export function parseAbilityFromUnit(unit: IntermediateUnit): AbilityParseResult;
```

- Handles all observed spell deltas (`damage_upgrade`, `damage_upgrade_both`, `double_extra_damage`, `double_weapon_damage`, `area_increase`, `target_five_creatures`, `weapon_die_bump`, `normal_attunement`, `also_briefly_shielded`, `heal_upgrade`, `strike_at_destination`) **and** all `13` maneuver `exceptThat` deltas (`dirty_fighting.ts` ×8, `flurry_of_blows.ts:167`, `mobile_hunter.ts:275`, `unbreakable_defense.ts` ×3).
- Applies caller `cost`/`type` overrides explicitly (covers all `6` `mass: true` spells changing `Attune` → `Attune (target)`).
- Fails closed on any unrecognized `exceptThat` delta (zero silent drops).
- `parseAbilityFromUnit(unit)` routes units with `metadata?.functionsLikeBase` + `metadata?.baseNormalizedText` through base parse → `applyFunctionsLikeDeltas`, keeping `parseActiveAbility(text, sourceKey)` unchanged for unit tests.

### §2.3 Spell Metadata & Composite Damage Additions

```ts
// parser/ability_parser_types.ts
export interface ParsedCastingMeta {
  readonly noSomatic?: boolean;
  readonly freeHandRequired?: boolean;
  readonly shadowedRequired?: boolean;
  readonly environmentalPrereqs?: readonly string[];
}

// parser/patterns/shared.ts:162 (extend existing ParsedDamageFormula)
export interface ParsedDamageFormula {
  readonly dice: DicePool;
  readonly extraDice?: DicePool; // composite dice e.g. 2d6+1d6
  // ...existing powerFactor, powerPerDie, doubleExtraDamage preserved
}
```

- `ParsedAbility` adds optional `readonly castingMeta?: ParsedCastingMeta;` and `readonly genericSphereChoice?: boolean;` (for `Universal` mystic sphere spells).

---

## §3 Ordered Steps

### Step 1: Fix 3 Corpus Bugs, Widen Header Metadata & `IrDurationType`
- **Contracts:** `§2.1`
- **Files:**
  - `typescript/src/abilities/mystic_spheres/nonsphere_spells.ts`
  - `typescript/src/abilities/mystic_spheres/fabrication.ts`
  - `typescript/src/abilities/mystic_spheres/telekinesis.ts`
  - `typescript/src/compiler/parser/sentence_segmenter.ts`
  - `typescript/src/compiler/lower/ir.ts`
  - `typescript/src/compiler/lower/action_support_lower.ts`
  - `typescript/src/compiler/lower/action_lower.ts`
  - `typescript/src/builds/compiler_adapter.ts`
  - `typescript/src/compiler/parser/sentence_segmenter.test.ts`
  - `typescript/src/scripts/audit_rules.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/parser/sentence_segmenter.test.ts src/compiler/lower/action_lower.test.ts src/abilities/mystic_spheres/get_spell_by_name.test.ts src/scripts/audit_rules.test.ts` and `npm.cmd run audit:rules -- --json`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint`
- **Model:** `inherit`

- [x] Add `'nine', 'ten'` to `rankWords` in `nonsphere_spells.ts:7` (fixing all `8` `\damagerankundefined` spells; leave `createAreaSpell` untouched).
- [x] Add `abilityType: 'cantrip'` to `functionsLike` in `Greater Fabricate Trinket` (`fabrication.ts:37`) and `Mighty Distant Hand` (`telekinesis.ts:40`).
- [x] Extend `AbilityTypeSpec`, `AbilityCostSpec`, `TYPE_*_RE`, and `COST_*_RE` in `sentence_segmenter.ts` per `§2.1` (incl. `cryomancy.ts:6-7` double-period ice crystal, `prayer.ts:240` `from each target`, `polymorph.ts:324` `if it is a creature`, and `chronomancy.ts:413` dazed+short-rest cooldown).
- [x] Extend `IrDurationType` (`ir.ts`), `resolveDurationType` (`action_support_lower.ts`), `IR_DURATION_TO_ABILITY_DURATION` (`compiler_adapter.ts:93-101`), and `effectDuration` (`action_lower.ts:310-315`: `attune_target`/`attune_deep_target` → `'attuned'`, `sustain_attunable_minor`/`sustain_attunable_standard` → `'sustained'`).
- [x] Update `audit_rules.test.ts:45` (`toHaveLength(0)`) and `:84-91` (`expect(damagerankUndefined).toBeUndefined()`), and add `sentence_segmenter.test.ts` coverage for all `8` `type` forms and new `cost` forms.

### Step 2: Split Monolithic `ability_parser.ts` (`1174L → 4 files`, `41 → 44`)
- **Contracts:** `None` (behavior-preserving verbatim extraction)
- **Files:**
  - `typescript/src/compiler/parser/ability_parser_types.ts` [new]
  - `typescript/src/compiler/parser/ability_parser_helpers.ts` [new]
  - `typescript/src/compiler/parser/ability_clause_folder.ts` [new]
  - `typescript/src/compiler/parser/ability_parser.ts`
  - `Rise/.agent/skills/rules-compiler/SKILL.md`
  - `typescript/src/compiler/skill_map.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/skill_map.test.ts src/compiler/corpus.test.ts`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [x] Extract exported interfaces/types (`ParsedDotSpec` through `AbilityAccumulator`, `:47-256`) verbatim into `parser/ability_parser_types.ts` (`~220L`).
- [x] Extract shared helpers (`:269-467`, incl. `pushOrMergeSpatialRider`, `pushUniqueExertion`, `applyBoilerplateConstant`) verbatim into `parser/ability_parser_helpers.ts` (`~200L`).
- [x] Extract `foldClauseItem` (`:468-980`) verbatim into `parser/ability_clause_folder.ts` (`~515L`, pure 1-way DAG importing only `ability_parser_types.ts` and `ability_parser_helpers.ts`).
- [x] Keep `buildParsedAbility`, `parseActiveAbility`, and all public re-exports (incl. `export type { AbilityCostSpec, AbilityTypeSpec, ClauseSection }` at `:42`) inside `parser/ability_parser.ts` (`<= ~370L`).
- [x] Update `SKILL.md` Module Map and `skill_map.test.ts` (`41 → 44`); confirm `corpus.test.ts` passes unchanged.

### Step 3: Unified `functionsLike` Base + `exceptThat` Delta Merger (`44 → 45`)
- **Contracts:** `§2.2`
- **Files:**
  - `typescript/src/compiler/parser/functions_like_delta.ts` [new]
  - `typescript/src/compiler/frontends.ts`
  - `typescript/src/compiler/lower/action_lower.ts`
  - `typescript/src/scripts/audit_rules.ts`
  - `typescript/src/scripts/audit_rules_unparsed.ts`
  - `typescript/src/compiler/corpus.test.ts`
  - `typescript/src/compiler/parser/functions_like_delta.test.ts` [new]
  - `Rise/.agent/skills/rules-compiler/SKILL.md`
  - `typescript/src/compiler/skill_map.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/parser/functions_like_delta.test.ts src/compiler/frontends.test.ts src/compiler/corpus.test.ts src/compiler/parser/maneuver_brawling_followups.test.ts src/compiler/parser/maneuver_debuffs_shouts.test.ts src/compiler/parser/maneuver_movement_geometry.test.ts src/compiler/parser/maneuver_support.test.ts src/compiler/parser/maneuver_parries_effects.test.ts src/compiler/skill_map.test.ts`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [x] Implement `applyFunctionsLikeDeltas` and `parseAbilityFromUnit` in `parser/functions_like_delta.ts` per `§2.2`, covering all spell deltas and all `13` maneuver `exceptThat` deltas (`dirty_fighting.ts` ×8, `flurry_of_blows.ts:167`, `mobile_hunter.ts:275`, `unbreakable_defense.ts` ×3).
- [x] Preserve caller `rank`, `tags`, `roles`, `mass`, `name`, `cost`, and `type` overrides (covering all `6` `mass: true` spells changing `Attune` → `Attune (target)`).
- [x] Store `baseNormalizedText` (containing base `Cost:`/`Type:`/`attack`/`effect`) on `IntermediateUnit.metadata` in `frontends.ts` alongside existing `metadata.exceptThatChain` (`:116`), add optional `metadata?: Readonly<Record<string, UnitMetadataValue>>` to `ClassifiedUnit` (`audit_rules.ts:80-89`), and wire `audit_rules_unparsed.ts:65` + `compileActiveAbility` (`action_lower.ts:431`) + `corpus.test.ts:206` to call `parseAbilityFromUnit(unit)`.
- [x] Update `SKILL.md` and `skill_map.test.ts` (`44 → 45`).
- [x] Add unit tests covering `mass: true` spells, maneuver `functionsLike` deltas, caller-rank/type overrides, fail-closed rejection of unknown `exceptThat` prose, and lowering regression checks for `Fire Shield`, `Arcane Surge`, `Haste`, and `Delayed Fireball`.

### Step 4: Spell Metadata, Casting Costs, Non-Sphere & Universal Spells (`45 → 46`)
- **Contracts:** `§2.3`
- **Files:**
  - `typescript/src/compiler/parser/ability_parser_types.ts`
  - `typescript/src/compiler/parser/ability_clause_folder.ts`
  - `typescript/src/compiler/parser/ability_parser.ts`
  - `typescript/src/compiler/parser/patterns/spell_metadata_boons.ts` [new]
  - `typescript/src/compiler/parser/clause_patterns.ts`
  - `typescript/src/compiler/lower/action_lower.ts`
  - `typescript/src/compiler/parser/spell_metadata_boons.test.ts` [new]
  - `Rise/.agent/skills/rules-compiler/SKILL.md`
  - `typescript/src/compiler/skill_map.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/parser/spell_metadata_boons.test.ts src/compiler/skill_map.test.ts`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [x] Add `ParsedCastingMeta` and `genericSphereChoice` per `§2.3` and forward them in `buildParsedAbility` (`ability_parser.ts`).
- [x] Create `parser/patterns/spell_metadata_boons.ts` covering `no somatic components` (`30×`), `free hand to cast` (`27×`), `must be shadowed` (`9×`), `must be within/touching` prerequisite clauses, `Universal Mystic Spheres` targeting sentences (`5` `Universal` spells), ally boons (`True Strike`, `Empowered True Strike`, `Fortifying Boon`), `Spark`, and `Rocky Carapace`.
- [x] Register `SPELL_METADATA_BOON_PATTERNS` in `activeAbilityRegistry` (`clause_patterns.ts`), update `SKILL.md` and `skill_map.test.ts` (`45 → 46`).
- [x] Verify all `47/47` `Non-Sphere Spells` and `5/5` `Universal` spells parse cleanly.

### Step 5: Instant Spell Attacks, Composite Dice, Higher Power & Debuffs (`46 → 47`)
- **Contracts:** `§2.3`
- **Files:**
  - `typescript/src/compiler/parser/patterns/shared.ts`
  - `typescript/src/compiler/parser/patterns/spell_attacks_debuffs.ts` [new]
  - `typescript/src/compiler/parser/clause_patterns.ts`
  - `typescript/src/compiler/parser/ability_clause_folder.ts`
  - `typescript/src/compiler/lower/action_lower.ts`
  - `typescript/src/compiler/parser/spell_attacks_debuffs.test.ts` [new]
  - `Rise/.agent/skills/rules-compiler/SKILL.md`
  - `typescript/src/compiler/skill_map.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/parser/spell_attacks_debuffs.test.ts src/compiler/lower/action_lower.test.ts src/compiler/skill_map.test.ts`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`

- [x] Extend `ParsedDamageFormula` in `shared.ts:162` with optional `extraDice?: DicePool` (combining `XdY+ZdW` in `action_lower.ts`).
- [x] Create `parser/patterns/spell_attacks_debuffs.ts` covering: composite dice (`XdY+ZdW damage`, `25×`), `higher of your magical power and your mundane power` (`18×`), standalone `XdY damage.` (`8×`), `make an attack vs. <def> against <N> creature(s) within <range>` variants, `once per turn per target` (`11×`), `(target) choose up to <N> creatures from among yourself and your allies`, `corrodes for <dice> damage + half power` (`8×`), defense penalties vs. tags/projectiles (`Guiding Winds`), and conditional accuracy bonuses (e.g., body of water within short range).
- [x] Register `SPELL_ATTACK_DEBUFF_PATTERNS` in `activeAbilityRegistry` (`clause_patterns.ts`), update `SKILL.md` and `skill_map.test.ts` (`46 → 47`).
- [x] Add unit tests covering composite dice sum invariance, `higher_of_mundane_or_magical`, corrode DoT lowering, negative/reject tests for malformed optional clauses, and direct-attack spells across `Pyromancy`, `Electromancy`, `Cryomancy`, and `Aeromancy`.

### Step 6: Intermediate `5f-a` Audit Dump, Ratchet Bump & Full Gate
- **Contracts:** `None`
- **Files:**
  - `typescript/src/compiler/corpus.test.ts`
- **Worker Gate:** `npm.cmd run audit:rules -- --corpus spell --unparsed --limit 40` + write clustered remaining `5f` failures to `$env:TEMP/rise_5fa_remaining.json`
- **Wave / Final Gate:** Full `npm.cmd run verify` (once)
- **Model:** `inherit`

- [x] Measure exact `5f-a` spell/cantrip parse count (with `functionsLike` resolved) and record remaining clusters to `$env:TEMP/rise_5fa_remaining.json` for Stage `5f-b` kickoff.
- [x] Raise `MIN_COMPILED` in `corpus.test.ts` and add initial `MIN_SPELLS_PARSED` floor (keep `MAX_ESCAPE_HATCHES = 2` and `MIN_MANEUVERS_COMPLETE = 301`).
- [x] Run full `npm.cmd run verify` (confirm `0` errors across all gates, including `audit_rules.test.ts` asserting `damagerankundefined` absent and `excludedFunctionsLikeGaps` empty).

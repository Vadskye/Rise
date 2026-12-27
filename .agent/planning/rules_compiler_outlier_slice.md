# Stage 5c: Outlier-First & Benchmark Vertical Slice

> **Parent Roadmap:** Stage `5c` of [rules_compiler_plan.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_plan.md).  
> **Reference Ledger:** [rules_compiler_outlier_slice_reference.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_outlier_slice_reference.md) (evidence, `.tex`-vs-code drift audit, LOC headroom, and decisions).

---

## §0 Baseline, Session Protocol & Execution Plan

- **Baseline `HEAD`:** `Rise` `44b0e539a` (working tree: clean).
- **Verified baseline gate:** `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` (in `typescript/`):
  - `eol`: PASS (`428` checked files use LF)
  - `feats-lock`: PASS (`89` feats, `428` features, `32` embedded abilities, `sha256=f68c42d9a830`)
  - `typecheck`: PASS (`0` errors on `tsconfig.json` & `tsconfig.test.ts`)
  - `lint`: PASS (`0` errors, `0` warnings)
- **Verified Stage `5c` corpus slice (8 starter builds in `typescript/data/builds/`):** `15` archetypes (`52` active `RankAbility` rows at build ranks), `8` feats (`23` level `<= 11` `feat_feature` rows: `22` combat-relevant incl. `Ghostblade:6:0` `Spectral Slice` + `1` `excluded_non_combat` `Toughness:6:1`; `21` level `12/18` rows deferred to `5g`), `17` unique maneuvers, `9` unique spells (`100` combat-relevant units + `1` excluded = `101` active rows).
- **ESLint purity invariant (`typescript/eslint.config.mjs:75–148`):** Non-test files in `src/compiler/` MUST NOT import `src/combat/`, `src/builds/`, `classes/archetypes`, `Creature`, `weapons`, `fs`, `path`, `process`, or `typescript`, and MUST NOT call `JSON.stringify` or `Math.random()`. Compiler modules emit pure IR types (`src/compiler/lower/ir.ts`); `src/builds/compiler_adapter.ts` translates pure IR to `CombatActionSpec`, `CreaturePassiveMod`, and `SnapshotPassiveMod`.
- **Code readability & comment standard:**
  - Every new non-test file in `src/compiler/` begins with a concise file-header docblock matching existing modules (layer/responsibility and purity role); every new exported type or function carries brief JSDoc.
  - Add short inline "why" comments on non-obvious invariants (inclusive `hp <= injuryPoint` boundary, `replace_with_bonus` keeping the reroll as written, post-recalc `Ghostblade:1:0` delta avoiding `durability` mutation, `Sweeping` `removeTag`+`addTag`, `Mage Armor` free-hand `+2` Armor / `+1` durability rule, and each of the 5 legacy `.tex`-vs-code drift deltas).
  - Keep new files modular using the decomposition cues noted in each step rather than accumulating single giant switches.
- **Worker context & token-hygiene rules:**
  - Omit `rules_compiler_outlier_slice_reference.md` from execution worker prompts (use only for Phase 5 review or contract debugging); the exact citations and unit lists needed by each step are inlined below.
  - After Wave 1 lands, Steps `4a`, `4b`, `5a`, and `5b` should dump normalized unit text with `npm.cmd run audit:rules -- --build <name>` or `--unit <unitKey>` instead of hunting manually through `src/abilities/` and `Feats.tex`.
  - Batch independent reads/edits; slice large files (`combat_turn.ts`, `action_ai.ts`, `audit_rules.ts`, `build_validator.ts`) via `rg -n` + `StartLine`/`EndLine`. Never read `creature.ts` or `sheet_worker.ts` whole.
  - Finish all edits in a step before running independent read-only gates in parallel.
  - Do not load unrelated domain/test skills for pure CLI/doc/ratchet steps.
  - Flip checkboxes deterministically with `npm.cmd run plan:check` (from `typescript/`); do not echo checklists.
  - **Stop-and-flag:** Halt and report if `HEAD`, a `§2` contract, or a baseline count diverges unexpectedly. Never start Stage `5d` inside this plan's session.

### Execution Plan (`Coordinator` vs. `Worker`)

Follow the **Mode** column strictly when invoked with `"Implement rules_compiler_outlier_slice.md"`:

- **`inline`:** Execute directly in this session; run the listed gate before advancing.
- **`subagent` / `parallel`:** Coordinator dispatches each step via `invoke_subagent` with only its checklist, listed `§2` contract section(s), and Worker Gate. Wait for the wave, run the Wave Gate (`npm.cmd run verify -- --gates typecheck,lint,prettier-check`), then launch the next wave. Workers return `<= 15` lines and never start Step `N+1`.

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Turn Budget | Gate |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1, Step 2, Step 3 | `parallel` | — | Yes (0 overlap) | `inherit` | `<= 25` / `<= 15` / `<= 10` | workers: targeted vitest; coordinator: `typecheck,lint,prettier-check` |
| 2 | Step 4a | `subagent` | Wave 1 | — | `inherit` | `<= 20` | worker: parser/visitor tests; coordinator: `typecheck,lint,prettier-check` |
| 3 | Step 4b | `subagent` | Wave 2 | — | `inherit` | `<= 20` | worker: action lower/escape_hatches/skill_map tests; coordinator: `typecheck,lint,prettier-check` |
| 4 | Step 5a | `subagent` | Wave 3 | — | `inherit` | `<= 20` | worker: archetype passive/skill_map tests; coordinator: `typecheck,lint,prettier-check` |
| 5 | Step 5b | `subagent` | Wave 4 | — | `inherit` | `<= 20` | worker: feat passive/build compile/skill_map tests; coordinator: `typecheck,lint,prettier-check` |
| 6 | Step 6a | `subagent` | Wave 5 | — | `inherit` | `<= 20` | worker: `build_loader.test.ts`; coordinator: `typecheck,lint,prettier-check` |
| 7 | Step 6b | `subagent` | Wave 6 | — | `inherit` | `<= 15` | worker: `starter_builds.test.ts`; coordinator: `typecheck,lint,prettier-check` |
| 8 | Step 7 | `inline` | Wave 7 | — | `inherit` | `<= 15` | full `npm.cmd run verify` + `audit:rules` + doc sync |

---

## §1 Goal, Non-Goals & High-Level Design

### Goal & Measurable Exit Criteria

Compile every active-at-build-rank/level unit referenced by the **8 starter builds** (`stock_fighter_11`, `stock_rogue_11`, `stock_cleric_11`, `stock_wizard_11`, `outlier_crit_explosion_striker`, `outlier_dual_strike_stacker`, `outlier_buff_stacking_caster`, `outlier_stamina_burst`) strictly fail-closed onto Phase 2/5b engine hooks, wire an opt-in compiled build path with a dual isolated staging-`Creature` parity oracle, suppress `UNCOMPILED_FEAT` per compiled feat, and lock monotonic ceilings in `corpus.test.ts`.

1. `100/100` active combat-relevant starter-build units compile cleanly (`status: 'complete'`, or registered 1-of-1 escape hatch; `Toughness:6:1` classified `excluded_non_combat`; unchosen `5d`/`5g` choice containers explicitly typed `pending_choice`).
2. `ESCAPE_HATCH_REGISTRY` holds `<= 2` entries (`spell:delayed fireball`, `maneuver:two-weapon rend`), `0` Rule-of-Two candidates, and `0` unexpectedly `graduationReady` entries. Both escape-hatch units still execute their core modeled combat action (only the bespoke 1-of-1 rider is excluded).
3. `loadBuildSpec(..., { useCompiler: true })` passes static + action-level parity against legacy `*Modifiers()` via two isolated staging `Creature`s on all 8 starter builds (asserting the 5 verified legacy `.tex`-vs-code drift deltas explicitly).
4. `UNCOMPILED_FEAT` is suppressed strictly for the 8 compiled feats while remaining emitted for uncompiled feats (`Arbalist` test assertions preserved).
5. `audit:rules` supports `--corpus`, `--build`, and `--unit` filters; `src/compiler/parser/` and `src/compiler/lower/` exist with `SKILL.md` + `skill_map.test.ts` at `1:1` parity (`21` pure non-test modules).
6. Full `npm.cmd run verify` passes with `corpus.test.ts` ratchet raised (`MIN_COMPILED = 100`, `MAX_ESCAPE_HATCHES = 2`).

### Non-Goals

- Modifying any of the 8 starter build JSONs (no `specialMaterials`, `augments`, or invented `subChoice` picks added in `5c`; `5d` exercises materials/augments for `6a`).
- Compiling archetype ranks above each build's active rank (`rank > 3` or `4`) or feat features at level `12`/`18` (deferred to `5g`).
- Editing or splitting `src/compiler/normalize.ts` (`488L`) — all required macros already exist.
- Retiring `*Modifiers()`, `parse_attack_effect.ts`, or `parse_archetype_active_ability.ts` (deferred to `5h`).
- Defaulting `useCompiler` to `true` globally (stays opt-in default `false` in `5c`).

### Key Design Choices (Why)

- **Pure IR boundary (`src/compiler/lower/ir.ts`) + `src/builds/compiler_adapter.ts`:** Respects ESLint's ban on importing `combat/` or `builds/` inside `src/compiler/`.
- **Reusable engine mini-slices + generalized passive payloads:** Keeps `CombatHookKind` / `AttackActionSpec` / `SelfBuffActionSpec` / `PassiveModPayload` free of 1-of-1 named feat/archetype IDs; reuses `combat_turn.ts:102` `rollD10WithMode`, `combat_turn.ts:855` `onAttacked`, and `ActiveEffect.anchoredToId`.
- **`src/compiler/compile_build.ts` at compiler root:** Orchestrates both `parser/` and `lower/` without creating an import cycle or burying the top-level entrypoint inside `lower/`.
- **Split passive lowerers (`archetype_passive_lower.ts` vs. `feat_passive_lower.ts`):** Prevents a single oversized monolith while sharing modifier-parsing helpers in `parser/passive_parser.ts`.
- **Extend `SnapshotPassiveMod` for per-weapon `Weapon Focus`:** Adds `weapon_dice_increment` and `strike_accuracy` scoped by `weaponIndex` so `morningstar`/`battleaxe` are never buffed when only `smallsword`/`kama` is focused.
- **Post-recalc `Ghostblade:1:0` delta:** Applies `max(Con, min(Dex, Wil))` after attribute scaling/`Assassin's Grace` as a `hit_points_max` delta without mutating `durability`.
- **Zero legacy removal risk:** Legacy `*Modifiers()` stays default (`useCompiler: false`) and completely untouched; rollback is trivial.

---

## §2 Concrete Contracts

### §2.1 Engine Mini-Slice Extensions (`src/combat/combat_types.ts`)

Add optional fields directly on `AttackActionSpec` and `SelfBuffActionSpec`:

```ts
export interface ConditionalSecondaryDefense {
  readonly defense: RiseDefense;
  readonly extraDamagePowerFactor?: 0.5 | 1;
  readonly missAccuracyPenalty?: number;
  readonly missPenaltyDuration?: ActiveEffectDuration;
  readonly hitConditionEffect?: EffectId;
  readonly triggerOn?: 'hit' | 'injury';
}

export interface AttackActionSpec extends BaseActionSpec {
  // ...existing fields unchanged...
  rerollMode?: 'lower' | 'replace_with_bonus';
  rerollStaminaCost?: number;
  rerollAccuracyBonus?: number;
  cannotDesperateExertion?: boolean;
  cannotCrit?: boolean;
  strikeCount?: number;
  isDualStrike?: boolean;
  extraDamageRequires?: 'unaware_or_ally' | 'prone';
  doubleExtraIfFullyUnaware?: boolean;
  noExtraIfCritImmune?: boolean;
  conditionalExtra?: ConditionalSecondaryDefense;
}

export interface SelfBuffActionSpec extends BaseActionSpec {
  // ...existing fields unchanged (effectsToApply[i] already has durationRemaining?: number)...
  /** Applied on use/sustain only when hp > injuryPoint (inclusive injured = <=). */
  selfDamageFractionMaxHp?: number;
  requireInjured?: boolean;
}

export interface ActiveEffect {
  // ...existing fields unchanged (anchoredToId?: string already exists at L486)...
  hooks?: readonly CombatHookEntry[];
}
```

### §2.2 Pure Compiler AST Additions (`src/compiler/ast.ts`)

Closed unions throughout (zero open `string` fields for attributes, stats, or sizes). Group `AttackClauseOptions` into cohesive sub-structs matching `combat_types.ts` instead of one flat bag, keep `PassiveModPayload` free of hardcoded literal tags/sizes, and add one leaf `ActionAst` variant (`action_passive_mod`) so `visitor.ts` stays unified across 4 top-level AST unions:

```ts
export type CompilerDerivedStatKey =
  | 'hit_points_max' | 'injury_point' | 'maximum_stamina' | 'attunement_points'
  | 'armor_defense' | 'brawn' | 'fortitude' | 'reflex' | 'mental'
  | 'accuracy' | 'brawling_accuracy' | 'accuracy_with_strikes'
  | 'mundane_power' | 'magical_power' | 'speed' | 'vital_rolls'
  | 'weapon_dice_increment' | 'durability';

export type AreaSizeCode = 'tiny' | 'small' | 'med' | 'large' | 'huge' | 'gargantuan';
export type RangeBandCode = 'adjacent' | 'short' | 'medium' | 'long' | 'distant' | 'extreme';

export interface AttackRerollOptions {
  readonly mode: 'lower' | 'replace_with_bonus';
  readonly staminaCost?: number;
  readonly accuracyBonus?: number;
}

export interface AttackExtraDamageOptions {
  readonly requires: 'unaware_or_ally' | 'prone';
  readonly dice?: DicePool;
  readonly powerFactor?: 0.5 | 1;
  readonly doubleIfFullyUnaware?: boolean;
  readonly noIfCritImmune?: boolean;
}

export interface ConditionalSecondaryDefenseIR {
  readonly defense: RiseDefense;
  readonly extraDamagePowerFactor?: 0.5 | 1;
  readonly missAccuracyPenalty?: number;
  readonly missPenaltyDuration?: 'fixed' | 'circumstance';
  readonly hitConditionEffect?: EngineEffectId;
  readonly triggerOn?: 'hit' | 'injury';
}

export interface AttackClauseOptions {
  readonly isStrike?: boolean;
  readonly isMelee?: boolean;
  readonly isDualStrike?: boolean;
  readonly strikeCount?: number;
  readonly accuracyModifier?: number;
  readonly critAccuracyBonus?: number;
  readonly weaponMultiplier?: number;
  readonly globalMultiplier?: number;
  readonly halfOnMiss?: boolean;
  readonly cannotCrit?: boolean;
  readonly cannotDesperateExertion?: boolean;
  readonly staminaCost?: number;
  readonly reroll?: AttackRerollOptions;
  readonly extraDamage?: AttackExtraDamageOptions;
  readonly conditionalExtra?: ConditionalSecondaryDefenseIR;
}

export type PassiveModPayload =
  | { readonly kind: 'attribute'; readonly attribute: RiseAttribute; readonly value: number }
  | { readonly kind: 'derived_stat'; readonly stat: CompilerDerivedStatKey; readonly value: number; readonly minConstitution?: number }
  | { readonly kind: 'tag_defense'; readonly mode: 'immune' | 'resistant' | 'vulnerable'; readonly tag: string }
  | { readonly kind: 'crit_accuracy'; readonly bonus: number; readonly requiresSubChoice?: boolean }
  | { readonly kind: 'weapon_dice_increment'; readonly bonus: number; readonly requiresSubChoice?: boolean }
  | { readonly kind: 'strike_accuracy'; readonly bonus: number; readonly requiresSubChoice?: boolean }
  | { readonly kind: 'hp_attr_override'; readonly rule: 'lower_dex_wil'; readonly optional: true }
  | { readonly kind: 'armor_class_conditional'; readonly lightSpeed: number; readonly mediumMaxDex: number; readonly heavyDefenseBonus: number }
  | { readonly kind: 'optional_shield_armor'; readonly armorBonus: number; readonly durabilityBonus: number; readonly optionalShieldBonus: number }
  | { readonly kind: 'conditional_weapon_tag'; readonly grip: 'two_handed'; readonly addTag: string; readonly upgradeIncrement: number }
  | { readonly kind: 'conditional_area_expand'; readonly tag: string; readonly removesHalfOnMiss: true }
  | { readonly kind: 'pending_choice'; readonly owner: '5d' | '5g'; readonly choiceKind: string }
  | { readonly kind: 'non_combat_access'; readonly note: string };
```

`ClauseAst`'s `clause_attack` gains `readonly options?: AttackClauseOptions;`. `ActionAst` gains `| { readonly kind: 'action_passive_mod'; readonly mod: PassiveModPayload; readonly sourceKey: string; readonly span?: SourceSpan }` (keeps `parseOnly` on the existing `ClauseAst` boundary without adding a 5th AST union). `visitor.ts` adds `action_passive_mod` to all three exhaustive switches:
- `getAstChildren` (`L75`): returns `[]`.
- `dispatchWalk` (`L143`, action arm `L160–169`): calls `walker.action?.(node); return;` (so action walkers visit it).
- `mapAst` (`L196`): calls `applyAction(node, mapper)` (so action mappers can rewrite it).

### §2.3 Pure Compiler IR (`src/compiler/lower/ir.ts`)

Zero imports from `combat/` or `builds/`.

```ts
export type IrUsageTime = 'standard' | 'minor' | 'elite' | 'triggered';
export type IrDurationType = 'instant' | 'sustain_minor' | 'sustain_standard' | 'attune' | 'attune_deep';

export type CompiledActionIR =
  | {
      readonly kind: 'attack';
      readonly unitKey: string;
      readonly name: string;
      readonly sourceKind: 'maneuver' | 'spell' | 'cantrip' | 'feat_feature';
      readonly rank: number;
      readonly isMagical: boolean;
      readonly defenses: readonly RiseDefense[];
      readonly damageDice?: DicePool;
      readonly powerMultiplier: 0 | 0.5 | 1;
      readonly useHigherPower?: boolean;
      readonly areaShape?: 'cone' | 'radius' | 'line' | 'burst';
      readonly areaSize?: AreaSizeCode;
      readonly range?: RangeBandCode;
      readonly usageTime: IrUsageTime;
      readonly durationType?: IrDurationType;
      readonly options: AttackClauseOptions;
      readonly hooks: readonly CompiledHookIR[];
      readonly escapeHatch?: boolean;
    }
  | {
      readonly kind: 'self_buff';
      readonly unitKey: string;
      readonly name: string;
      readonly sourceKind: 'maneuver' | 'spell' | 'cantrip';
      readonly usageTime: IrUsageTime;
      readonly durationType: IrDurationType;
      readonly durationRemaining?: number;
      readonly selfDamageFractionMaxHp?: number;
      readonly requireInjured?: boolean;
      readonly effects: readonly { readonly effectId: EngineEffectId; readonly duration: 'fixed' | 'attuned' | 'sustained' }[];
      readonly speedBonus?: number;
      readonly hooks?: readonly CompiledHookIR[];
    };

export interface CompiledHookIR {
  readonly trigger: 'onHit' | 'onCrit' | 'onInjury' | 'onMiss' | 'onAttacked' | 'onBeingHit';
  readonly kind: 'dot' | 'apply_effect' | 'retaliate' | 'delayed_damage' | 'multihit_crit';
  readonly effectId?: EngineEffectId;
  readonly dice?: DicePool;
  readonly powerMultiplier?: 0 | 0.5 | 1;
  readonly isMagical?: boolean;
  readonly defenses?: readonly RiseDefense[];
  readonly delayTurns?: number;
  readonly areaShape?: 'cone' | 'radius' | 'line' | 'burst';
  readonly areaSize?: AreaSizeCode;
}

export interface CompiledPassiveIR {
  readonly unitKey: string;
  readonly name: string;
  readonly mods: readonly PassiveModPayload[];
}

export interface CompiledBuildIR {
  readonly passives: readonly CompiledPassiveIR[];
  readonly actions: readonly CompiledActionIR[];
  readonly escapeHatchUnitKeys: readonly string[];
  readonly excludedUnitKeys: readonly string[];
}
```

### §2.4 `build_spec_types.ts`, `static_passives.ts`, `build_loader.ts`, `build_validator.ts`, & `build_parity.ts`

- **`SnapshotPassiveMod` (`src/builds/build_spec_types.ts:70-72`) + `static_passives.ts`:** Extend with:
  - `{ kind: 'weapon_dice_increment'; weaponIndex?: number; bonus: number; sourceKey: string }`
  - `{ kind: 'strike_accuracy'; weaponIndex?: number; bonus: number; sourceKey: string }`
  Match `subChoice` using singularized lowercase weapon names (`PLURAL_WEAPONS` normalization from `ability_adapter.ts:31-37`). When upgrading an existing `Sweeping` tag, emit **both** `removeTag: 'Sweeping'` and `addTag: 'Sweeping (M)'` (`static_passives.ts:220-222`).
- **`compiler_adapter.ts`:** Decompose into small pure helpers:
  - `translatePassiveMod` (maps `PassiveModPayload` → `CreaturePassiveMod` / `SnapshotPassiveMod`).
  - `resolveArmorExpertiseDelta` (`Armor Expertise`): looks up armor `usageClass` in `src/equipment/armor.ts`; medium armor adds `Math.min(dex, 4) - Math.floor(dex / 2)` Armor Defense (`+2` for `outlier_dual_strike_stacker` at `Dex 5`, `leather lamellar`; heavy shield still halves Dex).
  - `resolveMageArmorDelta` (`Mage Armor`): when `spec.equipment.weapons.length === 0` (free hand), applies `+2` Armor Defense (`+1` armor + `+1` buckler) and `+1` durability (`0` durability from buckler — fixing legacy `wizard.ts:614-621`'s `+2` durability bug).
  - `resolveGhostbladeHpDelta` (`Ghostblade:1:0`): post-attribute-recalc (after `Assassin's Grace` + level scaling) `hit_points_max` delta `(Math.max(con, Math.min(dex, wil)) - con) * rank` without mutating `durability`.
  - `translateActionIr`: maps `IrUsageTime` → `ActiveAbilityUsageTime` (1:1), `IrDurationType` → `ActiveAbilityDurationType` (`'sustain_minor'`→`'Sustain (minor)'`, `'sustain_standard'`→`'Sustain (standard)'`, `'attune'`→`'Attune'`, `'attune_deep'`→`'Attune (deep)'`, `'instant'`→`undefined`), and `ConditionalSecondaryDefenseIR` → `ConditionalSecondaryDefense`.
- **`build_loader.ts`:** Add `useCompiler?: boolean` (default `false`) and extract an internal `withBuiltCreature(raw, options, fn)` helper so staging-`Creature` creation and `finally` cleanup (`deleteCharacterSheet`) are shared with `build_parity.ts` without duplicating ~100 lines. When `useCompiler: true`, apply compiled `CreaturePassiveMod[]` before `sheet.triggerRecalculation()` instead of `ARCHETYPE_REGISTRY[...].applyModifiers()`, apply post-recalc `hit_points_max` deltas before `buildSnapshotForCreature()`, merge compiled `CombatActionSpec[]` onto `snapshot.actions`, and apply `SnapshotPassiveMod[]`.
- **`build_validator.ts`:** Export `COMPILED_FEATS: ReadonlySet<string>` (8 Stage `5c` feat names); suppress `UNCOMPILED_FEAT` only when `COMPILED_FEATS.has(featRecord.name)` (`Arbalist` stays warned).
- **`build_parity.ts`:** Add `diffCreatures(legacy, compiled)` and `diffCompiledVsLegacyBuild(raw)` using `withBuiltCreature` to run **two isolated staging `Creature`s** (separate sheet IDs, cleaned up in `finally`).

### §2.5 `audit:rules` CLI Filters (`src/scripts/audit_rules.ts` & `audit_rules_corpus.ts`)

- Export `parseAuditCliArgs(argv)` from `audit_rules.ts` (avoiding top-level execution side effects in `audit_rules_corpus.ts:38–54`, which runs `runRulesAudit()` and `process.exit(1)` on import) supporting `--corpus <kind>`, `--build <filename-or-name>`, and `--unit <unitKey>`. Update `runRulesAudit()`, `formatAuditReport()`, and `audit_rules_corpus.ts` to use it. Import `extractAbilityUnit` from `@src/compiler/frontends` (`L88`) to inspect single abilities without duplicating normalization.

---

## §3 Ordered Steps

### Step 1: Extend Combat Engine With Reusable Starter-Build Mini-Slices
- **Contracts:** `§2.1`
- **Files:**
  - `typescript/src/combat/combat_types.ts`
  - `typescript/src/combat/combat_turn.ts`
  - `typescript/src/combat/action_ai.ts`
  - `typescript/src/combat/combat_turn.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/combat/combat_turn.test.ts src/combat/action_ai.test.ts`
- **Wave Gate:** Coordinator runs `npm.cmd run verify -- --gates typecheck,lint,prettier-check`.
- **Model:** `inherit`
- **Checklist:**
  - [x] Add `ConditionalSecondaryDefense`, optional `AttackActionSpec` fields, `SelfBuffActionSpec` fields (`selfDamageFractionMaxHp`, `requireInjured`), and `ActiveEffect.hooks?: readonly CombatHookEntry[]` to `combat_types.ts` with concise JSDoc comments explaining non-obvious semantics (`replace_with_bonus` keeps reroll as written; inclusive `hp <= injuryPoint`).
  - [x] Extract a small pure roll/conditional helper in `combat_turn.ts` (`1334L`) rather than growing `executeAttack` inline:
    - Wire `rerollMode: 'lower'` (post-roll reroll keeping lower, composing with `rollMode` at `combat_turn.ts:665`) and `'replace_with_bonus'` (keep the reroll result as written with `+rerollAccuracyBonus` — `Desperate Pierce`, `perfect_precision.ts:51-58`; spend `rerollStaminaCost` when `stamina >= cost` OR when `simHints.staminaPolicy === 'burnNegative'`, skipping desperate exertion if `cannotDesperateExertion` is set).
    - Enforce `cannotCrit` (`Steady Slam`, `brute_force.ts:129-137`) by capping `degree` at `'Hit'` **and zeroing `outcome.critCount = 0`**.
    - Support `strikeCount` looping, `extraDamageRequires` + `doubleExtraIfFullyUnaware` + `noExtraIfCritImmune`, and `conditionalExtra` (secondary defense roll; miss penalty uses a target-scoped `ActiveEffect` via `anchoredToId` at `combat_types.ts:486` — `Fake Out`, `dirty_fighting.ts:470-478`).
  - [x] Update `self_buff` execution (`combat_turn.ts:422-444`): apply `Math.floor(maxHp * selfDamageFractionMaxHp)` only when `hp > injuryPoint` (comment: inclusive injured boundary `hp <= injuryPoint` per `Glossary.tex:389` / `Combat.tex:118`), gate `requireInjured` effects on post-cost `hp <= injuryPoint`, attach `action.hooks` onto the applied `ActiveEffect.hooks`, and add a `getCombatantHooks(combatant, snapshot)` helper merging `snapshot.hooks` with `combatant.effects.flatMap(e => e.hooks ?? [])` at **all** `snapshot.hooks` read sites in `combat_turn.ts` (`L151`, `L231`, `L261`, `L541`, `L851` [guards `L853–893`], and `L1150`) so `Fire Shield`'s `onAttacked` retaliation hook fires.
  - [x] Update `action_ai.ts` EV scoring for `strikeCount`, `cannotCrit`, `rerollMode`, and `selfDamageFractionMaxHp`.
  - [x] Add deterministic seeded tests in `combat_turn.test.ts`: `rerollMode: 'lower'`, `replace_with_bonus` (with stamina, without stamina, and under `burnNegative`), `cannotDesperateExertion`, `cannotCrit` on a rolled 10 (`critCount === 0`), `strikeCount: 2`, `Blood Trance` self-HP cost (both above and already at `hp <= injuryPoint`), `Fire Shield` `self_buff` registering `onAttacked` retaliation, `conditionalExtra` hit vs. target-scoped `anchoredToId` miss penalty, and `extraDamageRequires: 'prone'` / crit-immune suppression.

### Step 2: Add Targeted Filters to `audit:rules` CLI
- **Contracts:** `§2.5`
- **Files:**
  - `typescript/src/scripts/audit_rules.ts`
  - `typescript/src/scripts/audit_rules_corpus.ts`
  - `typescript/src/scripts/audit_rules.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/scripts/audit_rules.test.ts`
- **Wave Gate:** Coordinator runs `npm.cmd run verify -- --gates typecheck,lint,prettier-check`.
- **Model:** `inherit`
- **Checklist:**
  - [x] Export `parseAuditCliArgs(argv)` from `audit_rules.ts` supporting `--corpus <kind>`, `--build <name>`, and `--unit <unitKey>` (throw clear errors on missing/unknown values) and wire `audit_rules_corpus.ts` to call it so unit tests can import `parseAuditCliArgs` without triggering top-level `runRulesAudit()` / `process.exit(1)`.
  - [x] Import `extractAbilityUnit` from `@src/compiler/frontends` (`L88`) in `audit_rules.ts` and implement `filterUnits` (`corpus`, `buildName`, `unitKey`) reusing `normalizeForClustering` (zero duplicated normalization). When `--build` is specified, load active-at-build-rank/level unit keys from `data/builds/<name>.json`.
  - [x] Add unit tests in `audit_rules.test.ts` verifying `parseAuditCliArgs`, `--corpus`, `--build` (`stock_fighter_11`), and `--unit` (`maneuver:heartpiercer`) scoping and invalid-arg errors.

### Step 3: Gate `UNCOMPILED_FEAT` Per Compiled Feat
- **Contracts:** `§2.4`
- **Files:**
  - `typescript/src/builds/build_validator.ts`
  - `typescript/src/builds/build_validator.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/builds/build_validator.test.ts`
- **Wave Gate:** Coordinator runs `npm.cmd run verify -- --gates typecheck,lint,prettier-check`.
- **Model:** `inherit`
- **Checklist:**
  - [x] Export `COMPILED_FEATS: ReadonlySet<string>` (8 Stage `5c` feat names: `Ghostblade`, `Greatweapon Warrior`, `Mystic Synthesist`, `Prepared Spellcasting`, `Sphere Focus: Pyromancy`, `Toughness`, `Twin-Weapon Fighting`, `Weapon Focus`) in `build_validator.ts` with a brief JSDoc note that entries represent feats lowered by the Stage `5c` compiler slice.
  - [x] Gate `UNCOMPILED_FEAT` at `build_validator.ts:335–340` on `!COMPILED_FEATS.has(featRecord.name)` (`FEAT_PREREQUISITE_UNPARSED` unchanged; `Arbalist` still warned).
  - [x] Update `build_validator.test.ts`: preserve `Arbalist` `UNCOMPILED_FEAT` assertions (`L212/221/273`) and assert `Toughness` suppresses `UNCOMPILED_FEAT`.

### Step 4a: Extend AST/Visitor & Build Active-Ability Parser (`parser/`)
- **Contracts:** `§2.2`
- **Files:**
  - `typescript/src/compiler/ast.ts`
  - `typescript/src/compiler/visitor.ts`
  - `typescript/src/compiler/parser/clause_patterns.ts` [new]
  - `typescript/src/compiler/parser/ability_parser.ts` [new]
  - `typescript/src/compiler/parser/ability_parser.test.ts` [new]
  - `typescript/src/compiler/visitor.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/parser/ability_parser.test.ts src/compiler/visitor.test.ts src/compiler/pattern_dsl.test.ts`
- **Wave Gate:** Coordinator runs `npm.cmd run verify -- --gates typecheck,lint,prettier-check`.
- **Model:** `inherit`
- **Checklist:**
  - [x] Dump the normalized text for all `17` maneuvers, `9` spells, and `Ghostblade:6:0` (`Spectral Slice`, `Feats.tex:1506-1522`) using Wave 1's `npm.cmd run audit:rules -- --build <name>` / `--unit <unitKey>`.
  - [x] Add `RiseAttribute` to the existing import at `ast.ts:8` (`src/core_mechanics/attributes.ts:9`), and add `CompilerDerivedStatKey`, `AreaSizeCode`, `RangeBandCode`, `AttackRerollOptions`, `AttackExtraDamageOptions`, `ConditionalSecondaryDefenseIR`, `AttackClauseOptions`, `PassiveModPayload`, `action_passive_mod`, and `clause_attack.options` to `ast.ts` with concise JSDoc on each new exported type.
  - [x] Update **all 3** `never`-exhaustive switches in `visitor.ts` (`getAstChildren` `L75` → `[]`, `dispatchWalk` `L143`/`L160-169` → `walker.action?.(node); return;`, `mapAst` `L196` → `applyAction(node, mapper)`) for `action_passive_mod`; extend `visitor.test.ts` to assert walker and mapper both visit `action_passive_mod`.
  - [x] Create `src/compiler/parser/clause_patterns.ts` (file-header docblock; `createPatternRegistry` with load-time collision validation; group patterns into shared core attack/defense clauses, maneuver modifiers, and spell/self-buff clauses) and `ability_parser.ts` (single-stream multi-sentence parser using `combinators.ts` + `constants_match.ts` short-circuit for `MULTIHIT_CRIT` / `BRIEF_COOLDOWN`).
  - [x] Write `ability_parser.test.ts` parsing all **17 unique maneuvers**, **9 unique spells**, and **`Ghostblade:6:0` (`Spectral Slice`)** plus negative/reject tests on malformed clauses.

### Step 4b: Build Pure IR, Active-Ability Lowerer & Register Escape Hatches (`lower/`)
- **Contracts:** `§2.3`
- **Files:**
  - `typescript/src/compiler/lower/ir.ts` [new]
  - `typescript/src/compiler/lower/action_lower.ts` [new]
  - `typescript/src/compiler/escape_hatches.ts`
  - `typescript/src/compiler/lower/action_lower.test.ts` [new]
  - `typescript/src/compiler/skill_map.test.ts`
  - `.agent/skills/rules-compiler/SKILL.md`
- **Worker Gate:** `npx.cmd vitest run src/compiler/lower/action_lower.test.ts src/compiler/escape_hatches.test.ts src/compiler/skill_map.test.ts`
- **Wave Gate:** Coordinator runs `npm.cmd run verify -- --gates typecheck,lint,prettier-check`.
- **Model:** `inherit`
- **Checklist:**
  - [x] Create `src/compiler/lower/ir.ts` and `action_lower.ts` (with file-header docblocks and helper split for `attack` vs. `self_buff` lowering) covering all **17 maneuvers**, **9 spells**, and **`Ghostblade:6:0` (`Spectral Slice`, `useHigherPower: true`)**:
    - `arcane surge` / `haste` / `blood trance` → `self_buff` (with `selfDamageFractionMaxHp: 0.25`, `requireInjured: true` on `blood trance`, noting `rip_and_tear.ts:316-322` inclusive `<= injuryPoint` gate).
    - `fire shield` → `self_buff` with `empowered` + `hooks: [{ trigger: 'onAttacked', kind: 'retaliate', isMagical: true, defenses: ['armor_defense', 'reflex'], dice: 1d8, powerMultiplier: 1 }]` (comment: triggers on `onAttacked`, not `onBeingHit`, per `pyromancy.ts:937-951`).
    - `delayed fireball` → `attack` with `delayed_damage` hook (core detonation executes; Cold-destroy bead + coordinate anchor recorded as escape hatch).
  - [x] Register exactly 2 Rule-of-Two-clean escape hatches in `escape_hatches.ts`: `spell:delayed fireball` (`category: 'delayed_damage'`, `reasonCode: 'MISSING_HOOK_DELAYED_DMG'`) and `maneuver:two-weapon rend` (`category: 'bespoke_syntax'`, `reasonCode: 'BESPOKE_ESCAPE_HATCH'`). Verify `findRuleOfTwoCandidates` returns `[]`.
  - [x] Write `action_lower.test.ts` asserting `status: 'complete'` strictly (`assertStrictCompileResult`) on all 27 active abilities (`17 + 9 + Spectral Slice`) and parameter-invariance checks (varying dice/power/accuracy scales output proportionally).
  - [x] Update `SKILL.md` module map (`13` → `17` modules) and `skill_map.test.ts` count assertion.

### Step 5a: Build Passive Parser & Archetype Passive Lowerer (`15` Archetypes, `52` Rows)
- **Contracts:** `§2.2, §2.3`
- **Files:**
  - `typescript/src/compiler/parser/passive_parser.ts` [new]
  - `typescript/src/compiler/lower/archetype_passive_lower.ts` [new]
  - `typescript/src/compiler/lower/archetype_passive_lower.test.ts` [new]
  - `typescript/src/compiler/skill_map.test.ts`
  - `.agent/skills/rules-compiler/SKILL.md`
- **Worker Gate:** `npx.cmd vitest run src/compiler/lower/archetype_passive_lower.test.ts src/compiler/skill_map.test.ts`
- **Wave Gate:** Coordinator runs `npm.cmd run verify -- --gates typecheck,lint,prettier-check`.
- **Model:** `inherit`
- **Checklist:**
  - [x] Inspect all `52` active `RankAbility` rows (`rank <= build rank`) via `npm.cmd run audit:rules -- --build <name>` across the 15 archetypes: `ArcaneScholar`, `Assassin`, `BattleforgedResilience`, `ClericDivineMagic`, `CombatDiscipline`, `CombatTrickster`, `DivineSpellMastery`, `DomainInfluence`, `EquipmentTraining`, `JackOfAllTrades`, `MartialMastery`, `OutlandSavage`, `PrimalWarrior`, `SchoolSpecialist`, `WizardArcaneMagic`.
  - [x] Create `src/compiler/parser/passive_parser.ts` with file-header docblock and shared modifier-parsing helpers (stat/attribute bonuses, conditional clauses, choice-container detection, embedded-ability routing) structured for reuse by Step 5b's feat passives.
  - [x] Create `src/compiler/lower/archetype_passive_lower.ts` covering all **52 active `RankAbility` rows**: static modifiers (`+1 Dex`, `+1 Con`, `+1 Wil`, `+2 Mental/+2 stamina`, `+4 dur/+4 injury` + `Con >= 4` `+2 dur` [`Battle-Scarred`], `+1 mag power`, `+1 Armor`, `+1 Brawn/+1 brawling acc` [`Savage Precision`], `armor_class_conditional` [`Armor Expertise`], `optional_shield_armor` [`Mage Armor`]), embedded active abilities (`Mage Armor`, `Second Wind`, `Resilient Blow`, `Disciplined Blow`, `Adaptive Blow`, `Savage Rush`, `Darkstalker`, `Contingency`, `Sneak Attack`), and explicit `pending_choice` / `non_combat_access` markers (incl. `School Specialization` → `pending_choice`). Include brief "why" comments on rules differing from legacy `*Modifiers()`.
  - [x] Write `archetype_passive_lower.test.ts` asserting exact count (`52` rows), parameter-invariance (`Con=3` vs `Con=4` on `Battle-Scarred`, `light`/`medium`/`heavy` on `armor_class_conditional`), and zero `combat/` or `builds/` imports.
  - [x] Update `SKILL.md` module map (`17` → `19` modules) and `skill_map.test.ts` count assertion.

### Step 5b: Build Feat Passive Lowerer (`8` Feats, `23` Rows) & `compile_build.ts`
- **Contracts:** `§2.2, §2.3`
- **Files:**
  - `typescript/src/compiler/parser/passive_parser.ts`
  - `typescript/src/compiler/lower/feat_passive_lower.ts` [new]
  - `typescript/src/compiler/compile_build.ts` [new]
  - `typescript/src/compiler/lower/feat_passive_lower.test.ts` [new]
  - `typescript/src/compiler/skill_map.test.ts`
  - `.agent/skills/rules-compiler/SKILL.md`
- **Worker Gate:** `npx.cmd vitest run src/compiler/lower/feat_passive_lower.test.ts src/compiler/skill_map.test.ts`
- **Wave Gate:** Coordinator runs `npm.cmd run verify -- --gates typecheck,lint,prettier-check`.
- **Model:** `inherit`
- **Checklist:**
  - [x] Inspect all `23` level `<= 11` `feat_feature` rows (`22` combat-relevant + `1` excluded `Toughness:6:1` `Sleepless`, `Feats.tex:4396-4402`) via `audit:rules -- --build <name>` and/or targeted slices: `Ghostblade` (`L1480`, `Spectral Slice` `L1506-1522`), `Greatweapon Warrior` (`L1549`), `Mystic Synthesist` (`L2259`), `Prepared Spellcasting` (`L2590`), `Sphere Focus: Pyromancy` (`L3707`), `Toughness` (`L4375`), `Twin-Weapon Fighting` (`L4519`), `Weapon Focus` (`L4631`).
  - [x] Extend `passive_parser.ts` with feat-specific helpers (reusing Step 5a's modifier combinators) and create `src/compiler/lower/feat_passive_lower.ts` covering all **23 rows**: delegating `Ghostblade:6:0` `Spectral Slice` to `action_lower.ts`, `Weapon Focus` `subChoice`, `Ghostblade:1:0` (`hp_attr_override`, `optional: true`), `Greatweapon Warrior` (`conditional_weapon_tag` with `addTag: 'Sweeping (1)'`, `+1` mundane & magical power), `Toughness` (`+3 Fort`, `+3 dur`), `Prepared Spellcasting` (`+1 mag power`), `Sphere Focus: Pyromancy` (`resistant: Fire`, `conditional_area_expand` with `tag: 'Fire'`, level-6 `pending_choice`), `Twin-Weapon Fighting` (stance `pending_choice`), and `Mystic Synthesist` (`pending_choice`).
  - [x] Create `src/compiler/compile_build.ts` (at root because it orchestrates both `parser/` and `lower/`) exposing pure `compileBuildUnits(input)` enforcing fail-closed `assertStrictCompileResult` across all active units and returning `CompiledBuildIR`.
  - [x] Write `feat_passive_lower.test.ts` asserting exact counts (`22` combat + `1` excluded feat rows), `subChoice` scoping on `Weapon Focus`, `Spectral Slice` delegation, and `compileBuildUnits()` fail-closed rejection on malformed/unsupported input.
  - [x] Update `SKILL.md` module map (`19` → `21` modules) and `skill_map.test.ts` count assertion.

### Step 6a: Wire `compiler_adapter.ts`, `static_passives.ts`, & Opt-In `build_loader.ts`
- **Contracts:** `§2.4`
- **Files:**
  - `typescript/src/builds/build_spec_types.ts`
  - `typescript/src/builds/static_passives.ts`
  - `typescript/src/builds/compiler_adapter.ts` [new]
  - `typescript/src/builds/build_loader.ts`
  - `typescript/src/builds/build_loader.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/builds/build_loader.test.ts`
- **Wave Gate:** Coordinator runs `npm.cmd run verify -- --gates typecheck,lint,prettier-check`.
- **Model:** `inherit`
- **Checklist:**
  - [x] Extend `SnapshotPassiveMod` in `build_spec_types.ts` and `applySnapshotPassives()` in `static_passives.ts` with per-weapon `weapon_dice_increment` and `strike_accuracy` (matched by singularized lowercase weapon name via `PLURAL_WEAPONS`).
  - [x] Create `src/builds/compiler_adapter.ts` with file-header docblock and the 5 small helpers specified in `§2.4` (`translatePassiveMod`, `resolveArmorExpertiseDelta`, `resolveMageArmorDelta`, `resolveGhostbladeHpDelta`, `translateActionIr`), emitting both `removeTag: 'Sweeping'` and `addTag: 'Sweeping (M)'` on upgrade. Comment the `.tex`-vs-code drift rationale inline for `Mage Armor` (buckler adds `+1` Armor / `0` durability vs. legacy `wizard.ts:614-621`'s `+2` durability bug), `Armor Expertise` (legacy `fighter.ts:573-582` hardcoded Light), `Savage Precision` (legacy `barbarian.ts:631-639` missing `+1` Brawn), `Battle-Scarred` (legacy `barbarian.ts:527-541` missing `Con >= 4` `+2` dur), and `Ghostblade:1:0` (post-recalc delta without mutating `durability`).
  - [x] Extract internal `withBuiltCreature(raw, options, fn)` in `build_loader.ts` (sharing staging-`Creature` setup and `finally` cleanup) and wire opt-in `useCompiler?: boolean` (default `false`): apply compiled `CreaturePassiveMod[]` before `sheet.triggerRecalculation()`, apply post-recalc `hit_points_max` deltas before `buildSnapshotForCreature()`, merge compiled `CombatActionSpec[]` onto `snapshot.actions`, and apply `SnapshotPassiveMod[]`.
  - [x] Update `build_loader.test.ts`: verify `useCompiler: true` has zero sheet leaks, preserves `Arcane Surge` / `Haste` `SelfBuffActionSpec` actions + `Fire Shield` `onAttacked` retaliation hook, keeps `Weapon Focus` scoped to `kama`/`smallsword` (not `battleaxe`/`morningstar`), and applies `Ghostblade:1:0` optionality (0 HP penalty on `Wil 0`).

### Step 6b: Add Dual-`Creature` Parity Oracle & 8-Build Verification Tests
- **Contracts:** `§2.4`
- **Files:**
  - `typescript/src/builds/build_parity.ts`
  - `typescript/src/builds/starter_builds.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/builds/starter_builds.test.ts`
- **Wave Gate:** Coordinator runs `npm.cmd run verify -- --gates typecheck,lint,prettier-check`.
- **Model:** `inherit`
- **Checklist:**
  - [x] Add `diffCreatures(legacy, compiled)` and `diffCompiledVsLegacyBuild(raw)` in `build_parity.ts` reusing `withBuiltCreature` from `build_loader.ts` for two isolated staging `Creature`s (distinct sheet IDs, cleaned up in `finally`).
  - [x] Update `starter_builds.test.ts`: run `diffCompiledVsLegacyBuild()` + action-level assertions (no dropped prebuffs, matching action counts/damage/accuracy) across all 8 starter builds, explicitly asserting the 5 verified legacy drift deltas (`equipmentTraining` armor class, `outlandSavage` `+1 Brawn`, `battleforgedResilience` `Con >= 4` `+2 dur`, `schoolSpecialist` unchosen Illusion → `pending_choice` vs. legacy `wizard.ts:662-672`, and `arcaneMagic` `Mage Armor` **`+1` vs `+2` durability** bug).

### Step 7: Lock Corpus Ratchet, Run Final Gate & Sync Plans
- **Contracts:** `§1`
- **Files:**
  - `typescript/src/compiler/corpus.test.ts`
  - `.agent/planning/rules_compiler_plan.md`
  - `.agent/planning/rules_compiler_outlier_slice_reference.md`
- **Worker Gate:** None (inline closing wave).
- **Wave / Final Gate:** `npm.cmd run verify` (in `typescript/`) + `npm.cmd run audit:rules -- --cluster-unparsed --min-count 3` + `npm.cmd run audit:rules -- --build outlier_buff_stacking_caster`
- **Model:** `inherit`
- **Checklist:**
  - [x] Update `corpus.test.ts`: compute real compiled count across the 8 starter builds (`MIN_COMPILED = 100`, `MAX_ESCAPE_HATCHES = 2`), run real shadow parse via `parseOnly()` on every entry in `ESCAPE_HATCH_REGISTRY` (failing if any becomes unexpectedly `graduationReady: true`), and assert `findRuleOfTwoCandidates(ESCAPE_HATCH_REGISTRY)` is `[]`.
  - [x] Run full `npm.cmd run verify`, `audit:rules -- --build outlier_buff_stacking_caster`, and `audit:rules -- --cluster-unparsed --min-count 3`; confirm 0 errors and 0 Rule-of-Two warnings.
  - [x] Verify `rg -n "MIN_COMPILED = 0" typescript/src/compiler/corpus.test.ts` returns `0` matches.
  - [x] Mark Stage `5c` **Done** in `rules_compiler_plan.md`, update `rules_compiler_outlier_slice_reference.md` `Status: Completed (<commit>)`, and tick completed checkboxes with `npm.cmd run plan:check -- --all .agent/planning/rules_compiler_outlier_slice.md`.

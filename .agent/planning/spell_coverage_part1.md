# Spell Coverage Part 1 — Triage, Unparsed, Dispel, DR & Modifier Rules

> Companion reference ledger: [spell_coverage_part1_reference.md](spell_coverage_part1_reference.md) | Parent roadmap: [spell_coverage_roadmap.md](spell_coverage_roadmap.md)

## §0 Baseline, Session Protocol & Execution Plan

- **Baseline `HEAD`:** `255ceb546a1bcb0515f7a0f25eedb05928d4713d` (clean working tree; `git status --short` empty).
- **Baseline Verification (`typescript/`):** `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` → **PASS** (`eol` 573 LF, `feats-lock` 89 feats / 428 features / 32 embedded, `sha256=4e5e899e7f5c`, `typecheck` 0 errors, `lint` 0 errors / 0 warnings).
- **Coverage Baseline (`audit:rules -- --coverage`):** `spell` `total=957`, `combat=915`, `complete=582` (`63.6%`), `partial=0`, `unsup=2`, `gap=331`, `excl=42`, `hatch=1`. Target bucket sum for Part 1: `2 + 3 + 17 + 37 + 79 = 138` spells.
- **Stop-and-Flag Rules:** Stop if a spell's prose contradicts canonical rules in `comprehensive_codex/combat/` or `core_book/Glossary.tex`; do not widen `ESCAPE_HATCH_REGISTRY`; do not touch `cantrip:*` entries in `action_lower.ts:641-643` or `spell:delayed fireball` (deferred to Part 2); defer any `spell` outside the 138-spell Part 1 list to Parts 2–3.
- **Token-Hygiene Handoffs:** Workers execute inline checklists and targeted `rg -n` ranges only; do **not** re-read `spell_coverage_part1_reference.md` or `rules-compiler/MODULE_MAP.md` unless locating/adding a module. Use `npm.cmd run plan:check -- <plan-file> ...` to tick checkboxes. Always prefix `vitest`/`prettier`/`tsx` commands with `Set-Location typescript;` and run `npx.cmd prettier --write <touched-files>` before tests.
- **Worker Pre-Flight Gate:** When touching `src/compiler/parser/patterns/*.ts`, run `npm.cmd run check:patterns` before targeted tests.

| Step | Title | Mode | Model | Worker Gate (`Set-Location typescript;`) | Depends On |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | Audit & split `MODIFIER_RULE` and `NON_COMBAT_CLAUSE` | `inline` | — | `npm.cmd run audit:rules -- --corpus spell --coverage` (triage manifest written to scratch + reclassified non-combat list verified) | — |
| 2 | Close `UNPARSED_CLAUSE` (2) and `DISPEL_SUPPRESS` (3) | `subagent` (`plan-worker`) | `Gemini Helium (Medium)` | `npx.cmd prettier --write <touched>; npm.cmd run check:patterns; npx.cmd vitest run src/compiler/lower/action_lower.test.ts src/compiler/corpus.test.ts src/combat/effects.test.ts` | Step 1 |
| 3 | Implement `DAMAGE_REDUCTION` (17) hooks & lowering | `subagent` (`plan-worker`) | `Gemini Helium (Medium)` | `npx.cmd prettier --write <touched>; npm.cmd run check:patterns; npx.cmd vitest run src/compiler/lower/action_lower.test.ts src/combat/combat_context.test.ts src/combat/combat_math.test.ts src/combat/effects.test.ts` | Step 2 |
| 4 | Implement `MODIFIER_RULE` combat hooks & quick-win lowering | `subagent` (`plan-worker`) | `Gemini Helium (Medium)` | `npx.cmd prettier --write <touched>; npm.cmd run check:patterns; npx.cmd vitest run src/compiler/lower/action_lower.test.ts src/compiler/parser/spell_attack_variants.test.ts src/combat/ability_behaviors.test.ts src/combat/effects.test.ts` | Step 3 |
| 5 | Reclassify non-combat utility spells, remove `action_lower.ts` spell fallbacks & full gate | `inline` | — | `npm.cmd run verify` (all default gates + negative `rg` gate + coverage delta check) | Step 4 |

---

## §1 Goal, Non-Goals & High-Level Design

### Goal
Close **all 138 Part 1 spells** (`UNPARSED_CLAUSE`: 2, `DISPEL_SUPPRESS`: 3, `DAMAGE_REDUCTION`: 17, `NON_COMBAT_CLAUSE`: 37, `MISSING_HOOK_MODIFIER_RULE`: 79) so **0 spells** remain in those 5 blocker buckets, moving `spell` remaining gaps from `331 + 2 = 333` down to **`195`** (exact Part 2 + Part 3 sum: `40 + 155`) while keeping `complete + excluded_non_combat = 720` combat+excluded (exact delta `+138` resolved) and `hatch=1` (`spell:delayed fireball`, moved to Part 2).

### Non-Goals
- No edits to `cantrip:*` (6 cantrips excluded) or Part 2/3 buckets (`RETALIATION` 23, `DELAYED_DMG` 11, `ILLUSION_SOCIAL` 6, `ZONE_BARRIER` 76, `MOVEMENT_MODE` 35, `POLYMORPH` 25, `SUMMON` 11, `RESOURCE_ECONOMY` 8).
- No edits to `ESCAPE_HATCH_REGISTRY` (graduated in Part 2).
- No re-writes of `creature.ts` or `sheet_worker.ts`.
- No new runtime regex hacks in `src/combat/`; all rule semantics live in typed compiler AST/IR → `compiler_adapter.ts` → pure `src/combat/` hooks.
- Note on misrouted spells discovered in Step 1: spells inside `MODIFIER_RULE` whose true mechanic is **retaliation** (e.g., `acidic blood`, `mighty acidic blood`, `retributive lifebond`, `mighty retributive lifebond`) or **delayed/path/stasis** (`lifebomb`, `massive lifebomb`, `pour time sideways`, `greater pour time sideways`, `temporal stasis`) **must be re-tagged to their true Part 2/3 `reasonCode` only if explicitly documented in the Step 1 manifest**, OR closed cleanly if existing hooks already cover them — **never** silently stubbed or left mislabeled. Any re-tagged count shifts 1:1 from Part 1 to Part 2/3 and is reconciled in `spell_coverage_roadmap.md` + `spell_coverage_part1_reference.md` in Step 5.

### Why This Design
- Live `HEAD` already supports `missChance` (`combat_context.ts:49`), `failureChance` (`action_ai.ts:496`), `resistant`/`vulnerable`/`shielded`/`fortified`/`braced`/`focused`/`honed`/`empowered`/`maximized`/`primed`/`steeled`/`enraged`/`unaware`/`stasis` (`effect_ids.ts`), `ability_behaviors.ts`, `zones.ts`, and `delayed_effects.ts`.
- `action_lower.ts:644-668` hardcodes **25** `'spell:...'` fallback gaps — several (`boon of precision`, `boon of tempered steel`, `mass vineward`, `divine mantle`, `color spray`) already map onto existing buff/defense/attack IR fields once the hardcoded fallback or redundant `unmodeledDomain` tag is removed.
- Grouping `NON_COMBAT_CLAUSE` (37) and skill-only `MODIFIER_RULE` spells into `COMBAT_RELEVANCE_OVERRIDES` (`owner: 'excluded_non_combat'`) keeps combat coverage honest without inflating the simulator with no-op skill stubs.

### Risks & Reversibility
- **Test ratchets:** `corpus.test.ts:510`, `action_lower.test.ts:686-697`, `spell_attack_variants.test.ts:146-162`, and `spell_summons_niche.test.ts:52-66` assert current gap classifications; update only assertions for spells intentionally closed or reclassified.
- **Misclassification honesty:** A spell with **any** combat effect (e.g., `boon of annihilation`, `boon of invulnerability`, `cleansing water`, `restorative water`, `shrapnel grenade`, `mighty shrapnel grenade`, `mighty fling object`, `lightbeam dash`, `thunderdash`, `distant thunderdash`, `quicksilver infinity`) must **never** be moved to `excluded_non_combat` — lower it as combat or re-route to its exact missing hook bucket.
- **Purity boundary:** All edits in `src/compiler/` obey `typescript/eslint.config.mjs` (zero `src/combat/` imports, zero `JSON.stringify`/`Math.random`).

---

## §2 Concrete Contracts

Define each new IR/combat extension **once** here and reference it from Steps 2–5. Existing fields (`missChance`, `failureChance`, `resistant`, `vulnerable`, `conditional_cleanse`, `prevent_next_condition`, `ActiveEffect`) are reused without duplication.

### §2.1 New `CompiledHookIR` & `CombatHookEffect` Variants (Pure, Zero Closures)

1. **`dispel_effect`** (closes `dispel magic`, `suppress magic`, `greater suppress magic`):
   - `CompiledHookIR.kind`: `'dispel_effect'`
   - Fields: `readonly dispelMode: 'suppress' | 'end'`, `readonly rankCapDelta?: number`, `readonly affectsTargetScope?: 'random_active_magic' | 'all_sustained'`.
   - `CombatHookEffect`: `{ kind: 'dispel_effect'; mode: 'suppress' | 'end'; rankCapDelta?: number }` (removes or suppresses matching `sustained`/`attuned` `ActiveEffect`s and clears corresponding `sustainedAbilityNames` / `attunements` on target).
   - Non-grid abstraction: targets a random active sustained/attuned magical effect on the chosen combatant (no 5-ft square grid lookup; add `'area_square_random'` to `SpatialExclusionKind` in `src/compiler/ast.ts:36-43` and attach it on dispel actions).

2. **`damage_reduction_rule`** (closes `endure tribulation`, `kinetic ablation`, `sudden jellification`, `accelerated evasion`, `greater accelerated evasion`, `blink`, `blur`, `meld into shadow`, `shadow cloak`, `shadow mantle`, `protective bubble`, `shared thorns`):
   - Extend `ActiveEffect` / `CombatantRuntimeState` modifier derivation via `CombatHookEffect` flags (zero closures):
     - `damageMultiplierTaken?: 0.5` (half damage from all sources; floor `>= 1` on positive damage after evasion/resistance checks, never resurrecting zeroed `halfOnMiss` damage).
     - `missChanceValue?: 0.2 | 0.5` and `missChanceScope?: 'all_attacks' | 'targeted_attacks'` (flows into existing `combat_context.ts:49` `missChance` max-wins!).
     - `evasionNoMissDamage?: 'armor_or_reflex' | 'any_defense'` (zeroes `halfOnMiss` damage from area attacks missing the specified defenses; evaluated **before** `damageMultiplierTaken: 0.5` so zeroed damage stays `0`; non-damaging miss riders still apply).
     - `grantCover?: true` (per `comprehensive_codex/combat/obstacles_and_cover.tex:22-25`: non-stacking `+2` bonus to **Armor and Brawn defenses only**, and missed attacks against those defenses are redirected to the obstacle/barrier with zero `halfOnMiss` damage).
     - `conditionalRequirement?: 'shadowed'` (evaluated via `ability_behaviors.ts` abstract flag; defaults `false` unless combatant/scenario enables shadowed lighting).

3. **Passive & Active Modifier Extensions** (closes genuine combat `MODIFIER_RULE` spells):
   - Reuse existing `PassiveModPayload` (`CompilerDerivedStatKey` in `ast.ts:104-123` uses `armor_defense`, `brawn_defense`, `reflex_defense`, `fortitude_defense`, `mental_defense`, `accuracy`, `durability`, `vital_rolls`; use `scoped_modifier` with `'all_defenses'` from `ast.ts:126-127`).
   - Add closed union entries only where a mechanic genuinely appears `>= 2` times (Rule-of-Two):
     - `conditionImmunity`: `readonly EffectId[]` using valid `ENGINE_EFFECT_IDS` only (`'slowed'`, `'unaware'`, `'poisoned'`, etc. — **not** `'partially_unaware'` or `'poison'`), plus separate `immunePartiallyUnaware?: boolean` flag (checked in `effects.ts` on condition application and `combat_context.ts` for `unaware`/`partially unaware` penalties).
     - `rangedDefenseBonus`: `number` (e.g., `wind screen` `+2`, `greater wind screen` `+4`, `zephyr shield` `+2` vs. ranged strikes in `combat_context.ts`).
     - `magicDefenseBonus`: `number` (e.g., `resist magic` `+1` vs. `isMagical` attacks).
     - `spellRangeBonusFt`: `number` (e.g., `distant spells` `+15`, `greater distant spells` `+60`; stored on `CombatantSnapshot` metadata as a non-grid typed annotation with zero range-band mutation).
     - `weaponTagGrant`: `readonly ('Long' | 'Air')[]` (e.g., `windblade`, `force extension`, `extended sinews`, `greater extended sinews`).
     - `grantedStandardAction`: reuses `CombatActionSpec` slot attachment for attune spells that grant a reusable standard action (`call lightning`, `mighty call lightning`).
     - `dualChoiceBuff`: `readonly [EngineEffectId, EngineEffectId]` (`boon of protection`, `mass boon of protection` — AI picks higher EV between `fortified` and `shielded`).
     - `chainBonus`: `number` (`extra chain` `+1` chain count; `short-circuit` attack chains once).
     - `ignoreVitalWoundEffect`: `boolean` (`vital endurance`, `divine offering` cost waiver).
     - `groundedAnchorImmunity`: `boolean` (`earthen anchor`, `mass earthen anchor`, `deep earthen anchor` — immune to `push`, `fling`, `teleport` effects while grounded; `deep earthen anchor` sets always-optimal grounded state).

4. **Shared Compiler-to-Combat Flow:**
   - `CompiledActionIR` adds optional `dispelSpec` / `choiceBuffs` / `grantedAction` / `defenseRules` (pure data, zero closures).
   - `src/builds/compiler_adapter.ts` maps IR → `CombatActionSpec` / `CombatantSnapshot` hooks.
   - `src/combat/ability_behaviors.ts` handles any non-parametric predicates (`shadowed`, `metallic_weapon_and_target`, `grounded_optimal`) returning structured descriptors.

---

## §3 Ordered Implementation Steps

### Step 1 — Audit & Split `MODIFIER_RULE` (79) and `NON_COMBAT_CLAUSE` (37)

- **Contracts:** Read-only triage producing a complete 116-spell manifest (every single key from [spell_coverage_part1_reference.md](spell_coverage_part1_reference.md)) in `scratch/part1_triage.json`.
- **Files:** Read `src/compiler/lower/action_lower.ts:640-685`, `src/compiler/parser/patterns/spell_support_sustain.ts`, `src/compiler/parser/functions_like_delta.ts:820-885`, and raw spell texts via a single deterministic `tsx` script (no manual spot-checks).
- **Checklist:**
  - [x] Write and run a deterministic `scratch/triage_part1.ts` script inspecting all `79` `MODIFIER_RULE` + `37` `NON_COMBAT_CLAUSE` spells (116 total) and classifying each into exactly one bucket:
    - `already_supported` (e.g., `boon of precision`, `boon of tempered steel`, `boon of living steel`, `boon of deadly fortune`, `boon of aggression`, `divine mantle`, `greater divine mantle`, `color spray`, `precognitive precision`, `greater precognitive precision`, `reveal victory`, `greater reveal victory`, `shadowguide`, `greater shadowguide`, `wind shear`, `zephyr shield`)
    - `excluded_non_combat` (pure skill/craft/light/vision/rest/non-combat utility: e.g., `artisan's touch`, `accelerated legerdemain`, `alluring presence`, `camouflage`, `conceal`, `darkfriend`, `divine authority`, `enhanced senses`, `friend to animals`, `gift of knowledge`, `minor bodymorph`, `ominous presence`, `shadowsight`, `slippery escapist`, `social intuition`, `survivalist`, `vital intuition`, `blessing of recovery`, `beacon of light`, `greater beacon of light`, `lifesense`, `lifesight`, `tremorsense`, `tremorsight`, `blindsense`, `blindsight`, `mass blindsense`, `mass blindsight`, `proprioception`, `flame blade`)
    - `part1_new_hook` (genuine combat modifier/immunity/granted-action/dual-choice/anchor/evasion/tag spells)
    - `retag_part2_or_3` (combat spells misclassified into `modifier_rule` or `non_combat_utility` whose true hook belongs to Part 2 `RETALIATION`/`DELAYED_DMG` or Part 3 `ZONE_BARRIER`/`MOVEMENT_MODE`/`RESOURCE_ECONOMY`, e.g., `acidic blood`, `mighty acidic blood`, `retributive lifebond`, `mighty retributive lifebond`, `lifebomb`, `massive lifebomb`, `pour time sideways`, `greater pour time sideways`, `temporal stasis`, `thunderdash`, `distant thunderdash`, `lightbeam dash`, `mighty fling object`, `shrapnel grenade`, `mighty shrapnel grenade`, `earthen fortification`, `earthcraft`, `instant arrow`, `instant weapon`, `instant magic weapon`, `mystic forge`, `quicksilver infinity`)
  - [x] Verify exact sum = `116` (`79 + 37`) with zero duplicates and zero missing keys.
  - [x] Record the verified bucket totals so Steps 4 & 5 execute with zero guesswork.
- **Worker Gate:** `Set-Location typescript; npm.cmd run audit:rules -- --corpus spell --coverage` + manifest sum assertion (`total === 116`).

### Step 2 — Close `UNPARSED_CLAUSE` (2) and `DISPEL_SUPPRESS` (3)

- **Contracts:** §2.1 `dispel_effect` + `groundedAnchorImmunity`.
- **Files:** `src/compiler/ast.ts`, `src/compiler/visitor.ts`, `src/compiler/lower/ir.ts`, `src/compiler/parser/patterns/spell_support_sustain.ts`, `src/compiler/parser/functions_like_delta.ts`, `src/compiler/lower/action_lower.ts`, `src/builds/compiler_adapter.ts`, `src/combat/combat_types.ts`, `src/combat/effects.ts`, `src/combat/combat_turn.ts`, tests (`action_lower.test.ts`, `corpus.test.ts`, `effects.test.ts`).
- **Checklist:**
  - [x] Parse and lower `spell:amnesiac charm` (the trailing amnesia prose is non-combat narrative after the Mental attack; emit `status: 'complete'` with core attack + `spatialExclusions` / non-combat narrative note, preserving its `-10` accuracy penalty against creatures that attacked/were attacked since start of last turn via `ability_behaviors.ts`!).
  - [x] Parse and lower `spell:deep earthen anchor` (`Except that:` optimal grounded clause paired with `earthen anchor` / `mass earthen anchor` immunity to `push`/`fling`/`teleport` while grounded).
  - [x] Implement `dispel_effect` (`suppress` / `end`) across 4-file vertical slice (AST/visitor, parser, lowerer, `effects.ts` + `combat_turn.ts` + `action_ai.ts` target eligibility) closing `spell:dispel magic`, `spell:suppress magic`, `spell:greater suppress magic`.
  - [x] Verify edge cases: dispelling a target with 0 active magical effects (clean no-op, no crash); `deep earthen anchor` optimal-grounded toggle; `amnesiac charm` `-10` penalty toggled by `lastTurnAttacked`/`lastDamagedByIds`.
  - [x] Add concise 1–2 line invariant comments on `dispel_effect` target cleanup (removing from both `effects` and `sustainedAbilityNames`/`attunements`).
  - [x] Update `corpus.test.ts:510` from `['spell:amnesiac charm', 'spell:deep earthen anchor']` to `[]`.
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write <touched-files>; npm.cmd run check:patterns; npx.cmd vitest run src/compiler/lower/action_lower.test.ts src/compiler/corpus.test.ts src/combat/effects.test.ts`

### Step 3 — Implement `DAMAGE_REDUCTION` (17) Hooks & Lowering

- **Contracts:** §2.1 `damage_reduction_rule` (reusing `combat_context.ts:49` `missChance` and `effect_ids.ts` `resistant`/`vulnerable`/`shielded`).
- **Files:** `src/compiler/lower/ir.ts`, `src/compiler/parser/patterns/spell_support_sustain.ts`, `src/compiler/lower/action_lower.ts` (delete the 5 DR entries at L644-646, L663, L666), `src/builds/compiler_adapter.ts`, `src/combat/combat_types.ts`, `src/combat/combat_context.ts`, `src/combat/combat_math.ts`, `src/combat/action_ai.ts`, `src/combat/effects.ts`, `src/combat/ability_behaviors.ts`, tests.
- **Checklist:**
  - [x] Lower flat armor/resistance/vulnerability attunements using existing `PassiveModPayload` + tag defense maps: `barkskin`, `greater fungal armor`, `stoneskin`, `waterward`, `mass vineward` (brief `shielded` AoE).
  - [x] Implement `damageMultiplierTaken: 0.5` in `combat_math.ts` & `action_ai.ts` EV with explicit ordering: `missChanceFailed` → `isResistant` / `evasionNoMissDamage` zeroes `halfOnMiss` → `damageMultiplierTaken: 0.5` halves remaining positive damage (floor `>= 1`, never lifting zeroed `halfOnMiss` back to `1`): `endure tribulation`, `kinetic ablation`, `sudden jellification`.
  - [x] Implement `missChanceValue` (`0.2` / `0.5`, max-wins into `combat_context.ts:49`, `targeted_attacks` vs `all_attacks`, optional `shadowed` predicate via `ability_behaviors.ts`): `blink`, `blur`, `meld into shadow`, `shadow cloak`, `shadow mantle`.
  - [x] Implement `evasionNoMissDamage` (`armor_or_reflex` / `any_defense`, zeroes `halfOnMiss` only on missed area attacks; keep `action_ai.ts:520` `halfOnMiss` gating in parity with `combat_math.ts:428-438`): `accelerated evasion`, `greater accelerated evasion`.
  - [x] Implement `grantCover` (`+2` Armor & Brawn defenses only, plus obstacle-redirect zeroing `halfOnMiss` on misses against Armor/Brawn per `comprehensive_codex/combat/obstacles_and_cover.tex:22-25`) + melee retaliation link (`protective bubble`, `shared thorns` — lower melee retaliation via existing `retaliate` `CombatHookEffect`).
  - [x] Verify edge cases: stacking `0.5` DR with `halfOnMiss` (minimum `1` dmg when not evaded; `0` when evaded or `isResistant`); `blur` ignored on area attacks & Visual-immune attackers; `accelerated evasion` still applies non-damaging miss riders; `grantCover` gives `+0` to Reflex/Fortitude/Mental.
  - [x] Update DR assertions in `src/compiler/lower/action_lower.test.ts:688-690`.
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write <touched-files>; npm.cmd run check:patterns; npx.cmd vitest run src/compiler/lower/action_lower.test.ts src/combat/combat_context.test.ts src/combat/combat_math.test.ts src/combat/effects.test.ts`

### Step 4 — Implement `MODIFIER_RULE` Combat Hooks & Quick-Win Lowering

- **Contracts:** §2.1 Passive & Active Modifier Extensions + Step 1 `already_supported` and `part1_new_hook` manifests.
- **Files:** `src/compiler/ast.ts`, `src/compiler/visitor.ts`, `src/compiler/lower/ir.ts`, `src/compiler/parser/patterns/spell_support_sustain.ts`, `src/compiler/parser/functions_like_delta.ts`, `src/compiler/lower/action_lower.ts` (delete the remaining 20 `'spell:...'` entries at L647-662, L664-665, L667-668), `src/builds/compiler_adapter.ts`, `src/combat/combat_types.ts`, `src/combat/combat_context.ts`, `src/combat/effects.ts`, `src/combat/ability_behaviors.ts`, `src/combat/action_ai.ts`, tests.
- **Checklist:**
  - [x] Remove redundant `unmodeledDomain: 'modifier_rule'` tags and `action_lower.ts` fallback entries for Step 1 `already_supported` spells (`boon of *`, `divine mantle`/`greater`, `color spray`, `precognitive precision`/`greater`, `reveal victory`/`greater`, `shadowguide`/`greater`, `wind shear`, `zephyr shield`, `faithful endurance`, `lifegift`, `greater barkskin`, `greater stoneskin`, `greater waterward`, `fungal armor`).
  - [x] Add `conditionImmunity` (valid `ENGINE_EFFECT_IDS`: `'slowed'`, `'unaware'`, `'poisoned'` resistance) plus `immunePartiallyUnaware?: boolean` closing `blessing of freedom`, `blessing of divine warning`, `blessing of the purified body`, `foresight`, `greater foresee safety`.
  - [x] Add `rangedDefenseBonus` (`+2`/`+4`) and `magicDefenseBonus` (`+1`) in `combat_context.ts` closing `wind screen`, `greater wind screen`, `zephyr shield`, `resist magic`.
  - [x] Add `weaponTagGrant` (`Long`, `Air`) and `grantedStandardAction` closing `windblade`, `force extension`, `extended sinews`, `greater extended sinews`, `call lightning`, `mighty call lightning`.
  - [x] Add `dualChoiceBuff` (`fortified` vs `shielded`, AI EV selection), `chainBonus` / `short-circuit` chain handling, `ignoreVitalWoundEffect` (`vital endurance`, `divine offering`), `earthen anchor` / `mass earthen anchor` immunity, `distant spells` / `greater distant spells` range bonus metadata, `imbue weapon` (higher of magical/mundane power), `magnetic blade` / `empowered magnetic blade` (`ability_behaviors.ts` metallic check), `personal aquarium` / `sturdy personal aquarium`, `blessing of physical prowess`, `blessing of proficiency`, `reveal proficiency`, `greater reveal proficiency`, `mental reload`, `phasing blade`, `mass phasing blade`, `phasing spells`, `shillelagh`.
  - [x] Re-route any Step 1 `retag_part2_or_3` spells (`acidic blood`, `lifebomb`, `retributive lifebond`, `pour time sideways`, `temporal stasis`, etc.) to their accurate Part 2/3 `reasonCode` (never silently dropped).
  - [x] Add negative/reject tests for conditional clauses (`magnetic blade` non-metallic target = `+0`; `wind screen` melee strike = `+0`; `blessing of freedom` still allows non-`slowed` conditions).
  - [x] Update affected assertions in `action_lower.test.ts:686-697` and `spell_attack_variants.test.ts:146-162`.
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write <touched-files>; npm.cmd run check:patterns; npx.cmd vitest run src/compiler/lower/action_lower.test.ts src/compiler/parser/spell_attack_variants.test.ts src/combat/ability_behaviors.test.ts src/combat/effects.test.ts`

### Step 5 — Reclassify Non-Combat Spells, Negative `rg` Gate & Full Verification

- **Contracts:** Step 1 `excluded_non_combat` manifest + `COMBAT_RELEVANCE_OVERRIDES` (`src/compiler/data/combat_relevance_overrides.ts`).
- **Files:** `src/compiler/data/combat_relevance_overrides.ts`, `src/compiler/corpus.test.ts`, `src/compiler/parser/spell_summons_niche.test.ts`, `spell_coverage_roadmap.md` (if any spells were re-tagged from Part 1 to Parts 2–3), `spell_coverage_part1_reference.md` (`Status: Completed (<commit>)`).
- **Checklist:**
  - [x] Add every verified `excluded_non_combat` spell from Step 1 to `COMBAT_RELEVANCE_OVERRIDES` with `owner: 'excluded_non_combat'` and a concise factual `reason`.
  - [x] Verify every combat spell formerly trapped in `NON_COMBAT_CLAUSE` (e.g., `boon of annihilation`, `boon of invulnerability`, `cleansing water`, `restorative water`, `shrapnel grenade`, `mighty shrapnel grenade`, `mighty fling object`, `lightbeam dash`, `thunderdash`, `distant thunderdash`, `quicksilver infinity`, `earthcraft`, `earthen fortification`, `instant arrow`, `instant weapon`, `instant magic weapon`, `mystic forge`) is either lowered `complete` or accurately routed to its real Part 2/3 `MISSING_HOOK_*` bucket (zero remain in `NON_COMBAT_CLAUSE`).
  - [x] Run **negative `rg` gate** confirming **0** remaining `'spell:...'` entries inside `fallbackDomain` of `src/compiler/lower/action_lower.ts` (pre-tested on `HEAD`: currently **25** matches at L644–668; `cantrip:*` at L641–643 untouched).
  - [x] Re-run `npm.cmd run audit:rules -- --coverage` and confirm:
    - `UNPARSED_CLAUSE` (spell) = `0`
    - `MISSING_HOOK_DISPEL_SUPPRESS` (spell) = `0`
    - `MISSING_HOOK_DAMAGE_REDUCTION` (spell) = `0`
    - `MISSING_HOOK_MODIFIER_RULE` (spell) = `0`
    - `NON_COMBAT_CLAUSE` (spell) = `0`
    - `hatch=1` (`spell:delayed fireball` untouched until Part 2)
    - `archetype` 456/456, `augment` 59/59, `maneuver` 302/302, `material` 15/15 unchanged
  - [x] Run `npm.cmd run verify` (full default suite) and confirm 0 errors / 0 warnings.
  - [x] Update `spell_coverage_roadmap.md` counts if any spells shifted cleanly to Parts 2–3, mark checkboxes via `npm.cmd run plan:check`, and set `spell_coverage_part1_reference.md` `Status:` to `Completed (<commit>)`.
- **Wave / Final Gate:** `Set-Location typescript; npm.cmd run verify -- --negative-grep "src/compiler/lower/action_lower.ts='spell:"` + `npm.cmd run audit:rules -- --coverage`.

# Rules Compiler Module Map

### Module Map (59 Pure Non-Test `.ts` Files)

1:1 parity with `typescript/src/compiler/` is enforced by `skill_map.test.ts`.

|Path|L|Role|
|---|---|---|
|`types.ts`|0|Core compiler result, status, span, and unit contracts|
|`normalize.ts`|0|LaTeX comment stripping, macro map, text normalization (clustering keeps `.`)|
|`escape_hatches.ts`|0|Namespaced `unitKey` escape-hatch registry and Rule-of-Two checks|
|`data/combat_relevance_overrides.ts`|0|Manual `unitKey` judgment-call relevance overrides|
|`lexer.ts`|1|Single-pass scanner over normalized text with exact spans|
|`ast.ts`|1|Closed AST unions (`Clause`, `Target`, `Duration`, `Action`)|
|`constants_match.ts`|1|Matchers for boilerplate constants from `src/abilities/constants.ts`|
|`resolve_functions_like.ts`|1|Base-ability lookup and cycle-guarded `functionsLike` resolution|
|`combinators.ts`|2|Immutable token cursor and compositional parser combinators|
|`visitor.ts`|2|Exhaustive `getAstChildren`, `mapAst`, `walkAst`, and `foldAst`|
|`pattern_dsl.ts`|3|Slot-pattern registry with load-time ambiguity/overlap checks|
|`lower.ts`|3|`parseOnly` vs `lowerAst`; `partial` allowed only in `audit` mode|
|`frontends.ts`|3|Corpus adapters and canonical `unitKey` builders|
|`parser/clause_patterns.ts`|3|Barrel combining `parser/patterns/*.ts` into `activeAbilityRegistry`|
|`parser/patterns/shared.ts`|3|Shared enums, lookup maps, capture helpers, and pattern types|
|`parser/patterns/archetype_standard_actions.ts`|3|Archetype standard-action embedded ability patterns and rank upgrades|
|`parser/patterns/core_attack_defense.ts`|3|Strikes, attacks, defense overrides, hit/miss clauses|
|`parser/patterns/feat_standard_actions.ts`|3|Feat standard-action embedded ability patterns (Versatile Blow, Battle Command, heals)|
|`parser/patterns/maneuver_attacks.ts`|3|Multipliers, ranged sneak, area/line, natural weapon, exertion|
|`parser/patterns/maneuver_brawling_followups.ts`|3|Brawling bases, grapple/pin/fling/disarm, followups, throws, shield bash|
|`parser/patterns/maneuver_debuffs_shouts.ts`|3|Debuffs, executes, generators, shouts, DoTs, utility strikes|
|`parser/patterns/maneuver_modifiers.ts`|3|Maneuver modifiers, rerolls, riders, rank upgrades|
|`parser/patterns/maneuver_movement_geometry.ts`|3|Charges, movement paths, wild swings, volleys, special geometry|
|`parser/patterns/maneuver_parries_effects.ts`|3|Constant riders, effect macros, secondary checks, parries, retaliate|
|`parser/patterns/maneuver_support.ts`|3|Sustains, `\hprank` heals, cleanses, ally boons|
|`parser/patterns/spell_attacks_debuffs.ts`|3|Spell attacks, composite dice, caps, corrode DoTs, defense penalties|
|`parser/patterns/spell_attack_variants.ts`|3|Spell attack size/grounded headers, mundane strikes, Sweeping, acc bonuses, crit/injury riders|
|`parser/patterns/spell_buffs.ts`|3|Spell damage formulas, self-buffs, reactive attacks, delayed detonation|
|`parser/patterns/spell_chronomancy_resources.ts`|3|Chronomancy time lock/stop/stasis/haste/evasion and ice-crystal cryomancy clauses|
|`parser/patterns/spell_creation_mental.ts`|3|Item/weapon/armor/shield creation, enhancement buffs & senses, and illusion/charm/compulsion/amnesia/mind clauses|
|`parser/patterns/spell_debuff_riders.ts`|3|Tiered sustain lists, following-effects headers, burn DoTs, damage multipliers, condition riders|
|`parser/patterns/spell_form_flicker.ts`|3|Air/water/ice walking, liquid motion, Astral flicker, size shifts, tentacles/stonefist, earthbind, shadowstep|
|`parser/patterns/spell_hazards_poisons.ts`|3|Repeating hazards, escalation damage, delayed forms, poisons|
|`parser/patterns/spell_metadata_boons.ts`|3|Casting prerequisites, sphere targeting, rank scaling, boons, cantrips|
|`parser/patterns/spell_movement_polymorph.ts`|3|Movement speeds, hover/falling, forced movement, teleport, polymorph|
|`parser/patterns/spell_summons_niche.ts`|3|Summons, illusions, charms, fear, non-combat/env clauses, long tail|
|`parser/patterns/spell_support_sustain.ts`|3|Sustain/attune, dismissal, crystals, healing, cleanse, rerolls|
|`parser/patterns/spell_zones_barriers.ts`|3|Walls, barriers, sight/pass blocking, expanding storms, terrain|
|`parser/sentence_segmenter.ts`|3|Header stripping, abbreviation-aware splitting, outcome segmentation|
|`parser/ability_parser_types.ts`|3|Active-ability accumulator and parse result types|
|`parser/ability_parser_helpers.ts`|3|Accumulator, pattern-match, constant, and AST-builder helpers|
|`parser/ability_clause_folder.ts`|3|Folds `ParsedClauseItem` values into `AbilityAccumulator`|
|`parser/ability_parser.ts`|3|Orchestrator re-exporting active-ability parser types/helpers|
|`parser/functions_like_delta.ts`|3|`functionsLike` + `exceptThat` merger; fails closed on unknown deltas|
|`parser/spell_part1_specs.ts`|3|Pure structured specs for Part 1 modifier-rule, buff, and granted-action spells|
|`parser/spell_part2_specs.ts`|3|Pure structured specs for Part 2 delayed reactive attack spells and Step 2+ specs|
|`parser/spell_part3_specs.ts`|3|Pure structured specs for Part 3 misrouted attacks and zone/barrier/aura spells|
|`parser/passive_parser.ts`|3|Orchestrator invoking corpus-local passive classifier hooks|
|`parser/passive_embedded.ts`|3|Extracts embedded ability blocks from passive text|
|`parser/passive_stat_rules.ts`|3|Stat/defense/armor-expertise parsers and archetype passive hook|
|`parser/passive_feat_rules.ts`|3|Feat passive modifier parser and feat passive hook|
|`parser/passive_classifiers.ts`|3|Shared choice-container and non-combat-access classifiers|
|`parser/augment_parser.ts`|3|Fail-closed parser for archetype augments|
|`lower/ir.ts`|3|Pure `Compiled*IR` contracts (no `combat/` or `builds/` imports)|
|`lower/action_lower.ts`|3|`ParsedAbility` → `CompiledActionIR` (`attack`, `self_buff`)|
|`lower/action_support_lower.ts`|3|Shared spatial-rider and exertion-condition extractors|
|`lower/embedded_action_lower.ts`|3|Routes embedded blocks to `action_lower.ts` or `embedded_action_ref`|
|`lower/embedded_action_classifications.ts`|3|Pure classification tables (`PENDING_CHOICE`, `NON_COMBAT`, `KNOWN_ENGINE_GAP`) for embedded blocks|
|`lower/embedded_strike_overrides.ts`|3|Targeted strike override builders for embedded LaTeX ability blocks|
|`lower/embedded_support_overrides.ts`|3|Targeted support/heal/non-strike attack override builders for embedded blocks|
|`lower/embedded_form_overrides.ts`|3|Targeted Shifter/polymorph combat form override builders for embedded blocks|
|`lower/archetype_passive_lower.ts`|3|Archetype `RankAbility` → `CompiledPassiveIR`|
|`lower/archetype_subchoice_lower.ts`|3|Stage `5g-2a` `\parhead` sub-choice rows → `CompiledArchetypeSubChoiceIR`|
|`lower/feat_passive_lower.ts`|3|Feat feature rows → `CompiledPassiveIR` (or action/excluded)|
|`lower/material_lower.ts`|3|Weapon special materials (+ dragon types) → `CompiledMaterialIR`|
|`lower/augment_lower.ts`|3|`ParsedAugment` → `CompiledAugmentIR` and augment delta scaling|
|`compile_build.ts`|4|Root orchestrator compiling build units into `CompiledBuildIR`|

### Outside Pure `src/compiler/` (`typescript/src/scripts/` & Combat Companions)

- `src/combat/ability_behaviors.ts`: Pure inspection registry (`PREDICATE_BEHAVIORS` + `ABILITY_BEHAVIOR_REGISTRY`) keyed by `unitKey` with capability bitmasks for legality, target inspection, adjustments, and defense eligibility (zero closures in IR/`FightState`).
- `audit_rules.ts`: 6-corpus audit engine using `ts.createSourceFile` (no runtime `builds/` or `classes/archetypes/` imports), LaTeX macro/clustering/Rule-of-Two reports.
- `audit_rules_stats.ts`: Combat active-ability lowering bucket & failure sub-counter summary (`--stats`).
- `audit_rules_unparsed.ts`: Filtered unparsed-unit helper for `--unparsed` (incl. `--names <csv>`).
- `audit_rules_corpus.ts`: CLI entrypoint for `npm.cmd run audit:rules`.
- `check_patterns.ts`: Standalone CLI loader & collision checker for `npm.cmd run check:patterns`.

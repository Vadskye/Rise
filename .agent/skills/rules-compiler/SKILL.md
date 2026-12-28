---
name: rules-compiler
description: Architecture, module map, purity boundary, vertical-slice conventions, and audit commands for the Rise rules-text compiler (`typescript/src/compiler/`).
---

# Rise Rules-Text Compiler

Pure, deterministic, acyclic compiler infrastructure that parses Rise rules text across the 6 combat corpora (archetypes, archetype augments, feat features, maneuvers, cantrips/spells, and weapon special materials) into typed ASTs lowered onto immutable combat hooks.

## Purity Boundary & Acyclic DAG (`typescript/src/compiler/`)

ESLint (`typescript/eslint.config.mjs`) enforces that non-test `.ts` files in `src/compiler/` import **no** Node/compiler I/O (`fs`, `path`, `process`, `typescript`), **no** `Creature` / `weapons` / `damage_calculation` / `sheet_worker` / `extract_feats` / `builds/` / `classes/archetypes` / `stock_characters/` / `combat/`, and use **no** `JSON.stringify`, `Math.random()`, or `setCurrentCharacterSheet`.

### Module Map (52 Pure Non-Test `.ts` Files)

Every relative path below is enforced 1:1 against `typescript/src/compiler/` by `skill_map.test.ts`:

| Relative Path                        | Layer | Role                                                                                                                                                                                                                                                              |
| ------------------------------------ | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `types.ts`                           | 0     | Closed `CorpusKind`, `CompileStatus`, `CompileReasonCode`, `SourceSpan`, `CompileDiagnostic`, `IntermediateUnit`, and `CompileResult` contracts.                                                                                                                  |
| `normalize.ts`                       | 0     | Comment-safe `stripLatexComments`, shared `canonicalizeWord`, `lib/*.tex`-seeded semantic macro map (`KNOWN_LATEX_MACROS`), proper-noun-preserving `normalizeUnitText`, and `normalizeForClustering` (keeps `.` intact for single-stream multi-sentence parsing). |
| `escape_hatches.ts`                  | 0     | Closed `EscapeHatchCategory`, `unitKey`-keyed immutable `ESCAPE_HATCH_REGISTRY` (2 Rule-of-Two-clean entries), explicit-input `evaluateEscapeHatches` (`graduationReady`), `findRuleOfTwoCandidates`, and `finally`-safe `withScopedEscapeHatches`.               |
| `data/combat_relevance_overrides.ts` | 0     | Small hand-maintained `COMBAT_RELEVANCE_OVERRIDES` map keyed on namespaced `unitKey` for judgment-call classifications (`5d`/`5g`/`excluded_non_combat`).                                                                                                         |
| `lexer.ts`                           | 1     | Total single-pass scanner over normalized text with exact normalized-string `SourceSpan`, unsigned `int` + `plus`/`minus`, `dice`, `range`, `ordinal`, `percent`, `punct` (incl. `.`), `macro`, `unknown`, and `eof`.                                             |
| `ast.ts`                             | 1     | Minimal closed discriminated unions (`ClauseAst`, `TargetAst`, `DurationAst`, `ActionAst`) with typed `EffectHandle` (`EngineEffectId`), `DefenseHandle` (`RiseDefense`), and `DicePool`.                                                                         |
| `constants_match.ts`                 | 1     | Whitespace-collapsed matcher for all 12 boilerplate constants from `src/abilities/constants.ts` (whole-field and multi-sentence).                                                                                                                                 |
| `resolve_functions_like.ts`          | 1     | Immutable case-insensitive `buildAbilityIndex` and pure `resolveFunctionsLike` with `abilityType ?? callerKind` disambiguation, verbatim `{ trip, grapple }` universal base map, chained `exceptThatChain`, cycle guard, and loud `MISSING_BASE_ABILITY`.         |
| `combinators.ts`                     | 2     | Immutable `TokenCursor` parsing multi-sentence token streams with furthest-`pos` `Set<string>` `ParseErr` merging and compositional combinators.                                                                                                                  |
| `visitor.ts`                         | 2     | Single `never`-exhaustive `getAstChildren`, `mapAst`, `walkAst`, and short-circuiting `foldAst` across all 4 AST unions.                                                                                                                                          |
| `pattern_dsl.ts`                     | 3     | Typed slot-pattern registry (`literal`, `int`, `dice`, `effect`, `defense`, `keyword`, open `rest`) with load-time duplicate, literal-prefix, finite-enum overlap, and unflagged-optional rejection.                                                              |
| `lower.ts`                           | 3     | Separates `parseOnly` from `lowerAst` and enforces fail-closed `assertStrictCompileResult` (`partial` allowed only when `mode: 'audit'`).                                                                                                                         |
| `frontends.ts`                       | 3     | Thin corpus adapters and canonical `unitKey` builders for maneuvers, spells/cantrips, feats (`FEATS_DATA` + `\plus` pairing), archetype `\rank{N}` / `\parhead` slicing, and materials.                                                                           |
| `parser/clause_patterns.ts`          | 3     | Thin barrel combining `parser/patterns/*.ts` arrays into a single load-time-validated `activeAbilityRegistry` and re-exporting shared types/helpers.                                                                                                              |
| `parser/patterns/shared.ts`          | 3     | Shared enum sets, lookup maps, capture helpers, `parseDiceToken`, `pat` template builder, `ParsedDamageFormula`, and `ParsedClauseItem` types.                                                                                                                    |
| `parser/patterns/core_attack_defense.ts` | 3 | Declarative `CORE_ATTACK_DEFENSE_PATTERNS` array for strikes, single/area attacks, defense overrides, and secondary hit/miss clauses.                                                                                                                             |
| `parser/patterns/maneuver_attacks.ts` | 3    | Declarative `MANEUVER_ATTACK_PATTERNS` array for multipliers, ranged sneak attack, area/line/range clauses, natural weapon strikes, and exertion conditions.                                                                                                       |
| `parser/patterns/maneuver_brawling_followups.ts` | 3 | Declarative `MANEUVER_BRAWLING_FOLLOWUP_PATTERNS` array for brawling/`functionsLike` bases, grapple/pin/fling/disarm riders, followups, throws, shield bashes, and precision shots.                                                                                |
| `parser/patterns/maneuver_debuffs_shouts.ts` | 3 | Declarative `MANEUVER_DEBUFF_SHOUT_PATTERNS` array for debuff, execute, generator, shout, DoT, and utility-strike riders (incl. `Rapid Quaff` free-hand potion rider and `Guardbreaker+` typo tolerance). |
| `parser/patterns/maneuver_modifiers.ts` | 3  | Declarative `MANEUVER_MODIFIER_PATTERNS` array for maneuver modifiers, rerolls, riders, and rank upgrades.                                                                                                                                                        |
| `parser/patterns/maneuver_movement_geometry.ts` | 3 | Declarative `MANEUVER_MOVEMENT_GEOMETRY_PATTERNS` array for charges, invisible movement paths, wild/random swings, shrapnel surface blasts, delayed volleys, and special geometry. |
| `parser/patterns/maneuver_parries_effects.ts` | 3 | Declarative `MANEUVER_PARRY_EFFECT_PATTERNS` array for normalized constant riders, effect macro applications, secondary defense checks, parry stances, and retaliate clauses.                                                                                     |
| `parser/patterns/maneuver_support.ts` | 3 | Declarative `MANEUVER_SUPPORT_PATTERNS` array for sustain stances, standalone/attack-attached `\hprank` heals, cleanse/condition-removal clauses (incl. `Elite Cleanse` typo tolerance), and ally boons.                                                        |
| `parser/patterns/spell_attacks_debuffs.ts` | 3 | Declarative `SPELL_ATTACK_DEBUFF_PATTERNS` array for instant spell attacks, composite dice (`XdY+ZdW`), standalone damage dice, higher-power basis, once-per-turn caps, corrode DoTs, defense penalties, and conditional accuracy bonuses. |
| `parser/patterns/spell_buffs.ts`     | 3     | Declarative `SPELL_BUFF_PATTERNS` array for spell damage formulas, self-buffs, reactive attacks, and delayed detonation.                                                                                                                                          |
| `parser/patterns/spell_hazards_poisons.ts` | 3 | Declarative `SPELL_HAZARD_POISON_PATTERNS` array for repeating hazard attacks, next-turn repeats, escalation damage, delayed formations, and poison progression.                                                                                                  |
| `parser/patterns/spell_metadata_boons.ts` | 3 | Declarative `SPELL_METADATA_BOON_PATTERNS` array for spell casting metadata/prerequisites, Universal mystic sphere targeting, Non-Sphere rank 8/9 scaling, ally boons, and cantrips (`Spark`, `Fortifying Boon`, `Rocky Carapace`).                               |
| `parser/patterns/spell_movement_polymorph.ts` | 3 | Declarative `SPELL_MOVEMENT_POLYMORPH_PATTERNS` array for fly/swim/glide/burrow/climb speeds, unsteady/hover/falling clauses, push/fling/pull/clockwise geometry, teleportation, natural weapons, and polymorph form-shift grants.                                |
| `parser/patterns/spell_summons_niche.ts` | 3 | Declarative `SPELL_SUMMON_NICHE_PATTERNS` array for summons/conjurations/potions, illusions/charm/compulsion/fear, non-combat skill clauses, environmental prerequisites, and recurring sphere long-tail clauses.                                               |
| `parser/patterns/spell_support_sustain.ts` | 3 | Declarative `SPELL_SUPPORT_SUSTAIN_PATTERNS` array for sustain/attune maintenance, dismissal rules, ice-crystal tracking, end-of-turn/spell healing, cleanse clauses, falling-damage reduction, aquatic utility, and attack-roll rerolls.                          |
| `parser/patterns/spell_zones_barriers.ts` | 3 | Declarative `SPELL_ZONE_BARRIER_PATTERNS` array for spell walls, barriers, HP/destruction rules, pass-blocking, sight obstruction, ranged penalties through walls, expanding storm radii, and undergrowth/terrain upgrades.                                        |
| `parser/sentence_segmenter.ts`       | 3     | Pure header-metadata stripping (`Cost:`, `Type:`, `(see ...)`), abbreviation-aware sentence splitting (`vs.`, `ft.`, `lb.`, `lbs.`, `e.g.`, `i.e.`), and outcome-section segmentation shared by `ability_parser.ts`.                                             |
| `parser/ability_parser_types.ts`     | 3     | Pure type contracts (`ParsedDotSpec` through `AbilityAccumulator`, `ParsedAbility`, `AbilityParseResult`) shared across the active-ability parser DAG.                                                                                                          |
| `parser/ability_parser_helpers.ts`   | 3     | Pure shared helpers (`createAccumulator`, `pushOrMergeSpatialRider`, `pushUniqueExertion`, `toParsedAreaSpec`, `matchClausePatterns`, `applyBoilerplateConstant`, AST builders) for active-ability parsing and folding.                                           |
| `parser/ability_clause_folder.ts`    | 3     | Pure clause-item folder (`foldClauseItem`) translating `ParsedClauseItem` values into `AbilityAccumulator` state.                                                                                                                                                 |
| `parser/ability_parser.ts`           | 3     | Thin orchestrator (`buildParsedAbility`, `parseActiveAbility`) combining `sentence_segmenter.ts`, `constants_match.ts`, `ability_parser_helpers.ts`, and `ability_clause_folder.ts`, and re-exporting all public types/helpers.                                   |
| `parser/functions_like_delta.ts`     | 3     | Pure unified `functionsLike` base + `exceptThat` delta merger (`applyFunctionsLikeDeltas`, `parseAbilityFromUnit`) covering spell and maneuver deltas with caller `cost`/`type`/`mass` overrides and fail-closed unknown-delta rejection.                        |
| `parser/passive_parser.ts`           | 3     | Thin orchestrator over `passive_embedded.ts`, `passive_stat_rules.ts`, `passive_feat_rules.ts`, and `passive_classifiers.ts`, re-exporting public helpers and invoking corpus-local classifier hooks before failing closed.                                          |
| `parser/passive_embedded.ts`         | 3     | Pure extraction helpers (`EmbeddedAbilityBlock`, `extractEmbeddedAbilities` across all `KNOWN_ABILITY_ENVIRONMENTS`, `resolveEmbeddedAbilitySlug`, `toPassiveSlug`, `splitPassiveSentences`, `parseMageArmorBlock`).                                               |
| `parser/passive_stat_rules.ts`       | 3     | Pure static stat/defense/armor-expertise parsers (`parseStatBonuses`, `parseArmorExpertise`, `parseConditionalModifiers`) plus archetype-only `classifyArchetypePassive` extension hook.                                                                           |
| `parser/passive_feat_rules.ts`       | 3     | Pure feat-specific passive modifier parser (`parseFeatPassiveModifiers`) plus feat-only `classifyFeatPassive` extension hook.                                                                                                                                       |
| `parser/passive_classifiers.ts`      | 3     | Shared pure `detectChoiceContainer` and `detectNonCombatAccess` classifiers used by both archetype and feat passive parsing.                                                                                                                                        |
| `parser/augment_parser.ts`           | 3     | Pure fail-closed parser for archetype maneuver augments (14 unique titles, extensible for spell augments in Step 4).                                                                                                                                              |
| `lower/ir.ts`                        | 3     | Pure compiler IR contracts (`IrUsageTime`, `IrDurationType`, `CompiledActionIR`, `CompiledHookIR`, `CompiledPassiveIR`, `CompiledMaterialIR`, `CompiledAugmentIR`, `CompiledBuildIR`) with zero `combat/` or `builds/` imports.                                 |
| `lower/action_lower.ts`              | 3     | Pure active-ability lowerer translating `ParsedAbility` into `CompiledActionIR` (`attack` and `self_buff`) with fail-closed escape-hatch enforcement.                                                                                                             |
| `lower/action_support_lower.ts`      | 3     | Pure support metadata helpers (`extractSpatialRiders`, `extractExertionConditions`) shared by `action_lower.ts` and extensible for Stage `5e-b`.                                                                                                                  |
| `lower/embedded_action_lower.ts`     | 3     | Pure embedded ability router (`routeEmbeddedAbility`) delegating supported blocks to `action_lower.ts` (explicitly setting `isMagical` from macro) and classifying unmodeled companion/formation/utility/choice blocks as `embedded_action_ref` without throwing.    |
| `lower/archetype_passive_lower.ts`   | 3     | Pure archetype passive lowerer translating all 52 active `RankAbility` rows across the 15 starter-build archetypes into fail-closed `CompiledPassiveIR`.                                                                                                          |
| `lower/feat_passive_lower.ts`        | 3     | Pure feat passive lowerer translating all 23 level `<= 11` `feat_feature` rows across the 8 starter-build feats (`21` passive, `Ghostblade:6:0` delegated to `action_lower.ts`, `Toughness:6:1` `excluded_non_combat`).                                           |
| `lower/material_lower.ts`            | 3     | Pure weapon special material lowerer translating all 15 locked `MATERIALS_DATA` entries (and optional `DragonTypeRecord` for Dragonfang / Ancient Dragonfang Breath) into `CompiledMaterialIR`.                                                                   |
| `lower/augment_lower.ts`             | 3     | Pure augment IR lowerer translating `ParsedAugment` payloads into `CompiledAugmentIR` plus pure `resolveManeuverAugmentDelta` scaling (including `Defensive Maneuver` `Math.max(1, Math.floor(excessRank / 2))`).                                                 |
| `compile_build.ts`                   | 4     | Pure root orchestrator over `parser/` and `lower/` exposing `compileBuildUnits(input)` to compile all active build units fail-closed into `CompiledBuildIR`.                                                                                                      |

### Outside Pure `src/compiler/` (`typescript/src/scripts/`)

- `src/scripts/audit_rules.ts`: Live 6-corpus audit engine using `ts.createSourceFile` (no runtime import of `builds/archetype_registry.ts` or `classes/archetypes/*.ts`), read-only `Equipment.tex` + `Feats.tex` (`Dragon Types`), unmapped `\macro` reporting, `normalizeForClustering`, Rule-of-Two warnings, and Stage `5b` missing-mechanic shortlist.
- `src/scripts/audit_rules_unparsed.ts`: Filtered unparsed active-ability helper (`collectUnparsedAbilityUnits`, `formatUnparsedAuditReport`) invoked by `--unparsed`.
- `src/scripts/audit_rules_corpus.ts`: Thin CLI entrypoint invoked by `npm.cmd run audit:rules`.

### Directory Growth Convention (Stage `5c`+)

Keep Stage `5a` flat (`13` pure modules). When real-corpus lowering modules multiply in Stage `5c`+, split into `src/compiler/parser/` and `src/compiler/lower/` subdirectories and keep `SKILL.md` updated in lockstep (`skill_map.test.ts`).

## Conventions & Gates

1. **4-File Vertical Slice Rule:** Every new clause/mechanic lands end-to-end across AST/visitor (`ast.ts`, `visitor.ts`), parser (`pattern_dsl.ts`/domain parser), lowerer (`lower.ts`), and tests (including negative/reject tests for optional clauses and parameter-invariance checks).
2. **Rule-of-Two Gate:** Escape hatches are keyed by full namespaced `unitKey` (never bare name). Any closed `EscapeHatchCategory` reaching `>= 2` entries emits `[RULE OF TWO CANDIDATE]` in `audit:rules` and must be promoted into a general compiler construct rather than adding another bespoke hatch.
3. **Dynamic Overrides Workflow:** Automatic rules in `src/scripts/audit_rules.ts` classify the bulk of every corpus (`ritual`, `narrative`/`mobility`-only spells, maneuvers, combat spells, materials, `Combat`/`Casting` feats, `* Maneuver`/`* Spell` augments). Add an entry to `src/compiler/data/combat_relevance_overrides.ts` **only** for judgment calls (e.g., combat-relevant `Skill`/`General`/`Ancestry` feat features, non-augment `* Spell` headers like `Soulwoven Spell`, or combat-relevant non-augment `\parhead` headers like `Sphere Specialization` and `Covenant of ...`).
4. **Pure-Leaf Sharing:** Share `normalizeTagString` from `@src/core_mechanics/tag_utils` and effect ID partitions from `@src/core_mechanics/effect_ids`. Never import `combat/ability_adapter.ts` into pure modules.

## Audit & Verification Commands (from `typescript/`)

```powershell
# Full 6-corpus audit with clause clustering and Rule-of-Two checks
npm.cmd run audit:rules -- --cluster-unparsed --min-count 3

# Filtered unparsed active-ability units (capped to --limit, default 40)
npm.cmd run audit:rules -- --corpus <kind> --unparsed [--filter <regex>] [--limit <n>]

# Machine-readable audit output
npm.cmd run audit:rules -- --json

# Pre-flight typecheck/registry load before parallel vitest on schema/registry edits
npm.cmd run typecheck

# Monotonic corpus ratchet & SKILL.md 1:1 module map parity
npx.cmd vitest run src/compiler/corpus.test.ts src/compiler/skill_map.test.ts src/scripts/audit_rules.test.ts

# Full batched verification gate
npm.cmd run verify
```

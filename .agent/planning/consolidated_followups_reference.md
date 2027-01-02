# Reference Ledger: Consolidated Follow-Ups

- **Status:** Draft
- **Plan Date:** 2027-01-02
- **Baseline `HEAD`:** `Rise` `f48d03a76` (`add analysis script improvement plan`; clean working tree; `typescript/node_modules` absent in this worktree, so baseline `npm.cmd run verify` could not be executed here)
- **Summary:** Consolidates verified, open follow-up actions from 12 completed plans deleted from `.agent/planning/` on 2027-01-02, records already-resolved items eliminated during `HEAD` grounding, and preserves deferred/long-term backlogs so no context is lost after deleting the completed plans and their reference ledgers.

---

## 1. Disposition of Deleted Completed Plans (12 Pairs, 24 Files)

| Deleted Plan Slug | Prior Status | Key Follow-Ups Migrated / Preserved |
| --- | --- | --- |
| `benchmark_architecture_refactor` | Completed (`19/0`, base `d897c0ef3`) | `loadFailureCount` header & `rehydrateDicePools` tests → Step 1. (`component_solo` tests and 21-slot weapon expansion already done on `HEAD`.) |
| `composable_build_components` | Completed (`25/0`, base `cc92b24d8`) | `warningCount` column → Step 1; `functionsLike` `AbilityIndex` → Step 3; Phase `6b` matrix → Step 5. Curated triples, augment eligibility metadata, material/item-augment slots → §4 below. |
| `explain_character_refactor` | Completed (`14/0`, base `0533441da`) | `explain_monster.ts` pure helpers → Step 4. `LoadedBuild.snapshot` rename (151 matches), stock weapon-rebinding parity, 5 stock-file formatting check → §4 below. |
| `implement_deferred_embedded_abilities` | Completed (`24/0`, base `02442b176`) | `setsQuarry` integration test → Step 3. (`getRelevantPower`, `ActionVariantChoiceIR.addTag`/`elemental_infusion`, `weapons.lock.json` already done on `HEAD`.) Remaining slugs/gaps → §4 below. |
| `latex_pipeline_debugging` | Completed (`28/0`, base `a81ebd86e`) | `bin/rcompile --check` preflight mode → §4 below. |
| `remove_legacy_ability_fallbacks` | Implemented (`15/0`, 2026-12-31) | 5 sphere `BRIEF_COOLDOWN` spells & flat-damage clause → Step 2. Legacy fallback caller audit → §4 below. |
| `replace_legacy_monster_ability_parser` | Completed (`28/0`; ref was stale) | Monster compiler fallbacks (`33` parse-failed + `6` incomplete), plural weapons, IR-to-LaTeX regen → §4 below. (`audit_monster_abilities.ts` was already rewritten to 122 lines with no damage regex.) |
| `rules_compiler_hardening` | Completed (`22/0`, base `4b34d0a91`) | `audit_rules.test.ts` → Step 2; Phase `6b` → Step 5. (`armor.test.ts` already fixed.) `14` deferred embedded abilities & `5` cantrips → §4 below. |
| `rules_compiler_retirement` | Completed (`24/0`, Stage `5h-b`) | Phase `6b` → Step 5. (Remaining items were closed by `rules_compiler_hardening`.) |
| `standardize_area_rank` | Implemented (`11/1`; Frostweb Spider now `5.5` on `HEAD`) | Secondary `areaRank` producer/metadata audits & `sheet_worker.ts` parity → §4 below. |
| `stock_builds_all_classes` | Completed (`16/0`, base `d13a464b7`) | `aberrations.test.ts` parallel isolation → Step 4; benchmark anomalies (`Monk 11`, `Ranger 11`, casters) → Step 5. Stock caster placeholder spells → §4 below. |
| `unify_combat_ir_pipeline` | Completed (`27/0`, base `968c5fa31`) | `action_ir_translator.ts` purity → Step 3. (`resolveFeatSubChoice` dedup overlaps `analysis_script_improvements.md`.) Layering & `.tex`-vs-legacy drifts → §4 below. |

## 2. Already Resolved on `HEAD` (`f48d03a76`) — Excluded from New Plan

- **`getRelevantPower` consolidation:** Already exported from `typescript/src/combat/combat_math.ts:897` with unit tests in `typescript/src/combat/combat_math.test.ts:807`.
- **`elemental_infusion` / `ActionVariantChoiceIR.addTag`:** `ir.ts:246` already uses `readonly addTag?: string;`; commit `03c93bbb3` (`fully compile smite and elemental infusion`) completed it.
- **`armor.test.ts` unused `SHIELDS` / `expected 13 to be 12`:** Gone from `typescript/src/equipment/armor.test.ts` (74 lines).
- **`Greater Fabricate Trinket` & `Mighty Distant Hand` `abilityType`:** Both already declare `abilityType: 'cantrip'` (`fabrication.ts:38`, `telekinesis.ts:41`).
- **`Frostweb Spider` scenario assertion:** Already updated to `assertExpectedTurnsCount(result, 5.5)` at `typescript/src/combat/combat_scenario.test.ts:288`.
- **`component_solo` unit test coverage:** Already exists at `typescript/src/combat/benchmark/benchmark.test.ts:811`.
- **`weapons.lock.json`:** Updated in `257b54a86` and `358bf08b0`.
- **5-weapon cap (`"Could not add fifth weapon"`):** `Creature.addWeapon` (`creature.ts:504`) now supports indices `0..20` (commit `0d6c3b496`). Minor observation: `Creature.getEquipment()` (`creature.ts:520-528`) still lists only `weapon_0_name..weapon_3_name`.
- **`audit_monster_abilities.ts` damage regex:** Rewritten to 122 lines calling `resolveMonsterAbility`; no regex remains.

## 3. Owned by Existing Unstarted Draft Plans (Not Duplicated)

- **`analysis_script_improvements.md` (Draft, `0/28`):** `resolveFeatSubChoice` deduplication (replacing `getFeatSubChoice` at `explain_character_formatters.ts:173,928`), `--feats all`, `--isolate-archetypes`, `--passive-only`, `EXCLUDED_NON_COMBAT_FEAT_KEYS` (22 keys across 12 feats), and `audit_passives.ts`.
- **`monster_explicit_augments.md` (Draft, `0/25`):** Removing `defaultScaling` (`creature.ts:247`, `build_loader.ts:294`, `stock_character_grants.ts:156`, `ability_adapter.test.ts:252,258`) in favor of explicit `augment?: string`.

## 4. Deferred / Backlog Items Preserved from Deleted Plans

### Build System, Combat & Balance
- **Curated ability triples per sphere/style** (`composable_build_components`): Replace "first `3` compiled abilities in file order" in `selectCompiledAbilities` with curated `(area, single-target, debuff/control)` triples across all `9` combat styles and `22` mystic spheres. Sparse ranks observed previously: all `9` combat styles have `0` maneuvers at even ranks (`2, 4, 6`); `6/22` mystic spheres had `< 3` compiled spells at `Enchantment` r1 (`2/6`), `Prayer` r2 (`2/2`), `Revelation` r6 (`1/2`), `Thaumaturgy` r3 (`2/3`), `Toxicology` r7 (`2/2`), `Universal` r1 (`2/2`), r2 (`0/0`), r3 (`1/1`), r4 (`1/1`), r5 (`1/1`), r6 (`0/0`), r7 (`0/0`).
- **Stock caster curated loadouts** (`stock_builds_all_classes`): All 6 stock casters (`cleric`, `druid`, `paladin`, `sorcerer`, `votive`, `wizard`) share `Armor Bolt`, `Fortitude Bolt`, `Reflex Cone` placeholders (`compose.ts:195`).
- **Structured augment eligibility metadata** (`composable_build_components`): Replace `isManeuverEligibleForStandardAugment` (`compose.ts:261`) text regex `/\bstrikes?\b/i` with an explicit boolean (`causesStrike` / `targetKind`) on `CompiledActionIR` or `CompiledAugmentIR`.
- **Material & item-augment component slots** (`composable_build_components`) and **magic items & consumables compilation** (`rules_compiler_plan`).
- **Individual `1d10` + adjacent-ally initiative groups** (`combat_simulator_roadmap` Phase 2 deferral; team-level initiative retained).
- **`LoadedBuild.snapshot` → `combatant` rename** (`explain_character_refactor`): Currently **151** `.snapshot` matches across `typescript/src/builds/` and `typescript/src/scripts/` — merits its own dedicated mechanical plan if desired.
- **Stock-character pipeline parity** (`explain_character_refactor`, `unify_combat_ir_pipeline`): Verify whether `stock_character_grants.ts` should run `bindWeaponIndicesOnSnapshot`, `rebindUnboundStrikeActions`, and `collectCompiledSnapshotPassives` to match `build_loader.ts`.
- **Generated `LowercaseStandardWeaponName` union** (`composable_build_components`): Manually enumerated in `typescript/src/monsters/weapons.ts:23`; consider emitting from `typescript/src/scripts/extract_weapons.ts` (821 lines) once checking `weapons.lock.json` impact.
- **Broader ESLint layering** (`unify_combat_ir_pipeline`): Expand `NO_BUILDS_IMPORT_PATTERN` (`typescript/eslint.config.mjs:11-14`) to cover `src/core_mechanics/` and `src/equipment/`.
- **Minor engine/IR approximations** (`implement_deferred_embedded_abilities`): `sharpening_slash` `postSelfEffects: ['honed']` approximates non-crit condition; `ModifierEntry['sourceKind']` lacks `'buff'` (`quarry_mark` uses `'ability'`); `AreaSizeCode` uses `'med'` (not `'M'`).
- **Formatting sanity check** (`explain_character_refactor`, `replace_legacy_monster_ability_parser`): Re-check `prettier --check` on `src/character_sheet/stock_characters/{clerics,druids,paladins,votives,wizards}.ts` and `src/combat/action_ai.ts` when `node_modules` is present (and confirm `stock_character_parity.test.ts` + `cooldown_simulation.test.ts` `8.92` vs `9.01` baseline).

### Compiler Tails, Monsters & Area Rank
- **`14` deferred embedded feat abilities (`embedded_action_ref`)** (`rules_compiler_hardening`):
  - `STAGE_5G2B_DEFERRED_SLUGS` (13): `ancestral_battlecry`, `share_boon`, `celestial_benevolence`, `scouring_light`, `draconic_breath`, `sudden_entropy`, `fateseal`, `imbue_projectile`, `spellstrike`, `violent_hand`, `countermagic`, `mindbreak`, `twinspell`.
  - Unparsed (1): `heavenly_descent` (`feat_feature:Heavenly Warrior:18:0`).
- **Additional classified embedded slugs** (`implement_deferred_embedded_abilities`):
  - `PENDING_CHOICE_REASONS` (2): `shift_body`, `creature_of_the_night`.
  - `NON_COMBAT_REASONS` (16): `miracle`, `revivify`, `elemental_control`, `form_of_the_fish`, `form_of_the_hawk`, `form_of_the_monkey`, `form_of_the_rat`, `myriad_form`, `photosynthesis`, `plantspeaker`, `detect_anathema`, `ingest_object`, `fey_charm`, `luring_song`, `siren_song`, `charming_gaze`.
  - `KNOWN_ENGINE_GAP_REASONS` (12): `form_of_the_viper`, `pass_judgment`, `ancestral_battlecry`, `share_boon`, `celestial_benevolence`, `fateseal`, `imbue_projectile`, `spellstrike`, `countermagic`, `twinspell`, `consume_wealth`, `dominating_gaze`.
- **`5` allowlisted unmodeled cantrips** (`EXCLUDED_UNMODELED_CANTRIP_KEYS`, `rules_compiler_hardening`): `cantrip:aquatic freedom` (`movement_mode`), `cantrip:feather fall` (`movement_mode`), `cantrip:natural weapon` (`natural_weapon_form`), `cantrip:crystal growth` (`resource_economy`), `cantrip:bramblepatch` (`zone_barrier`).
- **Legacy ability fallback audit** (`remove_legacy_ability_fallbacks`, `unify_combat_ir_pipeline`): `ability_adapter.ts` retains `extractStructuredFallback` (L394), `parseWeaponMultiplier` (L188), `parseGlobalMultiplier` (L215), and `parseExtraDamageComponents` (L236) for `!compiled` abilities; also check ambiguity of top-level `structured.defense` vs `ability.attack.targeting`.
- **Monster-ability compiler fallbacks & LaTeX regen** (`replace_legacy_monster_ability_parser`):
  - Previously counted `59` fallbacks (`33` parse-failed + `6` incomplete samples: `Voidstar Golem.Gravity Well`, `Darkroot Treant.Blight`, `Pine Treant.Wall of Thorns`, `Halfsoul Telekine.Sturdy Wall of Force`, `Orc Shaman.Reveal Victory`, `Lichbound.Circle of Death`, `Mithral Golem.Faster Than Sight`, `Darkroot Treant.Festering Greatclub`, `Ichor Black/Brown Bear` (`Elite Cleanse`, `Bite`, `Claws`), `Ichor Wolf` (`Crush the Fallen`, `Knockdown`), `Fledgling/True Vampire` (`Blood Drain`, `Charming Gaze`), `Vampire Lord.Dominating Gaze`).
  - Unify `$dr<rank>[l]` placeholder resolution, inline strike accuracy penalties, and rank-upgraded multipliers (`Monk 21.Invested Blow`) between `ability_adapter.ts` and `resolve_monster_ability.ts`.
  - Represent plural monster weapons (`fists`/`claws`) explicitly on `WeaponSnapshot`/`AttackActionSpec`.
  - Long-term: full IR-to-LaTeX regeneration replacing regex `replaceGenericTerms`/`spliceStrikeAbility`.
- **Area-rank secondary audits** (`standardize_area_rank`): Check `src/combat/zones.ts:268`, `src/combat/combat_turn.ts:2172`, `src/compiler/lower/material_lower.ts` (`Dragonfang Breath`), `ParsedAreaSpec` metadata preservation (`maxTargets`, `widthFt`, `lengthFt`, `from`), and `sheet_worker.ts:2169` `calcAttackArea` parity against `core_mechanics/area_rank.ts` and `docs/standard_area_ranks.md`.
- **Preserved `.tex`-vs-Legacy drifts** (`unify_combat_ir_pipeline_reference.md`): `Mage Armor` (`wizard.ts:614-621`), `Armor Expertise` (`fighter.ts:573-582`), `Savage Precision` (`barbarian.ts:631-639`), `Battle-Scarred` (`barbarian.ts:527-541`), `Ghostblade:1:0` post-recalc `hit_points_max`, and `Ascetic:1:3` (`Sanctified Garb`) post-recalc barding-adjusted `max()`.
- **LaTeX pipeline** (`latex_pipeline_debugging`): Fast `bin/rcompile --check` preflight-only mode (no `pdflatex`).

## 5. Grounded File / LOC Baseline (`HEAD` `f48d03a76`)

| File | Lines | Notes |
| --- | ---: | --- |
| `typescript/src/combat/benchmark/cell_worker.ts` | 76 | `rehydrateDicePools` unexported at line `16`. |
| `typescript/src/combat/benchmark/report.ts` | 184 | `buildMarkdownSummary` L116; `Compatibility warnings` L132. |
| `typescript/src/combat/benchmark/encounters.ts` | 498 | Component load failures pushed at L480–481. |
| `typescript/src/combat/benchmark/benchmark.test.ts` | 836 | `component_solo` tests exist at L811. |
| `typescript/src/builds/components/compose.ts` | 460 | `extractAbilityUnit(kind, ability)` at L146 without `AbilityIndex`. |
| `typescript/src/scripts/explain_monster.ts` | 422 | `require.main === module` guard at L420; 33 `console.log` matches. |
| `typescript/src/monsters/individual_monsters/aberrations.test.ts` | 33 | Calls `grimoire.addAllMonsters()` at module scope without cleanup. |
| `typescript/src/combat/cooldown_simulation.test.ts` | — | Uses `'100d1 damage.'` at L25. |
| `typescript/eslint.config.mjs` | — | `PURE_COMBAT_MODULES` L16–27 omits `src/combat/action_ir_translator.ts`. |

# Reference Ledger: Stage 5h-a (Practical Compiler Cutover & Balance Readiness)

- **Status:** Completed (`2026-12-28`; uncommitted on `HEAD` `878f29252`)
- **Plan Date:** 2026-12-28
- **Baseline `HEAD`:** `Rise` `878f29252` (`spells_f`); clean working tree prior to creating these two plan files.
- **Baseline Gate:** `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` (from `typescript/`) → `eol` PASS (`546` checked LF files), `feats-lock` PASS (`89` feats, `428` features, `32` embedded abilities, `sha256=f68c42d9a830`), `typecheck` PASS (`0` errors on `tsconfig.json` & `tsconfig.test.json`), `lint` PASS (`0` errors, `0` warnings).
- **Summary:** Permanent Mode B reference ledger capturing the verified Phase 5 corpus/gap audit on `HEAD` `878f29252`, the exact runtime boundary of the practical cutover (`5h-a`), and the retained Stage `5h-b` legacy-retirement inventory. Retain permanently even if `rules_compiler_practical_cutover.md` is deleted.

---

## 1. Canonical Domain / Spec Citations & Discrepancies

| Topic / Rule | Canonical Source (`file:line`) | Current Code (`file:line`) | Status |
| --- | --- | --- | --- |
| `Equipment Training` Armor/Speed tiers | `fighter.ts` `RankAbility` prose | `fighter.ts:573–582` hardcodes Light (`+10` speed) | Intentional legacy simplification (`.tex` wins; `stock_fighter_11.json` shows `+1` armor/brawn/fort, `-10` speed) |
| `Mage Armor` free-hand buckler durability | `wizard.ts:165–182` / `sorcerer.ts:35–52` prose | `wizard.ts:614–621` grants `+2` durability vs `.tex` `+1` | Legacy bug (`.tex` wins; `stock_wizard_11.json` shows `-1` dur, `-4` HP at rank 4) |
| `School Specialization` unchosen Illusion | `wizard.ts` `RankAbility` prose | `wizard.ts:662–672` hardcodes Illusion (`+1` acc/brawling_acc) | Legacy approximation (`pending_choice` in compiler; `stock_wizard_11.json` shows `-1` acc/brawling_acc) |
| `Battle-Scarred` Con `>= 4` `+2` durability | `barbarian.ts` `RankAbility` prose | `barbarian.ts:527–541` omits Con `4/7` rider | Legacy bug (`.tex` wins; `outlier_stamina_burst.json`) |
| `Savage Precision` `+1` Brawn | `barbarian.ts` `RankAbility` prose | `barbarian.ts:631–639` omits `+1` Brawn | Legacy bug (`.tex` wins; `outlier_stamina_burst.json`) |
| Purity boundary (`src/compiler/`) | `typescript/eslint.config.mjs` | Zero Node I/O, zero `src/combat/`, zero `src/builds/`, zero `JSON.stringify` | Match (unchanged by `5h-a`; `0` new compiler modules) |
| Rule-of-Two escape-hatch registry | `typescript/src/compiler/escape_hatches.ts` | `2` entries (`maneuver:two-weapon rend`, `spell:delayed fireball`); `0` Rule-of-Two warnings | Match (`MAX_ESCAPE_HATCHES = 2`) |

---

## 2. Grounded Codebase Snapshot (`HEAD` `878f29252`)

### Key Files & Verified Line Counts

| File | Lines | Key Symbols / Facts |
| --- | ---: | --- |
| `typescript/src/compiler/compile_build.ts` | `137` | `BuildCompileInput`, `compileBuildUnits()` (strict fail-closed via `compileActiveAbility` at `:107`). |
| `typescript/src/compiler/lower/action_lower.ts` | `594` | `lowerActiveAbility()`, `compileActiveAbility()` (`:551–594`). |
| `typescript/src/compiler/lower/ir.ts` | `278` | `CompiledActionIR`, `CompiledBuildIR`, `CompiledMaterialIR`, `CompiledAugmentIR`. |
| `typescript/src/compiler/types.ts` | `89` | Closed `CorpusKind`, `CompileStatus`, `CompileReasonCode` unions. |
| `typescript/src/builds/build_spec_types.ts` | `218` | `BuildDiagnostic` (`19` codes), `LoadedBuild`. |
| `typescript/src/builds/build_loader.ts` | `388` | `withBuiltCreature()` (`useCompiler` default `false` at `:168`), `loadBuildSpec()` (`:312`). Calls `applyArchetypeActiveAbilities()` (`:268`) and `creature.addManeuver('Elite Cleanse')` (`:276`). |
| `typescript/src/builds/compiler_adapter.ts` | `805` | `translateActionIr()` (`:538`), `mergeCompiledActions()` (`:670`), `extractBuildCompileInput()` (`:743`). |
| `typescript/src/builds/build_validator.ts` | `733` | `assertValidBuildSpec()` (`:720`; treats `warning` as fatal when `strict === true`). |
| `typescript/src/builds/build_parity.ts` | `426` | `diffCompiledVsLegacyBuild()` (`:339`; explicit `useCompiler: false` vs `true`). |
| `typescript/src/builds/creature_to_build_spec.ts` | `273` | `creatureToBuildSpec()`, `stockCharacterToBuildSpec()`. Calls `parseArchetypeActiveAbility()` (`:88`). |
| `typescript/src/scripts/simulate_fight.ts` | `239` | `loadBuildFromFile()` (`:52`; omits `useCompiler`), `--teamN` uses `buildSnapshotForCreature()` (`:127`) / `new CombatScenario()` (`:163`), `if (require.main === module)` (`:194`). |
| `typescript/src/scripts/debug_stock_combat.ts` | `72` | Legacy CLI calling `parseAttackEffect()` (`:39`). Untouched in `5h-a`. |
| `typescript/src/combat/ability_adapter.ts` | `533` | Calls `parseAttackEffect()` (`:375`). Retained as fallback for unmigrated abilities. |
| `typescript/src/combat/parse_attack_effect.ts` | `448` | Retained fallback regex parser until `5h-b`. |
| `typescript/src/combat/parse_archetype_active_ability.ts` | `95` | Retained until `53` deferred embedded archetype/feat blocks land (`5h-b`). |
| `typescript/src/classes/archetypes/apply_archetypes.ts` | `29` | Exports `getArchetypeRanks(level)` (permanent) and `applyArchetypeActiveAbilities()` (`68` matches across `typescript/src/` incl. def/imports across `11` archetype files + `build_loader.ts`). |
| `typescript/src/builds/build_loader.test.ts` | `412` | Tests default `loadBuildSpec` and explicit `useCompiler: true`. |
| `typescript/src/builds/starter_builds.test.ts` | `338` | `4` stock baselines (`:115` calls `strict: true`), `4` outlier builds, `EXPECTED_STAT_DELTAS`. |
| `typescript/src/builds/creature_to_build_spec.test.ts` | `153` | `33` stock round-trip cases (`:56` calls `strict: true`) + Roll20 export test. |
| `typescript/src/builds/static_passives.test.ts` | `271` | Tests `creaturePassives` and `snapshotPassives` deltas. |
| `typescript/src/compiler/corpus.test.ts` | `562` | Ratchets: `MIN_COMPILED = 1698`, `MIN_MANEUVERS_PARSED = 302`, `MIN_MANEUVERS_COMPLETE = 301`, `MIN_CANTRIPS_PARSED = 11`, `MIN_SPELLS_PARSED = 924`, `MAX_ESCAPE_HATCHES = 2`. |

### Exact 6-Corpus Audit Summary (8 Audit Rows: `cantrip`/`spell`/`ritual` split, `audit:rules -- --summary`, `HEAD` `878f29252`)

| Corpus | Total | Combat-Relevant | Excluded | Unclassified | Compiled/Parsed Status |
| --- | ---: | ---: | ---: | ---: | --- |
| `archetype` | `456` | `456` (`100.0%`) | `0` | `0` | `65/65` archetypes (`5g` Done) |
| `augment` | `70` | `59` (`84.3%`) | `11` | `0` | `51/51` augments (`5d`), `8/8` sub-choices (`5g`) |
| `feat_feature` | `428` | `337` (`78.7%`) | `91` | `0` | `77/77` combat feats (`5g` Done) |
| `maneuver` | `302` | `302` (`100.0%`) | `0` | `0` | `302/302` parsed (`300` complete, `1` escapeHatch, `1` engineGap) |
| `cantrip` | `21` | `11` (`52.4%`) | `10` | `0` | `11/11` parsed (`5` complete, `0` escapeHatch, `6` engineGap) |
| `spell` | `957` | `915` (`95.6%`) | `42` | `0` | `913/915` parsed (`579` complete, `1` escapeHatch, `333` engineGap, `2` failed) |
| `ritual` | `169` | `0` (`0.0%`) | `169` | `0` | Excluded |
| `material` | `15` | `15` (`100.0%`) | `0` | `0` | `15/15` materials (`5d` Done) |

- **Failing active spells (`2`):** `spell:amnesiac charm`, `spell:deep earthen anchor` (`fnLikeDelta` fail-closed).
- **Exact `340` `unsupported_engine_gap` breakdown by `(corpus, reasonCode)`:**
  - `spell` (`333`): `MISSING_HOOK_MODIFIER_RULE: 79`, `MISSING_HOOK_ZONE_BARRIER: 76`, `NON_COMBAT_CLAUSE: 37`, `MISSING_HOOK_MOVEMENT_MODE: 35`, `MISSING_HOOK_POLYMORPH: 25`, `MISSING_HOOK_RETALIATION: 23`, `MISSING_HOOK_DAMAGE_REDUCTION: 17`, `MISSING_HOOK_DELAYED_DMG: 11`, `MISSING_HOOK_SUMMON: 11`, `MISSING_HOOK_RESOURCE_ECONOMY: 8`, `MISSING_HOOK_ILLUSION_SOCIAL: 6`, `MISSING_HOOK_DISPEL_SUPPRESS: 3`, `UNPARSED_CLAUSE: 2`.
  - `cantrip` (`6`): `MISSING_HOOK_MOVEMENT_MODE: 2`, `MISSING_HOOK_RETALIATION: 1`, `MISSING_HOOK_RESOURCE_ECONOMY: 1`, `MISSING_HOOK_POLYMORPH: 1`, `MISSING_HOOK_ZONE_BARRIER: 1`.
  - `maneuver` (`1`): `UNPARSED_CLAUSE: 1` (`maneuver:elite cleanse`).

### `useCompiler: true` Diagnostic Sweep on `HEAD` (`878f29252`)

- **Starter / outlier builds (`8/8` OK, `0` throws):**
  - Clean (0 parity diffs): `stock_cleric_11.json`, `stock_rogue_11.json`.
  - Known `.tex`-wins `PARITY_MISMATCH` (`4` each): `stock_fighter_11.json` (`armor_defense +1`, `brawn +1`, `fortitude +1`, `speed -10`), `stock_wizard_11.json` (`hit_points_max -4`, `accuracy -1`, `brawling_accuracy -1`, `durability -1`).
  - Outliers (`0` parity diffs; only `FEAT_PREREQUISITE_UNPARSED` warnings): `outlier_buff_stacking_caster.json` (`3`), `outlier_crit_explosion_striker.json` (`1`), `outlier_dual_strike_stacker.json` (`1`), `outlier_stamina_burst.json` (`2`).
- **Stock characters (`33/33` OK, `0` throws across `11` classes × levels `2, 11, 20`):**
  - Clean (`8`): `Barbarian 2`, `Cleric 2`, `Cleric 11`, `Druid 2`, `Paladin 2`, `Paladin 11`, `Rogue 2`, `Rogue 11`.
  - Known `.tex`-wins `PARITY_MISMATCH` (`25`): all remaining class/level pairs.

---

## 3. Replacement / Fallback Equivalence Matrix (`5h-a` vs. Legacy)

| Capability | Legacy (`useCompiler: false` / `--legacy`) | `5h-a` Default (`useCompiler: true`) | Edge-Case / Failure Difference |
| --- | --- | --- | --- |
| Archetype / feat / material / augment passives | `*Modifiers()` only (ignores feats, materials, augments) | Compiled IR (`5c`+`5d`+`5g`) | `.tex` rules win on verified drift items; strict fail-closed on passives. |
| Active abilities (`complete` + `escapeHatch`) | `parseAttackEffect()` (drops pure buffs/heals/hooks) | Compiled IR merged via `mergeCompiledActions()` | Preserves resolved `damageDice`; adds `SelfBuffActionSpec`, `HealActionSpec`, hooks, reroll flags. |
| Active abilities (`unsupported_engine_gap` / unparsed) | `parseAttackEffect()` silently returns attack or `null` | `actionMode: 'fallback'` → `parseAttackEffect()` kept + `COMPILER_ACTION_FALLBACK` or `COMPILER_ACTION_DROPPED` warning | Never crashes with `StrictCompileError` when `strict: false`; `strict: true` rejects fallback warnings. |
| `Elite Cleanse` (when `identity.elite === true`) | `creature.addManeuver('Elite Cleanse')` → `parseAttackEffect` | Same (not added to `spec.abilities.maneuvers`) | Not counted in `compileSummary` until `5h-b` (same for weapon material `embeddedAction`s appended after `compileBuildUnits`). |
| `simulate_fight.ts --teamN` (stock character) | `buildSnapshotForCreature` on legacy `Creature` | `stockCharacterToBuildSpec` (no `sheetSnapshot`) → `loadBuildSpec` | Avoids false `PARITY_MISMATCH` warnings under `--strict`; `--legacy` reproduces old path. |
| `simulate_fight.ts --teamN` (monster) | `buildSnapshotForCreature(cloneMonster(name))` | Unchanged (`isMonster: true`) | Monsters have no `CharacterBuildSpec`. |

---

## 4. Deferred Stage `5h-b` Legacy-Retirement Inventory

Do **not** delete these in `5h-a`; revisit only after the `53` deferred archetype/feat embedded blocks and required `unsupported_engine_gap` hooks land:

- **`parse_attack_effect.ts` (448L):** called by `ability_adapter.ts:375` and `debug_stock_combat.ts:39`; test callers `parse_attack_effect.test.ts`, `parse_cooldown_repro.test.ts`, `parse_archetype_active_ability.test.ts`, `ability_adapter.test.ts:206`.
- **`parse_archetype_active_ability.ts` (95L):** called by `apply_archetypes.ts:23` and `creature_to_build_spec.ts:88`; test caller `parse_archetype_active_ability.test.ts`.
- **`applyArchetypeActiveAbilities()` in `apply_archetypes.ts` (29L):** called by `build_loader.ts:268` and `11` archetype files (`68` matches total across `typescript/src/`). Retain `getArchetypeRanks(level)` in `apply_archetypes.ts`.
- **`*Modifiers(creature, rank)` functions:** referenced by `archetype_registry.ts` (`65` entries / `66` `applyModifiers:` matches incl. interface declaration `:28`) and all `11` `stock_characters/*.ts` files (`33` call sites).
- **Parity oracle suites:** `martial_parity.test.ts`, `caster_parity.test.ts`, `species_parity.test.ts`, `build_parity.ts` (`diffCompiledVsLegacyBuild`), and legacy `sheetSnapshot` checks in `starter_builds.test.ts` / `creature_to_build_spec.test.ts`.

---

## 5. Call-Site & Caller Audit (`useCompiler` / `loadBuildSpec`)

- **Runtime callers of `loadBuildSpec`:** `simulate_fight.ts:56` (updated in `5h-a`).
- **Tests passing explicit `useCompiler`:** `martial_parity.test.ts`, `caster_parity.test.ts`, `species_parity.test.ts`, `build_parity.ts`, `materials_augments.test.ts`, `martial_sim_smoke.test.ts`, `build_loader.test.ts` (`describe('loadBuildSpec with useCompiler: true')`).
- **Tests relying on default `useCompiler`:** `build_loader.test.ts` (`describe('loadBuildSpec')`), `static_passives.test.ts` (delta assertions), `starter_builds.test.ts:115` (`strict: true` — updated in `5h-a`), `creature_to_build_spec.test.ts:56` (`strict: true` — updated in `5h-a`).
- **Tests calling `compileBuildUnits` directly:** `corpus.test.ts:204`, `augment.test.ts:421,438`, `feat_passive_lower.test.ts:380,409,445` (all stay strict fail-closed by default).

---

## 6. Dry-Run Edge-Case Checklist

1. `compileBuildUnits` with `actionMode` omitted or `'strict'` throws `StrictCompileError` on `spell:amnesiac charm` and any `unsupported_engine_gap` spell.
2. `compileBuildUnits` with `actionMode: 'fallback'` records non-complete active abilities in `actionFallbacks`, keeps archetype/feat/material/augment units strict, and omits `actionFallbacks` when empty.
3. `loadBuildSpec` matches `ActionFallbackIR.name` against pre-merge `snapshot.actions` (lowercased trimmed) so `parseAttackEffect`-handled spells emit `COMPILER_ACTION_FALLBACK` and `null`-parsed abilities emit `COMPILER_ACTION_DROPPED`.
4. `loadBuildSpec(..., { strict: true })` throws when `COMPILER_ACTION_FALLBACK` or `COMPILER_ACTION_DROPPED` warnings are present.
5. Escape-hatch abilities (`maneuver:two-weapon rend`, `spell:delayed fireball`) count in `compiledActions` and `escapeHatchUnitKeys` only (never double-counted in `fallbackActions` or `droppedActions`).
6. `simulate_fight.ts --team1 <stock>` omits `includeSheetSnapshot`, runs compiled, prints `Compiler: ...`, and does not trigger spurious legacy `PARITY_MISMATCH` warnings.
7. `simulate_fight.ts --team1 <monster>` uses `buildSnapshotForCreature(cloneMonster(name))` cleanly even without `--legacy`.
8. `simulate_fight.ts --team1 <stock> --team2 <stock> --legacy` preserves the original `new CombatScenario([...])` path.

---

## 7. Open Questions & Future Stage `5h-b` Notes

- None blocking `5h-a`. All `5` scope/policy decisions were resolved via quiz (`2026-12-28`).
- Stage `5h-b` begins only once the `53` deferred archetype/feat embedded blocks are lowered through `compiled.actions` and the team decides which of the `340` `unsupported_engine_gap` abilities (starting with `MISSING_HOOK_MODIFIER_RULE: 79`, `MISSING_HOOK_ZONE_BARRIER: 76`, `MISSING_HOOK_MOVEMENT_MODE: 35+2`) warrant engine hooks vs permanent exclusion.

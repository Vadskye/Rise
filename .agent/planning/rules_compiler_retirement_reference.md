# Stage `5h-b` Legacy Retirement — Reference Ledger

- **Status:** Completed (Stage `5h-b` — full `verify` + 6 negative `rg` gates green; `2016/2046` `98.5%` combat-relevant complete, `0` escape hatches)
- **Scope:** Retire `parse_attack_effect.ts`, `parse_archetype_active_ability.ts`, `applyArchetypeActiveAbilities()`, all `65` `*Modifiers()` functions, `ArchetypeRegistryEntry.applyModifiers`, and `useCompiler: false` / `--legacy` flags.
- **Out of Scope:** Remaining `25` `feat_feature` `UNPARSED_CLAUSE` items (`312/337` complete), `5` `cantrip` `gap` items (`6/11` complete), and Phase `6b` full balance matrix.

---

## 1. Grounded Baseline on `HEAD` (`cf0681493`)

### Verification Gate Snapshot

- `eol`: PASS (`568` files LF)
- `feats-lock`: **FAIL** — `Feats.tex checksum mismatch (lock 4e5e899e7f5c != current 1cb92d09421b)` (run `npm.cmd run extract:feats`)
- `typecheck`: PASS (`0` errors on `tsconfig.json` & `tsconfig.test.json`)
- `lint`: **FAIL** — `src/builds/build_loader.test.ts:18:10: 'StrictCompileError' is defined but never used.`

### Live 6-Corpus Coverage (`npm.cmd run audit:rules -- --coverage`)

| Corpus | Total | Combat | Complete | Combat % | Gap / Unsup | Excluded | Hatch |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `archetype` | 456 | 456 | 456 | 100.0% | 0 | 0 | 0 |
| `augment` | 70 | 59 | 59 | 100.0% | 0 | 11 | 0 |
| `feat_feature` | 428 | 337 | 312 | 92.6% | 25 `unsup` | 91 | 0 |
| `maneuver` | 302 | 302 | 302 | 100.0% | 0 | 0 | 0 |
| `cantrip` | 21 | 11 | 6 | 54.5% | 5 `gap` | 10 | 0 |
| `spell` | 957 | 866 | 866 | 100.0% | 0 | 91 | 0 |
| `ritual` | 169 | 0 | 0 | 0.0% | 0 | 169 | 0 |
| `material` | 15 | 15 | 15 | 100.0% | 0 | 0 | 0 |
| **TOTAL** | **2418** | **2046** | **2016** | **98.5%** | **25 `unsup`, 5 `gap`** | **372** | **0** |

---

## 2. Legacy Symbol & Caller Inventory (`HEAD` `cf0681493`)

| Legacy Symbol / File | LOC | Runtime Callers | Test Callers |
| :--- | ---: | :--- | :--- |
| `parseAttackEffect` (`src/combat/parse_attack_effect.ts`) | 490L | `src/combat/ability_adapter.ts:383`, `src/scripts/debug_stock_combat.ts:39` | `ability_adapter.test.ts:206` (comment), `parse_attack_effect.test.ts`, `parse_cooldown_repro.test.ts`, `parse_archetype_active_ability.test.ts` |
| `parseArchetypeActiveAbility` (`src/combat/parse_archetype_active_ability.ts`) | 95L | `src/classes/archetypes/apply_archetypes.ts:23`, `src/builds/creature_to_build_spec.ts:83` | `parse_archetype_active_ability.test.ts` |
| `applyArchetypeActiveAbilities` (`src/classes/archetypes/apply_archetypes.ts`) | 29L (whole file) | `src/builds/build_loader.ts:338`, `55` calls across `11` class files in `src/classes/archetypes/` | — |
| `*Modifiers()` (`65` exported functions in `src/classes/archetypes/*.ts`) | — | `src/builds/archetype_registry.ts` (`65` entries via `applyModifiers`, invoked at `src/builds/build_loader.ts:331`), `33` calls across all `11` `src/character_sheet/stock_characters/*.ts` | — |
| `useCompiler` / `--legacy` / `--no-compiler` | — | `build_loader.ts`, `build_parity.ts`, `simulate_fight.ts`, `run_benchmark_combats.ts`, `balance_diagnostics.ts`, `explain_character.ts` (`--no-compiler` / `cli.compiler` at `L790,810`) | `build_loader.test.ts`, `martial_parity.test.ts`, `caster_parity.test.ts`, `species_parity.test.ts`, `creature_to_build_spec.test.ts`, `outlier_builds.test.ts`, `materials_augments.test.ts`, `martial_sim_smoke.test.ts`, `simulate_fight.test.ts`, `balance_diagnostics.test.ts`, `profile_benchmark_combats.test.ts`, `explain_character.test.ts` |

**Preserved export:** `getArchetypeRanks(level)` in `src/classes/archetypes/apply_archetypes.ts` stays untouched (still used by `creature_to_build_spec.ts`, `stock_characters/*.ts`, and `apply_archetypes.test.ts`).

---

## 3. Replacement Equivalence Matrix

| Legacy Mechanism | Replacement | Behavioral / Edge-Case Diff | Safety Gate |
| :--- | :--- | :--- | :--- |
| `parseAttackEffect` regex parser | Compiler-backed parsing in `ability_adapter.ts` + minimal structured-monster field read | Eliminates dropped non-attack buffs and silent `null` returns; preserves monster `ActiveAbility` adaptation without prose regex | `ability_adapter.test.ts`, `stock_monsters.test.ts`, `debug_stock_combat.ts` CLI smoke |
| `parseArchetypeActiveAbility` | Compiler front-end (`extractArchetypeFeatureUnits`) | Reads canonical RankAbility text without fragile regex | `creature_to_build_spec.test.ts` |
| `applyArchetypeActiveAbilities` + `build_loader.ts` `!useCompiler` | Compiled `compileBuildUnits` unconditional path | `build_loader.ts` previously called `creature.resetActiveAbilities()` immediately after `applyModifiers()`; compiled path handles active abilities directly | `build_loader.test.ts`, parity tests |
| `stock_characters/*.ts` `33` `*Modifiers()` calls | Compiled archetype static passives + explicit maneuver/spell grant lists | Previously bundled static stats, `applyArchetypeActiveAbilities()`, and `addManeuver()`/`addSpell()` side effects; explicit lists preserve exact granted abilities | `stock_character_parity.test.ts` golden snapshot |
| `--legacy` / `useCompiler: false` flags | Compiler-only pipeline (`actionMode: 'fallback'` retained for 25 out-of-scope feat abilities) | Removes dead fallback branch and dual-arm test overhead | Full `npm.cmd run verify` |

---

## 4. Key Architectural Decisions

1. **Delete `parse_attack_effect.ts` completely:** Monsters use structured fields inside `ability_adapter.ts` rather than keeping a separate regex parser file.
2. **Decouple all `11` `stock_characters/*.ts` files:** Migrating them to compiled passives + explicit grant lists allows deleting all `65` `*Modifiers()` functions cleanly in one pass.
3. **Retire legacy code ahead of the remaining `25` feat items & `5` cantrips:** All `archetype`, `augment`, `maneuver`, `spell`, and `material` corpora are `100.0%` combat complete with `0` escape hatches, so `actionMode: 'fallback'` stays on `compileBuildUnits` only for those tracked out-of-scope items.

---

## 5. Key File Line Counts (`HEAD` `cf0681493`)

| File | LOC |
| :--- | ---: |
| `src/builds/build_loader.ts` | 609L |
| `src/combat/ability_adapter.ts` | 550L |
| `src/combat/parse_attack_effect.ts` | 490L |
| `src/builds/build_parity.ts` | 430L |
| `src/builds/archetype_registry.ts` | 378L |
| `src/builds/creature_to_build_spec.ts` | 268L |
| `src/combat/parse_archetype_active_ability.ts` | 95L |
| `src/scripts/debug_stock_combat.ts` | 72L |
| `src/classes/archetypes/apply_archetypes.ts` | 29L |

---

## 6. Known Risks & Edge Cases

- **Active-ability side effects in `stock_characters`:** `*Modifiers()` directly calls `creature.addManeuver(...)` / `creature.addSpell(...)` (e.g., `barbarian.ts:662–666`, `cleric.ts:448–450`, `druid.ts:671–673`, `fighter.ts:608–618`, `monk.ts:621–631`, `paladin.ts:436–438`, `ranger.ts:639–649`, `rogue.ts:527`). All grants must be captured before deletion.
- **Known `.tex`-vs-`*Modifiers()` drift:** Spot-checks from earlier stages noted minor omissions/approximations in legacy `*Modifiers()` (e.g., `battleforgedResilienceModifiers` omitting Con 4/7 durability, `battleragerModifiers` assuming Rage active). Canonical `.tex` wins.
- **Monster ability adaptation:** Some monster abilities carry structured `.attack` without full prose; minimal structured field extraction in `ability_adapter.ts` preserves monster simulation fidelity.

---

## 7. Verification Record

_(Populated at plan completion with commit SHA, `npm.cmd run verify` result, negative `rg` gate output, and final `audit:rules -- --coverage` totals.)_

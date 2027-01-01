# Reference Ledger: Monster Explicit Augments & Compiler Scaling Migration

- **Status:** Draft (revised for single-owner purity + shared augment parity + explicit `stock_monsters/` augments)
- **Plan Date:** 2027-01-01
- **Baseline `HEAD`:** `Rise` `2b0e47ac5` (clean working tree; baseline `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` PASS: 612 LF files, `feats-lock` 89/428/32, `typecheck` 0 errors, `lint` 0 errors/0 warnings).
- **Summary:** Replaces the implicit `defaultScaling = true` → `scaling: 'damage'` hack in `Creature.addManeuver()` with explicit compiled `Mighty Maneuver` `BuildAugmentEntry` records attached explicitly in `stock_monsters/*.ts` (with a legacy fallback in `Creature.addManeuver()` strictly for untouched auto-generated/older monsters), keeps `buildSnapshotForCreature` pure with a single-owner `applyCreatureAugmentsToSnapshot` helper, shares `getCreatureManeuverAugmentExtraDamage` with `resolve_monster_ability.ts` (covering both `resolvedDamage` and `replaceDamageText` prose), and preserves explicit `ability.scaling === 'damage'` support for future maneuvers and spells. Retain permanently even if the paired plan is deleted.

---

## 1. Canonical Domain / Spec Citations

| Topic / Rule | Canonical Source (`file:line`) | Current Code (`file:line`) | Status |
| --- | --- | --- | --- |
| `Mighty Maneuver` augment effect | `typescript/src/classes/archetypes/fighter.ts:243` (also `barbarian.ts:336`, `ranger.ts:529`, `votive.ts:63`) | `typescript/src/compiler/parser/augment_parser.ts:224` (`extra_damage_per_excess`, `perRank: 2`) | Match — `+2` flat extra damage per excess rank. |
| Excess-rank monster maneuver scaling | Legacy comment in `typescript/src/character_sheet/creature.ts:592-604` | `creature.ts:597-605` sets `scaling: 'damage'` on strike and `\damagerank` maneuvers | Intentional change — both strike and `\damagerank` monster maneuvers move to `Mighty Maneuver` (`+2` flat/excess instead of `+1d6`/excess on `\damagerank`). |
| Explicit `scaling: 'damage'` support | `typescript/src/core_mechanics/damage_calculation.ts:32-46`, `typescript/src/combat/ability_adapter.ts:263,575,702` | Checks `ability.scaling === 'damage'` | **Kept intentionally** — spells use it today and future maneuvers will add explicit `scaling: 'damage'`. |

## 2. Grounded Codebase Snapshot (`HEAD` `2b0e47ac5`)

| File | Lines / Bytes | Key Symbols / Verified Behavior |
| --- | ---: | --- |
| `typescript/src/character_sheet/creature.ts` | 1,947 / 56,615 B | `AddManeuverOptions` (L245–248), `augments` field + `getAugments()`/`setAugments()` (L292, L317–323), `addManeuver()` (L579–617), `'Elite Cleanse'` call (L1119). |
| `typescript/src/builds/material_augment_adapter.ts` | 560 / 18,405 B | `extractAugmentUnits(spec)` (L89), `findMatchingAugmentIr` (L385), `getArchetypeRank` (L403), `applyCompiledAugmentsToSnapshot(snapshot, spec, compiledAugments)` (L444). |
| `typescript/src/combat/combat_scenario.ts` | 797 / 27,204 B | `buildSnapshotForCreature(creature, teamName, simHints?, compiledActions?)` (L71–138), caller at L322. |
| `typescript/src/combat/ability_adapter.ts` | 831 / 27,311 B | Reads `ability.scaling === 'damage'` at L263, L575, and L702 (`enrichCompiledAttackFromAbility`). Kept intact. |
| `typescript/src/builds/build_loader.ts` | 535 / 18,969 B | Calls `addManeuver(..., { defaultScaling: false })` at L293–295; `buildSnapshotForCreature(...)` at L411; `applyCompiledAugmentsToSnapshot(...)` at L465. |
| `typescript/src/builds/stock_character_grants.ts` | 164 / 5,227 B | Calls `creature.addManeuver(maneuver)` (L156) and `creature.setAugments(grants.augments)` (L162). |
| `typescript/src/latex/monsters/resolve_monster_ability.ts` | 697 / 23,911 B | `replaceDamageText` (L91), `computeResolvedDamage` (L155), `spliceAttackBlock` (L380), `resolveMonsterAbility` (L458). |
| `typescript/src/monsters/stock_monsters/{brute,leader,skirmisher,warrior}.ts` | 31–36 lines each | 19 total `addManeuver(` calls across brute (4), leader (5), skirmisher (4), warrior (6); sniper (0). |
| `typescript/src/monsters/individual_monsters/monsters_from_ui.ts` | 4,511 lines | Auto-generated (`// @ts-nocheck`); 96 `addManeuver(` calls. Untouched by this migration. |
| `typescript/src/monsters/individual_monsters/{animates,beasts}.ts` | — | 15 (`animates.ts`) + 2 (`beasts.ts`) `addManeuver(` calls. Untouched by this migration. |

### Verified `buildSnapshotForCreature` Non-Test Callers (`HEAD` `2b0e47ac5`)
- `typescript/src/builds/build_loader.ts:411` — PC build owner (applies augments at L465; no change needed).
- `typescript/src/combat/combat_scenario.ts:322` — team member snapshots (wrap with `applyCreatureAugmentsToSnapshot`).
- `typescript/src/combat/benchmark/encounters.ts:67` — monster snapshot (wrap with `applyCreatureAugmentsToSnapshot`).
- `typescript/src/scripts/simulate_fight.ts:120` — monster snapshot (wrap with `applyCreatureAugmentsToSnapshot`).
- `typescript/src/scripts/explain_character.ts:33` & `explain_character_formatters.ts:213` — wrap with `applyCreatureAugmentsToSnapshot`.
- Test callers: `stock_monsters.test.ts:162-163`, `build_loader.test.ts:956`, `combat_scenario.test.ts`.

### Pre-Tested Negative `rg` Baseline (`HEAD` `2b0e47ac5`)
- `rg -n "defaultScaling" typescript/src` → **7 matches** across 4 files:
  - `typescript/src/character_sheet/creature.ts` (L247, L587, L598)
  - `typescript/src/builds/build_loader.ts` (L294)
  - `typescript/src/combat/ability_adapter.test.ts` (L252, L258, L521)
- Expected post-migration count: **0 matches**.

## 3. Enforcement-Tier Decisions

| Concern / Invariant | Chosen Tier | Why This Tier |
| --- | --- | --- |
| No leftover `defaultScaling` option | `Type` + negative `rg` gate | Deleting the property from `AddManeuverOptions` makes TypeScript reject stale callers; `rg` catches comments/tests. |
| Fail-closed augment compilation | `Script / compiler` (`assertStrictCompileResult`) | Reuses the existing strict compiler boundary inside `compileAugmentsByName`. |
| No double-application on player builds | Structural purity (`buildSnapshotForCreature` never applies augments) | Eliminates the `applyCreatureAugments: false` opt-out footgun entirely; each caller has one explicit owner. |

## 4. Replacement Equivalence Matrix

| Old (`X`) | New (`Y`) | Behavioral Diff / Edge Cases | Verification Gate |
| --- | --- | --- | --- |
| `addManeuver` sets `scaling: 'damage'` on strike maneuvers | Explicit `{ augment: 'Mighty Maneuver' }` in `stock_monsters/*.ts` + legacy fallback in `Creature.addManeuver` for untouched monsters | Equivalent numeric result: `+2 * excessRank` flat extra damage, now emitted as `onAttackRoll` `{ kind: 'extra_damage', flat, source: 'augment' }` hook. | `combat_scenario.test.ts` + `ability_adapter.test.ts` |
| `addManeuver` sets `scaling: 'damage'` on `\damagerank` maneuvers | Explicit `{ augment: 'Mighty Maneuver' }` in `stock_monsters/*.ts` + legacy fallback in `Creature.addManeuver` for untouched monsters | **Intentional diff:** shifts from `+1d6` per excess rank (`calculateDamage`) to `+2` flat per excess rank (`Mighty Maneuver`). | `combat_scenario.test.ts` + `stock_monsters.test.ts` + `validate:monsters` |
| `stock_character_grants.ts:156` implicitly inherits `scaling: 'damage'` | `scaling` remains undefined; uses `grants.augments` | Removes accidental double-scaling risk when stock grants also call `setAugments(grants.augments)`. | `build_loader.test.ts` |
| `resolve_monster_ability.ts` relies on `ability.scaling = 'damage'` | Calls shared `getCreatureManeuverAugmentExtraDamage(monster, ability.name, ability.rank ?? 0)` and passes flat bonus to both `resolvedDamage` and `replaceDamageText` | Keeps LaTeX stat-block damage **and prose** matched with combat simulator totals. | `resolve_monster_ability.test.ts` |

## 5. Key Trade-Offs & Decisions

- **Keep explicit `ability.scaling === 'damage'`:** User plans to add explicit `scaling: 'damage'` to more maneuvers in the future; `ability_adapter.ts` (`L263`, `L575`, `L702`) and `damage_calculation.ts` (`L39`) are preserved.
- **Pure `buildSnapshotForCreature`:** Single-owner opt-in via `applyCreatureAugmentsToSnapshot` avoids needing an `applyCreatureAugments: false` opt-out flag in `build_loader.ts`.
- **Shared augment math in `resolve_monster_ability.ts`:** Both `resolvedDamage` and `replaceDamageText` consume `getCreatureManeuverAugmentExtraDamage` (zero duplicated augment lookup/delta code).
- **Explicit `stock_monsters/*.ts` + legacy fallback:** Makes the compiler augment contract explicit on hand-authored stock monsters without editing auto-generated `monsters_from_ui.ts` (96 calls).

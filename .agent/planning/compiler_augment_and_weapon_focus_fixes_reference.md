# Reference Ledger: Compiler Augment, Weapon Focus & Explainer Fixes

- **Status:** Completed (uncommitted working tree)
- **Plan Date:** 2026-12-30
- **Baseline `HEAD`:** `2eb90bb5e81ae03427007167723ce20d3a26b760` (dirty working tree with in-progress `loonette_build_accuracy` edits across `src/builds/`, `src/combat/`, `src/character_sheet/sheet_worker.ts`, `src/scripts/explain_character.ts`, `data/builds/custom/loonette.json`, and untracked `.agent/planning/loonette_build_accuracy*.md`, `src/builds/loonette_features.test.ts`, `src/builds/species_registry.ts`). Baseline `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` passed (`eol`: 547 files LF; `feats-lock`: 89 feats, 428 features, 32 embedded abilities; `typecheck`: 0 errors; `lint`: 0 errors, 0 warnings).
- **Summary:** Diagnosed and scoped fixes for three build/explainer discrepancies surfaced by `typescript/data/builds/custom/loonette.json`: (1) `Creature.addManeuver` injects implicit Mighty Maneuver `scaling: 'damage'` (`+2 * excessRank`) into player build maneuvers; (2) strike maneuvers in `CombatantSnapshot.actions` remain `weaponIndex: undefined`, causing `Weapon Focus` (`weapon_dice_increment`, `strike_accuracy`) to miss all 6 maneuvers even though both `talon` entries in `snapshot.weapons` receive it; (3) `Overpowering Maneuver` (`lower_strength_target`) and sibling target-gated conditions (`lower_dexterity_target`, `injured_target`) are missing from `DEFERRED_CONDITIONS` in `material_augment_adapter.ts`, and `explain_character.ts` reads pre-snapshot `Creature` rather than post-snapshot `snapshot.actions`. Retain permanently even if the paired plan is later deleted.

---

## 1. Canonical Domain / Spec Citations

| Topic / Rule | Canonical Source (`file:line`) | Current Code (`file:line`) | Status |
| --- | --- | --- | --- |
| Talon base stats | `comprehensive_codex/equipment/weapons.tex:380` (`Talon`: `+1`, `1d4`, `Light`) | `typescript/src/equipment/weapons.ts:435-441` (`accuracy: 1`, `damage_dice: 1d4`, `isNatural: true`) | Match |
| Prehensile Talons (pair) | `comprehensive_codex/UncommonSpecies.tex:363` (one talon on each foot) | `typescript/src/monsters/weapons.ts:34-40,102-119` (doubles count & accuracy for plural `'talons'`); `typescript/src/combat/ability_adapter.ts:33-39,144-169` (expands plural `'talons'` into two singular `'talon'` entries) | Intentional divergence (monster sheet vs. simulator dual-wield model) |
| Overpowering Maneuver | `typescript/src/classes/archetypes/barbarian.ts:346` (`+2 * excessRank` accuracy vs. lower Strength target) | `typescript/src/compiler/parser/augment_parser.ts:155-156,235-239`; `typescript/src/compiler/lower/augment_lower.ts:116-158` | Compiler matches; adapter lacked `lower_strength_target` in `DEFERRED_CONDITIONS` |
| Ground Slam `-1` accuracy | `typescript/src/abilities/combat_styles/brute_force.ts:85-97` | Compiled `accuracyModifier: -1` (`+8`); Roll20 snapshot row omits it (`attackAccuracy: 4`) | Compiler matches; Roll20 sheet discrepancy |
| Implicit Mighty Maneuver scaling | Maneuvers do not inherently scale by excess rank without an augment (`typescript/src/abilities/combat_styles/herald_of_war.ts:422`) | `typescript/src/character_sheet/creature.ts:553-569` adds `scaling = 'damage'` unconditionally for strike/`damagerank` maneuvers | Bug for player builds (intentional shorthand for monster LaTeX generation) |

---

## 2. Grounded Codebase Snapshot (`HEAD`)

| File | Lines | Key Symbols / Verified Behavior |
| --- | ---: | --- |
| `typescript/src/character_sheet/creature.ts` | 1,864 | `MonsterNonweaponAbilityOptions` (`L223-L228`); `addManeuver` (`L547-L579`) unconditionally sets `scaling = 'damage'` when `!baseManeuver.scaling`. |
| `typescript/src/builds/build_loader.ts` | 535 | `addManeuver` call (`L338`); `bindWeaponIndicesOnSnapshot` (`L433`); `mergeCompiledActions` (`L485`); `collectCompiledSnapshotPassives` (`L163-L182`, `L491-L496`); `applyCompiledAugmentsToSnapshot` (`L504-L506`, currently discards `metadata`). |
| `typescript/src/builds/compiler_adapter.ts` | 814 | `translatePassiveMod` (`L423-L458`) maps `requiresSubChoice: true` `weapon_dice_increment` and `strike_accuracy` strictly to `SnapshotPassiveMod[]`; `mergeCompiledActions` (`L724-L785`) preserves `existing.weaponIndex` when `compiled.weaponIndex === undefined`. |
| `typescript/src/builds/static_passives.ts` | 357 | `matchesWeaponAction` (`L129-L147`) checks `action.weaponIndex === weaponIndex` when both defined, else falls back to `action.name.toLowerCase().includes(targetWeapon.name.toLowerCase())`. |
| `typescript/src/builds/material_augment_adapter.ts` | 553 | `DEFERRED_CONDITIONS` (`L56-L60`) contains only `attacked_self_since_last_turn`, `not_attacked_since_start_of_last_turn`, `grounded_caster`; `bindWeaponIndicesOnSnapshot` (`L151-L194`) matches by weapon name substring only; `applyCompiledAugmentsToSnapshot` (`L488-L602`) applies non-deferred accuracy/damage hooks. |
| `typescript/src/builds/material_augment_validator.ts` | 399 | `L320-L328` requires every `abilities.augments[].targetAbility` to exist in `abilities.maneuvers` or `abilities.spells` (rejects `unmappedRaw`). |
| `typescript/src/combat/ability_adapter.ts` | 494 | `expandPluralWeapon` (`L89-L96`); `buildWeaponSnapshots` (`L144-L171`); `adaptActiveAbilityToActionSpec` (`L360-L470`) assigns `resolvedWeapon = findWeaponSnapshot(...) ?? weapons[0]` but never emits `weaponIndex`. |
| `typescript/src/scripts/explain_character.ts` | 660 | Calls `explainCreatureAttacks(creature)` (`L457`, imported from `explain_monster.ts`) for all invocations; `formatSnapshotWeapons` (`L528-546`, called at `L550`) prints `snapshot.weapons` but not `snapshot.actions`; `main()` guarded behind `require.main === module` (`L654`). |
| `typescript/src/scripts/explain_monster.ts` | 355 | `explainStrikeDamage` (`L222-L227`) computes `2 * excessRank` when `ability.scaling === 'damage'`. |
| `typescript/src/builds/build_spec_types.ts` | 289 | `BuildAugmentEntry` (`L96-L101`), `LoadedBuild` (`L283-L289`). |
| `typescript/data/builds/custom/loonette.json` | 527 | `abilities.maneuvers: []`, `abilities.augments` absent, 10 emoji-prefixed entries in `abilities.unmappedRaw` (`L80-91`); `feats[1]` (`L50-53`) = `{ name: "Weapon Focus", subChoice: "talon" }`. |

### Diagnostic Verification on Live `HEAD` (`loonette.json`, `in_combat`)

- `creature.explainProperty('weapon_dice_increment')`: `1 = +1 (archetype:Harpy:3:Sharp Talons:0)`.
- `compiled.passives`: `Weapon Focus:1:1` (`weapon_dice_increment`, `bonus: 1`, `requiresSubChoice: true`) and `Weapon Focus:6:0` (`strike_accuracy`, `bonus: 1`, `requiresSubChoice: true`).
- `snapshot.weapons`: two `talon` entries, each `{ accuracy: 2, damageDice: '1d8', powerMultiplier: 0.5 }`.
- `snapshot.actions` (all 6 strikes: `Aggravated Violence`, `Savage Rush`, `Ground Slam`, `Forceful Smash`, `Wild Swing`, `Cascading Crush`): each has `weaponIndex: undefined`, `weaponAccuracy: 1`, `damageDice: '1d6'` (missing `Weapon Focus`).
- `spec.abilities.augments`: `undefined`; `compiled.augments`: `[]`.
- `loonette.json` `Wild Swing` snapshot row anomaly: `attackAccuracy: 2`, while prose says `*(Overpowering: -4 accuracy vs creatures with @{strength} or more strength)*`.
- `loonette.json` `Sharp Talons` parity diff: `weapon_dice_increment: compiled=1 vs snapshot=0` because Roll20 modifier row `"Sharp Talons"` has `stats: []` even though snapshot weapon results bake in the increment (`2d4 → 2d6 → 2d8`).

---

## 3. Enforcement-Tier Decisions

| Concern / Invariant | Chosen Tier | Why This Tier |
| --- | --- | --- |
| No implicit Mighty Maneuver scaling on builds | `Type/Script/verify` (unit test in `ability_adapter.test.ts` + `loonette_features.test.ts`) | Opt-out flag on `Creature.addManeuver` with explicit unit assertions prevents regressions without altering monster code paths. |
| Single `Weapon Focus` application per strike on plural weapons | `Type/Script/verify` (unit test in `static_passives.test.ts` + `loonette_features.test.ts`) | Binding `weaponIndex` in `ability_adapter.ts` relies on existing strict `action.weaponIndex === weaponIndex` check in `static_passives.ts`. |
| Target-gated augments deferred rather than unconditionally applied | `Type/Script/verify` (unit test in `materials_augments.test.ts` + `loonette_features.test.ts`) | Closed `DEFERRED_CONDITIONS` set in `material_augment_adapter.ts` verified directly against `AugmentCondition` variants. |

---

## 4. Replacement Equivalence Matrix

| Old (`X`) | New (`Y`) | Behavioral Diff / Edge Cases | Golden Snapshot / Parity Gate |
| --- | --- | --- | --- |
| `explainCreatureAttacks(creature)` for build runs in `explain_character.ts` (`L457`) | Exported `formatSnapshotActions(snapshot, augmentMetadata): string[]` when `options.buildContext?.snapshot` is present | Reuses `computeTotalAccuracy` & `floorAwayFromZero` (`combat_math.ts`), shows post-snapshot `Weapon Focus`, `mundaneNonProjectileAccuracy`, resolved power bonus (`isMagical`/`useHigherPower`), compiled action merges, `extraDamageFlat` without implicit scaling, and deferred augments; `formatSnapshotWeapons` (`L528-546`) stays as compact weapon baseline; monster invocations still use `explainCreatureAttacks(creature)`. | `explain_character.test.ts` + `explain_character -- -b .\data\builds\custom\loonette.json --combat-state=in_combat` |

---

## 5. Helper-Body & Cross-Ref Spot-Checks

- `Creature.addManeuver` (`creature.ts:547-579`): `defaultScaling` defaults to `true` so `elite` / `stock_characters` / monster callers (`creature.ts:1060`, `stock_characters/fighters.ts:43`, `parse_attack_effect.test.ts:202,213`) remain unaffected.
- `build_loader.ts:331` (`Elite Cleanse`): keeps default behavior; only `spec.abilities.maneuvers` (`build_loader.ts:338`) opts out.
- `applyArchetypeActiveAbilities` (`classes/archetypes/apply_archetypes.ts:1-29`): calls `creature.addActiveAbility(parsed)` directly (not `addManeuver`), so `Aggravated Violence` and `Savage Rush` are unaffected by `addManeuver` default scaling.
- `build_normalizer.ts:170-217`: preserves `abilities.augments` on `nextAbilities` and resolves `unmappedRaw` entries into `abilities.maneuvers` without failing when `abilities.maneuvers` is already populated.
- `compiler/lower/ir.ts:232-239`: closed `AugmentCondition` union has 7 variants:
  - Previously deferred (3): `attacked_self_since_last_turn`, `not_attacked_since_start_of_last_turn`, `grounded_caster`.
  - Newly deferred (3): `lower_strength_target`, `lower_dexterity_target`, `injured_target`.
  - Kept active at base 1× bonus (1): `lower_rank_target` (`Superior Maneuver` has `conditionDoublesBonus: true`, so its base `+1` acc / `+1` extra dmg per excess rank applies unconditionally).
- Existing test assertions checked:
  - `typescript/src/builds/static_passives.test.ts:211-265`: dual-wield identical-weapon test assigns explicit `weaponIndex: 0` / `weaponIndex: 1`, untouched by `ability_adapter.ts` fallback binding.
  - `typescript/src/builds/loonette_features.test.ts:317-321`: asserts `baseTalons` length `2`, `damageDice: '1d8'`, `accuracy: 2`, `strikeAccuracyBonus: 0` — preserved.
  - `typescript/src/compiler/augment.test.ts:180-215`: tests pure `resolveManeuverAugmentDelta` (including `Superior Maneuver`) — unaffected by `DEFERRED_CONDITIONS` in `material_augment_adapter.ts`.
- `ability.scaling === 'damage'` call sites (`rg` across `typescript/src/`): `latex/monsters/player_abilities.ts:715,868`, `combat/ability_adapter.ts:274`, `scripts/explain_monster.ts:222`.

---

## 6. Prior-Art / Cross-Repo Pitfalls

- **Double-application trap on plural weapons:** Relaxing `matchesWeaponAction` in `static_passives.ts` to match `weaponIndex === undefined` strikes would cause `Weapon Focus (talons)` (which emits one mod for `weaponIndex: 0` and one for `weaponIndex: 1`) to double-apply (`+2` accuracy, `+2` dice increment → `1d10`) onto every strike maneuver. Binding `weaponIndex: weapons.indexOf(resolvedWeapon)` in `ability_adapter.ts` prevents this completely.
- **Type-import cycle:** Importing `AugmentRuntimeMetadata` from `material_augment_adapter.ts` into `build_spec_types.ts` would invert the dependency direction; defining it in `build_spec_types.ts` and re-exporting from `material_augment_adapter.ts` keeps the graph acyclic.

---

## 7. Key Trade-Offs, Rejected Alternatives & Multi-Part Headroom

- **Decisions:**
  - Opt-out `defaultScaling: false` on `build_loader.ts` over deleting scaling globally (preserves monster LaTeX generation and `stock_characters` expectations).
  - Keep `CombatantSnapshot.weapons` expanded as two singular `'talon'` entries (`1d8`, `+2` each) and bind `weaponIndex` onto strike actions over collapsing plural `'talons'` everywhere (avoids breaking dual-wielding and `loonette_features.test.ts`).
  - Defer `lower_strength_target`, `lower_dexterity_target`, and `injured_target` as metadata over implementing runtime conditional evaluation in `combat_context.ts` (minimal scope, eliminates unconditional `+4` leaks; future combat-sim slice can evaluate `conditionKind`).
  - Promote all 5 mapped maneuvers to `abilities.maneuvers` and augment all 3 Overpowering maneuvers (`Ground Slam`, `Forceful Smash`, `Wild Swing`) in `loonette.json` over relaxing `material_augment_validator.ts` to accept `unmappedRaw`.
- **Cross-Doc Sync:** Separate from `.agent/planning/loonette_build_accuracy.md` (no overlapping contract edits); `loonette_build_accuracy.md` remains untouched.
- **LOC Headroom:** Minimal deltas only (`creature.ts` +~6 lines, `build_loader.ts` +~6 lines, `ability_adapter.ts` +~3 lines, `material_augment_adapter.ts` +~6 lines, `build_spec_types.ts` +~12 lines, `explain_character.ts` +~60 lines).

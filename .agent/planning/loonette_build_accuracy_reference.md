# Reference Ledger: Loonette Build Accuracy & Combat-State Plan

- **Status:** Completed (uncommitted on `2eb90bb5e`)
- **Plan Date:** 2026-12-30
- **Baseline `HEAD`:** `Rise` `2eb90bb5e`; dirty working tree: `bin/rtransfer.ps1`, `typescript/data/builds/custom/loonette.json`, `typescript/src/builds/build_loader.test.ts`, `typescript/src/builds/build_spec_types.ts`, `typescript/src/character_sheet/build_exporter.test.ts`, `typescript/src/character_sheet/sheet_worker.ts`, `typescript/src/combat/combat_scenario.ts`, `typescript/src/monsters/equipment.ts`, `typescript/src/scripts/balance_diagnostics.test.ts`, `typescript/src/scripts/balance_diagnostics.ts`, `typescript/src/scripts/run_benchmark_combats.ts`.
- **Summary:** Diagnoses every parity mismatch between compiled Loonette (`typescript/data/builds/custom/loonette.json`, Level 10 Harpy) and her real Roll20 sheet snapshot, establishes the `baseline` vs `in_combat` stat split with scoped `Rage` accuracy, adds species rules (`harpy`: `+1 Dex`, `-1 Int`, `usesBarding`, `Winged Agility`/`Winged Agility+`), wires `Ascetic`'s `Sanctified Garb` + attunements via the Roll20 exporter, and fixes `Weapon Focus` single-weapon visibility. Retain permanently even if the paired plan is deleted.

---

## 1. Canonical Domain / Spec Citations

| Topic / Rule | Canonical Source (`file:line`) | Current Code (`file:line`) | Status |
| --- | --- | --- | --- |
| Harpy species (`-1 Int, +1 Dex`, `Winged Agility` +2 Armor, barding) | `comprehensive_codex/UncommonSpecies.tex:353-368` | No species registry; `harpy.ts:128` empty `harpyModifiers()` | Missing (new `species_registry.ts`) |
| `Winged Agility+` (Rank 3: Armor +3, Poise +8) | `typescript/src/classes/archetypes/harpy.ts:59-64` | Compiled as `rank_upgrade` no-op (`compiler_adapter.ts:427`) | Missing |
| Barding (`-1` Armor defense bonus on body armor) | `comprehensive_codex/equipment/armor.tex:45-52` | Not modeled in `creature.ts` or `build_loader.ts` | Missing |
| `Sanctified Garb` (`+2` Armor, `+1` durability, treated as body armor; `+2` durability per attunement; L12 `+3` Armor; L18 `+3`/attunement) | `comprehensive_codex/feats/general_feats.tex:22-35` | `sanctified garb` only in `BODY_ARMORS` (`monsters/equipment.ts:23`), absent from `bodyArmorToKind` (`creature.ts:254-267`) and `compiler_adapter.ts` | Missing |
| `Weapon Focus` (`+1 weapon_dice_increment`, L6+ `+1 strike_accuracy` with focused weapon) | `comprehensive_codex/feats/combat_feats.tex:464-472` | Compiled with `requiresSubChoice: true`; dropped when `feat.subChoice` omitted (`compiler_adapter.ts:368-396`) | Partial (dropped without `subChoice` + hidden by `explain_character` reading `Creature`) |
| `Rage` (`+2` accuracy with mundane non-projectile abilities, `-2` Armor, `-2` Reflex, `Steeled`, `Enraged`) | `typescript/src/classes/archetypes/barbarian.ts:106-123` | `parse_archetype_active_ability.test.ts:63` ignores sustainability blocks; `martial_parity_drift.ts:34` documents legacy always-on drift | Missing in compiled path (now `combatState: 'in_combat'`) |
| Dexterity to Armor defense (full Dex in light/no armor; half Dex in medium/heavy armor) | `comprehensive_codex/equipment/armor.tex:73-77`, `comprehensive_codex/characters/combat_statistics.tex:31` | `sheet_worker.ts:1150-1166` | Match — NOT halved for Loonette (`+1` vs `+2` was missing Harpy `+1 Dex`!) |
| `Talon` base weapon (`1d4`, acc `+1`, plural `talons` -> `2d4`, acc `+2`) | `typescript/src/equipment/weapons.ts:435-441`, `typescript/src/monsters/weapons.ts:93-116` | `getWeaponDamageDice('talons', 1)` -> `2d6`; `getWeaponDamageDice('talons', 2)` -> `2d8` | Match |
| `Luring Song` rank scaling (`+1` accuracy per rank beyond 1) | `typescript/src/classes/archetypes/harpy.ts:30-31` | Roll20 snapshot `row acc +2`, `calculatedAccuracy: +11` (wrongly included Rage `+2` despite player note `"Remember this doesn't benefit from rage."`) | Snapshot bug |
| `Ascetic` prerequisite (`Willpower 1`) | `comprehensive_codex/feats/general_feats.tex:4` | Loonette has `Willpower 0`; `FEAT_PREREQUISITE_UNPARSED` warning emitted | Pre-existing character/validation gap (non-goal) |

## 2. Grounded Codebase Snapshot (`HEAD`)

| File | Lines | Key Symbols / Verified Behavior |
| --- | ---: | --- |
| `typescript/src/scripts/explain_character.ts` | 570 (post-edit) | Upgraded in this session: shows Durability/Resources, Snapshot Modifiers, Snapshot Abilities, side-by-side parity explanations, deduplicated diagnostics, dropped `subChoice` passives. Verified `eol`, `typecheck`, `lint` green. |
| `typescript/src/builds/build_loader.ts` | 441 | `withBuiltCreature` (lines 160–292), `loadBuildSpec` (lines 297–421), `resolveFeatSubChoice` (lines 63–74). Calls `sheet.triggerRecalculation()` pre/post compiled passives. |
| `typescript/src/builds/compiler_adapter.ts` | 805 | `translatePassiveMod` (lines 297–436), `resolveArmorExpertiseDelta` (154–183), `resolveMageArmorDelta` (190–205). Ignores `rank_upgrade` (line 427). |
| `typescript/src/builds/build_spec_types.ts` | 282 | `CharacterBuildSpec`, `BuildEquipment.attunements`, `SheetSnapshot` (locally edited with `calculations`, `abilityRows`). |
| `typescript/src/builds/build_normalizer.ts` | 228 | `normalizeBuildSpec` strips emojis and resolves `rawArchetypes`, `feats`, `equipment`, `abilities.unmappedRaw`. **Pre-existing Prettier drift.** |
| `typescript/src/builds/archetype_registry.ts` | 378 | `resolveArchetypeKey` (lines 343–378) has no `'Rage'` alias (user chose to fix `loonette.json` directly). |
| `typescript/src/builds/static_passives.ts` | 383 | `applySnapshotPassives` applies `weapon_dice_increment` and `strike_accuracy` to `CombatantSnapshot` weapons/actions (lines 208–272). |
| `typescript/src/character_sheet/sheet_worker.ts` | 4052 | `handleArmorDefense` (lines 1135–1197), `harpy` class table (lines 282–293), `clicked:export_build` (lines 3593–4052). |
| `typescript/src/combat/combat_types.ts` | 565 | `CombatantSnapshot` (lines 72–100) has `baseAccuracy`, `brawlingAccuracy`, `strikeAccuracyBonus`. |
| `typescript/src/combat/combat_context.ts` | — | Line 299 reads `attackerSnapshot.brawlingAccuracy` / `baseAccuracy` and line 302 reads `strikeAccuracyBonus`. |
| `typescript/src/combat/action_economy.ts` | — | Line 849 reads `attackerSnapshot.brawlingAccuracy` / `baseAccuracy` and line 855 reads `strikeAccuracyBonus`. |
| `typescript/src/builds/species_parity.test.ts` | 194 | Sets `identity.baseClass: 'fighter'` with **no** `identity.species`, so keying species rules on `identity.species` avoids affecting all 70 parity cases. |

## 3. Enforcement-Tier Decisions

| Concern / Invariant | Chosen Tier | Why This Tier |
| --- | --- | --- |
| `loadBuildSpec()` ignores `sheetSnapshot.modifiers` | Test (`build_loader.test.ts:61`) | Prevents snapshot state from leaking back into build math |
| `equipment.attunements` exported from Roll20 | Exporter (`sheet_worker.ts`) + `build_exporter.test.ts` | Keeps JSON source-of-truth clean without coupling `normalizeBuildSpec` to snapshot rows |
| `baseline` vs `in_combat` stat split | Type (`BuildCombatState`) + unit/integration tests | Explicit opt-in avoids silently breaking existing parity suites |
| Scoped `Rage` accuracy (`!isMagical && !isProjectile`) | Type (`CombatantSnapshot.mundaneNonProjectileAccuracy`) + unit tests | Prevents magical attacks (`Luring Song`) and projectile strikes from wrongly gaining `+2` |

## 4. Replacement Equivalence Matrix

N/A — purely additive (`species_registry.ts`, `combatState`, `mundaneNonProjectileAccuracy`, Roll20 `equipment.attunements` export); no existing mechanism deleted.

## 5. Helper-Body & Cross-Ref Spot-Checks

- `build_loader.test.ts:61` (`ignores sheetSnapshot.modifiers and only flags PARITY_MISMATCH on derivedStats`): verified it asserts fake permanent/attuned modifiers do **not** change `baseAccuracy`, `mundanePower`, `maxHp`, or `defenses`.
- `creature.ts:442` (`setEquippedArmorEffects`): silently skips unknown `bodyArmor` names when `bodyArmorToKind()` returns `undefined` (no error thrown for `'sanctified garb'`).
- `sheet_worker.ts:3917-4052` (`clicked:export_build`): reads `idsBySection.attunedmodifiers` for `sheetSnapshot.modifiers`, does **not** currently emit `equipment.attunements`.
- `explain_character.ts` (`explainBuildFile`): previously only called `explainCreatureAttacks(creature)`, hiding `CombatantSnapshot`-level passives like `Weapon Focus`.
- `loonette.json` exact residual diffs expected **after** all steps (none are simulator bugs):
  - `vital_rolls`: compiled `0` vs snapshot `-2` (`2x vital wound count` on Roll20)
  - `weapon_dice_increment`: compiled `1` (plus `+1` on snapshot weapon from `Weapon Focus`) vs snapshot `0` (player baked `+2` into Talons row -> `2d8`)
  - `Ground Slam` / `Forceful Smash` / `Wild Swing` manual Roll20 `row acc +4 / +4 / +2` (not in maneuver definitions)
  - `Luring Song`: compiled `+9` (`7 + 2 rank`) vs snapshot `+11` (Roll20 mistakenly added Rage `+2`)
  - Maneuver flat damage: compiled `+11` (R1) / `+7` (R3) with excess-rank scaling vs Roll20 snapshot `+5` (Roll20 omits excess-rank scaling)
  - `Soaring Flight` (`comprehensive_codex/combat/movement.tex:275`): movement sustainability rule, not a maneuver/spell.

## 6. Prior-Art / Cross-Repo Pitfalls

- `martial_parity_drift.ts:34`: legacy `battleragerModifiers` permanently bakes in Rage (`+2 accuracy_with_strikes, -2 armor_defense, -2 reflex`). Do **not** restore always-on Rage in baseline compiled builds — keep it gated behind `combatState: 'in_combat'` so `martial_parity.test.ts` stays green.
- `build_loader.ts:160`: `withBuiltCreature` is shared by `loadBuildSpec`, `diffCompiledVsLegacyBuild`, `species_parity.test.ts`, and `explain_character.ts`; defaulting `combatState` to `'baseline'` preserves all parity tests automatically.
- `combat_context.ts:299` & `action_economy.ts:849`: both consume `baseAccuracy` / `brawlingAccuracy` separately — updating only one would silently diverge AI action scoring from actual attack resolution!

## 7. Key Trade-Offs, Rejected Alternatives & Multi-Part Headroom

- **Decisions (from user quiz):**
  - *Species registry over post-species `baseAttributes`:* keeps exported Roll20 pre-species creation attributes truthful and models species traits (`Winged Agility`, `usesBarding`) canonically.
  - *Manual fix in `loonette.json` over `'Rage'` archetype alias:* avoids accumulating undocumented shorthand aliases in `archetype_registry.ts`.
  - *`combatState: 'baseline' | 'in_combat'` + scoped `mundaneNonProjectileAccuracy`:* cleanly models temporary combat buffs (`Rage`) without leaking them into baseline stats or magical abilities (`Luring Song`).
  - *Species-owned `usesBarding` over equipment flag:* matches Rise rules (barding penalty applies to all body armor worn by harpies, regardless of item name).
  - *Roll20 exporter emits `equipment.attunements` over deriving from `sheetSnapshot.modifiers` in `normalizeBuildSpec`:* cleaner long-term separation; `sheetSnapshot.modifiers` remains parity-only.
  - *Single-weapon `Weapon Focus` inference + explicit `subChoice: "talons"` in `loonette.json` + snapshot weapon section in `explain_character.ts`.*
- **Headroom:** All touched files remain well under monolith limits except `sheet_worker.ts` (4052 LOC; only ~15-line targeted edit inside `clicked:export_build`).

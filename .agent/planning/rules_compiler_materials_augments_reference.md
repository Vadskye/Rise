# Stage 5d Reference: Weapon Special Materials & Archetype Augments

- **Status:** Completed (working tree, pending commit; baseline `HEAD` `10a342057`, `2026-12-27`)
- **Parent Roadmap:** [rules_compiler_plan.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_plan.md) (Stage `5d`)
- **Baseline Gates:** `eol` (443 LF files), `feats-lock` (89 feats / 428 features / 32 embedded, `sha256=f68c42d9a830`), `typecheck` (0 errors), `lint` (0 errors, 0 warnings)

---

## 1. Exhaustive Weapon Special Materials Inventory (`15/15`)

Source: `comprehensive_codex/Equipment.tex` L718–815.

| Canonical Name     | Raw `\parhead` Title  | Rank (Cost)     | Key Mechanical Effect                                                                          | Inheritance / Notes                                                        |
| ------------------ | --------------------- | --------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Adamantine         | `Adamantine`          | 5 (2,500 gp)    | `+2` extra damage; `2x` vs non-adamantine objects; not lightweight (Heavy min STR 2)           | Table says `"extra weight"`; prose says `"not \glossterm{lightweight}"`.   |
| Pure Adamantine    | `Adamantine, Pure`    | 8 (312,500 gp)  | `+1d8` extra damage; `2x` vs non-pure-adamantine objects; not lightweight (Heavy min STR 2)    | Same table-vs-prose wording note as Adamantine.                            |
| Cold Iron          | `Cold Iron`           | 2 (20 gp)       | Vulnerability tag (`cold iron`)                                                                | Contains `% TODO: who else is vulnerable to cold iron and why?`            |
| Diamondsteel       | `Diamondsteel`        | 3 (100 gp)      | `+1` crit accuracy with strikes                                                                | Feeds `WeaponSnapshot.critAccuracyBonus` (`Miss → Crit → Hit`).            |
| Pure Diamondsteel  | `Diamondsteel, Pure`  | 5 (2,500 gp)    | `+2` crit accuracy with strikes                                                                | Feeds `WeaponSnapshot.critAccuracyBonus`.                                  |
| Dragonfang         | `Dragonfang`          | 3 (100 gp)      | Adds dragon's element tag from `\tref{Dragon Types}`                                           | Requires `dragonType` matching one of 12 `Dragon Types` rows.              |
| Ancient Dragonfang | `Dragonfang, Ancient` | 6 (12,500 gp)   | `+2` extra damage; dragon element tag; embedded `Dragonfang Breath` (`cannotDualStrike: true`) | Line → `arealarge` 10 ft wide; Cone → `areamed`; magical if dragon magical |
| Mithral            | `Mithral`             | 4 (500 gp)      | Non-Heavy → gains `Light`; Heavy → loses `Heavy`, gains `Versatile Grip`                       | Tag flip only.                                                             |
| Pure Mithral       | `Mithral, Pure`       | 7 (12,500 gp)   | `+1` accuracy + Mithral tag flips                                                              | Repeats Mithral tag-flip rule verbatim (`inheritsFrom: 'mithral'` inferred). |
| Silver             | `Silver`              | 2 (20 gp)       | Vulnerability tag (`silver`)                                                                   | Informational until monster vulnerability matching uses it.                |
| Sanctified Silver  | `Sanctified Silver`   | 6 (12,500 gp)   | `+2` extra damage + vulnerability tag (`silver`)                                               | Prose: `"It is also silver"`.                                              |
| Starmetal          | `Starmetal`           | 3 (100 gp)      | `+2` extra damage, `-1` accuracy; not lightweight (Heavy min STR 2)                            | Table says `"extra weight"`; prose says `"not \glossterm{lightweight}"`.   |
| Pure Starmetal     | `Starmetal, Pure`     | 6 (12,500 gp)   | `+1d6` extra damage, `-1` accuracy; not lightweight (Heavy min STR 2)                          | Same table-vs-prose wording note as Starmetal.                             |
| Voidstone          | `Voidstone`           | 4 (500 gp)      | `+1d4` extra damage, `Earth` tag, loses `Light`, Heavy/Proj `-1` acc else gains `Heavy`, STR 2/5 | Heavyweight: normal min STR 2, Heavy min STR 5.                           |
| Pure Voidstone     | `Voidstone, Pure`     | 7 (12,500 gp)   | `+1d10` extra damage, `Earth` tag, heavyweight rules                                           | Prose: `"as voidstone"`.                                                   |

## 2. Exhaustive `Dragon Types` Inventory (`12/12`)

Source: `comprehensive_codex/Feats.tex:670` (duplicated in `UncommonSpecies.tex:212`).

| Dragon   | Tag         | Source  | Base Breath Shape/Size | Defense   | `Dragonfang Breath` Area |
| -------- | ----------- | ------- | ---------------------- | --------- | ------------------------ |
| Black    | Acid        | Mundane | med, 5 ft line         | Fortitude | large, 10 ft line        |
| Blue     | Electricity | Mundane | med, 5 ft line         | Fortitude | large, 10 ft line        |
| Crystal  | Visual      | Magical | med, 5 ft line         | Mental    | large, 10 ft line        |
| Dream    | Emotion     | Magical | med, 5 ft line         | Mental    | large, 10 ft line        |
| Gold     | Fire        | Magical | med, 5 ft line         | Armor     | large, 10 ft line        |
| Gore     | Blood       | Magical | small cone             | Fortitude | med cone                 |
| Obsidian | Earth       | Mundane | small cone             | Armor     | med cone                 |
| Pearl    | Water       | Magical | med, 5 ft line         | Brawn     | large, 10 ft line        |
| Red      | Fire        | Mundane | small cone             | Armor     | med cone                 |
| White    | Cold        | Mundane | small cone             | Fortitude | med cone                 |
| Wraith   | Soul        | Magical | small cone             | Mental    | med cone                 |
| Zephyr   | Air         | Mundane | small cone             | Brawn     | med cone                 |

## 3. Exhaustive `5d` Archetype Augment Inventory (`51` Units / `28` Unique Titles)

Out of `70` total `\parhead` headers (`+8` `\subparhead` folded): `51` belong to `5d`, `8` non-augment headers belong to `5g` (`Soulwoven Spell`, `Arcane Tattoo`, `Expanded Sphere Access`, `Sphere Specialization`, `Covenant of Bloodforging`, `Covenant of Bloodsharing`, `Covenant of Soulcursing`, `Explosive Construction`), and `11` are `excluded_non_combat`.

### Maneuver Augments (`14` Unique)

| Title                 | Count | `scaleBase`      | Effect Summary                                                              |
| --------------------- | ----: | ---------------- | --------------------------------------------------------------------------- |
| Ambush Maneuver       |     1 | `excess_rank`    | `+3x` extra damage vs creatures not attacked since start of last turn       |
| Counter Maneuver      |     2 | `excess_rank`    | `+2x` accuracy vs creatures who attacked you since last turn                |
| Debilitating Maneuver |     5 | `excess_rank`    | `+2x` accuracy, `0.5x` damage (damaging maneuvers only)                     |
| Defensive Maneuver    |     2 | `excess_rank`    | Brief `+floor(x/2)` (min 1) all defenses (strike maneuvers only; `combat-math.md`) |
| Finishing Maneuver    |     4 | `excess_rank`    | `+2x` accuracy vs injured creatures                                         |
| Flurry Maneuver       |     1 | `excess_rank`    | Extra strike, each strike `0.5x` damage, `+1x` extra damage per strike      |
| Mighty Maneuver       |     4 | `excess_rank`    | `+2x` extra damage                                                          |
| Mobile Maneuver       |     4 | `excess_rank`    | Walk `5x` ft (up to speed) + `+1x` accuracy (non-movement maneuvers)        |
| Overpowering Maneuver |     1 | `excess_rank`    | `+2x` accuracy vs creatures with lower Strength                             |
| Precise Maneuver      |     1 | `excess_rank`    | `+1x` accuracy, `+1x` extra damage, `-1x` longshot penalty                  |
| Reckless Maneuver     |     2 | `excess_rank`    | `+2x` accuracy, brief `-2` defenses (brawling/melee strike only)            |
| Slick Maneuver        |     1 | `excess_rank`    | `+2x` accuracy vs creatures with lower Dexterity                            |
| Spellfused Maneuver   |     1 | `excess_rank`    | Reactive ranged pact spell (rank <= excess rank) on melee strike targets    |
| Superior Maneuver     |     1 | `excess_rank`    | `+1x` accuracy, `+1x` extra damage (`2x` vs lower character rank)           |

### Spell Augments (`14` Unique)

| Title              | Count | `scaleBase`      | Effect Summary                                                              |
| ------------------ | ----: | ---------------- | --------------------------------------------------------------------------- |
| Airborne Spell     |     1 | `flat`           | Adds `Air` tag; increases standard range 1 step (max Extreme)               |
| Calculated Spell   |     1 | `flat`           | Minor action: pre-roll 1d10 as accuracy roll (explodes on 10), brief cd     |
| Desperate Spell    |     1 | `flat`           | Optional `-1` stamina for empowered + focused (blocks desperate exertion)   |
| Distant Spell      |     4 | `flat`           | Increases standard range 1 step (max Extreme)                               |
| Dragonbreath Spell |     1 | `flat`           | Standard area → cone; non-line increases 1 step (max Gargantuan)            |
| Energetic Spell    |     1 | `archetype_rank` | Adds `Cold`/`Fire`/`Electricity` tag; `+rank` extra damage if damaging      |
| Flooding Spell     |     1 | `flat`           | Adds `Water` tag; increases standard area 1 step (max Gargantuan)           |
| Grounded Spell     |     1 | `flat`           | Adds `Earth` tag; `+2` accuracy if grounded                                 |
| Incendiary Spell   |     1 | `flat`           | Adds `Fire` tag; brief flame zone repeats effect at end of next turn (0.5x) |
| Powerful Spell     |     1 | `archetype_rank` | `+rank` extra damage (damaging pact spells)                                 |
| Precise Spell      |     2 | `flat`           | `+1` accuracy                                                               |
| Researched Spell   |     1 | `flat`           | Uses Intelligence instead of Willpower for spell power                      |
| Smiting Spell      |     1 | `archetype_rank` | `+rank` extra damage; allies immune to spell damage                         |
| Widened Spell      |     4 | `flat`           | Increases standard area 1 step (max Gargantuan)                             |

### Cross-Archetype Drift Found on `HEAD`

`8` title pairs differ across archetypes: `Distant Spell` (×3), `Precise Spell` (×1), and `Widened Spell` (×3) differ only by tradition word (`divine` / `arcane` / `pact`), and `PactboundWarrior:Reckless Maneuver` vs `PrimalWarrior:Reckless Maneuver` has minor phrasing variance. `Dragonbreath Spell` contains a literal source typo: `"increases to to the next"`.

## 4. Enforcement Tiers & Existing Files Impacted

- **Tier 1 (Script/verify gate):** `materials-lock` SHA-256 check in `typescript/src/scripts/verify.ts` (mirrors `feats-lock`).
- **Tier 2 (Type/ESLint/test):** `src/compiler/` ESLint purity block (`typescript/eslint.config.mjs:75–148`); `skill_map.test.ts` (updated `21 → 24` pure modules); `extract_materials.test.ts`; `augment.test.ts` (`51/51` real corpus units); `build_validator.test.ts` & `static_passives.test.ts` (`dragonType: 'fire'` → `'Red'`).
- **Module LOC Headroom on `HEAD`:** `lower/ir.ts` (`97L`), `compile_build.ts` (`90L`), `static_passives.ts` (`378L`), `build_loader.ts` (`369L`), `frontends.ts` (`443L`, kept untouched), `normalize.ts` (`488L`, kept untouched), `build_validator.ts` (`660L`, extract helper), `compiler_adapter.ts` (`738L`, extract helper), `parser/passive_parser.ts` (`850L`, untouched), `parser/ability_parser.ts` (`920L`, untouched), `parser/clause_patterns.ts` (`1256L`, untouched).
- **Existing Code Duplication / Latent Bugs Confirmed on `HEAD`:**
  - `typescript/src/scripts/audit_rules.ts:802–862` (`parseMaterialSources`) duplicates `.tex` parsing for materials and `Dragon Types`; Step 1 replaces its call site (`:1147`) with `materials.generated.ts`.
  - `typescript/src/builds/static_passives.ts:127–140` (`matchesWeaponAction`) matches by weapon name substring, leaking material mods across dual-wielded identical weapons; Step 6 adds `weaponIndex` matching.
  - `typescript/src/combat/combat_types.ts:378` (`BaseActionSpec['sourceKind']`) lacks `'material'`; `materialBonus`/`augmentBonus` flow through `onAttackRoll` `extra_damage` hooks (`hook_dispatch.ts:169`, `combat_turn.ts:715–716`).
  - Zero existing `.ts` or `.json` files populate `BuildAbilities.augments` on `HEAD`.

## 5. Affected Existing Test Assertions

- `typescript/src/builds/build_validator.test.ts:311` — currently `dragonType: 'fire'` (tag, not a `Dragon Types` name); update to `'Red'`.
- `typescript/src/builds/static_passives.test.ts:45` — currently `dragonType: 'fire'`; update to `'Red'`.
- `typescript/src/compiler/skill_map.test.ts:41` — currently `expect(actualFiles).toHaveLength(21)`; update to `22` (Step 2) then `24` (Step 3).

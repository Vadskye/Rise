# Standard-Action Combat Abilities — Reference Ledger

- **Status:** Complete (Part 1 Steps 1–5 executed and verified; `npm.cmd run verify` PASS — 420/420 suites, 1393/1393 tests; `audit:rules -- --stats` zero regressions)
- **Baseline `HEAD`:** `2eb90bb5e81ae03427007167723ce20d3a26b760` (dirty tree with concurrent equipment/compiler work)
- **Scope Decision:** Archetype & feat embedded standard-action abilities + maneuvers (`302`); spells/cantrips excluded; direct non-grid combat effects only (spatial/positioning, `Long`, `Sweeping (1)`, summons, illusions, narrative deferred); fix silently dropped clauses on already-`complete` abilities AND close unparsed/`engineGap` abilities.

---

## 1. Corpus Baseline Counts (Verified on `HEAD`)

### Compiler `audit:rules -- --stats` (Non-Embedded Active Abilities)

| Corpus | Checked | Parsed | Failed | Complete | Escape Hatch | Engine Gap |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| `maneuver` | 302 | 302 | 0 | 300 | 1 | 1 (`Elite Cleanse`, move) |
| `cantrip` | 11 | 11 | 0 | 5 | 0 | 6 (out of scope) |
| `spell` | 915 | 913 | 2 | 579 | 1 | 333 (out of scope) |

### Embedded Standard-Action Abilities (`routeEmbeddedAbility()` Baseline)

| Corpus | Total Std-Action | Compiled | `pending_choice` | `Mage Armor` (passive path) | Post-`5f-b` Deferred | Non-Grid/Companion Gap | Unparsed |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `archetype` | 58 | 0 | 0 | 2 | 36 | 2 | 18 |
| `feat_feature` | 28 | 1 (`Spectral Slice`) | 1 (`Versatile Blow`) | 0 | 12 | 0 | 14 |

**Key Architectural Finding:** On `HEAD`, `stanky.json` receives `Adaptive Blow`, `Disciplined Blow`, and `Sentinel's Challenge` only via the **legacy** fallback (`build_loader.ts:337` → `applyArchetypeActiveAbilities()` → `parseArchetypeActiveAbility()`), **not** from `routeEmbeddedAbility()`.

---

## 2. File LOC Inventory (Verified on `HEAD`)

| File | LOC | Role |
| :--- | ---: | :--- |
| `typescript/src/combat/action_ai.ts` | 1046 | PMF EV scoring & `selectBestAction()` |
| `typescript/src/builds/compiler_adapter.ts` | 835 | `translateActionIr()`, `mergeCompiledActions()` |
| `typescript/src/compiler/lower/action_lower.ts` | 657 | `applyRankUpgrades()`, `lowerAttackAbility()` |
| `typescript/src/builds/build_loader.ts` | 606 | Legacy fallback (`L337`), merge (`L512`), weapon bind (`L533`) |
| `typescript/src/combat/combat_types.ts` | 573 | `AttackActionSpec` & runtime state unions |
| `typescript/src/compiler/lower/archetype_passive_lower.ts` | 411 | Routes archetype embedded blocks |
| `typescript/src/compiler/ast.ts` | 370 | `AttackClauseOptions`, `AttackExtraDamageOptions` |
| `typescript/src/compiler/lower/embedded_action_lower.ts` | 291 | Embedded router, `PENDING_CHOICE_REASONS`, `DEFERRED_POST_5FB_SLUGS` |
| `typescript/src/compiler/lower/ir.ts` | 290 | `CompiledActionIR`, `CompiledHookIR` |
| `typescript/src/combat/parse_archetype_active_ability.ts` | 95 | Legacy regex parser (deferred deletion → Stage `5h`) |
| `typescript/src/combat/weapon_selection.ts` | 88 | `rebindUnboundStrikeActions()` (`L81-83` overwrites tag flags) |

---

## 3. Stanky Live EV Diagnostic Baseline

Loaded `typescript/data/builds/custom/stanky.json` (`CombatDiscipline 3`, `EquipmentTraining 4`, `Sentinel 3`, `power=10`, weapon `heavy pick` (`2d8`, `Heavy`, `Keen`)):

- **Entry warnings:** `EQUIPMENT_MODIFIER_STRIPPED` on `"Fortifying Breastplate"` → `"breastplate"` and `"Lucky Brutish Heavy Pick"` → `"heavy pick"`; `UNMAPPED_ROLL20_ENTRY` on `'Adaptive Smackdown'`, `'Sentinel’s Challenge'`, `'Disciplined Blow'`, `'Ancestral Battlecry'`, `'Dwarf'`, `'Disciplined Reaction'`, `'Threatening Influence'`, `'Armed and Ready'`.
- **Parity warnings:** `brawn` (compiled 15 vs snapshot 17), `fortitude` (12 vs 14), `reflex` (16 vs 17), `vital_rolls` (3 vs 1).
- **EV comparison vs. L10 stock enemies (Armor 9 = Brute/Leader, Armor 10 = Warrior/Sniper/Elite Leader):**

| Action / Variant | EV vs Armor 9 | EV vs Armor 10 | Targets |
| :--- | ---: | ---: | ---: |
| `Disciplined Blow` (compiled: `1x`, +5, no `halfOnMiss`, explodes) | 19.18 | 16.51 | 1 |
| `Disciplined Blow` (hypothetical: `1x`, +5, `halfOnMiss`, no explode) | 22.78 | — | 1 |
| `Adaptive Blow` (compiled: `2x`, no `Impact`) | 22.37 | 19.26 | 1 |
| `Adaptive Blow` (hypothetical: `2x` + `Impact`) | 26.57 | 24.86 | 1 |
| `Adaptive Blow` (hypothetical: `3x`, no `Impact`) | 29.56 | 25.46 | 1 |
| `Adaptive Blow` (hypothetical: `3x` + `Impact`) | **34.96** | **32.66** | 1 |
| `Adaptive Blow` (hypothetical: `3x` + `Sweeping (1)`, 4-enemy party) | **59.13** | — | 2 |

Note: `Sweeping (1)` is deferred as a spatial/positioning tag because the non-grid simulator has no adjacency constraint (allowing unconditional 2-target hits).

---

## 4. Exhaustive Inventory — Part 1 vs. Part 2 Backlog

### Archetype Standard-Action Embedded (`58` total)

- **Part 1 (`6`):** `Adaptive Blow`, `Disciplined Blow`, `Sentinel's Challenge`, `Cleansing Discipline`, `Resilient Blow`, `Aggravated Violence`.
- **Part 2 unparsed (`12`):** `Savage Rush`, `Feral Frenzy`, `Death From Above`, `Invested Blow`, `Perfect Blow`, `Banestrike`, `No Escape`, `Ambush`, `Sneak Attack`, `Darkstalker`, `Assassination`, `What's That Over There`.
- **Non-grid/companion engine gap (`2`):** `Coordinated Charge`, `Tag-Team Takedown`.
- **Handled passively (`2`):** `Mage Armor` (x2, `optional_shield_armor` path).
- **Post-`5f-b` deferred (`36`):** `Miracle`, `Divine Aid`, `Vital Restoration`, `Revivify`, `Denounce the Heathens`, `Elemental Infusion`, `Elemental Control`, `Form of the Bear`, `Form of the Bull`, `Form of the Constrictor`, `Form of the Fish`, `Form of the Hawk`, `Form of the Hound`, `Form of the Monkey`, `Form of the Rat`, `Form of the Viper`, `Form of the Wolf`, `Myriad Form`, `Photosynthesis`, `Plantspeaker`, `Shifting Claw`, `Lay on Hands`, `Smite`, `Exchange Soul Fragment`, `Exchange Vitality`, `Sharpening Slash`, `Dragon Breath`, `Consume Wealth`, `Luring Song`, `Siren Song`, `Essence Spike`, `Ingest Object`, `Animate Plants`, `Charming Gaze`, `Creature of the Night`, `Dominating Gaze`.

### Feat Standard-Action Embedded (`28` total)

- **Already compiled (`1`):** `Spectral Slice`.
- **Part 1 (`4`):** `Versatile Blow` (was `pending_choice`), `Battle Command`, `Regenerative Recovery`, `Healing Touch`.
- **Part 2 unparsed (`11`):** `Deceive Reality`, `Deliver the Duel`, `Call to Heaven`, `Trample`, `Shred Magic`, `Suggestion`, `Shield Slam`, `Aim`, `Read Emotions`, `Read Mind`, `Cyclone`.
- **Post-`5f-b` deferred (`12`):** `Ancestral Battlecry`, `Celestial Benevolence`, `Scouring Light`, `Draconic Breath`, `Sudden Entropy`, `Fateseal`, `Imbue Projectile`, `Spellstrike`, `Violent Hand`, `Countermagic`, `Mindbreak`, `Twinspell`.

### Maneuvers Flagged with Silently Dropped Clauses (`302` checked)

- **Part 1 (`14` unique):**
  - Unconditional extra damage (`6`): `Desperate Smash+`, `Weapon Mult 5`, `Weapon Mult 6`, `Weapon Mult 7`, `Full-Body Thrust`, `Full-Body Thrust+`.
  - Unconditional extra damage + conditional multiplier (`1`): `Tear Exposed Flesh+`.
  - Conditional multiplier / extra damage (`6`): `Tear Exposed Flesh`, `Crush the Fallen+`, `Victorious Followup`, `Victorious Followup+`, `Back Into the Fray`, `Momentous Impact`.
  - Power-die scaling on existing `conditionalExtra` (`1`): `Fake Out+` (`1d6 per 2 power`, not doubled by `globalMultiplier: 2`).
- **Deferred spatial/non-grid (`4`):** `Body Bludgeon+`, `Ricochet+`, `Rain of Arrows`, `Rain of Arrows+`.
- **Non-standard `engineGap` (`1`):** `Elite Cleanse` (move action).

---

## 5. Legacy Equivalence Notes (`parseArchetypeActiveAbility` → Compiler)

| Concern | Legacy (`parseArchetypeActiveAbility`) | New Compiler Path |
| :--- | :--- | :--- |
| Rank scaling | Concatenates `\rank{N}` prose into `effect` string; downstream regexes miss `triple` / `5x` / `8x` | Typed `applyRankUpgrades()` using `meta.rank` (archetypes) / `meta.level` (feats) |
| Tag choices | Emits single ability; ignores `Keen`/`Impact`/`Subdual` choice | Expands `variantChoices` into labeled `AttackActionSpec` variants; AI selects max EV |
| `Disciplined Blow` | Drops `cannot explode` and `\miss Half damage.` | Emits `cannotExplode: true` + `halfOnMiss: true` + `extraDamagePowerFactor: 0.5` |
| Legacy deletion | Retained until Stage `5h` | Compiler-wins precedence in `mergeCompiledActions()`; verified without fallback in `build_loader.test.ts` |

## 6. Canonical Rules Sources

- `typescript/src/classes/archetypes/fighter.ts` (`Disciplined Blow` L39–55, `Adaptive Blow` L133–150, `Sentinel's Challenge` L316–335)
- `typescript/src/classes/archetypes/barbarian.ts` (`Resilient Blow` L43–60, `Aggravated Violence` L132–151)
- `typescript/src/generated/feats.generated.ts` (`Battle Command` L1862–1878, `Versatile Blow` L2026–2041, `Healing Touch` L2076–2091, `Regenerative Recovery` L2716–2731)
- `comprehensive_codex/combat/` and `core_book/Glossary.tex` (for `Impact`, `Keen`, `Subdual`, `injured`, `briefly`, `explode`, `half damage on miss`)
- Parent staged roadmap: `.agent/planning/combat_simulator_roadmap.md` & `.agent/planning/rules_compiler_plan.md` (Stage `5g` / `5h` sync at exit).

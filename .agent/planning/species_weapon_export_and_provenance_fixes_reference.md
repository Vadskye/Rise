# Reference Ledger: Species Registry, Best-Weapon Selection, Build Export & Provenance Fixes

- **Status:** Completed (uncommitted on top of `2eb90bb5e81ae03427007167723ce20d3a26b760`; `verify` passed `eol`, `feats-lock`, `materials-lock`, `typecheck`, `lint`, `prettier-check`, `test` [410/410 suites, 1346/1346 tests], `validate:stamina`, `lint:latex`; pre-existing unrelated `validate:monsters` errors on missing spells `Split Fireball` and `Stutterstop` in `monsters_from_ui.ts`)
- **Plan Date:** 2026-12-30
- **Baseline `HEAD`:** `2eb90bb5e81ae03427007167723ce20d3a26b760` (Rise); dirty working tree includes completed/in-flight `loonette_build_accuracy` and `compiler_augment_and_weapon_focus_fixes` edits across `src/builds/`, `src/combat/`, `src/character_sheet/`, `src/scripts/`, `data/builds/custom/`, plus untracked planning docs, `loonette_features.test.ts`, `species_registry.ts`, and `explain_character.test.ts`.
- **Summary:** Standalone evidence ledger capturing the root causes, canonical Codex citations, helper audits, and design trade-offs behind adding the 7 common species to `SPECIES_REGISTRY`, fixing `Barbaric Ancestry:6:0` `vital_rolls` lowering, surfacing stripped equipment modifiers and Roll20 feat `subChoice`, replacing fixed `weapons[0]` selection with a `1.5 damage = 1 accuracy` heuristic evaluated post-passives, and tagging action provenance in `explain_character`. Retain permanently even if the paired plan is later deleted.

---

## 1. Canonical Domain / Spec Citations

| Topic / Rule | Canonical Source (`file:line`) | Current Code (`file:line`) | Status |
| --- | --- | --- | --- |
| Humans (`Versatile`: +1 to any 2 attributes) | `comprehensive_codex/CommonSpecies.tex:6-27` | Missing in `typescript/src/builds/species_registry.ts:21-35` | Bug / gap (only `harpy` defined) |
| Dwarves (`+1 Con, +1 Wil, -1 Dex`, `Slow and Steady`: `-10` speed, ignore armor speed penalty) | `comprehensive_codex/CommonSpecies.tex:28-52` | Missing in `species_registry.ts:21-35`; `speed` subtracts `body_armor_speed` in `sheet_worker.ts:2006` | Bug / gap (`stanky.json` missing `+1 Con`, `+1 Wil`, `-1 Dex`, and speed offset) |
| Elves (`-1 Con`, `+1 Dex` or `+1 Per`) | `comprehensive_codex/CommonSpecies.tex:54-77` | Missing in `species_registry.ts:21-35` | Gap |
| Halflings (`-1 Str`, `+1 Dex` or `+1 Wil`, `+1 Reflex`, `+1 Mental`) | `comprehensive_codex/CommonSpecies.tex:79-96` | Missing in `species_registry.ts:21-35` | Gap |
| Kobolds (`-1 Str`, `+1 Dex` or `+1 Int`, `+1 mundane/magical power`, `+1 durability`) | `comprehensive_codex/CommonSpecies.tex:98-124` | Missing in `species_registry.ts:21-35` | Gap |
| Mixed Species (`+1` any, `-1` any other) | `comprehensive_codex/CommonSpecies.tex:126-141` | Missing in `species_registry.ts:21-35` | Gap |
| Orcs (`+1 Str`, `-1 Dex` or `-1 Int`) | `comprehensive_codex/CommonSpecies.tex:143-159` | Missing in `species_registry.ts:21-35` | Gap |
| `Fortifying Armor` (`\fortified` if `Constitution >= 3`) | `typescript/src/equipment/data/magic_armor/body_armor.ts:295-300`; `lib/buffs_and_debuffs.tex:36` | Stripped to `"breastplate"` in `build_normalizer.ts:146-152`; no magic-armor effect layer in `BuildEquipment` | Intentional deferral (warn on strip; Stanky has Con 2 even with Dwarf `+1 Con`) |
| `Blood of My Ancestors` (`+1 vital rolls`, `+2 durability`) | `typescript/src/generated/feats.generated.ts:285-291` | `passive_feat_rules.ts:734-738` emits `roll_rule` (`vital_roll_bonus`) instead of `derived_stat: 'vital_rolls'` | Bug (vital roll bonus silently ignored) |
| `Rapid Reaction` (`+3 Reflex`) | `typescript/src/generated/feats.generated.ts:2655-2661` | Compiler correctly emits `+3`; `stanky.json` Roll20 snapshot has `+4` | Sheet drift (not a compiler bug) |
| `Standard shield` weapon entry (`1d4`, `0` acc, `0.5x` power) | `typescript/src/equipment/weapons.ts:458`; `monsters/weapons.ts:133-142` | Included in `MONSTER_WEAPONS`, so `isWeapon('standard shield')` is `true` | Valid weapon, but caused `weapons[0]` mis-binding |
| `Heavy pick` base stats (`2d6`, `-1` acc, `Heavy`, `Keen`, `1.0x` power) | `typescript/src/equipment/weapons.ts:732-737` | Upgraded by `Weapon Focus (heavy pick)` to `2d8`, `+0` acc | Match |

*(Note: `CommonSpecies.tex:3` states "eight common species", though the chapter contains 7 `\sectiongraphic*` entries.)*

---

## 2. Grounded Codebase Snapshot (`HEAD`)

| File | Lines / Bytes | Key Symbols / Verified Behavior |
| --- | ---: | --- |
| `typescript/src/builds/species_registry.ts` | 45 lines / 1,446 B | `SPECIES_REGISTRY` (only `harpy`), `getSpeciesDefinition()` |
| `typescript/src/builds/build_spec_types.ts` | 301 lines / 8,764 B | `CharacterBuildSpec.identity`, `BuildEquipment`, `BuildDiagnostic['code']` |
| `typescript/src/builds/build_domain_validators.ts` | 508 lines / 14,514 B | `validateBaseClass()` (does not validate `identity.species`) |
| `typescript/src/builds/build_normalizer.ts` | 228 lines / 8,169 B | `resolveEquipmentCanonicalName()`, `normalizeBuildSpec()`, `SHIELD_EXACT_ALIASES` (`shield` → `standard shield`) |
| `typescript/src/builds/build_validator.ts` | 204 lines / 6,282 B | `parseBuildSpec()` calls `normalizeBuildSpec(raw)` with no diagnostics parameter |
| `typescript/src/builds/build_loader.ts` | 581 lines / 19,842 B | `withBuiltCreature()` (`lines 274-305` species mods), `withLoadedBuild()` (`lines 498-514` `applySnapshotPassives` / materials / augments) |
| `typescript/src/builds/compiler_adapter.ts` | 859 lines / 31,625 B | `translateActionIr()` (`lines 592-719`, 3 return branches), `mergeCompiledActions()` (`line 724`) |
| `typescript/src/compiler/parser/passive_feat_rules.ts` | 862 lines / 32,884 B | Lines `734-738` drop `vital rolls` into `roll_rule` (`note: 'vital_roll_bonus'`) |
| `typescript/src/combat/ability_adapter.ts` | 539 lines / 16,616 B | `buildWeaponSnapshots()` (`line 148`), `adaptActiveAbilityToActionSpec()` (`lines 367-374` binds unbound strikes to `weapons[0]`, `lines 416-445` ORs ability-level `ranged`/`keen`/`impact`/`subdual` tags) |
| `typescript/src/combat/parse_attack_effect.ts` | 448 lines / 12,730 B | Lines `37-44` only auto-assign `ability.weapon` when `weapons.length === 1` |
| `typescript/src/combat/combat_scenario.ts` | 631 lines / 20,539 B | `buildSnapshotForCreature()` (`lines 58-72`) adapts legacy active abilities |
| `typescript/src/combat/combat_types.ts` | 571 lines / 15,995 B | `WeaponSnapshot` (`lines 46-63`), `BaseActionSpec` (`lines 390-409`), `AttackActionSpec` (`lines 422-450`) |
| `typescript/src/scripts/explain_character.ts` | 821 lines / 29,295 B | `formatSnapshotActions()` (`lines 52-189`), `formatCompilerSummary()` |
| `typescript/src/character_sheet/sheet_worker.ts` | 4,065 lines | `handleBuildExport` (`lines 3625-4065`); `repeating_feats` exports `{ name }` only (`lines 3763-3769`) |
| `character_sheet/creation_page.py` | — | Line `533-534`: `repeating_feats` has only one input (`feat_name`); no separate sub-choice input exists |

### Symmetric Set Diff (`CommonSpecies.tex` vs `SPECIES_REGISTRY`)

| Set A (`CommonSpecies.tex`) | Set B (`SPECIES_REGISTRY`) | `A ∩ B` | `A \ B` (missing in code) | `B \ A` (uncommon) |
| --- | --- | --- | --- | --- |
| `human`, `dwarf`, `elf`, `halfling`, `kobold`, `mixed`, `orc` | `harpy` | 0 | `human`, `dwarf`, `elf`, `halfling`, `kobold`, `mixed`, `orc` | `harpy` (defined in `UncommonSpecies.tex:353-368`) |

### Baseline `explain_character` Verification Output (`stanky.json`, `--combat-state in_combat`)
- Attributes compiled: `Con 1`, `Wil 0`, `Dex 5` (vs snapshot `Con 2`, `Wil 1`, `Dex 4`).
- Parity diffs (6): `maximum_stamina` (`6 vs 7`), `brawn` (`15 vs 17`), `fortitude` (`11 vs 14`), `mental` (`11 vs 12`), `magical_power` (`5 vs 6`), `vital_rolls` (`2 vs 1`, snapshot includes `-2` vital wound count and `+1` Barbaric Ancestry).
- Attacks: `Disciplined Blow`, `Adaptive Blow`, `Sentinel's Challenge` all bound to `weapon=standard shield[0]` (`1d4`, `power=0.5x (+5)`).
- Compiler summary: `Actions: 0`, `Non-static / Pending Passives` includes `Disciplined Blow`, `Adaptive Blow`, `Sentinel's Challenge`, `Ancestral Battlecry` (`embedded_action_ref`).
- Literal equipment strings across custom builds: `"Fortifying Breastplate"` & `"Lucky Brutish Heavy Pick"` (`stanky.json`), `"brigandine armor of transfusion"` (`sevrin.json`), `"Sanctified Garb (barding, x4 attune)"` (`loonette.json`).
- **Literal Roll20 permanent-modifier species rows observed on custom exports:**
  - `sevrin.json:201-215`: `"name": "human"` with `[{ statistic: "dexterity", value: 1 }, { statistic: "strength", value: 1 }]`; `baseAttributes` (`str 2, dex 2, con 2, int 1, per 1, wil 0`) sum to 8, confirming `Versatile` is stored as a permanent modifier row rather than baked into `baseAttributes`.
  - `stanky.json`: `"name": "Dwarf"` (`constitution +1, willpower +1, dexterity -1`) and `"name": "Dwarf, cont"` (`speed -10, craft_metal +2, craft_stone +2`).

---

## 3. Enforcement-Tier Decisions

| Concern / Invariant | Chosen Tier | Why This Tier |
| --- | --- | --- |
| Species attribute choice validation (`+1`/`-1` deltas, allowed options) | Script / validator (`build_domain_validators.ts`) | Fails fast on malformed build specs without runtime guesswork |
| Unregistered species & stripped magic equipment modifiers | Script / warning diagnostics (`UNKNOWN_SPECIES`, `EQUIPMENT_MODIFIER_STRIPPED`) | Surfaces silent data loss without breaking existing non-strict builds |
| Best-weapon selection post-passives | Unit tests (`weapon_selection.test.ts`, `build_loader.test.ts`) | Guarantees `Weapon Focus` and material mods participate in weapon choice |
| `Barbaric Ancestry:6:0` `vital_rolls` lowering | Unit test (`feat_passive_lower.test.ts`) | Prevents regression back to discarded `roll_rule` |
| Roll20 sheet worker isolation | Code structure (inline 6-line helper in `sheet_worker.ts`) | Avoids pulling `src/builds/` or compiler modules into the Roll20 bundle |

---

## 4. Replacement Equivalence Matrix

| Old (`X`) | New (`Y`) | Behavioral Diff / Edge Cases | Golden Snapshot / Parity Gate |
| --- | --- | --- | --- |
| Unbound strikes default to `weapons[0]` (`ability_adapter.ts:372`, `combat_turn.ts:663`) | `selectBestWeaponIndex()` (`expectedDiceDamage + powerMultiplier * mundanePower + weapon.accuracy * 1.5`) evaluated pre- and post-`applySnapshotPassives` | Keeps `standard shield` in `snapshot.weapons`; picks higher-scoring weapon (e.g., `heavy pick[1]` over `standard shield[0]` on `stanky.json`); explicit `weapon` bindings unchanged | `weapon_selection.test.ts`, `ability_adapter.test.ts`, `build_loader.test.ts` + `explain_character` smoke on `stanky.json` |
| `passive_feat_rules.ts:736` `roll_rule` (`vital_roll_bonus`) | `{ kind: 'derived_stat', stat: 'vital_rolls', value: n(m[1]) }` | `vital_rolls` now applies (`+1` at L6, `+2` at L18 feature upgrade) | `feat_passive_lower.test.ts` |

*(Species entries, `UNKNOWN_SPECIES`, `EQUIPMENT_MODIFIER_STRIPPED`, feat `subChoice` extraction, and `provenance` tags are purely additive.)*

---

## 5. Helper-Body & Cross-Ref Spot-Checks

- `Creature.getEquipment()` (`creature.ts:490-500`): fixed order `['body_armor_name', 'shield_name', 'weapon_0_name', ..., 'weapon_3_name']`. Audited all callers (`ability_adapter.ts:152`, `parse_attack_effect.ts:39`, `explain_monster.ts:31`, `convert_monster_to_latex.ts:274`) — ordering left untouched.
- `buildWeaponSnapshots()` (`ability_adapter.ts:148`): called by `ability_adapter.ts:346` and `combat_scenario.ts:62`. Keeping shields in `snapshot.weapons` avoids breaking shield-bash builds.
- `action_ai.ts:539`: reads `weapons[0]` and `weapons[1]` only when `!attackerSnapshot.hasShield` (dual-strike); left unchanged.
- `resolveEquipmentCanonicalName()` (`build_normalizer.ts:52`): called in `build_normalizer.ts:75,79,148`; preserve its `string` return signature.
- `normalizeBuildSpec()` (`build_normalizer.ts:83`): called in `build_validator.ts:187`, `build_validator.test.ts`, `build_io_and_index.test.ts`, `creature_to_build_spec.test.ts`; optional second `diagnostics?` parameter keeps all existing callers green.
- `passive_feat_rules.ts`: checked all `vital_roll` occurrences via `rg`; line `736` is the only `roll_rule` mis-classification (`passive_stat_rules.ts:611` already emits `derived_stat: 'vital_rolls'`).
- `static_passives.ts:31`: already maps `vital_rolls: 'vital_rolls'`, so fixing `passive_feat_rules.ts:736` wires straight through to `Creature.vital_rolls` with zero adapter changes.

---

## 6. Prior-Art / Cross-Repo Pitfalls

- `loonette_build_accuracy` (`species_registry.ts`, `build_loader.ts:274-305`): species attributes and base passives apply pre-recalc so derived defenses, HP, stamina, and powers update automatically; `usesBarding` and `Slow and Steady` offsets apply post-recalc against `body_armor_defense` / `body_armor_speed`.
- `compiler_augment_and_weapon_focus_fixes` (`ability_adapter.ts:453`, `static_passives.ts`): `Weapon Focus` emits per-`weaponIndex` mods, so rebinding auto-selected strikes **must** happen after `applySnapshotPassives` and copy all derived weapon stats onto the action (otherwise `weaponAccuracy` and `damageDice` go stale).

---

## 7. Key Trade-Offs, Rejected Alternatives & Multi-Part Headroom

- **Decisions:**
  - All 7 common species with `speciesAttributeChoices?: Partial<BuildAttributes>` over `dwarf`-only or positional arrays — cleanly disambiguates `mixed` (`+1` and `-1`) and lets `human`/`mixed` omit choices without warning on existing Roll20 exports.
  - Warn on stripped equipment modifiers (`EQUIPMENT_MODIFIER_STRIPPED`) instead of modeling `Fortifying Armor` now — keeps magic-item mechanics scoped to a dedicated plan while surfacing silent drops immediately.
  - Shared `selectBestWeaponIndex()` heuristic (`expectedDiceDamage + powerMultiplier * mundanePower + weapon.accuracy * 1.5`) over reordering `getEquipment()` or excluding shields — preserves shield bashes and fixes unbound strike selection uniformly across builds and monsters.
  - Inline `splitFeatSubChoice` and `inferSpeciesAttributeChoices` in `sheet_worker.ts` — keeps Roll20 worker self-contained without HTML template changes, automatically populates `identity.speciesAttributeChoices` on Roll20 exports from species-named `repeating_permanentmodifiers` rows, and excludes fixed deltas so `build_loader` never double-applies them.
- **Multi-Part LOC Headroom:**
  - `build_spec_types.ts`: 301 → ~309 lines.
  - `species_registry.ts`: 45 → ~135 lines (plenty of headroom for uncommon species later).
  - `build_loader.ts`: 581 → ~615 lines.
  - `build_normalizer.ts`: 228 → ~268 lines.
  - `explain_character.ts`: 821 → ~836 lines.
  - `sheet_worker.ts`: 4,065 → ~4,135 lines (minimal surgical addition inside `handleBuildExport`).
  - `combat/weapon_selection.ts`: new ~90-line module.
- **Cross-Doc Sync:** None (no parent roadmap phase closed by this plan).

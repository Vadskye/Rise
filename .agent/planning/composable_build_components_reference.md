# Reference Ledger: Composable Character Build Components

- **Status:** Completed (uncommitted on top of `cc92b24d8`)
- **Plan Date:** 2026-12-31
- **Baseline `HEAD`:** `Rise` `257b54a86` (`update weapons lockfile`; pre-existing dirty file `M typescript/src/scripts/explain_monster.test.ts`; baseline `eol,feats-lock,typecheck,lint` recorded on `23a102cae`, `2` commits prior to `28e11c462` / `257b54a86`)
- **Summary:** Standalone evidence and risk ledger for refactoring Rise's `11` monolithic stock character definitions into orthogonal, mix-and-match build components (`focus` attributes, ordered `0..3` archetypes, `'none' | light | medium | heavy` armor/shield tiers, direct canonical weapons, mystic spheres / combat styles / `'generic_spells'`, optional feats) with optional JSON composition and a CLI matrix runner. Retain permanently even if the paired plan is later deleted.

---

## 1. Canonical Domain / Spec Citations

| Topic / Rule | Canonical Source (`file:line`) | Current Code (`file:line`) | Status |
| --- | --- | --- | --- |
| Attribute level scaling | `Creature.setCharacterAttributeScaling` (`typescript/src/character_sheet/creature.ts:1160-1168`) | `bonus = Math.floor((level + 3) / 6)` | Match — reused verbatim in composer |
| Archetype rank progression | `getArchetypeRanks` (`typescript/src/classes/archetypes/apply_archetypes.ts:5-7`) | `[ceil(L/3), ceil((L-1)/3), ceil((L-2)/3)]` | Match |
| Stock attribute point buy | Existing `stock_characters/*.ts` | `[3,2,2,1,0,0]` (sum `8`) | Intentional simplification → `[3,3,1,1,1,1]` (sum `10`) for maintainability |
| Mage Armor / Ki Barrier body armor + shield | `typescript/src/classes/archetypes/monk.ts:210-216`, `sorcerer.ts:33-42`, `wizard.ts:162-171` | `resolveMageArmorDelta` (`typescript/src/builds/passive_mod_translator.ts:133-146`, called unconditionally at `:509`) | **Bug in current code** — applies body armor bonus even when wearing table body armor, and requires `weapons.length === 0` for the buckler (denies buckler to unarmed Monks holding `punch/kick` ×2). Fix splits body armor (`!hasTableBodyArmor`) from buckler (`!spec.equipment.shield`; intentional simplification vs. `.tex` "free hand"). |
| Armor tier progression | `typescript/src/generated/armor.generated.ts:38-245` | `light`: `buff leather`/`rawhide` (R1) → `mail shirt` (R2); `medium`: `leather lamellar`/`scale` (R1) → `brigandine` (R2); `heavy`: `breastplate` (R1) → `half plate` (R2) → `full plate` (R3); `shield`: `buckler` (light R0), `standard shield` (medium R0), `tower shield` (heavy R1) | Match — tie-breaker `(itemRank DESC, defense DESC, durability DESC, vitalRolls DESC)` selects `rawhide` (light R1) and `scale` (medium R1) |

---

## 2. Grounded Codebase Snapshot (`HEAD` `257b54a86`)

| File | Lines | Key Symbols / Verified Behavior |
| --- | ---: | --- |
| `typescript/src/builds/build_spec_types.ts` | `313` | `CharacterBuildSpec`, `RawBuildDraft`, `BuildDiagnostic`, `BuildEquipment` (keeps optional `weaponMults` for `outliers/*.json`) |
| `typescript/src/builds/build_normalizer.ts` | `297` | `normalizeBuildSpec`, `resolveEquipmentCanonicalName`; runs before `validateNormalizedBuildSpec` |
| `typescript/src/builds/passive_mod_translator.ts` | `533` | `resolveMageArmorDelta` (`:133`), `collectPostRecalcCompiledPassives` (`:486`) |
| `typescript/src/builds/ability_index.ts` | `64` | `AbilityIndexEntry` (currently `{ name, rank }` — no `sourceName` yet) |
| `typescript/src/builds/creature_to_build_spec.ts` | `291` | `STOCK_CLASSES` (`11` classes), `generateStockBuildSpecs`, `DEFAULT_STOCK_BUILD_LEVEL = 11` |
| `typescript/src/monsters/weapons.ts` | `213` | `MonsterWeapon = string`, `MONSTER_WEAPONS: Set<string>`, `MONSTER_ONLY_WEAPONS` (`fist`, `giant boulder`, `horns`) |
| `typescript/src/scripts/balance_diagnostics.ts` | `1141` | Monolith; matrix expansion must live in `src/builds/components/matrix.ts` |
| `typescript/src/scripts/run_benchmark_combats.ts` | `145` | CLI entrypoint for balance benchmark matrix |
| `typescript/src/character_sheet/stock_characters/*.ts` | `12` files | `11` standard classes (each hardcoding attributes, scaling, armor, weapon, archetypes, abilities) + `misc.ts` (`Target Dummy`) |

### Corpus Probe Inventory (Measured Live on `23a102cae`)

- **Standard-class archetypes (`11 × 5 = 55`):** All `55/55` compile at rank `7` with `unsup: 0, excl: 0, err: 0`.
- **Archetypes with `Augmented Maneuvers` (`6` total):** `PrimalWarrior` (`barbarian.ts:319`), `MartialMastery` (`fighter.ts:219`), `EsotericWarrior` (`monk.ts:135`), `WildernessWarrior` (`ranger.ts:508`), `CombatTrickster` (`rogue.ts:253`), `PactboundWarrior` (`votive.ts:45`).
- **Combat styles (`9` styles + `Non-Style Maneuvers`):** All `9` styles have `0` maneuvers at even ranks (`2, 4, 6`) and `100%` compile pass rate (`ok: true, action`) at odd ranks (`1, 3, 5, 7`), with `>= 4` maneuvers per odd rank.
- **Mystic spheres (`22` spheres + `Non-Sphere Spells`):** `16/22` spheres have `>= 3` compiled spells at every rank `1–7`. Shortfalls `< 3`:
  - `Enchantment`: r1 (`2/6`)
  - `Prayer`: r2 (`2/2`)
  - `Revelation`: r6 (`1/2`)
  - `Thaumaturgy`: r3 (`2/3`)
  - `Toxicology`: r7 (`2/2`)
  - `Universal`: r1 (`2/2`), r2 (`0/0`), r3 (`1/1`), r4 (`1/1`), r5 (`1/1`), r6 (`0/0`), r7 (`0/0`)
- **Probe runtime:** `1.64s` to test every spell and maneuver in Rise (caching per `(source, maxRank)` keeps repeated composition fast).
- **Pre-tested negative `rg` baseline:** `rg -n "setCharacterAttributeScaling" typescript/src/character_sheet/stock_characters/` currently matches `11` lines (1 per class file); expected `0` after refactor.

---

## 3. Enforcement-Tier Decisions

| Concern / Invariant | Chosen Tier | Why This Tier |
| --- | --- | --- |
| Every standard class has a complete preset & `5` ordered archetypes | `Type` (`Record<StockClass, StockClassPreset>`) | Compile-time exhaustiveness prevents missing classes |
| Every `Augmented Maneuvers` archetype has a standard augment entry | `Script / test` (`compose.test.ts`) | Prevents forgetting new archetypes like `PactboundWarrior` |
| Duplicate focus attributes / `> 3` archetypes rejected | `Runtime throw` in `composeBuildSpec` | Fails fast on invalid user/CLI inputs |
| Cross-class gear/archetype/ability mismatches | `Non-blocking warning` (`COMPONENT_COMPATIBILITY_WARNING`) | Preserves apples-to-apples comparisons without hiding mismatches |
| Matrix combinatorial blowup | `CLI guard` (`--max-cells`, default `250`) | Prevents accidental multi-minute simulation runs |

---

## 4. Replacement Equivalence Matrix

| Old (`X`) | New (`Y`) | Behavioral Diff / Edge Cases | Parity / Gate |
| --- | --- | --- | --- |
| Hardcoded `stock_characters/*.ts` | `applyStockPresetToCreature` + `STOCK_CLASS_PRESETS` | Attributes change from `[3,2,2,1,0,0]` (sum `8`) to `[3,3,1,1,1,1]` (sum `10`); martial stock characters move from hand-picked maneuvers to first `3` compiled maneuvers per rank of their combat style; casters stay on `generic_spells` | `stock_characters.test.ts`, `creature_to_build_spec.test.ts`, negative `rg` gate on `setCharacterAttributeScaling` |
| Unconditional `resolveMageArmorDelta` | Split body armor (`!hasTableBodyArmor`) vs. buckler (`!spec.equipment.shield`) | Fixes double-stacking body armor on casters in heavy/medium/light armor; grants buckler to unarmed Monks (`punch/kick` ×2) without physical shield | `build_loader.test.ts`, `caster_parity.test.ts` |
| `generateStockBuildSpecs` round-tripping via `StockCharacters` | `generateStockBuildSpecs` calling `composeBuildSpec` directly | Avoids losing `feats` (previously hardcoded `feats: []` in `creatureToBuildSpec`) and eliminates redundant sheet setup | `creature_to_build_spec.test.ts`, `balance_diagnostics.test.ts` |

---

## 5. Helper-Body & Cross-Ref Spot-Checks

- `resolveMageArmorDelta` (`passive_mod_translator.ts:133-146`): currently computes `const hasFreeHand = spec.equipment.weapons.length === 0 && !spec.equipment.shield;` and adds `mod.armorBonus` unconditionally. Also called at line `:344` and line `:509` — verify both paths after splitting.
- `build_normalizer.ts`: `resolveEquipmentCanonicalName` already resolves canonical armor/shield/weapon names; keep `components` resolution delegated to `components/compose.ts` so `build_normalizer.ts` stays concise.
- `outliers/*.json` (e.g., `typescript/data/builds/outliers/stamina_burst.json:58-60`): still uses `"weaponMults": ["greataxe"]`, so `weaponMults` remains on `BuildEquipment` even though the component schema omits it.
- Callers of `StockCharacters` across tests (`rg`): `stock_characters.test.ts`, `combat_scenario.test.ts`, `creature_to_build_spec.test.ts`, `determine_power_scaling.test.ts`, `determine_damage_scaling.test.ts`, `explain_monster.test.ts`, `simulate_fight.test.ts`, `stock_monsters.test.ts`, `get_spell_by_name.test.ts`.
- `build_validator.ts:171-174`: `validateNormalizedBuildSpec` deletes only `rawArchetypes` and `unmappedEntries` from `cleanSpec`, so `cleanSpec.components` must also be deleted there before returning `CharacterBuildSpec`.
- `weapon_names.ts:1`: `PLURAL_WEAPONS` is currently typed `Readonly<Record<string, string>>`, so `keyof typeof PLURAL_WEAPONS` widens to `string` unless narrowed with `as const` before deriving `CanonicalWeaponName` (needed for `ranger`/`rogue` using `'smallswords'`).
- Callers of `generateStockBuildSpecs`: `balance_diagnostics.ts`, `create_stock_character.ts`, `outlier_builds.test.ts`, `balance_diagnostics.test.ts`, `creature_to_build_spec.test.ts`, `build_io_and_index.test.ts:73,111`, `compiler/corpus.test.ts:196`.
- `build_loader.test.ts:276`: asserts `"Mage Armor free-hand buckler adds +2 Armor / +1 durability."` — remains true when `bodyArmor` is `'none'` and `shield` is `'none'`.

---

## 6. Prior-Art / Cross-Repo Pitfalls

- `stock_builds_all_classes.md` already deleted checked-in `typescript/data/builds/stock/*.json` so stock builds generate on the fly; do not re-introduce checked-in stock JSON snapshots.
- Avoid putting matrix Cartesian expansion directly inside `balance_diagnostics.ts` (`1,141` lines already).

---

## 7. Key Trade-Offs, Rejected Alternatives & Maintainability Risks

- **Decisions:**
  - `focus: [a, b]` (`3/3/1/1/1/1`) over named attribute profiles (`wil_con` vs. `con_wil`) — eliminates naming drift at the cost of `+2` total starting points on stock characters.
  - Per-class `standardArchetypes` + `0..3` ordered overrides over named archetype sets (`fighter_sentinel_tactician`) — eliminates opaque composite IDs.
  - `'none' | ArmorUsageClass` tiers with `(itemRank DESC, defense DESC, durability DESC, vitalRolls DESC)` tie-breaker over manual armor lists.
  - Direct canonical weapon names (with `CanonicalWeaponName` union) and no `weaponMults` in the component schema.
  - Existing combat style / mystic sphere names + `'generic_spells'` over class-named ability presets.
  - `standardAugment` as a property of each `Augmented Maneuvers` archetype (so `EsotericWarrior` always prefers `Flurry Maneuver` regardless of style).
- **Maintainability Risks to Watch:**
  - **File-order fragility:** Taking "first `3` compiled abilities" per rank means reordering spells/maneuvers inside a sphere/style file silently changes stock builds and benchmark numbers until the follow-up curation plan replaces auto-selection with explicit curated triples.
  - **Sparse ranks:** `6` mystic spheres drop below `3` compiled spells at specific ranks, and all `9` combat styles have `0` maneuvers at even ranks (`2, 4, 6`).
  - **Ineligible standard augments:** `Flurry Maneuver` requires a strike; non-strike maneuvers from arbitrary combat styles cannot accept it and must skip with a warning rather than throw.
  - **Baseline shift:** Stock party and solo benchmarks will shift due to `[3,3,1,1,1,1]` attributes, combat-style auto-selection, and the Mage Armor/Ki Barrier fix.
- **Multi-Part LOC Headroom:**
  - `balance_diagnostics.ts`: `1141` → ~`1190` lines (minimal wiring; expansion isolated in `matrix.ts`).
  - `build_normalizer.ts`: `297` → ~`325` lines.
  - `passive_mod_translator.ts`: `533` → ~`545` lines.
- **Follow-up Plan (Out of Scope Here):** Curating ideal area / single-target damage / debuff triples for every rank of all `9` combat styles and `22` mystic spheres.

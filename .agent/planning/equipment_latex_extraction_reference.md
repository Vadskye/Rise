# Reference Ledger: Extract Equipment Stats from LaTeX & Standardize Ownership

- **Status:** Completed (uncommitted on `HEAD` `2eb90bb5e`; full `npm.cmd run verify` 12/12 PASS — 416 suites / 1,368 tests, `armor-lock`, `weapons-lock`, `validate:monsters` 144/144, `lint:latex` 92/92, Stanky `+4 (body armor)` / `14` durability / `66` HP, all 3 negative `rg` gates 0 matches)
- **Plan Date:** 2026-12-30
- **Baseline `HEAD`:** `Rise` `2eb90bb5e`; dirty tree includes active edits to `.agent/skills/project-plan/SKILL.md`, `bin/rtransfer.ps1`, `typescript/data/builds/custom/{loonette,stanky}.json`, `typescript/src/builds/*`, `typescript/src/character_sheet/{build_exporter.test,creature,sheet_worker}.ts`, `typescript/src/combat/*`, `typescript/src/compiler/{lower/feat_passive_lower.test,parser/passive_feat_rules}.ts`, `typescript/src/monsters/equipment.ts`, `typescript/src/scripts/*`; untracked `.agent/planning/{compiler_augment_and_weapon_focus_fixes,loonette_build_accuracy,species_weapon_export_and_provenance_fixes}{,_reference}.md`, `typescript/src/builds/{loonette_features.test,species_registry}.ts`, `typescript/src/combat/weapon_selection{.test,}.ts`, `typescript/src/scripts/explain_character.test.ts`.
- **Summary:** Stanky's `breastplate` compiled as `+5` durability instead of `+4` because commit `ba2cb5ec2` (*"reduce durability from armor by 1"*, 2026-08-07) updated `comprehensive_codex/Equipment.tex` (later split into `equipment/armor.tex` in `64ca82b52`) without updating `typescript/src/equipment/armor.ts` or the point-budget comments. Armor and weapon ownership is also split and duplicated across `src/equipment/`, `src/monsters/`, `creature.ts`, and `compiler_adapter.ts`. This plan introduces separate lock-verified extractors (`armor.generated.ts` + `armor.lock.json`, `weapons.generated.ts` + `weapons.lock.json`) and deletes `src/monsters/equipment.ts` while slimming `src/monsters/weapons.ts` to monster-only overlays. Retain permanently even if the paired plan is later deleted.

---

## 1. Canonical Domain / Spec Citations

| Topic / Rule | Canonical Source (`file:line`) | Current Code (`file:line`) | Status |
| --- | --- | --- | --- |
| Body armor durability (8 drifted rows) | `comprehensive_codex/equipment/armor.tex:101-121` | `typescript/src/equipment/armor.ts:103-235` | Bug — TS is `+1` above `.tex` on all body armors except `Rawhide` (missed in `ba2cb5ec2`) |
| Armor point-budget comments | `comprehensive_codex/equipment/armor.tex:100-120` | — | Stale `.tex` comments still show pre-`ba2cb5ec2` durability values (`+1`) |
| `Brigandine` item rank | `comprehensive_codex/equipment/armor.tex:112` (`2 (20 gp)`) | `typescript/src/equipment/armor.ts:182` (`1`) | Bug — TS rank stale |
| `Mail shirt` name | `comprehensive_codex/equipment/armor.tex:103` (`Mail shirt`) | `typescript/src/equipment/armor.ts:121` (`'chain shirt'`) | Drift — rename to `'mail shirt'` |
| `Rawhide` casing | `comprehensive_codex/equipment/armor.tex:105` (`Rawhide`) | `typescript/src/equipment/armor.ts:133` (`'Rawhide'`) | Minor casing drift |
| `Tower shield` Armor defense | `comprehensive_codex/equipment/armor.tex:122` (`\plus2\fn{2}`, missing footnote 2) | `armor.ts:238`, `monsters/equipment.ts:64` (`3`) | User-confirmed canonical value is `2`; drop dangling `\fn{2}` |
| `Club` tags across groups | `weapons.tex:206` (`Versatile Grip`) vs `:253` (`\tdash`) | `equipment/weapons.ts:238` (`['Versatile Grip']`) | Internal `.tex` conflict; align Simple row to `Versatile Grip` |
| `Longhammer` rank across groups | `weapons.tex:319` (`0 (1 gp)`) vs `:332` (`1 (4 gp)`) | — | Internal `.tex` conflict; align Headed Exotic row to `1 (4 gp)` |
| `Knobkerrie` tag macro | `weapons.tex:292` (`Throwing (30/60)`) | `equipment/weapons.ts:637` (`Thrown (30/60)`) | `.tex` typo; change to `\weapontag{Thrown} (30/60)` |
| `Lance` accuracy | `weapons.tex:241` (`\plus0`, `Mounted`) | `equipment/weapons.ts:314` (`accuracy: 2`) | Intentional monster assumption misplaced in core table; move `+2` to `monsters/weapons.ts` |
| `Torch` Fire tag | `weapons.tex:212`, `:258` (`\atFire`) | `equipment/weapons.ts:625` (`[]`) | Drift — capture via `elementTags: ['Fire']` |
| `Takedown bow` dual mode | `weapons.tex:287` (`1d6/1d4`, `90/270 or 60/180`) | `equipment/weapons.ts:602-607` (`1d6`, `90/270`) | Record secondary mode as `altDamageDice` / `altProjectileRange` |
| `Stanky` body armor snapshot | `typescript/data/builds/custom/stanky.json:59,520` | `explain_character` output | Snapshot expects `+4 (body armor)` (`durability: 14`, `HP: 66`); compiled was `+5` (`15`, `70`) |

## 2. Grounded Codebase Snapshot (`HEAD`)

| File | Lines | Key Symbols / Verified Behavior |
| --- | ---: | --- |
| `comprehensive_codex/equipment/armor.tex` | 259 | 13 rows in `\lcaption{Armor}` (9 body armors, 3 shields, 1 extra `Shield spikes`); `Armor Special Materials` table below (out of scope) |
| `comprehensive_codex/equipment/weapons.tex` | 474 | 125 rows across 3 tables (`Weapons`, `Exotic Weapons`, `Natural Weapons`); 113 unique base weapon names |
| `typescript/src/equipment/armor.ts` | 266 | Hand-maintained `getArmorBaseDefinition`, `getArmorMaterialDefinition`, `ArmorKind`, `ArmorUsageClass` |
| `typescript/src/equipment/weapons.ts` | 961 | Hand-maintained `StandardWeapon` enum (103 keys), `STANDARD_WEAPONS`, tag/dice/power helpers |
| `typescript/src/equipment/types.ts` | 138 | Shared `Weapon`, `WeaponTag`, re-exports `ArmorUsageClass`, `ArmorMaterial` |
| `typescript/src/monsters/equipment.ts` | 71 | Flavor-only body armor list (includes 3 non-table entries), duplicate `generateShieldProperties`, `isWeapon` |
| `typescript/src/monsters/weapons.ts` | 177 | Case-insensitive resolver, aliases (`spike`, `broad sword`), plurals (`claws`, `smallswords`, `talons`, `darts`, `fists`), hardcoded `spear`/`giant boulder` tag overrides |
| `typescript/src/scripts/extract_materials.ts` | 812 | Proven pattern reusing `computeNormalizedSha256`, `normalizeLineEndings`, `stripLatexComments` from `extract_feats.ts` |
| `typescript/src/scripts/verify.ts` | 1,289 | Already wires `feats-lock` and `materials-lock` into `ALL_GATES` and `DEFAULT_GATES` |
| `typescript/src/character_sheet/creature.ts` | 1,876 | Lines `36`, `50-57`, `259-281` (`bodyArmorToKind`, `shieldToKind`), `404-470` (`setEquipment`, `setEquippedArmorName`, `setEquippedArmorEffects`) |
| `typescript/src/builds/compiler_adapter.ts` | 862 | Lines `56`, `76-93` (`BODY_ARMOR_TO_KIND`, `SHIELD_TO_KIND`), `138-163` (`getArmorUsageClass`) |

### Symmetric Set Diffs

| Set A | Set B | `A ∩ B` | `A \ B` (only in A) | `B \ A` (only in B) |
| --- | --- | ---: | --- | --- |
| `armor.tex` `\lcaption{Armor}` | `src/equipment/armor.ts` `ArmorKind` | 12 | `Shield spikes` (extra) | *(none)* |
| `armor.tex` body armors | `src/monsters/equipment.ts` `BODY_ARMORS` | 9 | *(none)* | `mage armor`, `ki barrier`, `sanctified garb` |
| `armor.tex` shields | `src/monsters/equipment.ts` `SHIELDS` | 3 | *(none)* | *(none)* |
| `weapons.tex` unique base names | `src/equipment/weapons.ts` `STANDARD_WEAPONS` | 100 | `Arrows`, `Blunted arrows`, `Fire arrows`, `Lightning arrows`, `Longflight arrows`, `Bolts`, `Blunted bolts`, `Round bullets`, `Heartseeker arrows`, `Greatarrows`, `Repeating bolts` (11 ammo), `Claw sheath`, `Net` (all `\tdash` damage) | `Fist`, `Giant Boulder`, `Horns` (monster-only) |

## 3. Enforcement-Tier Decisions

| Concern / Invariant | Chosen Tier | Why This Tier |
| --- | --- | --- |
| `.tex` ↔ TS armor/weapon stat drift | `verify` (`armor-lock`, `weapons-lock`) | Mirrors `feats-lock` / `materials-lock`; fails fast whenever `.tex` or generated files diverge |
| Duplicate weapon rows in `weapons.tex` with differing stats | Extractor script (`parseWeaponsTex`) | Throws immediately during extraction/lock check on any future `Club`/`Longhammer`-style conflict |
| Closed `BodyArmor` / `Shield` / `ArmorKind` sets | TypeScript types + `verify` (`typecheck`) | Eliminates silent typos across builds and adapters |
| Zero remaining `monsters/equipment` or duplicate armor-map imports | `verify --negative-grep` | Deterministic exit check before closing |
| `src/generated/**` ESLint exclusion | Existing `eslint.config.mjs:30` | Already configured; no lint config changes needed |

## 4. Replacement Equivalence Matrix

| Old | New | Behavioral Diff / Edge Cases | Parity Gate |
| --- | --- | --- | --- |
| Hand-maintained `armor.ts` table | `ARMOR_DATA` from `armor.generated.ts` | Durability `-1` on 8/9 body armors; `Brigandine` rank `1→2`; `Tower shield` defense `3→2`; `Mail shirt` name `'chain shirt'→'mail shirt'`; `Rawhide` `'Rawhide'→'rawhide'` | `armor.test.ts`, `creature.test.ts`, `stanky.json` parity diff cleared |
| Hand-maintained `STANDARD_WEAPONS` | `WEAPONS_DATA` from `weapons.generated.ts` | `Lance` base acc `2→0` (monster layer retains `+2`); `Torch` gains `elementTags: ['Fire']`; `Takedown bow` records alt dice/range; `Fist`/`Giant Boulder`/`Horns` move to `monsters/weapons.ts` | `extract_weapons.test.ts`, `weapons.test.ts`, `monsters/weapons.test.ts` |
| `monsters/equipment.ts` | `src/equipment/armor.ts` + `isWeapon` in `src/monsters/weapons.ts` | `NON_TABLE_BODY_ARMORS` keeps `mage armor`/`ki barrier`/`sanctified garb` valid; `EquippedItem` typed as `string` in `equipment/types.ts` to avoid circular import | Negative `rg` gates (`0` matches) + full `verify` |
| `bodyArmorToKind` (`creature.ts`), `BODY_ARMOR_TO_KIND` (`compiler_adapter.ts`), `shieldToKind`, `SHIELD_TO_KIND` | `lookupArmorKindByName` (`src/equipment/armor.ts`) | Identical case-insensitive lookup | Negative `rg` gate + `typecheck` + `build_loader`/`compiler_adapter` tests |
| `monsters/weapons.ts` hardcoded `spear`/`giant boulder` tag overrides | Tag-filtered derivation from `WEAPONS_DATA` / `MONSTER_ONLY_WEAPONS` | `spear` still yields `['Thrown (30/60)']` (`Long`/`Versatile Grip` filtered by `formatMonsterTag`); `giant boulder` now yields `['Impact', 'Thrown (90/180)']` (3 monsters in `monsters_from_ui.ts:1542,1574,1609` gain visible `'Impact'`) | `monsters/weapons.test.ts` + `ability_adapter.test.ts` + `validate:monsters` |

## 5. Helper-Body & Cross-Ref Spot-Checks

- `monsters/weapons.ts:61-87` (`formatMonsterTag`): strips `'Versatile Grip'`, `'Maneuverable'`, `'Heavy'`, `'Light'`, `'Compact'`, `'Ammunition'`, `'Bow'`, `'Long'`; keeps `'Impact'`, `'Keen'`, `'Mounted'`, `'Parrying'`, `'Subdual'`, `'Clinch'`, `'Versatile Stance'`, `Projectile`, `Sweeping`, `Thrown`. Because `Giant Boulder` has `['Heavy', 'Impact', Thrown(90/180)]`, removing its hardcoded override will expose `'Impact'` in `getWeaponTags('giant boulder')` — verify `validate_monsters` / monster snapshot tests in Step 8.
- `creature.ts:447-470` (`setEquippedArmorEffects`): only sets `body_armor_*` properties when `bodyArmorToKind` matches; non-table entries (`mage armor`, `ki barrier`, `sanctified garb`) silently skip `setEquippedArmorEffects` (handled by archetype/feat passives). Preserved identically with `lookupArmorKindByName`.
- `creature.test.ts:149`: explicitly asserts `expect(creature.body_armor_durability).toBe(5)` for `breastplate` — must update to `4`.
- `build_loader.test.ts`, `caster_parity.test.ts`, `martial_parity.test.ts`, `materials_augments.test.ts`, `loonette_features.test.ts`, `static_passives.test.ts`: many test fixtures equip `'mail shirt'`, so durability drops `2 → 1` (`-4` HP). Check exact failures in Step 8's full `verify` run.
- `src/builds/build_normalizer.ts:27-33`: already maps `'broad sword' → 'broadsword'` and `'shield' → 'standard shield'`; keep unchanged.
- `src/generated/` is already ignored by `eslint.config.mjs:30`.
- All 12 importers of `monsters/equipment`: `creature.ts`, `build_spec_types.ts`, `build_normalizer.ts`, `build_domain_validators.ts`, `creature_to_build_spec.ts`, `build_validator.test.ts`, `caster_parity.test.ts`, `martial_parity.test.ts`, `ability_adapter.ts`, `parse_attack_effect.ts`, `weapon_selection.ts`, `explain_monster.ts`.

## 6. Prior-Art / Cross-Repo Pitfalls

- **PowerShell 5.1 `.cmd` shim `|` parsing:** `npm.cmd run verify -- --negative-grep "path=a|b"` fails through `.cmd` shims when `|` is unescaped. Invoke `npx.cmd tsx src/scripts/verify.ts ...` directly or run separate `--negative-grep` checks.
- **Circular imports (`armor.ts` ↔ `monsters/weapons.ts`):** Previously `monsters/equipment.ts` imported `monsters/weapons.ts`. Typing `EquippedItem = string` in `src/equipment/types.ts` breaks the cycle cleanly.
- **`extract_feats.ts` pure boundary:** `eslint.config.mjs` forbids `src/compiler/` from importing `extract_feats.ts` or `monsters/weapons.ts`. Neither `armor.generated.ts` nor `weapons.generated.ts` imports I/O or `extract_feats.ts`.

## 7. Key Trade-Offs & Rejected Alternatives

- **Separate lockfiles (`armor.lock.json` + `weapons.lock.json`) over single `equipment.lock.json`:** User chose separate files and two `verify.ts` gates so armor and weapon `.tex` changes checksum and regenerate independently.
- **Fix `.tex` conflicts directly over extractor overrides:** User chose fixing `Club`, `Longhammer`, `Knobkerrie`, `Tower shield`, and stale comments in `armor.tex`/`weapons.tex` so the rulebook itself is self-consistent.
- **Delete `monsters/equipment.ts`, keep slim `monsters/weapons.ts`:** Body armor has no monster-specific math, so `monsters/equipment.ts` was pure duplication; monster weapons genuinely need aliases, plural doubling, monster-only entries, and the mounted `Lance` assumption.
- **Align all stats strictly to `.tex`:** Eliminates silent drift (Stanky's `+5` → `+4` durability) instead of enshrining legacy mismatches.
- **`Armor Special Materials` deferred:** Kept hand-maintained in `src/equipment/armor.ts` to keep this plan bounded.
- **LOC headroom:** `src/equipment/armor.ts` shrinks from 266 → ~160 lines; `src/equipment/weapons.ts` shrinks from 961 → ~260 lines; `src/monsters/weapons.ts` stays ~185 lines.

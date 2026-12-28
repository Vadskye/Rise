# Reference Ledger: Stage 5g (Archetypes, `\parhead` Sub-Choices & Feats)

- **Status:** Completed (`5g-1` `bc199ab24`; `5g-2a` `b761f9c25`; `5g-2b` `6759aaf37`; `5g-3` pending commit; `53` embedded blocks deferred post-`5f-b`)
- **Plan Date:** 2026-12-27 (`5g-1` baseline `15dbfe4ae`; `5g-2a/2b/3` baseline `a7fa48dbc`)
- **Baseline `HEAD` (`5g-2a/2b/3`):** `Rise` `a7fa48dbc` (`minimize module map`); clean working tree prior to updating this ledger and adding the 3 draft plan files; `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` PASS (`eol` `518` LF files, `feats-lock` `89`/`428`/`32` `sha256=f68c42d9a830`, `typecheck` `0` errors, `lint` `0` errors / `0` warnings).
- **Summary:** Permanently retained shared Mode B reference ledger for all four Stage `5g` sub-plans:
  - `5g-1` (Done): `25` core martial archetypes (`172` rows) + `40` martial/non-magical feats (`168` `5g` rows).
  - `5g-2a` (Done): `30` caster/hybrid archetypes (`194` rows after `9326a5aaf`) + `8` `\parhead` sub-choice headers (`archetype_subchoice_lower.ts`).
  - `5g-2b` (Done): `37` remaining combat-relevant feats (`169` `5g` rows; `COMPILED_FEATS` `43 → 77`).
  - `5g-3` (Draft): `10` uncommon species archetypes (`90` rows) + Stage `5g` exit ratchet.
- **Note on `5f`:** `5f-a` (`430fbda75`) and `5f-c` (`30666e2b7`) are committed; `5f-b` (zones/barriers/sustain/attune) is pending. All `53` new embedded ability instances across `5g-2a`/`5g-2b`/`5g-3` are explicitly deferred to a single post-`5f-b` pass (`embedded_action_ref` markers, zero silent drops).

---

## 1. Canonical Domain / Spec Citations

| Topic / Rule | Canonical Source | Current Code | Status |
| --- | --- | --- | --- |
| `Battle-Scarred` Con `4/7` `+2` durability (`5g-1`) | `barbarian.ts` `RankAbility` prose | `barbarian.ts:527–541` omits Con `4/7` rider | **Bug in legacy `*Modifiers()`** (`.tex` wins) |
| `Savage Precision` `+1` Brawn defense (`5g-1`) | `barbarian.ts` `RankAbility` prose | `barbarian.ts:631–639` omits `+1` Brawn | **Bug in legacy `*Modifiers()`** (`.tex` wins) |
| `Armor Expertise` Light/Medium/Heavy tiers (`5g-1`) | `fighter.ts` `RankAbility` prose | `fighter.ts:573–582` hardcodes Light (`+10` speed) | **Intentional simplification in legacy** (`.tex` wins) |
| `Battlerager` Rage / size Large assumptions (`5g-1`) | `barbarian.ts` `RankAbility` prose | `barbarian.ts:627` assumes Rage active & size Large | **Legacy approximation** (`.tex` wins) |
| Arbitrary choice hardcodes (`Totemist`, `Sentinel`, `Tactician`, `PerfectedForm`, `JackOfAllTrades`) (`5g-1`) | Archetype prose | Legacy `*Modifiers()` picks Bear / Fortitude / Defense / Strength / Dex+Int | **Legacy approximation** (`pending_choice` in compiler) |
| `Creature.initiative` (`5g-1`) | `comprehensive_codex/Combat.tex` | `creature.ts:106,1257` (absent from `CombatantSnapshot`) | **Match** — wire on `CreaturePassiveMod` only |
| `Mage Armor` free-hand buckler durability (`5c` / `5g-2a`) | `wizard.ts:165–182` / `sorcerer.ts:35–52` prose | `wizard.ts:612–621` & `sorcerer.ts:468–475` grant `+2` durability instead of `+1` | **Bug in legacy `*Modifiers()`** (`.tex` wins; `optional_shield_armor` already models `+1`) |
| `Draconic Types` table ref (`5g-2a` / `5g-2b`) | `Feats.tex:670` (`DRAGON_TYPES_DATA`, `12` rows) | `DraconicMagic:1:Draconic Bloodline:0`, `Draconic Ancestry:1:0` emit unmapped `\trefnp`, `\columncaption`, `\columnwidth`, `\lcol` plus `\begin{columntable}`/`\begin{dtabularx}` environments (`sorcerer.ts:178,378`, `feats.generated.ts:1020`) | **Code gap** — handle layout macros and strip table blocks in `normalize.ts` |
| `Wildspell` table layout (`5g-2a`) | `sorcerer.ts` prose | `WildMagic:1:Wildspell:0` emits unmapped `\textwidth` plus table env | **Code gap** — add `\textwidth` to `NOOP_FORMATTING_MACROS` and strip table blocks in `normalize.ts` |
| `Awareness Specialization` uncompiled fixture (`5g-2b`) | `feats.generated.ts:218–226` | `build_validator.test.ts:215,240,284` currently uses `'Blood Magic'` (compiles in `5g-2b`) | **Fixture swap** — `'Blood Magic'` → `'Awareness Specialization'` (`prerequisitesRaw: 'Awareness as a trained skill.'`) |

---

## 2. Grounded Codebase Snapshot (`HEAD` `a7fa48dbc`)

| File | Lines | Key Symbols / Verified Facts |
| --- | ---: | --- |
| `typescript/src/compiler/parser/passive_parser.ts` | 199 | Thin orchestrator (`5g-1` split). |
| `typescript/src/compiler/parser/passive_embedded.ts` | 140 | `extractEmbeddedAbilities`, `resolveEmbeddedAbilitySlug`, `KNOWN_EMBEDDED_SLUGS` (`9` `5c` slugs). |
| `typescript/src/compiler/parser/passive_classifiers.ts` | 133 | `detectChoiceContainer`, `detectNonCombatAccess`. |
| `typescript/src/compiler/parser/passive_stat_rules.ts` | 579 | Declarative archetype passive rule tables (append in place per user decision; no split). |
| `typescript/src/compiler/parser/passive_feat_rules.ts` | 613 | Declarative feat feature rule tables (append in place per user decision; no split). |
| `typescript/src/compiler/normalize.ts` | 490 | `UNWRAP_FORMATTING_MACROS`, `NOOP_FORMATTING_MACROS`, `KNOWN_ABILITY_ENVIRONMENTS`. Missing `\lcol`, `\columncaption`, `\columnwidth`, `\trefnp`, `\textwidth`. |
| `typescript/src/compiler/lower/archetype_passive_lower.ts` | 332 | `STAGE_5C_ARCHETYPES` (`15`), `STAGE_5G1_ARCHETYPES` (`25`), `ARCHETYPE_EMBEDDED_ABILITIES` (`9`), `STAGE_5G1_EMBEDDED_ABILITIES` (`52`). Rejects unlisted embedded slugs at `L254`. |
| `typescript/src/compiler/lower/feat_passive_lower.ts` | 385 | `STAGE_5C_FEATS` (`8`), `STAGE_5G1_FEATS` (`40`), `EXCLUDED_FEAT_FEATURE_KEYS` (`1`), `EXCLUDED_STAGE_5G1_FEAT_KEYS` (`34`). |
| `typescript/src/compiler/lower/embedded_action_lower.ts` | 201 | `routeEmbeddedAbility`; `0/56` remaining `5g` embedded blocks compile today. |
| `typescript/src/compiler/lower/augment_lower.ts` | 281 | Strictly handles the `51` Stage `5d` rank-scaling augments. Kept separate from `archetype_subchoice_lower.ts`. |
| `typescript/src/compiler/data/combat_relevance_overrides.ts` | 255 | Lists the `8` `5g`-owned `\parhead` sub-choice keys (`owner: '5g'`). |
| `typescript/src/builds/build_validator.ts` | 699 | `COMPILED_FEATS` (`L69–113`, currently `43` feats). |
| `typescript/src/builds/martial_parity.test.ts` | 274 | `25 × 7 = 175` martial parity checks (untouched during `5g-2a/2b/3`). |
| `typescript/src/builds/martial_parity_drift.ts` | 309 | `.tex`-wins drift allowlist for `5g-1` (untouched during `5g-2a/2b/3`). |
| `typescript/src/compiler/corpus.test.ts` | 383 | `MIN_COMPILED = 869`, `MIN_MARTIAL_ARCHETYPE_ROWS = 172`, `MIN_MARTIAL_FEAT_ROWS = 168`, `MIN_CANTRIPS_PARSED = 11`, `MIN_SPELLS_PARSED = 223`. |
| `typescript/src/compiler/skill_map.test.ts` | 55 | Enforces exact **`52`** non-test `.ts` files under `src/compiler/` against `rules-compiler/MODULE_MAP.md` (`SKILL.md <= 6,500` bytes). |
| `typescript/eslint.config.mjs` | 180 | Purity & `JSON.stringify` ban (`L75–148`); no `max-lines` rule. |

### Full Stage `5g` Corpus Partition (Exact Verified Counts)

| Slice | Archetypes / Rows | Ok / Fail (on `a7fa48dbc`) | `\parhead` Sub-Choices | Feats / `5g` Rows | Embedded Blocks (`new` / `5c`) | Status |
| --- | --- | --- | --- | --- | --- | --- |
| `5g-1` | `25` martial / `172` | `172` / `0` | `0` | `40` / `168` | `52` arch + `12` feat (`5c`: `7`+`1`) | Done (`bc199ab24`) |
| `5g-2a` | `30` caster/hybrid / `194` | `194` / `0` | `8` (`ArcaneScholar` ×4, `CovenantKeeper` ×3, `Alchemist` ×1) | — | `28` new (deferred) / `3` `5c` (`contingency`, `mage_armor` ×2) | Done (`b761f9c25`) |
| `5g-2b` | — | `169` / `0` (feats) | — | `37` / `169` | `13` new (deferred) / `0` `5c` | Done (pending commit) |
| `5g-3` | `10` uncommon species / `90` | `28` / `62` | — | — | `12` new / `0` `5c` | Draft |
| **Total `5g`** | **`65` / `459`** | — | **`8`** | **`77` / `337`** (`+12` excl.-only) | **`117` new arch/feat** (`5g-1`: `64`, `5g-2a/2b/3`: `53`) | — |

### `5g-2a`: `30` Caster / Hybrid Archetypes (`197` Rows, `118` Fail, `31` Embedded)

| Source File | Count | Archetypes (`*` = in `STAGE_5C_ARCHETYPES`) | Rows | Ok | Fail | Emb |
| --- | ---: | --- | ---: | ---: | ---: | ---: |
| `cleric.ts` | 5 | `ClericDivineMagic*`, `DivineSpellMastery*`, `DomainInfluence*`, `Healer`, `Preacher` | 31 | 12 | 19 | 5 |
| `druid.ts` | 5 | `Elementalist`, `NatureMagic`, `NatureSpellMastery`, `Oakheart`, `Shifter` | 37 | 11 | 26 | 17 |
| `paladin.ts` | 5 | `DevotedParagon`, `DivineSpellExpertise`, `PaladinDivineMagic`, `StalwartGuardian`, `ZealousWarrior` | 30 | 11 | 19 | 4 |
| `sorcerer.ts` | 5 | `ArcaneSpellIntuition`, `DraconicMagic`, `InnateArcanist`, `SorcererArcaneMagic`, `WildMagic` | 33 | 14 | 19 | 1 |
| `votive.ts` | 5 | `CovenantKeeper`, `PactMagic`, `PactSpellMastery`, `PactboundWarrior`, `Soulforged` | 31 | 10 | 21 | 2 |
| `wizard.ts` | 5 | `Alchemist`, `ArcaneScholar*`, `ArcaneSpellMastery`, `SchoolSpecialist*`, `WizardArcaneMagic*` | 35 | 21 | 14 | 2 |

### `5g-2a`: `8` Combat-Relevant `\parhead` Sub-Choice Headers (`owner: '5g'`)

1. `augment:ArcaneScholar:Soulwoven Spell` (rank 2 `Scholastic Insight`) — permanent rank 1 Attune spell.
2. `augment:ArcaneScholar:Arcane Tattoo` (rank 2 `Scholastic Insight`) — `+3` Brawn/Fortitude/Reflex/Mental choice.
3. `augment:ArcaneScholar:Expanded Sphere Access` (rank 2 `Scholastic Insight`) — additional mystic sphere.
4. `augment:ArcaneScholar:Sphere Specialization` (rank 2 `Scholastic Insight`) — `+1` accuracy with chosen sphere (trade-off: lose another sphere).
5. `augment:CovenantKeeper:Covenant of Bloodforging` (rank 7 `Sacrificial Covenant++`) — Armor `+3`, durability `+5`.
6. `augment:CovenantKeeper:Covenant of Bloodsharing` (rank 7 `Sacrificial Covenant++`) — healing `3d8 + 1d8 per 2 power`.
7. `augment:CovenantKeeper:Covenant of Soulcursing` (rank 7 `Sacrificial Covenant++`) — removes Curse-effect cap.
8. `augment:Alchemist:Explosive Construction` (rank 2 `Alchemical Discovery`) — `+2` accuracy with damaging alchemical items, backlash on `1`/`2`.

### `5g-2b`: `37` Remaining Feats (`169` `5g` Rows, `60` Ok, `109` Fail, `13` Embedded)

- **`21` `Sphere Focus:*` feats (`94` rows; `Pyromancy*` already in `5c`):** `Aeromancy` (4), `Aquamancy` (5), `Astromancy` (4), `Channel Divinity` (4), `Chronomancy` (4), `Cryomancy` (4), `Electromancy` (6), `Enchantment` (5), `Fabrication` (5), `Photomancy` (4), `Polymorph` (4), `Prayer` (4), `Pyromancy*` (7), `Revelation` (4), `Telekinesis` (4), `Terramancy` (5), `Thaumaturgy` (4), `Toxicology` (4), `Umbramancy` (4), `Verdamancy` (4), `Vivimancy` (5).
- **`3` Ancestry feats (`14` rows):** `Barbaric Ancestry` (5), `Celestial Ancestry` (3; `2` excl.), `Draconic Ancestry` (6).
- **`13` other caster/magical feats (`61` rows; `2` already in `5c`):** `Blood Magic` (4), `Boongiver` (4), `Entropist` (4), `Fateweaver` (4), `Mental Magic` (5), `Mystic Archer` (4), `Mystic Synthesist*` (5), `Prepared Spellcasting*` (6), `Spellsword` (6), `Spellwarped` (8 — repeated `Spell Rank` at lvls `3,6,9,12,15,18,21`), `Telepath` (1; `5` excl.), `Twinhand Spellcaster` (4), `Wardweaver` (6).
- **`12` excluded-only feats (never enter `COMPILED_FEATS`):** `Awareness Specialization`, `Craft Specialization`, `Creature Handling Specialization`, `Deception Specialization`, `Devices Specialization`, `Disguise Specialization`, `Legacy Item`, `Might Specialization`, `Perform Specialization`, `Persuasion Specialization`, `Sleight of Hand Specialization`, `Social Insight Specialization`.

### `5g-3`: `10` Uncommon Species Archetypes (`90` Rows, `28` Ok, `62` Fail, `12` Embedded)

`automaton.ts` (7, 1 emb), `dragon.ts` (10, 2 emb), `dryad.ts` (8, 1 emb), `harpy.ts` (9, 2 emb), `incarnation.ts` (7, 1 emb), `naiad.ts` (9, 0 emb), `oozeborn.ts` (12, 1 emb), `treant.ts` (8, 1 emb), `troll.ts` (10, 0 emb), `vampire.ts` (10, 3 emb).

### Complete Inventory of `53` Deferred Embedded Instances (`+ 3` `5c` Instances)

- **`5g-2a` (`28` new; `3` `5c` retained):** `exchange_soul_fragment`, `exchange_vitality`, `miracle`, `elemental_infusion`, `elemental_control` (`magicalsustainability`), `divine_aid`, `vital_restoration`, `revivify`, `denounce_the_heathens` (`activeability`), `form_of_the_bear`, `form_of_the_bull`, `form_of_the_constrictor`, `form_of_the_fish`, `form_of_the_hawk`, `form_of_the_hound`, `form_of_the_monkey`, `form_of_the_rat`, `form_of_the_viper`, `form_of_the_wolf`, `myriad_form`, `photosynthesis`, `plantspeaker`, `shift_body` (`magicalattuneability`), `shifting_claw`, `lay_on_hands`, `smite`, `detect_anathema`, `pass_judgment`. _(Already handled in `5c`: `contingency`, `mage_armor` ×2.)_
- **`5g-2b` (`13` new):** `ancestral_battlecry`, `share_boon` (`magicaltriggeredability`), `celestial_benevolence`, `scouring_light` (`magicalsustainability`), `draconic_breath` (`activeability`), `sudden_entropy`, `fateseal`, `imbue_projectile` (`magicalattuneability`), `spellstrike`, `violent_hand`, `countermagic`, `mindbreak`, `twinspell`.
- **`5g-3` (`12` new):** `sharpening_slash` (`activeability`), `dragon_breath` (`activeability`), `consume_wealth`, `fey_charm` (`magicalsustainability`), `luring_song`, `siren_song` (`magicalsustainability`), `essence_spike`, `ingest_object` (`activeability`), `animate_plants`, `charming_gaze` (`magicalsustainability`), `creature_of_the_night` (`magicalattuneability`), `dominating_gaze`.

---

## 3. Enforcement-Tier Decisions

| Concern / Invariant | Chosen Tier | Why This Tier |
| --- | --- | --- |
| `src/compiler/` purity & `JSON.stringify` ban | `ESLint/verify` (`eslint.config.mjs:75–148`) | Blocks Node/combat/builds leaks automatically |
| Pure module map 1:1 with `MODULE_MAP.md` | `Script/verify` (`skill_map.test.ts`) | Fails CI immediately on undocumented files (`52 → 53`) |
| `172` martial + `197` caster + `90` species + `8` sub-choice + `337` feat rows | `Script/verify` (`corpus.test.ts`) | Monotonic ratchet prevents silent coverage regression |
| `.tex`-wins legacy drift allowlists | `Script/verify` (`martial_parity.test.ts`, `caster_parity.test.ts`, `species_parity.test.ts`) | Fails on unlisted diffs and stale drift rows |
| `COMPILED_FEATS` warning suppression (`43 → 77`) | `Script/verify` (`build_validator.test.ts`) | Fixture swap `'Blood Magic'` → `'Awareness Specialization'` |

---

## 4. Replacement Equivalence Matrix

`N/A — no legacy runtime code deleted in Stage 5g.` (`*Modifiers()`, `parse_attack_effect.ts`, and `parse_archetype_active_ability.ts` remain as read-only oracle until Stage `5h`.)

---

## 5. Helper-Body & Cross-Ref Spot-Checks

- `build_loader.ts:265`: calls `creature.resetActiveAbilities()` after `applyModifiers()` on both legacy and compiled paths — `addSpell()`/`addManeuver()` grants are excluded from static parity; `stock_characters/*.ts` active-ability grants are verified in `5h`.
- `archetype_passive_lower.ts:254`: currently rejects any embedded slug not in `ARCHETYPE_EMBEDDED_ABILITIES` (`9`) or `STAGE_5G1_EMBEDDED_ABILITIES` (`52`); extend by importing the single-source `STAGE_5G2A_DEFERRED_SLUGS` (`28`) from `embedded_action_lower.ts` (and similarly for `5g-3`'s `12` slugs).
- `skill_map.test.ts`: asserts `actualFiles` under `src/compiler/` matches `MODULE_MAP.md` (currently `52`), **not** `SKILL.md` (`<= 6,500` bytes).
- `build_validator.test.ts:215,240,284`: asserts `'Blood Magic'` emits `['UNCOMPILED_FEAT', 'FEAT_PREREQUISITE_UNPARSED']` (`COMPILED_FEATS.size` at `L237`); swap to `'Awareness Specialization'` (`Skill`, non-empty `prerequisitesRaw`, excluded-only).
- Live diagnostics: regenerate failing `archetype`/`feat_feature` rows via a scratch `.ts` script (`npx.cmd tsx --tsconfig tsconfig.json <scratch-path>` from `typescript/`) calling `runRulesAudit({ corpus })` + `compileArchetypePassive` / `compileFeatFeature` (do **not** use `audit:rules -- --corpus <archetype|feat_feature> --unparsed`: `audit_rules_unparsed.ts` ignores non-active-ability corpora and returns `0/0`; do not depend on ephemeral `%TEMP%` files).
- `frontends.ts:351,414–428`: `extractArchetypeFeatureUnits()` filters `\parhead` headers via `AUGMENT_TITLE_PATTERN = /\b(?:maneuver|spell|cantrip)\b/i` (only `1/8` `5g` headers); extract all `8` via `splitParheadSections()` + `buildAugmentUnitKey()`. Note `wizard.ts:240` includes `\nonsectionlabel{Sphere Specialization}` and a `"Choose a a"` typo.

---

## 6. Prior-Art / Cross-Repo Pitfalls

- **`5g-1` `embedded_action_ref` pattern:** Deferring embedded blocks via explicit `embedded_action_ref` (`status: 'unsupported_engine_gap'`, `reasonCode: 'UNPARSED_CLAUSE'`) keeps surrounding passive prose strictly compiled while guaranteeing zero silent drops until post-`5f-b` revisited compilation.
- **No pre-split of `passive_stat_rules.ts` / `passive_feat_rules.ts`:** Per user design decision, append declarative lookup tables directly in place to avoid module map churn; keep rules table-driven and readable.
- **`5d` `skill_map.test.ts` lockstep rule:** Update `MODULE_MAP.md` and `skill_map.test.ts` (`52 → 53`) in the exact step adding `archetype_subchoice_lower.ts`.

---

## 7. Key Trade-Offs, Rejected Alternatives & Multi-Part Headroom

- **Three sub-plans (`5g-2a`, `5g-2b`, `5g-3`) sharing one ledger:** Keeps each plan `<= 6` steps / `<= ~300` lines and cleanly separates caster+`\parhead` sub-choices, feats (`COMPILED_FEATS` cutover), and uncommon species.
- **Dedicated `archetype_subchoice_lower.ts` (`compileArchetypeSubChoice()`):** Avoids polluting `augment_lower.ts` (`51` rank-scaling augments) and avoids the misleading "non-augment" label.
- **Defer all `53` new embedded instances until post-`5f-b`:** Avoids duplicating spell/sustain/attune/zone work while `5f-b` is still unlanded.
- **Separate parity suites & temporary `STAGE_*` sets:** Keeps `5g-1`'s `martial_parity.test.ts` (`175` checks) and `5c` test assertions untouched; Stage `5h` unifies all `STAGE_*` sets and retires `*Modifiers()`.
- **Multi-Part Cross-Doc Sync:** `rules_compiler_plan.md` Stage `5g` status syncs at `5g-3` exit (recording `5g` complete minus post-`5f-b` embedded pass).

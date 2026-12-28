# Reference Ledger: Stage 5f — Broad Active Spells & Cantrips (`978`)

- **Status:** In progress (`5f-a` + `5f-b`/`5f-c` foundations complete; focused cluster pass raised spells from `212` → `297` parsed, `11/11` cantrips, `308/926` total parsed, `247` complete, `618` unparsed remaining; `MIN_SPELLS_PARSED = 308`, `MIN_COMPILED = 1360`)
- **Plan Date:** 2026-12-27
- **Baseline `HEAD`:** `Rise` `bc199ab24` (working tree clean prior to adding the 4 untracked Stage `5f` plan files)
- **Baseline Gate:** `npm.cmd --prefix typescript run verify -- --gates eol,feats-lock,typecheck,lint` → `eol` PASS (`490` baseline LF files; `494` with the 4 untracked plan files), `feats-lock` PASS (`89` feats, `428` features, `32` embedded abilities, `sha256=f68c42d9a830`), `typecheck` PASS (`0` errors on `tsconfig.json` & `tsconfig.test.json`), `lint` PASS (`0` errors, `0` warnings).
- **Summary:** Shared Mode B reference ledger for the 3 sequential Stage `5f` sub-plans (`5f-a` foundations/unified `functionsLike`/instant attacks & debuffs, `5f-b` zones/walls/barriers/hazards/poisons/sustain/attune, `5f-c` remaining spheres/movement/summons/niche & full `927` ratchet). Covers all `21` cantrips (`11` combat-relevant, `10` excluded) and `957` spells (`916` combat-relevant, `41` excluded) across `23` mystic sphere modules (`169` rituals remain excluded), plus unifying the `13` maneuver `functionsLike` deltas onto the same structured delta merger. Retain permanently even if sub-plan files are later deleted.

---

## 1. Canonical Domain / Spec Citations

| Topic / Rule | Canonical Source (`file:line`) | Current Code (`file:line`) | Status (Match / Bug / Intentional) |
| --- | --- | --- | --- |
| `\damagerankeight` / `nine` / `ten` macros | `lib/damage.tex:74,83,92` | `typescript/src/abilities/mystic_spheres/nonsphere_spells.ts:7` (`rankWords` ends at `'eight'`) | **Bug** — `rank=8`/`9` single-target bolts compute `damageRank = rank + 1` (`9`/`10`), emitting `\damagerankundefined` for `8` spells (`Armor`/`Brawn`/`Fortitude`/`Mental Bolt` Ranks `8`–`9`). Fix by adding `'nine', 'ten'` to `rankWords`. |
| `createAreaSpell` (`Reflex Cone Rank 1–9`) | `lib/damage.tex` & `nonsphere_spells.ts:25-37` | `damageRank = rank - 1` (`0..8`), omits `extraDamage` doubling line | **Intentional** — never emits `\damagerankundefined`; do not modify `createAreaSpell` during Stage `5f`. |
| `Greater Fabricate Trinket` base lookup | `typescript/src/abilities/mystic_spheres/fabrication.ts:35-44` | `functionsLike: { name: 'fabricate trinket', exceptThat: '...' }` (omits `abilityType: 'cantrip'`) | **Bug** — `fabricate trinket` is a cantrip; `resolveFunctionsLike` defaults target kind to caller kind (`'spell'`), producing `MISSING_BASE_ABILITY`. |
| `Mighty Distant Hand` base lookup | `typescript/src/abilities/mystic_spheres/telekinesis.ts:38-49` | `functionsLike: { name: 'distant hand', exceptThat: '...' }` (omits `abilityType: 'cantrip'`) | **Bug** — `distant hand` is a cantrip; resolver emits `MISSING_BASE_ABILITY` on excluded non-combat spell. |
| `type` field (`Attune` / `Sustain`) forms | `typescript/src/abilities/active_abilities.ts:93-101` | `typescript/src/compiler/parser/sentence_segmenter.ts:38-39` (`TYPE_SUSTAIN_RE`, `TYPE_ATTUNE_RE`) | **Code gap** — `ActiveAbilityDurationType` already includes `Attune (deep)`, `Attune (target)`, `Attune (deep, target)`, `Sustain (attunable, minor)`, and `Sustain (attunable, standard)`, all missing from `sentence_segmenter.ts` and `IrDurationType`. |
| `cost` field (`BARRIER_COOLDOWN`, stamina, ice crystal) | `typescript/src/abilities/constants.ts`, `cryomancy.ts:6-7`, `prayer.ts:240`, `polymorph.ts:324`, `chronomancy.ts:413` | `typescript/src/compiler/parser/sentence_segmenter.ts:34-37` | **Code gap** — handles `N stamina` / `no move` / `see text` only; misses barrier cooldown (`27×`), target/each-target/creature stamina (`12+×`), ice crystal (`9×`, incl. `cryomancy.ts:6-7` double period), brief/short-rest cooldown, dazed+cooldown, optional stamina-for-minor, environmental prereqs (`4×`), and vital wound (`1×`). |
| Universal Mystic Sphere targeting/defense | `typescript/src/abilities/mystic_spheres/universal.ts:6-129` | `5` spells (`Mystic Bolt`, `Chaotic Bolt`, `Mighty Mystic Bolt`, `Mystic Blast`, `Mighty Mystic Blast`) | **Intentional generic spec** — defense/tags depend on the sphere chosen when learned; classify cleanly with `genericSphereChoice: true` without inventing a fixed sphere defense. |
| `Universal Insight` non-combat candidate | `typescript/src/abilities/mystic_spheres/revelation.ts:242` | `"You gain a +1 enhancement bonus to all skills."` | **Review item** — lives in `Revelation` (not `Universal`); review in `5f-c` Step 3 for `combat_relevance_overrides.ts` exclusion if purely non-combat. |
| Rule-of-Two Escape Hatch Gate | `typescript/src/compiler/escape_hatches.ts:47-68` | `ESCAPE_HATCH_REGISTRY` (`2` entries: `maneuver:two-weapon rend`, `spell:delayed fireball`) | **Match** — max `1` entry per `EscapeHatchCategory`; do not add duplicate-category hatches in `5f`. |

---

## 2. Grounded Codebase Snapshot (`HEAD` `bc199ab24`)

### Key Compiler & Adapter Files

| File | Lines | Key Symbols / Verified Behavior |
| --- | ---: | --- |
| `typescript/src/compiler/parser/ability_parser.ts` | `1174` | Monolith: interfaces (`47–256`), helpers (`269–467`; `pushUniqueExertion:354`, `applyBoilerplateConstant:452`), `foldClauseItem` (`468–980`), `buildParsedAbility` (`981–1132`), `parseActiveAbility` (`1133–1174`). Export `AbilityCostSpec`, `AbilityTypeSpec`, `ClauseSection` preserved at `:42`. |
| `typescript/src/builds/compiler_adapter.ts` | `801` | `IR_DURATION_TO_ABILITY_DURATION` (`:93-101`) is an exhaustive `Record<IrDurationType, ActiveAbilityDurationType | undefined>`. Must stay in lockstep with `IrDurationType`. |
| `typescript/src/compiler/pattern_dsl.ts` | `650` | Load-time-validated slot pattern DSL (`createPatternRegistry`, `createPatternBuilder`). Rejects duplicates, literal prefixes, finite-enum overlaps, and unflagged optionals. |
| `typescript/src/compiler/parser/patterns/shared.ts` | `521` | Holds `ParsedDamageFormula` (`:162`), `ParsedClauseItem`, enum sets, and `pat` builder. |
| `typescript/src/compiler/normalize.ts` | `490` | Layer 0 LaTeX normalizer; `DAMAGE_RANKS` (`55–66`) defines `zero`–`ten`; converts `'one'` → `'1'` (`:217`). |
| `typescript/src/compiler/lower/action_lower.ts` | `474` | `lowerSelfBuffAbility` (`:309-315`) maps `durationType` → `effectDuration`; `lowerActiveAbility` (`:394-427`) fails closed; `compileActiveAbility` (`:431`). |
| `typescript/src/compiler/frontends.ts` | `444` | `extractAbilityUnit` (`88–180`) already resolves `functionsLike` and populates `metadata.functionsLikeBase` + `metadata.exceptThatChain` (`:116`), yet appends `Except that: ${delta}` to `rawText`. |
| `typescript/src/compiler/lower/action_support_lower.ts` | `275` | `resolveUsageTime`, `resolveDurationType` (`:47-66`), `failActionResult`, `extractSpatialRiders`, `lowerHealAbility`. Imports `AbilityTypeSpec` from `ability_parser.ts:17`. |
| `typescript/src/compiler/lower/ir.ts` | `268` | `IrDurationType` (`:21-26`), `SpatialControlRider` (`:29-46`; no exhaustive switches outside `ability_parser.ts:292-352` and `action_support_lower.ts:96-140`). |
| `typescript/src/compiler/resolve_functions_like.ts` | `268` | Immutable case-insensitive `buildAbilityIndex` + `resolveFunctionsLike` with cycle guard and `MISSING_BASE_ABILITY`. |
| `typescript/src/compiler/parser/sentence_segmenter.ts` | `196` | `stripHeaderMetadata`, `segmentSentences`, abbreviation-aware splitting (`vs`, `ft`, `lb`, `lbs`, `e.g`, `i.e`). |
| `typescript/src/compiler/escape_hatches.ts` | `178` | Immutable `ESCAPE_HATCH_REGISTRY` (`2` entries), `evaluateEscapeHatches`, `findRuleOfTwoCandidates`. |
| `typescript/src/compiler/types.ts` | `80` | Closed `CompileStatus`, `CompileReasonCode` (`:23-32`, currently `10` variants), and `UnitMetadataValue` (`:55`, already includes `string`). |
| `typescript/src/compiler/parser/clause_patterns.ts` | `66` | Single combined `activeAbilityRegistry` over 9 pattern files (`core_attack_defense`, 7 `maneuver_*`, `spell_buffs`). |
| `typescript/src/compiler/parser/patterns/spell_buffs.ts` | `325` | Existing spell damage/buff/reactive/delayed patterns from Stage `5c`. |
| `typescript/src/compiler/skill_map.test.ts` | `44` | Asserts 1:1 parity between `rules-compiler/SKILL.md` Module Map and non-test `.ts` files under `src/compiler/` (currently **`41`**). |
| `typescript/src/compiler/corpus.test.ts` | `351` | Ratchet currently at `MIN_COMPILED = 744`, `MIN_MANEUVERS_PARSED = 302`, `MIN_MANEUVERS_COMPLETE = 301`, `MAX_MANEUVERS_ENGINE_GAP = 1`, `MAX_ESCAPE_HATCHES = 2`. |
| `typescript/src/scripts/audit_rules.ts` | `1460` | `ClassifiedUnit` (`:80-89`, currently omits `metadata`), `classifyAbilityUnit` (`:441`), `extractSingleAbility` (`:465-500`). |
| `typescript/src/scripts/audit_rules_unparsed.ts` | `135` | `--unparsed` helper calling `parseActiveAbility(unit.normalizedText, unit.unitKey)` at `:65`. |
| `typescript/src/scripts/audit_rules.test.ts` | — | Locks `excludedFunctionsLikeGaps` length `2` (`:45`) and `damagerankUndefined` present with `count > 0` (`:84-91`). |

### Live Stage `5f` Corpus Inventory (Verified `bc199ab24`)

- **Totals:** `978` total (`21` cantrips + `957` spells) → **`927` combat-relevant** (`11` cantrips + `916` spells), `51` `excluded_non_combat` (`10` cantrips + `41` spells), `0` unclassified, `0` duplicate keys.
- **Current parse baseline:** `63 / 927` parsed (`6.8%`), **`864` failing** (`0/11` cantrips, `63/916` spells; `390/448` with `.attack`, `474/479` without `.attack`, `135/136` with `functionsLike`).
- **Ranks (`5f` combat-relevant):** `cantrip:none=11`, `spell:1=154`, `spell:2=134`, `spell:3=129`, `spell:4=151`, `spell:5=117`, `spell:6=117`, `spell:7=104`, `spell:8=5`, `spell:9=5`.
- **Attack subfields (`448` `.attack` spells):** `crit=172`, `injury=72`, `miss=6`, `halfOnMiss=124`.
- **`functionsLike` (`136` combat-relevant spells + `13` maneuvers = `149` total):**
  - Spells: `136/136` resolve cleanly (`0` missing, `0` chained, all `baseKind: 'spell'`, `0` caller `.effect`, `0` caller `.attack`, `6` `mass: true` changing `Attune` → `Attune (target)`, `0` `oneYear: true`, `130` `exceptThat`).
  - Maneuvers (`13`): `dirty_fighting.ts` (`:69,85,100,179,211,226,241,324` ×8), `flurry_of_blows.ts:167` ×1, `mobile_hunter.ts:275` ×1, `unbreakable_defense.ts` (`:23,37,52` ×3).
- **`type` field exact distribution (`927`):** `(instant)=559`, `Attune=146`, `Attune (deep)=57`, `Sustain (attunable, minor)=54`, `Sustain (minor)=38`, `Sustain (standard)=38`, `Attune (target)=22`, `Sustain (attunable, standard)=12`, `Attune (deep, target)=1`.
- **`cost` field (`81` spells):** `27×` barrier cooldown, `12×` `One stamina.`, `12×` `One stamina from the target.`, `5×` optional ice crystal, `3×` brief cooldown, `3×` `See text.`, `2×` dazed+brief cooldown, `2×` optional 1 stamina for minor action, `2×` optional ice crystal + barrier cooldown, `2×` `One ice crystal.`, `4×` environmental/position prereqs, `1×` vital wound cost (plus `from each target`, `if it is a creature`, and short-rest dazed variants).
- **11 combat-relevant cantrips:** `Feather Fall` (Aeromancy), `Aquatic Freedom` (Aquamancy), `Instant Reversal -- Attack` (Chronomancy), `Crystal Growth` (Cryomancy), `Spark` (Electromancy), `Natural Weapon` (Polymorph), `Fortifying Boon` (Prayer), `Rocky Carapace` (Terramancy), `Intensify Poison` (Toxicology), `Bramblepatch` (Verdamancy), `Flow of Life` (Vivimancy).

### Per-Sphere Breakdown (`23` Modules)

| Sphere | Total | Combat | Excl | Parsed | Unparsed | `.attack` | `fnLike` | Sustain | Attune | Instant |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Aeromancy | 46 | 44 | 2 | 2 | 42 | 26 | 2 | 7 | 10 | 27 |
| Aquamancy | 50 | 48 | 2 | 0 | 48 | 21 | 7 | 11 | 13 | 24 |
| Astromancy | 43 | 32 | 11 | 0 | 32 | 18 | 2 | 4 | 11 | 17 |
| Channel Divinity | 41 | 40 | 1 | 7 | 33 | 19 | 2 | 3 | 14 | 23 |
| Chronomancy | 41 | 39 | 2 | 1 | 38 | 7 | 4 | 9 | 10 | 20 |
| Cryomancy | 43 | 42 | 1 | 0 | 42 | 24 | 4 | 7 | 10 | 25 |
| Electromancy | 43 | 42 | 1 | 3 | 39 | 22 | 8 | 3 | 12 | 27 |
| Enchantment | 39 | 37 | 2 | 1 | 36 | 27 | 4 | 4 | 10 | 23 |
| Fabrication | 53 | 49 | 4 | 0 | 49 | 19 | 19 | 18 | 6 | 25 |
| Photomancy | 42 | 36 | 6 | 0 | 36 | 21 | 4 | 6 | 7 | 23 |
| Polymorph | 46 | 43 | 3 | 1 | 42 | 13 | 6 | 5 | 10 | 28 |
| Prayer | 37 | 37 | 0 | 0 | 37 | 6 | 3 | 0 | 11 | 26 |
| Pyromancy | 49 | 48 | 1 | 7 | 41 | 32 | 12 | 3 | 15 | 30 |
| Revelation | 40 | 34 | 6 | 1 | 33 | 6 | 5 | 1 | 17 | 16 |
| Telekinesis | 45 | 41 | 4 | 0 | 41 | 21 | 6 | 8 | 8 | 25 |
| Terramancy | 49 | 49 | 0 | 0 | 49 | 18 | 10 | 13 | 15 | 21 |
| Thaumaturgy | 39 | 38 | 1 | 1 | 37 | 14 | 6 | 12 | 10 | 16 |
| Toxicology | 40 | 40 | 0 | 0 | 40 | 21 | 7 | 7 | 9 | 24 |
| Umbramancy | 45 | 41 | 4 | 0 | 41 | 16 | 7 | 9 | 8 | 24 |
| Verdamancy | 46 | 46 | 0 | 0 | 46 | 22 | 11 | 9 | 8 | 29 |
| Vivimancy | 49 | 49 | 0 | 2 | 47 | 25 | 7 | 3 | 12 | 34 |
| Universal | 5 | 5 | 0 | 0 | 5 | 5 | 0 | 0 | 0 | 5 |
| Non-Sphere Spells | 47 | 47 | 0 | 37 | 10 | 45 | 0 | 0 | 0 | 47 |

### Non-Exclusive Mechanic / Gap Prevalence (Normalized Text Regex Survey)

| Family | Matching Units | Handling Strategy (`CompileReasonCode`) |
| --- | ---: | --- |
| `zone_hazard` | `82` | Parse cleanly; unmodeled persistent zones → `MISSING_HOOK_ZONE_BARRIER`. |
| `reactive_retaliate` | `69` | Lower supported reactive attacks; unmodeled trigger predicates → `MISSING_HOOK_RETALIATION`. |
| `repeat_escalate` | `59` | Parse cleanly; unmodeled repeating/escalating ticks → `MISSING_HOOK_ZONE_BARRIER` or `MISSING_HOOK_DELAYED_DMG`. |
| `no_somatic_free_hand` | `57` | Parse as structured casting metadata (no engine hook needed). |
| `env_condition` | `56` | Parse as structured environmental prerequisite/bonus metadata. |
| `non_combat_clause` | `54` | Parse non-combat clause; emit `NON_COMBAT_CLAUSE` gap only when no combat effect exists (review `combat_relevance_overrides.ts`). |
| `push_fling_pull` | `52` | Reuse/extend `SpatialControlRider` (`fling_feet`, `push_or_pull_feet`, `teleport_feet`). |
| `delayed_detonate` | `42` | Reuse `delayed_damage` hook or emit `MISSING_HOOK_DELAYED_DMG`. |
| `illusion_charm_fear` | `36` | Parse effects; unmodeled illusion/social resolution → `MISSING_HOOK_ILLUSION_SOCIAL`. |
| `wall_barrier_hp` | `33` | Parse HP/blocking metadata; emit `MISSING_HOOK_ZONE_BARRIER`. |
| `heal_wound_cleanse` | `31` | Reuse `lowerHealAbility` / `removeConditions`; unmodeled conditional cures → `MISSING_HOOK_HEAL_WOUND`. |
| `flight_swim_glide` | `29` | Parse movement-mode grant; unmodeled 3D flight/swim simulation → `MISSING_HOOK_MOVEMENT_MODE`. |
| `summon_companion` | `26` | Parse summon block; emit `MISSING_HOOK_SUMMON`. |
| `polymorph_natural` | `22` | Parse form/natural-weapon grant; emit `MISSING_HOOK_POLYMORPH`. |
| `poison_stage` | `18` | Parse poison accuracy/stage delta; emit `MISSING_HOOK_POISON_STAGE`. |

---

## 3. Enforcement-Tier Decisions

| Concern / Invariant | Chosen Tier | Why This Tier |
| --- | --- | --- |
| `src/compiler/` purity & acyclic DAG | `ESLint/Type/Script/verify` | Locked by `typescript/eslint.config.mjs:75-148`; zero Node/I/O/combat imports. |
| Module map 1:1 parity (`41 → 44 → 45 → 46 → 47 → 48 → 49 → 50 → 51 → 52`) | `ESLint/Type/Script/verify` | Enforced by `src/compiler/skill_map.test.ts` on every `verify` run. |
| Pattern collisions / prefix shadowing | `ESLint/Type/Script/verify` | Load-time checks in `createPatternRegistry` (`pattern_dsl.ts`) reject collisions across `activeAbilityRegistry`. |
| Monotonic spell/cantrip coverage ratchet | `ESLint/Type/Script/verify` | Enforced by `src/compiler/corpus.test.ts`. |
| Rule-of-Two escape-hatch discipline | `ESLint/Type/Script/verify` | `findRuleOfTwoCandidates` asserted empty in `corpus.test.ts` and surfaced in `audit:rules`. |
| `\damagerankundefined` & excluded `functionsLike` regressions | `ESLint/Type/Script/verify` | Runtime `audit_rules.test.ts` assertions (literal `rg` cannot catch runtime template generation). |

---

## 4. Replacement Equivalence Matrix

| Old (`X`) | New (`Y`) | Behavioral Diff / Edge Cases | Golden Snapshot / Parity Gate |
| --- | --- | --- | --- |
| Flattened `Except that: ${delta}` raw prose appended in `extractAbilityUnit` | Unified structured `functionsLike` base-AST + `exceptThat` delta merger (`parser/functions_like_delta.ts`) across spells, cantrips, **and** all `13` maneuvers | Caller `rank`, `tags`, `roles`, `name`, `cost`, `type` (incl. `6` `mass: true` spells `Attune` → `Attune (target)`), and `exceptThatChain` are applied explicitly without re-parsing `Except that:` as normal body prose; `base` is parsed once. | Unit tests for all spell `exceptThat` families + all `13` maneuver `functionsLike` units (`dirty_fighting.ts` ×8, `flurry_of_blows.ts`, `mobile_hunter.ts`, `unbreakable_defense.ts` ×3) + `corpus.test.ts` (`301/302` maneuvers unchanged) + general lowering regressions (`Fire Shield`, `Arcane Surge`, `Haste`, `Delayed Fireball`, none of which use `functionsLike`). |
| Monolithic `parser/ability_parser.ts` (`1174L`) | `parser/ability_parser_types.ts` + `parser/ability_parser_helpers.ts` + `parser/ability_clause_folder.ts` + slim `parser/ability_parser.ts` | Zero behavioral change; one-way acyclic DAG (`ability_parser` → `ability_clause_folder` → `ability_parser_helpers` → `ability_parser_types`); all public exports (`AbilityCostSpec`, `AbilityTypeSpec`, `ClauseSection`, `ParsedAbility`, `parseActiveAbility`, `foldClauseItem`) preserved on `ability_parser.ts`. | Full maneuver (`301/302`), Stage `5c` outlier, and `corpus.test.ts` suites pass unchanged before adding spell patterns. |

---

## 5. Helper-Body & Cross-Ref Spot-Checks

- `extractAbilityUnit` (`src/compiler/frontends.ts:88-180`): calls `resolveFunctionsLike(index, kind, ability)` when `index` is passed, sets `metadata.functionsLikeBase` and `metadata.exceptThatChain` (`:116`), falls back `ability.cost`/`ability.type` to `base.cost`/`base.type`, and appends `Except that: ${delta}` to `rawText`. `UnitMetadataValue` (`types.ts:55`) already permits `string`.
- `audit_rules_unparsed.ts:65`: invokes `parseActiveAbility(unit.normalizedText, unit.unitKey)` without `metadata`; `ClassifiedUnit` (`audit_rules.ts:80-89`) currently omits `metadata` and must carry it through in `5f-a` Step 3.
- `extractAbilityUnit` callers (`15` call sites across `src/`): `corpus.test.ts:200`, `frontends.ts:205`, `compiler_adapter.ts:773,780,785`, `audit_rules.ts:489`, plus 6 maneuver parser tests, `frontends.test.ts`, and `action_lower.test.ts`.
- `action_lower.ts:310-315`: `lowerSelfBuffAbility` maps `durationType` → `'attuned' | 'sustained' | 'fixed'`; must include `'attune_target'`, `'attune_deep_target'`, `'sustain_attunable_minor'`, and `'sustain_attunable_standard'`.
- `action_lower.ts:394-427`: `lowerActiveAbility` fails closed on non-attack/non-heal/non-buff payloads; `compileActiveAbility` (`:431`) is called by `compile_build.ts:107` and `5` maneuver test suites.
- `compiler_adapter.ts:93-101`: `IR_DURATION_TO_ABILITY_DURATION` is exhaustive over `IrDurationType`.
- `ability_parser.ts:354,452`: `pushUniqueExertion` is called by both `foldClauseItem` (`:603`) and `buildParsedAbility` (`:1071,1073`); `applyBoilerplateConstant` is called by both `foldClauseItem` (`:849,912`) and `parseActiveAbility` (`:1154`) — both belong in `ability_parser_helpers.ts`.
- `audit_rules.test.ts:45,84-91`: asserts `excludedFunctionsLikeGaps` has length `2` and `damagerankUndefined` is defined with `count > 0` — both invert when Step 1 fixes the 3 bugs.
- `combat_relevance_overrides.ts`: currently contains **0** `spell:` or `cantrip:` entries.
- `lib/damage.tex:74,83,92`: confirms `\damagerankeight`, `\damageranknine`, and `\damagerankten` exist canonically; `normalize.ts:55-66` already maps `zero`–`ten`.

---

## 6. Prior-Art / Cross-Repo Pitfalls

- **Stage `5e` (maneuvers):** Combining all patterns into one load-time-validated `activeAbilityRegistry` eliminated silent cross-registry shadowing; reuse that exact pattern for every new `parser/patterns/spell_*.ts` file.
- **Dynamic macro generation trap:** `\damagerankundefined` is constructed at runtime via `` `\\damagerank${rankWords[damageRank]}` `` in `nonsphere_spells.ts:16,30` — test with `audit_rules.test.ts`, not literal `rg`.
- **Stage `5e` `normalize.ts` trap:** Keep `abilities/mystic_spheres/*.ts` edits strictly limited to the `3` confirmed latent bugs (`nonsphere_spells.ts`, `fabrication.ts`, `telekinesis.ts`).
- **PowerShell 5.1 / `tsx` CWD rule:** Run diagnostic `tsx` scripts from `typescript/` (or `--prefix typescript --tsconfig tsconfig.json`) and write scripts to `$env:TEMP` or `scratch/` instead of multiline `-e` strings.

---

## 7. Key Trade-Offs, Rejected Alternatives & Multi-Part Headroom

- **3-part clause-family split (`5f-a`, `5f-b`, `5f-c`)** over 2-part sphere split or single monolith — `927` spells is `3×` Stage `5e`, and clause families map 1:1 to shared pattern modules without duplicating rules across spheres.
- **Parse-all + exact closed `CompileReasonCode` `unsupported_engine_gap` lowering** over speculative `src/combat/` rewrites or overloaded codes — adds `5` exact variants (`MISSING_HOOK_POISON_STAGE`, `MISSING_HOOK_MOVEMENT_MODE`, `MISSING_HOOK_SUMMON`, `MISSING_HOOK_POLYMORPH`, `MISSING_HOOK_ILLUSION_SOCIAL`) so future engine slices get accurate counts.
- **Preserve `sustain_attunable_*` & `attune_*_target` verbatim in `IrDurationType`** over erasing `attunable?: boolean` — matches `ActiveAbilityDurationType` (`active_abilities.ts:93-101`) 1:1.
- **Unified `functionsLike` delta merger covering spells, cantrips, AND all `13` maneuvers** over split spell-only vs. raw-text maneuver paths — keeps one canonical path with zero split-path drift.
- **4-file `ability_parser.ts` split** over 3-file split — keeps `ability_parser.ts` (`~370L`), `ability_parser_helpers.ts` (`~200L`), `ability_parser_types.ts` (`~220L`), and `ability_clause_folder.ts` (`~515L`, pure verbatim `foldClauseItem` with zero shared-helper cycles) cleanly layered.
- **Multi-Part LOC & Module Headroom:**
  - `src/compiler/` pure non-test `.ts` count: `41` → `44` (Step 2) → `45` (Step 3) → `46` (Step 4) → `47` (Step 5) → `48` (`5f-b` Step 2) → `49` (`5f-b` Step 3) → `50` (`5f-b` Step 4) → `51` (`5f-c` Step 1) → `52` (`5f-c` Step 2).
  - `parser/patterns/spell_buffs.ts`: `325L` (stays focused on Stage `5c` patterns).
  - Parent roadmap sync: update `rules_compiler_plan.md` §0 Stage Tracker (`5f` row) and `combat_simulator_roadmap.md` at `5f-c` exit.

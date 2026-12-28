# Reference Ledger: Stage 5f Remaining Unparsed Spells (`618` Spells + `15` Lowering Fallthroughs)

- **Status:** In progress (`2026-12-27`; `5f-d` complete: `384/926` parsed = `11/11` cantrips + `373/915` spells, `301` complete, `83` `unsupported_engine_gap`, `0` `unsupported:UNPARSED_CLAUSE` among parsed units, `542` failing; `55` pure modules; `0` `\begin`/`\end` list tokens remaining; `20/22` base-passed `functionsLike` deltas closed, `2` intentionally fail-closed: `amnesiac charm` and `deep earthen anchor`; awaiting `5f-e`, `5f-f`)
- **Plan Date:** 2026-12-27
- **Baseline `HEAD`:** `Rise` `8ba5eda92` (`parse a few more spells`); working tree clean prior to creating these 4 untracked plan files.
- **Baseline Gate:** `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` (from `typescript/`) → `eol` PASS (`527` checked LF files), `feats-lock` PASS (`89` feats, `428` features, `32` embedded abilities, `sha256=f68c42d9a830`), `typecheck` PASS (`0` errors on `tsconfig.json` & `tsconfig.test.json`), `lint` PASS (`0` errors, `0` warnings).
- **Summary:** Mode B standalone reference ledger for finishing Stage `5f` of the Rise rules-text compiler after `5f-a`/`5f-b`/`5f-c` foundations. Drives combat-relevant spell parse failures from **`618 → 0`** across `21` remaining spheres (`Universal` `5/5` and `Non-Sphere Spells` `47/47` are already `100%` parsed; `cantrips` are `11/11` parsed), fixes the `\begin{...}`/`\end{...}` LaTeX list-environment stripping bug in `normalize.ts`, closes all `22` base-passed `functionsLike` delta failures, resolves the `15` parsed-but-`unsupported:UNPARSED_CLAUSE` lowering fallthroughs, and reviews `5` pure skill-only `excluded_non_combat` override candidates. Retain permanently even if the paired sub-plan files are deleted.

---

## 1. Canonical Domain / Spec Citations

| Topic / Rule | Canonical Source (`file:line`) | Current Code (`file:line`) | Status (Match / Bug / Intentional) |
| --- | --- | --- | --- |
| LaTeX list environments (`\begin{mdframedraggeditemize}`, `\begin{raggeditemize}`, `\begin{mdframeditemize}`, `\begin{itemize}`) | `typescript/src/abilities/mystic_spheres/*.ts` (`15` spells) | `typescript/src/compiler/normalize.ts:193,378-383`; `typescript/src/compiler/parser/passive_stat_rules.ts:46` | **Bug** — `NOOP_FORMATTING_MACROS` lists concatenated names (`beginmdframedraggeditemize`, `endmdframedraggeditemize`, `beginraggeditemize`, `endraggeditemize`), but `expandMacros` emits `\begin` verbatim and strips `{`/`}`, producing `\beginmdframedraggeditemize` and missing `mdframeditemize` and `itemize`. **Crucial constraint:** `passive_stat_rules.ts:46` matches `\\beginraggeditemize([\\s\\S]*?)\\endraggeditemize` for `13` archetype files (tested at `archetype_passive_lower.test.ts:338-346`), so `raggeditemize` must remain intact in `normalize.ts` and be stripped only inside active-ability segmentation (`sentence_segmenter.ts`). |
| `Universal Insight` exclusion | `typescript/src/abilities/mystic_spheres/revelation.ts:242` | `combat_relevance_overrides.ts:249-254` (`1` existing `spell:` entry) | **Match** — already classified `excluded_non_combat` (not in the `915` combat-relevant spell set). |
| Pure skill-only spell classification | `combat_relevance_overrides.ts:14` (`1` existing `spell:` entry, `0` `cantrip:` entries) | `minor bodymorph`, `artisan's touch`, `blessing of physical prowess`, `gift of knowledge`, `social intuition` | **Review item** — all `5` grant only skill/attribute/check bonuses; review exact text in `5f-e` Step 4 and exclude any with zero combat impact. Keep `aqueous form` and `malleable body` in scope (difficult-terrain/compression combat effects). |
| Rule-of-Two Escape Hatch Gate | `typescript/src/compiler/escape_hatches.ts` | `ESCAPE_HATCH_REGISTRY`: `['maneuver:two-weapon rend', 'spell:delayed fireball']` (`2` entries, `0` Rule-of-Two warnings) | **Match** — do not add duplicate-category hatches; route unmodeled mechanics to closed `CompileReasonCode` `unsupported_engine_gap` variants. |
| Active-ability pure compiler boundary | `typescript/eslint.config.mjs` | `src/compiler/` (`53` non-test `.ts` files, `skill_map.test.ts:44`) | **Match** — zero Node/I/O/combat imports; update `MODULE_MAP.md` and `skill_map.test.ts` in lockstep when adding pattern files. |
| Exact `runRulesAudit` `5f` baseline counts | Live `audit:rules` (`8ba5eda92`) | `cantrip`: `11/11` parsed (`5` complete, `3` `unsupported_engine_gap`, `3` `unsupported:UNPARSED_CLAUSE`); `spell`: `915` combat (`42` excluded), `297` parsed (`242` complete, `43` `unsupported_engine_gap`, `12` `unsupported:UNPARSED_CLAUSE`), **`618` failing** | **Match** — combined `5f` baseline = `926` combat-relevant (`978` total, `52` excluded), `308` parsed, `247` complete, `46` `unsupported_engine_gap`, `15` `unsupported:UNPARSED_CLAUSE`, `618` failing. |
| `audit_rules.ts` global hygiene | `audit:rules -- --corpus spell --json` | `duplicateUnitKeys: []`, `missingFunctionsLikeBases: []`, `excludedFunctionsLikeGaps: []`, `unmappedMacros: []`, `ruleOfTwoWarnings: []` | **Match** — zero pre-existing macro, key, or base-resolution failures. |

---

## 2. Grounded Codebase Snapshot (`HEAD` `8ba5eda92`)

### Key Compiler Files & Current LOC

| File | Lines | Key Symbols / Verified Behavior |
| --- | ---: | --- |
| `typescript/src/compiler/normalize.ts` | `493` | `NOOP_FORMATTING_MACROS` (`:191-196`), `expandMacros` (`:301-389`). Root cause of `\begin...` leak at `:378-383`. |
| `typescript/src/compiler/parser/sentence_segmenter.ts` | `305` | `stripHeaderMetadata`, `segmentSentences`. |
| `typescript/src/compiler/parser/clause_patterns.ts` | `88` | Single combined `activeAbilityRegistry` combining `16` pattern arrays (`8` `spell_*`). |
| `typescript/src/compiler/parser/functions_like_delta.ts` | `624` | `applyFunctionsLikeDeltas` (`:534`), `parseAbilityFromUnit` (`:588`). `22` base-passed spells fail here (`114` total failing `functionsLike` spells; `92` bases also fail). |
| `typescript/src/compiler/parser/ability_parser.ts` | `266` | Slim entry point delegating to `ability_clause_folder.ts` (`606L`), `ability_parser_helpers.ts` (`247L`), `ability_parser_types.ts` (`306L`). |
| `typescript/src/compiler/parser/patterns/shared.ts` | `582` | Shared slot builders, enum sets, `ParsedClauseItem`, `SpellUnmodeledDomainKind`. |
| `typescript/src/compiler/parser/patterns/spell_attacks_debuffs.ts` | `700` | Near `~750L` soft cap — prefer new sibling modules over growing past `750L`. |
| `typescript/src/compiler/parser/patterns/spell_summons_niche.ts` | `724` | Near `~750L` soft cap — prefer new sibling modules over growing past `750L`. |
| `typescript/src/compiler/parser/patterns/spell_movement_polymorph.ts` | `650` | Movement/polymorph patterns from `5f-c`. |
| `typescript/src/compiler/parser/patterns/spell_support_sustain.ts` | `498` | Headroom for sustain/attune/support additions (`~250L` under `750L`). |
| `typescript/src/compiler/parser/patterns/spell_zones_barriers.ts` | `442` | Headroom for zone/wall/barrier additions (`~300L` under `750L`). |
| `typescript/src/compiler/parser/patterns/spell_buffs.ts` | `343` | Stage `5c` + small additions. |
| `typescript/src/compiler/parser/patterns/spell_metadata_boons.ts` | `273` | Metadata/boons/universal/non-sphere patterns. |
| `typescript/src/compiler/parser/patterns/spell_hazards_poisons.ts` | `247` | Repeating hazard/poison patterns. |
| `typescript/src/compiler/lower/action_lower.ts` | `548` | `lowerActiveAbility` (`:406-498`); emits generic `unsupported:UNPARSED_CLAUSE` at `:493-498` for `15` parsed abilities (`reactiveAttack`/`retaliateSpecs` route to `lowerSelfBuffAbility` at `:417-426`). |
| `typescript/src/compiler/lower/action_support_lower.ts` | `290` | `resolveDurationType`, `resolveUsageTime`, `failActionResult`, `lowerHealAbility`. |
| `typescript/src/compiler/lower/ir.ts` | `278` | `IrDurationType`, `SpatialControlRider`. |
| `typescript/src/compiler/types.ts` | `85` | Closed `CompileReasonCode` union (`:23-38`); gaining `4` targeted variants in `5f-d` Step 1 (`MISSING_HOOK_DISPEL_SUPPRESS`, `MISSING_HOOK_DAMAGE_REDUCTION`, `MISSING_HOOK_RESOURCE_ECONOMY`, `MISSING_HOOK_MODIFIER_RULE`). |
| `typescript/src/compiler/corpus.test.ts` | `544` | Ratchets: `MIN_COMPILED = 1360`, `MIN_CANTRIPS_PARSED = 11`, `MIN_SPELLS_PARSED = 308`, `MAX_ESCAPE_HATCHES = 2` (stale inline comment at `:461` says `223/926 combined; 703 spells remain`). |
| `typescript/src/compiler/skill_map.test.ts` | `55` | Enforces 1:1 `MODULE_MAP.md` parity at **`53`** pure non-test `.ts` files (`SKILL.md` <= `6,500` B). |
| `typescript/src/compiler/data/combat_relevance_overrides.ts` | `255` | `1` existing `spell:` entry (`'spell:universal insight'` at `:249-254`), `0` `cantrip:` entries. |

### Exact `618`-Spell Corpus Breakdown by Sphere (`HEAD` `8ba5eda92`)

| Sphere | Combat | Parsed | Failed | Complete | Gap | 1-Err | 2-Err | 3+-Err | `fnLike` Fail | LaTeX Env |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Fabrication | 49 | 9 | 40 | 6 | 3 | 8 | 9 | 23 | 17 | 0 |
| Terramancy | 48 | 9 | 39 | 6 | 1 | 10 | 15 | 14 | 9 | 0 |
| Verdamancy | 45 | 6 | 39 | 4 | 2 | 8 | 12 | 19 | 11 | 0 |
| Aquamancy | 47 | 12 | 35 | 10 | 2 | 11 | 10 | 14 | 7 | 7 |
| Umbramancy | 41 | 6 | 35 | 4 | 2 | 13 | 11 | 11 | 6 | 1 |
| Chronomancy | 38 | 4 | 34 | 3 | 1 | 12 | 9 | 13 | 4 | 0 |
| Photomancy | 36 | 2 | 34 | 0 | 2 | 8 | 13 | 13 | 4 | 0 |
| Toxicology | 39 | 6 | 33 | 4 | 2 | 15 | 6 | 12 | 5 | 0 |
| Vivimancy | 48 | 16 | 32 | 13 | 3 | 14 | 6 | 12 | 6 | 0 |
| Telekinesis | 41 | 10 | 31 | 7 | 2 | 10 | 2 | 19 | 6 | 0 |
| Prayer | 36 | 6 | 30 | 6 | 0 | 15 | 9 | 6 | 2 | 0 |
| Revelation | 33 | 4 | 29 | 3 | 1 | 20 | 6 | 3 | 5 | 0 |
| Polymorph | 42 | 14 | 28 | 12 | 1 | 7 | 12 | 9 | 4 | 1 |
| Pyromancy | 48 | 20 | 28 | 17 | 3 | 6 | 12 | 10 | 8 | 1 |
| Thaumaturgy | 38 | 11 | 27 | 10 | 1 | 1 | 8 | 18 | 5 | 0 |
| Astromancy | 32 | 7 | 25 | 6 | 1 | 8 | 7 | 10 | 2 | 0 |
| Cryomancy | 41 | 16 | 25 | 15 | 1 | 10 | 8 | 7 | 2 | 1 |
| Enchantment | 37 | 15 | 22 | 8 | 3 | 8 | 2 | 12 | 3 | 0 |
| Electromancy | 41 | 20 | 21 | 19 | 0 | 9 | 2 | 10 | 4 | 2 |
| Channel Divinity | 40 | 20 | 20 | 18 | 1 | 12 | 5 | 3 | 2 | 0 |
| Aeromancy | 43 | 32 | 11 | 19 | 11 | 5 | 0 | 6 | 2 | 2 |
| Universal | 5 | 5 | 0 | 5 | 0 | 0 | 0 | 0 | 0 | 0 |
| Non-Sphere Spells | 47 | 47 | 0 | 47 | 0 | 0 | 0 | 0 | 0 | 0 |
| **Total** | **915** | **297** | **618** | **242** | **43** | **210** | **164** | **244** | **114** | **15** |

### Exact Disjoint Partition (`618` Failing Spells)

| Cohort | Count | Breakdown |
| --- | ---: | --- |
| `5f-d` | `228` | `22` base-passed `functionsLike` delta-only + `15` unstripped LaTeX `\begin`/`\end` env + `191` attack/strike/damage/debuff clauses |
| `5f-e` | `155` | Zones, walls, barriers, clouds, fogs, dispel/suppress, illumination, breath/drown, retaliation, sustain/attune triggers, healing/cleanse, resistances |
| `5f-f` | `235` | Movement/flight/teleport/flicker, polymorph/size/natural-weapon, chronomancy/time/extra-action, ice-crystal economy, item/shield creation, illusion/charm/fear/detection, long-tail |
| **Total** | **`618`** | `228 + 155 + 235 = 618` (zero overlap, zero omitted) |

### Error-Count Histogram (`618` Failing Spells)

`1`: `210` (`34.0%`), `2`: `164` (`26.5%`), `3`: `94`, `4`: `76`, `5`: `35`, `6`: `19`, `7`: `11`, `8`: `2`, `9`: `4`, `10`: `2`, `12`: `1`. Weighted sum of unparsed clause instances: **`1,574`** (`210×1 + 164×2 + 94×3 + 76×4 + 35×5 + 19×6 + 11×7 + 2×8 + 4×9 + 2×10 + 1×12`).

### Parsed-Spell Engine-Gap Reasons (`46` Combined: `3` Cantrips + `43` Spells)

`MISSING_HOOK_ZONE_BARRIER: 20`, `NON_COMBAT_CLAUSE: 11`, `MISSING_HOOK_MOVEMENT_MODE: 8`, `MISSING_HOOK_DELAYED_DMG: 3`, `MISSING_HOOK_POLYMORPH: 1` (spells; cantrips add `3` engine gaps).

---

## 3. Enforcement-Tier Decisions

| Concern / Invariant | Chosen Tier | Why This Tier |
| --- | --- | --- |
| `src/compiler/` purity & acyclic DAG | `ESLint/Type/Script/verify` | Enforced by `typescript/eslint.config.mjs`. |
| `MODULE_MAP.md` 1:1 module parity (`53 → 60`) | `ESLint/Type/Script/verify` | Enforced by `src/compiler/skill_map.test.ts`. |
| Pattern collisions / prefix shadowing | `ESLint/Type/Script/verify` | Load-time checks in `createPatternRegistry` (`pattern_dsl.ts`). |
| Monotonic spell/cantrip coverage & partition ratchet | `ESLint/Type/Script/verify` | Enforced by `src/compiler/corpus.test.ts`. |
| Rule-of-Two escape-hatch discipline | `ESLint/Type/Script/verify` | `findRuleOfTwoCandidates` asserted `[]` in `corpus.test.ts`. |
| Zero LaTeX `\begin`/`\end` leaks | `ESLint/Type/Script/verify` | Unit tests in `normalize.test.ts` + `audit:rules`. |

---

## 4. Replacement Equivalence Matrix

N/A — no existing compiler pipeline or runtime subsystem is replaced. Additions extend existing declarative pattern registries, `functions_like_delta.ts`, `normalize.ts` LaTeX list stripping, and `action_lower.ts` gap routing.

---

## 5. Helper-Body & Cross-Ref Spot-Checks

- **`normalize.ts:378-383` (`expandMacros`) & `passive_stat_rules.ts:46`:** When encountering `\begin{foo}` or `\end{foo}`, `macroName` is `'begin'` or `'end'`, neither of which is in `NOOP_FORMATTING_MACROS` or `STRIP_FORMATTING_MACROS`, so it outputs `\begin`, then drops `{` and `}`, yielding `\beginfoo`. All `15` affected spells: `building tempest`, `greater building tempest`, `aqueous form`, `personal aquarium`, `sturdy personal aquarium`, `liquifying grasp`, `liquify`, `rising tide`, `greater rising tide`, `icecraft`, `charge up`, `greater charge up`, `malleable body`, `soul of the phoenix`, `shadowform`. **Important:** `passive_stat_rules.ts:46` (`CHOICE_ITEM_LIST_RE = /\\beginraggeditemize([\s\S]*?)\\endraggeditemize/i`, tested at `archetype_passive_lower.test.ts:338-346`) depends on `\beginraggeditemize`/`\endraggeditemize` across `13` archetype files, so `raggeditemize` stays untouched in `normalize.ts` and is stripped only in active-ability segmentation (`sentence_segmenter.ts`).
- **`functions_like_delta.ts:534-580` (`applyFunctionsLikeDeltas`):** Handles `114` failing `functionsLike` spells (`22` base-passed delta-only; `92` base also failing, where fixing `aqueous tentacle`, `earthbind`, `stonefist`, `suppress magic`, `shadowstep`, `flourishing grass`, and `thorns` each unlocks `2` variants automatically). The `22` base-passed delta-only spells are: `intense wind tunnel`, `massive wall of water`, `mighty light of divinity`, `mighty frightening condemnation`, `mighty unstable aging`, `mass mind blank`, `amnesiac charm`, `mighty psionic blast`, `blade perimeter`, `mystic bridge`, `massive mystic barrier`, `invulnerable barrier`, `massive wall of light`, `inescapable ignition`, `massive pyrohemia`, `visions of omnipresent doom`, `sturdy wall of force`, `massive wall of force`, `deep earthen anchor`, `massive wall of stone`, `massive wall of thorns`, `mighty lifesteal`.
- **`lower/action_lower.ts:406-498` (`lowerActiveAbility`):** All `15` parsed-but-`unsupported:UNPARSED_CLAUSE` units fall through to `:493-498`:
  - `2` movement-mode cantrips (`sustainTriggerSpec` only): `cantrip:feather fall`, `cantrip:aquatic freedom`.
  - `1` ice-crystal resource-economy cantrip: `cantrip:crystal growth` (`cryomancy.ts:31`).
  - `2` ranged-defense modifier spells (`+2`/`+4` vs. ranged strikes): `spell:wind screen`, `spell:greater wind screen` (`aeromancy.ts:124-136`).
  - `3` damage-reduction spells (`"briefly take half damage from all sources"`): `spell:endure tribulation` (`channel_divinity.ts:100`), `spell:sudden jellification` (`polymorph.ts:678`), `spell:kinetic ablation` (`telekinesis.ts:95`).
  - `4` reactive-attack fear spells (explicit `attack: { crit, hit, targeting }` in `enchantment.ts:372,391,722,743`; currently missing `hasAttack = true` because `spell_summons_niche.ts:439` emits `reactive_attack`, which waits for `damage_formula` in `ability_clause_folder.ts:306-307`): `spell:intense fearsome aura`, `spell:enduring fearsome aura`, `spell:daunting presence`, `spell:efficient daunting presence`.
  - `2` push/fling/teleport-immunity spells (`spatialRiders` `feet: 0` in `terramancy.ts:230-248`): `spell:earthen anchor`, `spell:mass earthen anchor`.
  - `1` chain-count modifier spell (`electromancy.ts:48`, matched in `spell_summons_niche.ts:291`): `spell:extra chain`.
- **Stage `5f-c` checkbox sync:** `rules_compiler_spells_c.md` still shows `0` checked / `18` unchecked even though commit `30666e2b7` (`spells part c`) landed `spell_movement_polymorph.ts`, `spell_summons_niche.ts`, and `spells_invariance.test.ts`; reconcile checkboxes at `5f-f` exit.
- **5 pure skill-only `combat_relevance_overrides.ts` candidates:** `spell:minor bodymorph` (Polymorph), `spell:artisan's touch` (Polymorph), `spell:blessing of physical prowess` (Prayer), `spell:gift of knowledge` (Revelation), `spell:social intuition` (Revelation).

---

## 6. Prior-Art / Cross-Repo Pitfalls

- **Load-time registry collision check (`pattern_dsl.ts:616`):** Every new `parser/patterns/spell_*.ts` module registered in `activeAbilityRegistry` (`clause_patterns.ts`) is validated globally at runtime load time for duplicate patterns, literal-prefix shadowing, and enum overlap. **`typecheck` alone does not execute these checks** — run `npx.cmd vitest run src/compiler/parser/ability_parser.test.ts` (or the newly added `spell_*.test.ts`) immediately after adding patterns.
- **Case-sensitive `functionsLikeBase`:** `metadata.functionsLikeBase` preserves original casing (e.g., `spell:Mystic Barrier`), while `unit.unitKey` is lowercase (`spell:mystic barrier`). Always case-fold when cross-referencing.
- **Legacy typos in spell prose:** Live failing clauses contain exact typos such as `"to to be briefly primed"`, `"cannot by modified"`, `"a ice crystal"`, and `"an different ability"`. Handle via optional word or narrow `normalize.ts` typo rule without altering source spell `.ts` files unless confirming a real rules bug.
- **Existing `normalize.ts` LaTeX list fix:** Stripping `\begin{<env>}` and `\end{<env>}` must keep the inner list text intact (preserving `Never: ... | Once: ... | 2 or more times: ...` tier labels and bullet sentences) — never strip balanced body content.

---

## 7. Key Trade-Offs, Rejected Alternatives & Multi-Part Headroom

- **3-part mechanic-grouped sequence (`5f-d`, `5f-e`, `5f-f`)** over a single 618-spell plan or sphere-by-sphere split — keeps each sub-plan `<= 250L` / `5` steps and groups shared clause families so one rule unlocks variants across multiple spheres (`228 + 155 + 235 = 618`).
- **New cohesive `parser/patterns/spell_*.ts` modules (`53 → 60`)** over appending to `700L`–`724L` files — preserves readability and stays well under `~750L` per module while keeping `MODULE_MAP.md` + `skill_map.test.ts` in lockstep.
- **Exact `excluded_non_combat` review + `lowerActiveAbility` fallthrough closure** over silent pass-throughs or leaving `15` parsed units at `unsupported:UNPARSED_CLAUSE` — guarantees a clean, honest `0`-unparsed / `0`-unsupported exit state before Stage `5h` retirement.
- **Multi-Part Module & LOC Headroom:**
  - `src/compiler/` pure non-test `.ts` count: `53` → `55` (`5f-d`) → `57` (`5f-e`) → `60` (`5f-f`).
  - `parser/functions_like_delta.ts`: `624L` → `~720L` (fits the `22` structured delta rules without splitting).
  - `parser/patterns/spell_support_sustain.ts` (`498L`) & `spell_zones_barriers.ts` (`442L`) absorb targeted extensions while staying `< 750L`; `spell_attacks_debuffs.ts` (`700L`), `spell_summons_niche.ts` (`724L`), and `spell_movement_polymorph.ts` (`650L`) remain capped via new sibling modules.
  - Parent roadmap sync: update `rules_compiler_plan.md` §0 Stage Tracker (`5f` row) and `rules_compiler_spells_reference.md` at `5f-f` exit.

# Reference Ledger: Stage 5e — Broad Active Maneuvers (`302`)

- **Status:** Completed (uncommitted changes on top of c73ac18c1)
- **Plan Date:** 2026-12-27
- **Baseline `HEAD`:** `Rise` `20290f04b` (`implement support for special materials`); working tree clean prior to plan authoring.
- **Summary:** Standalone Phase 1 evidence ledger for compiling all `302` maneuvers in `typescript/src/abilities/combat_styles/` (`allCombatStyles`), shared by sub-plans `rules_compiler_maneuvers_a.md` (`5e-a`) and `rules_compiler_maneuvers_b.md` (`5e-b`). Captures live baseline counts, parser monolith LOCs, macro/effect/constant inventories, enforcement tiers, and design decisions. Retain permanently even if the paired plans are later deleted.

---

## 1. Canonical Domain / Spec Citations

| Topic / Rule | Canonical Source (`file:line`) | Current Code (`file:line`) | Status (Match / Bug / Intentional) |
| --- | --- | --- | --- |
| Maneuver design & weapon decoupling | `.agent/rules/maneuvers.md:27-35` | `combat_styles/*.ts` (`allCombatStyles`) | Match — player maneuvers leave `weapon: undefined` |
| Universal `Trip` & `Grapple` base definitions | `comprehensive_codex/Combat.tex:711-719,785-790` | `compiler/resolve_functions_like.ts:68-92` | Match — all 13 maneuver `functionsLike` entries resolve cleanly |
| `CombatHookEffect` & `HealActionSpec` contracts | `typescript/src/combat/combat_types.ts:318-366,475-486` | `compiler/lower/ir.ts:29-83` | Gap — `CompiledActionIR` lacks `heal`, `CompiledHookIR` lacks `onMissAgainstSelf`/`heal`/`flat`/`self`; `HealActionSpec.targetScope` supports `'self' | 'ally'` only (not `'self_and_allies'`) |
| `usageTime` propagation (`Elite Cleanse`) | `combat_styles/nonstyle_maneuvers.ts:320` (`usageTime: 'triggered'`) | `compiler/types.ts:53-70`, `frontends.ts:171-185`, `action_lower.ts:249,335` | Gap — `IntermediateUnit` drops `usageTime`, and `action_lower.ts` hardcodes `'standard'` |
| `stripHeaderMetadata` `Cost:` parsing | `mobile_hunter.ts:22,35,72,97,213,228,242`, `brute_force.ts:265`, `perfect_precision.ts:198` | `compiler/parser/ability_parser.ts:160-215` | Bug — drops `unless you have a vital wound`, leaves stray `.` on `(see text).`, ignores `can't move for the rest of your turn.` |
| `compiler_adapter.ts` non-attack power basis & stamina | `herald_of_war.ts:427,439` (mundane heals), `mobile_hunter.ts:22,35` | `builds/compiler_adapter.ts:511-524` | Bug — selects `ctx.magicalPower` for all non-`attack` actions and hardcodes `staminaCost: 0` on `self_buff` |
| `ft.` abbreviation in sentence splitting | Maneuver prose (`Shrapnel Blast`/`+`, `Penetrating Shot`/`+`, `Lunge`, `Focusing Lunge`) | `compiler/parser/ability_parser.ts:217-243` | Bug — `splitIntoSentences` skips only `vs.`, splitting `5 ft. wide line` into fragments |
| `\longreminder` LaTeX macro | `combat_styles/mobile_hunter.ts:25,38` (`Adrenaline`, `Adrenaline+`) | `compiler/normalize.ts:183-187` | Gap — sole unmapped LaTeX macro across all 302 maneuvers |
| Retaliate `isMagical` basis | `combat_styles/ebb_and_flow.ts`, `unbreakable_defense.ts` (mundane parries/counterstrikes) | `compiler/lower/action_lower.ts:337` | Bug — hardcodes `isMagical: true` on `retaliate` hooks inside `lowerSelfBuffAbility` |
| Cross-registry pattern shadowing | `compiler/parser/ability_parser.ts:312` (`matchClausePatterns`) | `compiler/pattern_dsl.ts:371` (`createPatternRegistry`) | Gap — `createPatternRegistry` validates intra-registry only; iterating 6 separate registries silently bypasses collision checks |

## 2. Grounded Codebase Snapshot (`HEAD` `20290f04b`)

| File | Lines | Key Symbols / Verified Behavior |
| --- | ---: | --- |
| `typescript/src/compiler/parser/clause_patterns.ts` | 1256 | 3 registries (`CORE_ATTACK_DEFENSE_PATTERNS` L243, `MANEUVER_MODIFIER_PATTERNS` L521, `SPELL_BUFF_PATTERNS` L945); imported only by `ability_parser.ts` and `material_lower.ts` (`parseDiceToken`) |
| `typescript/src/compiler/parser/ability_parser.ts` | 920 | `splitIntoSentences` (L217–243), `parseActiveAbility` (L429) |
| `typescript/src/compiler/parser/passive_parser.ts` | 850 | Out of scope for `5e` |
| `typescript/src/compiler/normalize.ts` | 488 | `STRIP_FORMATTING_MACROS` (L183–187) lacks `longreminder`; `KNOWN_LATEX_MACROS` (L207–212) |
| `typescript/src/compiler/lower/action_lower.ts` | 457 | `lowerActiveAbility`, `compileActiveAbility`; only emits `attack` / `self_buff` |
| `typescript/src/compiler/lower/ir.ts` | 193 | `CompiledHookIR`, `CompiledActionIR`, `CompiledBuildIR` |
| `typescript/src/compiler/corpus.test.ts` | 219 | `MIN_COMPILED = 166`, `MAX_ESCAPE_HATCHES = 2` (L27–28) |
| `typescript/src/compiler/skill_map.test.ts` | 44 | Asserts `expect(actualFiles).toHaveLength(24)` (L41) and 1:1 parity with `SKILL.md` |
| `typescript/src/compiler/escape_hatches.ts` | 178 | `ESCAPE_HATCH_REGISTRY` holds 2 entries (`maneuver:two-weapon rend`, `spell:delayed fireball`) |
| `typescript/src/builds/compiler_adapter.ts` | 748 | `translateActionIr` (L505–610); handles `self_buff` and `attack` only |

### Baseline Maneuver Corpus Inventory (`302` Total Across `10` Files)

| Style File | Lines | Total | Passing on `HEAD` | Failing (`UNPARSED_CLAUSE`) |
| --- | ---: | ---: | ---: | ---: |
| `brute_force.ts` | 452 | 33 | 5 | 28 |
| `dirty_fighting.ts` | 629 | 45 | 8 | 37 |
| `ebb_and_flow.ts` | 370 | 30 | 0 | 30 |
| `flurry_of_blows.ts` | 476 | 39 | 10 | 29 |
| `herald_of_war.ts` | 509 | 34 | 0 | 34 |
| `mobile_hunter.ts` | 284 | 21 | 0 | 21 |
| `perfect_precision.ts` | 297 | 22 | 5 | 17 |
| `rip_and_tear.ts` | 329 | 25 | 5 | 20 |
| `unbreakable_defense.ts` | 314 | 24 | 0 | 24 |
| `nonstyle_maneuvers.ts` | 334 | 29 | 13 | 16 |
| **Total** | **3,994** | **302** | **46** | **256** |

- **Structural breakdown:** `0` duplicates, `84` `+` upgrades, `38` structured `.attack`, `13` `functionsLike` (`0` missing bases; `5` target `ability:trip`/`ability:grapple`, `8` target maneuvers `body bludgeon`, `disarm`, `rain of arrows`, `leap slam`, `parry` ×3), `22` `type: 'Sustain (standard)'`, `22` `cost` (5 distinct strings), `1` `usageTime: 'triggered'` (`Elite Cleanse`).
- **Special counts:** `6` maneuvers contain `ft.`, `4` contain `\hprank*` (`Revitalizing Blow`/`+`, `Invigoration`, `Greater Invigoration`), `1` contains `$name` (`Elite Cleanse`), `2` contain `\longreminder` (`Adrenaline`, `Adrenaline+`), `4` contain `fling` (`Forceful Smash`/`+`, `Fling`/`+`).
- **Role counts across maneuvers:** `healing` (`7`: `6` non-potion + `Rapid Quaff` strike/potion-drink maneuver), `cleanse` (`4`), `boon` (`10`), `retaliate` (`3`).

### Symmetric Set Diffs (Effect Macros in Maneuvers vs. `ENGINE_EFFECT_IDS`)

| Set A (Maneuver Effect Macros) | Set B (`ENGINE_EFFECT_IDS`) | `A ∩ B` | `A \ B` (missing in engine) | `B \ A` (unused by maneuvers as macros) |
| --- | --- | ---: | --- | --- |
| 27 distinct LaTeX effect macros | 39 `ENGINE_EFFECT_IDS` | 27 | `[]` (0 missing) | `bleed`, `burn`, `cannot act`, `corrode`, `failure chance`, `frozen`, `invisible`, `poisoned`, `shaken`, `stasis`, `unconscious`, `vulnerable` (12 unused as macros) |

*(Note: `invisible` appears as plain prose in `Flash Sweep`/`Flash Flurry`/`Flash Charge`, and `fling` appears as plain prose in 4 maneuvers.)*

### Pre-Tested Negative / Assertion Checks

- `rg -n "longreminder|MIN_COMPILED|MAX_ESCAPE_HATCHES|haveLength\(24\)" typescript/src/` matched: `corpus.test.ts:27-28`, `mobile_hunter.ts:25,38`, and `skill_map.test.ts:41`.
- `rg -n "clause_patterns" typescript/src/` matched only `ability_parser.ts:4,31` and `material_lower.ts:13`.
- `rg -n "parseAttackEffect|parse_attack_effect" typescript/src/` confirms legacy runtime path stays in `ability_adapter.ts:20,375`, `debug_stock_combat.ts:3,39`, and 4 test files until Stage `5h`.
- `rg -F -n '$name' typescript/src/abilities/ typescript/src/classes/` matched only `combat_styles/nonstyle_maneuvers.ts:314` (`Elite Cleanse`) across all corpora (`typescript/src/feats/` does not exist).
- `rg -n "roles:.*healing" typescript/src/abilities/combat_styles/` returned 7 entries (`flurry_of_blows.ts:38` `Rapid Quaff`, `herald_of_war.ts:430,442`, `unbreakable_defense.ts:164,177,273,287`).

## 3. Enforcement-Tier Decisions

| Concern / Invariant | Chosen Tier | Why This Tier |
| --- | --- | --- |
| Pure module boundary & no Node/`JSON.stringify` imports | `ESLint` (`typescript/eslint.config.mjs:75-148`) | Existing hard lint lock on `src/compiler/**/*.ts` |
| Duplicate / prefix-shadowing / finite-enum collisions | `Script` (**single combined** `createPatternRegistry` load-time validation) | Validating all split `parser/patterns/*.ts` arrays together closes the cross-registry shadowing gap |
| 1:1 `SKILL.md` module map parity | `verify` (`src/compiler/skill_map.test.ts`) | Prevents undocumented compiler modules after `clause_patterns.ts` split |
| Monotonic all-302 maneuver coverage & `MAX_ESCAPE_HATCHES = 2` | `verify` (`src/compiler/corpus.test.ts`) | Blocks regressions on any maneuver and prevents silent escape-hatch growth |
| Zero edits to `combat_styles/*.ts` and `ability_adapter.ts` | `Rule` (session guardrail) | Preserves legacy oracle untouched for Stage `5h` parity cutover |

## 4. Replacement Equivalence Matrix

| Old (`X`) | New (`Y`) | Behavioral Diff / Edge Cases | Golden Snapshot / Parity Gate |
| --- | --- | --- | --- |
| `parser/clause_patterns.ts` (1256L monolith) | `parser/clause_patterns.ts` barrel (~40L) + `parser/patterns/{shared,core_attack_defense,maneuver_modifiers,spell_buffs}.ts` | Identical runtime exports (`parseDiceToken`, `toRiseDefense`, `toAreaSizeCode`, `toRangeBandCode`, `ParsedDamageFormula`, `ParsedClauseItem`, and 3 validated registries) | `ability_parser.test.ts`, `material_lower.test.ts`, `skill_map.test.ts`, plus 46/46 passing maneuvers dry-run |
| Inline `splitIntoSentences` / `stripHeaderMetadata` (`ability_parser.ts:160-243`) | `parser/sentence_segmenter.ts` | Intentionally fixes `ft.` splitting (6 maneuvers) and 3 `Cost:` header bugs; identical for all other sentences | `ability_parser.test.ts` + new `sentence_segmenter` unit tests |

*(No runtime combat module — `ability_adapter.ts`, `parse_attack_effect.ts` — is replaced or deleted until Stage `5h`.)*

## 5. Helper-Body & Cross-Ref Spot-Checks

- `splitIntoSentences(text)` (`ability_parser.ts:217-243`): only checks `prev === 'vs'`; splits `5 ft. wide line from you.` into `... in a 5 ft.` + `wide line from you.`.
- `stripLatexComments` / `STRIP_FORMATTING_MACROS` (`normalize.ts:183-187`): handles braced argument dropping cleanly once `'longreminder'` is added.
- `audit:rules -- --corpus maneuver --cluster-unparsed --min-count 2`: confirmed `0` duplicate keys, `0` missing combat `functionsLike` bases, `1` unmapped macro (`\longreminder`, 2x), and `159` recurring clause clusters.
- `audit:rules` `MISSING_HOOK_*` counts (`RETALIATION: 8`, `HEAL_WOUND: 6`, `EXTRA_ACTION: 2`): reflect regex heuristic counts from Stage `5a`; actual `5b` already added `retaliate`, `heal`, `remove_vital_wound`, `grant_action`, and `modify_speed` to `CombatHookEffect`.
- `rg -n "CompiledHookIR|translateHookIr|translateActionIr|mergeCompiledActions" typescript/src/` confirmed all consumers: `build_loader.ts`, `build_parity.ts`, `compiler_adapter.ts`, `starter_builds.test.ts`, `materials_augments.test.ts`, `ir.ts`, and `action_lower.ts`.
- `rg -i -n "\b(push|pushed|pushing|shove|shoved|knockback|slide)\b" typescript/src/abilities/combat_styles/` returned only `mobile_hunter.ts:82` (`name: 'Push Through'`) — `0` push riders exist, so `push_feet` was excluded from `SpatialControlRider`.
- `flurry_of_blows.ts:30-39` (`Rapid Quaff`) makes a strike (modeled attack + `drink_potion_free_hand` rider → `complete`), whereas `nonstyle_maneuvers.ts:312-321` (`Elite Cleanse`) has only a 1d10 end-of-turn cleanse roll with zero modeled `CombatHookEffect` → `unsupported_engine_gap`.
- `brute_force.ts:255` contains a minor prose typo (`"Make a \glossterm{strike} with that deals double damage."`).
- `corpus.test.ts:27-28`: currently asserts `compiled >= 166`, `escapeHatchCount <= 2`, `ruleOfTwoCandidates === []`, and `graduationReady === []`.

## 6. Prior-Art / Cross-Repo Pitfalls

- From `rules_compiler_plan.md` §2.1 (`boardgame` lessons): keep pattern tables load-time validated (no unguarded first-match-wins shadowing), avoid circular barrels (`clause_patterns.ts` re-exports leaf files only), avoid growing monoliths past ~450L (`clause_patterns.ts` 1256L and `ability_parser.ts` 920L split in Step 1), and never emit `partial` at runtime.

## 7. Key Trade-Offs, Rejected Alternatives & Multi-Part Headroom

- **Decisions (User Quiz 2026-12-27 + Review Revision Quiz):**
  - Parse all `302/302` maneuvers cleanly; lower modeled combat payloads + retain typed `spatialRiders` metadata as `complete` (over marking spatial riders `unsupported_engine_gap` or deferring non-DPR maneuvers).
  - Add a terse template helper (`compilePatternTemplate` / `createPatternBuilder`) in `pattern_dsl.ts` and validate **all** active-ability pattern arrays together in **one combined `activeAbilityRegistry`** (over verbose `PatternSlot` objects or 6 separate unvalidated registries).
  - Decompose `parseActiveAbility` into `AbilityAccumulator` + `foldClauseItem` + `buildParsedAbility` in `5e-a` Step 2 (over deferring to `5f`).
  - Split `5e` into two focused sub-plans (`rules_compiler_maneuvers_a.md` + `rules_compiler_maneuvers_b.md`), each `5` steps, with style-file + mechanic-cluster scoping (no exhaustive failing-maneuver name lists).
  - Split IR widening (`5e-a` Step 3, incl. fixing `isMagical: true` on `retaliate`) from `action_support_lower.ts`, introducing lowerer helpers alongside the pattern slices that actually emit them (`5e-a` Step 5, `5e-b` Steps 1–4).
  - Widen `CompiledActionIR`/`CompiledHookIR` + `compiler_adapter.ts` for `heal`/`cleanse`/`boon` while keeping `ability_adapter.ts` on legacy path until `5h` (over early cutover in `5e` or dropping heal/boon maneuvers).
  - Add all `302` maneuvers directly to `corpus.test.ts` with `MAX_ESCAPE_HATCHES = 2` (over a separate test file).
  - Handle `\longreminder`, `$name`, and minor prose typos (`"targets against"`, `"with that deals"`, `"on an 7"`) in normalizer/parser without editing `combat_styles/*.ts`.
- **Multi-Part LOC Headroom & Cross-Doc Sync:**
  - `clause_patterns.ts`: `1256L` → `~45L` barrel (+ 10 focused `parser/patterns/*.ts` arrays built with terse `pat()` templates, each `< ~400L`), leaving clean room for Stage `5f` (`978` spells/cantrips).
  - `ability_parser.ts`: `920L` → `< ~450L` (sentence/header logic moved to `parser/sentence_segmenter.ts`; `parseActiveAbility` split into `AbilityAccumulator` + `foldClauseItem` + `buildParsedAbility`).
  - `action_lower.ts`: stays `< ~470L` (`spatialRiders`, `exertionConditions`, `retaliate`/`heal` hooks, `removeConditions`, `targetScope` live in `lower/action_support_lower.ts`).
  - `src/compiler/` pure non-test `.ts` count: `24` → `32` (`5e-a`) → `36` (`5e-b`) (`+12` total: `5e-a` Steps 1 `+1`, 2 `+4`, 4 `+1`, 5 `+2`; `5e-b` Steps 1–4 `+1` each).
  - `rules_compiler_plan.md` Stage `5e` row synced to both sub-plans and marked **Done** at `5e-b` Step 5 completion.

## 8. Stage `5e-a` Exit Snapshot

- **Pure non-test `.ts` modules under `src/compiler/`:** `32` (`24 → 32`, `SKILL.md` + `skill_map.test.ts` in 1:1 parity).
- **Combined active-ability registry:** `activeAbilityRegistry` (single validated `createPatternRegistry` over `CORE_ATTACK_DEFENSE_PATTERNS`, `MANEUVER_MODIFIER_PATTERNS`, `SPELL_BUFF_PATTERNS`, `MANEUVER_ATTACK_PATTERNS`, `MANEUVER_BRAWLING_FOLLOWUP_PATTERNS`; `0` collisions).
- **Live 302-maneuver dry-run sweep:** `{ total: 302, ok: 139, unparsed: 163, other: 0, extractFail: 0 }` (up from `46/302` baseline and `75/302` after Step 4).
  - Per-style `ok/total`: Brute Force `22/33`, Dirty Fighting `31/45`, Ebb and Flow `1/30`, Flurry of Blows `27/39`, Herald of War `0/34`, Mobile Hunter `0/21`, Perfect Precision `16/22`, Rip and Tear `11/25`, Unbreakable Defense `4/24`, Non-Style Maneuvers `27/29`.

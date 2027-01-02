# Phase 5: Rules-Text Compiler — Staged Master Plan

> **Document Type:** Staged multi-session master plan for Phase 5 of [combat_simulator_roadmap.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/combat_simulator_roadmap.md).
> Following the lesson from the `boardgame` card-compiler (which required many separate plans for a simpler ruleset), **every stage below (`5a`–`5h`) requires its own grounded sub-plan session (`Rise/.agent/planning/<sub-plan>.md`) before implementation.** Do not implement a stage directly from this document.
>
> _(Supersedes the earlier `5a`/`5b`/`5c` summary split in `combat_simulator_roadmap.md`, now synced to `5a`–`5h`.)_

---

## §0 Baseline, Verified Corpus & Session Protocol

- **Verified `HEAD` (Rise):** `6ab52d648` (`remove completed plans`). Working tree: clean except unrelated roadmap/doc cleanup.
- **Verified baseline & live 6-corpus coverage (`npm.cmd run audit:rules -- --coverage` on `6ab52d648`):**
  - Default `npm.cmd run verify` gates: `eol,armor-lock,feats-lock,materials-lock,weapons-lock,typecheck,lint,prettier-check,test,validate:stamina,validate:monsters,lint:latex`
  - `feats-lock`: `89` feats, `428` features, normalized `sha256=4e5e899e7f5c`
  - `src/compiler/`: **`63` pure non-test `.ts` modules** (root core + `data/`, `lower/`, `parser/`, `parser/patterns/`)
  - **Live coverage:** `archetype` **456/456** (`100.0%`), `augment` **59/59** (`100.0%`, `11` excl), `feat_feature` **312/337** (`92.6%`, **`25` `unsup`**, `91` excl), `maneuver` **302/302** (`100.0%`), `cantrip` **6/11** (`54.5%`, **`5` `gap`**, `10` excl), `spell` **866/866** (`100.0%`, `91` excl), `ritual` `0/0` (`169` excl), `material` **15/15** (`100.0%`) → **TOTAL 2016/2046 (`98.5%` combat, `83.4%` total; `0` partial, `25` `unsup`, `5` `gap`, `372` excl, `0` hatch, `0` `gradReady`)**.
  - `corpus.test.ts` ratchets: `MIN_COMPILED = 2041`, `MIN_MANEUVERS_COMPLETE = 302`, `MIN_CANTRIPS_PARSED = 11`, `MIN_SPELLS_PARSED = 877`, `MAX_ESCAPE_HATCHES = 0`, `MAX_SPELL_GAP = 0`.
- **Verified corpus inventory on `HEAD`:**

| Corpus                   | Source Path                                                                                         |                        Verified Count | Key Structural Facts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------ | --------------------------------------------------------------------------------------------------- | ------------------------------------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Archetypes               | `typescript/src/classes/archetypes/` (`ARCHETYPE_REGISTRY`)                                         | `65` archetypes / `459` `RankAbility` | `60` with embedded `\begin{...}` envs; complexity `{0: 137, 1: 174, 2: 126, 3: 15, 4: 7}`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Archetype Augments       | `\parhead{...}` in `typescript/src/classes/archetypes/`                                             |               `70` `\parhead` headers | Mix of maneuver/spell augments (`excess rank` scaling) and `>= 19` non-augment headers (`Rituals` ×5, wizard workshop/alchemical ×7, `Arcane Tattoo`/`Expanded Sphere Access`/`Ritual Master`/`Sphere Specialization` ×4, `Covenant of ...` ×3). Several non-augment headers are **combat-relevant** (e.g., `wizard.ts:222` `Arcane Tattoo`, `wizard.ts:240` `Sphere Specialization`, `votive.ts:246–250` `Covenant of Bloodforging`/`Bloodsharing`/`Soulcursing`) and are explicitly assigned to **`5g`** by `5a`'s audit + `combat_relevance_overrides.ts`. |
| Feats                    | `typescript/src/generated/feats.generated.ts` (`FEATS_DATA`)                                        |           `89` feats / `428` features | `32` embedded envs (`11` `magicalactiveability`, `10` `activeability`, `5` `sustainability`, `2` `magicalsustainability`, `2` `magicalattuneability`, `1` `triggeredability`, `1` `magicaltriggeredability`). Tags: `Combat: 18`, `Combat, Magical: 1`, `Casting, Magical: 28`, `Magical, Spell: 2`, `Skill: 20`, `General: 13`, `General, Magical: 4`, `Ancestry: 2`, `Ancestry, Magical: 1`.                                                                                                                                                                |
| Maneuvers                | `typescript/src/abilities/combat_styles/` (`allCombatStyles`)                                       |                       `302` maneuvers | `38` with structured `.attack`, `13` using `functionsLike` (`9/13` use `abilityType: 'ability'` targeting `'trip'`/`'grapple'`/`'parry'`), `0` `narrative`/`mobility`-only, `0` `forMonster`.                                                                                                                                                                                                                                                                                                                                                                 |
| Cantrips & Spells        | `typescript/src/abilities/mystic_spheres/` (`allMysticSpheres`)                                     |  `21` cantrips + `957` spells (`978`) | `452` with structured `.attack`, `149` non-ritual `functionsLike` (rituals/comments account for additional grep matches; re-verified in `5a`), `51` `narrative`/`mobility`-only, `0` `forMonster`.                                                                                                                                                                                                                                                                                                                                                            |
| Rituals                  | `typescript/src/abilities/mystic_spheres/` (`rituals`)                                              |                         `169` rituals | Auto-excluded from combat-relevant denominator.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Weapon Special Materials | `comprehensive_codex/Equipment.tex` L718–815 + `comprehensive_codex/Feats.tex:670` (`Dragon Types`) |                        `15` materials | Table + `\parhead{...}` prose (`Diamondsteel`, `Pure Diamondsteel`, `Adamantine`, `Pure Adamantine`, `Starmetal`, `Pure Starmetal`, `Voidstone`, `Pure Voidstone`, `Mithral`, `Pure Mithral`, `Silver`, `Sanctified Silver`, `Cold Iron`, `Dragonfang`, `Ancient Dragonfang`). `Equipment.tex:764,766` delegates dragon element tag, breath shape, source, and defense to `\tref{Dragon Types}` (`Feats.tex:670`; duplicated in `UncommonSpecies.tex:212`). No TS extractor yet; `5d` extracts both into a **locked generated table**.                        |
| Starter Builds           | `typescript/data/builds/*.json`                                                                     |                            `8` builds | `4` stock level-11 baselines + `4` level-11 outliers (`outlier_crit_explosion_striker`, `outlier_dual_strike_stacker`, `outlier_buff_stacking_caster`, `outlier_stamina_burst`).                                                                                                                                                                                                                                                                                                                                                                              |

- **Existing assets to reuse (do not rebuild):**
  - `typescript/src/abilities/spell_profile.ts` (851L): reuse canonical enums (`RANGE_ORDER`, `AREA_SIZE_ORDER`, `SPELL_AREAS`, `DEFENSE_TYPES`, `BASE_APPLIED_EFFECTS`), **not** `resolveSpell()` verbatim — `resolveSpell()` (L562–640) hardcodes `getSpellByName()`, silently catches missing bases, drops `exceptThat` from `attack`/`effect`, and ignores `functionsLike.abilityType` (missing `abilityType: 'ability'`, used by `9/13` maneuver `functionsLike` entries).
  - `typescript/src/abilities/constants.ts` (49L): exact boilerplate constants (`MULTIHIT_CRIT`, `POISON_CRIT`, `DELAYED_HALF`, `BURNING_HALF`, `BLEEDING_HALF`, `MINOR_STAMINA`, `EXCEPT_NOT_DEEP`, `BARRIER_COOLDOWN`, `BRIEF_COOLDOWN`, `INJURY_CRIT`, `CRIT_BECOMES_CONDITION`, `BRIEF_PRONE`) and `ABILITY_ROLES` (25 roles) — short-circuit by exact/identity match before invoking general clause parsing.
  - `typescript/src/combat/combat_types.ts` (383L): defines `CombatHookKind`, `CombatHookEffect` (7 variants), `ActiveEffect`, `AttackActionSpec`, `CombatantSnapshot`, `WeaponSnapshot`, `ModifierEntry`, `EffectId` (**27** entries), and `DprAttribution`. Note **two verified drifts**:
    1. **Symmetric `EffectId` drift:** overlap with `BASE_APPLIED_EFFECTS` (41) is only **20** — `21` appear only in `BASE_APPLIED_EFFECTS`, **7** `EffectId` entries (`bleed`, `burn`, `corrode`, `distracted`, `sickened`, `unaware`, `unconscious`) are missing from `BASE_APPLIED_EFFECTS`, and `\enraged` (used in `herald_of_war.ts:17,31`, `prayer.ts:81`) is in neither.
    2. **Dead hook enum variants:** `onTurnStart`, `onTurnEnd`, and `onTriggered` are already declared (`combat_types.ts:241–244`) with **zero** dispatch sites in `src/combat/`, and `ability_adapter.ts` sets `hooks: []` at all 3 return sites (L462, L500, L542).
  - `typescript/src/builds/build_parity.ts` (68L) & `build_loader.ts` (185L): isolate `sheetSnapshot` parity checks from compiled stats (`build_parity.ts` currently diffs `Creature` vs. `SheetSnapshot.derivedStats` only; `5g` adds a `diffCreatures` / modifier-level helper for dual-staging-`Creature` oracle checks).
  - `typescript/eslint.config.mjs` (closed in `5a`, L75–148): `normalizeTagString` was extracted out of `ability_adapter.ts` into pure leaf `src/core_mechanics/tag_utils.ts`, and `src/compiler/**/*.ts` is now lint-locked pure (including the `JSON.stringify` ban).
- **Legacy code retained as parity oracle until `5h-b`:**
  - `*Modifiers(creature, rank)` functions: called via `ARCHETYPE_REGISTRY[...].applyModifiers` **and** imported/called directly by `stock_characters/*.ts`.
  - `parse_attack_effect.ts` (current runtime caller: `ability_adapter.ts:383`; test callers: `parse_attack_effect.test.ts`, `parse_cooldown_repro.test.ts`, `parse_archetype_active_ability.test.ts`, `ability_adapter.test.ts:206`).
  - `parse_archetype_active_ability.ts` (current runtime caller: `creature_to_build_spec.ts:83`; test caller: `parse_archetype_active_ability.test.ts`).
  - `applyArchetypeActiveAbilities()` in `apply_archetypes.ts` (current runtime callers: `build_loader.ts:338` and archetype source files under `src/classes/archetypes/`). **Important:** `apply_archetypes.ts` also exports `getArchetypeRanks(level)` (used by `creature_to_build_spec.ts`, `stock_characters/*.ts`, and `apply_archetypes.test.ts`), so `5h-b` removes only `applyArchetypeActiveAbilities()`, not the file.
- **Session & stop-and-flag rules:**
  - Start every sub-plan session by re-verifying `git status --short` and `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` (in `typescript/`).
  - Never read or rewrite `creature.ts` or `sheet_worker.ts` whole; use `rg -n` + bounded line slices.
  - Do not execute Stage `N+1` inside Stage `N`'s session. Stop after Stage `N`'s exit gate and update the §0 Stage Tracker below plus `combat_simulator_roadmap.md` when closing a roadmap milestone.
  - Keep every stage's sub-plan `<= ~300` lines / `<= 6` steps as a soft target (document explicit rationale for justified wave/parallelism exceptions like `5b`'s 7 steps); split broad corpora (`5f`, `5g`) into multiple sub-plans rather than authoring monolithic plans.

### Stage Plan & Execution Sequence

| Stage | Name                                                | Dedicated Sub-Plan File                                  | Depends On                   | Est. Sessions | Mode                    | Status                           |
| ----- | --------------------------------------------------- | -------------------------------------------------------- | ---------------------------- | ------------- | ----------------------- | -------------------------------- |
| `5a`  | Corpus Audit & Compiler Foundations                 | `rules_compiler_core.md`                                 | Phases 2–4                   | 1–2           | Own sub-plan session    | **Done** (`2026-12-27`)          |
| `5b`  | Engine Hook Extensions (3 Internal Vertical Slices) | `rules_compiler_engine_hooks.md`                         | `5a` audit + `effect_ids.ts` | 1–2           | Own sub-plan session    | **Done** (`2026-12-27`)          |
| `5c`  | Outlier-First & Benchmark Vertical Slice            | `rules_compiler_outlier_slice.md`                        | `5a`, `5b`                   | 1–2           | Own sub-plan session    | **Done** (unlocks `5d`/`6a`)     |
| `5d`  | Weapon Special Materials & Archetype Augments       | `rules_compiler_materials_augments.md`                   | `5b`, `5c`                   | 1             | Own sub-plan session    | **Done** (`2026-12-27`)          |
| `5e`  | Broad Active Maneuvers (`302`)                      | `rules_compiler_maneuvers_a.md` + `rules_compiler_maneuvers_b.md` | `5b`, `5c`                   | 2             | 2 sub-plan sessions     | **Done** (`2026-12-27`)          |
| `5f`  | Broad Active Spells & Cantrips (`978`)              | `rules_compiler_spells_*.md` + Spell Coverage Parts 1–3  | `5b`, `5c`                   | 2–3           | Completed               | **Done** (`866/866` `100.0%` combat spells, `91` excl, `0` hatch; cantrips `6/11` combat, `5` `gap` out of spell-series scope) |
| `5g`  | Broad Archetypes (`456`) & Feats (`428`)            | `rules_compiler_archetypes_feats_*.md` (`5g-1`/`5g-2a`/`5g-2b`/`5g-3`) + `rules_compiler_hardening` | `5b`, `5c`                   | 2–3           | Completed               | **Done** (`456/456` arch, `59/59` aug; `rules_compiler_hardening` resolved the `25` feat tail & allowlisted `5` cantrip gaps; `14` `embedded_action_ref` deferred) |
| `5h-a` | Practical Compiler Cutover & Balance Readiness | `rules_compiler_practical_cutover.md` | `5d`–`5g` | 1 | Own sub-plan session | **Done** (`2026-12-28`, `be5b9ed86`; default-on `useCompiler: true` + `actionMode: 'fallback'` + `--legacy` opt-out) |
| `5h-b` | Legacy Retirement & Full Parity Cutover | `rules_compiler_retirement.md` | `5f`, `5h-a` | 1–2 | Own sub-plan session | **Done** (`2026-12-31`; legacy parsers, `applyArchetypeActiveAbilities`, `applyModifiers`, and 65 `*Modifiers()` removed; `2016/2046` `98.5%` combat-relevant, `0` hatch) |

_(Note: Each sub-plan pins its own `inline` / `subagent` / `parallel` Execution Plan table per `create-project-plan` §0. `5d`–`5g` should run sequentially by default — or parallelize only disjoint sub-steps with an explicit shared-file owner — because they contend on **`ast.ts`, `visitor.ts`, `lower.ts`, `corpus.test.ts` (ratchet ceilings), `SKILL.md`/`skill_map.test.ts`, and `combat_relevance_overrides.ts`**, in addition to `build_loader.ts`/`build_validator.ts` (`5d`+`5g`) and `ability_adapter.ts` (`5e`+`5f`).)_

```mermaid
flowchart LR
  P5a["5a: Audit & Core"] --> P5b["5b: Engine Hooks"]
  P5b --> P5c["5c: Outlier Slice"]
  P5c --> P5d["5d: Materials & Augments"]
  P5d --> P6a["Phase 6a: Early Outlier Diagnostics"]
  P5c --> P5e["5e: Maneuvers (302)"]
  P5c --> P5f["5f: Spells & Cantrips (978)"]
  P5c --> P5g["5g: Archetypes (459) & Feats (428)"]
  P5d --> P5h["5h: Retirement & Cutover"]
  P5e --> P5h
  P5f --> P5h
  P5g --> P5h
  P5h --> P6b["Phase 6b: Full Balance Audit"]
```

_(Note: All 8 current `typescript/data/builds/_.json`files omit`equipment.specialMaterials`and`abilities.augments`, so `6a`waits on`5d`— or`5c` adds explicit materials/augments to outlier JSONs first — so Diamondsteel and augment damage appear in early diagnostics.)\*

---

## §1 Goal, Non-Goals & Architectural Decisions

### Goal

Deliver a **unified, drift-free, auditable rules-text compiler** covering Rise's **6 combat corpora** — archetypes, archetype augments, feats, maneuvers, cantrips/spells, and weapon special materials — lowered cleanly onto Phase 2's immutable engine hooks, with zero silent drops and verified parity before retiring legacy `*Modifiers()` and regex parsers.

### Measurable Exit Criteria (Full Phase 5)

1. Every unit across all 6 corpora is classified by the compiler as `complete`, `partial`, `unsupported`, `unsupported_engine_gap`, or `excluded_non_combat` — **zero silent drops**.
2. Combat-relevant coverage meets explicit numeric ratchet ceilings locked per sub-plan in `corpus.test.ts` (`100%` of starter/outlier build dependencies by `5c`; explicit per-corpus `compiled >= N` floors and reviewed `escapeHatch <= M` ceiling by `5h`).
3. Weapon special materials (`15`) and combat-relevant archetype augments are actively compiled in `build_loader.ts` (no longer informational).
4. Hand-written `*Modifiers()` and legacy parsers (`parse_attack_effect.ts`, `parse_archetype_active_ability.ts`) are retired in `5h` with zero parity regressions against the `5a`–`5g` oracle and passing negative `rg` gates.

### Non-Goals

- **Magic items & consumables compilation** (deferred past Phase 5; `equipment.magicItems` stays informational until a post-Phase-5 plan).
- **Monster-only abilities / `monsters_from_ui.ts` attacks** (out of scope; `forMonster` count in `allCombatStyles` / `allMysticSpheres` is `0`).
- **2D spatial grid / flanking / line-of-sight geometry** (range/area stay abstracted).
- **Migrating `Feats.tex` or `Equipment.tex` away from LaTeX** (`.tex` stays the human-edited source of truth).
- **Rewriting `creature.ts` or `sheet_worker.ts`** or changing the Roll20 export schema.

### Locked Design Decisions (Why)

1. **Dedicated upfront Engine Hook Extensions stage (`5b`), sliced internally into 3 sequential vertical steps (`5b.1`–`5b.3`):**
   - _Why:_ `CombatHookEffect` currently covers only 7 variants (`apply_effect`, `extra_damage`, `expand_explosion`, `crit_accuracy`, `repeat_attack`, `dot`, `modify_stamina`), `onTurnStart`/`onTurnEnd`/`onTriggered` have zero dispatch sites, and effect-only buffs (_Fire Shield_, _Arcane Surge_, _Haste_) are silently dropped by `parseAttackEffect()`. Solving the missing mechanics upfront in `5b` — **as 3 sequential internal vertical slices** to control blast radius — prevents churn inside `CombatHookEffect` across 4 parallel corpora. Note `5b` depends on `5a`'s audit output and `src/core_mechanics/effect_ids.ts` leaf module, not on the compiler core itself.
   - **Discriminated `CombatActionSpec` union:** Replace `AttackActionSpec[]` on `CombatantSnapshot.actions` with a discriminated `CombatActionSpec` union (`attack | self_buff | zone | heal`) so pure buffs, sustains, zones, and heals share one action model with AI, prebuffs, and tests instead of stuffing dummy fields into `AttackActionSpec`.
2. **`*Modifiers()` stays as a parity oracle through `5a`–`5g`, retired in `5h`:**
   - _Why:_ `build_loader.ts` and all 11 `stock_characters/*.ts` files currently produce `0` parity diffs across all 8 starter builds. Keeping them read-only as an oracle lets `5c`–`5g` prove exact numeric parity before a single atomic cutover/deletion in `5h` (explicitly covering both static `build_loader.ts` parity and `stock_characters/*.ts` active-ability grants).
3. **Locked generated table for Weapon Special Materials (`15`) + `Dragon Types` (`Feats.tex:670`); Archetype Augments in `5d`; combat-relevant non-augment `\parhead` headers in `5g`; defer Magic Items:**
   - _Why:_ Special materials (e.g., _Diamondsteel_ crit accuracy, _Adamantine_/_Starmetal_/_Voidstone_ extra damage) and augments (_Mighty Maneuver_, _Finishing Maneuver_, _Ambush Maneuver_, _Flurry Maneuver_) directly drive specialized outlier damage; magic items/consumables are lower leverage for initial outlier attribution. Extracting the 15 material rows + `Dragon Types` (`Feats.tex:670`) into a **locked generated table** (`materials.generated.ts` + checksum lock, mirroring `feats.generated.ts`) avoids parsing `"as voidstone"` / `"It is also silver"` inheritance strings at runtime — only embedded prose (like _Dragonfang Breath_) enters the clause compiler. Combat-relevant non-augment `\parhead` headers (`Arcane Tattoo`, `Sphere Specialization`, `Covenant of ...`) stay in **`5g`** alongside the rest of archetypes.
4. **Dynamic per-unit combat-relevance derivation + small hand-maintained overrides (`5a`):**
   - _Why:_ Coarse category exclusions miss combat-relevant `General`/`Skill`/`Ancestry` feat features (e.g., _Arbalist_, _Ascetic_, _Toughness_) while polluting the denominator with non-combat archetype rank abilities. Deriving relevance dynamically in `src/scripts/audit_rules.ts` with a small hand-maintained `src/compiler/data/combat_relevance_overrides.ts` (no checked-in auto-generated manifest) keeps metrics honest, assigns every unit an owning stage (including combat-relevant non-augment `\parhead` headers → `5g`), and keeps progress monotonic across sessions.
5. **Reuse structured fields and canonical enums — build a strict `resolveFunctionsLike()`:**
   - _Why:_ `452` spells + `38` maneuvers already have structured `.attack`, and `149` spells + `13` maneuvers use `functionsLike`. However, `spell_profile.resolveSpell()` is spell-only, silently swallows missing bases, drops chained `exceptThat` clauses, and ignores `abilityType: 'ability'` (used by `9/13` maneuver `functionsLike` entries). A dedicated `resolveFunctionsLike()` in `src/compiler/` handles `spell | cantrip | maneuver | ability | ritual` with a universal-ability lookup table, chained `exceptThat` preservation, and loud missing-base diagnostics.
6. **Adopt `boardgame`'s best compiler patterns on day 1 and explicitly guard against its real pain points:**
   - _Adopt:_ thin corpus-specific front-ends feeding a shared clause parser/IR, exact-match short-circuit for `abilities/constants.ts`, hybrid total lexer + combinators + load-time-validated typed slot-pattern DSL, **single-stream multi-sentence grammar** (`.` kept as tokens with token-level abbreviation lookahead), **uniform `Parser<T>` signature** and **compositional target combinators**, parse-only gate separated from lowering, typed handles, structured target AST, shadow-compiled escape-hatch `graduationReady` checks with **structural drift validation and copy-pasteable diff diagnostics**, **hard-fail CI monotonic corpus ceilings** (`compiled >= N`, `escapeHatch <= M`, fail on unexpectedly `graduationReady` overrides from `5a`/`5c` onward), **`[RULE OF TWO CANDIDATE]`** CLI warning for repeated escape-hatch categories (`>= 2`), `--cluster-unparsed` CLI (plus targeted `--corpus`/`--build`/`--unit` filters), parameter-invariance tests, **`ts.createSourceFile`** for symbol/audit tooling (not regex brace scanners), soft module LOC targets (`<= ~450L`) with upfront subdirectory/test sharding, and a living `skill_map.test.ts`.
   - _Prevent:_ single-entity leakage into core AST unions (**Rule-of-Two** gate) and speculative optional grammar branches matching zero real corpus units, greedy `SIGNED_NUM_RE` lexing (breaks `2d6`, `3-5`, `1st`, `1+2`), circular re-export barrels / TDZ hacks (`lazySubtype`, `lazyCardFilter`, callback injection), unguarded first-match-wins shadowing in `matchTable` and greedy non-backtracking `rawUntil`, eager `. ` splitting causing hardcoded continuation pre-passes / mutable `lastSection` state machines / in-place AST mutation / `\u0000` sentinel hacks, flat longest-first composed target-phrase tables, string round-tripping / `string → AST | null` sub-parser wrappers / synthetic string rewriting inside combinators, duplicate word-canonicalization helpers, `partial` runtime execution (**fail-closed** strict default), free-text escape-hatch tags (**closed union** `reasonCode` & category) or unscoped override keys, implicit var-name/AST-`JSON.stringify` hacks (and ESLint flat-config block overwrites), duplicated/incomplete recursive AST switches (ban silent no-op lowerers), synthetic runtime objects for pure predicate checks, dropped/overwritten `ParseDiag` / non-`Set` expected labels across sub-cursors, magic token-count offset slicing, duplicated normalization across compiler and `--cluster-unparsed`, proper-name mutation during number-word rewriting, and re-implemented combat formulas inside lowerers.
7. **One canonical combat `EffectId` leaf module (`src/core_mechanics/effect_ids.ts`) + explicit `excluded_non_combat` map:**
   - _Why:_ `BASE_APPLIED_EFFECTS` (41) and `EffectId` (27) have **symmetrically drifted** (only 20 overlap; 7 `EffectId` entries are missing from `BASE_APPLIED_EFFECTS`, 21 vice versa), and `\enraged` sits in neither. Placing the unified combat `EffectId` union and exhaustive `excluded_non_combat` map in `src/core_mechanics/effect_ids.ts` keeps `abilities/`, `combat/`, and `compiler/` synchronized at compile time with zero circular imports.
8. **Dedicated `materialBonus` and `augmentBonus` buckets in `DprAttribution` + per-slot `specialMaterials` spec:**
   - _Why:_ Dedicated attribution buckets preserve exact additive attribution for Phase 6 outlier diagnostics. Replacing the unused `BuildEquipment.specialMaterials?: Record<string, string>` with a structured per-slot/weapon-entry spec handles dual-wielded identical weapons with different materials and `Dragonfang` `dragonType` sub-choices cleanly.

---

## §2 Cross-Stage Compiler Contracts

Each sub-plan refines internal details for its stage without breaking these shared boundaries.

### §2.1 Pipeline Architecture (`typescript/src/compiler/`)

Rather than funneling 6 structurally different corpora through one monolithic parser entry point, **thin corpus-specific front-ends** extract and desugar each shape into typed intermediate units that feed a **shared clause parser and shared IR**:

```text
Thin Corpus Front-Ends:
  • Maneuvers / Spells / Cantrips → structured .attack + strict resolveFunctionsLike()
  • Feats (feats.generated.ts)    → descriptionRaw + embeddedAbilities[] + \plus deltas
  • Archetypes / Augments         → \rank{N} slicer + \parhead sub-choice splitter
  • Materials (materials.gen.ts)  → locked Equipment.tex + Dragon Types rows;
                                    only embedded prose (e.g. Dragonfang Breath) → clause parser
        ↓ (typed intermediate unit + exact constants.ts short-circuit)
Shared Clause Pipeline:
  1. Normalize    (single shared module consumed by compiler & --cluster-unparsed;
                   LaTeX macros → canonical tokens; strip comments/braces/formatting;
                   protect proper names from number-word rewriting; no fragile verb
                   uninflection, no \u0000 sentinels, no bespoke grouping rules)
  2. Tokenize     (total single-pass lexer preserving raw source offsets; never throws;
                   unsigned ints + separate +/- tokens, explicit dice 2d6, ranges 3-5,
                   and ordinals 1st — no greedy SIGNED_NUM_RE)
  3. Parse → AST  (strictly uniform TokenCursor → ParseResult<T> combinators + load-time-validated
                   typed slot-pattern DSL — no string → AST | null sub-parser wrappers;
                   single-stream multi-sentence grammar keeping `.` as tokens with token-level
                   abbreviation lookahead, never `\u0000` sentinels, hardcoded continuation pre-passes,
                   mutable `lastSection`/line-index state machines, or in-place AST mutation;
                   compositional target combinators — no flat longest-first composed phrase tables;
                   propagate/merge furthestErr with equal-pos Set<string> union across sub-cursors;
                   no string round-trips, no synthetic string rewriting inside combinators,
                   no magic token-count offset slicing, no speculative optional branches with 0
                   real corpus matches, and load-time shadowing/ambiguity tests for pattern tables;
                   closed unions; structured target AST)
  4. Lower → IR   (parse-only gate separated from lowering; typed handles, no magic var names,
                   no JSON.stringify lookahead, no synthetic runtime entities for pure predicates,
                   and no silent no-op lowerer branches; target canonical Phase 2 evaluators/hooks)
  5. Diagnostics  (closed reasonCode union + exact CompileStatus + offending clause span)
```

- **Pure package boundary (ESLint-enforced since `5a`):** `src/compiler/**/*.ts` is locked in `typescript/eslint.config.mjs:75–148` to import **only** from `abilities/`, `generated/`, `core_mechanics/`, and shared IR types — never `Creature`, `weapons.ts`, `sheet_worker.ts`, `combat_turn.ts`, or Node/compiler APIs (`fs`, `path`, `process`, `typescript`), and bans `JSON.stringify` AST lookahead. **ESLint flat-config trap:** when adding new rules for `src/compiler/**/*.ts`, always **merge into the existing block** (`L75–148`) — adding a second block with `no-restricted-syntax` silently overwrites the first. Keep the internal module graph strictly **acyclic** (leaf parsers never re-export parent dispatchers; no TDZ `lazy*` shims or callback injection) and keep word canonicalization in one shared helper (`canonicalizeWord`).
- **4-file vertical slice rule:** Every new compiler capability ships atomically with (1) AST/IR type, (2) parser combinator/pattern rule, (3) lowerer handler, and (4) unit + parameter-invariance tests.
- **Single `never`-exhaustive AST visitor:** Centralize recursive AST traversal/mapping/querying in one helper in `5a` with a `never` exhaustiveness check and a unit test verifying every wrapper node (including delayed/trigger wrappers) is visited (no hand-copied recursive switches; no `JSON.stringify` fallback queries in lowerers).
- **Soft module LOC target (`<= ~450L`) & upfront directory/test sharding:** Extract domain helpers early rather than letting parser/lowerer files balloon past ~450 lines (`normalize.ts` is already `488L` post-`5a` and should split before expanding in `5c`+). Plan the `src/compiler/{frontends,parser,lower}/` subdirectory split before `5e` expands past `5a`'s flat 13 files, and shard invariance tests per domain (do not grow a single 1,000+ line `invariance.test.ts`).
- **Real-corpus-only grammar rule:** Every pattern rule and optional branch added in `5c`–`5g` must match `>= 1` real corpus unit — prune speculative optionals early to prevent shadowing and dead AST variants.
- **Rule-of-Two AST gate:** Do not add 1-of-1 bespoke concepts to canonical AST unions. Keep truly unique effects in the explicit Escape Hatch Registry.
- **Shadow-compiled Escape Hatch Registry:** Bespoke 1-of-1 effects live in a small, auditable registry keyed on full **`unitKey`** (never bare name) and tagged with a closed category union. Validate entries with **both** normalized-text pinning **and** structural drift checks (matching `corpus`, `type`/`cost`, or embedded-ability presence) emitting copy-pasteable expected diffs on mismatch. The compiler runs parse-only checks against escape-hatch entries in shadow mode and flags `graduationReady: true` when the general compiler can handle them.
- **Tooling & doc-drift hygiene:** Any symbol-extraction or audit CLI uses the TypeScript Compiler API (`ts.createSourceFile`), never regex brace scanners. `skill_map.test.ts` parses `Rise/.agent/skills/rules-compiler/SKILL.md` and asserts 1:1 parity with `.ts` files under `typescript/src/compiler/`.

### §2.2 Compile Result, Strict Runtime & Coverage Contract

```ts
export type CorpusKind =
  | "archetype"
  | "augment"
  | "feat_feature"
  | "maneuver"
  | "spell"
  | "cantrip"
  | "ritual"
  | "material";

export type CompileStatus =
  | "complete"
  | "partial"
  | "unsupported"
  | "unsupported_engine_gap"
  | "excluded_non_combat";

export type CompileReasonCode =
  | "MISSING_BASE_ABILITY"
  | "MISSING_HOOK_DELAYED_DMG"
  | "MISSING_HOOK_RETALIATION"
  | "MISSING_HOOK_HEAL_WOUND"
  | "MISSING_HOOK_EXTRA_ACTION"
  | "MISSING_HOOK_ZONE_BARRIER"
  | "UNPARSED_CLAUSE"
  | "NON_COMBAT_CLAUSE"
  | "BESPOKE_ESCAPE_HATCH"; // Extend only as closed union members confirmed by 5a audit

export interface CompileDiagnostic {
  corpus: CorpusKind;
  unitKey: string; // Stable unique key (e.g. "feat_feature:Ascetic:12:0")
  status: CompileStatus;
  clauseText?: string; // Exact offending span (required for partial/unsupported*)
  reasonCode: CompileReasonCode;
  escapeHatch?: boolean;
  graduationReady?: boolean; // Set when shadow parse succeeds for an escape-hatch entry
}
```

- **Fail-closed runtime & CI semantics (strict by default):** Runtime loaders and CI reject `partial`, `unsupported`, and `unsupported_engine_gap` results for required build units rather than silently executing a half-parsed ability. `partial` results are emitted **only** in dry-run audit and coverage CLI reports.
- **Hard-fail corpus ratchet (from `5a`/`5c` onward):** Mirror `boardgame`'s `corpus.test.ts` pattern — pin monotonic ceilings (`compiled >= N`, `escapeHatch <= M`), verify pinned rules-text hashes against drift, and **hard-fail CI** whenever an escape-hatch entry becomes unexpectedly `graduationReady: true`.
- **Automated Rule-of-Two CLI check:** Audit CLI counts escape-hatch entries per closed category/`reasonCode` and prints `[RULE OF TWO CANDIDATE]` whenever a tag appears `>= 2` times.
- **Cross-corpus & feat unique-key invariant:** Always namespace `unitKey` and `resolveFunctionsLike()` lookups by `corpus`/`abilityType` — `5a` verified `'rain of arrows'` and `'static shock'` collide across maneuvers and spells. Feat features additionally key on `(featName, level, occurrenceIndex)` (matching `feats.generated.ts` §2.1 hazards — never `name` alone, since names like `Sanctified Garb\plus` repeat across levels). Escape-hatch entries also key strictly on full `unitKey`.
- **Dual coverage, clustering & targeted filters:** Every audit CLI emits both `combatRelevant` `%` (combat-relevance-filtered denominator) and `totalCorpus` `%`, and supports `--cluster-unparsed --min-count <n>` reusing the compiler's shared normalizer (never duplicating normalization constants) to rank recurring blocking `reasonCode` + clause clusters. Add targeted **`--corpus <kind>`, `--build <name>`, and `--unit <unitKey>`** flags in `5c`/`5e` (mirroring `boardgame`'s `validate:deck -- <Deck> --summary --incomplete`) so workers can debug individual builds or abilities without dumping the full 6-corpus report.
- **Canonical `EffectId` reconciliation (`src/core_mechanics/effect_ids.ts`):** Consolidate `BASE_APPLIED_EFFECTS` (41) and `EffectId` (27) — currently overlapping on only 20 entries, with 7 `EffectId`-only (`bleed`, `burn`, `corrode`, `distracted`, `sickened`, `unaware`, `unconscious`) and 21 `BASE_APPLIED_EFFECTS`-only — plus `\enraged`, into one canonical pure leaf module (`src/core_mechanics/effect_ids.ts`) imported by `spell_profile.ts`, `combat_types.ts`, and `src/compiler/`. Add an explicit exhaustive `excluded_non_combat` map for non-combat effects (`teleport`, `liquify`, `unable to breathe`, etc.).

### §2.3 Rule Precedence & Parity Oracle Contract

- When TypeScript code disagrees with `.tex`, canonical `.tex` wins (`comprehensive_codex/Combat.tex`, `Feats.tex`, `Equipment.tex`, `characters/resources.tex`, `core_book/Reference.tex`, `core_book/Glossary.tex`). Record whether each discrepancy is a bug or intentional simplification.
- **Dual isolated staging-`Creature` oracle:** Because `*Modifiers()` mutates `Creature` directly, calls `applyArchetypeActiveAbilities()`, and sometimes grants maneuvers/spells (e.g., `barbarian.ts:662-663`), parity checks during `5c`–`5g` **must** instantiate two isolated staging `Creature`s (one running `*Modifiers()`, one running the compiled pre-snapshot static passive pass) and compare them via a dedicated `diffCreatures` / modifier-level diff helper — never running both on the same `Creature`. Note that **`build_loader.ts:122–128` calls `creature.resetActiveAbilities()` immediately after `applyModifiers()`** (discarding active-ability grants), whereas `stock_characters/*.ts` retains them — so `5c`–`5g` compares static modifiers cleanly in `build_loader` mode, and `5h` explicitly verifies `stock_characters` active-ability grants during cutover.
- **Known pre-existing `*Modifiers()` drift to expect in `5g`:** Spot-checks already show omissions/approximations vs. prose (e.g., `battleforgedResilienceModifiers` in `barbarian.ts:514–565` omits Con 4/7 `+2` durability clauses from `Battle-Scarred`/`Battle-Scarred+`; `Primal Resilience` is L547–553; `battleragerModifiers` L567–584 assumes Rage is always active and generalizes strike accuracy). Treat these as logged `.tex`-wins discrepancies, not regressions.
- Weapon special materials (`15`) follow `comprehensive_codex/Equipment.tex` L718–815; note that **pure diamondsteel** / **diamondsteel** crit-accuracy bonuses feed `WeaponSnapshot.critAccuracyBonus` (and must respect `Miss → Crit → Hit` ordering from Phase 2).
- **Static passive boundary (`build_loader.ts` L122–168):** `build_loader.ts` calls `sheet.triggerRecalculation()` (L147) on a staging `Creature` _before_ `attunement_points` checks (L149–162), `buildSnapshotForCreature()` (L164), and `diffSheetSnapshot()` (L165). Compiled static passives (durability, injury point, attributes, max HP/stamina, defenses, accuracy, power) **must** apply through a dedicated pre-snapshot staging pass **before** `sheet.triggerRecalculation()` (mutating only the ephemeral staging `Creature`, never `FightState`). Dynamic combat triggers stay on immutable `CombatantSnapshot` hooks.

---

## §3 Stage Breakdown (Each Requires Its Own Sub-Plan Session)

### Stage `5a` — Corpus Audit & Compiler Foundations

- **Sub-plan required:** `Rise/.agent/planning/rules_compiler_core.md`
- **Depends on:** Phases 2–4 (complete on `HEAD`).
- **Scope & deliverables:**
  1. Write a deterministic corpus-audit script (using `ts.createSourceFile` where extracting TS symbols) scanning all 6 corpora (`459` archetype rank abilities, `70` archetype `\parhead` headers separated into augments vs. non-augments with combat-relevant non-augments assigned to `5g`, `428` feat features + `32` embedded envs, `302` maneuvers, `21` cantrips + `957` spells, `15` weapon special materials + `Dragon Types` at `Feats.tex:670`), with `--cluster-unparsed --min-count <n>` sharing the compiler's normalizer and `[RULE OF TWO CANDIDATE]` warnings on escape-hatch categories `>= 2`.
  2. Derive per-unit combat relevance dynamically in `src/scripts/audit_rules.ts` + a small hand-maintained `src/compiler/data/combat_relevance_overrides.ts` (auto-excluding `169` rituals and `51` `narrative`/`mobility`-only spells; assigning judgment-call `Skill`/`General`/`Ancestry` feat features, non-augment `* Spell` headers like `Soulwoven Spell`, and combat-relevant non-augment `\parhead` headers to explicit owners — no checked-in auto-generated manifest) **and** create the shared leaf module **`src/core_mechanics/effect_ids.ts`** (resolving the symmetric drift between `BASE_APPLIED_EFFECTS` 41 and `EffectId` 27 + `\enraged`, plus `excluded_non_combat`).
  3. Rank top recurring clause patterns **and** produce the **exact missing-mechanic inventory** (`unsupported_engine_gap` candidates) to scope Stage `5b`.
  4. Close `action_ai.ts`'s transitive pure-module leak by extracting `normalizeTagString` out of `ability_adapter.ts`, and lock `src/compiler/` as a pure layer in `typescript/eslint.config.mjs`.
  5. Build `typescript/src/compiler/` core (`13` pure non-test `.ts` files, soft cap `<= ~450L`/file, strictly acyclic leaf modules, zero mutable module globals; `audit_rules.ts` & `audit_rules_corpus.ts` live outside under `src/scripts/`): thin corpus front-end interfaces + whitespace-tolerant `abilities/constants.ts` matcher, comment-safe `lib/*.tex`-seeded shared LaTeX normalizer (protecting proper names, keeping `.` as tokens for multi-sentence parsing), total offset-preserving lexer (normalized-string `SourceSpan`, unsigned ints + separate `+/-`, explicit `2d6`/`3-5`/`1st`), combinators + scoped slot-pattern DSL (exact/prefix/finite-enum collision checks + negative/reject tests, furthest-`pos` `Set<string>` `ParseErr`, zero string round-tripping, no magic token offsets), single `never`-exhaustive `map`/`walk`/`fold` AST visitor across all 4 unions, structured target AST, strict `resolveFunctionsLike(index, ...)` (universal-ability base map strictly `{ trip, grapple }`, chained `exceptThat`, loud missing-base errors), `\rank{N}` / same-feat delta resolver, parse-only gate, closed `CompileReasonCode` union, fail-closed runtime semantics, explicit-input shadow-compiled escape-hatch registry keyed by `unitKey`, monotonic `corpus.test.ts` ratchet scaffolding (real-corpus lowering, rules-text hash locks, and full corpus invariance tests start in `5c`), and parameter-invariance test helpers.
  6. Author `Rise/.agent/skills/rules-compiler/SKILL.md` documenting the finalized module map, 4-file vertical slice rule, Rule-of-Two gate, and audit commands — enforced by `skill_map.test.ts`.
- **Stage exit gate (Done):** Audit script runs deterministically; `src/core_mechanics/effect_ids.ts` & ESLint purity gates pass; `rules_compiler_core.md` checks pass; `npm.cmd run verify` passes; `5b` missing-mechanic shortlist finalized below:
  - **Verified `5a` audit counts (`0` duplicates, `0` unclassified, `0` missing combat `functionsLike` bases):** `65` archetypes / `459` rank abilities (`5g=459`), `70` `\parhead` headers (`8` `\subparhead` folded; `5d=51, 5g=8, excluded=11`), `89` feats / `428` features (`+32` embedded; `5g=337, excluded=91`), `302` maneuvers (`5e=302`), `21` cantrips (`5f=11, excluded=10`), `957` spells (`5f=916, excluded=41`), `169` rituals (`excluded=169`), `15` materials (`5d=15`) + `12` `Dragon Types`.
  - **Unmapped LaTeX macros (10 distinct):** `\itemhead` (36), `\damagerankundefined` (8 — real bug in e.g. `armor/brawn/fortitude bolt rank 8`; triaged/fixed in **`5f`**), `\level` (8), `\lcol` (6), `\columncaption` (2), `\columnwidth` (2), `\longreminder` (2), `\trefnp` (2), `\newpage` (1), `\textwidth` (1).
  - **Latent corpus bugs surfaced (assigned to `5f`):** 2 excluded narrative spells miss `abilityType: 'cantrip'` in `functionsLike` (`Greater Fabricate Trinket` → `Fabricate Trinket` in `fabrication.ts`; `Mighty Distant Hand` → `Distant Hand` in `telekinesis.ts`).
  - **Post-`5a` modularity note:** `src/compiler/normalize.ts` landed at `488L` (slightly above the `~450L` soft cap); split domain helpers when `5c`+ touches it, and introduce `src/compiler/{frontends,parser,lower}/` before `5e` expands the flat module list.
  - **Stage `5b` missing-mechanic shortlist:**
    - _Hooks:_ `MISSING_HOOK_ZONE_BARRIER` (`101`), `MISSING_HOOK_RETALIATION` (`80`), `MISSING_HOOK_HEAL_WOUND` (`49`), `MISSING_HOOK_DELAYED_DMG` (`8`), `MISSING_HOOK_EXTRA_ACTION` (`7`).
    - _Pending effects (15/18 observed in corpus):_ `fling` (`32`), `resistant` (`29`), `vulnerable` (`21`), `push` (`20`), `blinded` (`19`), `poisoned` (`18`), `deafened` (`17`), `failure chance` (`16`), `invisible` (`16`), `difficult terrain` (`15`), `charmed` (`6`), `stasis` (`5`), `frozen` (`2`), `cannot act` (`1`), `shaken` (`1`).
    - _Top clause clusters (`minCount=3`, 465 total):_ `make an attack vs.` (`404x`), `miss: half damage.` (`175x`), `hit: <dice> damage + half power.` (`109x`), `hit: <dice> damage + power.` (`103x`), `hit: <dice> damage plus <dice> per <n> power, and any extra damage is doubled.` (`60x`).

### Stage `5b` — Engine Hook Extensions (3 Internal Vertical Slices)

- **Sub-plan required:** `Rise/.agent/planning/rules_compiler_engine_hooks.md`
- **Depends on:** `5a` audit output and `src/core_mechanics/effect_ids.ts` (does **not** depend on compiler core runtime).
- **Scope & deliverables (executed as 3 sequential internal vertical slices to control blast radius):**
  1. **Slice `5b.1` — Core Types, Action Union & Dead-Hook Dispatch:** Wire `src/core_mechanics/effect_ids.ts` into `combat_types.ts`/`spell_profile.ts`; replace `AttackActionSpec[]` on `CombatantSnapshot.actions` with a discriminated **`CombatActionSpec` union** (`attack | self_buff | zone | heal`) so effect-only abilities (_Fire Shield_, _Arcane Surge_, _Haste_) are never dropped or padded with dummy fields; add combatant-level `hooks` slot on `CombatantSnapshot`; wire dispatch for the **already-declared** `onTurnStart`, `onTurnEnd`, and `onTriggered` variants (`combat_types.ts:241–244`) alongside new defensive/lifecycle `CombatHookKind` triggers (`onAttacked` / `onBeingHit` / `onMissAgainstSelf`, `onHeal`, `onShortRest`).
  2. **Slice `5b.2` — FightState Queues, Retaliation & Action Hooks:** Extend `CombatHookEffect`, `ActiveEffect`, `FightState`, and pure `src/combat/` modules (`effects.ts`, `combat_turn.ts`, `action_economy.ts`, `combat_context.ts`, `combat_math.ts`, `vital_wounds.ts`) for `5a`'s confirmed top missing mechanics: queued delayed damage (e.g., _Delayed Fireball_, cleanup on target death), persistent zones/hazards/barriers, triggered retaliation/thorns (e.g., _Fire Shield_, respecting Reactive Attack non-chaining), healing & Vital Wound removal (e.g., _Second Wind_, _Limitless Recovery_), bonus actions/speed/multi-attack overrides (e.g., _Haste_, _Flurry Maneuver_), `dot` expansion (`poison`, non-dice recurring damage), `extra_damage.source` (`'material' | 'augment'`), and `AttackActionSpec` gaps (`isReactive` / `cannotDualStrike` for _Dragonfang Breath_, `damageTags` vs. `definitionTags`).
  3. **Slice `5b.3` — Attribution, Special Materials Spec & Static Pre-Snapshot Layer:** Replace the unused `BuildEquipment.specialMaterials?: Record<string, string>` (`build_spec_types.ts` L44) with a structured per-slot/weapon-entry spec supporting dual-wielded identical weapons with different materials and optional `dragonType` sub-choice (`Dragonfang` / `Ancient Dragonfang`); add typed hook/override slots on `CombatantSnapshot` / `WeaponSnapshot` (immutable, zero closures in `FightState`); add dedicated `materialBonus` and `augmentBonus` buckets to `DprAttribution` (exact additive sum invariant); add static passive pre-snapshot staging pass before `sheet.triggerRecalculation()` in `build_loader.ts` (§2.3); update `action_ai.ts` EV scoring for `CombatActionSpec` and new hook variants.
- **Stage exit gate:** Targeted unit tests for every new slice/hook variant (incl. Reactive Attack non-chaining, Vital Wound edge cases, delayed-damage cleanup on target death, `CombatActionSpec` prebuffs, and additive `DprAttribution` invariance) + full `npm.cmd run verify` + fast single-run perf sanity check.

### Stage `5c` — Outlier-First & Benchmark Vertical Slice

- **Sub-plan required:** `Rise/.agent/planning/rules_compiler_outlier_slice.md`
- **Depends on:** `5a`, `5b`.
- **Unlocks:** **Phase 6a (Early Outlier Diagnostics)** (paired with `5d` if testing Diamondsteel/augment outliers, since the 8 current starter build JSONs omit `specialMaterials` and `augments`).
- **Scope & deliverables:**
  1. Extract the exact union of archetypes, feats, maneuvers, and spells referenced by the **8 starter builds** in `typescript/data/builds/` (`stock_fighter_11`, `stock_rogue_11`, `stock_cleric_11`, `stock_wizard_11`, `outlier_crit_explosion_striker`, `outlier_dual_strike_stacker`, `outlier_buff_stacking_caster`, `outlier_stamina_burst`), including effect-only prebuffs (`Fire Shield`, `Arcane Surge`, `Haste`) now enabled by `CombatActionSpec`. _(Current JSONs have no `specialMaterials` or `augments`; either add them to the outlier JSONs here or let `5d` exercise them for `6a`.)_
  2. Implement 4-file vertical slices covering every mechanic in those 8 builds (incl. exploding-attack modifiers, crit-only bonuses, Dual Strike / extra-damage enhancers, buff/debuff stacking, stamina costs/refunds, `Prepared Spellcasting`, `Sphere Focus: Pyromancy`, `Mystic Synthesist`, `Weapon Focus`, `Ghostblade`, `Twin-Weapon Fighting`, `Greatweapon Warrior`, `Toughness`). Shard invariance tests per domain and add targeted `--build`/`--corpus`/`--unit` filters to `audit:rules` to keep debugging loops lean; split `normalize.ts` (`488L`) if edited.
  3. Wire an opt-in / side-by-side compiled path in `build_loader.ts` and assert static parity against `*Modifiers()` using two isolated staging `Creature`s (never summing both). Note `Weapon Focus` `subChoice` matching for `outlier_crit_explosion_striker` (`kama`) and `outlier_dual_strike_stacker` (`smallsword`).
  4. Update `build_validator.ts` L335–340 to suppress `UNCOMPILED_FEAT` **per compiled feat** (via a `compiledFeatSet`, _not_ globally — `build_validator.test.ts:212,221,273` assert `UNCOMPILED_FEAT` for `Arbalist`, which is not in the 8 starter builds and stays warned until `5g`), plus check `build_spec_types.ts:140` and `starter_builds.test.ts:24` (keeping `FEAT_PREREQUISITE_UNPARSED` allowed until prerequisite parsing lands).
- **Stage exit gate:** `100%` of starter/outlier build dependencies compile strictly as `complete` (fail-closed; or documented escape hatch); dual-staging-`Creature` parity test suite passes against `*Modifiers()`; `corpus.test.ts` ratchet locks baseline ceilings; `npm.cmd run verify` passes with zero `UNCOMPILED_FEAT` warnings on compiled feats (and `Arbalist` still warned).

### Stage `5d` — Weapon Special Materials & Archetype Augments

- **Sub-plan required:** `Rise/.agent/planning/rules_compiler_materials_augments.md`
- **Depends on:** `5b`, `5c`.
- **Scope & deliverables:**
  1. Add a deterministic **locked generated table** extractor (`typescript/src/scripts/extract_materials.ts` → `materials.generated.ts` + lockfile, mirroring `feats.generated.ts` / `feats-lock` hygiene) covering all **15 materials** from `Equipment.tex` L718–815 **plus the `Dragon Types` table from `comprehensive_codex/Feats.tex:670`** (duplicated in `UncommonSpecies.tex:212`): `Adamantine`, `Pure Adamantine`, `Cold Iron`, `Diamondsteel`, `Pure Diamondsteel`, `Dragonfang`, `Ancient Dragonfang`, `Mithral`, `Pure Mithral`, `Sanctified Silver`, `Silver`, `Starmetal`, `Pure Starmetal`, `Voidstone`, `Pure Voidstone`. Resolve reversed comma names (`Diamondsteel, Pure` vs. `Sanctified Silver`), relative prose inheritance (`"as voidstone"`, `"It is also silver"`), inline `%` comments/TODOs, table-vs-prose mismatches (`Adamantine` `"extra weight"` vs. `"not \glossterm{lightweight}"`), non-combat clauses (`Adamantine` object-damage doubling; `Cold Iron` / `Silver` vulnerability tags), and the `5b.3` per-slot `specialMaterials` spec with `dragonType` sub-choice (element tag, line vs. cone, magical vs. mundane breath) at extraction time. Pass **only** embedded prose (i.e., _Dragonfang Breath_ `activeability` with `"cannot be a dual strike"`) through the clause compiler.
  2. Compile all combat-relevant archetype **augments** identified in `5a` (leaving combat-relevant non-augment `\parhead` headers such as `Arcane Tattoo`, `Sphere Specialization`, and `Covenant of ...` to **`5g`**), including `excess rank` scaling for maneuver augments (`Ambush`, `Counter`, `Debilitating`, `Defensive`, `Finishing`, `Flurry`, `Mighty`, `Mobile`, `Overpowering`, `Precise`, `Reckless`, `Slick`, `Spellfused`, `Superior`) and spell augments (`Airborne`, `Calculated`, `Desperate`, `Distant`, `Dragonbreath`, `Energetic`, `Flooding`, `Grounded`, `Incendiary`, `Powerful`, `Precise`, `Researched`, `Smiting`, `Soulwoven`, `Widened`). _(Exact augment list finalized by `5a`'s audit.)_
  3. Wire both into `build_loader.ts` / `build_validator.ts` and remove informational-only comments/warnings for `specialMaterials` and `augments`.
- **Stage exit gate:** `15/15` weapon special materials + `Dragon Types` lockfile gate passes + `100%` combat-relevant augments compiled with unit tests (verifying weapon tag flips like Mithral/Voidstone, Diamondsteel crit-only ordering, _Dragonfang Breath_ non-dual-strike rule, and `excess rank` scaling) + `npm.cmd run verify`.

### Stage `5e` — Broad Active Maneuvers (`302`)

- **Sub-plan required:** `Rise/.agent/planning/rules_compiler_maneuvers_a.md` (foundations, IR & core attacks) and `Rise/.agent/planning/rules_compiler_maneuvers_b.md` (riders, support & corpus ratchet), sharing `rules_compiler_maneuvers_reference.md`.
- **Depends on:** `5b`, `5c`.
- **Scope & deliverables:**
  1. Compile all remaining maneuvers across `allCombatStyles` (`302` total; `38` already have `.attack`, `13` use `functionsLike` — `9/13` via `abilityType: 'ability'` using `5a`'s universal-ability base map — and `0` `narrative`/`mobility`-only).
  2. Group vertical slices by recurring clause families identified in `5a` (strikes + weapon multipliers, Dual/Split Strikes, generators/payoffs, exertion/stamina costs, debuff/injury riders, retaliate/reactions, multi-target/clear, burn/bleed DoTs).
  3. Cover edge cases via invariance tests (e.g., `BARRIER_COOLDOWN`, `BRIEF_COOLDOWN`, `MINOR_STAMINA`, `MULTIHIT_CRIT`, `INJURY_CRIT` constants from `abilities/constants.ts`).
- **Stage exit gate:** Monotonic coverage report showing exact `complete`/`partial`/`unsupported`/`unsupported_engine_gap` counts across all `302` maneuvers + invariance tests + `npm.cmd run verify`.
- **Verified `5e` completion counts (`2026-12-27`):** `302/302` parsed (`0` `UNPARSED_CLAUSE`, `0` unmapped LaTeX macros, `0` missing bases, `0` duplicate keys), **`301` strictly `complete`**, **`1` `unsupported_engine_gap`** (`maneuver:elite cleanse`), `36` pure modules under `src/compiler/`, `MIN_COMPILED = 450`, `MAX_ESCAPE_HATCHES = 2`.

### Stage `5f` — Broad Active Spells & Cantrips (`978`)

- **Sub-plan required:** `Rise/.agent/planning/rules_compiler_spells_*.md` _(plan to split into `5f-1` direct damage/debuff/buff spheres and `5f-2` attune/sustain/hazard/barrier/utility spheres if > 6 steps or > 300 lines)_.
- **Depends on:** `5b`, `5c`.
- **Scope & deliverables:**
  1. Compile all combat-relevant cantrips (`21`) and spells (`957`, minus `51` `narrative`/`mobility`-only and any additional `5a` audit/`combat_relevance_overrides.ts` exclusions).
  2. Leverage `452` structured `.attack` definitions and `149` `functionsLike` entries via `5a`'s strict `resolveFunctionsLike()`.
  3. Handle `Attune` / `Attune (deep)` / `Sustain (minor/standard)` durations, `halfOnMiss`, `delays`, DoTs, area ranks, poisons, and `abilities/constants.ts` standardized phrases.
  4. Fix or explicitly triage the latent corpus bugs surfaced in `5a`: the `8` `\damagerankundefined` spells (e.g., `armor/brawn/fortitude bolt rank 8`) and the `2` excluded narrative spells missing `abilityType: 'cantrip'` in `functionsLike` (`Greater Fabricate Trinket`, `Mighty Distant Hand`).
- **Stage exit gate:** Monotonic coverage report across all `978` cantrips/spells (separating combat-relevant vs. total) + invariance tests + `npm.cmd run verify`.
- **Verified `5f` / Spell Coverage Parts 1–3 completion counts (`6ab52d648`):** **`866/866` (`100.0%`)** combat-relevant spells strictly `complete` (`91` excluded, `0` `unsup`, `0` `gap`, `0` escape hatches); cantrips at **`6/11` (`54.5%`)** combat-relevant complete (`10` excluded, `5` `gap`: `aquatic freedom`, `bramblepatch`, `crystal growth`, `feather fall`, `natural weapon`).

### Stage `5g` — Broad Archetypes (`459`), Non-Augment `\parhead` Sub-Choices & Feats (`428`)

- **Sub-plan required:** `Rise/.agent/planning/rules_compiler_archetypes_feats_*.md` _(plan to split into `5g-1` archetypes and `5g-2` feats if > 6 steps or > 300 lines)_.
- **Depends on:** `5b`, `5c`.
- **Scope & deliverables:**
  1. Compile all remaining combat-relevant entries across `65` archetypes / `459` `RankAbility` entries (`60` embedded envs), **combat-relevant non-augment `\parhead` headers** assigned by `5a` (e.g., `wizard.ts:222` `Arcane Tattoo`, `wizard.ts:240` `Sphere Specialization`, `votive.ts:246–250` `Covenant of Bloodforging`/`Bloodsharing`/`Soulcursing`), and `89` feats / `428` features (`32` embedded envs — removing `UNCOMPILED_FEAT` for `Arbalist` and remaining feats as they compile).
  2. Resolve same-feat `\plus` / higher-level overrides (e.g., `Sanctified Garb\plus`, `Steady Bolts\plus`, `Multiload\plus`) and `\rank{N}` archetype scaling (`complexity` 0–4).
  3. Add a `diffCreatures` / modifier-level helper to `build_parity.ts` and run an automated **dual isolated staging-`Creature` parity diff suite** comparing compiled static modifiers against every single `*Modifiers(creature, rank)` function across ranks `1..7` for all `65` archetypes! Log and resolve every discrepancy (`.tex` canonical rule wins; expect known legacy omissions like `Battle-Scarred` Con 4/7 and `Rage` strike-accuracy approximations). Note `build_loader.ts` resets `activeAbilities` after `applyModifiers()`, so active-ability grant parity for `stock_characters/*.ts` is checked separately in `5h`.
- **Stage exit gate:** `65/65` archetype rank-`1..7` parity suite passes (zero unexplained diffs); exact combat-relevant `%` reported for archetypes, non-augment `\parhead` headers, and feats; `corpus.test.ts` ceilings raised; `npm.cmd run verify` passes.
- **Current `5g` status (`6ab52d648`):** `archetype` **`456/456` (`100.0%`)** and `augment` **`59/59` (`100.0%`)** complete; `feat_feature` **`312/337` (`92.6%`)** combat-relevant complete (`91` excluded, **`25` `UNPARSED_CLAUSE`** embedded/standard-action abilities remaining).

### Stage `5h` — Legacy Retirement, Parity Cutover & Final Audit (`5h-a` Done, `5h-b` Done)

- **Sub-plan required:** `Rise/.agent/planning/rules_compiler_retirement.md` (Stage `5h-b`; Stage `5h-a` practical cutover shipped in `be5b9ed86`).
- **Depends on:** `5d`, `5e`, `5f` (Done), `5g` (decide whether to close the remaining `25` `feat_feature` `UNPARSED_CLAUSE` items and `5` `cantrip` `gap` items before or after `5h-b`), and `5h-a` (Done).
- **Scope & deliverables:**
  1. Cut over `build_loader.ts`, `archetype_registry.ts` (remove `applyModifiers` from all 65 entries), `creature_to_build_spec.ts`, `ability_adapter.ts`, `debug_stock_combat.ts`, and all 11 `stock_characters/*.ts` callers (explicitly verifying and decoupling `stock_characters` from `*Modifiers()` side effects like `addManeuver`/`addSpell`, which `build_loader.ts` previously discarded via `resetActiveAbilities()`) from hand-written `*Modifiers()` and regex parsers to the compiled pipeline.
  2. Remove `applyArchetypeActiveAbilities()` from `apply_archetypes.ts` (plus its `build_loader.ts` and 54 archetype-file call sites) **without** deleting `apply_archetypes.ts`, because `getArchetypeRanks(level)` remains imported by `creature_to_build_spec.ts`, all 11 `stock_characters/*.ts`, and `apply_archetypes.test.ts`.
  3. Delete retired `*Modifiers()` functions (where fully replaced) and remove `parse_attack_effect.ts` + `parse_archetype_active_ability.ts`, migrating/removing legacy test callers (`parse_attack_effect.test.ts`, `parse_cooldown_repro.test.ts`, `parse_archetype_active_ability.test.ts`, and the legacy comment/assertion in `ability_adapter.test.ts:206`).
  4. Run companion **negative `rg` gates** across `typescript/src/` (both runtime and `*.test.ts`) proving zero remaining references to deleted parser exports/imports (`parseAttackEffect`, `parseArchetypeActiveAbility`, `applyArchetypeActiveAbilities`, retired `*Modifiers`).
  5. Emit final unified Phase 5 coverage audit (all 6 corpora: `combatRelevant %`, `totalCorpus %`, escape-hatch count, remaining `unsupported_engine_gap` list), sync `combat_simulator_roadmap.md` Phase 5 status to Done, and provide kickoff prompt for **Phase 6b**.
- **Stage exit gate:** Full `npm.cmd run verify` passes; all negative `rg` gates return `0` matches; all 8 starter builds and `stock_characters` parity/active-ability grant tests & seeded simulations pass cleanly.

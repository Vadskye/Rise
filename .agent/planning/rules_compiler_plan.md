# Phase 5: Rules-Text Compiler — Staged Master Plan

> **Document Type:** Staged multi-session master plan for Phase 5 of [combat_simulator_roadmap.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/combat_simulator_roadmap.md).
> Following the lesson from the `boardgame` card-compiler (which required many separate plans for a simpler ruleset), **every stage below (`5a`–`5h`) requires its own grounded sub-plan session (`Rise/.agent/planning/<sub-plan>.md`) before implementation.** Do not implement a stage directly from this document.
>
> *(Supersedes the earlier `5a`/`5b`/`5c` summary split in `combat_simulator_roadmap.md`, now synced to `5a`–`5h`.)*

---

## §0 Baseline, Verified Corpus & Session Protocol

- **Verified `HEAD` (Rise):** `0df31ffdd` (`combat sim phase 4`). Working tree: clean.
- **Verified baseline gate:** `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` (in `typescript/`):
  - `eol`: PASS (`383` checked files use LF)
  - `feats-lock`: PASS (`89` feats, `428` features, `32` embedded abilities, `sha256=f68c42d9a830`)
  - `typecheck`: PASS (`0` errors on `tsconfig.json` & `tsconfig.test.json`)
  - `lint`: PASS (`0` errors, `0` warnings)
- **Verified corpus inventory on `HEAD`:**

| Corpus | Source Path | Verified Count | Key Structural Facts |
| --- | --- | ---: | --- |
| Archetypes | `typescript/src/classes/archetypes/` (`ARCHETYPE_REGISTRY`) | `65` archetypes / `459` `RankAbility` | `60` with embedded `\begin{...}` envs; complexity `{0: 137, 1: 174, 2: 126, 3: 15, 4: 7}`. |
| Archetype Augments | `\parhead{...}` in `typescript/src/classes/archetypes/` | `70` `\parhead` headers | Mix of maneuver/spell augments (`excess rank` scaling) and `>= 19` non-augment headers (`Rituals` ×5, wizard workshop/alchemical ×7, `Arcane Tattoo`/`Expanded Sphere Access`/`Ritual Master`/`Sphere Specialization` ×4, `Covenant of ...` ×3); exact split finalized in `5a`. |
| Feats | `typescript/src/generated/feats.generated.ts` (`FEATS_DATA`) | `89` feats / `428` features | `32` embedded envs (`11` `magicalactiveability`, `10` `activeability`, `5` `sustainability`, `2` `magicalsustainability`, `2` `magicalattuneability`, `1` `triggeredability`, `1` `magicaltriggeredability`). Tags: `Combat: 18`, `Combat, Magical: 1`, `Casting, Magical: 28`, `Magical, Spell: 2`, `Skill: 20`, `General: 13`, `General, Magical: 4`, `Ancestry: 2`, `Ancestry, Magical: 1`. |
| Maneuvers | `typescript/src/abilities/combat_styles/` (`allCombatStyles`) | `302` maneuvers | `38` with structured `.attack`, `13` using `functionsLike`, `0` `narrative`/`mobility`-only, `0` `forMonster`. |
| Cantrips & Spells | `typescript/src/abilities/mystic_spheres/` (`allMysticSpheres`) | `21` cantrips + `957` spells (`978`) | `452` with structured `.attack`, `149` non-ritual `functionsLike` (rituals/comments account for additional grep matches; re-verified in `5a`), `51` `narrative`/`mobility`-only, `0` `forMonster`. |
| Rituals | `typescript/src/abilities/mystic_spheres/` (`rituals`) | `169` rituals | Auto-excluded from combat-relevant denominator. |
| Weapon Special Materials | `comprehensive_codex/Equipment.tex` L718–815 | `15` materials | Table + `\parhead{...}` prose (`Diamondsteel`, `Pure Diamondsteel`, `Adamantine`, `Pure Adamantine`, `Starmetal`, `Pure Starmetal`, `Voidstone`, `Pure Voidstone`, `Mithral`, `Pure Mithral`, `Silver`, `Sanctified Silver`, `Cold Iron`, `Dragonfang`, `Ancient Dragonfang`). No TS extractor yet. |
| Starter Builds | `typescript/data/builds/*.json` | `8` builds | `4` stock level-11 baselines + `4` level-11 outliers (`outlier_crit_explosion_striker`, `outlier_dual_strike_stacker`, `outlier_buff_stacking_caster`, `outlier_stamina_burst`). |

  *(Note: roadmap estimates of `~326` maneuvers / `~1,314` spells are slightly outdated; the table above reflects `HEAD`.)*
- **Existing assets to reuse (do not rebuild):**
  - `typescript/src/abilities/spell_profile.ts` (851L): already provides `resolveSpell()` (L562+, handles `functionsLike` chains, cycle guard, `mass`, `oneYear`) and canonical enums (`RANGE_ORDER`, `AREA_SIZE_ORDER`, `SPELL_AREAS`, `DEFENSE_TYPES`, `BASE_APPLIED_EFFECTS`).
  - `typescript/src/combat/combat_types.ts` (383L): defines `CombatHookKind`, `CombatHookEffect` (7 variants), `ActiveEffect`, `AttackActionSpec`, `CombatantSnapshot`, `ModifierEntry`, and `DprAttribution`.
  - `typescript/src/builds/build_parity.ts` (68L) & `build_loader.ts` (185L): already isolate `sheetSnapshot` parity checks from compiled stats.
- **Legacy code retained as parity oracle until `5h`:**
  - `*Modifiers(creature, rank)` functions: called via `ARCHETYPE_REGISTRY[...].applyModifiers` (`archetype_registry.ts` L28, invoked by `build_loader.ts` L122) **and** imported/called directly by all 11 `stock_characters/*.ts` files (e.g., `primalWarriorModifiers(c, rank1)` in `barbarians.ts` L46). *(Note: `stock_equipment.ts` L7 `implementModifiers()` is commented out with no active callers.)*
  - `parse_attack_effect.ts` (448L; callers: `ability_adapter.ts` L390, `debug_stock_combat.ts` L39).
  - `parse_archetype_active_ability.ts` (95L; callers: `apply_archetypes.ts` L23, `creature_to_build_spec.ts` L88).
  - `applyArchetypeActiveAbilities()` in `apply_archetypes.ts` (called by `build_loader.ts` L128 and 54 calls across 11 archetype files). **Important:** `apply_archetypes.ts` also exports `getArchetypeRanks(level)` (used by `creature_to_build_spec.ts`, all 11 `stock_characters/*.ts`, and `apply_archetypes.test.ts`), so `5h` removes only `applyArchetypeActiveAbilities()`, not the file.
- **Session & stop-and-flag rules:**
  - Start every sub-plan session by re-verifying `git status --short` and `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` (in `typescript/`).
  - Never read or rewrite `creature.ts` or `sheet_worker.ts` whole; use `rg -n` + bounded line slices.
  - Do not execute Stage `N+1` inside Stage `N`'s session. Stop after Stage `N`'s exit gate and update the §0 Stage Tracker below plus `combat_simulator_roadmap.md` when closing a roadmap milestone.
  - Keep every stage's sub-plan `<= ~300` lines / `<= 6` steps; split broad corpora (`5f`, `5g`) into multiple sub-plans rather than authoring monolithic plans.

### Stage Plan & Execution Sequence

| Stage | Name | Dedicated Sub-Plan File | Depends On | Est. Sessions | Mode | Status |
| --- | --- | --- | --- | --- | --- | --- |
| `5a` | Corpus Audit & Compiler Foundations | `rules_compiler_core.md` | Phases 2–4 | 1–2 | Own sub-plan session | Pending (**Next**) |
| `5b` | Engine Hook Extensions (Upfront Batch) | `rules_compiler_engine_hooks.md` | `5a` | 1–2 | Own sub-plan session | Pending |
| `5c` | Outlier-First & Benchmark Vertical Slice | `rules_compiler_outlier_slice.md` | `5a`, `5b` | 1–2 | Own sub-plan session | Pending (unlocks `6a`) |
| `5d` | Weapon Special Materials & Archetype Augments | `rules_compiler_materials_augments.md` | `5b`, `5c` | 1 | Own sub-plan session | Pending |
| `5e` | Broad Active Maneuvers (`302`) | `rules_compiler_maneuvers.md` | `5b`, `5c` | 1–2 | Own sub-plan session | Pending |
| `5f` | Broad Active Spells & Cantrips (`978`) | `rules_compiler_spells_*.md` (split if needed) | `5b`, `5c` | 2–3 | Own sub-plan session(s) | Pending |
| `5g` | Broad Archetypes (`459`) & Feats (`428`) | `rules_compiler_archetypes_feats_*.md` (split if needed) | `5b`, `5c` | 2–3 | Own sub-plan session(s) | Pending |
| `5h` | Legacy Retirement & Parity Cutover | `rules_compiler_retirement.md` | `5d`–`5g` | 1–2 | Own sub-plan session | Pending |

*(Note: Each sub-plan pins its own `inline` / `subagent` / `parallel` Execution Plan table per `create-project-plan` §0. `5d`–`5g` can run sequentially or partially in parallel only if their sub-plans isolate shared integration points: `build_loader.ts`/`build_validator.ts` are shared by `5d` and `5g`, and `ability_adapter.ts` is shared by `5e` and `5f`.)*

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

*(Note: All 8 current `typescript/data/builds/*.json` files omit `equipment.specialMaterials` and `abilities.augments`, so `6a` waits on `5d` — or `5c` adds explicit materials/augments to outlier JSONs first — so Diamondsteel and augment damage appear in early diagnostics.)*

---

## §1 Goal, Non-Goals & Architectural Decisions

### Goal

Deliver a **unified, drift-free, auditable rules-text compiler** covering Rise's **6 combat corpora** — archetypes, archetype augments, feats, maneuvers, cantrips/spells, and weapon special materials — lowered cleanly onto Phase 2's immutable engine hooks, with zero silent drops and verified parity before retiring legacy `*Modifiers()` and regex parsers.

### Measurable Exit Criteria (Full Phase 5)

1. Every unit across all 6 corpora is classified by the compiler as `complete`, `partial`, `unsupported`, `unsupported_engine_gap`, or `excluded_non_combat` — **zero silent drops**.
2. Combat-relevant coverage reaches target thresholds set in `5a`'s manifest (`100%` of starter/outlier build dependencies by `5c`; high coverage + explicit tiny escape-hatch registry for 1-of-1 bespoke effects by `5h`).
3. Weapon special materials (`15`) and combat-relevant archetype augments are actively compiled in `build_loader.ts` (no longer informational).
4. Hand-written `*Modifiers()` and legacy parsers (`parse_attack_effect.ts`, `parse_archetype_active_ability.ts`) are retired in `5h` with zero parity regressions against the `5a`–`5g` oracle and passing negative `rg` gates.

### Non-Goals

- **Magic items & consumables compilation** (deferred past Phase 5; `equipment.magicItems` stays informational until a post-Phase-5 plan).
- **Monster-only abilities / `monsters_from_ui.ts` attacks** (out of scope; `forMonster` count in `allCombatStyles` / `allMysticSpheres` is `0`).
- **2D spatial grid / flanking / line-of-sight geometry** (range/area stay abstracted).
- **Migrating `Feats.tex` or `Equipment.tex` away from LaTeX** (`.tex` stays the human-edited source of truth).
- **Rewriting `creature.ts` or `sheet_worker.ts`** or changing the Roll20 export schema.

### Locked Design Decisions (Why)

1. **Dedicated upfront Engine Hook Extensions stage (`5b`) before outlier compilation (`5c`):**
   - *Why:* `CombatHookEffect` currently covers only 7 variants (`apply_effect`, `extra_damage`, `expand_explosion`, `crit_accuracy`, `repeat_attack`, `dot`, `modify_stamina`), whereas real outlier/corpus abilities require delayed damage (*Delayed Fireball*), triggered retaliation (*Fire Shield*), healing/Vital Wound removal, extra actions/speed (*Haste*), zones/hazards/barriers, and static passive bonuses (*Battle-Scarred*). Solving the top missing mechanics in one coherent `5b` batch prevents churn inside `CombatHookEffect` across 4 parallel corpora.
2. **`*Modifiers()` stays as a parity oracle through `5a`–`5g`, retired in `5h`:**
   - *Why:* `build_loader.ts` and all 11 `stock_characters/*.ts` files currently produce `0` parity diffs across all 8 starter builds. Keeping them read-only as an oracle lets `5c`–`5g` prove exact numeric parity before a single atomic cutover/deletion in `5h`.
3. **Include Weapon Special Materials (`15`) and Archetype Augments (`~70` `\parhead` headers); defer Magic Items:**
   - *Why:* Special materials (e.g., *Diamondsteel* crit accuracy, *Adamantine*/*Starmetal*/*Voidstone* extra damage) and augments (*Mighty Maneuver*, *Finishing Maneuver*, *Ambush Maneuver*, *Flurry Maneuver*) directly drive specialized outlier damage; magic items/consumables are far broader and lower leverage for initial outlier attribution.
4. **Per-unit `combat-relevant %` denominator manifest (built in `5a`):**
   - *Why:* Coarse category exclusions miss combat-relevant `General`/`Skill`/`Ancestry` feat features (e.g., *Arbalist*, *Ascetic*, *Toughness*) while polluting the denominator with non-combat archetype rank abilities. A versioned per-unit manifest keeps metrics honest and monotonic across sessions.
5. **Reuse structured fields and `spell_profile.ts`:**
   - *Why:* `452` spells + `38` maneuvers already have structured `.attack`, and `149` spells + `13` maneuvers use `functionsLike`. Compiling structured fields directly and reusing/generalizing `resolveSpell()` avoids fragile prose re-parsing.

---

## §2 Cross-Stage Compiler Contracts

Each sub-plan refines internal details for its stage without breaking these shared boundaries.

### §2.1 Pipeline Architecture (`typescript/src/compiler/`)

```text
Source Unit (archetype | augment | feat_feature | maneuver | spell | cantrip | material)
  → 1. Normalize    (LaTeX macros → canonical tokens; strip comments/braces/formatting)
  → 2. Resolve Base (reuse/generalize spell_profile.resolveSpell() for functionsLike;
                     link same-feat \plus & \rank{N} deltas; preserve source provenance)
  → 3. Tokenize     (deterministic lexer; numbers, word-numbers, dice, tags, keywords)
  → 4. Parse → AST  (typed combinators; strict closed unions; preserve unparsed spans)
  → 5. Lower → IR   (target Phase 2 CombatHookEffect / AttackActionSpec / static passive
                     modifiers / weapon material overrides / augment transforms)
  → 6. Diagnostics  (exact CompileStatus + offending clause span + engine-gap tag)
```

- **4-file vertical slice rule:** Every new compiler capability ships atomically with (1) AST/IR type, (2) parser combinator, (3) lowerer handler, and (4) unit + invariance tests.
- **Explicit Escape Hatch Registry:** Truly bespoke 1-of-1 effects live in a small, auditable registry (with unit name, source reason, and manual lowering), counted separately from general parser coverage so drift stays visible.

### §2.2 Compile Result & Coverage Contract

```ts
export type CorpusKind =
  | 'archetype'
  | 'augment'
  | 'feat_feature'
  | 'maneuver'
  | 'spell'
  | 'cantrip'
  | 'material';

export type CompileStatus =
  | 'complete'
  | 'partial'
  | 'unsupported'
  | 'unsupported_engine_gap'
  | 'excluded_non_combat';

export interface CompileDiagnostic {
  corpus: CorpusKind;
  unitKey: string;              // Stable unique key (e.g. "feat:Ascetic:12:0")
  status: CompileStatus;
  clauseText?: string;          // Exact offending span (required for partial/unsupported*)
  reasonCode: string;           // Closed tag for frequency rollups (e.g. "MISSING_HOOK_DELAYED_DMG")
  escapeHatch?: boolean;
}
```

- **Unique key invariant:** Feat features key on `(featName, level, occurrenceIndex)` (matching `feats.generated.ts` §2.1 hazards — never `name` alone, since names like `Sanctified Garb\plus` repeat across levels).
- **Dual coverage reporting:** Every audit CLI emits both `combatRelevant` `%` (manifest-filtered denominator) and `totalCorpus` `%`, plus the top blocking `reasonCode` + clause clusters ranked by frequency.

### §2.3 Rule Precedence & Parity Oracle Contract

- When TypeScript code disagrees with `.tex`, canonical `.tex` wins (`comprehensive_codex/Combat.tex`, `Feats.tex`, `Equipment.tex`, `characters/resources.tex`, `core_book/Reference.tex`, `core_book/Glossary.tex`). Record whether each discrepancy is a bug or intentional simplification.
- During `5c`–`5g`, `build_loader.ts` keeps running `*Modifiers()` as the parity oracle and diffs compiled static modifiers against `*Modifiers()` output (never summing both).
- Weapon special materials (`15`) follow `comprehensive_codex/Equipment.tex` L718–815; note that **pure diamondsteel** / **diamondsteel** crit-accuracy bonuses feed `WeaponSnapshot.critAccuracyBonus` (and must respect `Miss → Crit → Hit` ordering from Phase 2).
- **Static passive boundary (`build_loader.ts` L122–168):** `build_loader.ts` calls `sheet.triggerRecalculation()` on a staging `Creature` *before* `buildSnapshotForCreature()`, and `diffSheetSnapshot()` compares against `Creature` derived stats. Compiled static passives (durability, injury point, attributes, max HP/stamina, defenses, accuracy, power) **must** apply through a dedicated pre-snapshot staging pass (mutating only the ephemeral staging `Creature`, never `FightState`), so `sheet.triggerRecalculation()` and `diffSheetSnapshot()` stay accurate and `5g` parity holds cleanly. Dynamic combat triggers stay on immutable `CombatantSnapshot` hooks.

---

## §3 Stage Breakdown (Each Requires Its Own Sub-Plan Session)

### Stage `5a` — Corpus Audit & Compiler Foundations

- **Sub-plan required:** `Rise/.agent/planning/rules_compiler_core.md`
- **Depends on:** Phases 2–4 (complete on `HEAD`).
- **Scope & deliverables:**
  1. Write a deterministic corpus-audit script scanning all 6 corpora (`459` archetype rank abilities, `70` archetype `\parhead` headers separated into augments vs. non-augments, `428` feat features + `32` embedded envs, `302` maneuvers, `21` cantrips + `957` spells, `15` weapon special materials).
  2. Emit a versioned **per-unit combat-relevance manifest** (auto-excluding `169` rituals and `51` `narrative`/`mobility`-only spells; flagging each `Skill`/`General`/`Ancestry` feat feature and non-combat archetype rank ability explicitly).
  3. Rank top recurring clause patterns **and** produce the **exact missing-mechanic inventory** (`unsupported_engine_gap` candidates) to scope Stage `5b`.
  4. Build `typescript/src/compiler/` core: LaTeX normalizer (comment-safe, macro expansion table), lexer, combinator helpers, core AST/IR types (§2.1), `functionsLike` base resolver reusing/generalizing `spell_profile.ts` (handling the `13` maneuvers + `149` spells), same-feat/`\rank{N}` delta resolver, diagnostic/coverage reporter (§2.2), and invariance tests.
  5. Author `Rise/.agent/skills/rules-compiler/SKILL.md` documenting the finalized module map, 4-file vertical slice rule, and audit commands.
- **Stage exit gate:** Audit script runs deterministically; `rules_compiler_core.md` checks pass; `npm.cmd run verify` passes; `5b` missing-mechanic shortlist is finalized with real corpus counts.

### Stage `5b` — Engine Hook Extensions (Upfront Batch)

- **Sub-plan required:** `Rise/.agent/planning/rules_compiler_engine_hooks.md`
- **Depends on:** `5a` (consumes `5a`'s exact missing-mechanic tally).
- **Scope & deliverables:**
  1. Extend `CombatHookEffect`, `CombatHookKind`, `ActiveEffect`, `AttackActionSpec`, and pure `src/combat/` modules (`effects.ts`, `combat_turn.ts`, `action_economy.ts`, `combat_context.ts`, `combat_math.ts`, `vital_wounds.ts`) in **one coherent batch** for the top missing mechanics confirmed in `5a` — expected candidates include:
     - delayed damage (e.g., *Delayed Fireball*),
     - triggered retaliation / thorns (e.g., *Fire Shield*),
     - healing & Vital Wound removal (e.g., *Second Wind*, *Limitless Recovery*),
     - bonus actions / speed / multi-attack overrides (e.g., *Haste*, *Flurry Maneuver*),
     - persistent zones / hazards / barriers,
     - static passive staging-stat layer (e.g., *Battle-Scarred* durability/injury point, *Primal Resilience* attributes) applied **pre-snapshot** on the ephemeral staging `Creature` in `build_loader.ts` so `sheet.triggerRecalculation()` and `diffSheetSnapshot()` remain canonical (see §2.3).
  2. Add typed hook/override slots on `CombatantSnapshot` / `WeaponSnapshot` for compiled **weapon special materials** (`equipment.specialMaterials`) and **archetype augments** (`abilities.augments`), preserving immutability and zero closures in `FightState`. Note `BuildEquipment.specialMaterials?: Record<string, string>` (`build_spec_types.ts` L44) currently has no sub-choice slot for `Dragonfang` / `Ancient Dragonfang` dragon type — extend it with an optional dragon-type spec (or structured object union) if needed by `5d`.
  3. Update `DprAttribution` / `action_ai.ts` EV scoring only where required by the new hook variants (keeping Phase 2's additive damage invariant exact).
- **Stage exit gate:** Targeted unit tests for every new hook variant (including Reactive Attack non-chaining, Vital Wound edge cases, delayed-damage cleanup on target death, and additive `DprAttribution` invariance) + full `npm.cmd run verify` + fast single-run perf sanity check.

### Stage `5c` — Outlier-First & Benchmark Vertical Slice

- **Sub-plan required:** `Rise/.agent/planning/rules_compiler_outlier_slice.md`
- **Depends on:** `5a`, `5b`.
- **Unlocks:** **Phase 6a (Early Outlier Diagnostics)** (paired with `5d` if testing Diamondsteel/augment outliers, since the 8 current starter build JSONs omit `specialMaterials` and `augments`).
- **Scope & deliverables:**
  1. Extract the exact union of archetypes, feats, maneuvers, and spells referenced by the **8 starter builds** in `typescript/data/builds/` (`stock_fighter_11`, `stock_rogue_11`, `stock_cleric_11`, `stock_wizard_11`, `outlier_crit_explosion_striker`, `outlier_dual_strike_stacker`, `outlier_buff_stacking_caster`, `outlier_stamina_burst`). *(Current JSONs have no `specialMaterials` or `augments`; either add them to the outlier JSONs here or let `5d` exercise them for `6a`.)*
  2. Implement 4-file vertical slices covering every mechanic in those 8 builds (incl. exploding-attack modifiers, crit-only bonuses, Dual Strike / extra-damage enhancers, buff/debuff stacking, stamina costs/refunds, `Prepared Spellcasting`, `Sphere Focus: Pyromancy`, `Mystic Synthesist`, `Weapon Focus`, `Ghostblade`, `Twin-Weapon Fighting`, `Greatweapon Warrior`, `Toughness`).
  3. Wire an opt-in / side-by-side compiled path in `build_loader.ts` and assert parity against `*Modifiers()` without deleting `*Modifiers()`.
  4. Update `build_validator.ts` L335–340 (which currently emits `UNCOMPILED_FEAT` unconditionally for every feat) plus `build_validator.test.ts` and `starter_builds.test.ts` so compiled feats no longer trigger `UNCOMPILED_FEAT` (keeping `FEAT_PREREQUISITE_UNPARSED` allowed until prerequisite parsing lands).
- **Stage exit gate:** `100%` of starter/outlier build dependencies compile as `complete` (or documented escape hatch); parity test suite passes against `*Modifiers()`; `npm.cmd run verify` passes with zero `UNCOMPILED_FEAT` warnings on compiled feats.

### Stage `5d` — Weapon Special Materials & Archetype Augments

- **Sub-plan required:** `Rise/.agent/planning/rules_compiler_materials_augments.md`
- **Depends on:** `5b`, `5c`.
- **Scope & deliverables:**
  1. Add a deterministic `Equipment.tex` weapon-special-materials extractor + checksum lock (or compiled source module mirroring `Feats.tex` lock hygiene) covering all **15 materials** (L718–815): `Adamantine`, `Pure Adamantine`, `Cold Iron`, `Diamondsteel`, `Pure Diamondsteel`, `Dragonfang`, `Ancient Dragonfang` (incl. *Dragonfang Breath* active ability), `Mithral`, `Pure Mithral`, `Sanctified Silver`, `Silver`, `Starmetal`, `Pure Starmetal`, `Voidstone`, `Pure Voidstone`. Explicitly classify non-combat clauses (`Adamantine` object-damage doubling; `Cold Iron` / `Silver` vulnerability-tag-only effects) and handle the `Dragonfang` dragon-type sub-choice (`element` tag, line vs. cone, magical vs. mundane breath).
  2. Compile all combat-relevant archetype **augments** identified in `5a` (separating them from the `>= 19` non-augment `\parhead` headers such as `Rituals`, workshop/alchemical headers, `Arcane Tattoo`, and `Covenant of ...`), including `excess rank` scaling for maneuver augments (`Ambush`, `Counter`, `Debilitating`, `Defensive`, `Finishing`, `Flurry`, `Mighty`, `Mobile`, `Overpowering`, `Precise`, `Reckless`, `Slick`, `Spellfused`, `Superior`) and spell augments (`Airborne`, `Calculated`, `Desperate`, `Distant`, `Dragonbreath`, `Energetic`, `Flooding`, `Grounded`, `Incendiary`, `Powerful`, `Precise`, `Researched`, `Smiting`, `Soulwoven`, `Widened`). *(Exact augment list finalized by `5a`'s audit.)*
  3. Wire both into `build_loader.ts` / `build_validator.ts` and remove informational-only comments/warnings for `specialMaterials` and `augments`.
- **Stage exit gate:** `15/15` weapon special materials + `100%` combat-relevant augments compiled with unit tests (verifying weapon tag flips like Mithral/Voidstone, Diamondsteel crit-only ordering, and `excess rank` scaling) + `npm.cmd run verify`.

### Stage `5e` — Broad Active Maneuvers (`302`)

- **Sub-plan required:** `Rise/.agent/planning/rules_compiler_maneuvers.md`
- **Depends on:** `5b`, `5c`.
- **Scope & deliverables:**
  1. Compile all remaining maneuvers across `allCombatStyles` (`302` total; `38` already have `.attack`, `13` use `functionsLike`, `0` `narrative`/`mobility`-only).
  2. Group vertical slices by recurring clause families identified in `5a` (strikes + weapon multipliers, Dual/Split Strikes, generators/payoffs, exertion/stamina costs, debuff/injury riders, retaliate/reactions, multi-target/clear, burn/bleed DoTs).
  3. Cover edge cases via invariance tests (e.g., `BARRIER_COOLDOWN`, `BRIEF_COOLDOWN`, `MINOR_STAMINA`, `MULTIHIT_CRIT`, `INJURY_CRIT` constants from `abilities/constants.ts`).
- **Stage exit gate:** Monotonic coverage report showing exact `complete`/`partial`/`unsupported`/`unsupported_engine_gap` counts across all `302` maneuvers + invariance tests + `npm.cmd run verify`.

### Stage `5f` — Broad Active Spells & Cantrips (`978`)

- **Sub-plan required:** `Rise/.agent/planning/rules_compiler_spells_*.md` *(plan to split into `5f-1` direct damage/debuff/buff spheres and `5f-2` attune/sustain/hazard/barrier/utility spheres if > 6 steps or > 300 lines)*.
- **Depends on:** `5b`, `5c`.
- **Scope & deliverables:**
  1. Compile all combat-relevant cantrips (`21`) and spells (`957`, minus `51` `narrative`/`mobility`-only and any additional `5a` manifest exclusions).
  2. Leverage `452` structured `.attack` definitions and `149` `functionsLike` entries via `resolveSpell()`.
  3. Handle `Attune` / `Attune (deep)` / `Sustain (minor/standard)` durations, `halfOnMiss`, `delays`, DoTs, area ranks, poisons, and `abilities/constants.ts` standardized phrases.
- **Stage exit gate:** Monotonic coverage report across all `978` cantrips/spells (separating combat-relevant vs. total) + invariance tests + `npm.cmd run verify`.

### Stage `5g` — Broad Archetypes (`459`) & Feats (`428`)

- **Sub-plan required:** `Rise/.agent/planning/rules_compiler_archetypes_feats_*.md` *(plan to split into `5g-1` archetypes and `5g-2` feats if > 6 steps or > 300 lines)*.
- **Depends on:** `5b`, `5c`.
- **Scope & deliverables:**
  1. Compile all remaining combat-relevant entries across `65` archetypes / `459` `RankAbility` entries (`60` embedded envs) and `89` feats / `428` features (`32` embedded envs).
  2. Resolve same-feat `\plus` / higher-level overrides (e.g., `Sanctified Garb\plus`, `Steady Bolts\plus`, `Multiload\plus`) and `\rank{N}` archetype scaling (`complexity` 0–4).
  3. Run automated **parity diff suite** comparing compiled static modifiers against every single `*Modifiers(creature, rank)` function across ranks `1..7` for all `65` archetypes! Log and resolve every discrepancy (code bug vs. `.tex` canonical rule).
- **Stage exit gate:** `65/65` archetype rank-`1..7` parity suite passes (zero unexplained diffs); exact combat-relevant `%` reported for archetypes and feats; `npm.cmd run verify` passes.

### Stage `5h` — Legacy Retirement, Parity Cutover & Final Audit

- **Sub-plan required:** `Rise/.agent/planning/rules_compiler_retirement.md`
- **Depends on:** `5d`, `5e`, `5f`, `5g`.
- **Scope & deliverables:**
  1. Cut over `build_loader.ts`, `archetype_registry.ts` (remove `applyModifiers` from all 65 entries), `creature_to_build_spec.ts`, `ability_adapter.ts`, `debug_stock_combat.ts`, and all 11 `stock_characters/*.ts` callers from hand-written `*Modifiers()` and regex parsers to the compiled pipeline.
  2. Remove `applyArchetypeActiveAbilities()` from `apply_archetypes.ts` (plus its `build_loader.ts` and 54 archetype-file call sites) **without** deleting `apply_archetypes.ts`, because `getArchetypeRanks(level)` remains imported by `creature_to_build_spec.ts`, all 11 `stock_characters/*.ts`, and `apply_archetypes.test.ts`.
  3. Delete retired `*Modifiers()` functions (where fully replaced) and remove `parse_attack_effect.ts` + `parse_archetype_active_ability.ts` (plus migrate/remove their legacy tests).
  4. Run companion **negative `rg` gates** across `typescript/src/` (both runtime and `*.test.ts`) proving zero remaining references to deleted parser exports/imports (`parseAttackEffect`, `parseArchetypeActiveAbility`, `applyArchetypeActiveAbilities`, retired `*Modifiers`).
  5. Emit final unified Phase 5 coverage audit (all 6 corpora: `combatRelevant %`, `totalCorpus %`, escape-hatch count, remaining `unsupported_engine_gap` list), sync `combat_simulator_roadmap.md` Phase 5 status to Done, and provide kickoff prompt for **Phase 6b**.
- **Stage exit gate:** Full `npm.cmd run verify` passes; all negative `rg` gates return `0` matches; all 8 starter builds pass parity & seeded simulation tests cleanly.

---

## §4 Next-Session Kickoff Prompt (`5a`)

> "Start Stage `5a` of [rules_compiler_plan.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_plan.md). Re-verify `git status --short` and `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint`, then draft a grounded sub-plan (`Rise/.agent/planning/rules_compiler_core.md`) covering: (1) deterministic clause-frequency audit across all 6 corpora (archetypes `459`, archetype `\parhead` headers `70`, feats `428` + `32` embedded, maneuvers `302`, cantrips/spells `21+957`, and `Equipment.tex` weapon special materials `15`); (2) versioned per-unit combat-relevance manifest; (3) exact missing-mechanic shortlist feeding Stage `5b`; (4) `typescript/src/compiler/` core (normalizer, lexer, combinators, AST/IR, `spell_profile.resolveSpell()` reuse/generalization for maneuvers, `\rank{N}` / same-feat delta resolver, diagnostics & invariance tests); and (5) `Rise/.agent/skills/rules-compiler/SKILL.md`."

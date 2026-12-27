# Rise Combat Simulator & Balance Tooling Roadmap

> **Document Type:** High-level multi-session master roadmap. Each phase below is designed to run in one or more fresh agentic sessions, starting with its own grounded sub-plan (`Rise/.agent/planning/<phase>.md`) where noted.

---

## §0 Baseline, Inventory & Session Protocol

- **Verified `HEAD` (Rise):** `3d65a652e` (`improve verify script`).
- **Pre-existing dirty state:** Clean working tree (`.agent/skills/conversation_review/SKILL.md` was removed in `6491cc91a`; completed sub-plans `combat_engine_foundations.md`, `damage_calculation_plan.md`, and `migrate_tap_to_vitest.md` were cleaned up in `1f3e8eef8`).
- **Verification baseline:** Batched gate `npm.cmd run verify` (in `typescript/`) runs `eol,feats-lock,typecheck,lint,prettier-check,test,validate:stamina,validate:monsters` by default using **Vitest** (migrated from `tap` in `f742ca8cf`), with opt-in `lint:latex` and `--negative-grep`.
- **Verified corpus inventory on `HEAD`:**
  - `typescript/src/combat/`: **31 files** (15 runtime + 16 tests): `combat_scenario.ts` (500L), `combat_turn.ts` (843L), `action_economy.ts` (980L), `effects.ts` (774L), `action_ai.ts` (737L), `combat_math.ts` (638L), `ability_adapter.ts` (545L), `combat_types.ts` (383L), `combat_context.ts` (299L), `dice.ts` (238L), `vital_wounds.ts` (234L), `combat_targeting.ts` (46L), `static_creatures.ts` (8L), plus legacy parsers `parse_attack_effect.ts` (448L) and `parse_archetype_active_ability.ts` (95L).
  - `typescript/src/generated/`: `feats.generated.ts` (4,742L) + `feats.lock.json` (`extractorVersion: 1`, `featCount: 89`, `featureCount: 428`).
  - `typescript/src/character_sheet/`: `creature.ts` (1,864L), `sheet_worker.ts` (3,459L), `stock_characters.ts` (111L) + 11 per-class stock files + `misc.ts` (hardcoded levels 1–21).
  - `typescript/src/classes/archetypes/`: 21 archetype source files (+ `apply_archetypes.ts` 29L and `apply_archetypes.test.ts`). `ClassArchetype` has 66 variants: 11 base classes (5 each = 55) + 10 uncommon species archetypes + `Blank`.
  - `typescript/src/abilities/`: ~326 maneuvers in `combat_styles/`, ~1,314 spells/cantrips/rituals in `mystic_spheres/`.
  - `comprehensive_codex/Feats.tex`: 2,535 lines; **89 uncommented** `\begin{feat}`/`\begin{magicalfeat}` blocks (91 total lines minus 2 commented-out) and **428 uncommented** `\ff`/`\magicalff` feature declarations (434 total). Nested envs (total/uncommented where differing): `activeability` (10), `magicalactiveability` (11), `raggeditemize` (10), `sustainability` (5), `magicalsustainability` (2), `magicalattuneability` (3 total / 2 uncommented; 1 inside commented _Herbalist_), `triggeredability` (1), `magicaltriggeredability` (1).
  - `comprehensive_codex/Combat.tex`: 1,344 lines; defines attack outcome order (`Miss → Crit → Hit`, L13–16), multi-crits (`+10` per increment; double crit = `×3`, multiplicative with other doublings, L22–36), exploding `d10` attacks (L39–41), extra damage & damage penalties (L84–109), Vital Wounds & negative-HP reset (L113–176), Dual/Split Strikes (L622–674), Universal Abilities (L676–791), and Attuned/Sustained durations (L1269–1334).
  - `comprehensive_codex/characters/resources.tex` & `calculation_guidelines.tex`: defines non-regenerating **Stamina** with negative-stamina penalties (`-1` to `-4`, unconscious at `-5`), non-stacking rules (same-named abilities, `enhancement` bonuses), min/max modifier ordering, and rounding rules.
  - `core_book/Reference.tex` & `core_book/Glossary.tex`: canonical definitions for buffs/debuffs (`empowered`, `focused`, `honed`, `maximized`, `primed`, `exposed`, `sickened`, `steeled`, `resistant`, `vulnerable`, `immune`, DoTs), ability tags (`Impact`, `Keen`, etc.), and **Reactive Attack** restrictions.
  - Status of originally identified simulator & rules-doc bugs:
    1. **Resolved (Phase 2, `e81bd57a4`):** `dice.ts` now exposes `createSeededRng()`, `rollDicePool()`, `rollD10WithPredicate()` (first-die vs. bonus-die predicates, `maxExplosions: 2`), compound `rollDice()`, and structured `DamageBreakdown`.
    2. **Resolved (Phase 2, `e81bd57a4`):** `combat_turn.ts` & pure modules (`combat_math.ts`, `vital_wounds.ts`, `effects.ts`, `action_economy.ts`, `action_ai.ts`, `ability_adapter.ts`, `combat_context.ts`) implement full accuracy/multi-crit/outcome-order math, `halfOnMiss`, PC Vital Wounds, stamina, action economy, reactive attacks, and immutable `FightState` (zero `setProperties()` / `setCurrentCharacterSheet()` mutations during combat; enforced by ESLint).
    3. **Open (Phase 5):** `parse_attack_effect.ts` (448L) and `parse_archetype_active_ability.ts` (95L) remain the active ad-hoc regex parsers and still drop passives, triggers, buffs, augments, explosion-range modifiers, and feat effects.
    4. **Resolved (Phase 1, `89d881497`):** `.agent/rules/characters.md` now documents the **Stamina** system (`resources.tex`).

### Multi-Session Execution Overview

| Phase | Name                                                 | Session Scope | Sub-Plan Required? | Depends On                       | Status | Primary Output                                                                                                                      |
| :---- | :--------------------------------------------------- | :------------ | :----------------- | :------------------------------- | :----- | :---------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Agentic Foundations (Hooks, Scripts, Rules & Skills) | 1–2 sessions  | Yes (lightweight)  | —                                | Done (`89d881497`) | Deterministic `PreToolUse` hooks, ESLint/verify gates (Vitest as of `f742ca8cf`), LaTeX helper scripts, slim `.agent/` rules (incl. Stamina fix) & core skills |
| 2     | Combat Engine Foundations (Non-Grid Tactical Engine) | 1–2 sessions  | Yes                | Phase 1                          | Done (`e81bd57a4`) | Accurate, immutable non-grid engine (Vital Wounds, Stamina, Reactive Attacks, Dual Strikes)                                         |
| 3     | `Feats.tex` Extractor & Checksum Lock                | 1 session     | Optional (compact) | Phase 1                          | Done (`75e2433ae`) | `feats.generated.ts` (89 feats, 428 features) + normalized SHA-256 freshness check                                                  |
| 4     | Declarative JSON Build Spec & Roll20 Exporter        | 1–2 sessions  | Yes                | Phases 2, 3 (Done)               | Done (uncommitted) | `CharacterBuildSpec` + `sheetSnapshot` schema, loader, Roll20 exporter, outlier builds                                              |
| 5     | Rules-Text Compiler (Staged `5a`–`5h`, 6 Corpora)    | 8–12 sessions | Yes (`rules_compiler_plan.md` + per-stage sub-plans) | Phases 2, 3 (Done)               | Planning Done (`rules_compiler_plan.md`) | Staged compiler (`5a` audit/core, `5b` engine hooks, `5c` outlier slice, `5d` materials/augments, `5e` maneuvers, `5f` spells, `5g` archetypes/feats, `5h` retirement) |
| 6     | Balance Diagnostics & Damage Investigation           | 1–2 sessions  | Yes                | Phases 4 (Done), 5b / 5c         | Pending            | DPR attribution, TTK matrix, combat-relevant coverage audit, outlier flagging & report                                              |

**Wave-ordering note:** Phases **1**, **2**, **3**, and **4** are complete (`0df31ffdd`). Phase 5 is now decomposed into 8 sub-plan-gated stages (`5a`–`5h`) in [rules_compiler_plan.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_plan.md). **Stage `5a`** (corpus audit & compiler foundations) is next. An **early Phase 6a diagnostic pass** runs after **`5c` + `5d`** (outlier vertical slice + weapon special materials/augments), before finishing broad coverage in `5e`–`5g` and retiring legacy code in `5h`.

### Cross-Session Handoff Rules

- Always re-verify `git status` and `npm.cmd run verify` (in `typescript/`) at session start before editing.
- Keep `creature.ts` (1,864L) and `sheet_worker.ts` (3,459L) out of monolithic rewrites; read only via `rg -n` + line slices.
- Do not start Phase `N+1` inside a Phase `N` session; stop after passing Phase `N`'s exit gate and updating this table's status.

---

## §1 Goal, Non-Goals & Architecture

### Goal

Give Rise a **realistic, drift-free, diagnostic combat simulator** capable of reproducing playtest reports of excessive character damage—specifically specialized builds stacking feats, archetypes, buffs, debuffs, stamina, Dual Strikes, and expanded exploding-attack / multi-crit synergies—and attributing where every point of damage comes from.

### Non-Goals

- No 2D spatial grid / battlemap movement / flanking geometry (range and area remain abstracted via Rise's area ranks).
- No new standalone build-creator web UI and no Roll20 HTML schema overhaul (Roll20 stays the authoring UI and exports a draft JSON + `sheetSnapshot`).
- No migration of `Feats.tex` away from LaTeX (`.tex` stays the human-edited source of truth).
- No full rewrite of `creature.ts` / `sheet_worker.ts` or monster generator pipelines.

### Dependency Graph

```mermaid
flowchart LR
  P1["Phase 1: Agentic Foundations"] --> P2["Phase 2: Combat Engine"]
  P1 --> P3["Phase 3: Feats.tex Extractor"]
  P2 --> P4["Phase 4: JSON Builds & Roll20 Export"]
  P3 --> P4
  P2 --> P5a["Phase 5a-5b: Compiler Core & Outlier Slice"]
  P3 --> P5a
  P4 --> P6a["Phase 6a: Early Outlier Diagnostics"]
  P5a --> P6a
  P5a --> P5c["Phase 5c: Broad Combat Coverage"]
  P6a --> P6b["Phase 6b: Full Balance Audit & Report"]
  P5c --> P6b
```

### Why This Order?

1. **Rules/skills & verification first (Phase 1):** Upgrading `.agent/` to `boardgame`-tier quality (and fixing stale rules like Fatigue → Stamina) pays compounding dividends across every downstream planning and implementation session.
2. **Engine before compiler (Phase 2 → Phase 5):** A parser can only compile rules text into capabilities the engine actually represents (stamina with negative penalties, PC Vital Wounds, Reactive Attack rules, buffs/debuffs, exploding attack predicates, multi-crits, stacking rules, Dual Strikes).
3. **Structured data before parsing (Phase 3 → Phase 5):** Separating mechanical LaTeX slicing (`Feats.tex` → `feats.generated.ts`) from semantic rules parsing keeps 99% of simulator runs fast and lets archetypes, feats, maneuvers, and spells share **one** compiler pipeline.
4. **Outlier-first compilation before full corpus tail (Phase 4 + 5b → 6a → 5c → 6b):** Compiling the top combat-relevant abilities used by benchmark and outlier builds first yields actionable damage attribution early without waiting for 100% coverage of ~1,640 abilities.

---

## §2 Cross-Phase Architectural Contracts

These contracts keep separate sessions aligned without locking down internal implementation details prematurely.

### §2.1 `Feats.tex` Extraction & Checksum Contract (Design Check)

> **Status: Implemented (Phase 3, `75e2433ae`).** Generated files live at `typescript/src/generated/feats.generated.ts` and `typescript/src/generated/feats.lock.json` (`extractorVersion: 1`, `89` feats, `428` features), produced by `typescript/src/scripts/extract_feats.ts` and verified by the `feats-lock` gate in `npm.cmd run verify`.

- **Human source of truth:** `comprehensive_codex/Feats.tex`.
- **Generated intermediate:** `typescript/src/generated/feats.generated.ts` (never hand-edited) + lock metadata (e.g., `typescript/src/generated/feats.lock.json` containing normalized SHA-256 of `Feats.tex` and extractor version).
- **Normalization rule:** Convert `\r\n` → `\n` before hashing so Windows/Unix checkouts never cause spurious drift.
- **Minimal record shape:** `{ name, isMagical, tag, prerequisitesRaw, specialRaw?, features: { name, level, isMagical, descriptionRaw, embeddedAbilities[] }[] }`. Zero simulator semantics in the extractor.
- **Known `Feats.tex` hazards to handle in Phase 3:**
  1. **Commented-out feats & inline `%` comments:** Strip `% ...` comments (preserving escaped `\%`). Two commented-out feat blocks already exist on `HEAD`.
  2. **Nested environments:** Properly balance `\begin{...}`/`\end{...}` for `activeability`, `magicalactiveability`, `sustainability`, `magicalsustainability`, `triggeredability`, `magicaltriggeredability`, `magicalattuneability`, and `raggeditemize`.
  3. **Duplicate, optional-level & macro-bearing feature declarations:** `\ff`/`\magicalff` names contain `\plus` (e.g., `Sanctified Garb\plus`) and can **repeat** within one feat at different levels (e.g., _Ascetic_ has `Sanctified Garb\plus` at both level 12 and level 18). Parser must also handle optional `[level]` args and nested braces inside feature arguments, and key features by `(featName, level, occurrenceIndex)` or unique slug—never by `name` alone.
  4. **Relative delta wording:** Higher-level `\ff[12]`/`\ff[18]` entries often say _"The bonus increases to \plus4"_ or _"The accuracy bonus increases to \plus2"_ referencing an earlier feature in the same feat. Preserve feature order and raw text so Phase 5 can resolve same-feat cross-references.
  5. **Index table vs. definitions:** Skip the leading `longtable` index and parse only `\begin{feat}` / `\begin{magicalfeat}` environments.
  6. **Silent staleness:** Wire a fast checksum check into Phase 1's `verify` script during Phase 3 (and warn/fail at simulator load time when `Feats.tex` hash ≠ lockfile).
  7. **LaTeX macro drift:** Keep a small macro-expansion/stripping table inside Phase 5 (not Phase 3) so the extractor stays dead-simple and stable.

### §2.2 Declarative Build Spec (`CharacterBuildSpec` JSON) & Roll20 Constraint

- Versioned JSON schema (`schemaVersion: 1`) exported from Roll20's character sheet UI (`character_sheet/`).
- **Roll20 sandbox constraint (verified):** `character_sheet/sheet_worker.py` (`prune_irrelevant_lines`) strips the first 9 lines of `dist/character_sheet/sheet_worker.js` with an exact-string assertion allowing **only** `roll20_shim`, inlining it into `<script type="text/worker">` in `roll20.html`, and Roll20's sheet-worker sandbox has no file-download API. Therefore:
  - Keep the Roll20 exporter self-contained inside `sheet_worker.ts` (zero imports of shared TS schema, validator, or `feats.generated.ts`).
  - Export writes serialized `CharacterBuildSpec` JSON into a read-only sheet attribute/textarea for one-click copy-paste.
  - Perform all schema/prerequisite/feat validation on the Node side in the simulator loader.
- **Roll20 free-text & double-counting boundary (verified):** Roll20 stores archetypes (`archetype_name_i`), feats (`repeating_feats.feat_name`), and abilities (`repeating_strikeattacks`, `repeating_otherdamagingattacks`, etc.) as free text, and players manually enter archetype/feat numeric bonuses in `repeating_modifiers` / `repeating_attunedmodifiers`. Therefore:
  - Split `CharacterBuildSpec` into two distinct sections:
    1. **Declarative build choices:** identity/species/level/size/alignment, base attributes & attribute-scaling picks, class + chosen archetypes & ranks, feats (+ optional feat sub-choices such as chosen sphere/domain/weapon group), equipment (weapons, armor, shield, magic items, special materials, attunements, grip/stance overrides), known maneuvers/spells/augments, and optional `simHints` (priority tags, stamina reserve/spend policy, prebuff toggles).
    2. **Optional `sheetSnapshot`:** exported Roll20 computed stats and raw `repeating_modifiers` / `repeating_attunedmodifiers`, used **strictly for Node-side parity diffing** against the compiled build—**never** summed on top of compiled archetype/feat modifiers (eliminating double-counting).
  - No Roll20 HTML restructuring is required: Roll20 exports a draft JSON and the Node loader flags any unmapped free-text feat/archetype/ability entries with clear, actionable warnings.
- Validates against canonical Rise rules on load (rejecting unknown IDs, unmet prerequisites, illegal ranks, attunement-point overflow) with clear, actionable errors.
- **Stock character integration (single committed path):** Keep `StockCharacters` returning `Creature` for existing callers (`explain_stock_character.ts`, `determine_*_scaling.ts`, tests). Phase 4 adds a `Creature -> CharacterBuildSpec` snapshot/baseline exporter so stock characters and Roll20-exported builds run through the exact same simulator pipeline. Any deletion of manual `*Modifiers()` in Phase 5b must first migrate `StockCharacters` callers to compiled modifiers (verified via parity tests).

### §2.3 Non-Grid Tactical Combat Engine

> **Status: Implemented (Phase 2, `e81bd57a4`).** Engine runtime lives across `combat_types.ts`, `dice.ts`, `combat_math.ts`, `vital_wounds.ts`, `effects.ts`, `action_economy.ts`, `action_ai.ts`, `ability_adapter.ts`, `combat_context.ts`, `combat_turn.ts`, and `combat_scenario.ts`, with pure-module import and RNG/singleton rules enforced by `typescript/eslint.config.mjs`.

- **Pure, immutable combat state per fight:** Remove all `target.setProperties(...)` and `setCurrentCharacterSheet(...)` mutations from combat execution (`combat_turn.ts`). Snapshot immutable combatant stats/modifiers at fight init; store dynamic HP, Vital Wounds, stamina, attunements, cooldowns, buffs, debuffs, conditions, stacks, and delayed/ongoing effects inside `FightState`.
- **Structured dice & canonical Rise combat math:**
  - **Roll `DicePool` directly** (stop string-round-tripping `DicePool.toString()` → `rollDice()`, while keeping a compound string parser for tests/CLI) and track structured damage components (`baseDamage`, `power`, `extraDice`, `extraFlat`, `damagePenalties`, `critBonus`, `featBonus`, `archetypeBonus`, `buffDebuffDelta`, `halfOnMiss`) with an exact additive sum invariant to `finalDamage`, plus an orthogonal counterfactual `explosionBonus` (`actualDamage - damageWithoutExplosionBonus`) for Phase 6 attribution.
  - **Complete accuracy formula (`combat-math.md` §3):** `TotalAccuracy = BaseAccuracy (Standard vs. Brawling) + WeaponAccuracy + accuracy_with_strikes + AttackModifier + ScalingAccuracyModifier`.
  - **Attack outcome order & multi-crits (`Combat.tex` L13–36):** Evaluate `Miss → Critical Hit → Regular Hit` in order (crit-only accuracy bonuses such as `Keen`, `Honed`, and Diamondsteel can never turn a miss into a hit or crit); multi-defense attacks use AND-semantics (`max(defenses)`); multi-crits scale by `+10` per increment (`×2` crit, `×3` double crit, `×4` triple crit—multiplicative with other attack doublings).
  - **Extra damage, penalties & `halfOnMiss` (`Combat.tex` L84–109, `Reference.tex`):** Extra damage applies **once per attack roll per creature** (multiplied by crits/global multipliers, not weapon-damage-only multipliers; excluded from poisons/flings/DoTs). Damage penalties (e.g., `Sickened` `-rank`) apply **before** doubling/halving, with a minimum of `1` damage before defender effects. `halfOnMiss` is negated by `Resistant` (`+4` defenses vs. tag) and _Evasive Reaction_; `Impact` deals half damage only when missing by `≤ 5` (`≤ 8` for dual Impact).
  - **Dual Strikes & Split Strikes (`Combat.tex` L622–674):** Support combined weapon dice, accuracy (`-3` base, `Dex ≥ 2`, `Light` `+2/+3`, `Heavy` `-1` each), stacked tags/materials (`Keen+`, `Impact+`), and single Power addition. Legacy plural weapons (`smallswords`, `claws`, `talons`, `darts`, `fists`) are expanded into two singular weapons on snapshot so all two-weapon attacks flow through canonical `combineDualStrike()` and single-vs-dual AI scoring (stock-character plural shorthand retires alongside Phase 4's explicit multi-weapon `CharacterBuildSpec`).
  - **Stacking & rounding rules (`calculation_guidelines.tex`):** Non-stacking for same-named abilities and `enhancement` bonuses (largest wins); min/max modifier caps applied per `calculation_guidelines.tex` L20–27 (sum uncapped modifiers first; ignore capped bonuses if uncapped total already exceeds `maxTotal`; apply `minTotal` last); avoid double-rounding when summing two halves of the same stat; floor rounding (away from 0 for negatives).
  - **Tag-based defenses (`Reference.tex`):** `Resistant` (`+4` defenses, no half-on-miss), `Vulnerable` (`-4` defenses, overrides `Resistant`), `Steeled` (no extra crit damage), and `Immune`.
- **Exploding `d10` attack rolls (2-explosion cap):** Rise has **no exploding damage dice**—only exploding `d10` attack rolls (and checks). Implement `rollD10` with **first-die vs. bonus-die explosion predicates** (handling `10` default, _Primed_, _Lucky Hit_, `7+`/`8+` weapons, Rogue `1`/`2`, Paladin _Chaos_ bonus-die explosions, and _Sickened_/Votive suppression), **capped at 2 explosions** (up to 3 total `d10` rolls). This captures explosion-focused builds faithfully while avoiding long-tail runtime overhead.
- **PC Vital Wounds vs. Monster Defeat (`Combat.tex` L113–176):**
  - Monsters die/drop at `HP ≤ 0`.
  - Player characters take a **Vital Wound** when HP drops below `0`, plus an additional Vital Wound for each increment of `floor(maxHP / 2)` below `0`; roll `1d10 - 2 * priorVitalWounds` on the Vital Wound Effects table (immediate death at `≤ -6`, unconscious/dying at `≤ 0`, unconscious while injured at `1`, stat penalties at `2–9`, none at `10+`); and reset negative HP to `0` at the start of their turn.
- **Stamina (non-regenerating, negative penalties; `resources.tex`):**
  - Stamina **never regenerates during combat** (resets only on a long rest); monsters have `maximum_stamina = 0`.
  - Characters can spend stamina below `0` down to `-4`, taking a `-1` to `-4` penalty to accuracy and checks (`-5` = unconscious; cannot pay a stamina _cost_ that would drop to `-5`; _Desperate Exertion_ reduces stamina by `2` after resolving as a non-cost).
  - Single-fight benchmarks start at configurable stamina (default: `maximum_stamina`) and follow a configurable stamina reserve/spend policy in `simHints` (e.g., spend down to `0` vs. burn negative for burst).
- **Action economy, Attunement/Sustain & Reactive Attacks (`Combat.tex`, `Glossary.tex`):**
  - Track Rise's 4 turn action types (`standard`, `move`, `minor`, unlimited `free`) plus monster `elite` actions. `Ready Reaction` consumes a `standard` action; triggered abilities are non-actions bounded by their own trigger/stamina/per-turn rules.
  - Enforce Rise's **Reactive Attack** rules: reactive attacks (readied reactions, triggered abilities, zones, repeats) cannot be modified, do **not** benefit from `empowered`, `focused`, `maximized`, `primed`, _Desperate Exertion_, or `Sweeping`, and cannot trigger other reactive attacks.
  - Use Rise's **"most recent takes precedence"** rule for conflicting effects (`Combat.tex` L1233–1240) with clean serializable hook handlers (no closures in state), rather than forcing a card-game resolution stack where Rise doesn't have one.
  - Enforce `Attune` point budgets (`deep` = 2) and `Sustain (minor/standard)` action taxes each turn.
- **Abstract positioning & initiative:** Preserve non-grid area ranks + lightweight range-band / engaged-state flags where mechanics need them (e.g., per-target adjacent `-4` penalty for `Projectile` weapons, `Prone` `+4` vs. non-adjacent ranged strikes, `move`-action `prone` stand-up unless `grappled`, and post-defeat melee re-engagement). Team-level initiative is retained in Phase 2 as a deliberate simplification for `CombatScenario` compatibility (individual `1d10` + adjacent-ally initiative groups deferred).
- **Deterministic RNG option:** Support seeded PRNG for reproducible tests, replay triage, and A/B balance sweeps.
- **Per-target EV Action AI:** Upgrade `scoreAttack()` from target-agnostic `avgDamage * accuracy * area` to evaluate **per-target expected value** against actual target defenses, `injured` state (`execute`/`maim`), `resistant`/`vulnerable`/`steeled`, `halfOnMiss`/`Impact`, crits, active buffs/debuffs (`empowered`, `focused`, `honed`, `maximized`, `primed`, `exposed`), stamina cost-benefit, and simple generator → payoff / prebuff rotations (honoring optional `simHints`).

### §2.4 Unified Rules-Text Compiler (Inspired by `boardgame`)

- One shared pipeline for **all four** text sources: archetype `RankAbility` descriptions, `feats.generated.ts` features, maneuvers (`combat_styles/`), and spells/cantrips (`mystic_spheres/`).
- Pipeline: `normalize (LaTeX macros → canonical tokens)` → `tokenize` → `parse to typed AST` → `resolve same-feat/rank-scaling deltas` → `lower to Phase 2 engine hooks/actions/modifiers` → `coverage report`.
- **4-file vertical slice rule** (ported from `boardgame`'s `card-compiler`): every new AST capability ships atomically with AST type + parser + lowerer + unit/invariance tests.
- **Combat-relevant coverage metric:** Report both **combat-relevant %** (excluding rituals, `narrative`/`mobility` roles, and non-combat feats from the primary denominator) and total corpus % so progress toward simulator realism stays clear and measurable.
- **Rule of Two / explicit escape hatch:** Unsupported clauses are **loudly reported** as `partial` or `unsupported` (with exact offending clause text) rather than silently dropped into no-ops; a tiny escape-hatch registry handles truly bespoke 1-of-1 abilities while keeping drift visible.
- **Drift elimination:** Gradually retire hand-written `*Modifiers(creature, rank)` functions once compiled coverage matches or exceeds them (enforced by parity tests before deletion).

### §2.5 Diagnostic & Reporting Contract

Every benchmark CLI emits structured JSON + concise human-readable summary covering:

1. **DPR & Damage-Source Attribution:** Total and per-turn damage attributed by additive source (`baseDamage`, `power`, `extraDice`, `extraFlat`, `damagePenalties`, `critBonus`, `featBonus`, `archetypeBonus`, `buffDebuffDelta`, `halfOnMiss`, summing strictly to `totalDamage`), plus orthogonal counterfactual `explosionBonus` (`actualDamage - damageWithoutExplosionBonus`).
2. **TTK, Vital Wounds & Win-Rate Matrix:** Average/median/p90 rounds-to-kill, win rate, PC Vital Wounds taken, and HP remaining for specialized builds vs. stock baseline across target levels (`2, 5, 8, 11, 14, 17, 20`) and target archetypes (non-elite swarm, solo elite, evil twins).
3. **Parse / Coverage Audit:** Exact counts and `%` of `complete` / `partial` / `unsupported` across archetypes, feats, maneuvers, and spells (split into **combat-relevant** vs. total), with top blocking clauses ranked by frequency.
4. **Automated Outlier Flagging:** Flags builds or single abilities whose DPR/TTK exceeds configurable bands relative to stock baseline at the same level (inspired by `boardgame`'s balance tracking).

---

## §3 Detailed Phase Plans

### Phase 1: Agentic Foundations (Hooks, Scripts, Rules & Skills) — Done (`89d881497`)

> **Completed summary:** Shipped in `89d881497`, then refined by the Vitest migration (`f742ca8cf`–`76cba3ad8`) and verify/ESLint hardening (`ce39f3b9f`, `8123038c0`, `3d65a652e`).
> - **Hooks:** `Rise/.agent/hooks.json` + `.agent/hooks/rise-pre-tool-hook.mjs` guard generated-file edits and unbounded reads on `*.log`, `creature.ts`, and `sheet_worker.ts`; `antigravity-tools` (`src/command-guards.ts`) guards Windows Unix-only utilities (`sed`, `awk`, `xargs`).
> - **ESLint & verify gate:** `typescript/eslint.config.mjs` enforces `no-restricted-imports` (singleton integrity for `current_character_sheet`, pure-combat boundaries forbidding `creature.ts`/`weapons.ts`) and `no-restricted-syntax` (forbidding `Math.random()` and `setCurrentCharacterSheet` in `src/combat/`). `typescript/src/scripts/verify.ts` runs default gates `eol,feats-lock,typecheck,lint,prettier-check,test,validate:stamina,validate:monsters` (using Vitest) plus opt-in `lint:latex` and `--negative-grep`.
> - **Scripts:** `lint_latex.ts`, `parse_latex_log.ts`, and `update_plan_checkbox.ts` (with tests for `verify.ts` and `update_plan_checkbox.ts`).
> - **Rules & skills:** Added `.agent/rules/system_prompt.md`, retired `.agent/rules/tooling.md` and `.agent/workflows/generate-*-latex.md`, updated `.agent/rules/characters.md` from Fatigue to Stamina, tightened remaining rules, and added `.agent/skills/project-plan/SKILL.md` and `.agent/skills/test-design/SKILL.md`.

- **Goal:** Establish a **deterministic-first** foundation for Rise — enforcing mechanical invariants via lifecycle hooks, ESLint rules, and verification scripts, and reserving `.agent/rules/` and `.agent/skills/` strictly for domain knowledge and judgment-based workflows.
- **Why first:** Every subsequent phase spawns fresh planning/implementation sessions that rely on hard guardrails, fast automated gates, and lean, accurate domain docs without wasting context on prose reminders.
- **Sub-plan needed:** Lightweight (1–2 sessions).
- **Deterministic-First Split (Decision Rule):**
  - **Lifecycle Hooks (`PreToolUse`):** Fast, mechanical prevention _before_ a bad tool call executes.
  - **ESLint, Scripts & `npm run verify`:** Deterministic repo-wide checks run at verification time (no `PostToolUse` file-mutating formatters).
  - **Rules (`.agent/rules/`):** Concise domain facts, architecture maps, and design judgment that cannot be mechanically checked.
  - **Skills (`.agent/skills/`):** Multi-step workflows requiring judgment and repo-specific procedures.
- **Key deliverables:**
  1. **Lifecycle Hooks (`antigravity-tools` + `Rise/.agent/hooks.json`):**
     - Extend `safe-command-hook` in `antigravity-tools` (`src/command-guards.ts`) to deterministically block Unix-only utilities on Windows (`sed`, `awk`, `xargs`, `find`, `grep`), benefiting all Windows repos.
     - Remove the duplicate `safe-command-hook` entry from `Rise/.agent/hooks.json` (already global in `~/.gemini/config/hooks.json`) and add two Rise-specific `PreToolUse` hooks:
       - `edit_file|write_file`: deny direct edits to generated outputs (`core_book/generated/**`, `comprehensive_codex/generated/**`, `typescript/src/generated/**`, `typescript/src/monsters/individual_monsters/monsters_from_ui.ts`) with a message pointing to the source and generator command.
       - `read_file`: deny unbounded reads (missing `StartLine`/`EndLine` or range > 500 lines) on `*.log`, `typescript/src/character_sheet/creature.ts`, and `typescript/src/character_sheet/sheet_worker.ts`, directing the agent to `rg -n` + a line slice.
  2. **Batched Verification Gate & Helper Scripts (`typescript/src/scripts/` + `package.json`):**
     - Add `npm run verify` supporting `--gates eol,stale-js,typecheck,lint,prettier-check,test,test-isolation,validate`:
       - `stale-js`: fail if any compiled `.js` or `.js.map` exists under `typescript/src/`.
       - `typecheck` / `test`: respects Rise's real toolchain (`build:test` via `tsconfig.test.json` → `dist-test/` + `tap`).
       - `lint`: `eslint "src/**/*.ts"` (since `eslint.config.mjs` does not ignore `dist*/`).
       - `prettier-check`: `prettier --check "src/**/*.ts"` (current `prettier` script is `--write`).
       - `test-isolation`: verify any `*.test.ts` referencing `StockCharacters` also calls `clearAllCharacterSheets()`.
       - `validate`: wire existing domain validators (`validate_spells`, `validate_stamina`, `validate_monsters`).
       - _(Phase 3 appends the `feats-lock` gate once `feats.lock.json` exists.)_
     - Add LaTeX helper scripts replacing mechanical prose instructions in `latex.md` and `debug_latex.md`:
       - `lint:latex`: deterministic checker for unescaped `%`/`&`, raw `+N`/`-N` instead of `\plusN`/`\minusN`, `\glossterm{<buff>}` instead of `lib/buffs_and_debuffs.tex` macros, and duplicate `\glossterm{...}`/`\ability{...}` wraps in the same block.
       - `parse_latex_log`: parses `*.log` files, resolves the active `(` file stack for each `^!` error, flags `generated/` origins, and prints concise error context.
     - Add a lightweight plan-checkbox updater helper.
  3. **Lean `.agent/rules/` & Workflow Cleanup:**
     - Add a concise always-on `.agent/rules/system_prompt.md` (repo map, canonical commands including `verify` and LaTeX generation, pointer to conditional domain rules — omitting anything already enforced by hooks/ESLint).
     - Retire `Rise/.agent/rules/tooling.md` (now enforced by `safe-command-hook`) and replace stale `.agent/workflows/generate-*-latex.md` files with canonical commands in `package.json` / `system_prompt.md`.
     - Audit and tighten remaining `.agent/rules/*.md`: fix stale `/home/vadskye/...` paths (e.g., `combat-math.md`), update `characters.md` from retired Fatigue to current Stamina rules, prune mechanical rules migrated to hooks/ESLint/scripts from `typescript.md`, `character_sheet.md`, `latex.md`, `debug_latex.md`, `spell-editing-workflow.md`, and `monster_ui_development.md`.
  4. **Core Modular Skills (`.agent/skills/`):**
     - `project-plan/SKILL.md` (Rise overrides for `create-project-plan`, paths in `.agent/planning/`, Rise `verify` gates).
     - `test-design/SKILL.md` (`tap` test design & real-implementation guidance, leaving mechanical checks to ESLint/`verify`).
     - _(Combat-engine invariants — no `Math.random`, no `setCurrentCharacterSheet`, and pure-module import boundaries — are enforced via `eslint.config.mjs` and tests rather than a separate skill. Defer `combat-engine/SKILL.md` unless a real Phase 5/6 workflow emerges; create `rules-compiler/SKILL.md` during Phase 5 once that module map is real.)_
- **Exit gate:** `antigravity-tools` hook tests pass with the new Unix-utility guard; Rise `PreToolUse` hooks verified against generated-file edit and monolith/log read test cases; `npm run verify` (including `stale-js`, ESLint `no-explicit-any` + `no-restricted-imports`, `test-isolation`, and `validate`), `lint:latex`, and `parse_latex_log` pass cleanly on `HEAD`; all `.agent/` links valid; `characters.md` reflects Stamina.

### Phase 2: Combat Engine Foundations (Non-Grid Tactical Engine) — Done (`e81bd57a4`)

> **Completed summary:** Shipped in `e81bd57a4` (sub-plan `combat_engine_foundations.md` removed after completion in `1f3e8eef8`).
> - Added pure/immutable modules and unit tests: `combat_types.ts`, `combat_math.ts`, `vital_wounds.ts`, `effects.ts`, `action_economy.ts`, `action_ai.ts`, `ability_adapter.ts`, and `combat_context.ts`.
> - Upgraded `dice.ts` (seeded PRNG, `rollDicePool`, `rollD10WithPredicate` with `maxExplosions: 2`, compound `rollDice`, additive `DamageBreakdown`), `combat_targeting.ts`, `combat_turn.ts`, and `combat_scenario.ts` (exposing `averageVitalWoundsByTeam` and per-source damage breakdown accumulation) with zero `Creature` / `setCurrentCharacterSheet` mutations during simulation.
> - Minor follow-up adjustments landed in `ce39f3b9f` (strict ESLint combat guards + `dice.ts`) and `3d65a652e`.

- **Goal:** Replace the simplified `combat_turn.ts` loop with a realistic, immutable, seeded non-grid tactical engine capable of executing Rise's real mechanics.
- **Sub-plan needed:** Yes — split internally into ~2 sessions if needed:
  - _2a: Pure State, Dice, Core Combat Math & Vital Wounds_ (seeded PRNG; direct `DicePool` rolling + compound string parser; exploding `d10` attack rolls capped at 2 explosions with first-die vs. bonus-die predicates; full accuracy formula including `weaponAccuracy`, `accuracy_with_strikes`, `brawling_accuracy`, and rank `scaling`; `Miss → Crit → Hit` order; multi-defense AND-check; multi-crits; extra damage & damage penalties; `halfOnMiss` / `Impact` / `Resistant` / `Vulnerable` / `Steeled` / `Immune`; Dual & Split Strikes; non-stacking & rounding rules; PC Vital Wounds, Vital Rolls & start-of-turn negative-HP reset; remove all global `Creature.setProperties` / `setCurrentCharacterSheet` mutations during combat).
  - _2b: Action Economy, Stamina, Buffs/Debuffs, Reactive Attacks & Per-Target EV AI_ (standard/move/minor/free + monster elite actions; non-regenerating stamina with `-1` to `-4` accuracy penalties, `-5` unconscious cap, _Desperate Exertion_ non-cost reduction, and `simHints` spend policy; Attune point budgets & Sustain action taxes; condition/buff/debuff effect definitions derived from `Reference.tex`/`Combat.tex`; Reactive Attack immutability & no-chaining rules; "most recent takes precedence" conflict handling; per-target EV action scorer + generator/payoff & prebuff rotations).
- **Important constraint:** Define canonical runtime types (including structured damage-component breakdown) so Phase 4 (builds), Phase 5 (compiler lowerer), and Phase 6 (DPR attribution) target a stable API. Include a fast single-run perf sanity check (e.g., 200 fights) so hot-path regressions surface immediately.
- **Exit gate:** Targeted engine unit tests (covering Vital Wounds, negative stamina, 2-explosion predicates, Reactive Attacks, Dual Strikes, stacking rules) + full `verify` pass; zero mutations to `Creature` character sheets during `CombatScenario.simulate()`; existing stock benchmarks run within budget and produce reproducible results with a fixed seed.

### Phase 3: `Feats.tex` Extractor & Checksum Lock — Done (`75e2433ae`)

> **Completed summary:** Shipped in `75e2433ae`.
> - Added `typescript/src/scripts/extract_feats.ts` (839L) and `extract_feats.test.ts` (324L).
> - Generated `typescript/src/generated/feats.generated.ts` (4,742L) and `typescript/src/generated/feats.lock.json` (`extractorVersion: 1`, `featCount: 89`, `featureCount: 428`, normalized SHA-256 `f68c42d9a8307e842fb5dc791112c4cc884d0d675b8ee058c9e6158d21cfa723`).
> - Wired `extract:feats`, `extract:feats:check` in `typescript/package.json`, and the `feats-lock` default gate in `typescript/src/scripts/verify.ts`.

- **Goal:** Generate `typescript/src/generated/feats.generated.ts` + `feats.lock.json` from `comprehensive_codex/Feats.tex` without coupling extraction to simulator parsing.
- **Sub-plan needed:** Optional (compact 1-session plan).
- **Key deliverables:**
  - Minimal LaTeX parser handling all §2.1 hazards (comments, nested envs, optional `[level]` args, nested braces, `\plus` names, duplicate feature names across levels, skipping index table).
  - Normalized SHA-256 lockfile + CLI script (`npm run extract:feats` and `--check` mode wired into `npm run verify` as the `feats-lock` gate).
  - Unit tests covering representative tricky feats (_Ascetic_, _Barbaric Ancestry_, _Athletics Specialization_, commented-out feats like _Herbalist_, duplicate feature names, nested `activeability` / `triggeredability` / `sustainability` / `magicalattuneability` / `raggeditemize`).
  - Dry-run audit confirming **89/89** uncommented feats and **428/428** uncommented features extracted cleanly with zero silent drops.
- **Exit gate:** Extractor test suite + `--check` freshness gate pass; re-running extraction is byte-identical.

### Phase 4: Declarative JSON Build Spec & Roll20 Exporter (Done)

- **Goal:** Enable exporting complex, specialized character builds from Roll20 into versioned JSON and running them directly in the simulator without double-counting custom modifiers.
- **Sub-plan needed:** Yes (1–2 sessions).
- **Key deliverables:**
  - `CharacterBuildSpec` TypeScript type (declarative build choices + optional `sheetSnapshot`) + runtime validator (`schemaVersion: 1`).
  - Build loader producing a simulation-ready combatant (using `feats.generated.ts` for feat validation, `classes/archetypes` for ranks, equipment/materials/attunement, spells/maneuvers/augments, optional `simHints`), plus a parity-diff check comparing compiled stats against `sheetSnapshot` without double-counting `repeating_modifiers`.
  - Self-contained Roll20 character sheet exporter in `sheet_worker.ts` (respecting `sheet_worker.py`'s `prune_irrelevant_lines` import restriction — zero imports beyond `roll20_shim`, no Roll20 HTML overhaul) writing a draft `CharacterBuildSpec` + `sheetSnapshot` JSON to a copy-pasteable sheet attribute/textarea; Node loader flags unmapped free-text entries cleanly.
  - `Creature -> CharacterBuildSpec` adapter for `StockCharacters` so baseline stock builds and Roll20 exports run identically in Phase 2/6.
  - Starter benchmark library of **stock baseline** builds + **high-damage specialization** builds (e.g., max-crit/expanded-explosion striker, Dual Strike / stacked extra-damage maneuver build, buff-stacking caster, stamina-burn burst build).
- **Exit gate:** Schema validation tests, Roll20 export draft + `sheetSnapshot` parity tests, and CLI smoke test running a JSON build through Phase 2's engine pass cleanly.

### Phase 5: Rules-Text Compiler (Staged `5a`–`5h`, 6 Corpora)

> **Detailed master plan:** See [rules_compiler_plan.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_plan.md). Every stage (`5a`–`5h`) requires its own grounded sub-plan session before implementation.

- **Goal:** Build a `boardgame`-inspired rules-text compiler targeting Phase 2's engine hooks (plus an upfront engine-hook batch in `5b`), covering all 6 combat corpora — archetypes (`459`), archetype augments (`70` `\parhead` headers), feats (`428` + `32` embedded), maneuvers (`302`), cantrips/spells (`21+957`), and weapon special materials (`15`) — while keeping `*Modifiers()` as a parity oracle until retirement in `5h`.
- **Stages:**
  - _5a: Corpus Audit & Compiler Foundations_ (`rules_compiler_core.md`) — clause-frequency audit across all 6 corpora, per-unit combat-relevance manifest, missing-mechanic tally feeding `5b`, compiler core (`normalize → resolve → tokenize → parse → lower → diagnostics`), `spell_profile.resolveSpell()` reuse/generalization, invariance tests, and `rules-compiler/SKILL.md`.
  - _5b: Engine Hook Extensions (Upfront Batch)_ (`rules_compiler_engine_hooks.md`) — extend `CombatHookEffect`/engine modules + pre-snapshot static passive layer for top missing mechanics surfaced by `5a`.
  - _5c: Outlier-First & Benchmark Vertical Slice_ (`rules_compiler_outlier_slice.md`) — compile all dependencies of the 8 starter/outlier builds in `typescript/data/builds/`, verify parity vs. `*Modifiers()`, and clear `UNCOMPILED_FEAT` for compiled feats.
  - _5d: Weapon Special Materials & Archetype Augments_ (`rules_compiler_materials_augments.md`) — extract/compile all `15` `Equipment.tex` L718–815 materials and combat-relevant archetype augments (unlocking full **Phase 6a** alongside `5c`).
  - _5e–5g: Broad Combat Coverage_ — maneuvers (`302`), cantrips/spells (`978`), archetypes (`459`) & feats (`428`), each with its own sub-plan (splitting `5f`/`5g` if > 6 steps).
  - _5h: Legacy Retirement & Parity Cutover_ (`rules_compiler_retirement.md`) — migrate callers (`build_loader.ts`, `archetype_registry.ts`, `stock_characters/*.ts`, `ability_adapter.ts`, `debug_stock_combat.ts`, `creature_to_build_spec.ts`), delete `applyArchetypeActiveAbilities()` (keeping `getArchetypeRanks`!), retired `*Modifiers()`, `parse_attack_effect.ts`, and `parse_archetype_active_ability.ts` with negative `rg` gates.
- **Exit gate per stage:** Sub-plan checks + invariance tests + coverage report showing exact combat-relevant `%` and total `%` (monotonically increasing, zero silent drops) + parity checks before deleting any legacy `*Modifiers()` or regex parser code.

### Phase 6: Balance Diagnostics, Outlier Tracking & Damage Investigation

- **Goal:** Turn the upgraded simulator into a decision-making instrument that isolates _why_ Rise characters deal too much damage and validates fixes.
- **Sub-plan needed:** Yes (1–2 sessions; can run as **6a Early Outlier Pass** after Phase 5b, then **6b Full Audit** after Phase 5c).
- **Key deliverables:**
  - Structured telemetry hooks in Phase 2 engine feeding DPR source attribution (§2.5 #1).
  - CLI sweep/matrix runner comparing specialized JSON builds vs. stock baseline across levels `2, 5, 8, 11, 14, 17, 20` and encounter types (§2.5 #2).
  - Unified coverage audit CLI combining Phase 5 combat-relevant and total parse rates across all 4 corpora (§2.5 #3).
  - Automated outlier flagging report (§2.5 #4) comparing against configurable balance bands.
  - Investigation report (`Rise/.agent/reports/damage_balance_audit.md`) pinpointing top damage drivers, compounding multipliers/explosions/feats/stamina burns, and concrete tuning recommendations (plus before/after re-run instructions).
- **Exit gate:** Reproducible seeded benchmark command emits full JSON + summary table; every top playtest outlier is reproduced and attributed to specific mechanics/rules text.

---

## §4 Next-Session Kickoff Prompt (Stage `5a`)

> "Start Stage `5a` of [rules_compiler_plan.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_plan.md). Re-verify `git status --short` and `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint`, then draft a grounded sub-plan (`Rise/.agent/planning/rules_compiler_core.md`) covering: (1) deterministic clause-frequency audit across all 6 corpora (archetypes `459`, archetype `\parhead` headers `70`, feats `428` + `32` embedded, maneuvers `302`, cantrips/spells `21+957`, and `Equipment.tex` weapon special materials `15`); (2) versioned per-unit combat-relevance manifest; (3) exact missing-mechanic shortlist feeding Stage `5b`; (4) `typescript/src/compiler/` core (normalizer, lexer, combinators, AST/IR, `spell_profile.resolveSpell()` reuse/generalization for maneuvers, `\rank{N}` / same-feat delta resolver, diagnostics & invariance tests); and (5) `Rise/.agent/skills/rules-compiler/SKILL.md`."

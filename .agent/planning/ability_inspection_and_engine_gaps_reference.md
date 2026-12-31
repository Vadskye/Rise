# Ability Inspection Registry & Engine Gaps — Reference Ledger

- **Status:** Completed (verified in working tree; `npm.cmd run verify` 12/12 PASS, `maneuver` 302/302, `hatch` 1 [`spell:delayed fireball`])
- **Baseline `HEAD`:** `2eb90bb5e81ae03427007167723ce20d3a26b760` (dirty working tree with concurrent equipment, `standard_action_combat_abilities`, and `loonette` edits; do not revert unrelated files)
- **Baseline Verification (`typescript/`):** `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` → **PASS** (`eol` 569 files LF, `feats-lock` 89 feats / 428 features / 32 embedded, `sha256=4e5e899e7f5c`, `typecheck` 0 errors, `lint` 0 errors / 0 warnings).
- **Design Decisions Locked with User:**
  1. **Scope:** Maneuvers (`Elite Cleanse`, `Two-Weapon Rend`, `Body Bludgeon`/`+`, `Rain of Arrows`/`+`, `Ricochet`/`+`) + `2` shared rolled/condition-cleanse spells (`Blessing of Mental Clarity`, `Blessing of Perseverance`) + Part 2 embedded standard-action abilities (`14` archetype + `11` feat).
  2. **Architecture:** Unified inspection registry (`src/combat/ability_behaviors.ts`) — keep parametric attack math in `CompiledActionIR`, and route **all** conditional legality, defender-inspection, and reactive-eligibility hooks (including migrating the `7` `conditionalMultiplier` and `4` `extraDamageRequires` variants) through one pure registry returning structured descriptors (zero closures in `CompiledActionIR` or `FightState`).
  3. **Inspection Direction:** Both (a) attacker-vs-defender legality & conditional modifiers and (b) defender-side reactive/triggered eligibility (`onTurnEnd`, condition intercept, future counters like `Countermagic`).
  4. **Spatial Handling:** Model abstract non-grid approximations where meaningful and tag pure map-geometry clauses with typed `spatialExclusion` metadata.
  5. **Maneuver Closures:** Close `Elite Cleanse` + `2` Blessing spells via reusable hooks and graduate `maneuver:two-weapon rend` out of `ESCAPE_HATCH_REGISTRY`.

---

## 1. Corpus Baseline Counts (Verified on `HEAD`)

### `audit:rules -- --coverage` (Non-Embedded + Unit-Level)

| Corpus | Total | Combat | Complete | Partial | Unsup | Gap | Excluded | Escape Hatch |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `archetype` | 456 | 456 | 456 | 0 | 0 | 0 | 0 | 0 |
| `augment` | 70 | 59 | 59 | 0 | 0 | 0 | 11 | 0 |
| `feat_feature` | 428 | 337 | 312 | 0 | 25 | 0 | 91 | 0 |
| `maneuver` | 302 | 302 | 301 | 0 | 0 | 1 | 0 | 1 |
| `cantrip` | 21 | 11 | 5 | 0 | 0 | 6 | 10 | 0 |
| `spell` | 957 | 915 | 580 | 0 | 2 | 333 | 42 | 1 |
| `ritual` | 169 | 0 | 0 | 0 | 0 | 0 | 169 | 0 |
| `material` | 15 | 15 | 15 | 0 | 0 | 0 | 0 | 0 |
| **TOTAL** | **2418** | **2095** | **1728** | **0** | **27** | **340** | **323** | **2** |

### Spell/Cantrip Gap Breakdown (Out of Scope Except 2 Blessing Spells)

`spell` gaps (`333` total + `4` `UNPARSED_CLAUSE`): `MISSING_HOOK_MODIFIER_RULE` (79), `MISSING_HOOK_ZONE_BARRIER` (76), `NON_COMBAT_CLAUSE` (37), `MISSING_HOOK_MOVEMENT_MODE` (35), `MISSING_HOOK_POLYMORPH` (25), `MISSING_HOOK_RETALIATION` (23), `MISSING_HOOK_DAMAGE_REDUCTION` (17), `MISSING_HOOK_SUMMON` (11), `MISSING_HOOK_DELAYED_DMG` (11), `MISSING_HOOK_RESOURCE_ECONOMY` (8), `MISSING_HOOK_ILLUSION_SOCIAL` (6), `UNPARSED_CLAUSE` (4: `deep earthen anchor`, `blessing of mental clarity`, `blessing of perseverance`, `amnesiac charm`), `MISSING_HOOK_DISPEL_SUPPRESS` (3). `cantrip` gaps (`6`): `MOVEMENT_MODE` (2), `POLYMORPH` (1), `RETALIATION` (1), `RESOURCE_ECONOMY` (1), `ZONE_BARRIER` (1).

### Active Escape Hatches on `HEAD` (`src/compiler/escape_hatches.ts:49-73`)

1. `maneuver:two-weapon rend` (`bespoke_syntax`, bleed = strike damage) — **graduated in this plan**.
2. `spell:delayed fireball` (`delayed_damage`, Cold-destroy bead anchor) — **retained**.

---

## 2. File LOC Inventory (Verified on `HEAD`)

| File | LOC | Role / Edit Risk |
| :--- | ---: | :--- |
| `typescript/src/combat/combat_turn.ts` | 1782 | Resolution loop, `resolveTargetConditionalExtraDamage` (L297–349), `handleEndOfTurn` (L1593–1615) |
| `typescript/src/combat/action_ai.ts` | 1093 | `scoreActionForTargets` (L721–839), `selectBestAction` (L1063–1093) |
| `typescript/src/combat/action_economy.ts` | 988 | Action slots, prone/grappled/ranged checks |
| `typescript/src/builds/compiler_adapter.ts` | 950 | `translateActionIr` (L675–710), `expandActionIrVariants` (L716–751), `mergeAttackActionSpec` (L753–825) |
| `typescript/src/combat/combat_math.ts` | 785 | `evaluateConditionalMultiplier` (L713–754) — **migrated out** |
| `typescript/src/compiler/lower/action_lower.ts` | 777 | `lowerAttackAbility` (L277–419), `lowerActiveAbility` (L535–663; `conditionalCleanseOnly` at L556) |
| `typescript/src/combat/combat_types.ts` | 599 | `WeaponSnapshot` (L47), `CombatantSnapshot` (L73), `CombatantRuntimeState`, `CombatHookEffect` (L358), `BaseActionSpec` (L408), `AttackActionSpec` (L442) |
| `typescript/src/combat/combat_context.ts` | 340 | `deriveAttackContext` (L114–290), `computeContextAccuracy`, `resolveContextDefense` |
| `typescript/src/combat/hook_dispatch.ts` | 308 | `dispatchHooks` |
| `typescript/src/compiler/lower/ir.ts` | 297 | `CompiledHookIR`, `CompiledActionIR` |
| `typescript/src/compiler/lower/embedded_action_lower.ts` | 290 | `routeEmbeddedAbility`, `NON_COMBAT_REASONS`, `KNOWN_ENGINE_GAP_REASONS`, `DEFERRED_POST_5FB_SLUGS` |
| `typescript/src/compiler/escape_hatches.ts` | 178 | `ESCAPE_HATCH_REGISTRY` (frozen, 2 entries) |

---

## 3. Prior-Art Comparison (`boardgame` `CardBehavior` → Rise `AbilityBehavior`)

In `c:\kevin\github\boardgame\typescript\src\game\cards\registry.ts`, `CardBehavior` uses typed query callbacks (`canAttack`, `canBeAttacked`, `getEnemyAttackTargetOverride`, `getDamageDealtModifier`, `getDamageTakenModifier`, `isImmuneToDamage`) indexed with capability bitmasks (`entity_lookup.ts:428-439`) and evaluated in `selectors.ts:515-575`.

**Key Rise Constraints Adapted:**
- **Purity & serializability:** `src/compiler/` cannot import `src/combat/`, and neither `CompiledActionIR` nor `FightState` may hold closures. Therefore `BaseActionSpec` gains `unitKey?: string`, and `src/combat/ability_behaviors.ts` holds the pure lookup registry keyed by `unitKey` (plus a `PREDICATE_BEHAVIORS` map for migrated shared predicates).
- **AI / resolution parity:** Hooks return **structured descriptors** (`AttackLegalityResult`, `AttackAdjustmentResult`, `DefenseEligibilityResult`) rather than mutating state, so `action_ai.ts` (`d10` PMF scoring) and `combat_turn.ts` execute identically.
- **Rule-of-Two promotion:** Behaviors shared by `>= 2` abilities (e.g., `conditional_cleanse`, `bleed_equal_to_damage`, `vulnerable_or_injured`) become reusable `CombatHookEffect` or shared predicate entries rather than duplicate bespoke entries.

---

## 4. Exhaustive Ability Inventory (All Items in Scope)

### A. Maneuvers (`8` entries: `1` gap + `1` escape hatch + `6` spatial/pair entries)

| Ability | Source | Rank | Core Mechanics | Classification |
| :--- | :--- | ---: | :--- | :--- |
| `Elite Cleanse` | `nonstyle_maneuvers.ts:312` | 1 | Triggered end-of-turn: roll `1d10`; `>=7` remove 1 condition; `10` remove 2 different conditions. | Close via `conditional_cleanse` (`roll_d10`) |
| `Two-Weapon Rend` | `rip_and_tear.ts:67` | 3 | Dual strike, reroll lower; hit: brief `bleed` equal to strike damage dealt. (`+` at L80 already complete.) | Close via `bleed_equal_to_damage`; graduate from `ESCAPE_HATCH_REGISTRY` |
| `Body Bludgeon` / `+` | `dirty_fighting.ts:143`, `173` | 3 / 7 | Brawling vs Brawn of `Medium+` creature you are grappling; weapon dmg `2d6 × sizeStepsAboveSmall` (`3x` on `+`); weapon creature takes non-crit dmg. | Non-grid approx via `ability_behaviors` + `spatialExclusion: 'target_bounce'` (secondary target / carry weight) |
| `Rain of Arrows` / `+` | `flurry_of_blows.ts:143`, `163` | 3 / 7 | Requires `Projectile` weapon (5 shots); next-turn reactive strike vs radius, `halfOnMiss`; `+` = med radius, `3x`. | Non-grid approx via delayed reactive strike + `spatialExclusion: 'movement_path'` (5-shot volley arc) |
| `Ricochet` / `+` | `rip_and_tear.ts:143`, `155` | 3 / 7 | Thrown strike vs up to 4 (`6` on `+`) targets in `\smallarea`; `+` allows non-consecutive repeat hits (`2x`/`3x`); self-catch option. | Non-grid approx (thrown multi-target) + `spatialExclusion: 'target_bounce'` |

### B. Shared Cleanse / Condition-Intercept Spells (`2`)

| Spell | Source | Rank / Type | Core Mechanics | Classification |
| :--- | :--- | :--- | :--- | :--- |
| `Blessing of Mental Clarity` | `prayer.ts:211-221` | R3 / `Attune (target)` | Up to 5 allies in `\medrange`: `resistant` to `Compulsion`/`Emotion`; at end of turn auto-remove 1 `Compulsion`/`Emotion` condition. | Close via `conditional_cleanse` (`auto_by_tag`) |
| `Blessing of Perseverance` | `prayer.ts:225-234` | R1 / `Attune (target)` | Up to 5 allies in `\medrange`: next gained condition is auto-removed and this attunement is dismissed for that target. | Close via `prevent_next_condition` |

### C. Part 2 Archetype Standard-Action Embedded Abilities (`14`)

| Ability | Source | Base Rank | Mechanics Summary | Classification |
| :--- | :--- | ---: | :--- | :--- |
| `Banestrike` | `ranger.ts:196-212` | R3 | Strike; `2x` dmg if target vulnerable to strike OR injured. R4 `+1` acc, R5 `2x` wpn, R6 `3x` wpn, R7 `2x→3x`. | Full (`ability_behaviors` / predicate) |
| `Perfect Blow` | `monk.ts:489-505` | R3 | Melee strike, `2x` wpn dmg, die floor `5`. R4 `3x`, R5 `+0.5p`, R6 `5x`, R7 `8x`. | Full (`ability_behaviors` die floor) |
| `Invested Blow` | `monk.ts:371-394` | R3 | Non-`Heavy` single-target strike, `2x` dmg; locks `2` stamina until target defeated/short rest. R4 `+1` acc, R5 `2x` wpn, R6 `3x` wpn, R7 `3x` total. | Full (`ability_behaviors` + stamina lock) |
| `Feral Frenzy` | `barbarian.ts:440-462` | R3 | Frenzy pool `0..4` (`+1` end of turn if attacked, else `-1`); strike + spend `3` frenzy for 2nd strike. R4 `+2` acc 1st, R5 2nd `2x`, R6 `+2` both, R7 both `+1d8`. | Full (`ability_behaviors` + runtime pool) |
| `Sneak Attack` | `rogue.ts:9-31` | R1 | `Light`/`Compact` only; `+1d4` (scales R2–R7) if unaware or ally adjacent; `2x` if target didn't know you were in combat. | Full w/ approx (`adjacency_flanking` noted) |
| `Assassination` | `rogue.ts:109-121` | R5 | Brief buff: strike vs unaware target `2x` (`R7` `3x`), stacks multiplicatively with `Sneak Attack`. | Full w/ approx (`adjacency_flanking` noted) |
| `No Escape` | `ranger.ts:335-352` | R3 | Strike + `1d6` (R4–R7 scaling); quarry moved-away rider briefly `slowed` (`injury`: condition). | Approx (`movement_path` / quarry rider deferred) |
| `Ambush` | `ranger.ts:431-451` | R3 | Move + strike + `1d4` (R4–R7 scaling); `+2` acc if target unaware. | Approx (`movement_path` move step deferred) |
| `Savage Rush` | `barbarian.ts:234-254` | R3 | Free move + up to 2 melee strikes vs different targets. R4–R7 scaling. | Approx (`movement_path` excluded) |
| `Death From Above` | `monk.ts:62-78` | R3 | Jump + strike + `1d6` (R4 double vs directly above, R5–R7 scaling). | Approx (`vertical_height` excluded) |
| `Darkstalker` / `+` | `rogue.ts:62-97` | R3 / R7 | Attunable stealth-sense blocker (1 or 3 sense groups). | `NON_COMBAT_CLAUSE` |
| `What's That Over There` | `rogue.ts:442-462` | R3 | Mental attack compelling target to move/observe a location (ASCII apostrophe in key). | Excluded (`movement_path`) |
| `Coordinated Charge` | `fighter.ts:483-504` | R3 | Free move + push 1 adjacent ally + melee strike, `+2` acc per adjacent ally (max `+4`). | Excluded (`adjacency_flanking`) |
| `Tag-Team Takedown` | `ranger.ts:71-90` | R3 | Strike + animal companion gains matching extra dmg. | Excluded (`companion_entity`) |

### D. Part 2 Feat Standard-Action Embedded Abilities (`11`)

| Ability | Source | Level | Mechanics Summary | Classification |
| :--- | :--- | ---: | :--- | :--- |
| `Shred Magic` | `feats.generated.ts:2324-2339` | L6 | Strike + `0.5p` (L9–L18 scaling); `+2` acc per true target magic flag (max `+8`: has magic abilities, attuned to magic, sustaining magic, used magic standard/elite last turn). | Full (`ability_behaviors` 4-flag defender inspection) |
| `Shield Slam` | `feats.generated.ts:2792-2807` | L6 | Shield strike (`hasShield`); `2x` (`L18` `3x`) if attacker Armor > target Armor vs attack. L9–L18 scaling. | Full (`ability_behaviors` relative-defense inspection) |
| `Aim` | `feats.generated.ts:2894-2909` | L1 | Minor sustain `focused` + `+1` acc vs chosen target. | Full (visibility check approximated) |
| `Deliver the Duel` | `feats.generated.ts:1092-1107` | L6 | Single-target melee strike (no `Sweeping`); `+1d6` each if solo enemy / isolated target (L9–L18 scaling). | Approx (abstracts solo-enemy; `adjacency_flanking` noted) |
| `Cyclone` | `feats.generated.ts:4698-4713` | L6 | Sustained melee strike vs all enemies in reach; `+3` acc on sustain (L9–L18 scaling). | Approx (targets engaged/all enemies; reach noted) |
| `Trample` | `feats.generated.ts:1760-1775` | L6 | Move + brawling vs Brawn, `halfOnMiss`, DR3–DR7. | Approx (`movement_path` excluded) |
| `Call to Heaven` | `feats.generated.ts:1616-1631` | L6 | Brawling + melee follow-up + vertical fling/fall (L9–L18 scaling). | Approx (`vertical_height` excluded) |
| `Deceive Reality` | `feats.generated.ts:904-919` | L18 | Narrative world-alteration lie. | `NON_COMBAT_CLAUSE` (`narrative_social`) |
| `Suggestion` | `feats.generated.ts:2459-2474` | L18 | Social compulsion suggestion check. | `NON_COMBAT_CLAUSE` (`narrative_social`) |
| `Read Emotions` | `feats.generated.ts:2962-2977` | L6 | Social insight check/skill bonus. | `NON_COMBAT_CLAUSE` (`narrative_social`) |
| `Read Mind` | `feats.generated.ts:4330-4345` | L12 | Telepathic thought reading / skill bonus. | `NON_COMBAT_CLAUSE` (`narrative_social`) |

---

## 5. Legacy Equivalence Matrix (Inline Conditionals → Unified Inspection Registry)

| Behavior | Legacy Location on `HEAD` | New Single Location | Notes |
| :--- | :--- | :--- | :--- |
| `conditionalMultiplier` (`7` variants) | `combat_math.ts:713-754` (`switch`) | `src/combat/ability_behaviors.ts` (`PREDICATE_BEHAVIORS`) | Preserve exact semantics incl. `moved_straight_20ft` → `false` |
| `extraDamageRequires` (`4` variants) | `combat_turn.ts:297-349` (`if/else`) | `src/combat/ability_behaviors.ts` (`PREDICATE_BEHAVIORS`) | Shared identically by `combat_turn.ts` and `action_ai.ts` |
| `maneuver:two-weapon rend` | `ESCAPE_HATCH_REGISTRY` (`escape_hatches.ts:50`) | `bleed_equal_to_damage` `CombatHookEffect` | Graduates cleanly; `SPELL` escape hatch untouched |
| `conditionalCleanseOnly` | Hard-fail at `action_lower.ts:556` | `conditional_cleanse` `CombatHookEffect` | Closes `Elite Cleanse`, `Blessing of Mental Clarity` |

---

## 6. Test Files Referencing Retired Escape Hatch & `Elite Cleanse`

Confirmed via `rg -n "two-weapon rend|ESCAPE_HATCH_REGISTRY"` (`7` escape-hatch test files):
- `src/compiler/escape_hatches.test.ts` (L45–50, L152–153, L164, L176–177)
- `src/compiler/lower/action_lower.test.ts` (L33, L114–129, L212, L298, L721)
- `src/compiler/corpus.test.ts` (L497, L517–523)
- `src/scripts/audit_rules.test.ts` (L755)
- `src/scripts/simulate_fight.test.ts` (L49)
- `src/compiler/parser/ability_parser.test.ts` (L24, L174)
- `src/compiler/lower/feat_passive_lower.test.ts` (L390–394, L419, L428)

Separate `Elite Cleanse` test file:
- `src/compiler/parser/maneuver_support.test.ts` (L189–199, `conditionalCleanseOnly`)

---

## 7. Canonical Rules Sources & Parent Roadmaps

- `comprehensive_codex/combat/` and `core_book/Glossary.tex` (`injured`, `unaware`, `grappled`, `prone`, `vulnerable`, `resistant`, `bleed`, `Compulsion`, `Emotion`, `Heavy`/`Light`/`Compact`, `Projectile`, `Thrown`, `Sweeping`).
- `typescript/src/combat/combat_types.ts`, `combat_context.ts`, `effects.ts`, `hook_dispatch.ts`.
- Parent plans: `.agent/planning/combat_simulator_roadmap.md`, `.agent/planning/rules_compiler_plan.md`, `.agent/planning/standard_action_combat_abilities_reference.md`.

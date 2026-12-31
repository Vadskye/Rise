# Spell Coverage Part 2 — Reference Ledger

- **Status:** Completed
- **Plan Date:** 2026-12-30
- **Baseline `HEAD`:** `8ae709bf25d08ee50a0906d0aea06743ce9c1b70` (`increase spell coverage`); clean working tree (`git status --short` empty).
- **Baseline Verification (`typescript/`):** `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` → **PASS** (`eol` 579 LF, `feats-lock` 89 feats / 428 features / 32 embedded, `sha256=4e5e899e7f5c`, `typecheck` 0 errors, `lint` 0 errors / 0 warnings).
- **Summary:** Permanent ADR and ground-truth inventory for closing all `46` gap spells (`MISSING_HOOK_DELAYED_DMG`: 16, `MISSING_HOOK_ILLUSION_SOCIAL`: 4, `MISSING_HOOK_RETALIATION`: 26) and graduating the sole remaining escape hatch (`spell:delayed fireball`, already counted inside `complete=676`), moving `spell` coverage from `676/885` (`gap=209, excl=72, hatch=1`) to `719/884` (`gap=165, excl=73, hatch=0`). Retain permanently even if the paired plan is deleted.

---

## 1. Canonical Domain / Spec Citations

| Topic / Rule | Canonical Source (`file:line` or doc) | Current Code (`file:line`) | Status |
| :--- | :--- | :--- | :--- |
| `delayed fireball` Cold-destroy bead & coordinate anchor | Parent roadmap locked decision #6 (`spell_coverage_roadmap.md`) | `typescript/src/compiler/escape_hatches.ts:49-60` | Intentional simplification — ignore Cold-destroy bead & midair coordinate anchor; graduate to standard `delayed_damage` |
| `stasis` pauses duration expiry of other active effects | `core_book/Glossary.tex` | `typescript/src/combat/combat_turn.ts:1889-1901` | Match — already pauses expiry of non-`stasis`/non-`frozen` effects |
| Reactive attacks & turn-end/start timing | `comprehensive_codex/combat/` | `typescript/src/combat/delayed_effects.ts:29-63`, `combat_turn.ts:761-830` | Partial — `executeReactiveAttack` exists; `source_turn_start` tick missing |
| `mighty acidic blood` raw LaTeX prose | Generated corpus text (`rawText`) | Raw text reads `"Whenever you \glossterm{hit points}"` | Source prose typo (missing word `"lose"`); model identically to `acidic blood` (on HP loss) |
| `cryptic spells` disguises aura/components | Generated corpus text (`rawText`) | Prose explicitly states `"does not alter the mechanical effects of the spell in any way"` | Non-combat utility — reclassify to `excluded_non_combat` |

---

## 2. Grounded Codebase Snapshot (`HEAD`)

### Coverage Baseline (`audit:rules -- --coverage`)

| Corpus | Total | Combat | Complete | Partial | Unsup | Gap | Excluded | Escape Hatch |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `archetype` | 456 | 456 | 456 | 0 | 0 | 0 | 0 | 0 |
| `augment` | 70 | 59 | 59 | 0 | 0 | 0 | 11 | 0 |
| `feat_feature` | 428 | 337 | 312 | 0 | 25 | 0 | 91 | 0 |
| `maneuver` | 302 | 302 | 302 | 0 | 0 | 0 | 0 | 0 |
| `cantrip` | 21 | 11 | 5 | 0 | 0 | 6 | 10 | 0 |
| `spell` | 957 | 885 | 676 | 0 | 0 | 209 | 72 | 1 |
| `ritual` | 169 | 0 | 0 | 0 | 0 | 0 | 169 | 0 |
| `material` | 15 | 15 | 15 | 0 | 0 | 0 | 0 | 0 |
| **TOTAL** | **2418** | **2065** | **1825** | **0** | **25** | **215** | **353** | **1** |

### All 8 Remaining Spell Blocker Buckets (`209` Gap + `1` Hatch)

| Reason Code | Count | Owner | Notes |
| :--- | ---: | :--- | :--- |
| `MISSING_HOOK_ZONE_BARRIER` | 77 | Part 3 | Untouched by Part 2 |
| `MISSING_HOOK_MOVEMENT_MODE` | 37 | Part 3 | Grows to **38** after re-tagging `spell:time lock -- location` |
| `MISSING_HOOK_RETALIATION` | 26 | Part 2 | 24 compiled `complete` + 2 re-tagged to Part 3 |
| `MISSING_HOOK_POLYMORPH` | 25 | Part 3 | Untouched by Part 2 |
| `MISSING_HOOK_DELAYED_DMG` | 16 | Part 2 | All 16 compiled `complete` (`12` delayed attacks + `2` stasis buffs + `1` `temporal stasis` + `1` misrouted instant `massive wave of senescence`) |
| `ESCAPE_HATCH` (`delayed_damage`) | 1 | Part 2 | `spell:delayed fireball` (already inside `complete=676`; graduated to `hatch=0`) |
| `MISSING_HOOK_SUMMON` | 15 | Part 3 | Grows to **16** after re-tagging `spell:icecraft` |
| `MISSING_HOOK_RESOURCE_ECONOMY` | 9 | Part 3 | Untouched by Part 2 |
| `MISSING_HOOK_ILLUSION_SOCIAL` | 4 | Part 2 | 3 compiled `complete` + 1 `excluded_non_combat` (`spell:cryptic spells`) |

### Exhaustive Part 2 Spell Inventory (`47` Items)

- **`MISSING_HOOK_DELAYED_DMG` (16):**
  - `source_turn_start` AoE (`8`): `spell:call dust devil`, `spell:call tornado`, `spell:call massive tornado`, `spell:rain of arrows`, `spell:mighty rain of arrows`, `spell:lifebomb`, `spell:massive lifebomb`, `spell:solar flare`
  - `source_turn_start` single-target (`2`): `spell:mystic artillery`, `spell:mighty mystic artillery`
  - `source_turn_end` reactive (`2`): `spell:executioner's axe`, `spell:mighty executioner's axe`
  - Self `stasis` + delayed action-economy buff (`2`): `spell:pour time sideways`, `spell:greater pour time sideways`
  - Sustain `stasis` + short-rest immunity (`1`): `spell:temporal stasis`
  - Misrouted instant Fortitude cone (`1`): `spell:massive wave of senescence`
- **`ESCAPE_HATCH` (`delayed_damage`, 1):** `spell:delayed fireball` (`source_turn_end` AoE vs Armor & Reflex, rank 5 dmg, half on miss).
- **`MISSING_HOOK_ILLUSION_SOCIAL` (4):**
  - `excluded_non_combat` (`1`): `spell:cryptic spells`
  - Combat (`3`): `spell:demotivate`, `spell:sympathetic link`, `spell:unwavering faith`
- **`MISSING_HOOK_RETALIATION` (26):**
  - **R1** Reactive HP-loss / injury attacks (`4`): `spell:acidic blood`, `spell:mighty acidic blood`, `spell:retributive lifebond`, `spell:mighty retributive lifebond`
  - **R2** Attack negation / unaware protection / vital-wound negation (`5`): `spell:absorb magic`, `spell:greater absorb magic`, `spell:precognitive defense`, `spell:greater precognitive defense`, `spell:blessing of vitality`
  - **R3** Reroll / rewind triggers (`2`): `spell:blessing of precision`, `spell:instant reversal -- decision`
  - **R4** One-shot dismissed-on-use enhancements (`8`): `spell:bloodfuel`, `spell:charged blade`, `spell:crystalline power`, `spell:divine power`, `spell:enhance magic -- echo`, `spell:enhance magic -- might`, `spell:unerring blade`, `spell:channel flame`
  - **R5** Death-triggered resurrection (`1`): `spell:soul of the phoenix`
  - **R6** Misc/utility (`4` Part 2 + `2` Part 3 re-tags): `spell:burst of speed`, `spell:distant chain`, `spell:second mind`, `spell:illusory twin`; re-tagged → `spell:icecraft` (`summon_companion`), `spell:time lock -- location` (`movement_mode`)

### File LOC Baseline (`HEAD`)

| File | LOC | Role / Edit Risk |
| :--- | ---: | :--- |
| `typescript/src/combat/combat_turn.ts` | 1933 | Turn resolution, attack dispatch, end-of-turn ticks (keep edits minimal!) |
| `typescript/src/combat/action_ai.ts` | 1153 | AI scoring (untouched by Part 2 unless EV tweak needed) |
| `typescript/src/builds/compiler_adapter.ts` | 1058 | IR → combat hook mapping (`delayed_damage`/`retaliate` at L527–549) |
| `typescript/src/combat/effects.ts` | 954 | Active effect application, conditions, stacking |
| `typescript/src/compiler/lower/action_lower.ts` | 914 | Active-ability lowering (`delayedHook && !hatch` at L324–331; `MISSING_HOOK_*` returns at L739, L762, L780–786) |
| `typescript/src/combat/combat_math.ts` | 781 | Damage breakdown |
| `typescript/src/combat/combat_types.ts` | 698 | `CombatantRuntimeState`, `DelayedDamageEntry`, `CombatHookEffect` |
| `typescript/src/combat/ability_behaviors.ts` | 675 | Pure predicate/behavior descriptors |
| `typescript/src/compiler/parser/spell_part1_specs.ts` | 438 | Part 1 declarative spec table (untouched by Part 2) |
| `typescript/src/combat/combat_context.ts` | 420 | `deriveAttackContext` |
| `typescript/src/combat/hook_dispatch.ts` | 392 | Pure hook dispatcher |
| `typescript/src/compiler/data/combat_relevance_overrides.ts` | 375 | `COMBAT_RELEVANCE_OVERRIDES` |
| `typescript/src/compiler/lower/ir.ts` | 365 | Pure `CompiledActionIR` / `CompiledHookIR` |
| `typescript/src/compiler/escape_hatches.ts` | 168 | `ESCAPE_HATCH_REGISTRY` (only `spell:delayed fireball`) |
| `typescript/src/combat/delayed_effects.ts` | 85 | `queueDelayedDamage`, `tickDelayedEffects` |

### Symmetric Set Diff (Roadmap vs. Live `HEAD`)

| Roadmap Bucket | Roadmap Count | Live `HEAD` Count | Delta Explanation |
| :--- | ---: | ---: | :--- |
| `MISSING_HOOK_RETALIATION` | 26 | 26 | Exact match |
| `MISSING_HOOK_DELAYED_DMG` | 16 | 16 | Exact match |
| `ESCAPE_HATCH` (`delayed fireball`) | 1 | 1 | Exact match (note: already inside `complete=676`) |
| `MISSING_HOOK_ILLUSION_SOCIAL` | 4 | 4 | Exact match (`mirror image` / `greater mirror image` closed in Part 1) |

### Pre-Tested Negative `rg` Gate Patterns (Currently Match on `HEAD`)

- `rg -n "delayed fireball" typescript/src/compiler/escape_hatches.ts` → matches L46, L50, L51 (becomes **0** after graduation).
- `rg -n "parsed\\.delayedHook && !hatch" typescript/src/compiler/lower/action_lower.ts` → matches L324 (becomes **0** after graduation).

---

## 3. Enforcement-Tier Decisions

| Concern / Invariant | Chosen Tier | Why This Tier |
| :--- | :--- | :--- |
| Purity boundary (`src/compiler/` imports no `src/combat/`, no `JSON.stringify`/`Math.random`) | `ESLint` | Already enforced by `typescript/eslint.config.mjs` |
| `MODULE_MAP.md` 1:1 parity when adding `spell_part2_specs.ts` | `Script/verify` (`skill_map.test.ts`) | Existing automated test catches drift immediately |
| Empty `ESCAPE_HATCH_REGISTRY` & zero Part 2 blocker regressions | `Script/verify` (`corpus.test.ts` + negative `rg` gate) | Monotonic ratchet prevents re-introducing escape hatches or regressions |
| Deferred `delayed fireball` Bead/anchor & non-grid `spatialExclusions` | `Rule` / IR data | Explicit typed `spatialExclusions` instead of silent omission |

---

## 4. Replacement Equivalence Matrix

| Old (`X`) | New (`Y`) | Behavioral Diff / Edge Cases | Golden Snapshot / Parity Gate |
| :--- | :--- | :--- | :--- |
| `ESCAPE_HATCH_REGISTRY['spell:delayed fireball']` + `if (parsed.delayedHook && !hatch)` | Standard `delayed_damage` (`tickOn: 'source_turn_end'`, AoE vs Armor & Reflex) | Identical detonation math/timing; Cold-destroy bead & midair coordinate anchor intentionally dropped per locked roadmap decision #6 | `corpus.test.ts`, `escape_hatches.test.ts`, `action_lower.test.ts`, `feat_passive_lower.test.ts`, `build_loader.test.ts` |

---

## 5. Helper-Body & Cross-Ref Spot-Checks

- **`combat_turn.ts:1292-1310` (CRITICAL catch):** `onDamageTaken` and `onInjury` currently dispatch **only** `combinedAttackerHooks` (with `actorId = attackerId, targetId = targetId`), **never** `targetHooks`. Defender retaliations (`acidic blood`, `retributive lifebond`) require dispatching `onDamageTaken`/`onInjury` against `targetHooks` with `actorId = targetId, targetId = attackerId` alongside `onAttacked`/`onBeingHit` at L1356–1407.
- **`audit_rules_coverage.ts:173`:** `if (stats.escapeHatch === 1)` returns `{ status: 'complete', escapeHatch: true }`. Therefore `spell:delayed fireball` is **already counted in `complete=676`**; graduating it changes `hatch: 1 → 0` without incrementing `complete`.
- **`combat_turn.ts:455,1511-1527,1568-1569` (CRITICAL catch):** `handleCreatureDeath` removes the creature from `state.aliveIdsByTeam[teamName]`, `checkVictory` ends the fight immediately when `aliveIdsByTeam[teamName]` is empty, and the turn loop iterates `[...state.aliveIdsByTeam[teamName]]`. `phoenixResurrect` must keep the pending ID inside `aliveIdsByTeam` (skipping it as an attack target while ash) and resurrect before the `defeated` skip at start of its next turn.
- **`hook_dispatch.ts:33-42,234-245` & `compiler_adapter.ts:532`:** `DelayedDamageHookPayload` and `case 'delayed_damage':` must forward `tickOn` and `reactiveAttack`, and `compiler_adapter.ts:532` currently hardcodes `tickOn: 'source_turn_end'`.
- **`ir.ts:95-107`:** `CompiledHookIR.trigger` lacks `'onTurnStart' | 'onDamageTaken'`, `CompiledHookIR.kind` lacks `'delayed_action_buff'`, and `ir.ts` uses `EngineEffectId` (assignable to `combat_types.ts`'s `EffectId`).
- **`combat_turn.ts:1889-1901`:** `stasis` and `frozen` already pause duration expiry of all other effects on the combatant.
- **`compiler/parser/functions_like_delta.ts:1161,1195`:** Exact two call sites where `applyPart1SpellSpec(ability, unit.unitKey)` runs; wire `applyPart2SpellSpec` immediately after both.
- **Exact test assertions verified on `HEAD`:**
  - `escape_hatches.test.ts:45,149,170` → `expect(Object.keys(ESCAPE_HATCH_REGISTRY).sort()).toEqual(['spell:delayed fireball'])`
  - `action_lower.test.ts:115-122` → asserts `'spell:delayed fireball'` in `ESCAPE_HATCH_REGISTRY`
  - `action_lower.test.ts:598-609` → asserts `delayed_form`/`next_turn_repeat` emit `MISSING_HOOK_DELAYED_DMG`
  - `action_lower.test.ts:629-656` → asserts `on_attack_roll`/`dismissOnUse` emit `MISSING_HOOK_RETALIATION`
  - `action_lower.test.ts:758-813` → asserts `spell:acidic blood` is fallback & `delayed fireball` has `escapeHatch: true`
  - `feat_passive_lower.test.ts:394,427` → filters/asserts `'spell:delayed fireball'` in `escapeHatchUnitKeys`
  - `build_loader.test.ts:455-463` → asserts `fallbackActions: 1` (`spell:acidic blood`) & `escapeHatchUnitKeys: ['spell:delayed fireball']`
  - `audit_rules.test.ts:755` → references `unitKey === 'spell:delayed fireball'` as real escape-hatch fixture
  - `corpus.test.ts:497,517,518,523` → references `ESCAPE_HATCH_REGISTRY`
  - `simulate_fight.test.ts:39,49` → synthetic summary display strings (`escapeHatchUnitKeys: ['spell:delayed fireball']`) — keep untouched if purely synthetic.

---

## 6. Prior-Art / Cross-Repo Pitfalls

- **Part 1 sibling-table pattern (`spell_part1_specs.ts`):** Keeping declarative spell transforms in a pure sibling table avoids bloating `action_lower.ts` and prevents touching completed Part 1 specs.
- **Pre-existing `spell:massive wave of senescence` misroute:** Always inspect raw spell text instead of trusting parser `reasonCode` labels — caught both `massive wave of senescence` (instant Fortitude cone, not delayed!) and `cryptic spells` (pure non-combat disguise).

---

## 7. Key Trade-Offs, Rejected Alternatives & Multi-Part Headroom

- **Decisions:**
  1. `spell:cryptic spells` → `excluded_non_combat` (rejected no-op combat annotation because prose explicitly says zero mechanical effect).
  2. `spell:icecraft` & `spell:time lock -- location` → re-tagged to Part 3 (`summon_companion` & `movement_mode`) so Part 2 stays cohesive around reactive/delayed/buff triggers without dragging gear-creation or spatial-recall hooks in early.
  3. R4 one-shot enhancements → automatic consumption on next matching attack/action with `dismissOnUse` (rejected interactive minor-action AI decision tree).
- **Multi-Part LOC Headroom & Cross-Doc Sync:**
  - `combat_turn.ts`: `1933` → `~1990–2020` LOC (minimal surgical hook call sites; heavy logic placed in `delayed_effects.ts` `85 → ~165` and `hook_dispatch.ts` `392 → ~450`).
  - `action_lower.ts`: `914` → `~905` LOC (net **smaller** after removing `delayedHook && !hatch` branch).
  - `spell_part1_specs.ts`: `438` → `438` (untouched; sibling `spell_part2_specs.ts` created).
  - Parent roadmap `spell_coverage_roadmap.md`: synced in final step (Part 2 `Completed`, Part 3 remaining `165`).

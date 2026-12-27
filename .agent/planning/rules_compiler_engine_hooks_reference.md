# Reference Ledger: Stage 5b — Engine Hook Extensions

- **Status:** Complete (2026-12-27)
- **Plan Date:** 2026-12-27
- **Baseline `HEAD`:** `Rise` `466a59226` (working tree: clean); `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` passed (`eol`: 416 LF files, `feats-lock`: 89 feats / 428 features / 32 embedded / `sha256=f68c42d9a830`, `typecheck`: 0 errors, `lint`: 0 errors / 0 warnings).
- **Summary:** Standalone evidence and architecture ledger for extending Rise's pure combat engine to close Stage `5a`'s verified missing-hook and pending-effect gaps, unify `EffectId` with `src/core_mechanics/effect_ids.ts`, migrate `CombatantSnapshot.actions` to a discriminated `CombatActionSpec` union, add `materialBonus`/`augmentBonus` attribution, replace `BuildEquipment.specialMaterials`, and add pre-recalc/post-snapshot static passive passes without touching `creature.ts`. Retain permanently even if the paired plan is later deleted.

---

## 1. Canonical Domain / Spec Citations

| Topic / Rule | Canonical Source (`file:line`) | Current Code (`file:line`) | Status |
| --- | --- | --- | --- |
| Vital Wound removal / `dying` | `comprehensive_codex/Combat.tex:165,177-180` | `src/combat/vital_wounds.ts:1-234` (no removal helper; `dying` sets `defeated = true` at L132-135) | Missing mechanic (`applyHealing` preserves `dying` as a Vital Wound; cleared only via `removeVitalWounds`/Medicine) |
| Reactive Attack non-chaining | `core_book/Glossary.tex:598-603`, `Combat.tex:730` | `src/combat/action_economy.ts:47,757-980` (never called by `combat_turn.ts`) | Gap (wired in `combat_turn.ts`, returns `defeatedIds` for `handleCreatureDeath`) |
| `blinded` | `core_book/Reference.tex:140-144` (50% miss chance; `partially unaware`) | Absent from `combat_types.ts:318-345` | Promoted (50% targeted miss chance; `partially unaware` defense penalty intentionally deferred in non-grid sim) |
| `deafened` | `core_book/Reference.tex:199-201` (20% verbal spell failure + `Auditory` immunity) | Absent from `combat_types.ts:318-345` | Promoted (restricted to `spell`/`cantrip` with `hasVerbalComponent !== false` + `Auditory` immunity) |
| `enraged` | `core_book/Reference.tex:213-219` (must attack w/ standard) | In `effect_ids.ts:35`, missing from `combat_types.ts:318-345` | Drift → unified via `EffectId = EngineEffectId`; suppresses non-attack `standard` actions only |
| `invisible` | `core_book/Reference.tex:491-495` (50% miss chance; `partially unaware`) | Absent from `combat_types.ts:318-345` | Promoted (50% targeted miss chance; `partially unaware` defense penalty intentionally deferred) |
| `failure chance` | `core_book/Glossary.tex:309-312` (highest-only) | Absent from `combat_types.ts:318-345` | Promoted (rolled before miss chance/attack roll; suppresses all effects incl. `onMiss`/`halfOnMiss`) |
| `poisoned` | `core_book/Glossary.tex:550-554` (recurring Fortitude/DoT stages) | `effects.ts:72` supports only `bleed`/`burn`/`corrode`; `'poison'` duration unhandled | Promoted (intentional simplification: modeled as recurring DoT/flat damage ticked at end of turn) |
| `resistant` / `vulnerable` | `core_book/Reference.tex:310-315,351-355` (+4/-4, vulnerable > resistant) | `combat_math.ts:157-161` handles tag-level only | Promoted (effect-level + tag-scoped wiring) |
| `stasis` | `core_book/Reference.tex:329-330` (unconscious, unawakenable) | Absent from `combat_types.ts:318-345` | Promoted (blocks actions, grants immunity, pauses *other* effects while still decrementing itself) |
| `frozen` | `abilities/mystic_spheres/chronomancy.ts:172-174` (*Hostile Timeseal*) | Absent from `combat_types.ts:318-345` | Promoted (not a standalone `Reference.tex` entry; pauses *other* effects while still decrementing itself) |
| `shaken` | `abilities/mystic_spheres/enchantment.ts:251` (*Sleep*: `"being shaken awake"`) | Listed in `spell_profile.ts:65` & `effect_ids.ts:53` | Source-text false positive → kept as documented no-op in `effects.ts` (no invented penalty) |
| Destroying Barriers / Zones | `comprehensive_codex/Combat.tex:928,1197` | Absent from `src/combat/` | Intentional abstraction (`ActiveZone` HP absorption shield vs. wall-attack `defense=0` geometry) |
| `DamageBreakdown` additive partition | `src/combat/dice.ts:36-41` | `combat_math.ts:440-575`, `combat_scenario.ts:95-145` | Extended with `materialBonus` + `augmentBonus` |

---

## 2. Grounded Codebase Snapshot (`HEAD` `466a59226`)

| File | Lines | Key Symbols / Verified Behavior |
| --- | ---: | --- |
| `typescript/src/combat/combat_types.ts` | 383 | `CombatantSnapshot` (no combatant `hooks` slot), `AttackActionSpec`, `CombatHookKind` (`onTurnStart`/`onTurnEnd`/`onTriggered` dead), `CombatHookEffect` (7 variants), `EffectId` (27 entries, missing `enraged`), `DprAttribution` (12 fields) |
| `typescript/src/combat/dice.ts` | 238 | `DamageBreakdown` (L43-57) mirrors `DprAttribution` additive fields + orthogonal `explosionBonus` |
| `typescript/src/combat/combat_math.ts` | 638 | `evaluateTagDefenses` (L157-161, `vulnerable` > `resistant`, `immune` > both), `DamageBreakdownInput` (L275-307), `emptyBreakdown` (L314-332), hit/crit/miss/fractional-global paths (L440-580) |
| `typescript/src/combat/effects.ts` | 774 | `DotEvent` (L40), `DOT_EFFECT_IDS` (L72), `getCombatantOrThrow`/`getSnapshotOrThrow` (L74-90), `applyEffect` (L154-191, checks only `tagDefenses.immune`), `deriveEffectModifiers` (L240-370), `clearSourceBoundEffects` (L525-545), `tickStartOfTurnEffects` (L548-555), `tickEndOfTurnEffects` (L560-600), `combineDicePools` (L628), `dispatchHooks` (L648-774) |
| `typescript/src/combat/combat_context.ts` | 299 | `DerivedAttackContext` (L25-48), `dazzledMissChance` (L234, gated on `areaRank === null`) |
| `typescript/src/combat/combat_turn.ts` | 843 | Duplicate `DOT_EFFECT_IDS` (L70) + `combineDicePools` (L82), `recordDpr` (L130), `executeTeamTurn` (L132-180), `executeAttackerAction` (L182-231), `selectAndExecuteAction` (L233-273), `resolveAttack` (L277-552, `hasHooks` L289, still fires `onMiss` on `missChanceFailed` L521), `handleCreatureDeath` (L564-577), `applyDamageAndEffects` (L710-762), `handleEndOfTurn` (L764-833) |
| `typescript/src/combat/action_economy.ts` | 980 | `sanitizeReactiveAction` (L460-470), `executeReactiveAttack` (L757-980, module-level `activeReactiveDepth` guard L47, skips `handleCreatureDeath` & hook dispatch; zero Dual Strike logic) |
| `typescript/src/combat/action_ai.ts` | 737 | `computeDebuffAndHookBonus` (L199-303), `evaluateTargetEv` (L312-434), `buildDualStrikeAction` (L436), `scoreVariant` (L499-585), `scoreActionForTargets` (L591-714), `canTryDual` (L644), `selectBestAction` (L720) |
| `typescript/src/combat/combat_scenario.ts` | 558 | `buildSnapshotForCreature` (L54-69, filters `null`, calls `snapshotCreature` from `ability_adapter.ts`), `emptyDprAttribution`/`addDprAttribution`/`scaleDprAttribution` (L95-145) |
| `typescript/src/combat/ability_adapter.ts` | 528 | `snapshotCreature` (L301-304), 3 `hooks: []` sites (`L445`, `L483`, `L525`), drops non-attack spells when `parseAttackEffect` returns `null` (L375-378); `critAccuracyBonus` exists only here (`L139,429,467,510`), not on `Creature` |
| `typescript/src/combat/vital_wounds.ts` | 234 | Private `updateStaminaPenalty` (L62), `applyPcDamageWithVitalWounds` (L70-154), `getVitalWoundModifiers` (L180-220), `resetNegativeHpAtTurnStart` (L226-234) |
| `typescript/src/core_mechanics/effect_ids.ts` | 100 | Zero-import leaf module: `ENGINE_EFFECT_IDS` (28), `PENDING_COMBAT_EFFECTS` (18), `EXCLUDED_NON_COMBAT_EFFECTS` (3) |
| `typescript/src/abilities/spell_profile.ts` | 851 | `BASE_APPLIED_EFFECTS` (41 entries, L33-75); validated externally by `effect_ids.test.ts` |
| `typescript/src/builds/build_spec_types.ts` | 166 | `specialMaterials?: Record<string, string>` (L44, 0 runtime callers — pre-tested negative `rg` hits 1 line) |
| `typescript/src/builds/build_loader.ts` | 185 | `applyModifiers` → `resetActiveAbilities` → `applyArchetypeActiveAbilities` → `addManeuver`/`addSpell` → `sheet.triggerRecalculation()` (L148) → `attunement_points` check (L150-163) → `buildSnapshotForCreature` (L165) → `diffSheetSnapshot` (L166-170) |
| `typescript/src/builds/build_validator.ts` | 571 | `weapons`/`weaponMults` validation (L380-425); `0` refs to `specialMaterials` or `augments`; `UNCOMPILED_FEAT` warning at L335-340 |
| `typescript/eslint.config.mjs` | 176 | `PURE_COMBAT_MODULES` (L11-18): `combat_math.ts`, `dice.ts`, `effects.ts`, `vital_wounds.ts`, `action_economy.ts`, `action_ai.ts` |

### Symmetric Set Diffs (`effect_ids.ts` before vs. after Stage `5b`)

| Set A | Set B | `A ∩ B` | `A \ B` | `B \ A` |
| --- | --- | ---: | --- | --- |
| `ENGINE_EFFECT_IDS` (28) | `combat_types.ts` `EffectId` (27) | 27 | `['enraged']` | `[]` |
| `BASE_APPLIED_EFFECTS` (41) | `ENGINE_EFFECT_IDS` pre-`5b` (28) | 20 | 18 pending + 3 excluded (`liquify`, `teleport`, `unable to breathe`) | `bleed`, `burn`, `corrode`, `distracted`, `enraged`, `sickened`, `unaware`, `unconscious` (8) |
| `BASE_APPLIED_EFFECTS` (41) | `ENGINE_EFFECT_IDS` post-`5b` (39) | 31 | 7 pending (`charmed`, `difficult terrain`, `dread`, `fling`, `immobilized`, `push`, `weakened`) + 3 excluded | same 8 |

### Live `audit:rules -- --min-count 3` Shortlist

- Missing hooks: `MISSING_HOOK_ZONE_BARRIER` (101), `MISSING_HOOK_RETALIATION` (80), `MISSING_HOOK_HEAL_WOUND` (49), `MISSING_HOOK_DELAYED_DMG` (8), `MISSING_HOOK_EXTRA_ACTION` (7).
- Pending effects observed (15/18): `fling` (32), `resistant` (29), `vulnerable` (21), `push` (20), `blinded` (19), `poisoned` (18), `deafened` (17), `failure chance` (16), `invisible` (16), `difficult terrain` (15), `charmed` (6), `stasis` (5), `frozen` (2), `cannot act` (1), `shaken` (1). Unused (0 hits): `dread`, `immobilized`, `weakened`.

---

## 3. Enforcement-Tier Decisions

| Concern / Invariant | Chosen Tier | Why This Tier |
| --- | --- | --- |
| `EffectId` cannot drift from `ENGINE_EFFECT_IDS` | `Type / verify` | `export type EffectId = EngineEffectId` + `effect_ids.test.ts` parity assertions (`39/7/3` & `31/7/3`) |
| New combat modules stay `Creature`- and `weapons`-free | `ESLint / verify` | Register `hook_dispatch.ts`, `zones.ts`, `delayed_effects.ts`, `healing.ts` in `PURE_COMBAT_MODULES` |
| No `Math.random()` or `setCurrentCharacterSheet` in `src/combat/` | `ESLint / verify` | Already enforced for `src/combat/**/*.ts` (L55-73) |
| Additive `DamageBreakdown` / `DprAttribution` partition | `Script / verify` | `assertAdditiveInvariant` in `combat_math.test.ts:47-60` (incl. min-1 floor lift) |
| Retired `specialMaterials` shape & duplicate `DOT_EFFECT_IDS` | `verify` negative `rg` | `specialMaterials\?: Record<string, string>` (1 hit at `build_spec_types.ts:44` → `0`); `const DOT_EFFECT_IDS` in `combat_turn.ts` (1 hit at `L70` → `0`) |

---

## 4. Replacement Equivalence Matrix

| Old (`X`) | New (`Y`) | Behavioral Diff / Edge Cases | Golden Snapshot / Parity Gate |
| --- | --- | --- | --- |
| `combat_types.ts` hardcoded 27-entry `EffectId` | `export type EffectId = EngineEffectId` (39 entries) | Adds `enraged` + 11 promoted effects; zero change to existing 27 effect behaviors | `effect_ids.test.ts` + `effects.test.ts` |
| `CombatantSnapshot.actions: readonly AttackActionSpec[]` | `readonly CombatActionSpec[]` (`kind: 'attack' \| 'self_buff' \| 'zone' \| 'heal'`) | Identical runtime behavior for existing attacks (`kind: 'attack'`); unlocks non-attack actions | Existing `combat_turn.test.ts`, `action_ai.test.ts`, `starter_builds.test.ts` |
| `DamageBreakdown` / `DprAttribution` (12 fields) | Same + `materialBonus`, `augmentBonus` (14 fields) | Both default to `0`; exact additive invariant holds across crit, `0.5×` global multiplier, `halfOnMiss`, and min-1 lift | `combat_math.test.ts` + `combat_scenario.test.ts` |
| `BuildEquipment.specialMaterials?: Record<string, string>` | `specialMaterials?: WeaponMaterialEntry[]` | Previously unused (0 callers); handles dual-wielded identical weapons + `dragonType`; rejects dup/OOB indices | `build_validator.test.ts` + negative `rg` gate |
| `dispatchHooks` inside `effects.ts` (L648-774) | `src/combat/hook_dispatch.ts` (direct import; no re-export) | Acyclic import graph; preserves 7 existing hook kinds, adds 7 new variants + `material`/`augment` extra damage sources | `effects.test.ts` + `hook_dispatch.test.ts` |
| Duplicate `DOT_EFFECT_IDS` + lockstep `dotSources[i]` in `combat_turn.ts` | Single export from `effects.ts` + `DotEvent.sourceId` | Prevents misattribution on `poisoned` / flat DoTs | `effects.test.ts` + negative `rg` gate |

*Key edge cases covered in unit/integration tests:* early target death mid-turn / orphaned delayed damage dropped safely; mutual retaliation non-chaining + lethal reaction calling `handleCreatureDeath`; multi-barrier overflow; sustained vs. fixed-duration zone cleanup on source death; LIFO/index Vital Wound removal on empty or `max_stamina_minus_2` arrays; `applyHealing` preserving `dying`/`isDead`; empty/malformed `WeaponMaterialEntry[]`.

---

## 5. Helper-Body & Cross-Ref Spot-Checks

- `ability_adapter.ts:375-378` + `parse_attack_effect.ts:24-35`: returns `null` when `defenses.length === 0` and text lacks `'strike'` / `'\\hprank'`, so `combat_scenario.ts:63` drops effect-only buffs until Stage `5c` emits `SelfBuffActionSpec`.
- `action_economy.ts:757-980` (`executeReactiveAttack`): sets module-level `activeReactiveDepth`, clears engagement on defeat (L953), skips `handleCreatureDeath` & hook dispatch, returns `appliedEffects: []`. Returning `defeatedIds` keeps `action_economy.ts` acyclic with `combat_turn.ts`.
- `effects.ts:551` (`tickStartOfTurnEffects`): filters only `effect.effectId !== 'exposed'` and misses `effect.clearsOnNextAttack`.
- `combat_turn.ts:814-832` (`handleEndOfTurn`): decrements `durationRemaining` for all source-linked effects on other combatants without gating on `duration === 'fixed'`/`'poison'` or pausing on `'stasis'`/`'frozen'`.
- `core_mechanics/effect_ids.test.ts:12,48-89`: hardcodes `COMBAT_EFFECT_IDS` (27), `28 / 18 / 3`, and `20 / 18 / 3` — updates to `39 / 7 / 3` and `31 / 7 / 3`.
- Test fixture files constructing `CombatantSnapshot`/`CombatantRuntimeState`/`FightState`: `action_ai.test.ts`, `action_economy.test.ts`, `combat_context.test.ts`, `effects.test.ts`, `vital_wounds.test.ts` (all 5 require new fields in Step 2).
- `builds/build_loader.test.ts:110`, `builds/creature_to_build_spec.test.ts:60-61`, `builds/starter_builds.test.ts:79`: read `.actions` via `.name` and `.sourceKind` (both on `BaseActionSpec`, so no breakage).
- `DprAttribution` fixtures: `action_ai.test.ts:168`, `combat_context.test.ts:173`, `effects.test.ts:43`. `DamageBreakdown` invariant: `combat_math.test.ts:47-60`.

---

## 6. Prior-Art / Cross-Repo Pitfalls

- `boardgame` card-compiler lessons carried via `rules_compiler_plan.md`: keep `CombatHookEffect` strictly serializable (zero closures in `FightState`), keep internal module graphs strictly acyclic (no `effects.ts` ↔ `hook_dispatch.ts` re-export cycle; `executeReactiveAttack` returns `defeatedIds` instead of importing `handleCreatureDeath`), and enforce pure module boundaries via ESLint (`PURE_COMBAT_MODULES`).

---

## 7. Key Trade-Offs, Rejected Alternatives & Multi-Part Headroom

- **Decisions (confirmed via user quizzes):**
  - **Promote 11 pending effects (plus `enraged`)** over all 18 (keeps spatial/social effects `fling`, `push`, `difficult terrain`, `charmed` out of non-grid `5b`).
  - **`deafened` restricted to `spell`/`cantrip` (`hasVerbalComponent !== false`) + `Auditory` immunity** over penalizing all `action.isMagical` (`Reference.tex:199-201`).
  - **`dying` stays strictly a Vital Wound** (`Combat.tex:165`; ordinary HP healing never clears `isDying`, `defeated`, or `isDead`).
  - **`kind: 'attack'` directly on `AttackActionSpec`** over wrapper `{ kind, spec }` or separate `utilityActions[]`.
  - **Abstract `ActiveZone[]` on `FightState`** over minimal HP-shield/DoT-only or deferring to `5f`.
  - **Sparse `WeaponMaterialEntry[]`** over changing `weapons: string[]` or `Record<string, ...>`.
  - **Split `CreaturePassiveMod` (pre-recalc) / `SnapshotPassiveMod` (post-snapshot) in `src/builds/`** over editing `creature.ts` or post-recalc-only patching.
  - **Extract `hook_dispatch.ts`, `zones.ts`, `delayed_effects.ts`, `healing.ts`** over appending inline to >700L monoliths.
- **Multi-Part LOC Headroom & Cross-Doc Sync:**
  - `effects.ts`: 774L → ~720L (extracting `dispatchHooks` offsets the 11 new effect cases).
  - `combat_turn.ts`: 843L → ~910L (delegates queue/zone/healing logic to new pure modules).
  - `action_economy.ts`: 980L → ~990L (minimal `defeatedIds` return only; `cannotDualStrike` lives in `action_ai.ts`).
  - `action_ai.ts`: 737L → ~805L (adds `self_buff`/`zone`/`heal` scoring + `cannotDualStrike`).
  - Parent doc sync: update Stage `5b` status row in `Rise/.agent/planning/rules_compiler_plan.md` at plan exit.

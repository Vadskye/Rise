# Stage 5b: Engine Hook Extensions

> **Companion Reference Ledger:** [rules_compiler_engine_hooks_reference.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_engine_hooks_reference.md) (permanent standalone ADR/evidence ledger; omit from execution worker prompts unless debugging a contract).
> **Parent Roadmap:** Stage `5b` of [rules_compiler_plan.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_plan.md).

---

## §0 Baseline, Session Protocol & Execution Plan

- **Verified `HEAD` (Rise):** `466a59226` (working tree: clean).
- **Verified baseline gate:** `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` (in `typescript/`):
  - `eol`: PASS (`416` checked files use LF)
  - `feats-lock`: PASS (`89` feats, `428` features, `32` embedded abilities, `sha256=f68c42d9a830`)
  - `typecheck`: PASS (`0` errors on `tsconfig.json` & `tsconfig.test.json`)
  - `lint`: PASS (`0` errors, `0` warnings)
- **Live `audit:rules -- --min-count 3` Stage `5b` targets:** `MISSING_HOOK_ZONE_BARRIER` (`101`), `MISSING_HOOK_RETALIATION` (`80`), `MISSING_HOOK_HEAL_WOUND` (`49`), `MISSING_HOOK_DELAYED_DMG` (`8`), `MISSING_HOOK_EXTRA_ACTION` (`7`); `11` pending effects promoted (plus `enraged` already in `ENGINE_EFFECT_IDS`).
- **Pre-existing dirty/failing tests:** None observed on baseline gate.
- **Session rules:**
  - Re-verify `git status --short` and baseline gate before Wave 1.
  - Never read or rewrite `creature.ts` or `sheet_worker.ts` whole; use `rg -n` + bounded slices.
  - Omit `rules_compiler_engine_hooks_reference.md` from execution worker prompts by default.
  - Workers in `parallel` waves run targeted tests + Prettier on touched files only; Coordinator runs typecheck/lint post-wave and full `npm.cmd run verify` at exit.
  - Stop and report if `HEAD`, a `§2` contract, or a test assertion diverges unexpectedly.
  - Do not start Stage `5c` inside this session. Flip checkboxes with `npm.cmd run plan:check`.

### Execution Plan (`Coordinator` vs. `Worker`)

Follow the **Mode** column strictly when invoked with `"Implement rules_compiler_engine_hooks.md"`:

- **`subagent` / `parallel`:** This session is the **Coordinator** — dispatch each step via `invoke_subagent` with only its checklist, referenced `§2` contract section(s), and Worker Gate. Wait for the wave, run the Wave Gate, then start the next wave. Workers return `<= 15` lines and never start Step `N+1`.

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1 | `subagent` | — | — | `inherit` | targeted tests + `typecheck,lint` |
| 2 | Step 2 | `subagent` | Wave 1 | — | `inherit` | targeted tests + `typecheck,lint` |
| 3 | Step 3, Step 4 | `parallel` | Wave 2 | Yes (Step 3 edits `hook_dispatch.ts`/`effects.ts`/`effects.test.ts`/`combat_turn.ts`/`action_economy.ts`; Step 4 creates `zones.ts`/`delayed_effects.ts`/`healing.ts` + tests and exports `updateStaminaPenalty` from `vital_wounds.ts`; `applyEffect` signature frozen; Coordinator updates `eslint.config.mjs` post-wave) | `inherit` | workers: targeted tests; parent: `eslint.config.mjs` + `typecheck,lint` |
| 4 | Step 5 | `subagent` | Wave 3 | — | `inherit` | targeted tests + `typecheck,lint` |
| 5 | Step 6, Step 7 | `parallel` | Wave 4 | Yes (`src/combat/` vs. `src/builds/`) | `inherit` | workers: targeted tests; parent: full `npm.cmd run verify` + negative `rg` gates + perf sanity |

*(Wave 3 note: `eslint.config.mjs` is owned exclusively by the Coordinator post-wave, and `applyEffect`'s signature in `effects.ts` is frozen across Wave 3 so `delayed_effects.ts` and Step 3 stay strictly compatible.)*

---

## §1 Goal, Non-Goals & High-Level Design

### Goal

Extend Rise's pure combat engine across 3 vertical slices (`5b.1` core types/effects/action union, `5b.2` queues/zones/retaliation/healing/extra actions, `5b.3` attribution/material spec/static pre-snapshot pass) so Stages `5c`–`5g` can lower compiled abilities onto immutable, closure-free `CombatantSnapshot` and `FightState` primitives with zero silent drops. *(Explicit exception to `rules_compiler_plan.md`'s 6-step soft cap: 7 steps across 5 waves keep Waves 3 and 5 cleanly parallel and acyclic.)*

### Measurable Acceptance Criteria

1. `combat_types.ts` derives `EffectId` directly from `EngineEffectId` (`effect_ids.ts`), ending drift; `ENGINE_EFFECT_IDS` / `PENDING_COMBAT_EFFECTS` / `EXCLUDED_NON_COMBAT_EFFECTS` stand at `39 / 7 / 3` (`49` total) and `BASE_APPLIED_EFFECTS` (`41`) splits `31 / 7 / 3`.
2. `CombatantSnapshot.actions` uses discriminated `CombatActionSpec` (`attack | self_buff | zone | heal`); effect-only abilities no longer require dummy attack fields.
3. Dead hook variants (`onTurnStart`, `onTurnEnd`, `onTriggered`) plus defensive/lifecycle triggers (`onAttacked`, `onBeingHit`, `onMissAgainstSelf`, `onHeal`, `onShortRest`) and combatant-level `snapshot.hooks` dispatch cleanly; retaliation invokes `executeReactiveAttack` with non-chaining guard and lethal `handleCreatureDeath`.
4. Pure modules `hook_dispatch.ts`, `zones.ts`, `delayed_effects.ts`, and `healing.ts` are listed in `PURE_COMBAT_MODULES` (`eslint.config.mjs`) with an acyclic import graph (no `effects.ts` ↔ `hook_dispatch.ts` cycle) and cover all 5 `audit:rules` hook gaps (`ZONE_BARRIER`, `RETALIATION`, `HEAL_WOUND`, `DELAYED_DMG`, `EXTRA_ACTION`).
5. `DamageBreakdown` and `DprAttribution` include `materialBonus` and `augmentBonus` satisfying exact additive equality across Hit, Crit, Miss (`halfOnMiss`), fractional multipliers, and min-1 lifts.
6. `BuildEquipment.specialMaterials` uses sparse `WeaponMaterialEntry[]` (`weaponIndex`, `material`, `dragonType?`); `build_loader.ts` invokes `applyStaticPassivesToCreature()` before `sheet.triggerRecalculation()` and `applySnapshotPassives()` post-snapshot without modifying `creature.ts`.
7. All existing starter build parity checks remain at `0` diffs; full `npm.cmd run verify` passes with zero regressions.

### Non-Goals

- Implementing compiler front-ends or compiling `8` starter builds / `15` materials / `302` maneuvers / `978` spells (Stages `5c`–`5g`).
- Spatial/social pending effects (`charmed`, `difficult terrain`, `fling`, `push`) and unused IDs (`dread`, `immobilized`, `weakened`) — remain in `PENDING_COMBAT_EFFECTS`.
- Changing `creature.ts`, `sheet_worker.ts`, or Roll20 HTML export schema.
- Removing legacy `*Modifiers()`, `parse_attack_effect.ts`, or `parse_archetype_active_ability.ts` (Stage `5h`).
- Populating `WeaponSnapshot.material`/`dragonType` vulnerability checks or `AttackActionSpec.damageTags` (deferred to `5d` when materials compile).

### Risks & Reversibility

- `CombatActionSpec` cutover (Step 2) changes core snapshot/runtime/state types across `14` files (7 runtime + 7 test) — atomic single-step edit keeps every step typechecking.
- `specialMaterials` type replacement has `0` runtime callers today (`build_spec_types.ts:44` only); safe replacement.
- `materialBonus` / `augmentBonus` default to `0` everywhere in `5b`; no behavior change to existing sims until `5c`/`5d` populate them.

---

## §2 Concrete Contracts

### §2.1 Effect Partition, `EffectId` & Promoted Semantics

- Promote these 11 strings from `PENDING_COMBAT_EFFECTS` to `ENGINE_EFFECT_IDS` in `typescript/src/core_mechanics/effect_ids.ts`:
  `'blinded'`, `'cannot act'`, `'deafened'`, `'failure chance'`, `'frozen'`, `'invisible'`, `'poisoned'`, `'resistant'`, `'shaken'`, `'stasis'`, `'vulnerable'`.
- Remaining `PENDING_COMBAT_EFFECTS` (7): `'charmed'`, `'difficult terrain'`, `'dread'`, `'fling'`, `'immobilized'`, `'push'`, `'weakened'`.
- `combat_types.ts`: replace hardcoded 27-entry union with `export type EffectId = EngineEffectId;`. Keep `effect_ids.test.ts` validating `spell_profile.ts`'s `BASE_APPLIED_EFFECTS` (`31 / 7 / 3`, `0` unknown) — **do not** add an unused import to `spell_profile.ts`.
- `ActiveEffect` adds optional `targetTag?: string` (for tag-scoped `resistant`/`vulnerable` effects).
- `effects.ts` exports `DOT_EFFECT_IDS` (widened with `'poisoned'`), `getCombatantOrThrow`, `getSnapshotOrThrow`, and `combineDicePools` (single source shared with `hook_dispatch.ts` and `combat_turn.ts`). `DotEvent` widens `effectId` to `'bleed' | 'burn' | 'corrode' | 'poisoned'` and adds `sourceId: string` (eliminating lockstep `dotSources[i]` indexing in `combat_turn.ts`).
- Promoted effect semantics (`effects.ts` / `combat_context.ts` / `combat_turn.ts`):
  - `blinded`: `0.5` targeted miss chance when `action.areaRank === null` (`Reference.tex:140-144`).
  - `invisible` (on target): `0.5` targeted miss chance when `action.areaRank === null` (`Reference.tex:494`).
  - `deafened`: `0.2` `failureChance` when `(action.sourceKind === 'spell' || action.sourceKind === 'cantrip') && action.hasVerbalComponent !== false`, **plus** grants `Auditory` tag immunity to the deafened target (`Reference.tex:199-201`).
  - `failure chance`: `effect.magnitude ?? 0.2` (`Glossary.tex:312`, highest-only). Roll `failureChance` **before** miss chance and attack roll; on failure, suppress **all** effects (`halfOnMiss`, `impactMissThreshold`, `onMiss`, and defender hooks).
  - `resistant` / `vulnerable`: tag-scoped (via `effect.targetTag`) or global; `vulnerable` overrides `resistant`; `immune` overrides both (`Reference.tex:313,354-355`).
  - `stasis`: blocks actions, grants damage/effect immunity (also blocks new incoming effects in `applyEffect`), and pauses `durationRemaining` expiry of **other** effects on the target while **still decrementing `stasis` itself** (`Reference.tex:329-330`).
  - `frozen`: blocks actions, grants damage/effect immunity (blocks new incoming effects in `applyEffect`), and pauses `durationRemaining` expiry of **other** effects while **still decrementing `frozen` itself** (`chronomancy.ts:172-174`).
  - `cannot act`: blocks turn actions (`blocksActions = true` derived in `DerivedEffectModifiers`).
  - `enraged`: sets `mustAttack = true` (`Reference.tex:213`) — suppresses non-attack **`standard`** actions when an attack action exists (`minor`/`move` actions remain allowed).
  - `poisoned`: uses `duration: 'poison'`; ticks `dotDice` when present, otherwise flat `magnitude ?? 0` at end of turn.
  - `shaken`: explicit documented no-op (`enchantment.ts:251` `"shaken awake"` false positive — no invented penalty).
- `DerivedAttackContext` adds `missChance: number` (`0..1`, max-wins across `dazzled`, `blinded`, and target `invisible` — `combat_turn.ts` rolls against `missChance`; `dazzledMissChance` stays as the dazzled-only component so `action_ai.ts:373` stays untouched until Step 5 wires full `missChance` + `failureChance`), `failureChance: number` (`0..1`, max-wins across `deafened` and `failure chance`), and `isTargetImmuneByEffect: boolean` (`stasis`/`frozen`).
- `tickStartOfTurnEffects` clears effects where `effect.effectId === 'exposed' || effect.clearsOnNextAttack === true`.
- `tickEndOfTurnEffects` handles `'fixed'` and `'poison'` expirations, pausing **other** effects (never `stasis`/`frozen` themselves) on combatants carrying `'stasis'` or `'frozen'`; `handleEndOfTurn` (`combat_turn.ts:814-832`) gates source-linked expiry on `(effect.duration === 'fixed' || effect.duration === 'poison')` and applies the exact same `'stasis'`/`'frozen'` pause.

### §2.2 Discriminated `CombatActionSpec`, Hooks, Zones & Delayed Effects

```ts
export type DamageSourceBucket =
  | 'extraFlat'
  | 'feat'
  | 'archetype'
  | 'material'
  | 'augment'
  | 'buff'
  | 'misc';

export type CombatHookKind =
  | 'onAttackRoll'
  | 'onHit'
  | 'onCrit'
  | 'onMiss'
  | 'onInjury'
  | 'onTurnStart'
  | 'onTurnEnd'
  | 'onDamageTaken'
  | 'onTriggered'
  | 'onAttacked'
  | 'onBeingHit'
  | 'onMissAgainstSelf'
  | 'onHeal'
  | 'onShortRest';

export interface CombatHookEntry {
  trigger: CombatHookKind;
  effect: CombatHookEffect;
}

export type ZoneKind = 'hazard' | 'barrier' | 'aura';
export type ZoneTargetScope = 'engaged_enemies' | 'all_enemies' | 'all_allies' | 'range_band';

export interface ActiveZone {
  zoneId: string;
  name: string;
  sourceId: string;
  teamName: string;
  kind: ZoneKind;
  targetScope: ZoneTargetScope;
  rangeBand?: RangeBand;
  durationRemaining?: number; // undefined = permanent until source defeat / destruction
  sustainedOrAttuned: boolean;
  hp?: number; // Set for destructible barriers
  maxHp?: number;
  dotDice?: DicePool;
  dotFlat?: number;
  effectsToApply?: readonly {
    effectId: EffectId;
    duration: ActiveEffectDuration;
    magnitude?: number;
  }[];
  hooks: readonly CombatHookEntry[];
}

export interface DelayedDamageEntry {
  entryId: string;
  sourceId: string;
  sourceTeamName: string;
  targetId: string;
  turnsRemaining: number;
  tickOn: 'source_turn_end' | 'target_turn_end';
  dice?: DicePool;
  flat?: number;
  isSubdual?: boolean;
  sourceBucket: DamageSourceBucket;
  effectsToApply?: readonly {
    effectId: EffectId;
    duration: ActiveEffectDuration;
    magnitude?: number;
  }[];
}

export type CombatHookEffect =
  | {
      kind: 'apply_effect';
      effectId: EffectId;
      duration: ActiveEffectDuration;
      value?: number;
      targetTag?: string;
      injuredOnly?: boolean;
      self?: boolean;
    }
  | { kind: 'extra_damage'; dice?: DicePool; flat?: number; source: Exclude<DamageSourceBucket, 'extraFlat'> }
  | { kind: 'expand_explosion'; minDie: number; scope: 'first' | 'bonus' | 'both' }
  | { kind: 'crit_accuracy'; bonus: number; sourceKey: string }
  | { kind: 'repeat_attack'; accuracyPenalty?: number }
  | {
      kind: 'dot';
      effectId: 'bleed' | 'burn' | 'corrode' | 'poisoned';
      dice?: DicePool;
      flat?: number;
      doubleOnCrit: boolean;
      duration?: ActiveEffectDuration;
    }
  | { kind: 'modify_stamina'; delta: number; isCost: boolean }
  | {
      kind: 'delayed_damage';
      turns: number;
      tickOn: 'source_turn_end' | 'target_turn_end';
      dice?: DicePool;
      flat?: number;
      isSubdual?: boolean;
      sourceBucket: DamageSourceBucket;
    }
  | { kind: 'spawn_zone'; zone: Omit<ActiveZone, 'zoneId' | 'sourceId' | 'teamName'> }
  | { kind: 'heal'; dice?: DicePool; flat?: number; self?: boolean }
  | { kind: 'remove_vital_wound'; count: number; self?: boolean }
  | { kind: 'grant_action'; slot: 'standard' | 'move' | 'minor' | 'bonus_attack'; count: number }
  | { kind: 'modify_speed'; delta: number; duration: ActiveEffectDuration; turns?: number }
  | {
      kind: 'retaliate';
      damageDice?: DicePool;
      damageFlat?: number;
      isMagical?: boolean;
      defenses?: RiseDefense[];
    };

export interface BaseActionSpec {
  name: string;
  usageTime: ActiveAbilityUsageTime;
  cooldown: number;
  staminaCost: number;
  isMagical: boolean;
  tags: RiseAbilityDefinitionTag[];
  rank: ActiveAbilityRank;
  durationType?: ActiveAbilityDurationType;
  hooks: CombatHookEntry[];
  sourceKind: 'weapon' | 'maneuver' | 'spell' | 'cantrip' | 'default' | 'elite_default';
}

export interface AttackActionSpec extends BaseActionSpec {
  readonly kind: 'attack';
  isBrawling: boolean;
  isStrike: boolean;
  isRanged: boolean;
  isProjectile: boolean;
  isReactive?: boolean;
  cannotDualStrike?: boolean;
  hasVerbalComponent?: boolean; // Defaults true for spell/cantrip when undefined
  useHigherPower?: boolean;
  defenses: RiseDefense[];
  areaRank: number | null;
  weaponAccuracy: number;
  scalingAccuracyBonus: number;
  accuracyModifier: number;
  critAccuracyBonus: number;
  damageDice: DicePool;
  weaponMultiplier: number;
  globalMultiplier: number;
  powerMultiplier: number;
  extraDamageDice: DicePool;
  extraDamageFlat: number;
  isIndirectDamage: boolean;
  isSubdual: boolean;
  halfOnMiss: boolean;
  impactMissThreshold: 0 | 5 | 8;
  sweepingCount: number;
  debuffsToApply: ParsedDebuff[];
}

export interface SelfBuffActionSpec extends BaseActionSpec {
  readonly kind: 'self_buff';
  effectsToApply: readonly {
    effectId: EffectId;
    duration: ActiveEffectDuration;
    durationRemaining?: number;
    magnitude?: number;
    targetTag?: string;
  }[];
  speedBonus?: number;
  grantedActions?: readonly ('standard' | 'move' | 'minor' | 'bonus_attack')[];
}

export interface ZoneActionSpec extends BaseActionSpec {
  readonly kind: 'zone';
  zone: Omit<ActiveZone, 'zoneId' | 'sourceId' | 'teamName'>;
}

export interface HealActionSpec extends BaseActionSpec {
  readonly kind: 'heal';
  dice?: DicePool;
  flat?: number;
  removeVitalWounds?: number;
  targetScope: 'self' | 'ally';
}

export type CombatActionSpec = AttackActionSpec | SelfBuffActionSpec | ZoneActionSpec | HealActionSpec;

export function isAttackAction(action: CombatActionSpec): action is AttackActionSpec {
  return action.kind === 'attack';
}
```

- `CombatantSnapshot`: `readonly actions: readonly CombatActionSpec[];` and `readonly hooks: readonly CombatHookEntry[];`.
- `CombatantRuntimeState`: add `bonusAttacksRemaining: number; speedDelta: number;`.
- `FightState`: add `zones: ActiveZone[]; delayedEffects: DelayedDamageEntry[]; nextZoneId: number;`.
- Barrier absorption rule: incoming attack damage against a team protected by an enemy-facing barrier with `hp > 0` deducts `min(barrier.hp, damage)`; if barrier reaches `0`, it is removed and excess damage continues to the target (or next barrier).

### §2.3 Attribution, Special Materials Spec & Static Passives

- `DamageBreakdown` (`dice.ts`) and `DprAttribution` (`combat_types.ts`): add `materialBonus: number;` and `augmentBonus: number;`. Additive invariant:
  `baseDamage + power + extraDice + extraFlat + damagePenalties + critBonus + featBonus + archetypeBonus + materialBonus + augmentBonus + buffDebuffDelta + halfOnMiss === finalDamage`.
- `BuildEquipment` (`build_spec_types.ts`): replace `specialMaterials?: Record<string, string>` with:

```ts
export interface WeaponMaterialEntry {
  weaponIndex: number; // 0-based index into equipment.weapons
  material: string;
  dragonType?: string; // Optional sub-choice for Dragonfang / Ancient Dragonfang
}
// specialMaterials?: WeaponMaterialEntry[];
```

- Split static passives cleanly so `creature.ts` stays untouched (`Non-Goals`):

```ts
export type CreaturePassiveMod =
  | { kind: 'attribute'; attribute: RiseAttribute; value: number; sourceKey: string }
  | {
      kind: 'derived_stat';
      stat:
        | 'hit_points_max'
        | 'injury_point'
        | 'maximum_stamina'
        | 'attunement_points'
        | 'armor_defense'
        | 'brawn'
        | 'fortitude'
        | 'reflex'
        | 'mental'
        | 'accuracy'
        | 'brawling_accuracy'
        | 'accuracy_with_strikes'
        | 'mundane_power'
        | 'magical_power'
        | 'speed'
        | 'vital_rolls'
        | 'weapon_dice_increment'
        | 'durability';
      value: number;
      sourceKey: string;
    }
  | { kind: 'tag_defense'; mode: 'immune' | 'resistant' | 'vulnerable'; tag: string };

export type SnapshotPassiveMod =
  | { kind: 'crit_accuracy'; weaponIndex?: number; bonus: number; sourceKey: string }
  | { kind: 'weapon_tag'; weaponIndex?: number; addTag?: string; removeTag?: string };
```

- `LoadBuildOptions` (`build_loader.ts`): add optional `creaturePassives?: readonly CreaturePassiveMod[]` (applied via `applyStaticPassivesToCreature(creature, ...)` immediately before `sheet.triggerRecalculation()` at `build_loader.ts:148`) and `snapshotPassives?: readonly SnapshotPassiveMod[]` (applied via pure `applySnapshotPassives(snapshot, ...)` immediately after `buildSnapshotForCreature()` at `build_loader.ts:165`).

---

## §3 Ordered Implementation Steps

### Step 1: Wire `effect_ids.ts`, Promote 11 Effects & Fix Core Expiry/DoT Bugs
- **Contracts:** `§2.1, §2.2` (additive types only; `actions` stays `AttackActionSpec[]` until Step 2)
- **Files:**
  - `typescript/src/core_mechanics/effect_ids.ts`
  - `typescript/src/core_mechanics/effect_ids.test.ts`
  - `typescript/src/combat/combat_types.ts`
  - `typescript/src/combat/effects.ts`
  - `typescript/src/combat/combat_context.ts`
  - `typescript/src/combat/combat_turn.ts`
  - `typescript/src/combat/effects.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/core_mechanics/effect_ids.test.ts src/combat/effects.test.ts src/combat/combat_context.test.ts src/combat/combat_turn.test.ts` + Prettier on touched files
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`
- [x] Promote 11 pending effect IDs in `effect_ids.ts` (`39 / 7 / 3`, total `49`); update `effect_ids.test.ts` assertions (`31 / 7 / 3` across `41` `BASE_APPLIED_EFFECTS`; zero edit to `spell_profile.ts`).
- [x] Update `combat_types.ts`: set `EffectId = EngineEffectId`, add `DamageSourceBucket`, `CombatHookKind` additions, `CombatHookEntry`, `ZoneKind`, `ZoneTargetScope`, `ActiveZone`, `DelayedDamageEntry`, new `CombatHookEffect` variants, optional `AttackActionSpec` fields (`isReactive?`, `cannotDualStrike?`, `hasVerbalComponent?`), and `ActiveEffect.targetTag?`.
- [x] In `effects.ts`: export `DOT_EFFECT_IDS` (with `'poisoned'`), `getCombatantOrThrow`, `getSnapshotOrThrow`, `combineDicePools`; widen `DotEvent` with `'poisoned'` + `sourceId: string`; implement all 11 promoted effects (explicit no-op comment for `shaken`); reject new incoming effects in `applyEffect` when target has `'stasis'` or `'frozen'`; fix `tickStartOfTurnEffects` to honor `clearsOnNextAttack`; fix `tickEndOfTurnEffects` so `'stasis'`/`'frozen'` pause *other* effects while still decrementing themselves and handle `'poison'` duration.
- [x] In `combat_turn.ts`: replace duplicate `DOT_EFFECT_IDS` (`L70`) with import from `effects.ts`, read `event.sourceId` directly in `handleEndOfTurn` (`L771-788`), reuse `combineDicePools` from `effects.ts`, and gate `handleEndOfTurn` source-linked expiry (`L814-832`) on `duration === 'fixed' || duration === 'poison'` while pausing *other* effects on `'stasis'`/`'frozen'` targets.
- [x] Wire `blinded`/`invisible` (`action.areaRank === null`, max-wins `missChance`), `deafened` (`spell`/`cantrip` + `hasVerbalComponent !== false` `failureChance: 0.2` + `Auditory` immunity), `failure chance` (max-wins), tag-scoped/global `resistant`/`vulnerable` (`vulnerable` > `resistant`, `immune` > both), and `stasis`/`frozen` immunity into `combat_context.ts`; suppress `onMiss`/half-on-miss/defender hooks on `failureChance` failure in `combat_turn.ts`.
- [x] Add unit tests in `effects.test.ts` covering `blinded`/`invisible`/`deafened` (incl. `Auditory` immunity & verbal flag)/`failure chance` max-wins, `vulnerable` > `resistant`, `stasis`/`frozen` self-expiry vs. pausing other effects + blocking incoming effects, `clearsOnNextAttack`, and `poisoned` flat/dice DoT attribution.

### Step 2: Migrate `CombatantSnapshot.actions` to Discriminated `CombatActionSpec` Union
- **Contracts:** `§2.2`
- **Files:**
  - `typescript/src/combat/combat_types.ts`
  - `typescript/src/combat/ability_adapter.ts`
  - `typescript/src/combat/combat_scenario.ts`
  - `typescript/src/combat/combat_turn.ts`
  - `typescript/src/combat/action_economy.ts`
  - `typescript/src/combat/action_ai.ts`
  - `typescript/src/combat/combat_context.ts`
  - `typescript/src/combat/action_ai.test.ts`
  - `typescript/src/combat/action_economy.test.ts`
  - `typescript/src/combat/combat_context.test.ts`
  - `typescript/src/combat/combat_debuffs.test.ts`
  - `typescript/src/combat/combat_turn.test.ts`
  - `typescript/src/combat/effects.test.ts`
  - `typescript/src/combat/vital_wounds.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/combat/action_ai.test.ts src/combat/action_economy.test.ts src/combat/combat_context.test.ts src/combat/combat_debuffs.test.ts src/combat/combat_turn.test.ts src/combat/effects.test.ts src/combat/vital_wounds.test.ts src/combat/ability_adapter.test.ts src/builds/build_loader.test.ts src/builds/starter_builds.test.ts` + Prettier
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`
- [x] Add `BaseActionSpec`, `SelfBuffActionSpec`, `ZoneActionSpec`, `HealActionSpec`, `CombatActionSpec`, `isAttackAction()`, and `readonly kind: 'attack'` on `AttackActionSpec`; switch `CombatantSnapshot.actions` to `readonly CombatActionSpec[]`, add `hooks: readonly CombatHookEntry[]` on `CombatantSnapshot`, add `zones: ActiveZone[]; delayedEffects: DelayedDamageEntry[]; nextZoneId: number;` on `FightState`, and `bonusAttacksRemaining: number; speedDelta: number;` on `CombatantRuntimeState`.
- [x] Update `ability_adapter.ts`: set `kind: 'attack'` at all 3 return sites (`L445`, `L483`, `L525`), widen `snapshotCreature` (`L301-304`) parameter to `readonly CombatActionSpec[]` and initialize `hooks: []`.
- [x] Update `combat_scenario.ts`: widen `actions` (`L60-63`) to `CombatActionSpec[]` and initialize `zones: []`, `delayedEffects: []`, `nextZoneId: 1`, `bonusAttacksRemaining: 0`, `speedDelta: 0`.
- [x] Narrow `snapshot.actions` via `isAttackAction()` in `combat_turn.ts` (`L150`, `L196`, `selectAndExecuteAction` `L237`) and `action_ai.ts` (`selectBestAction` `L720`).
- [x] Update all 7 test fixture files: add `kind: 'attack'` to `AttackActionSpec` literals (`action_ai.test.ts`, `action_economy.test.ts`, `combat_context.test.ts`, `combat_debuffs.test.ts`, `combat_turn.test.ts`) and add `hooks: []`, `bonusAttacksRemaining: 0`, `speedDelta: 0`, `zones: []`, `delayedEffects: []`, `nextZoneId: 1` to snapshot/runtime/state factories (`action_ai.test.ts`, `action_economy.test.ts`, `combat_context.test.ts`, `effects.test.ts`, `vital_wounds.test.ts`).

### Step 3: Extract `hook_dispatch.ts` & Wire Dead/Defensive Lifecycle Hooks
- **Contracts:** `§2.2`
- **Files:**
  - `typescript/src/combat/hook_dispatch.ts` [new]
  - `typescript/src/combat/effects.ts`
  - `typescript/src/combat/effects.test.ts`
  - `typescript/src/combat/combat_turn.ts`
  - `typescript/src/combat/action_economy.ts`
  - `typescript/src/combat/hook_dispatch.test.ts` [new]
- **Worker Gate:** `npx.cmd vitest run src/combat/hook_dispatch.test.ts src/combat/effects.test.ts src/combat/combat_turn.test.ts src/combat/action_economy.test.ts` + Prettier
- **Wave / Final Gate:** Coordinator adds `'src/combat/hook_dispatch.ts'` (+ Step 4 modules) to `PURE_COMBAT_MODULES` in `typescript/eslint.config.mjs`, then runs `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`
- [x] Move `dispatchHooks` from `effects.ts` (`L645-774`) into pure `hook_dispatch.ts` importing `applyEffect`, `getCombatantOrThrow`, `getSnapshotOrThrow`, and `combineDicePools` from `effects.ts` (**no** re-export from `effects.ts`, keeping the graph strictly acyclic). Update the 2 existing callers (`combat_turn.ts:45`, `effects.test.ts:18`) directly to `@src/combat/hook_dispatch`.
- [x] Extend `dispatchHooks` for `material`/`augment` in `extraDamageBySource`, `'poisoned'` + flat `dot` payloads, and return typed arrays for `delayedDamages`, `spawnZones`, `heals`, `vitalWoundRemovals`, `grantedActions`, `speedChanges`, and `retaliations`.
- [x] Wire `onTurnStart` (after `tickStartOfTurnEffects`) and `onTurnEnd` (before DoT tick expiry) in `combat_turn.ts`. Widen `hasHooks` (`L289`) to include `attackerSnapshot.hooks` and dispatch defender triggers (`onAttacked`, `onBeingHit`, `onMissAgainstSelf`, `onTriggered`) against `targetSnapshot.hooks`.
- [x] Update `executeReactiveAttack` in `action_economy.ts` to return `defeatedIds: string[]` (keeping `action_economy.ts` acyclic) while preserving its non-chaining guard (`activeReactiveDepth > 0` / `depth !== 1`); in `combat_turn.ts`, call `executeReactiveAttack` for `retaliate` payloads and call `handleCreatureDeath` for each returned ID.
- [x] Add `hook_dispatch.test.ts` covering `onTurnStart`/`onTurnEnd`, combatant-level hooks, defender retaliation, non-chaining mutual retaliate, and lethal retaliation triggering `handleCreatureDeath`.

### Step 4: Add Pure `zones.ts`, `delayed_effects.ts` & `healing.ts` Modules
- **Contracts:** `§2.2`
- **Files:**
  - `typescript/src/combat/vital_wounds.ts`
  - `typescript/src/combat/zones.ts` [new]
  - `typescript/src/combat/delayed_effects.ts` [new]
  - `typescript/src/combat/healing.ts` [new]
  - `typescript/src/combat/zones.test.ts` [new]
  - `typescript/src/combat/delayed_effects.test.ts` [new]
  - `typescript/src/combat/healing.test.ts` [new]
- **Worker Gate:** `npx.cmd vitest run src/combat/zones.test.ts src/combat/delayed_effects.test.ts src/combat/healing.test.ts src/combat/vital_wounds.test.ts` + Prettier
- **Wave / Final Gate:** Coordinator adds `'src/combat/zones.ts'`, `'src/combat/delayed_effects.ts'`, `'src/combat/healing.ts'` to `PURE_COMBAT_MODULES` in `typescript/eslint.config.mjs`, then runs `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`
- [x] Export existing private `updateStaminaPenalty` from `vital_wounds.ts` (`L62`).
- [x] Implement `zones.ts`: `spawnZone`, `resolveZoneTargets` (`engaged_enemies | all_enemies | all_allies | range_band`), `absorbDamageWithBarriers` (overflow continues across barriers to target when HP hits `0`), `tickZones`, and `clearSourceZones` (clears only `sustainedOrAttuned === true` zones on source defeat).
- [x] Implement `delayed_effects.ts`: `queueDelayedDamage`, `tickDelayedEffects` (`'source_turn_end'` / `'target_turn_end'`, safely dropping entries for `defeated` targets), and `clearDelayedEffectsForTarget`.
- [x] Implement `healing.ts`: `applyHealing(combatant, snapshot, amount)` (caps at `maxHp`, raises negative HP without clearing `isDying`, `defeated`, or `isDead`, returns `healedAmount` for `onHeal` hook dispatch) and `removeVitalWounds(combatant, snapshot, count, indices?)` (safe no-op on empty `wounds[]`; default LIFO when `indices` omitted; removing `'max_stamina_minus_2'` restores `effectiveMax` by `+2` capped at `snapshot.maxStamina` without altering `current`, then calls `updateStaminaPenalty`).
- [x] Write unit tests covering multi-barrier overflow, sustained vs. fixed-duration zone cleanup on source death, delayed-damage cleanup on dead target, `applyHealing` leaving `isDying`/`isDead` intact, and Vital Wound LIFO/index removal edge cases.

### Step 5: Wire Queues, Zones, Healing, Extra Actions, `cannotDualStrike` & AI EV Scoring
- **Contracts:** `§2.2`
- **Files:**
  - `typescript/src/combat/hook_dispatch.ts`
  - `typescript/src/combat/combat_turn.ts`
  - `typescript/src/combat/combat_context.ts`
  - `typescript/src/combat/action_ai.ts`
  - `typescript/src/combat/action_ai.test.ts`
  - `typescript/src/combat/combat_turn.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/combat/combat_turn.test.ts src/combat/action_ai.test.ts src/combat/hook_dispatch.test.ts src/combat/zones.test.ts src/combat/delayed_effects.test.ts src/combat/healing.test.ts` + Prettier
- **Wave / Final Gate:** `npm.cmd run verify -- --gates typecheck,lint`
- **Model:** `inherit`
- [x] Tick `delayedEffects` (`target_turn_end`/`source_turn_end`) and `zones` in `combat_turn.ts`; run `clearSourceZones` and `clearDelayedEffectsForTarget` inside `handleCreatureDeath`; run `absorbDamageWithBarriers` before `applyDamageAndEffects`.
- [x] Execute non-attack `CombatActionSpec` branches (`self_buff`, `zone`, `heal`) in `executeAttackerAction`/`selectAndExecuteAction`, honor `blocksActions` (`stasis`/`frozen`/`cannot act`), scope `enraged` `mustAttack` to `standard` actions only, and consume `grant_action` / `bonusAttacksRemaining` + `modify_speed`.
- [x] Dispatch `onHeal` when `applyHealing` restores `> 0` HP and export a pure `triggerShortRestHooks(state, combatantId)` helper for future multi-encounter tests.
- [x] Enforce `cannotDualStrike` in `action_ai.ts` (`buildDualStrikeAction` `L436` / `canTryDual` `L644`), switch `action_ai.ts:373` to read `ctx.missChance` + `ctx.failureChance`, and extend `action_ai.ts` to score `self_buff` (skip when already active; honor `simHints.prebuffAbilityNames`), `zone`, and `heal` (higher EV when injured or holding vital wounds) alongside `AttackActionSpec`.
- [x] Add integration tests in `combat_turn.test.ts` and `action_ai.test.ts` for delayed fireball hitting on turn 2 vs. dropping on target death, `cannotDualStrike` blocking Dual Strike, `self_buff` prebuff selection, `enraged` forcing standard attack while allowing minor buff, and `heal` action execution.

### Step 6: Add `materialBonus` & `augmentBonus` Damage/DPR Attribution
- **Contracts:** `§2.3`
- **Files:**
  - `typescript/src/combat/dice.ts`
  - `typescript/src/combat/combat_math.ts`
  - `typescript/src/combat/combat_types.ts`
  - `typescript/src/combat/combat_scenario.ts`
  - `typescript/src/combat/combat_turn.ts`
  - `typescript/src/combat/combat_math.test.ts`
  - `typescript/src/combat/action_ai.test.ts`
  - `typescript/src/combat/combat_context.test.ts`
  - `typescript/src/combat/effects.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/combat/combat_math.test.ts src/combat/combat_scenario.test.ts src/combat/combat_turn.test.ts src/combat/action_ai.test.ts src/combat/combat_context.test.ts src/combat/effects.test.ts` + Prettier
- **Wave / Final Gate:** Coordinator runs full `npm.cmd run verify` + negative `rg` gates + perf sanity check (after Step 7 completes)
- **Model:** `inherit`
- [x] Add `materialBonus: number` and `augmentBonus: number` to `DamageBreakdown` (`dice.ts`), optional `materialBonus?: number; augmentBonus?: number;` to `DamageBreakdownInput` (plus `emptyBreakdown`/hit/crit/miss/fractional-global paths in `combat_math.ts`, matching `archetypeBonus?: number` so `action_economy.ts:885,915` need no edits), `DprAttribution` (`combat_types.ts`), `emptyDprAttribution`/`addDprAttribution`/`scaleDprAttribution` (`combat_scenario.ts`), and `recordDpr` + hook forwarding (`combat_turn.ts`).
- [x] Update `assertAdditiveInvariant` in `combat_math.test.ts` and the 3 `DprAttribution` test fixtures (`action_ai.test.ts:168`, `combat_context.test.ts:173`, `effects.test.ts:43`), plus add tests verifying exact additive sum with non-zero `materialBonus` and `augmentBonus` under crit, `0.5×` global multiplier, `halfOnMiss`, and **min-1 floor lift**.

### Step 7: Replace `specialMaterials` Spec & Add Pre-/Post-Snapshot Passive Passes
- **Contracts:** `§2.3`
- **Files:**
  - `typescript/src/builds/build_spec_types.ts`
  - `typescript/src/builds/static_passives.ts` [new]
  - `typescript/src/builds/build_validator.ts`
  - `typescript/src/builds/build_loader.ts`
  - `typescript/src/builds/static_passives.test.ts` [new]
  - `typescript/src/builds/build_validator.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/builds/static_passives.test.ts src/builds/build_validator.test.ts src/builds/build_loader.test.ts src/builds/starter_builds.test.ts` + Prettier
- **Wave / Final Gate:** Coordinator runs full `npm.cmd run verify`, negative `rg` gates (`rg -n "specialMaterials\?: Record<string, string>" typescript/src/` → `0` matches; `rg -n "const DOT_EFFECT_IDS" typescript/src/combat/combat_turn.ts` → `0` matches), and fast single-seed simulation timing sanity check (`combat_scenario.test.ts`). Sync Stage `5b` status to Done in `rules_compiler_plan.md` and `rules_compiler_engine_hooks_reference.md`.
- **Model:** `inherit`
- [x] Replace `specialMaterials?: Record<string, string>` with `WeaponMaterialEntry[]` and add `CreaturePassiveMod` / `SnapshotPassiveMod` in `build_spec_types.ts`.
- [x] Validate `equipment.specialMaterials` in `build_validator.ts` (array; integer `0 <= weaponIndex < weapons.length`; no duplicate `weaponIndex`; non-empty `material`; optional non-empty `dragonType`).
- [x] Create `src/builds/static_passives.ts` with `applyStaticPassivesToCreature(creature, mods)` (for `attribute | derived_stat | tag_defense`, invoked immediately before `sheet.triggerRecalculation()` at `build_loader.ts:148`) and pure `applySnapshotPassives(snapshot, mods)` (for `crit_accuracy | weapon_tag`, invoked immediately after `buildSnapshotForCreature()` at `build_loader.ts:165` — zero `creature.ts` changes).
- [x] Add `static_passives.test.ts` and `build_validator.test.ts` cases covering dual-wielded identical weapons with distinct materials, duplicate/out-of-bounds/empty `weaponIndex`/`material` rejection, `Dragonfang` `dragonType` preservation, pre-snapshot `attunement_points` reflecting a `CreaturePassiveMod`, and post-snapshot `crit_accuracy`/`weapon_tag` updates.

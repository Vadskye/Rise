# Phase 2: Combat Engine Foundations (Non-Grid Tactical Engine)

> **Parent Roadmap:** [combat_simulator_roadmap.md](file:///c:/kevin/github/Rise/.agent/planning/combat_simulator_roadmap.md) (§2.3, §3 Phase 2).
> **Scope:** Replace the simplified, mutating `combat_turn.ts` loop with a pure, immutable, seeded non-grid tactical engine modeling Rise's canonical combat math, Vital Wounds, Stamina, buffs/debuffs, Reactive Attacks, Dual/Split Strikes, and per-target EV action scoring.

---

## §0 Baseline & Session Protocol

- **Verified `HEAD`:** `76cba3ad8` (`76cba3ad8d1e7a971826e7d2dcbc6290d24a5633`).
- **Pre-existing dirty state:** Clean (`git status --short` returned empty).
- **Concurrent-edit note:** `typescript/src/scripts/verify.ts` was not run while drafting this plan (concurrent edit outside scope). Prior roadmap baseline (`9e19b3a65`) recorded clean `tsc --noEmit` and Phase 1 complete. At execution session start, run:
  ```powershell
  cd typescript; npm.cmd run verify -- --gates stale-js,typecheck,test-isolation
  ```
- **Test runner:** Vitest (`npm.cmd run test` → `vitest run --reporter=minimal`; single file: `npx.cmd vitest run src/<path>.test.ts`).
- **Stop-and-flag rules:** Pause and report if `HEAD` diverges from `76cba3ad8` in `typescript/src/combat/`, if any `§2` contract conflicts with imported Rise types, or if the 200-fight perf check exceeds budget by `> 5×`.
- **Token-hygiene handoff rules:** Batch parallel reads/edits; NEVER read `creature.ts` (1,860L) or `sheet_worker.ts` (3,436L) whole (use `rg -n` + slices); use `npm.cmd run plan:check -- <plan-file> <match-substring>` to toggle checkboxes; do not start Phase 3/4/5 inside Phase 2 sessions.
- **2-Session Split:** **Phase 2a** (Waves 1–3: dice, core combat math, immutable state, Vital Wounds) → **Phase 2b** (Waves 4–5: buffs/debuffs/DoTs, action economy, Stamina, Attune/Sustain, Reactive Attacks, per-target EV AI).

### Execution Plan (`Coordinator` vs. `Worker`)

Follow the **Mode** column strictly when invoked with `"Implement combat_engine_foundations.md"`:
- **`inline`:** Execute directly in this session; run the listed gate before advancing.
- **`subagent` / `parallel`:** Coordinator dispatches each step via `invoke_subagent` with only its checklist, referenced `§2` section(s), and Worker Gate. Wait for the wave, run the Wave Gate, then start the next wave. Workers return `<= 15` lines and never start Step `N+1`.

| Wave | Session | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | 2a | Step 1 | `inline` | — | — | `inherit` | `dice.test.ts` |
| 2 | 2a | Step 2 | `subagent` | Wave 1 | — | `inherit` | `combat_math.test.ts` + typecheck |
| 3 | 2a | Step 3 | `subagent` | Wave 2 | — | `inherit` | `vital_wounds` + combat tests + negative `rg` + 200-fight perf |
| 4 | 2b | Step 4, Step 5 | `parallel` | Wave 3 | Yes (0 overlap) | `inherit` | workers: targeted tests; parent: wave gate |
| 5 | 2b | Step 6 | `subagent` | Wave 4 | — | `inherit` | targeted + full `verify` + 200-fight perf + caller smoke |

---

## §1 Goal, Non-Goals & High-Level Design

### Goal & Acceptance Criteria
1. **Zero mutation during combat:** `CombatScenario.simulate()` never calls `Creature.setProperties()`, `setCurrentCharacterSheet()`, or writes to `member.simulatorAttacks`.
2. **Seeded determinism:** Identical `seed` produces byte-identical `CombatSimulationResult` and `DprAttribution` across runs.
3. **Canonical Rise math:** Exact compliance with `Combat.tex`, `resources.tex`, `calculation_guidelines.tex`, `Reference.tex`, `Glossary.tex`, and `Equipment.tex` (see discrepancy table below).
4. **Phase 4/5/6 readiness:** `DamageBreakdown` supports Phase 6 DPR attribution; serializable `CombatHookEffect` / `AttackActionSpec` (zero closures) support Phase 5's rules-text compiler; `SimHints` supports Phase 4's `CharacterBuildSpec`.
5. **Backward compatibility:** Existing callers (`run_benchmark_combats.ts`, `simulate_fight.ts`, `identify_monster_outliers.ts`, `player_self_hit_rate.ts`, `monster_self_hit_rate.ts`, `debug_stock_combat.ts`, `stock_characters.test.ts`) compile and run cleanly.
6. **Perf sanity:** 200-fight single-encounter simulation (e.g., 4 PCs vs. 4 monsters) completes in `< 1.5s` on a single Node thread.

### Non-Goals
- No 2D spatial grid / battlemap movement / flanking geometry (range uses non-grid `RangeBand` + `engaged` flags only).
- No rewriting `parse_attack_effect.ts` / `parse_archetype_active_ability.ts` into the full AST compiler (Phase 5).
- No modifying `Feats.tex`, `character_sheet/sheet_worker.ts`, or monster/archetype generators.
- No adding `combat-engine/SKILL.md` beyond a pointer in Phase 2b Step 6 (optional follow-up).

### Architectural Decisions
- **Snapshot at fight init:** Copy static stats, equipment, weapon metadata, and parsed actions into `CombatantSnapshot` once per fight. *Why:* Eliminates global sheet mutation, removes repeated `Creature` getter overhead in hot loops, and enables parallel/deterministic sweeps.
- **Keep legacy entry points as thin wrappers:** Preserve `CombatScenario`, `createTeam`, `createScenario`, `createCreature`, `createCharacter`, `cloneMonster`, `getMonster`, `loadAllMonsters`, `createStandardAdventuringParty`, `getDefaultAttack`, `getDefaultEliteAttack`, and existing `CombatSimulationResult` fields. *Why:* 12+ scripts and test files import `@src/combat/combat_scenario` and `@src/combat/combat_turn` (verified via `rg`).
- **2-explosion cap on `d10` attacks:** Rise has no exploding damage dice (`Combat.tex` L39–41). Cap `d10` attack explosions at 2 (max 3 dice). *Why:* Faithful for explosion builds (including _Primed_ + expanded ranges) while eliminating unbounded loops and tail-variance noise.
- **Most recent takes precedence (no card-game stack):** `Combat.tex` L1233–1240 governs conflicting effects by timestamp/application order. *Why:* Matches Rise rules without speculative stack machinery.
- **Minimal `creature.ts` touch (3 lines):** Add `'attunement_points'` to `NumericCreatureProperty` + `public get attunement_points()`. *Why:* `sheet_worker.ts` L1323–1333 already computes it, avoiding `getSheetForTesting()` in production combat code.

### Verified Code vs. Canonical `.tex` Discrepancies

| Area | Current Code | Canonical `.tex` Rule | Classification |
| :--- | :--- | :--- | :--- |
| Compound dice | `dice.ts` L12 `^(\d+)d(\d+)([+-]\d+)?$` returns `parseInt \|\| 0` for `1d8+1d6+5` | Multi-die pools (`Combat.tex`, `DicePool`) | **Bug** (fix Step 1) |
| `d10` explosions | `dice.ts` L3 explodes once on literal `10` only | Explode on `10` (+ _Primed_/expanded range, capped at 2; `sickened` suppresses; `Combat.tex` L39–41, `Reference.tex` L291–321) | **Bug / Gap** (fix Step 1) |
| Accuracy formula | `combat_turn.ts` L214 uses `attacker.accuracy + attack.accuracyModifier`; `getWeaponAccuracy` unused (L8) | `Base (Standard/Brawling) + WeaponAccuracy + accuracy_with_strikes + AttackModifier + ScalingAccuracy` (`combat-math.md` §3) | **Bug** (fix Step 2) |
| Multi-defense | `combat_turn.ts` L224 averages `defenses` (`sum / len`) | Must hit ALL listed defenses → `Math.max(...)` (`active_abilities.ts` L132) | **Bug** (fix Step 2) |
| Outcome order & multi-crits | `combat_turn.ts` L226–244 only checks `×2` crit; no crit-only accuracy | `Miss → Crit → Hit` order; crit-only bonuses cannot turn miss→hit; `+10` per increment (`×2`, `×3`, `×4`; `Combat.tex` L13–36) | **Bug / Gap** (fix Step 2) |
| `halfOnMiss` / `Impact` | `combat_turn.ts` L237 returns `0` on `Miss` | Half damage on miss (`halfOnMiss`), `Impact` `≤ 5` (`≤ 8` dual); negated by `Resistant` (`Combat.tex` L20, `Equipment.tex` L333, `Reference.tex` L314) | **Bug** (fix Step 2) |
| Extra dmg / penalties | Not modeled | Extra dmg once/roll/creature (excluded from poisons/flings/DoTs); penalties before doubling/halving; min `1` before defender effects (`Combat.tex` L84–109) | **Gap** (fix Step 2) |
| Tag defenses | Not modeled | `Resistant` `+4` def & no half-on-miss; `Vulnerable` `-4` def & overrides `Resistant`; `Steeled` no extra crit dmg; `Immune` (`Reference.tex` L265–356) | **Gap** (fix Step 2) |
| PC death vs. Vital Wounds | `combat_turn.ts` L254 kills PCs at `HP ≤ 0` | Monsters drop at `HP ≤ 0`; PCs take Vital Wounds per `floor(maxHP/2)` below `0`, roll `1d10 - 2*priorVW`, reset neg HP at turn start (`Combat.tex` L113–176) | **Bug / Gap** (fix Step 3) |
| Sheet mutation | `combat_turn.ts` L308/339/361 call `setProperties` & `setCurrentCharacterSheet`; `combat_scenario.ts` L195 mutates `member.simulatorAttacks` | Pure simulation state | **Bug** (fix Step 3) |
| Debuff drift in sheet | `sheet_worker.ts` L1686 `goaded` = `+2` vs source; L1701 `frightened` = `-2` acc vs source | `Reference.tex` L237 `goaded` = `-2` acc vs *others* (med range); L230 `frightened` = `-2` Mental | **External sheet bug** (engine follows `.tex`) |
| Action economy & Stamina | `combat_turn.ts` L74 only runs `elite`/`standard`; no Stamina | `standard`/`move`/`minor`/`free`/`elite`; non-regen Stamina `-1..-4`, `-5` unconscious; `Desperate Exertion` non-cost `-2` (`resources.tex` L11–36, `Combat.tex` L686–701) | **Gap** (fix Step 5) |
| Reactive attacks | Not modeled | No mods, no `empowered`/`focused`/`maximized`/`primed`/`Desperate Exertion`/`Sweeping`, shared roll multi-target, no chaining (`Glossary.tex` L598–604, `Combat.tex` L729–739) | **Gap** (fix Step 5) |
| `combat_scenario.test.ts` | L286 assumes no double crits; L261 assumes no `weaponAccuracy` | Canonical math (multi-crits, `weaponAccuracy`) | **Intentional old test** (update Step 3) |

---

## §2 Concrete Contracts

All types defined **once** here. Steps reference section IDs (`§2.1`–`§2.5`) without duplicating definitions.

### §2.1 Seeded RNG & Structured Dice (`typescript/src/combat/dice.ts`)

```ts
export interface SeededRng { next(): number; rollDie(sides: number): number; getState(): number; }
export interface ExplosionPredicate {
  firstDie(roll: number): boolean;   // Default: (r) => r === 10
  bonusDie(roll: number): boolean;   // Default: (r) => r === 10
  maxExplosions?: number;            // Default: 2 (up to 3 total d10s)
  suppressed?: boolean;              // True for sickened / Votive suppression
}
export interface D10RollResult { rolls: number[]; total: number; explosions: number; explosionBonus: number; }
export interface DiceRollResult { rolls: { size: number; value: number }[]; diceTotal: number; flatModifier: number; total: number; }
export interface DamageMultiplier { source: string; scope: 'weapon' | 'global' | 'crit'; factor: number; }
export interface DamageBreakdown {
  baseWeapon: number; power: number; extraDice: number; extraFlat: number; damagePenalties: number;
  multipliers: DamageMultiplier[]; critBonus: number; explosionBonus: number;
  featBonus: number; archetypeBonus: number; buffDebuffDelta: number; halfOnMiss: number; finalDamage: number;
}
```

### §2.2 Immutable State & Combatant Snapshots (`typescript/src/combat/combat_types.ts`)

Imports: `RiseDefense` (`@src/core_mechanics/attributes`), `RiseAbilityDefinitionTag`, `RiseEffectTag`, `RiseWeaponTag`, `RiseSize` (`@src/character_sheet/rise_data`), `DicePool` (`@src/core_mechanics/dice_pool`), `ActiveAbilityDurationType`, `ActiveAbilityRank`, `ActiveAbilityUsageTime`, `ParsedDebuff` (`@src/abilities/active_abilities`), `TargetSelectionLogic` (`@src/character_sheet/creature`).

```ts
export type StaminaPolicy = 'spendToZero' | 'burnNegative' | 'reserve';
export type RangeBand = 'adjacent' | 'short' | 'medium' | 'long' | 'distant';
export interface SimHints {
  staminaPolicy?: StaminaPolicy; staminaReserve?: number; priorityTags?: RiseEffectTag[];
  prebuffAbilityNames?: string[]; allowDesperateExertion?: boolean; preferDualStrike?: boolean;
}
export interface WeaponSnapshot {
  name: string; accuracy: number; damageDice: DicePool; powerMultiplier: 0.5 | 1;
  tags: readonly RiseWeaponTag[]; isHeavy: boolean; isLight: boolean; isImpact: boolean; isKeen: boolean;
  isRanged: boolean; isProjectile: boolean; isNatural: boolean; enhancementBonus: number; critAccuracyBonus: number;
}
export interface TagDefenseMap { immune: Set<string>; resistant: Set<string>; vulnerable: Set<string>; }
export interface CombatantSnapshot {
  readonly id: string; readonly name: string; readonly teamName: string;
  readonly isMonster: boolean; readonly elite: boolean; readonly level: number; readonly rank: ActiveAbilityRank;
  readonly size: RiseSize; readonly maxHp: number; readonly injuryPoint: number;
  readonly maxStamina: number; readonly maxAttunementPoints: number;
  readonly baseAccuracy: number; readonly brawlingAccuracy: number; readonly strikeAccuracyBonus: number;
  readonly mundanePower: number; readonly magicalPower: number;
  readonly defenses: Readonly<Record<RiseDefense, number>>; readonly weaponDiceIncrement: number;
  readonly vitalRollsBonus: number; readonly speed: number; readonly tagDefenses: Readonly<TagDefenseMap>;
  readonly weapons: readonly WeaponSnapshot[]; readonly actions: readonly AttackActionSpec[];
  readonly targetPreference: TargetSelectionLogic; readonly simHints: Readonly<SimHints>;
}
export type VitalWoundEffect =
  | 'immediate_death' | 'dying' | 'unconscious_while_injured' | 'accuracy_minus_1' | 'speed_minus_5'
  | 'max_stamina_minus_2' | 'all_defenses_minus_1' | 'brawn_minus_2' | 'fortitude_minus_2' | 'reflex_minus_2' | 'mental_minus_2' | 'none';
export interface VitalWoundState { wounds: VitalWoundEffect[]; priorNegativeThresholdCount: number; isDying: boolean; isDead: boolean; }
export interface StaminaState { current: number; effectiveMax: number; penalty: number; /* 0 or -1..-4 */ }
export interface AttunementEntry { abilityName: string; points: 1 | 2; deep: boolean; lockedUntilShortRest: boolean; targetId?: string; }
export interface CombatantRuntimeState {
  hp: number; vitalWounds: VitalWoundState; stamina: StaminaState;
  attunements: AttunementEntry[]; sustainedAbilityNames: string[];
  cooldowns: Record<string, number>; effects: ActiveEffect[];
  rangeBand: RangeBand; engagedWithIds: string[];
  turnActions: { standard: boolean; move: boolean; minor: boolean; elite: boolean };
  readiedReaction?: ReadiedReaction; defeated: boolean;
}
/** Pure, closure-free fight state. No Creature references mutated during simulation. */
export interface FightState {
  snapshots: Record<string, CombatantSnapshot>; combatants: Record<string, CombatantRuntimeState>;
  teamOrder: string[]; aliveIdsByTeam: Record<string, string[]>; initialTotalHpByTeam: Record<string, number>;
  attacksByTeam: Record<string, number>; hitsByTeam: Record<string, number>;
  targetAttemptsByTeam: Record<string, number>; actionHitsByTeam: Record<string, number>;
  dprByTeam: Record<string, DprAttribution>; vitalWoundsTakenByTeam: Record<string, number>;
  nextEffectOrder: number; round: number; verbose: boolean; rng: SeededRng;
}
```

### §2.3 Actions, Dual Strikes, Modifiers & Compiler Hooks (`typescript/src/combat/combat_types.ts`)

```ts
export type HitDegree = 'Miss' | 'Hit' | 'Crit';
export interface ModifierEntry {
  sourceKey: string; // Same sourceKey does not stack (largest magnitude wins)
  sourceKind: 'ability' | 'enhancement' | 'condition' | 'feat' | 'archetype' | 'vital_wound' | 'stamina' | 'weapon_tag' | 'misc';
  value: number; maxTotal?: number; minTotal?: number; // Caps applied last
}
export interface DualStrikeSpec {
  primaryWeapon: WeaponSnapshot; secondaryWeapon: WeaponSnapshot; isSplitStrike: boolean;
  combinedAccuracyModifier: number; combinedDamageDice: DicePool; powerMultiplier: 0.5 | 1;
  impactMissThreshold: 0 | 5 | 8; critAccuracyBonus: number; isLightCombined: boolean;
}
export type CombatHookKind = 'onAttackRoll' | 'onHit' | 'onCrit' | 'onMiss' | 'onInjury' | 'onTurnStart' | 'onTurnEnd' | 'onDamageTaken' | 'onTriggered';
/** Serializable hook payloads targeted by Phase 5 compiler (zero closures). */
export type CombatHookEffect =
  | { kind: 'apply_effect'; effectId: EffectId; duration: ActiveEffectDuration; value?: number; injuredOnly?: boolean; self?: boolean }
  | { kind: 'extra_damage'; dice?: DicePool; flat?: number; source: 'feat' | 'archetype' | 'buff' | 'misc' }
  | { kind: 'expand_explosion'; minDie: number; scope: 'first' | 'bonus' | 'both' }
  | { kind: 'crit_accuracy'; bonus: number; sourceKey: string }
  | { kind: 'repeat_attack'; accuracyPenalty?: number }
  | { kind: 'dot'; effectId: 'bleed' | 'burn' | 'corrode'; dice: DicePool; doubleOnCrit: boolean }
  | { kind: 'modify_stamina'; delta: number; isCost: boolean };
export interface AttackActionSpec {
  name: string; usageTime: ActiveAbilityUsageTime; isMagical: boolean; isBrawling: boolean; isStrike: boolean; isRanged: boolean;
  defenses: RiseDefense[]; areaRank: number | null; tags: RiseAbilityDefinitionTag[]; rank: ActiveAbilityRank;
  scalingAccuracyBonus: number; accuracyModifier: number; critAccuracyBonus: number;
  damageDice: DicePool; weaponMultiplier: number; globalMultiplier: number; powerMultiplier: number;
  extraDamageDice: DicePool; extraDamageFlat: number; isIndirectDamage: boolean; isSubdual: boolean;
  halfOnMiss: boolean; impactMissThreshold: 0 | 5 | 8; cooldown: number; staminaCost: number;
  durationType?: ActiveAbilityDurationType; debuffsToApply: ParsedDebuff[];
  hooks: { trigger: CombatHookKind; effect: CombatHookEffect }[];
  sourceKind: 'weapon' | 'maneuver' | 'spell' | 'cantrip' | 'default' | 'elite_default';
}
export interface AttackResolution {
  degree: HitDegree; critCount: number; roll: D10RollResult; totalAccuracy: number; effectiveDefense: number;
  critOnlyBonus: number; targetDefensesHit: boolean; breakdown: DamageBreakdown;
  appliedEffects: EffectId[]; triggeredInjury: boolean; isReactive: boolean; impactTriggered: boolean;
}
```

### §2.4 Effects, Conditions & Reactive Context (`typescript/src/combat/combat_types.ts`)

```ts
export type EffectId =
  | 'braced' | 'shielded' | 'fortified' | 'empowered' | 'focused' | 'honed' | 'maximized' | 'primed' | 'steeled'
  | 'bleed' | 'burn' | 'corrode' | 'confused' | 'dazed' | 'dazzled' | 'distracted' | 'exposed' | 'frightened'
  | 'goaded' | 'grappled' | 'panicked' | 'prone' | 'sickened' | 'slowed' | 'unaware' | 'unconscious' | 'unsteady';
export type ActiveEffectDuration = 'fixed' | 'condition' | 'poison' | 'circumstance' | 'attuned' | 'sustained' | 'permanent';
export interface ActiveEffect {
  instanceId: string; effectId: EffectId; sourceKey: string; sourceId: string; order: number;
  duration: ActiveEffectDuration; durationRemaining?: number; magnitude?: number;
  dotDice?: DicePool; clearsOnNextAttack?: boolean; anchoredToId?: string;
}
export interface ReactiveAttackContext { isReactive: true; sharedRoll?: D10RollResult; depth: 1; }
export interface ReadiedReaction {
  action: AttackActionSpec; targetId: string; readiedOrder: number;
  trigger: 'enemy_enters_adjacent' | 'enemy_attacks_self' | 'enemy_acts';
}
```

### §2.5 EV Scoring & Simulation Result (`typescript/src/combat/combat_scenario.ts`)

```ts
export interface DprAttribution {
  baseWeapon: number; power: number; extraDice: number; extraFlat: number; damagePenalties: number;
  critBonus: number; explosionBonus: number; featBonus: number; archetypeBonus: number;
  buffDebuffDelta: number; halfOnMiss: number; totalDamage: number;
}
export interface ScoredAction { action: AttackActionSpec; targetIds: string[]; expectedValue: number; useDesperateExertion: boolean; useDualStrike: boolean; }
/** Backward-compatible extension of existing CombatSimulationResult. */
export interface CombatSimulationResult {
  averageTurns: number; winRates: Record<string, number>; averageHpPercentRemaining: Record<string, number>;
  averageHitRates: Record<string, number>; actionHitRates: Record<string, number>; targetHitRates: Record<string, number>;
  averageDprByTeam?: Record<string, DprAttribution>; averageVitalWoundsByTeam?: Record<string, number>; seed?: number;
}
```

---

## §3 Ordered Steps

### Phase 2a — Session 1 (Pure State, Dice, Core Combat Math & Vital Wounds)

#### Step 1: Seeded PRNG, Direct `DicePool` Rolling, Compound Parser & 2-Explosion `d10`
- **Contracts:** `§2.1` (`SeededRng`, `ExplosionPredicate`, `D10RollResult`, `DiceRollResult`)
- **Files:** `typescript/src/combat/dice.ts`, `typescript/src/combat/dice.test.ts` (new)
- **Worker Gate:** `npx.cmd vitest run src/combat/dice.test.ts`
- **Wave / Final Gate:** None (`inline`)
- **Model:** `inherit`
- [ ] Implement deterministic `createSeededRng(seed: number): SeededRng` (mulberry32). Keep optional `rng` param defaulting to `Math.random`-backed adapter only in `dice.ts` standalone helpers until Step 3 removes defaults from combat hot path.
- [ ] Replace `rollD10(exploding)` internals with `rollD10WithPredicate(rng, predicate?: ExplosionPredicate): D10RollResult` capped at `maxExplosions = 2` (up to 3 total `d10`s), honoring distinct `firstDie` vs. `bonusDie` predicates and `suppressed` (for `sickened` / Votive). Keep `rollD10(exploding: boolean, rng?: SeededRng)` wrapper for transitional compatibility.
- [ ] Add `rollDicePool(pool: DicePool, rng: SeededRng, maximized?: boolean): DiceRollResult` rolling `pool.dice` directly (applying `pool.multiplier` and `pool.weak` floor rounding without `.toString()`).
- [ ] Upgrade `rollDice(expression: string, rng?: SeededRng)` to parse compound expressions (`1d8+1d6+5`, `2d6-1`, `3`, negative modifiers) instead of silently falling back to `parseInt || 0`.
- [ ] Unit tests in `dice.test.ts`: fixed-seed determinism; `rollD10WithPredicate` default `10` only, _Primed_ first-die-only, `7+`/`8+` weapon range, Rogue `1`/`2`, Paladin _Chaos_ bonus-die-only, `sickened` suppression, hard 2-explosion cap (3 rolls max); `rollDicePool` with `multiplier`/`maximized`/`weak`; compound `rollDice('1d8+1d6+5')` and negative modifier parsing.

#### Step 2: Canonical Combat Types, `CombatantSnapshot` & Core Combat Math
- **Contracts:** `§2.1` (`DamageBreakdown`, `DamageMultiplier`), `§2.2` (`CombatantSnapshot`, `WeaponSnapshot`, `TagDefenseMap`, `SimHints`, `VitalWoundState`, `StaminaState`, `AttunementEntry`, `CombatantRuntimeState`, `FightState`), `§2.3`, `§2.4`
- **Files:** `typescript/src/combat/combat_types.ts` (new), `typescript/src/combat/combat_math.ts` (new), `typescript/src/combat/combat_math.test.ts` (new), `typescript/src/character_sheet/creature.ts` (3-line `attunement_points` getter only)
- **Worker Gate:** `npx.cmd vitest run src/combat/combat_math.test.ts` + `npx.cmd tsc --noEmit`
- **Wave / Final Gate:** None
- **Model:** `inherit`
- [ ] Add `'attunement_points'` to `NumericCreatureProperty` and `public get attunement_points()` in `typescript/src/character_sheet/creature.ts` (targeted slice edit — do NOT rewrite file).
- [ ] Create `typescript/src/combat/combat_types.ts` exporting all `§2.2`–`§2.4` contracts cleanly with zero circular imports.
- [ ] Implement `resolveModifiers(entries: readonly ModifierEntry[]): number` enforcing non-stacking by `sourceKey` (largest bonus / worst penalty wins; `enhancement` uses shared key `'enhancement'`), `minTotal`/`maxTotal` applied last (`calculation_guidelines.tex` L4–30), and `floorAwayFromZero` / `sumUnroundedHalves` (`calculation_guidelines.tex` L49–59).
- [ ] Implement `snapshotCreature(creature: Creature, teamName: string, actions: AttackActionSpec[], simHints?: SimHints): CombatantSnapshot` populating `baseAccuracy`, `brawlingAccuracy`, `strikeAccuracyBonus`, `maxAttunementPoints`, `weapons` (via `getWeaponAccuracy`, `getWeaponDamageDice`, `getWeaponPowerMultiplier`, `getWeaponTags`, `isHeavyWeapon`), and parsing `immune`/`resistant`/`vulnerable` strings into `TagDefenseMap`.
- [ ] Implement `computeTotalAccuracy(...)`, `resolveDefense(...)` (`Math.max` across listed defenses, plus `Resistant` `+4` / `Vulnerable` `-4` overriding `Resistant` / `Immune`), `evaluateOutcome(total, defense, critOnlyBonus)` (`Miss → Crit → Hit` order; multi-crit count = `floor((total + critOnlyBonus - defense) / 10)` only when `total >= defense`), and `computeDamageBreakdown(...)` (`WeaponMult` dice-only, `GlobalMult` dice+flat+extra, crit increments additive `1 + critCount` and multiplicative with other doublings, extra damage once/roll/creature and suppressed when `isIndirectDamage`, damage penalty before doubling/halving, min `1` before defender effects, `halfOnMiss` / `Impact ≤ 5` / `Impact+ ≤ 8` negated by `Resistant`, `Steeled` removes extra crit damage).
- [ ] Implement `combineDualStrike(primary, secondary, dex, hasShield, isSplitStrike): DualStrikeSpec` per `Combat.tex` L607–660 (`dex >= 2`, no shield, `-3` base, `Light` `+2/+3`, `Heavy` `-1` each, single Power addition using higher multiplier, stacked `Keen+`/`Impact+`, `enhancement` non-stacking, Split Strike `×0.5` strike damage).
- [ ] Unit tests in `combat_math.test.ts`: non-stacking `enhancement` & same-name; max/min cap order; floor rounding on negative numbers (`-2.5 → -3`) and unrounded twin halves (`5/2 + 5/2 = 5`); full accuracy formula; multi-defense AND-check (`max`); `Miss → Crit → Hit` blocking `Keen`/`Honed` miss-to-hit; double/triple crit (`×3`/`×4`) + double-damage maneuver (`×4`/`×6`); `halfOnMiss` vs `Resistant` vs `Vulnerable`; `Impact` (miss by 5 vs 6) & `Impact+` (miss by 8 vs 9); `Steeled` & `Immune`; extra damage excluded from DoT/poison/fling; damage penalty before crit doubling; min `1` damage; Dual/Split Strike math matching `Combat.tex` L641–654 examples (broadsword+smallsword `+1`, two kukris `+2`, two kama `Keen+`, two totokias `Impact+`).

#### Step 3: Vital Wounds, Pure `FightState` Cutover & 200-Fight Perf Check
- **Contracts:** `§2.2` (`VitalWoundState`, `VitalWoundEffect`, `FightState`), `§2.3`, `§2.5`
- **Files:** `typescript/src/combat/vital_wounds.ts` (new), `typescript/src/combat/vital_wounds.test.ts` (new), `typescript/src/combat/combat_turn.ts`, `typescript/src/combat/combat_scenario.ts`, `typescript/src/combat/combat_targeting.ts`, `typescript/src/combat/combat_turn.test.ts`, `typescript/src/combat/combat_debuffs.test.ts`, `typescript/src/combat/combat_scenario.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/combat/vital_wounds.test.ts src/combat/combat_turn.test.ts src/combat/combat_debuffs.test.ts src/combat/combat_scenario.test.ts`
- **Wave / Final Gate:** Phase 2a Exit: negative `rg` gate + `npm.cmd run test` + 200-fight perf sanity script (`< 1.5s`)
- **Model:** `inherit`
- [ ] Implement `vital_wounds.ts`: `applyPcDamageWithVitalWounds(state, maxHp, damage, vitalRollsBonus, rng)` computing threshold crossings (`1 + floor(|hp| / max(1, floor(maxHp/2)))` for `hp < 0`), rolling `1d10 - 2 * priorVitalWounds + vitalRollsBonus` (no explosion, no _Desperate Exertion_), applying all `Combat.tex` L160–175 table effects (stacking duplicates!), `resetNegativeHpAtTurnStart(combatant)` resetting negative HP & threshold counter to `0`, and Subdual damage redirecting vital wounds to `-3` Stamina (`Combat.tex` L136–140).
- [ ] Refactor `combat_scenario.ts`, `combat_turn.ts`, and `combat_targeting.ts` to run exclusively on immutable `CombatantSnapshot` + `FightState` with seeded `rng` (accepting optional `{ seed?: number }` on `simulate(iterations, verbose, options)` and `initializeFightState(verbose, seed)`). Keep legacy exported helpers working without mutating `Creature` sheets or `member.simulatorAttacks`.
- [ ] Update `combat_turn.test.ts` L233 (assert `FightState` debuff effect instead of `getSheetForTesting()`), `combat_debuffs.test.ts` (new `FightState` shape), and `combat_scenario.test.ts` L261 & L286 (re-baseline assertions for `weaponAccuracy` + multi-crits).
- [ ] Unit tests in `vital_wounds.test.ts`: monster dies at `HP ≤ 0`; PC survives `HP = 0`, gains 1 VW at `-1`, 2nd VW crossing `-floor(maxHp/2)`, no duplicate VW inside same bucket, resets at turn start so dropping below `0` again inflicts new VW; `maxHp = 1` divide-by-zero guard; `≤ -6` immediate death; `0..-5` dying; `1` unconscious while injured; stacking duplicate `-1 accuracy` wounds; subdual redirects VW to `-3` stamina.
- [ ] **Negative `rg` gate** (must return 0 matches):
  `rg -n "setProperties|setCurrentCharacterSheet|simulatorAttacks\s*=" typescript/src/combat/combat_turn.ts typescript/src/combat/combat_scenario.ts typescript/src/combat/combat_targeting.ts typescript/src/combat/combat_math.ts typescript/src/combat/vital_wounds.ts`
  and `rg -n "Math\.random" typescript/src/combat/combat_turn.ts typescript/src/combat/combat_scenario.ts typescript/src/combat/combat_targeting.ts typescript/src/combat/combat_math.ts typescript/src/combat/vital_wounds.ts`
- [ ] **Perf sanity check:** Run a one-shot `tsx` eval simulating 200 fights of Level 11 standard party vs. 4 monsters with fixed seed and confirm runtime `< 1.5s` and byte-identical repeat run.

---

### Phase 2b — Session 2 (Effects, Action Economy, Stamina, Reactive Attacks & Per-Target EV AI)

#### Step 4: Canonical Buffs, Debuffs, Conditions, DoTs & Precedence
- **Contracts:** `§2.2` (`CombatantRuntimeState`), `§2.4` (`EffectId`, `ActiveEffect`, `ActiveEffectDuration`)
- **Files:** `typescript/src/combat/effects.ts` (new), `typescript/src/combat/effects.test.ts` (new)
- **Worker Gate:** `npx.cmd vitest run src/combat/effects.test.ts`
- **Wave / Final Gate:** Wave 4 batched typecheck + targeted tests (`Step 4` + `Step 5` disjoint)
- **Model:** `inherit`
- [ ] Implement `applyEffect(state, targetId, effect)`: tracks duplicate condition instances separately (effects do not stack per `calculation_guidelines.tex` L12–13); enforces **"most recent takes precedence"** for conflicting `sourceKey` entries (`Combat.tex` L1233–1240); clears `exposed` on next attack or start of target's turn (`Reference.tex` L221–222); respects tag/debuff `immune`.
- [ ] Implement `deriveEffectModifiers(combatant, snapshot, isReactive, isRangedNonAdjacent)`: encodes exact `Reference.tex` rules for `braced`, `shielded`, `fortified`, `empowered` (`+rank` extra dmg, disabled if reactive), `focused` (reroll, disabled if reactive), `honed` (`+4` crit acc), `maximized` (max dmg, disabled if reactive), `primed` (auto-explode 1st die, disabled if reactive), `steeled`, `exposed` (`-4` all def), `sickened` (no explode, `-rank` dmg penalty), `dazed`/`confused` (`-2` all def, non-stacking), `prone` (`-2` Armor/Reflex, `+4` vs non-adjacent ranged), `slowed` (`-2` Armor/Reflex), `frightened` (`-2` Mental), `panicked` (`-4` Mental), `goaded` (`-2` acc vs non-source), `dazzled` (`20%` miss chance), `distracted` (roll twice keep lower), `unaware` (`-4` all def, non-stacking with `unsteady`), `unsteady` (`-2` acc/Armor/Brawn/Reflex).
- [ ] Implement `tickStartOfTurnEffects`, `tickEndOfTurnEffects` (source-linked `fixed` expiration, DoTs `bleed`/`burn`/`corrode` at end of afflicted creature's turn without extra damage!), and `removeConditions(combatant, count)` (removing `condition` instances only).
- [ ] Unit tests in `effects.test.ts`: `empowered`/`focused`/`maximized`/`primed` suppressed on reactive attacks; `exposed` auto-clears after 1 attack AND at turn start; `dazed` + `confused` do not stack; duplicate conditions require 2 removals; `goaded` `-2` acc vs non-source only; `frightened` `-2` Mental; `sickened` suppresses explosions & subtracts `rank` before crit doubling; DoT ticks at end of afflicted turn without extra damage; "most recent takes precedence" replaces older conflicting effect.

#### Step 5: Action Economy, Stamina, Attunement/Sustain & Reactive Attack Rules
- **Contracts:** `§2.2` (`StaminaState`, `StaminaPolicy`, `AttunementEntry`, `RangeBand`), `§2.4` (`ReactiveAttackContext`, `ReadiedReaction`)
- **Files:** `typescript/src/combat/action_economy.ts` (new), `typescript/src/combat/action_economy.test.ts` (new)
- **Worker Gate:** `npx.cmd vitest run src/combat/action_economy.test.ts`
- **Wave / Final Gate:** Wave 4 batched typecheck + targeted tests (`Step 4` + `Step 5` disjoint)
- **Model:** `inherit`
- [ ] Implement Stamina rules (`resources.tex` L11–36): `canPayStaminaCost(stamina, cost, policy, reserve)` (never regenerates; monsters `effectiveMax = 0`; cannot pay a _cost_ that drops to `<= -5`; respects `SimHints.staminaPolicy`); `spendStaminaCost(combatant, cost)` updating `-1..-4` penalty; `applyDesperateExertion(combatant)` applying non-cost `-2` **after** attack resolves (can drop to `-5` unconscious!).
- [ ] Implement turn-action budgeting (`standard`, `move`, `minor`, unlimited `free`, monster `elite`), `Ready Reaction` consuming `standard`, and range-band/engagement helpers (`adjacent` gives `Projectile` `-4`; `prone` gives `+4` vs non-adjacent ranged).
- [ ] Implement `Attune` (1 pt) / `Attune (deep)` (2 pts, `lockedUntilShortRest = true`) / `Sustain (minor|standard)` (`Combat.tex` L1269–1334): enforcing point budget, single instance per ability name, and start-of-turn auto-dismiss when Sustain action is not paid.
- [ ] Implement `executeReactiveAttack(state, attackerId, targetIds, action, ctx: ReactiveAttackContext)`: enforces no modification, no `empowered`/`focused`/`maximized`/`primed`, no _Desperate Exertion_, no `Sweeping` extra targets, shared `D10RollResult` for multi-target same-ability reactions, and no chaining (`depth === 1` blocks further reactions; `Glossary.tex` L598–604, `Combat.tex` L729–739).
- [ ] Unit tests in `action_economy.test.ts`: stamina never regenerates; negative penalty `-1..-4` applies to accuracy; paying cost that reaches `-5` is rejected; _Desperate Exertion_ non-cost `-2` applies post-resolution and triggers unconscious at `-5`; `Attune (deep)` reserves 2 pts and does not refund mid-fight; `Sustain (minor)` auto-dismisses if unpaid; `ReactiveAttackContext` strips buffs/Sweeping/Desperate Exertion, shares roll across multi-targets, and blocks reactive-on-reactive chaining.

#### Step 6: Per-Target EV Action AI, Full Integration & Phase 2 Exit Gate
- **Contracts:** `§2.5` (`DprAttribution`, `ScoredAction`, `CombatSimulationResult`)
- **Files:** `typescript/src/combat/action_ai.ts` (new), `typescript/src/combat/action_ai.test.ts` (new), `typescript/src/combat/combat_turn.ts`, `typescript/src/combat/combat_scenario.ts`, `typescript/src/combat/combat_scenario.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/combat/action_ai.test.ts src/combat/combat_scenario.test.ts src/combat/cooldown_simulation.test.ts src/combat/combat_targeting.test.ts`
- **Wave / Final Gate:** Full `npm.cmd run verify` + 200-fight perf check + caller smoke (`run_benchmark_combats.ts` / `simulate_fight.ts`)
- **Model:** `inherit`
- [ ] Implement `scoreActionForTargets(state, attackerId, action, candidates): ScoredAction` calculating exact expected value against **each** candidate target: `max(defenses)`, `resistant`/`vulnerable`/`steeled`/`immune`, `injured` conditional effects, `halfOnMiss`/`Impact` near-miss EV, multi-crit & 2-explosion EV, active buffs/debuffs (`empowered`/`focused`/`honed`/`maximized`/`primed`/`exposed`/`sickened`), Dual/Split Strike option when eligible, stamina cost-benefit under `SimHints.staminaPolicy`, and simple prebuff / generator → payoff ordering.
- [ ] Wire `effects.ts`, `action_economy.ts`, and `action_ai.ts` into `combat_turn.ts` and `combat_scenario.ts`: full turn lifecycle (start-of-turn neg-HP reset + Sustain check + `exposed` clear + cooldown tick → `elite`/`minor`/`standard`/`free` actions + readied reactions → end-of-turn DoTs + source-linked expirations + elite cleanse), recording `DprAttribution` and `vitalWoundsTakenByTeam` into `CombatSimulationResult`.
- [ ] Unit tests in `action_ai.test.ts`: prefers `Vulnerable` target over higher-HP neutral target; skips `Immune` target; prioritizes `injured`-gated execute/debuff when target is injured; respects `SimHints.staminaPolicy` (`spendToZero` vs `burnNegative` vs `reserve`); picks `halfOnMiss`/`Impact` vs ultra-high defense when EV beats zero-on-miss.
- [ ] Run full exit gate: `npm.cmd run verify`, 200-fight perf check (`< 1.5s`), seeded replay invariance check across all 7 stock benchmark levels, and smoke test `npx.cmd tsx src/scripts/simulate_fight.ts --team1 "Fighter 5" --team2 "Ankheg" --iterations 50`.
- [ ] Update status of Phase 2 in `combat_simulator_roadmap.md` to `Done` (deferred to Coordinator closing step).

---

## Open Decisions for User Review

> [!NOTE]
> The plan commits to sensible defaults below so execution is unblocked; confirm or override before Wave 4 (Phase 2b) if preferred:
> 1. **Default Stamina Policy (`§2.2`, Step 5):** Commits to `'spendToZero'` for stock benchmarks (never voluntarily drops into `-1..-4` penalties). Switch default to `'burnNegative'` if baseline PCs are expected to burn negative stamina in single-fight benchmarks.
> 2. **Defeat Condition for Unconscious PCs (Step 3/5):** Commits to treating unconscious PCs (Vital Roll `≤ 0`, `1` while injured, or Stamina `-5`) as `defeated` for team-elimination checks so encounters cannot stall to 100 rounds.
> 3. **`halfOnMiss` / `Impact` Min-1 Floor (Step 2):** Commits to `Math.max(1, Math.floor(preDefenderDamage / 2))` before defender effects (when `preDefenderDamage > 0`), matching `Combat.tex` L106.
> 4. **Legacy `sheet_worker.ts` Debuff Drift:** `sheet_worker.ts` L1686–1703 diverges from `Reference.tex` on `goaded` and `frightened`. Phase 2 engine follows `Reference.tex`; fixing `sheet_worker.ts` is left out of scope.

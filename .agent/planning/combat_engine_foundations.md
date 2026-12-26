# Phase 2: Combat Engine Foundations (Non-Grid Tactical Engine)

> **Parent Roadmap:** [combat_simulator_roadmap.md](file:///c:/kevin/github/Rise/.agent/planning/combat_simulator_roadmap.md) (§2.3, §3 Phase 2).
> **Scope:** Replace the simplified, globally mutating `combat_turn.ts` loop with an isolated, seeded non-grid tactical engine modeling Rise's canonical combat math, Vital Wounds, Stamina policies, buffs/debuffs/hooks, Reactive Attacks, Dual/Split Strikes, deterministic engagement, and PMF-based per-target EV action scoring.

---

## §0 Baseline & Session Protocol

- **Verified `HEAD`:** `75e2433ae` (`75e2433aec05b8beefa1fbcad5b4f564769c3c76`, Phase 3 feats extractor landed).
- **Pre-existing dirty state:** Clean (`git status --short` returned empty).
- **Verified baseline gate:** `npm.cmd run verify -- --gates stale-js,typecheck,test-isolation` passed (`3/3` green). At execution session start, re-run:
  ```powershell
  cd typescript; npm.cmd run verify -- --gates stale-js,typecheck,test-isolation
  ```
- **Test runner:** Vitest (`npm.cmd run test` → `vitest run --reporter=minimal`; single file: `npx.cmd vitest run src/<path>.test.ts`).
- **Stop-and-flag rules:** Pause and report if `HEAD` diverges from `75e2433ae` in `typescript/src/combat/`, if any `§2` contract conflicts with imported Rise types, or if the 200-fight perf check exceeds budget by `> 5×`.
- **Token-hygiene handoff rules:** Batch parallel reads/edits; NEVER read `creature.ts` (1,860L) or `sheet_worker.ts` (3,436L) whole (use `rg -n` + slices); use `npm.cmd run plan:check -- <plan-file> <match-substring>` to toggle checkboxes; do not start Phase 4/5/6 inside Phase 2 sessions.
- **2-Session Split:** **Phase 2a** (Waves 1–3: dice, core combat math + ability adapter, isolated fight state & Vital Wounds) → **Phase 2b** (Waves 4–6: buffs/debuffs/DoTs/hooks, action economy/Stamina/engagement/Reactive Attacks, PMF EV AI, full integration).

### Execution Plan (`Coordinator` vs. `Worker`)

Follow the **Mode** column strictly when invoked with `"Implement combat_engine_foundations.md"`:
- **`inline`:** Execute directly in this session; run the listed gate before advancing.
- **`subagent` / `parallel`:** Coordinator dispatches each step via `invoke_subagent` with only its checklist, referenced `§2` section(s), and Worker Gate. Wait for the wave, run the Wave Gate, then start the next wave. Workers return `<= 15` lines and never start Step `N+1`.

| Wave | Session | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | 2a | Step 1 | `inline` | — | — | `inherit` | `dice.test.ts` |
| 2 | 2a | Step 2 | `subagent` | Wave 1 | — | `inherit` | `combat_math.test.ts` + `ability_adapter.test.ts` + typecheck |
| 3 | 2a | Step 3 | `subagent` | Wave 2 | — | `inherit` | `vital_wounds` + combat tests + negative `rg` + 200-fight perf |
| 4 | 2b | Step 4, Step 5 | `parallel` | Wave 3 | Yes (0 overlap) | `inherit` | workers: targeted tests; parent: wave gate |
| 5 | 2b | Step 6a | `subagent` | Wave 4 | — | `inherit` | `combat_context.test.ts` + `action_ai.test.ts` + typecheck |
| 6 | 2b | Step 6b | `subagent` | Wave 5 | — | `inherit` | targeted + full `verify` + 200-fight perf + caller smoke |

---

## §1 Goal, Non-Goals & High-Level Design

### Goal & Acceptance Criteria
1. **Zero global mutation during combat:** `CombatScenario.simulate()` never calls `Creature.setProperties()`, `setCurrentCharacterSheet()`, or writes to `member.simulatorAttacks`.
2. **Seeded determinism:** Identical `seed` produces byte-identical `CombatSimulationResult` and `DprAttribution` across runs (including initiative order and tie-breaking).
3. **Canonical Rise math:** Exact compliance with `Combat.tex`, `resources.tex`, `calculation_guidelines.tex`, `Reference.tex`, `Glossary.tex`, and `Equipment.tex` (see discrepancy table below).
4. **Phase 4/5/6 readiness:** `DamageBreakdown` supports Phase 6 DPR attribution; serializable `CombatHookEffect` / `AttackActionSpec` (zero closures) + tested `dispatchHooks()` & `executeReactiveAttack()` support Phase 5's rules-text compiler; `SimHints` (including full `StaminaPolicy`) supports Phase 4's `CharacterBuildSpec`.
5. **Backward compatibility:** Existing callers (`run_benchmark_combats.ts`, `simulate_fight.ts`, `identify_monster_outliers.ts`, `player_self_hit_rate.ts`, `monster_self_hit_rate.ts`, `debug_stock_combat.ts`, `stock_characters.test.ts`) compile and run cleanly.
6. **Perf sanity:** 200-fight single-encounter simulation (e.g., 4 PCs vs. 4 monsters) completes in `< 1.5s` on a single Node thread.

### Non-Goals
- No 2D spatial grid / battlemap movement / flanking geometry (range uses deterministic non-grid `RangeBand` + `engagedWithIds` only).
- Keep team-level initiative in Phase 2 (deliberate simplification preserving `CombatScenario` backward compatibility; Rise's individual `1d10` + adjacent-ally initiative groups are deferred, to be noted when interpreting Phase 6 alpha-strike TTK).
- No rewriting `parse_attack_effect.ts` / `parse_archetype_active_ability.ts` into the full AST compiler (Phase 5).
- No AI proactive `Ready Reaction` selection in Phase 2 (`executeReactiveAttack` is engine-ready and unit-tested for Phase 5 triggered abilities).
- No modifying `Feats.tex`, `character_sheet/sheet_worker.ts`, or monster/archetype generators (legacy plural weapon strings in monster LaTeX generators remain untouched; `ability_adapter.ts` expands them into two singular weapons on snapshot so the combat engine itself has zero plural-weapon shortcuts, and stock-character plural shorthand retires alongside Phase 4's explicit multi-weapon `CharacterBuildSpec`).

### Architectural Decisions
- **Deeply `readonly` snapshots once per `simulate()`, isolated fight-local `FightState`:** Compute `CombatantSnapshot` (including `ReadonlySet<string>` for tag defenses) **once** per `CombatScenario.simulate()` and clone only lightweight `CombatantRuntimeState` per fight. `snapshotCreature()` and `normalizeTagString()` live in `ability_adapter.ts` so `combat_math.ts` stays 100% pure over `combat_types.ts`, `dice.ts`, and `DicePool` (zero `Creature` or `weapons.ts` imports). `FightState` groups per-team telemetry into `teamStats: Record<string, TeamFightStats>` and mutates locally inside a single fight (no structural copy-on-write cloning in the 200-fight hot loop, zero global `Creature` or sheet mutations).
- **Acyclic shared types (`combat_types.ts`):** All shared engine types—including `FightState`, `TeamFightStats`, `DprAttribution`, and `CombatSimulationResult`—live in `combat_types.ts` (re-exported from `combat_scenario.ts` for backward compatibility), eliminating the legacy `combat_turn.ts ↔ combat_scenario.ts` circular dependency.
- **Lightweight `ActiveAbility → AttackActionSpec` adapter & plural-weapon expansion (`ability_adapter.ts`):** Bridges existing creatures into the new math without rewriting `parse_attack_effect.ts` regexes. Shallow-clones `ActiveAbility` before delegating to `parseAttackEffect()` (preventing in-place `ability.weapon` mutation); reads `ability.tags`, `ability.scaling`, `ability.type`, `ability.weapon`, raw weapon tags (`Light`, `Heavy`, `Impact`, `Keen`, `Projectile`, `Thrown`, `Sweeping`), and `creature.getSizeBasedSweepingTag()`; parses numeric stamina cost from both boolean `ability.staminaCost` and `ability.cost` LaTeX text (ignoring `"optional"` / `"from the target"`, and zeroing `staminaCost` for monsters); decomposes strike components (`damageDice`, `weaponMultiplier`, `globalMultiplier`, `powerMultiplier`, `extraDamageFlat`) cleanly without double-counting; and **expands legacy plural weapons (`smallswords`, `claws`, `talons`, `darts`, `fists`) into two singular `WeaponSnapshot` entries** (normalizing their strike actions to the singular weapon) so all two-weapon attacks flow through canonical `combineDualStrike()` and single-vs-dual AI scoring.
- **Unified modifier aggregation (`combat_context.ts`):** One pure `deriveAttackContext(state, attackerId, targetId, action, isReactive)` function (added in Wave 5, keeping Wave 4 Steps 4 & 5 100% disjoint) aggregates snapshot stats, Vital Wound penalties (`getVitalWoundModifiers()`), negative Stamina penalties, engagement modifiers (`Projectile -4` per adjacent target, `Prone +4` vs. non-adjacent ranged), and active effects (`effects.ts`) into a single struct consumed identically by both `combat_turn.ts` and `action_ai.ts`—guaranteeing 0% math drift between AI scoring and actual combat resolution.
- **Keep legacy entry points as thin wrappers:** Preserve `CombatScenario`, `createTeam`, `createScenario`, `createCreature`, `createCharacter`, `cloneMonster`, `getMonster`, `loadAllMonsters`, `createStandardAdventuringParty`, `getDefaultAttack`, `getDefaultEliteAttack`, and existing `CombatSimulationResult` fields. Replace `Math.random().toString(36)` IDs in `cloneMonster`/`createCreature` with a monotonic counter so the negative `rg` gate stays clean.
- **2-explosion cap on `d10` attacks & extra-dice crits:** Cap `d10` attack explosions at 2 (max 3 dice; Rise has no exploding damage dice per `Combat.tex` L39–41). Roll extra dice on critical hits (`1 + critCount` dice rolls per `Combat.tex` L34) for faithful variance. Normal multi-target attacks roll `d10` per target and share a single base damage roll; for each target that crits (`critCount >= 1`), roll extra `critCount` dice (and scale flat modifiers by `1 + critCount`) on top of the shared base roll. Multi-target reactive attacks share both `d10` and base damage rolls per `Glossary.tex` L602.
- **Damage breakdown & explosion attribution invariant:** Rename `baseWeapon` → `baseDamage` (covering both weapon strikes and DR spells). Additive components (`baseDamage + power + extraDice + extraFlat + damagePenalties + critBonus + featBonus + archetypeBonus + buffDebuffDelta + halfOnMiss`) sum strictly to `finalDamage`. Track `explosionBonus` as an orthogonal counterfactual delta (`actualDamage - damageWithoutExplosionBonus`) so Phase 6 gets exact additive sum-checks without double-counting explosion-driven hits/crits against `critBonus`.
- **Min-1 damage floor (`Combat.tex` L106):** Apply `Math.max(1, preDefenderDamage)` on hits before defender effects. On misses with `halfOnMiss` or `Impact`, compute `Math.floor(Math.max(1, preDefenderDamage) / 2)` (no second min-1 floor after halving on a miss, so `1` halved becomes `0`). Misses caused by a targeted miss chance (`dazzled` 20%, when `areaRank === null`) bypass `Impact` / `halfOnMiss`.
- **Memoized discrete PMF EV scoring (`action_ai.ts`):** Compute an exact discrete probability mass function over the 30 possible capped-`d10` totals from `ExplosionPredicate` (with CDF transforms for `focused`/`distracted`), memoized by predicate signature into `readonly number[]` / `Float64Array(31)` (zero per-target `Map` allocations in the hot loop), and evaluate each outcome via `deriveAttackContext()` + `combat_math.ts`'s `evaluateOutcome()` and expected-damage math.
- **Deterministic non-grid engagement:** Combatants start unengaged at `'short'`. Melee combatants spend a `move` action to engage an unengaged target (`rangeBand = 'adjacent'`, mutual `engagedWithIds`)—both on turn 1 and when re-engaging after an engaged target is defeated—or to stand up from `prone` when not `grappled` (`Reference.tex` L309). Ranged combatants stay non-adjacent unless engaged by an enemy melee combatant (`Projectile` `-4` per adjacent target per `Equipment.tex` L353; `Prone` `+4` vs. non-adjacent ranged strikes).
- **Full `StaminaPolicy` set defaulting to `'spendToHalf'`:** Supports `'spendNone' | 'spendToHalf' | 'spendToZero' | 'burnNegative' | 'reserve'`. Default `'spendToHalf'` models realistic multi-encounter resource conservation in stock benchmarks; `'spendNone'` models pure at-will play; Phase 4 burst builds can override via `simHints`.
- **Unconscious PCs treated as `defeated`:** Vital Roll `≤ 0`, `1` while injured, or Stamina `≤ -5` marks the combatant `defeated` for team-elimination checks so encounters cannot stall to 100 rounds.
- **Most recent takes precedence (no card-game stack):** `Combat.tex` L1233–1240 governs conflicting effects by timestamp/application order (`nextEffectOrder`).
- **Minimal external touches:** 3 lines in `creature.ts` (`'attunement_points'` + getter) and 1 small `getRawWeaponTags(weaponName)` helper in `monsters/weapons.ts` (since `getWeaponTags()` strips `'Light'`, `'Heavy'`, `'Versatile Grip'`, etc. for monster statblock formatting).

### Verified Code vs. Canonical `.tex` Discrepancies

| Area | Current Code | Canonical `.tex` Rule | Classification |
| :--- | :--- | :--- | :--- |
| Compound dice | `dice.ts` L12 `^(\d+)d(\d+)([+-]\d+)?$` returns `parseInt \|\| 0` for `1d8+1d6+5` | Multi-die pools (`Combat.tex`, `DicePool`) | **Bug** (fix Step 1) |
| `d10` explosions | `dice.ts` L3 explodes once on literal `10` only | Explode on `10` (+ _Primed_/expanded range, capped at 2; `sickened` suppresses; `Combat.tex` L39–41, `Reference.tex` L291–321) | **Bug / Gap** (fix Step 1) |
| Weapon tags & plural shorthand | `weapons.ts` L55 strips `Light`/`Heavy`/`Versatile Grip`; plural weapons (`fists`, `smallswords`, `claws`) double dice/acc without `-3` Dual Strike penalty | Dual Strike & Power rules need raw tags (`Combat.tex` L619–640) and canonical Dual Strike math (e.g., two non-Light `fist` weapons take `-3` accuracy) | **Bug / Gap** (add `getRawWeaponTags` & expand plurals in Step 2) |
| Stamina cost & `parseAttackEffect` mutation | `ability.staminaCost` is boolean; maneuvers encode costs in `ability.cost` text; `parse_attack_effect.ts` L41 mutates `ability.weapon` in place | Numeric stamina costs from `cost` + `staminaCost` (0 for monsters); zero mutation of `ActiveAbility` | **Bug / Gap** (fix in `ability_adapter.ts` Step 2) |
| Accuracy formula | `combat_turn.ts` L214 uses `attacker.accuracy + attack.accuracyModifier`; `getWeaponAccuracy` unused (L8) | `Base (Standard/Brawling) + WeaponAccuracy + accuracy_with_strikes + AttackModifier + ScalingAccuracy` (`combat-math.md` §3) | **Bug** (fix Step 2) |
| Multi-defense | `combat_turn.ts` L224 averages `defenses` (`sum / len`) | Must hit ALL listed defenses → `Math.max(...)` (`active_abilities.ts` L132) | **Bug** (fix Step 2) |
| Outcome order & multi-crits | `combat_turn.ts` L226–244 only checks `×2` crit; no crit-only accuracy | `Miss → Crit → Hit` order; crit-only bonuses cannot turn miss→hit; `+10` per increment (`×2`, `×3`, `×4`; extra dice rolled; `Combat.tex` L13–36) | **Bug / Gap** (fix Step 2) |
| `halfOnMiss` / `Impact` | `combat_turn.ts` L237 returns `0` on `Miss` | Half damage on miss (`floor(max(1, dmg)/2)`), `Impact` `≤ 5` (`≤ 8` dual); negated by `Resistant` (`Combat.tex` L20, `Equipment.tex` L333, `Reference.tex` L314) | **Bug** (fix Step 2) |
| Extra dmg / penalties | Not modeled | Extra dmg once/roll/creature (excluded from poisons/flings/DoTs); penalties before doubling/halving; min `1` on hit before defender effects (`Combat.tex` L84–109) | **Gap** (fix Step 2) |
| Tag defenses | Not modeled (`creature.ts` stores LaTeX macros like `\atCreation`) | `Resistant` `+4` def & no half-on-miss; `Vulnerable` `-4` def & overrides `Resistant`; `Steeled` no extra crit dmg; `Immune` (`Reference.tex` L265–356) | **Gap** (fix Step 2) |
| PC death vs. Vital Wounds | `combat_turn.ts` L254 kills PCs at `HP ≤ 0` | Monsters drop at `HP ≤ 0`; PCs take Vital Wounds per `floor(maxHP/2)` below `0`, roll `1d10 - 2*priorVW` sequentially, reset neg HP at turn start (`Combat.tex` L113–176) | **Bug / Gap** (fix Step 3) |
| Sheet & RNG hygiene | `combat_turn.ts` L308/339/361 mutate sheets; `combat_scenario.ts` L195/253/290 mutate `simulatorAttacks` & call `Math.random` | Isolated fight-local state + seeded RNG everywhere | **Bug** (fix Step 3) |
| Fear, Goad & Grapple | Not modeled in simulator (`sheet_worker.ts` L1686–1703 already matches `.tex`) | `frightened` `-2` Mental & `-2` acc vs source; `panicked` `-4` Mental & cannot target source; `goaded` `-2` acc vs non-sources (all break on source defeat); `grappled` `-2` Armor/Reflex & 1 hand occupied (`Reference.tex` L229–289) | **Gap** (fix Step 4) |
| Action economy & Stamina | `combat_turn.ts` L74 only runs `elite`/`standard`; no Stamina | `standard`/`move`/`minor`/`free`/`elite`; non-regen Stamina `-1..-4`, `-5` unconscious; `Desperate Exertion` non-cost `-2` (`resources.tex` L11–36, `Combat.tex` L686–701) | **Gap** (fix Step 5) |
| Reactive attacks | Not modeled | No mods, no `empowered`/`focused`/`maximized`/`primed`/`Desperate Exertion`/`Sweeping`, shared roll multi-target, no chaining (`Glossary.tex` L598–604, `Combat.tex` L729–739) | **Gap** (fix Step 5) |
| Existing combat tests | `combat_scenario.test.ts` L261/286, `cooldown_simulation.test.ts` L78, `combat_targeting.test.ts` L54 assume old math/`FightState` | Canonical math (multi-crits, `weaponAccuracy`, `Math.max` defenses) & new `FightState` | **Intentional old tests** (update Step 3) |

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
/**
 * Additive partition invariant:
 *   baseDamage + power + extraDice + extraFlat + damagePenalties
 *   + critBonus + featBonus + archetypeBonus + buffDebuffDelta + halfOnMiss === finalDamage
 * explosionBonus is an orthogonal counterfactual delta (actualDamage - damageWithoutExplosionBonus),
 * never summed with the additive fields above.
 */
export interface DamageBreakdown {
  baseDamage: number; power: number; extraDice: number; extraFlat: number; damagePenalties: number;
  multipliers: DamageMultiplier[]; critBonus: number; explosionBonus: number;
  featBonus: number; archetypeBonus: number; buffDebuffDelta: number; halfOnMiss: number; finalDamage: number;
}
```

### §2.2 Snapshots & Isolated Fight State (`typescript/src/combat/combat_types.ts`)

Imports: `RiseDefense` (`@src/core_mechanics/attributes`), `RiseAbilityDefinitionTag`, `RiseEffectTag`, `RiseSize` (`@src/character_sheet/rise_data`), `WeaponTag` (`@src/equipment/types`), `DicePool` (`@src/core_mechanics/dice_pool`), `ActiveAbilityDurationType`, `ActiveAbilityRank`, `ActiveAbilityUsageTime`, `ParsedDebuff` (`@src/abilities/active_abilities`), `TargetSelectionLogic` (`@src/character_sheet/creature`).

```ts
export type StaminaPolicy = 'spendNone' | 'spendToHalf' | 'spendToZero' | 'burnNegative' | 'reserve';
export type RangeBand = 'adjacent' | 'short' | 'medium' | 'long' | 'distant';
export interface SimHints {
  staminaPolicy?: StaminaPolicy;     // Default: 'spendToHalf'
  staminaReserve?: number;           // Used when staminaPolicy === 'reserve'
  priorityTags?: RiseEffectTag[];
  prebuffAbilityNames?: string[];
  allowDesperateExertion?: boolean;  // Always false when staminaPolicy === 'spendNone'
  preferDualStrike?: boolean;
}
export interface WeaponSnapshot {
  readonly name: string; readonly accuracy: number; readonly damageDice: DicePool; readonly powerMultiplier: 0.5 | 1;
  readonly rawTags: readonly WeaponTag[]; readonly isHeavy: boolean; readonly isLight: boolean;
  readonly isImpact: boolean; readonly isKeen: boolean; readonly isRanged: boolean;
  readonly isProjectile: boolean; readonly isThrown: boolean; readonly isNatural: boolean;
  readonly sweepingCount: number; readonly enhancementBonus: number; readonly critAccuracyBonus: number;
}
/** Lowercase, LaTeX-stripped tag/debuff sets. */
export interface TagDefenseMap {
  readonly immune: ReadonlySet<string>;
  readonly resistant: ReadonlySet<string>;
  readonly vulnerable: ReadonlySet<string>;
}
export interface CombatantSnapshot {
  readonly id: string; readonly name: string; readonly teamName: string;
  readonly isMonster: boolean; readonly elite: boolean; readonly level: number; readonly rank: ActiveAbilityRank;
  readonly size: RiseSize; readonly dexterity: number; readonly hasShield: boolean;
  readonly maxHp: number; readonly injuryPoint: number;
  readonly maxStamina: number; readonly maxAttunementPoints: number;
  readonly baseAccuracy: number; readonly brawlingAccuracy: number; readonly strikeAccuracyBonus: number;
  readonly mundanePower: number; readonly magicalPower: number;
  readonly defenses: Readonly<Record<RiseDefense, number>>; readonly weaponDiceIncrement: number;
  readonly vitalRollsBonus: number; readonly speed: number; readonly tagDefenses: TagDefenseMap;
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
export interface DprAttribution {
  baseDamage: number; power: number; extraDice: number; extraFlat: number; damagePenalties: number;
  critBonus: number; explosionBonus: number; featBonus: number; archetypeBonus: number;
  buffDebuffDelta: number; halfOnMiss: number; totalDamage: number;
}
export interface TeamFightStats {
  initialTotalHp: number; attacks: number; hits: number; targetAttempts: number; actionHits: number;
  dpr: DprAttribution; vitalWoundsTaken: number;
}
/** Backward-compatible extension of existing CombatSimulationResult (re-exported by combat_scenario.ts). */
export interface CombatSimulationResult {
  averageTurns: number; winRates: Record<string, number>; averageHpPercentRemaining: Record<string, number>;
  averageHitRates: Record<string, number>; actionHitRates: Record<string, number>; targetHitRates: Record<string, number>;
  averageDprByTeam?: Record<string, DprAttribution>; averageVitalWoundsByTeam?: Record<string, number>; seed?: number;
}
/** Isolated fight-local state (zero global Creature/sheet mutations). Snapshots are deeply readonly and shared across iterations. */
export interface FightState {
  readonly snapshots: Readonly<Record<string, CombatantSnapshot>>;
  combatants: Record<string, CombatantRuntimeState>;
  teamOrder: string[]; aliveIdsByTeam: Record<string, string[]>;
  teamStats: Record<string, TeamFightStats>;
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
  impactMissThreshold: 0 | 5 | 8; critAccuracyBonus: number; isLightCombined: boolean; isSubdual: boolean;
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
  isProjectile: boolean; useHigherPower?: boolean;
  defenses: RiseDefense[]; areaRank: number | null; tags: RiseAbilityDefinitionTag[]; rank: ActiveAbilityRank;
  weaponAccuracy: number; scalingAccuracyBonus: number; accuracyModifier: number; critAccuracyBonus: number;
  /** Un-multiplied base dice (weapon dice for strikes; full DR pool for spells with powerMultiplier = 0). */
  damageDice: DicePool; weaponMultiplier: number; globalMultiplier: number; powerMultiplier: number;
  extraDamageDice: DicePool; extraDamageFlat: number; isIndirectDamage: boolean; isSubdual: boolean;
  halfOnMiss: boolean; impactMissThreshold: 0 | 5 | 8; sweepingCount: number; cooldown: number; staminaCost: number;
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

### §2.5 Unified Attack Context & EV Scoring (`combat_context.ts`, `action_ai.ts`)

```ts
/** Single source of truth consumed identically by combat_turn.ts and action_ai.ts. */
export interface DerivedAttackContext {
  accuracyModifiers: ModifierEntry[]; defenseModifiers: ModifierEntry[];
  critOnlyBonus: number; explosionPredicate: ExplosionPredicate;
  rollMode: 'normal' | 'focused' | 'distracted';
  extraDamageFlat: number; extraDamageDice: DicePool; damagePenalties: number;
  isMaximized: boolean; isSteeled: boolean; isImmune: boolean; isResistant: boolean; isVulnerable: boolean;
  dazzledMissChance: number; /* 0.2 for targeted attacks while dazzled, else 0 */
  cannotTarget: boolean;     /* true when panicked vs fear source */
}
export interface ScoredAction { action: AttackActionSpec; targetIds: string[]; expectedValue: number; useDesperateExertion: boolean; useDualStrike: boolean; }
```

---

## §3 Ordered Steps

### Phase 2a — Session 1 (Dice, Core Combat Math, Ability Adapter, Isolated State & Vital Wounds)

#### Step 1: Seeded PRNG, Direct `DicePool` Rolling, Compound Parser & 2-Explosion `d10`
- **Contracts:** `§2.1` (`SeededRng`, `ExplosionPredicate`, `D10RollResult`, `DiceRollResult`)
- **Files:** `typescript/src/combat/dice.ts`, `typescript/src/combat/dice.test.ts` (new)
- **Worker Gate:** `npx.cmd vitest run src/combat/dice.test.ts`
- **Wave / Final Gate:** None (`inline`)
- **Model:** `inherit`
- [ ] Implement deterministic `createSeededRng(seed: number): SeededRng` (mulberry32). Keep optional `rng` param defaulting to `Math.random`-backed adapter only in `dice.ts` standalone helpers until Step 3 removes defaults from combat hot path.
- [ ] Replace `rollD10(exploding)` internals with `rollD10WithPredicate(rng, predicate?: ExplosionPredicate): D10RollResult` capped at `maxExplosions = 2` (up to 3 total `d10`s), honoring distinct `firstDie` vs. `bonusDie` predicates and `suppressed` (for `sickened` / Votive). Keep `rollD10(exploding: boolean, rng?: SeededRng)` wrapper for transitional compatibility.
- [ ] Add `rollDicePool(pool: DicePool, rng: SeededRng, options?: { maximized?: boolean; diceMultiplier?: number }): DiceRollResult` rolling `pool.dice` directly (applying `pool.multiplier * diceMultiplier` extra dice rolls for faithful crit variance, plus `pool.weak` halving `flatModifier` only via `Math.floor(flatModifier * multiplier * 0.5)` matching `DicePool.calcFlatModifier()` without `.toString()`).
- [ ] Upgrade `rollDice(expression: string, rng?: SeededRng)` to parse compound expressions (`1d8+1d6+5`, `2d6-1`, `3`, negative modifiers) instead of silently falling back to `parseInt || 0`.
- [ ] Unit tests in `dice.test.ts`: fixed-seed determinism; `rollD10WithPredicate` default `10` only, _Primed_ first-die-only, `7+`/`8+` weapon range, Rogue `1`/`2`, Paladin _Chaos_ bonus-die-only, `sickened` suppression, hard 2-explosion cap (3 rolls max); `rollDicePool` with `multiplier`/`diceMultiplier`/`maximized`/`weak`; compound `rollDice('1d8+1d6+5')` and negative modifier parsing.

#### Step 2: Canonical Combat Types, Raw Weapon Tags, `AbilityAdapter` & Core Combat Math
- **Contracts:** `§2.1` (`DamageBreakdown`, `DamageMultiplier`), `§2.2` (`CombatantSnapshot`, `WeaponSnapshot`, `TagDefenseMap`, `SimHints`, `VitalWoundState`, `StaminaState`, `AttunementEntry`, `CombatantRuntimeState`, `FightState`), `§2.3`, `§2.4`
- **Files:** `typescript/src/combat/combat_types.ts` (new), `typescript/src/combat/combat_math.ts` (new), `typescript/src/combat/ability_adapter.ts` (new), `typescript/src/combat/combat_math.test.ts` (new), `typescript/src/combat/ability_adapter.test.ts` (new), `typescript/src/monsters/weapons.ts` (add `getRawWeaponTags` helper only), `typescript/src/character_sheet/creature.ts` (3-line `attunement_points` getter only)
- **Worker Gate:** `npx.cmd vitest run src/combat/combat_math.test.ts src/combat/ability_adapter.test.ts` + `npx.cmd tsc --noEmit`
- **Wave / Final Gate:** None
- **Model:** `inherit`
- [ ] Add `'attunement_points'` to `NumericCreatureProperty` and `public get attunement_points()` in `typescript/src/character_sheet/creature.ts` (targeted slice edit — do NOT rewrite file).
- [ ] Add `getRawWeaponTags(weaponName: MonsterWeapon): readonly WeaponTag[]` in `typescript/src/monsters/weapons.ts` returning unfiltered `STANDARD_WEAPONS` tags (preserving `'Light'`, `'Heavy'`, `'Versatile Grip'`, `'Projectile'`, `'Thrown'`, `'Sweeping'`, `'Impact'`, `'Keen'`, `'Subdual'`).
- [ ] Create `typescript/src/combat/combat_types.ts` exporting all `§2.2`–`§2.4` contracts (including `DprAttribution`, `TeamFightStats`, `CombatSimulationResult`) cleanly with zero circular imports.
- [ ] Keep `combat_math.ts` 100% pure (zero imports of `Creature` or `monsters/weapons.ts`):
  - Implement `resolveModifiers(entries: readonly ModifierEntry[]): number` enforcing non-stacking by `sourceKey` (largest bonus / worst penalty wins; `enhancement` uses shared key `'enhancement'`), and `calculation_guidelines.tex` L20–27 min/max rules (sum uncapped modifiers first; apply capped bonuses only up to the lowest `maxTotal`, ignoring a capped bonus entirely if the uncapped total already exceeds its `maxTotal`; apply `minTotal` last), plus `floorAwayFromZero` / `sumUnroundedHalves` (`calculation_guidelines.tex` L49–59).
  - Implement `computeTotalAccuracy(...)`, `resolveDefense(...)` (`Math.max` across listed defenses, plus `Resistant` `+4` / `Vulnerable` `-4` overriding `Resistant` / `Immune`), `evaluateOutcome(total, defense, critOnlyBonus)` (`Miss → Crit → Hit` order; multi-crit count = `floor((total + critOnlyBonus - defense) / 10)` only when `total >= defense`), and `computeDamageBreakdown(...)` (`WeaponMult` dice-only, `GlobalMult` dice+flat+extra, crit increments additive `1 + critCount` rolling extra dice per `Combat.tex` L34 and multiplicative with other doublings—supporting a pre-rolled shared base roll plus per-target extra `critCount` dice on multi-target attacks—extra damage once/roll/creature and suppressed when `isIndirectDamage`, damage penalty before doubling/halving, min `1` on hit before defender effects, `halfOnMiss` / `Impact ≤ 5` / `Impact+ ≤ 8` computing `Math.floor(Math.max(1, preDefenderDamage) / 2)` and negated by `Resistant` or miss-chance failures, `Steeled` zeroes extra crit damage only while preserving `GlobalMult` and non-damage crit effects, strict additive partition summing to `finalDamage`, and orthogonal counterfactual `explosionBonus = actualDamage - damageWithoutExplosionBonus`).
  - Implement `combineDualStrike(primary, secondary, dex, hasShield, isSplitStrike): DualStrikeSpec` per `Combat.tex` L607–660 (`dex >= 2`, no shield, Projectile requires both Projectile, `-3` base, `Light` `+2/+3`, `Heavy` `-1` each, single Power addition using higher multiplier, stacked `Keen+`/`Impact+`, `Subdual` only if both Subdual, `enhancement` non-stacking, Split Strike `×0.5` strike damage).
- [ ] Implement `ability_adapter.ts` (owning all `Creature` / `weapons.ts` / `parseAttackEffect` bridging):
  - `normalizeTagString(raw: string): string` (stripping LaTeX macros `\at...`, `\glossterm{...}`, whitespace, lowercasing) and `snapshotCreature(creature: Creature, teamName: string, actions: AttackActionSpec[], simHints?: SimHints): CombatantSnapshot` populating `dexterity`, `hasShield`, `isMonster` (`isMonsterRole(creature.base_class)`), `baseAccuracy`, `brawlingAccuracy`, `strikeAccuracyBonus`, `maxAttunementPoints`, `vitalRollsBonus` (`creature.vital_rolls`), normalized `ReadonlySet<string>` `TagDefenseMap`, and `weapons` via `getRawWeaponTags`, `getWeaponAccuracy`, `getWeaponDamageDice`, `getWeaponPowerMultiplier`—**expanding any legacy plural weapon (`smallswords`, `claws`, `talons`, `darts`, `fists`) into two singular `WeaponSnapshot` entries** and adding `creature.getSizeBasedSweepingTag()` to weapon `sweepingCount`.
  - `adaptActiveAbilityToActionSpec(ability, creature, weapons)` and `adaptDefaultAttackToActionSpec(attack, creature)`: shallow-clone `ability` before delegating non-strike DR/defenses/cooldown/areaRank/debuffs to `parseAttackEffect` (zero mutation of `ability.weapon`); infer weapon cleanly for multi-weapon & unarmed (`fists`) creatures and normalize plural-weapon strikes to the singular weapon so Dual Strike flows through `combineDualStrike()`; parse numeric `staminaCost` from both boolean `ability.staminaCost` and `ability.cost` LaTeX text (ignoring `"optional"` / `"from the target"`, and setting `staminaCost = 0` when `isMonster`); read `ability.tags`, `ability.scaling` (`accuracy`/`double_accuracy`), `ability.type`, raw weapon tags (`Impact`/`Keen`/`Sweeping`/`Projectile`/`Subdual`), brawling detection; and decompose strike damage into `{ damageDice, weaponMultiplier, globalMultiplier, powerMultiplier, extraDamageFlat }` without double-baking pre-computed power/multipliers.
- [ ] Unit tests in `combat_math.test.ts` and `ability_adapter.test.ts`: non-stacking `enhancement` & same-name; max/min cap order (including uncapped total already above `maxTotal` ignoring capped bonus); floor rounding on negative numbers (`-2.5 → -3`) and unrounded twin halves (`5/2 + 5/2 = 5`); full accuracy formula; multi-defense AND-check (`max`); `Miss → Crit → Hit` blocking `Keen`/`Honed` miss-to-hit; double/triple crit (`×3`/`×4` rolling extra dice, including multi-target shared base roll + per-target crit extra dice) + double-damage maneuver (`×4`/`×6`); `halfOnMiss` (including `1 → 0`) vs `Resistant` vs `Vulnerable` vs miss-chance failure; `Impact` (miss by 5 vs 6) & `Impact+` (miss by 8 vs 9); `Steeled` (removes crit damage while preserving `GlobalMult`) & `Immune` (including LaTeX macro tag normalization); extra damage excluded from DoT/poison/fling; damage penalty before crit doubling; min `1` damage on hit; additive `DamageBreakdown` sum invariant + orthogonal counterfactual `explosionBonus`; Dual/Split Strike math matching `Combat.tex` L641–654 examples (including non-Light two `fist` weapons taking `-3`); `ability_adapter` strike decomposition parity, zero mutation of input `ActiveAbility`, plural weapon expansion (`smallswords` → 2× `smallsword`, `fists` → 2× `fist`), `ability.cost` stamina parsing (0 for monsters), and preservation of `tags`, `scaling`, `Impact`/`Keen`, and size-based `Sweeping`.

#### Step 3: Vital Wounds, Isolated `FightState` Cutover & 200-Fight Perf Check
- **Contracts:** `§2.2` (`VitalWoundState`, `VitalWoundEffect`, `FightState`), `§2.3`, `§2.5`
- **Files:** `typescript/src/combat/vital_wounds.ts` (new), `typescript/src/combat/vital_wounds.test.ts` (new), `typescript/src/combat/combat_turn.ts`, `typescript/src/combat/combat_scenario.ts`, `typescript/src/combat/combat_targeting.ts`, `typescript/src/combat/combat_turn.test.ts`, `typescript/src/combat/combat_debuffs.test.ts`, `typescript/src/combat/combat_targeting.test.ts`, `typescript/src/combat/cooldown_simulation.test.ts`, `typescript/src/combat/combat_scenario.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/combat/vital_wounds.test.ts src/combat/combat_turn.test.ts src/combat/combat_debuffs.test.ts src/combat/combat_targeting.test.ts src/combat/cooldown_simulation.test.ts src/combat/combat_scenario.test.ts`
- **Wave / Final Gate:** Phase 2a Exit: negative `rg` gate + `npm.cmd run test` + 200-fight perf sanity script (`< 1.5s`)
- **Model:** `inherit`
- [ ] Implement `vital_wounds.ts`: `applyPcDamageWithVitalWounds(combatant, snapshot, damage, isSubdual, rng)` computing threshold crossings (`1 + floor(|hp| / max(1, floor(maxHp/2)))` for `hp < 0`), rolling sequentially `1d10 - 2 * combatant.vitalWounds.wounds.length + snapshot.vitalRollsBonus` per new threshold (no explosion, no _Desperate Exertion_; `'none'` on `10+` still appends to `wounds[]`), applying all `Combat.tex` L160–175 table effects (stacking duplicates; `max_stamina_minus_2` reduces `stamina.effectiveMax` and clamps `stamina.current = Math.min(stamina.current, stamina.effectiveMax)`; marking `defeated = true` on `immediate_death`, `dying`, or `unconscious_while_injured` while `hp <= injuryPoint`), `getVitalWoundModifiers(wounds)` returning pure stacked `{ accuracy, defenses, speed }` penalties (consumed in Step 3 and Wave 5 `combat_context.ts`), `resetNegativeHpAtTurnStart(combatant)` resetting negative HP & threshold counter to `0`, and Subdual damage redirecting each vital wound to a **non-cost** `-3` Stamina reduction (triggering unconscious/`defeated` at `<= -5`; `Combat.tex` L136–140). Evaluate `triggeredInjury` (`hp <= snapshot.injuryPoint`) **after** subtracting attack damage (`Combat.tex` L117–120).
- [ ] Refactor `combat_scenario.ts`, `combat_turn.ts`, and `combat_targeting.ts` to build `CombatantSnapshot` **once per `CombatScenario.simulate()`** (using `ability_adapter.ts`), re-export `CombatSimulationResult` from `combat_types.ts`, and run each iteration on isolated fight-local `FightState` (`teamStats: Record<string, TeamFightStats>`) with seeded `rng` (accepting optional `{ seed?: number }` on `simulate(iterations, verbose, options)` and `initializeFightState(verbose, seed)`). Thread `rng` into `determineTeamInitiative()` (seeded Fisher-Yates tie-break) and replace `Math.random().toString(36)` in `cloneMonster`/`createCreature` with a monotonic counter. Keep interim debuff/targeting glue minimal in a small helper until Phase 2b swaps in `combat_context.ts`/`effects.ts`/`action_ai.ts`.
- [ ] Update affected tests for new `FightState` shape & canonical math: `combat_turn.test.ts` (L233 assert `FightState` effect instead of `getSheetForTesting()`), `combat_debuffs.test.ts`, `combat_targeting.test.ts` (read `state.combatants[id].hp`), `cooldown_simulation.test.ts` (re-baseline L78 for multi-crits), and `combat_scenario.test.ts` (**provisional** Phase 2a re-baseline for `weaponAccuracy`, `Math.max` defenses, multi-crits, plural-weapon expansion, and `halfOnMiss`; Step 6b establishes the canonical Phase 2 baseline).
- [ ] Unit tests in `vital_wounds.test.ts`: monster dies at `HP ≤ 0`; PC survives `HP = 0`, gains 1 VW at `-1`, 2nd VW crossing `-floor(maxHp/2)` with sequential `-2*prior` penalty, `'none'` on `10+` still increments prior VW count, no duplicate VW inside same bucket, resets at turn start so dropping below `0` again inflicts new VW; `maxHp = 1` divide-by-zero guard; `≤ -6` immediate death; `0..-5` dying (`defeated`); `1` unconscious while injured (`defeated`); `4` reduces `effectiveMax` stamina by `2`; stacking duplicate `-1 accuracy` wounds; subdual redirects VW to non-cost `-3` stamina (including `-5` unconscious).
- [ ] **Negative `rg` gate** (must return 0 matches):
  `rg -n "setProperties|setCurrentCharacterSheet|simulatorAttacks\s*=" typescript/src/combat/combat_turn.ts typescript/src/combat/combat_scenario.ts typescript/src/combat/combat_targeting.ts typescript/src/combat/combat_math.ts typescript/src/combat/vital_wounds.ts typescript/src/combat/ability_adapter.ts`
  and `rg -n "Math\.random" typescript/src/combat/combat_turn.ts typescript/src/combat/combat_scenario.ts typescript/src/combat/combat_targeting.ts typescript/src/combat/combat_math.ts typescript/src/combat/vital_wounds.ts typescript/src/combat/ability_adapter.ts`
- [ ] **Perf sanity check:** Run a one-shot `tsx` eval simulating 200 fights of Level 11 standard party vs. 4 monsters with fixed seed and confirm runtime `< 1.5s` and byte-identical repeat run.

---

### Phase 2b — Session 2 (Effects & Hooks, Action Economy & Stamina Policies, PMF EV AI & Full Integration)

#### Step 4: Canonical Buffs, Debuffs, Conditions, DoTs, Precedence & `dispatchHooks`
- **Contracts:** `§2.2` (`CombatantRuntimeState`), `§2.3` (`CombatHookKind`, `CombatHookEffect`), `§2.4` (`EffectId`, `ActiveEffect`, `ActiveEffectDuration`)
- **Files:** `typescript/src/combat/effects.ts` (new), `typescript/src/combat/effects.test.ts` (new)
- **Worker Gate:** `npx.cmd vitest run src/combat/effects.test.ts`
- **Wave / Final Gate:** Wave 4 batched typecheck + targeted tests (`Step 4` + `Step 5` disjoint)
- **Model:** `inherit`
- [ ] Implement `applyEffect(state, targetId, effect)`: tracks duplicate condition instances separately (effects do not stack per `calculation_guidelines.tex` L12–13); enforces **"most recent takes precedence"** for conflicting `sourceKey` entries (`Combat.tex` L1233–1240); clears `exposed` on next attack or start of target's turn (`Reference.tex` L221–222); respects tag/debuff `immune`.
- [ ] Implement `deriveEffectModifiers(combatant, snapshot, targetId, isReactive, isRangedNonAdjacent)` encoding exact `Reference.tex` rules: `braced`, `shielded`, `fortified`, `empowered` (`+rank` extra dmg, disabled if reactive), `focused` (reroll, disabled if reactive), `honed` (`+4` crit acc), `maximized` (max dmg, disabled if reactive), `primed` (auto-explode 1st die, disabled if reactive), `steeled`, `exposed` (`-4` all def), `sickened` (no explode, `-rank` dmg penalty), `dazed`/`confused` (`-2` all def, non-stacking), `grappled` (`-2` Armor/Reflex, 1 hand occupied blocking Heavy/Dual Strikes for humanoids), `prone` (`-2` Armor/Reflex, `+4` vs non-adjacent ranged), `slowed` (`-2` Armor/Reflex), `frightened` (`-2` Mental AND `-2` acc vs source, non-stacking with `panicked`), `panicked` (`-4` Mental AND `cannotTargetIds` includes source), `goaded` (`-2` acc vs non-source), `dazzled` (`20%` miss chance on targeted attacks only, i.e. `areaRank === null`), `distracted` (roll twice keep lower), `unaware` (`-4` all def, non-stacking with `unsteady`), `unsteady` (`-2` acc/Armor/Brawn/Reflex).
- [ ] Implement `clearSourceBoundEffects(state, defeatedId)` breaking `frightened`, `panicked`, and `goaded` effects whose `sourceId === defeatedId` (`Reference.tex` L232, L238, L287).
- [ ] Implement `tickStartOfTurnEffects`, `tickEndOfTurnEffects` (source-linked `fixed` expiration, DoTs `bleed`/`burn`/`corrode` at end of afflicted creature's turn without extra damage!), and `removeConditions(combatant, count)` (removing `condition` instances only).
- [ ] Implement minimal `dispatchHooks(state, actorId, targetId, trigger, hooks)` executing serializable `CombatHookEffect` payloads (`apply_effect`, `extra_damage`, `expand_explosion`, `crit_accuracy`, `dot`, `modify_stamina`, `repeat_attack`) so Phase 5 compiled abilities plug directly into a tested dispatcher.
- [ ] Unit tests in `effects.test.ts`: `empowered`/`focused`/`maximized`/`primed` suppressed on reactive attacks; `exposed` auto-clears after 1 attack AND at turn start; `dazed` + `confused` do not stack; duplicate conditions require 2 removals; `frightened` `-2` Mental AND `-2` acc vs source only; `panicked` `-4` Mental AND blocks targeting source; `goaded` `-2` acc vs non-source only; `clearSourceBoundEffects` breaks `frightened`/`panicked`/`goaded` on source defeat; `grappled` applies `-2` Armor/Reflex and blocks Heavy/Dual Strikes; `sickened` suppresses explosions & subtracts `rank` before crit doubling; DoT ticks at end of afflicted turn without extra damage; "most recent takes precedence" replaces older conflicting effect; `dispatchHooks` executes each `CombatHookEffect` variant cleanly.

#### Step 5: Action Economy, Full `StaminaPolicy`, Engagement, Attunement/Sustain & Reactive Attacks
- **Contracts:** `§2.2` (`StaminaState`, `StaminaPolicy`, `AttunementEntry`, `RangeBand`), `§2.4` (`ReactiveAttackContext`, `ReadiedReaction`)
- **Files:** `typescript/src/combat/action_economy.ts` (new), `typescript/src/combat/action_economy.test.ts` (new)
- **Worker Gate:** `npx.cmd vitest run src/combat/action_economy.test.ts`
- **Wave / Final Gate:** Wave 4 batched typecheck + targeted tests (`Step 4` + `Step 5` disjoint)
- **Model:** `inherit`
- [ ] Implement Stamina rules (`resources.tex` L11–36) & full `StaminaPolicy`:
  - `canPayStaminaCost(stamina, cost, policy = 'spendToHalf', reserve = 0)`: never regenerates; monsters `effectiveMax = 0`; cannot pay a _cost_ that drops to `<= -5`; `'spendNone'` rejects all `cost > 0`; `'spendToHalf'` requires `current - cost >= Math.ceil(effectiveMax / 2)`; `'spendToZero'` requires `current - cost >= 0`; `'reserve'` requires `current - cost >= reserve`; `'burnNegative'` allows down to `-4`.
  - `canUseDesperateExertion(stamina, policy, allowFlag)`: false if `policy === 'spendNone'` or `allowFlag === false`; otherwise obeys policy floor (with `'burnNegative'` permitting drop to `-5`).
  - `spendStaminaCost(combatant, cost)` updating `-1..-4` penalty; `applyNonCostStaminaLoss(combatant, amount)` (for _Desperate Exertion_ `-2` post-resolution and `Subdual` `-3`) allowing drop to `<= -5` and setting `unconscious` + `defeated = true`.
- [ ] Implement turn-action budgeting (`standard`, `move`, `minor`, unlimited `free`, monster `elite`), `Ready Reaction` consuming `standard`, and deterministic non-grid engagement helpers:
  - `initializePositioning(state)`: combatants start at `rangeBand = 'short'`, `engagedWithIds = []`.
  - `tryStandUpFromProne(state, actorId)`: consumes `turnActions.move` to remove `prone` unless `grappled` (`Reference.tex` L309).
  - `tryEngageMeleeTarget(state, actorId, targetId)`: consumes `turnActions.move` whenever engaging a non-adjacent target (turn 1 OR re-engaging after a previous target is defeated), sets both to `rangeBand = 'adjacent'` and adds mutual `engagedWithIds`; `clearEngagementOnDefeat(state, defeatedId)`.
  - `isProjectilePenaltyActive(attacker, targetId)` (`attacker.engagedWithIds.includes(targetId)` per `Equipment.tex` L353—only against adjacent targets, not distant foes) and `isProneRangedBonusActive(attacker, target, targetId, action)` (`action.isRanged && !attacker.engagedWithIds.includes(targetId)`).
- [ ] Implement `Attune` (1 pt) / `Attune (deep)` (2 pts, `lockedUntilShortRest = true`) / `Sustain (minor|standard)` (`Combat.tex` L1269–1334): enforcing point budget, single instance per ability name, and start-of-turn auto-dismiss when Sustain action is not paid.
- [ ] Implement `executeReactiveAttack(state, attackerId, targetIds, action, ctx: ReactiveAttackContext)`: enforces no modification, no `empowered`/`focused`/`maximized`/`primed`, no _Desperate Exertion_, no `Sweeping` extra targets, shared `D10RollResult` for multi-target same-ability reactions, and no chaining (`depth === 1` blocks further reactions; `Glossary.tex` L598–604, `Combat.tex` L729–739). (Engine-ready for Phase 5; Phase 2 AI does not proactively choose `Ready Reaction`.)
- [ ] Unit tests in `action_economy.test.ts`: stamina never regenerates; negative penalty `-1..-4` applies to accuracy; all 5 `StaminaPolicy` modes (`spendNone`, `spendToHalf`, `spendToZero`, `burnNegative`, `reserve`) including `Desperate Exertion` gating; paying cost that reaches `-5` rejected; non-cost `-2`/`-3` triggers unconscious & `defeated` at `-5`; melee move-to-engage & re-engagement after target defeat; `tryStandUpFromProne` blocked while `grappled`; `Projectile -4` applies only against adjacent target (not distant targets) and `Prone +4` toggles vs non-adjacent ranged; `Attune (deep)` reserves 2 pts without mid-fight refund; `Sustain (minor)` auto-dismisses if unpaid; `ReactiveAttackContext` strips buffs/Sweeping/Desperate Exertion, shares roll across multi-targets, and blocks reactive-on-reactive chaining.

#### Step 6a: Unified `combat_context.ts` & Memoized Discrete-PMF Per-Target EV Action AI
- **Contracts:** `§2.5` (`DerivedAttackContext`, `ScoredAction`)
- **Files:** `typescript/src/combat/combat_context.ts` (new), `typescript/src/combat/combat_context.test.ts` (new), `typescript/src/combat/action_ai.ts` (new), `typescript/src/combat/action_ai.test.ts` (new)
- **Worker Gate:** `npx.cmd vitest run src/combat/combat_context.test.ts src/combat/action_ai.test.ts` + `npx.cmd tsc --noEmit`
- **Wave / Final Gate:** None
- **Model:** `inherit`
- [ ] Implement `combat_context.ts`: `deriveAttackContext(state, attackerId, targetId, action, isReactive): DerivedAttackContext` unifying snapshot stats, `getVitalWoundModifiers()`, Stamina negative penalty, `isProjectilePenaltyActive(attacker, targetId)` / `isProneRangedBonusActive(...)`, and `deriveEffectModifiers()` (including tag defenses, `dazzled` targeted-only miss chance, `panicked` exclusions, `ExplosionPredicate`, and roll mode).
- [ ] Implement `buildD10Pmf(predicate: ExplosionPredicate, rollMode: 'normal' | 'focused' | 'distracted'): readonly number[]` computing the exact discrete probability mass function over capped-`d10` totals (`1..30`, transforming via CDF for `focused` max-of-2 / `distracted` min-of-2), **memoized by predicate signature** into fixed-length `Float64Array(31)` / `readonly number[]` arrays (zero per-target `Map` allocations in the hot loop).
- [ ] Implement `scoreActionForTargets(state, attackerId, action, candidates): ScoredAction` consuming `deriveAttackContext()` for each candidate target (respecting `cannotTarget` and `dazzledMissChance`) by weighting each PMF roll outcome through `combat_math.ts`'s `evaluateOutcome()` and expected-damage math—covering `max(defenses)`, `resistant`/`vulnerable`/`steeled`/`immune`, `injured` conditional effects, `halfOnMiss`/`Impact` near-miss EV, multi-crit & 2-explosion EV, active buffs/debuffs (`empowered`/`focused`/`honed`/`maximized`/`primed`/`exposed`/`sickened`), `Projectile -4` / `Prone +4`, single-vs-Dual/Split Strike option when eligible (`weapons.length >= 2`, `dex >= 2`, no shield, not `grappled`—including expanded plural pairs like Rogue `smallsword`×2 and Monk `fist`×2), `StaminaPolicy` cost-benefit, and simple prebuff / generator → payoff ordering.
- [ ] Unit tests in `combat_context.test.ts` and `action_ai.test.ts`: `deriveAttackContext` composes Vital Wound penalties + negative Stamina + engagement (`Projectile -4` per-target / `Prone +4`) + effects without drift; PMF sums to `1.0` across normal, `primed`, `sickened`, `focused`, and `distracted` and returns cached arrays; prefers `Vulnerable` target over higher-HP neutral target; skips `Immune` and `panicked`-source targets; prioritizes `injured`-gated execute/debuff when target is injured; respects all 5 `StaminaPolicy` modes (`spendNone` vs `spendToHalf` vs `spendToZero` vs `burnNegative` vs `reserve`); picks `halfOnMiss`/`Impact` vs ultra-high defense when EV beats zero-on-miss; chooses Dual Strike vs single-weapon strike by EV (including Monk `fist`×2 weighing `-3` accuracy vs `2d6`).

#### Step 6b: Full Engine Integration, DPR Attribution & Phase 2 Exit Gate
- **Contracts:** `§2.2` (`DprAttribution`, `TeamFightStats`, `CombatSimulationResult`), `§2.5`
- **Files:** `typescript/src/combat/combat_turn.ts`, `typescript/src/combat/combat_scenario.ts`, `typescript/src/combat/combat_scenario.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/combat/combat_scenario.test.ts src/combat/cooldown_simulation.test.ts src/combat/combat_targeting.test.ts`
- **Wave / Final Gate:** Full `npm.cmd run verify` + 200-fight perf check + seeded replay invariance + caller smoke (`simulate_fight.ts`)
- **Model:** `inherit`
- [ ] Wire `combat_context.ts` (`deriveAttackContext`), `effects.ts` (including `dispatchHooks` and `clearSourceBoundEffects`), `action_economy.ts` (prone stand-up, melee engagement/re-engagement, stamina policies, Sustain/Attune, turn action budgeting), and `action_ai.ts` into `combat_turn.ts` (keeping a clean `resolveAttack()` pipeline helper separate from turn orchestration, using shared base damage roll + per-target extra crit dice on multi-target attacks) and `combat_scenario.ts`: full turn lifecycle (start-of-turn neg-HP reset + Sustain check + `exposed` clear + cooldown tick → `move` stand-up/engagement / `elite` / `minor` / `standard` / `free` actions → end-of-turn DoTs + source-linked expirations + elite cleanse), recording `DprAttribution` (`baseDamage`, additive partition, counterfactual `explosionBonus`) and `vitalWoundsTaken` via `TeamFightStats` into `CombatSimulationResult`. Canonically re-baseline `combat_scenario.test.ts` for the complete Phase 2 engine.
- [ ] Run full exit gate: `npm.cmd run verify`, 200-fight perf check (`< 1.5s`), seeded replay invariance check across all 7 stock benchmark levels, and smoke test `npx.cmd tsx src/scripts/simulate_fight.ts --team1 "Fighter 5" --team2 "Ankheg" --iterations 50`.
- [ ] Update status of Phase 2 in `combat_simulator_roadmap.md` to `Done` (Coordinator closing step).

---

## §4 Locked Design Decisions

1. **Stamina Policy Set & Default (`§2.2`, Step 5):** Full set `'spendNone' | 'spendToHalf' | 'spendToZero' | 'burnNegative' | 'reserve'`, defaulting stock benchmarks to `'spendToHalf'` (`current - cost >= ceil(effectiveMax / 2)`). `'spendNone'` forbids stamina-cost abilities and _Desperate Exertion_. `ability_adapter.ts` parses numeric stamina cost from both boolean `staminaCost` and `ability.cost` LaTeX text, zeroing stamina costs for monsters.
2. **Bridging `ActiveAbility` → `AttackActionSpec` & Plural-Weapon Expansion (Step 2):** `ability_adapter.ts` owns `snapshotCreature()`, `normalizeTagString()`, and `parseAttackEffect()` bridging (shallow-cloning abilities so `ability.weapon` is never mutated), keeping `combat_math.ts` 100% pure. Legacy plural weapons (`smallswords`, `claws`, `talons`, `darts`, `fists`) are expanded into two singular `WeaponSnapshot` entries on snapshot so the combat engine has zero plural-weapon shortcuts and routes all two-weapon attacks through `combineDualStrike()` and single-vs-dual AI scoring (monster LaTeX generators stay untouched in Phase 2; stock-character plural shorthand retires alongside Phase 4's explicit multi-weapon `CharacterBuildSpec`).
3. **Non-Grid Engagement & Team Initiative (Step 5, §1):** Deterministic lightweight model—combatants start at `'short'`; melee combatants spend a `move` action to engage (`rangeBand = 'adjacent'`), re-engage after target defeat, or stand up from `prone` unless `grappled`; `Projectile -4` applies per adjacent target (`attacker.engagedWithIds.includes(targetId)`). Team-level initiative is intentionally retained in Phase 2 for `CombatScenario` compatibility (documented in §1 Non-Goals).
4. **Unified Attack Context & Acyclic Types (`§2.2`, `§2.5`, Steps 2 & 6a):** `DprAttribution`, `TeamFightStats`, and `CombatSimulationResult` live in `combat_types.ts` (re-exported by `combat_scenario.ts`) to keep imports strictly acyclic. A small `combat_context.ts` in Wave 5 (`deriveAttackContext()`) aggregates snapshot stats + Vital Wounds + Stamina penalty + engagement + active effects for both `combat_turn.ts` and `action_ai.ts`, keeping Wave 4 Steps 4 & 5 100% disjoint.
5. **Phase 5 Hooks & Reactive Attacks (Steps 4–5):** Ship serializable `CombatHookEffect`, minimal tested `dispatchHooks()`, and `executeReactiveAttack()` in Phase 2; reactive attacks are engine-ready for Phase 5 (AI does not proactively choose `Ready Reaction` in Phase 2).
6. **Defeat, Crits, Multi-Target Rolls, Attribution & `halfOnMiss` Floor (Steps 1–3):** Unconscious PCs (Vital Roll `≤ 0`, `1` while injured, or Stamina `≤ -5`) count as `defeated`. Critical hits roll extra dice (`1 + critCount` rolls per `Combat.tex` L34); on multi-target attacks, roll shared base damage once and roll extra `critCount` dice per critting target on top of the shared base roll. `DamageBreakdown`/`DprAttribution` rename `baseWeapon` → `baseDamage` with an exact additive sum invariant to `finalDamage`, while `explosionBonus` is an orthogonal counterfactual delta (`actualDamage - damageWithoutExplosionBonus`). Min-1 floor applies on hits (`Math.max(1, preDefenderDamage)`), `halfOnMiss`/`Impact` computes `Math.floor(Math.max(1, preDefenderDamage) / 2)`, and `dazzled` targeted miss-chance failures bypass `Impact`/`halfOnMiss`.
7. **Memoized PMF EV AI & Step 6 Split (Waves 5–6):** `action_ai.ts` memoizes the discrete capped-`d10` PMF into fixed-length `Float64Array(31)` / `readonly number[]` tables feeding `deriveAttackContext()` + `combat_math.ts` (zero math drift, zero hot-loop `Map` churn), split into Step 6a (`combat_context.ts` + `action_ai.ts` + tests) and Step 6b (full engine integration + canonical test re-baseline + exit gate).

# Monster Explicit Augments & Compiler Scaling Migration

- **Companion Reference (standalone, permanently retained):** [monster_explicit_augments_reference.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/monster_explicit_augments_reference.md)

## §0 Baseline, Session Protocol & Execution Plan

- **Baseline `HEAD`:** `Rise` `2b0e47ac5` (clean working tree).
- **Verified Baseline Gates:** `Set-Location typescript; npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` → all PASS (`eol` 612 files LF, `feats-lock` 89 feats / 428 features / 32 embedded abilities, `typecheck` 0 errors, `lint` 0 errors / 0 warnings).
- **Oversized File Discipline:** Never read or rewrite `creature.ts` (1,947 lines), `ability_adapter.ts` (831 lines), `combat_scenario.ts` (797 lines), or `resolve_monster_ability.ts` (697 lines) whole; use `rg -n` slices only.
- **Worker Handoff Rules:** Omit `monster_explicit_augments_reference.md` from execution worker prompts (Phase 5 reviewers or spike debugging only). Pass exact line ranges and `§2` contract snippets inline; ban re-reading unrelated docs/skills. Use `npm.cmd run plan:check` to flip checkboxes.
- **Stop-and-Flag:** Stop and report if `HEAD`, a `§2` contract, or a pre-tested baseline diverges unexpectedly. Do not touch `monsters_from_ui.ts` (auto-generated, 4,511 lines, 96 `addManeuver` calls).

### Execution Plan (`Coordinator` vs. `Worker`)

Follow the **Mode** column strictly when invoked with `"Implement monster_explicit_augments.md"`:

- **`inline`:** Execute directly in this session; run the listed gate before advancing.
- **`subagent`:** Dispatch each step via `invoke_subagent` with `TypeName: "plan-worker"` (fallback `self` only if unavailable), passing only its checklist, listed `§2` contract(s), and Worker Gate. Workers return `<= 15` lines and never start Step `N+1`.

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1 | `inline` | — | — | `inherit` | targeted vitest + prettier + typecheck |
| 2 | Step 2 | `inline` | Wave 1 | — | `inherit` | targeted vitest + prettier + typecheck |
| 3 | Step 3 | `subagent` | Wave 2 | — | `Gemini Helium (Medium)` | targeted vitest + prettier |
| 3 | Step 4 | `subagent` | Wave 2 | Yes (stock monsters) | `Gemini Helium (Medium)` | targeted vitest + prettier |
| 4 | Step 5 | `inline` | Wave 3 | — | `inherit` | targeted vitest + negative `rg` + full `verify` |

---

## §1 Goal, Non-Goals & High-Level Design

### Measurable Acceptance Criteria
1. **Zero `defaultScaling` hack:** `defaultScaling` is removed from `AddManeuverOptions`, `creature.ts`, `build_loader.ts`, and `ability_adapter.test.ts` (`rg -n "defaultScaling" typescript/src` → **0 matches**).
2. **Explicit `Mighty Maneuver` augments on stock monsters:** All strike and `\damagerank` maneuvers in `stock_monsters/{brute,leader,skirmisher,warrior}.ts` explicitly pass `{ augment: 'Mighty Maneuver' }` (self-documenting, compiler-backed). Legacy/auto-generated monsters (`monsters_from_ui.ts`, `animates.ts`, `beasts.ts`) remain untouched and receive the fallback attachment inside `Creature.addManeuver` when `this.is_monster` is true and no `options.augment` / `baseManeuver.scaling` is present.
3. **Pure snapshot builder, single-owner augment application:** `buildSnapshotForCreature` stays **pure** (no implicit augment application and **no** `applyCreatureAugments: false` opt-out flag). One shared `applyCreatureAugments` helper is called explicitly by standalone monster/creature snapshot callers (`combat_scenario.ts:322`, `encounters.ts`, `simulate_fight.ts`, etc.) and delegates to the same `applyAugmentEntriesToSnapshot` core used by `build_loader.ts`.
4. **Shared snapshot/augment parity in LaTeX stat blocks:** `resolve_monster_ability.ts` routes monster augment resolution through the shared `applyCreatureAugments` / `resolveAugmentFlatBonus` path (no duplicated augment lookup/delta logic) and applies extra damage to **both** `resolvedDamage` **and** `replaceDamageText` prose (covering `effect`, `hit`, `injury`, and `miss`).
5. **Explicit `scaling: 'damage'` preserved for future maneuvers:** Existing `ability.scaling === 'damage'` branches in `ability_adapter.ts` (`L263`, `L575`, `L702`) and `damage_calculation.ts` (`L39`) stay intact for explicit maneuver and spell scaling.
6. **All gates pass:** `npm.cmd run verify` (all default gates including `test`, `validate:stamina`, `validate:monsters`, `lint:latex`) exits 0.

### Non-Goals
- Do **not** edit auto-generated `typescript/src/monsters/individual_monsters/monsters_from_ui.ts` (96 `addManeuver` calls) or `animates.ts` (15 calls) / `beasts.ts` (2 calls).
- Do **not** delete `ability.scaling === 'damage'` support in `ability_adapter.ts` or `damage_calculation.ts` — explicit `scaling: 'damage'` will be used by future maneuver definitions.
- Do **not** add rank-die scaling to `Mighty Maneuver` in the compiler. Per user decision, **both** strike and `\damagerank` monster maneuvers attached via `Mighty Maneuver` gain `+2` flat extra damage per excess rank.

### Why This Design Actually Moves Toward Compiler IR Unification
- **Eliminates double-application footguns by construction:** Keeping `buildSnapshotForCreature` pure means `build_loader.ts` needs **no** opt-out flag (`applyCreatureAugments: false` is gone). Augment application has one explicit owner per caller: `build_loader.ts` for PC builds, `applyCreatureAugments` for standalone creatures/monsters.
- **Unifies combat simulator and LaTeX stat-block augment math:** `resolve_monster_ability.ts` consumes the same shared augment IR application helper as `combat_scenario.ts` and `build_loader.ts`, ensuring both numeric `resolvedDamage` and rendered prose (`replaceDamageText`) stay derived from one compiler-backed source of truth.
- **Moves hand-authored monsters to explicit IR inputs:** Attaching `{ augment: 'Mighty Maneuver' }` explicitly in `stock_monsters/*.ts` makes the compiler augment contract visible in monster definitions, isolating the legacy fallback strictly to untouched generated/older monster files.
- **Fixes accidental double-scaling on stock character grants:** Removing `defaultScaling = true` prevents `stock_character_grants.ts:156` from silently combining implicit `scaling: 'damage'` with `grants.augments`.

### Key Risks
- **`\damagerank` monster damage change:** Monster benchmark DPR and `validate:monsters` / `stock_monsters.test.ts` snapshots for monsters with `\damagerank` maneuvers (e.g., `Ground Stomp`, `Deafening Shout`, `Thunderous Shout`) will shift from `+1d6/excess` to `+2 flat/excess`. Inspect and update affected expectations in Step 5.
- **Caller coverage for pure `buildSnapshotForCreature`:** Because `buildSnapshotForCreature` does not implicitly apply augments, verify every non-`build_loader` combat caller (`combat_scenario.ts:322`, `encounters.ts:67`, `simulate_fight.ts:120`, `stock_monsters.test.ts:163`, `explain_character.ts:33`, `explain_character_formatters.ts:213`, `build_loader.test.ts:956`) explicitly calls `applyCreatureAugments` where monster/creature augments are expected.

---

## §2 Concrete Contracts

### §2.1 Shared Augment Compilation & Application (`typescript/src/builds/material_augment_adapter.ts`)

```ts
export interface ApplyAugmentEntriesOptions {
  /** Override archetype rank lookup for an entry/IR (defaults to `defaultRank` or 0). */
  readonly getArchetypeRank?: (entry: BuildAugmentEntry, ir: CompiledAugmentIR) => number;
  /** Default rank ceiling for maneuver `excessRank` when `entry.excessRank` is omitted. */
  readonly defaultRank?: number;
}

/**
 * Resolves and compiles unique augment definitions referenced by `entries` across
 * `ARCHETYPE_REGISTRY` (cached in-memory by lowercased `(archetype ?? '*', name)`).
 * Fails closed via `assertStrictCompileResult(compileAugment(unit))`.
 */
export function compileAugmentsByName(
  entries: readonly BuildAugmentEntry[],
): CompiledAugmentIR[];

/**
 * Applies explicit `BuildAugmentEntry[]` + `CompiledAugmentIR[]` to a snapshot.
 * Shared by `applyCompiledAugmentsToSnapshot` (player builds) and
 * `applyCreatureAugmentsToSnapshot` (monsters / standalone creatures).
 */
export function applyAugmentEntriesToSnapshot(
  snapshot: CombatantSnapshot,
  entries: readonly BuildAugmentEntry[],
  compiledAugments: readonly CompiledAugmentIR[],
  options?: ApplyAugmentEntriesOptions,
): { snapshot: CombatantSnapshot; metadata: AugmentRuntimeMetadata[] };

/**
 * Single-owner opt-in helper for standalone creatures/monsters whose snapshot was
 * built with the pure `buildSnapshotForCreature(...)` helper.
 * Compiles `creature.getAugments()` via `compileAugmentsByName` and applies them
 * with `defaultRank: creature.calculateRank()`. Returns `snapshot` unchanged when
 * the creature has no augments.
 */
export function applyCreatureAugmentsToSnapshot(
  snapshot: CombatantSnapshot,
  creature: Pick<Creature, 'getAugments' | 'calculateRank'>,
): CombatantSnapshot;

/**
 * Returns the flat extra damage bonus contributed by a creature's compiled
 * maneuver augment(s) for `abilityName` (case-insensitive, `'+'`-stripped match).
 * Reuses `compileAugmentsByName` + `resolveManeuverAugmentDelta`.
 */
export function getCreatureManeuverAugmentExtraDamage(
  creature: Pick<Creature, 'getAugments' | 'calculateRank'>,
  abilityName: string,
  abilityRank: number,
): number;
```

- `applyCompiledAugmentsToSnapshot(snapshot, spec, compiledAugments)` stays exported with its existing signature and delegates directly to `applyAugmentEntriesToSnapshot(snapshot, spec.abilities.augments ?? [], compiledAugments, { getArchetypeRank: (entry, ir) => getArchetypeRank(spec, entry, ir) })`.
- `applyCreatureAugmentsToSnapshot` and `getCreatureManeuverAugmentExtraDamage` both normalize target ability names by trimming, lowercasing, and stripping `'+'` so `'Steady Slam+'` matches whether adapted with or without `'+'`.
- For maneuver augments, `excessRank` is computed as:
  `entry.excessRank ?? Math.max(0, (options?.getArchetypeRank ? options.getArchetypeRank(entry, ir) : (options?.defaultRank ?? 0)) - abilityRank)`.
- `compileAugmentsByName` caches compiled `CompiledAugmentIR` by normalized `(archetype ?? '*', name.toLowerCase())` so repeated calls across 42 stock monsters do not re-parse archetype `.ts` files.

### §2.2 `Creature` Augment Option & Pure Snapshot Callers (`creature.ts`, `combat_scenario.ts`, `build_loader.ts`)

```ts
// In creature.ts:
export type AddManeuverOptions = MonsterAbilityOptions & {
  /** Optional explicit augment name (e.g. 'Mighty Maneuver') attached to this creature for this maneuver. */
  augment?: string;
};

// Added public method on Creature:
public addAugment(entry: BuildAugmentEntry): void {
  const key = `${entry.augment.trim().toLowerCase()}::${entry.targetAbility.trim().toLowerCase()}`;
  const exists = this.augments.some(
    (a) =>
      `${a.augment.trim().toLowerCase()}::${a.targetAbility.trim().toLowerCase()}` === key,
  );
  if (!exists) {
    this.augments.push({ ...entry });
  }
}
```

- In `Creature.addManeuver(maneuverName, options)`:
  - Compute `resolvedName = displayName || maneuverName`.
  - Do **not** infer or assign `scaling = 'damage'`. Only pass through `baseManeuver.scaling` if explicitly defined on the base maneuver definition.
  - Determine `augmentToAttach`:
    - If `options.augment` is provided, attach `options.augment`.
    - Otherwise, **legacy fallback only** for untouched auto-generated / older monsters (`this.is_monster && !baseManeuver.scaling && (isStrikeAbility({ weapon, effect: baseManeuver.effect }) || /damagerank/.test(baseManeuver.effect || ''))`): attach `'Mighty Maneuver'`.
  - If `augmentToAttach` is defined, call `this.addAugment({ augment: augmentToAttach, targetAbility: resolvedName })`.
- In `combat_scenario.ts`:
  - `buildSnapshotForCreature(creature, teamName, simHints?, compiledActions?)` **signature and purity remain unchanged** (no implicit augment application, no `applyCreatureAugments` option).
  - At `combat_scenario.ts:322`, wrap with `applyCreatureAugmentsToSnapshot(buildSnapshotForCreature(member, team.name), member)`.
  - Update standalone monster snapshot callers that feed combat sims / benchmarks / reports:
    - `typescript/src/combat/benchmark/encounters.ts:67`
    - `typescript/src/scripts/simulate_fight.ts:120`
    - `typescript/src/monsters/stock_monsters.test.ts:163` (and verify L162 PC fighter stays single-owner)
    - `typescript/src/scripts/explain_character.ts:33` / `explain_character_formatters.ts:213`
- In `build_loader.ts`:
  - Line 293–295: remove `{ defaultScaling: false }` from `creature.addManeuver(...)`.
  - Line 411: **no change needed** (`buildSnapshotForCreature` stays pure, so `build_loader.ts:465` remains the sole augment applier for player builds).

### §2.3 Shared Augment Parity in `resolve_monster_ability.ts`

- Reuse `getCreatureManeuverAugmentExtraDamage(monster, ability.name, ability.rank ?? 0)` (exported from `material_augment_adapter.ts`) so there is zero duplicated augment lookup or delta calculation inside `resolve_monster_ability.ts`.
- Add the returned flat bonus in **both** places:
  1. `resolvedDamage` (via `new DicePool([...resolvedDamage.dice], resolvedDamage.flatModifier + extraDamageFlat)` when `extraDamageFlat !== 0`).
  2. `replaceDamageText(monster, ability, text, extraDamageFlat = 0)` so `\damagerank` prose in `clone.effect`, `attack.hit`, `attack.injury`, and `attack.miss` reflects the exact same flat bonus as `resolvedDamage` and the combat simulator's `onAttackRoll` hook.

### §2.4 Explicit `Mighty Maneuver` on Stock Monsters (`typescript/src/monsters/stock_monsters/*.ts`)

- In `brute.ts`, `leader.ts`, `skirmisher.ts`, and `warrior.ts`, pass `augment: 'Mighty Maneuver'` explicitly on every strike and `\damagerank` maneuver call (do not attach it to non-strike, non-`\damagerank` utility maneuvers like `Battle Command`, `Empowering Roar`, `Faltering Roar`, `Parry`, `Sinews of Steel`, `I Am Your Opponent`).
- Leave `sniper.ts` (0 `addManeuver` calls), `monsters_from_ui.ts` (auto-generated), `animates.ts`, and `beasts.ts` untouched.

---

## §3 Ordered Implementation Steps

### Step 1: Extract Shared Augment Compiler & Single-Owner Helpers
- **Contracts:** `§2.1`
- **Files:**
  - `typescript/src/builds/material_augment_adapter.ts`
  - `typescript/src/builds/materials_augments.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/builds/material_augment_adapter.ts src/builds/materials_augments.test.ts; npx.cmd vitest run src/builds/materials_augments.test.ts`
- **Wave / Final Gate:** `Set-Location typescript; npm.cmd run typecheck`
- **Model:** `inherit`

- [ ] Add `ApplyAugmentEntriesOptions`, `compileAugmentsByName` (in-memory cache by normalized `(archetype ?? '*', name)`), `applyAugmentEntriesToSnapshot`, `applyCreatureAugmentsToSnapshot`, and `getCreatureManeuverAugmentExtraDamage` in `material_augment_adapter.ts`.
- [ ] Refactor `applyCompiledAugmentsToSnapshot` to delegate to `applyAugmentEntriesToSnapshot` with identical behavior.
- [ ] Add unit tests in `materials_augments.test.ts` covering:
  - `compileAugmentsByName` compiles `Mighty Maneuver` IR and hits cache on repeated calls.
  - `applyAugmentEntriesToSnapshot` applies `+2 * excessRank` `onAttackRoll` `extra_damage` hook (`source: 'augment'`) using `defaultRank` when no `getArchetypeRank` is given.
  - `applyCreatureAugmentsToSnapshot` returns the snapshot unchanged when `creature.getAugments()` is empty and applies hooks when populated.
  - `getCreatureManeuverAugmentExtraDamage` matches `'+'`-suffixed maneuver names case-insensitively and returns `0` when no augment matches.

### Step 2: Wire `Creature.addAugment`, Remove `defaultScaling`, and Keep `buildSnapshotForCreature` Pure
- **Contracts:** `§2.2`
- **Files:**
  - `typescript/src/character_sheet/creature.ts`
  - `typescript/src/combat/combat_scenario.ts`
  - `typescript/src/builds/build_loader.ts`
  - `typescript/src/builds/stock_character_grants.ts`
  - `typescript/src/combat/benchmark/encounters.ts`
  - `typescript/src/scripts/simulate_fight.ts`
  - `typescript/src/scripts/explain_character.ts`
  - `typescript/src/scripts/explain_character_formatters.ts`
  - `typescript/src/combat/combat_scenario.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/character_sheet/creature.ts src/combat/combat_scenario.ts src/builds/build_loader.ts src/combat/combat_scenario.test.ts; npx.cmd vitest run src/combat/combat_scenario.test.ts src/builds/build_loader.test.ts`
- **Wave / Final Gate:** `Set-Location typescript; npm.cmd run typecheck`
- **Model:** `inherit`

- [ ] Add `Creature.addAugment(entry: BuildAugmentEntry)` (deduplicated by lowercased `augment::targetAbility`) in `creature.ts` around lines 317–325.
- [ ] Update `AddManeuverOptions` (lines 245–248) to replace `defaultScaling?: boolean` with `augment?: string`.
- [ ] Update `Creature.addManeuver` (lines 579–617): stop inferring `scaling = 'damage'`, pass through only `baseManeuver.scaling`, and call `this.addAugment({ augment: augmentToAttach, targetAbility: resolvedName })` when `options.augment` is provided or via the legacy fallback for `this.is_monster` strike / `\damagerank` maneuvers without base `scaling`.
- [ ] Keep `buildSnapshotForCreature` pure in `combat_scenario.ts` (no new option param); wrap `combat_scenario.ts:322` with `applyCreatureAugmentsToSnapshot(buildSnapshotForCreature(member, team.name), member)`.
- [ ] Wrap standalone monster snapshot callers with `applyCreatureAugmentsToSnapshot`: `encounters.ts:67`, `simulate_fight.ts:120`, `explain_character.ts:33`, and `explain_character_formatters.ts:213`.
- [ ] Update `build_loader.ts:293-295`: remove `{ defaultScaling: false }` (leave `build_loader.ts:411` untouched).
- [ ] Verify `stock_character_grants.ts:156` inherits no implicit `scaling: 'damage'` (it already calls `creature.setAugments(grants.augments)`).
- [ ] Add tests in `combat_scenario.test.ts` confirming:
  - `buildSnapshotForCreature` stays pure (does **not** attach augment hooks by itself).
  - `applyCreatureAugmentsToSnapshot` attaches `onAttackRoll` `extra_damage` (`source: 'augment'`, `flat: 2 * excessRank`) for a monster with `'Ground Slam'` or `'Ground Stomp'` (`\damagerank`, no `+1d6` per excess rank).

### Step 3: Route `resolve_monster_ability.ts` Through Shared Augment Helper (Parallel with Step 4)
- **Contracts:** `§2.3`
- **Files:**
  - `typescript/src/latex/monsters/resolve_monster_ability.ts`
  - `typescript/src/latex/monsters/resolve_monster_ability.test.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/latex/monsters/resolve_monster_ability.ts src/latex/monsters/resolve_monster_ability.test.ts; npx.cmd vitest run src/latex/monsters/resolve_monster_ability.test.ts`
- **Wave / Final Gate:** None (verified in Step 5 full gate)
- **Model:** `Gemini Helium (Medium)`

- [ ] Compute `extraDamageFlat = getCreatureManeuverAugmentExtraDamage(monster, ability.name, ability.rank ?? 0)` inside `resolveMonsterAbility`.
- [ ] Add `extraDamageFlat` to `resolvedDamage` (when `extraDamageFlat !== 0`) and pass it into `replaceDamageText(monster, clone, text, extraDamageFlat)` so `clone.effect`, `attack.hit`, `attack.injury`, and `attack.miss` prose match `resolvedDamage` and combat simulator totals.
- [ ] Add focused unit tests in `resolve_monster_ability.test.ts` confirming:
  - Monster with `Mighty Maneuver` augment on a rank 1 strike at rank 3 gets `+4` flat damage in `resolvedDamage`.
  - Monster with `Mighty Maneuver` on a `\damagerank` maneuver adds `+2 * excessRank` flat damage to **both** `resolvedDamage` and rendered prose (e.g., `clone.effect` / `attack.hit`) with no `+1d6` per excess rank.
  - Monster without matching augment gets `+0` extra damage.
  - Input ability object remains unmutated.

### Step 4: Explicitly Attach `Mighty Maneuver` in `stock_monsters/` (Parallel with Step 3)
- **Contracts:** `§2.4`
- **Files:**
  - `typescript/src/monsters/stock_monsters/brute.ts`
  - `typescript/src/monsters/stock_monsters/leader.ts`
  - `typescript/src/monsters/stock_monsters/skirmisher.ts`
  - `typescript/src/monsters/stock_monsters/warrior.ts`
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/monsters/stock_monsters/brute.ts src/monsters/stock_monsters/leader.ts src/monsters/stock_monsters/skirmisher.ts src/monsters/stock_monsters/warrior.ts; npx.cmd vitest run src/monsters/stock_monsters.test.ts`
- **Wave / Final Gate:** None (verified in Step 5 full gate)
- **Model:** `Gemini Helium (Medium)`

- [ ] In `brute.ts`: pass `augment: 'Mighty Maneuver'` on `Armorcrusher`, `Steady Slam`/`Steady Slam+`, `Desperate Smash`/`Desperate Smash+`, and `Ground Stomp`/`Mighty Stomp`/`Ground Stomp+`.
- [ ] In `leader.ts`: pass `augment: 'Mighty Maneuver'` on `Deafening Shout` and `Thunderous Shout`/`Thunderous Shout+` (skip utility shouts/commands unless they are strikes or contain `\damagerank`).
- [ ] In `skirmisher.ts`: pass `augment: 'Mighty Maneuver'` on `Brow Gash`, `Bloodletter`/`Bloodletter+`, `Rend the Hide`/`Rend the Hide+`, and `Desperate Bloodwhirl`/`Desperate Bloodwhirl+`.
- [ ] In `warrior.ts`: pass `augment: 'Mighty Maneuver'` on `Prepared Defense`, `Fortifying Force`, and `Bracing Blow` (skip `Parry`, `Sinews of Steel`, `I Am Your Opponent`).

### Step 5: Update Legacy Tests, Run Negative `rg` Gates & Full Verification
- **Contracts:** `§1`
- **Files:**
  - `typescript/src/combat/ability_adapter.test.ts`
  - `typescript/src/monsters/stock_monsters.test.ts`
  - `typescript/src/builds/build_loader.test.ts` (line 956 if monster augment applies)
  - `typescript/src/monsters/monster_validation.test.ts` (only if assertions shift)
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/combat/ability_adapter.test.ts src/monsters/stock_monsters.test.ts; npx.cmd vitest run src/combat/ability_adapter.test.ts src/monsters/stock_monsters.test.ts src/monsters/monster_validation.test.ts`
- **Wave / Final Gate:** `Set-Location typescript; npm.cmd run verify`
- **Model:** `inherit`

- [ ] Update `ability_adapter.test.ts` lines 252–260: assert that `addManeuver('Ground Slam')` on a PC leaves `scaling` undefined and attaches no augment, while on a monster it leaves `scaling` undefined and attaches `{ augment: 'Mighty Maneuver', targetAbility: 'Ground Slam' }`, and explicit `{ augment: 'Mighty Maneuver' }` attaches it on either.
- [ ] Update `ability_adapter.test.ts` line 521: remove `{ defaultScaling: false }` from `fighter.addManeuver('Ground Stomp')` (test remains asserting no excess-rank dice without explicit `scaling: 'damage'`; explicit `scaling: 'damage'` test stays intact).
- [ ] Update `stock_monsters.test.ts:163` to wrap the monster snapshot with `applyCreatureAugmentsToSnapshot`.
- [ ] Run negative `rg` gate (must return **0 matches**):
  `rg -n "defaultScaling" typescript/src`
- [ ] Run full verification gate:
  `Set-Location typescript; npm.cmd run verify`
- [ ] If any `validate:monsters`, `stock_monsters.test.ts`, or benchmark test fails due to intentional `\damagerank` monster damage change (`+1d6/excess` → `+2 flat/excess`), inspect and update only affected expectations with a 1-line comment noting the `Mighty Maneuver` unification.
- [ ] Update `monster_explicit_augments_reference.md` `Status:` to `Completed (<commit>)` and verify `npm.cmd run plan:check -- --all .agent/planning/monster_explicit_augments.md`.

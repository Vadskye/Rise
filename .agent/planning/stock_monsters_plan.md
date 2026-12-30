# Stock Monsters Implementation Plan

Companion evidence & rationale ledger: [stock_monsters_plan_reference.md](file:///c:/kevin/github/Rise/.agent/planning/stock_monsters_plan_reference.md).

---

## §0 Baseline, Session Protocol & Execution Plan

- **Baseline `HEAD`:** `Rise` `051bee6f7` (`tweak custom builds so they parse`); clean working tree (`git status --short` empty).
- **Pre-existing gate status (`typescript/`):**
  - `eol`: **PASS** (533 files use LF)
  - `feats-lock`: **PASS** (89 feats, 428 features, 32 embedded abilities, `sha256=4e5e899e7f5c`)
  - `typecheck`: **PASS** (0 errors across `tsconfig.json` and `tsconfig.test.json`)
  - `lint`: **FAIL** (3 pre-existing `no-misleading-character-class` errors in `src/builds/build_normalizer.ts:37`; out of scope)
- **Pre-existing corpus facts (out of scope):**
  - `Grimoire` has 3 broken authored groups in `monsters_from_ui.ts` (`Ogres`: `'Stutterstop'`, `Angels`: `'Stoke the Fires'`, `Demonspawn`: `'Split Fireball'`).
  - `core_book/monsters.tex:245` has a duplicate `\rank{6}` label typo (meant `\rank{7}`), and `core_book/monsters.tex:182` states max 4 at L1 vs. `5 + rank` at line 82.
  - `run_benchmark_combats.ts:79` calls `cli.buildGroups.split(',')` unconditionally even though `--build-groups` has no default (Step 2 fixes this so `--levels`-only runs work).
- **Session protocol & token hygiene:**
  - All steps run `inline` in one session (warm cache, small cohesive files sharing `shared.ts`).
  - Batch independent `write_file` / `edit_file` calls in parallel within each wave; use scoped `StartLine`/`EndLine` reads for `balance_diagnostics.ts` (734 lines).
  - Run `npx.cmd prettier --write <touched-files>` before targeted tests in every step.
  - Flip checkboxes deterministically at completion with `npm.cmd run plan:check -- --all .agent/planning/stock_monsters_plan.md`.
  - Stop and flag if `HEAD`, a `§2` contract, or `checkValidMonster()` rules diverge unexpectedly.

### Execution Plan (`Coordinator` vs. `Worker`)

Follow the **Mode** column strictly when invoked with `"Implement .agent/planning/stock_monsters_plan.md"`:

- **`inline`:** Execute directly in this session; run the listed gate before advancing.

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1 | `inline` | — | — | `inherit` | prettier + `stock_monsters.test.ts` (all 210 validated + smoke) |
| 2 | Step 2 | `inline` | Wave 1 | — | `inherit` | prettier + `balance_diagnostics.test.ts` + negative `rg` + CLI smoke |
| 3 | Step 3 | `inline` | Wave 2 | — | `inherit` | `verify` gates + scoped `eslint` + `plan:check --all` + reference status update |

---

## §1 Goal, Non-Goals & High-Level Design

### Goal & Measurable Acceptance Criteria

1. Define **210 stock monsters** covering every combination of:
   - **21 levels** (`1`–`21`, ranks `1`–`7` where `rank = Math.ceil(level / 3)`),
   - **5 roles** (`brute`, `leader`, `skirmisher`, `sniper`, `warrior`),
   - **2 variants** (`normal` and `elite`).
2. Register them in a standalone `StockMonsters` registry (`typescript/src/monsters/stock_monsters.ts`) mirroring `StockCharacters`, **never** added to `Grimoire` and **never** emitted into `generated/monster_descriptions.tex`.
3. Every stock monster obeys `core_book/monsters.tex` attribute guidelines **exactly** (Intelligence fixed at `0`, excluded from the sum):
   - Normal: `STR + DEX + CON + PER + WIL === 9 + level`, each attribute `<= 5 + rank`.
   - Elite: `STR + DEX + CON + PER + WIL === 15 + level`, each attribute `<= 6 + rank`.
4. Every stock monster uses a **natural weapon** (no body armor, no shield), the standard **`Monstrous Strike`** ability (`addWeaponMult(weapon, { displayName: 'Monstrous Strike', isMagical: false })`), rank-scaled role maneuvers and/or non-sphere spells, and (for elites) a **role-specific `usageTime: 'elite'` multi-target/AoE ability** (plus automatic `Elite Cleanse` from `setRequiredProperties`).
5. **100% (`210/210`)** pass `checkValidMonster()` with **0 requirement violations AND 0 guideline warnings**.
6. `balance_diagnostics.ts` and `run_benchmark_combats.ts` benchmark against `StockMonsters` by default across **all 5 roles** (`--monster-role <role|all>`, default `'all'`), with `classifyOutliers()` keyed per `monsterRole` so multiple roles never overwrite each other's baseline.

### Non-Goals

- Do **not** modify `Grimoire`, `generate_monster_descriptions.ts`, `monster_descriptions.tex`, or any authored monster in `individual_monsters/` (including the 3 pre-existing broken groups).
- Do **not** add new weapons to `typescript/src/equipment/weapons.ts`.
- Do **not** fix the pre-existing `build_normalizer.ts:37` ESLint errors or `core_book/monsters.tex` typos.
- Do **not** change `Monster` formulas in `creature.ts` or `sheet_worker.ts`.

### Design Rationale ("Why:")

- **Separate `StockMonsters` registry:** Isolates synthetic benchmark monsters from published rulebook LaTeX generation and authored-monster audits while mirroring `StockCharacters` lazy initialization and `autoClone()` safety.
- **Natural weapons only (spell-based Sniper):** `equipment/weapons.ts` has zero `isNatural: true` ranged weapons. Making Sniper spell-based (`Armor Bolt`, `Fortitude Bolt`, `Mental Bolt`, elite `Reflex Cone`) with `claw` melee backup keeps all 210 monsters free of armor/shields/manufactured weapons so stats reflect pure role, attribute, and level scaling.
- **Creature type `aberration` + `awareness` skill:** `aberration` grants only `ensouled` (avoiding `humanoid` armor warnings, `beast` Int `-5` cap / `quadrupedal` warnings, and `construct`/`dragon`/`fey`/`plant` trait modifiers). Training `awareness` satisfies `monster_validation.ts:138` (`int >= -2`) for 0 guideline warnings across all 210 monsters.
- **Keying `baselineKey` on `monsterRole`:** Without it, multi-role `stock_solo` baselines for the same `(baseClass, level, encounter)` collide in `classifyOutliers()`, silently dropping the first 4 roles.

### Risks & Reversibility

- **Low risk / purely additive registry:** `StockMonsters` is new code with zero impact on existing LaTeX generation or `Grimoire`.
- **Benchmark runtime:** Default `--monster-role all` runs `5×` as many monster cells as a single role (77 vs. 21 party cells at `DEFAULT_LEVELS`). Users can pass `--monster-role brute` for fast runs; `balance_diagnostics.test.ts` passes `monsterRoles: ['brute']` on the multi-build determinism test to stay well under its 15s timeout.
- **Reversible:** Reverting the touched files restores the prior `Grimoire`-based benchmark selection cleanly.

---

## §2 Concrete Contracts

### §2.1 `StockMonsters` Registry & Naming (`typescript/src/monsters/stock_monsters.ts`)

```ts
import { Creature } from '@src/character_sheet/creature';
import type { RiseMonsterRole } from '@src/character_sheet/rise_data';

export type StockMonsterInitializer = (creature: Creature) => void;

export interface StockMonsterMetadata {
  role: RiseMonsterRole;
  level: number;
  elite: boolean;
}

export const STOCK_MONSTER_ROLES: readonly RiseMonsterRole[] = [
  'brute',
  'leader',
  'skirmisher',
  'sniper',
  'warrior',
];

export function formatStockMonsterName(
  role: RiseMonsterRole,
  level: number,
  elite: boolean,
): string;
// Returns Title Case:
//   elite === false -> `Stock ${roleTitle} ${level}`       (e.g. 'Stock Brute 1')
//   elite === true  -> `Stock Elite ${roleTitle} ${level}` (e.g. 'Stock Elite Brute 1')

export class StockMonsters {
  addAllMonsters(): void;
  addMonster(
    name: string,
    initializer: StockMonsterInitializer,
    metadata: StockMonsterMetadata,
  ): void;
  getMonsterMetadata(name: string): StockMonsterMetadata | undefined;
  getMonsterReadOnly(name: string): Creature | null;
  getMonster(name: string): Creature | null; // returns autoClone()
  getMonsterNames(): string[];
  hasMonster(name: string): boolean;
}
```

- Follows `StockCharacters` lazy-sheet pattern ([stock_characters.ts](file:///c:/kevin/github/Rise/typescript/src/character_sheet/stock_characters.ts#L72-L98)):
  - `pending` stores initializers; `getMonsterReadOnly()` checks `getCharacterSheet(name)` before calling `createCharacterSheet(name)`.
  - Calls `newSheet.setProperties({ name })` and stores `this.monsters[name] = creature` **before** running `initializer(creature)` (so listeners and `creature.name` title-case checks see the right state).
  - Calls `newSheet.triggerRecalculation()` after `initializer(creature)`.
- Throws on duplicate `name` in `addMonster()`.
- Wire all 5 `addStock*(this)` calls directly in `addAllMonsters()` (no empty placeholder).

### §2.2 Shared Allocator & Role Builder (`typescript/src/monsters/stock_monsters/shared.ts`)

```ts
import type { Creature } from '@src/character_sheet/creature';
import type { RiseMonsterRole } from '@src/character_sheet/rise_data';
import type { MonsterWeapon } from '@src/monsters/weapons';
import type { StockMonsters } from '../stock_monsters'; // type-only avoids runtime circular import

export type NonIntAttributeWeights = readonly [
  str: number,
  dex: number,
  con: number,
  per: number,
  wil: number,
];

export interface StockMonsterRoleSpec {
  role: RiseMonsterRole;
  weights: NonIntAttributeWeights;
  weapon: MonsterWeapon;
  knowledge: string;
  applyAbilities: (creature: Creature, rank: number, elite: boolean) => void;
}

export function allocateStockMonsterAttributes(
  weights: NonIntAttributeWeights,
  total: number,
  maxPerAttr: number,
  intelligence?: number, // defaults to 0
): [number, number, number, number, number, number];
// Exact largest-remainder apportionment over [STR, DEX, CON, PER, WIL]:
// - quota[i] = (total * weights[i]) / sum(weights)
// - vals[i] = Math.min(maxPerAttr, Math.floor(quota[i]))
// - Assign remaining points one at a time to the eligible index (vals[i] < maxPerAttr)
//   with highest (quota[i] - vals[i]), tie-broken by highest weights[i], then lowest index.
// - Returns [STR, DEX, CON, intelligence, PER, WIL] matching Creature.setBaseAttributes().

export function registerStockMonsterRole(
  stock: StockMonsters,
  spec: StockMonsterRoleSpec,
): void;
// Loops level = 1..21 and elite in [false, true]:
// - rank = Math.ceil(level / 3)
// - total = (elite ? 15 : 9) + level
// - maxPerAttr = (elite ? 6 : 5) + rank
// - Sets required properties:
//     { alignment: 'neutral', base_class: spec.role, creature_origin: 'natural',
//       creature_types: ['aberration'], elite, level, size: 'medium' }
// - Calls setBaseAttributes(...), setTrainedSkills(['awareness']), setKnowledgeResults({ normal: spec.knowledge })
// - Calls addWeaponMult(spec.weapon, { displayName: 'Monstrous Strike', isMagical: false })
// - Calls spec.applyAbilities(creature, rank, elite)
```

**Code commenting requirements (concise "why" comments, no redundant narration):**
- `stock_monsters.ts`: JSDoc on `StockMonsters` explaining why it is isolated from `Grimoire` and LaTeX output; brief comment on pre-initializer cache assignment mirroring `StockCharacters`.
- `shared.ts`: JSDoc on `allocateStockMonsterAttributes()` noting the `[STR, DEX, CON, INT, PER, WIL]` return order required by `Creature.setBaseAttributes()` and the tie-break rule; inline comment in `registerStockMonsterRole()` explaining why `creature_types: ['aberration']` and `['awareness']` are used (avoids humanoid/beast/untrained-skill warnings in `monster_validation.ts`), and that `setRequiredProperties()` auto-adds `Elite Cleanse` for elites.
- Role files: brief top-of-file comment noting the role's natural weapon / attack theme (in `sniper.ts`, note why it is spell-based: zero `isNatural: true` ranged weapons in `equipment/weapons.ts`; in `brute.ts` / `skirmisher.ts`, note that `creature.ts:addActiveAbility()` strips single-stamina costs on exertion maneuvers like `Desperate Smash` / `Desperate Bloodwhirl`).

### §2.3 Exact Role Specifications (All Verified Against Live `HEAD`)

Every maneuver below is verified parsed (`302/302` clean in `audit:rules`) and every spell below is verified parsed (`913/915` clean in `audit:rules`). `spellRank = Math.min(rank, 7)`. Strike maneuvers **must** pass `{ weapon: spec.weapon, isMagical: false }`; non-strike maneuvers omit `weapon`.

Upgraded variants (`+` and `Empowered True Strike`) **replace** their base ability at the indicated rank tier so monsters do not carry strictly dominated duplicate actions.

| Role | Weights `[STR, DEX, CON, PER, WIL]` | Weapon | `knowledge` (normal) | Standard Abilities (by rank tier) | Elite Action (`usageTime: 'elite'`) |
| --- | :--- | :--- | :--- | :--- | :--- |
| `brute` | `[4, 1, 3, 1, 1]` | `'slam'` (`1d10`, acc `-1`, `0.5×`) | `'A heavily built brute that relies on high-impact melee strikes and shockwaves.'` | R1+: `Armorcrusher` (w); R1–R4: `Steady Slam` (w) / R5–R7: `Steady Slam+` (w); R3–R6: `Desperate Smash` (w) / R7: `Desperate Smash+` (w) | R1–R2: `Ground Stomp`; R3–R4: `Mighty Stomp`; R5–R7: `Ground Stomp+` (no weapon; AoE Reflex) |
| `leader` | `[2, 1, 2, 2, 3]` | `'fist'` (`1d6`, acc `0`, `0.5×`) | `'A commanding leader that bolsters allies, disrupts foes, and attacks with vocal force.'` | R1+: `Battle Command`, `Deafening Shout`, `Armor Bolt Rank ${spellRank}`; R1–R6: `True Strike` / R7: `Empowered True Strike`; R3–R6: `Empowering Roar` / R7: `Empowering Roar+`; R5+: `Faltering Roar` (no weapon on all) | R1–R4: `Thunderous Shout`; R5–R7: `Thunderous Shout+` (no weapon; cone Fortitude) |
| `skirmisher` | `[2, 4, 1, 2, 1]` | `'claws'` (`2d4`, acc `+2`, `0.5×`) | `'A fast skirmisher that inflicts bleeding and crippling wounds with quick claw strikes.'` | R1+: `Brow Gash` (w); R1–R4: `Bloodletter` (w) / R5–R7: `Bloodletter+` (w); R3–R6: `Rend the Hide` (w) / R7: `Rend the Hide+` (w) | R1–R4: `Desperate Bloodwhirl` (w); R5–R7: `Desperate Bloodwhirl+` (w) (adjacent melee AoE) |
| `sniper` | `[1, 2, 1, 3, 3]` | `'claw'` (`1d4`, acc `+1`, `0.5×`) | `'A ranged specialist that targets weak defenses with bolts of force and keeps a light claw for melee.'` | R1+: `Armor Bolt Rank ${spellRank}`, `Fortitude Bolt Rank ${spellRank}`, `Mental Bolt Rank ${spellRank}` (all spells, `isMagical: true` default) | R1–R7: `Reflex Cone Rank ${spellRank}` (`usageTime: 'elite'`; cone Reflex) |
| `warrior` | `[3, 1, 4, 1, 1]` | `'bite'` (`1d8`, acc `0`, `1.0×`) | `'A resilient warrior that hardens its defenses and forces nearby foes to engage it.'` | R1+: `Parry`, `Sinews of Steel` (no weapon); R3+: `Prepared Defense` (w); R5+: `Fortifying Force` (w); R7: `Bracing Blow` (w) | R1–R4: `I Am Your Opponent`; R5–R7: `I Am Your Opponent+` (no weapon; adjacent Mental goad AoE) |

*(Note: `(w)` = pass `{ weapon: spec.weapon, isMagical: false }`. Every role also receives `Monstrous Strike` via `addWeaponMult(spec.weapon, { displayName: 'Monstrous Strike', isMagical: false })`, and elites also receive `Elite Cleanse` automatically from `setRequiredProperties()`.)*

### §2.4 Benchmark Matrix & CLI Contract (`balance_diagnostics.ts`, `run_benchmark_combats.ts`)

- `BalanceCellResult`: add optional `monsterRole?: RiseMonsterRole;` (omitted for `evil_twins`).
- `BalanceMatrixOptions`: add `monsterRoles?: readonly RiseMonsterRole[];` (defaults to `STOCK_MONSTER_ROLES`).
- `BalanceMatrixReport`: add `monsterRoles?: readonly RiseMonsterRole[];`.
- Export `parseMonsterRoles(value: string): RiseMonsterRole[]` from `balance_diagnostics.ts`:
  - Accepts `'all'` (returns `[...STOCK_MONSTER_ROLES]`) or a single role name in `STOCK_MONSTER_ROLES` (returns `[role]`); case-insensitive trimmed matching.
  - Throws a clear error listing `all, brute, leader, skirmisher, sniper, warrior` on any other value.
- `baselineKey(baseClass, level, encounter, monsterRole)`: returns `` `${baseClass}::${level}::${encounter}::${monsterRole ?? ''}` `` so multi-role `stock_solo` baselines never collide in `classifyOutliers()`. Include a brief inline comment explaining why `monsterRole` is part of the key.
- Replace `getSharedGrimoire()` / `findLevelMonsters()` / `buildMonsterSnapshot()` with `getSharedStockMonsters()` + `buildStockMonsterSnapshot(stockMonsters, role, level, elite, teamName)`.
- Remove `Grimoire` import from `balance_diagnostics.ts` completely.
- Update stale comments/JSDoc: `runBalanceMatrix()` JSDoc (`balance_diagnostics.ts:346-350`) and `balance_diagnostics.test.ts:245-246` (which currently mentions skipping when `Grimoire` lacks L11 monsters).
- `run_benchmark_combats.ts`:
  - Add `--monster-role <role|all>` (default `'all'`), parsed via `parseMonsterRoles(String(cli.monsterRole))`.
  - Fix line 79 so `cli.buildGroups` is guarded (`cli.buildGroups ? cli.buildGroups.split(',').map((g: string) => g.trim()) : undefined`), enabling `--levels`-only CLI runs without crashing.
- `buildMarkdownSummary()`: include `- Monster roles: \`...\`` line when `report.monsterRoles` is present.

---

## §3 Ordered Implementation Steps

### Step 1: Create `StockMonsters` Registry, Shared Helpers, 5 Role Modules & Tests
- **Contracts:** `§2.1, §2.2, §2.3`
- **Files (write all in one parallel batch):**
  - `typescript/src/monsters/stock_monsters.ts` [new]
  - `typescript/src/monsters/stock_monsters/shared.ts` [new]
  - `typescript/src/monsters/stock_monsters/brute.ts` [new]
  - `typescript/src/monsters/stock_monsters/leader.ts` [new]
  - `typescript/src/monsters/stock_monsters/skirmisher.ts` [new]
  - `typescript/src/monsters/stock_monsters/sniper.ts` [new]
  - `typescript/src/monsters/stock_monsters/warrior.ts` [new]
  - `typescript/src/monsters/stock_monsters.test.ts` [new]
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/monsters/stock_monsters.ts src/monsters/stock_monsters/*.ts src/monsters/stock_monsters.test.ts; npx.cmd vitest run src/monsters/stock_monsters.test.ts`
- **Wave / Final Gate:** None
- **Model:** `inherit`

Checklist:
- [x] Create `shared.ts` implementing `NonIntAttributeWeights`, `StockMonsterRoleSpec`, `allocateStockMonsterAttributes()`, and `registerStockMonsterRole()` with `import type { StockMonsters }`, concise JSDoc, and the `aberration` / `awareness` / `Elite Cleanse` why-comments from `§2.2`.
- [x] Create `brute.ts` (`addStockBrutes`), `leader.ts` (`addStockLeaders`), `skirmisher.ts` (`addStockSkirmishers`), `sniper.ts` (`addStockSnipers`), and `warrior.ts` (`addStockWarriors`) strictly matching `§2.3` (replacing base abilities with upgraded `+` / `Empowered` versions by rank tier) with the role-level comments from `§2.2`.
- [x] Create `stock_monsters.ts` implementing `STOCK_MONSTER_ROLES`, `StockMonsterMetadata`, `formatStockMonsterName()`, and `StockMonsters` (mirroring `stock_characters.ts:72-98`, including `newSheet.setProperties({ name })`, pre-initializer caching, and all 5 `addStock*(this)` calls directly in `addAllMonsters()`).
- [x] Create `stock_monsters.test.ts`:
  - Assert `stock.getMonsterNames()` has length `210` (21 levels × 5 roles × 2 variants), all unique and title case.
  - Assert `getMonster()` returns distinct clones (`m1 !== m2`) and `getMonster('Missing')` returns `null`.
  - Assert `allocateStockMonsterAttributes()` edge cases: L1 normal (`10`, cap `6`), L1 elite (`16`, cap `7`), L21 normal (`30`, cap `12`), L21 elite (`36`, cap `13`), cap-clamping redistribution (e.g. `[100, 1, 1, 1, 1]`), and exact sum preservation.
  - Loop all **210** monsters:
    - Positive `hit_points`, matching `level`, `base_class`, `elite`, `creature_types: ['aberration']`, no `body_armor_name`, no `shield_name`.
    - Exact non-Int sum `=== (elite ? 15 : 9) + level`, `intelligence === 0`, every attribute `<= (elite ? 6 : 5) + Math.ceil(level / 3)`.
    - Has `'Monstrous Strike'` active ability; elites have `>= 1` ability with `usageTime === 'elite'`; no upgraded `+` ability coexists with its replaced base maneuver.
    - Passes `checkValidMonster(monster)` with **`requirements: []` and `guidelines: []`**.
  - Deterministic combat smoke tests (`seed: 1`, `iterations: 5`) against matching-level `Fighter ${level}` for levels `[1, 5, 10, 15, 21]` × all 5 roles × normal/elite (50 fights), asserting `averageTurns > 0` and finite `winRate`.
- [x] Run Worker Gate and confirm runtime is reasonable (if >30s, reduce smoke iterations to `2`).

### Step 2: Wire `StockMonsters` into `balance_diagnostics.ts` & `run_benchmark_combats.ts`
- **Contracts:** `§2.4`
- **Files (use scoped reads on `balance_diagnostics.ts` using the edit sites below):**
  - `typescript/src/scripts/balance_diagnostics.ts` — edit sites: lines `14` (import), `33–74` (types), `79, 89` (shared cache), `105` (`buildStockMonsterSnapshot`), `144–218` (`baselineKey` + `classifyOutliers`), `220` (remove `findLevelMonsters`), `346–395` (`runBalanceMatrix` JSDoc + options), `413, 474` (`runLevelBasedBalanceMatrix`), `578` (`runBuildGroupBalanceMatrix`), `650–665` (`buildMarkdownSummary`)
  - `typescript/src/scripts/run_benchmark_combats.ts` (107 lines)
  - `typescript/src/scripts/balance_diagnostics.test.ts` (320 lines)
- **Worker Gate:** `Set-Location typescript; npx.cmd prettier --write src/scripts/balance_diagnostics.ts src/scripts/run_benchmark_combats.ts src/scripts/balance_diagnostics.test.ts; npx.cmd vitest run src/scripts/balance_diagnostics.test.ts`
- **Wave / Final Gate:** None
- **Model:** `inherit`

Checklist:
- [x] Update `balance_diagnostics.ts`:
  - Replace `Grimoire` / `getSharedGrimoire()` / `findLevelMonsters()` / `buildMonsterSnapshot()` with `StockMonsters` / `getSharedStockMonsters()` / `buildStockMonsterSnapshot()`.
  - Add `monsterRole?: RiseMonsterRole` on `BalanceCellResult` and `monsterRoles?: readonly RiseMonsterRole[]` on `BalanceMatrixOptions` & `BalanceMatrixReport` (defaulting to `STOCK_MONSTER_ROLES`).
  - Export `parseMonsterRoles(value: string): RiseMonsterRole[]`.
  - Include `monsterRole` in `baselineKey()` inside `classifyOutliers()` with a concise why-comment.
  - Loop `monsterRoles` in both `runLevelBasedBalanceMatrix()` (`4x Stock <Role> <L>`, `1x Stock Elite <Role> <L>`) and `runBuildGroupBalanceMatrix()` (`1x Stock <Role> <L>`, `1x Stock Elite <Role> <L>`).
  - Print `Monster roles` line in `buildMarkdownSummary()`, and update the `runBalanceMatrix` JSDoc.
- [x] Update `run_benchmark_combats.ts`: add `--monster-role <role|all>` CLI option (default `'all'`) using `parseMonsterRoles()`, and guard `cli.buildGroups` so `--levels`-only runs do not throw.
- [x] Update `balance_diagnostics.test.ts`:
  - Pass `monsterRoles: ['brute']` to the existing multi-build determinism test so it stays fast within `15_000` ms, and update the stale `Grimoire` comment at lines `245–246`.
  - Add a test proving omitted `monsterRoles` defaults to all 5 roles (`levels: [11]`, `iterations: 1` → 11 `stock_party` cells, 0 warnings).
  - Add a `classifyOutliers()` test proving `brute` and `warrior` `stock_solo` baselines at the same `(baseClass, level, encounter)` do not collide.
  - Add a test verifying `parseMonsterRoles()` accepts `'all'` / valid single roles and rejects invalid role names cleanly.
- [x] Negative `rg` gates (must return 0 matches):
  - `rg -n "Grimoire|findLevelMonsters" typescript/src/scripts/balance_diagnostics.ts`
  - `rg -n "StockMonsters|stock_monsters" typescript/src/latex/monsters/generate_monster_descriptions.ts`
- [x] CLI smoke run: `Set-Location typescript; npm.cmd run benchmark_combats -- --levels 2,11,20 --monster-role brute --iterations 5 --seed 42` (verify 0 missing-monster warnings and 9 cells: 3 levels × 3 encounters).
- [x] Run Worker Gate.

### Step 3: Final Verification Gate & Reference Sync
- **Contracts:** None
- **Files:**
  - `.agent/planning/stock_monsters_plan.md` (checkboxes via `plan:check --all`)
  - `.agent/planning/stock_monsters_plan_reference.md` (update `Status:` to `Completed (<commit>)`)
- **Worker Gate:** `Set-Location typescript; npm.cmd run verify -- --gates eol,feats-lock,typecheck,prettier-check,test` (and run scoped `eslint` separately to confirm zero new errors beyond the pre-existing 3 in `src/builds/build_normalizer.ts:37`)
- **Wave / Final Gate:** Full suite green + `plan:check --all`
- **Model:** `inherit`

Checklist:
- [x] Run `Set-Location typescript; npm.cmd run verify -- --gates eol,feats-lock,typecheck,prettier-check,test`.
- [x] Run `Set-Location typescript; npx.cmd eslint src/monsters/stock_monsters.ts src/monsters/stock_monsters/ src/monsters/stock_monsters.test.ts src/scripts/balance_diagnostics.ts src/scripts/run_benchmark_combats.ts src/scripts/balance_diagnostics.test.ts` (expect 0 errors, 0 warnings).
- [x] Update plan checkboxes with `Set-Location typescript; npm.cmd run plan:check -- --all ../.agent/planning/stock_monsters_plan.md` and mark `.agent/planning/stock_monsters_plan_reference.md` `Status: Completed (<commit>)`.

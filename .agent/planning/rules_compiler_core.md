# Stage `5a`: Corpus Audit & Compiler Foundations

> **Sub-plan of:** [rules_compiler_plan.md](file:///c:/Users/vadsk/github/Rise/.agent/planning/rules_compiler_plan.md) §3 Stage `5a`.
> **Locked design choices:** pure leaf `tag_utils.ts` (direct caller updates); 3-set `effect_ids.ts` partition; fix 3 `* Parry` entries in `unbreakable_defense.ts`; dynamic combat-relevance derivation + tiny hand-maintained `combat_relevance_overrides.ts`; **strictly pure `src/compiler/`** (`audit_rules.ts` lives in `src/scripts/`; ESLint bans `fs`/`path`/`typescript`/`JSON.stringify` in `src/compiler/`); **single-stream multi-sentence parsing** (`.` kept as tokens — no eager `. ` split); `lib/*.tex`-seeded semantic macro map + unmapped-macro audit; **pure infrastructure only** in `5a` with synthetic fixtures (no real-corpus lowering until `5c`).

---

## §0 Baseline & Session Protocol

- **Verified `HEAD`:** `273d4de3f`. Working tree: clean.
- **Verified baseline gate** (in `typescript/`): `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint`
  - `eol`: PASS (`385` checked files use LF)
  - `feats-lock`: PASS (`89` feats, `428` features, `32` embedded abilities, `sha256=f68c42d9a830`)
  - `typecheck`: PASS (`0` errors on `tsconfig.json` & `tsconfig.test.json`)
  - `lint`: PASS (`0` errors, `0` warnings)
- **Verified corpus invariants on `HEAD`:**
  - `302` maneuvers (`13` `functionsLike`, `0` duplicates), `21` cantrips + `957` spells (`149` `functionsLike`, `0` duplicates), `169` rituals (`0` duplicates), `0` missing non-ritual `functionsLike` bases, `0` duplicate feat `(name, level, occurrenceIndex)` keys.
  - **Cross-corpus name collision:** `'rain of arrows'` and `'static shock'` exist in **both** maneuvers and spells — `unitKey` and `resolveFunctionsLike()` must namespace by corpus/`abilityType`.
  - **`Parry` quirk & pre-existing LaTeX drift:** `Flamboyant Parry`, `Redirecting Parry`, and `Reflective Parry` (`unbreakable_defense.ts:24,39,55`) specify `abilityType: 'ability', name: 'parry'`, though `Parry` is a maneuver (`unbreakable_defense.ts:10`), not a universal ability in `Combat.tex` (only `Grapple` L711 and `Trip` L785 are). Also note `comprehensive_codex/generated/combat_style_descriptions.tex:2945` still has `\dazzled` while `unbreakable_defense.ts:27` already has `\distracted` (pre-existing drift from `d653ced2f`), and `spell_effect.ts:117-120` renders `\ability{parry} ability` → `\maneuver{parry} maneuver` (`\maneuver` defined at `lib/links.tex:7`).
  - **Ritual `functionsLike` quirk:** `Sculpt Appearance` (`rituals.ts:2781-2786`) uses `abilityType: 'ability', name: 'change appearance'`; rituals bypass `resolveFunctionsLike()`.
  - **Archetype `\parhead` / `\subparhead` counts:** Exactly `70` `\\parhead{` headers and `8` `\\subparhead{` headers (`paladin.ts:45-48,105-109`); `votive.ts:71` has `Spellfused Maneuver\sparkle`, `wizard.ts:232` has `Soulwoven Spell` (non-augment despite `* Spell`), and `wizard.ts:240` has trailing `\nonsectionlabel{Sphere Specialization}`.
  - **`damage_calculation.ts` & transitive `Creature` leaks:** `core_mechanics/damage_calculation.ts:2` imports `Creature`; `builds/`, `classes/archetypes/`, `stock_characters/`, and `combat/` modules also pull in `Creature` transitively. Note `abilities/active_abilities.ts:1,4` uses type-only imports from `sheet_worker` and `weapons` (erased at runtime — never convert those to value imports).
  - **Pre-tested negative `rg` counts on `HEAD`:**
    - `rg -n "from '@src/combat/ability_adapter'" typescript/src/combat/action_ai.ts typescript/src/combat/combat_context.ts typescript/src/combat/combat_turn.ts` → `3` matches (must be `0` after Step 1).
    - `rg -n "abilityType: 'ability'" typescript/src/abilities/combat_styles/unbreakable_defense.ts` → `3` matches (must be `0` after Step 4).
- **Session & stop-and-flag rules:**
  - Re-verify `git status --short` and `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` before Step 1. If `HEAD` or a `§2` contract has drifted, stop and flag it.
  - Never read or rewrite `creature.ts` or `sheet_worker.ts` whole. Never execute Stage `5b` in this session.
  - Batch parallel reads/edits; finish all edits before running independent verification gates. Use `npm.cmd run plan:check` to flip checkboxes instead of re-echoing checklists.
  - Do not use multiline inline `npx.cmd tsx -e` commands on Windows PowerShell 5.1 (quoting hangs); put one-off scripts in scratch files or `npm.cmd run` scripts.

### Execution Plan (`Coordinator` vs. `Worker`)

Follow the **Mode** column strictly when invoked with `"Implement rules_compiler_core.md"`:
- **`inline`:** Execute directly in this session; run the listed gate before advancing.
- **`subagent` / `parallel`:** This session is the **Coordinator** — dispatch each step via `invoke_subagent` with only its checklist, listed `§2` contract section(s), and Worker Gate (do not implement those steps inline or make workers re-read the whole plan). Wait for the wave, run the Wave Gate, then start the next wave. Workers return `<= 15` lines and never start Step `N+1`.

| Wave | Step(s) | Mode | Depends On | Disjoint? | Model | Gate |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Step 1 | `inline` | — | — | `inherit` | targeted tests + `eol,feats-lock,typecheck,lint` + negative `rg` |
| 2 | Step 2 | `subagent` | Wave 1 | — | `inherit` | targeted tests + prettier on touched files + wave gate (`eol,feats-lock,typecheck,lint,prettier-check`) |
| 3 | Step 3, Step 4 | `parallel` | Wave 2 | Yes (0 overlap) | `inherit` | workers: targeted tests + prettier on touched files; parent: wave gate (`eol,feats-lock,typecheck,lint,prettier-check`) + `Parry` negative `rg` |
| 4 | Step 5 | `subagent` | Wave 3 | — | `inherit` | targeted tests + `audit:rules` smoke + wave gate |
| 5 | Step 6 | `inline` | Wave 4 | — | `inherit` | `skill_map.test.ts` + full `npm.cmd run verify` + `bin/rtgen.ps1` + roadmap/master-plan sync |

---

## §1 Goal, Non-Goals & Architecture

### Goal

Stand up the **pure, acyclic, lint-enforced `typescript/src/compiler/` infrastructure**, close existing pure-module leaks, reconcile `BASE_APPLIED_EFFECTS` vs. `EffectId` in a canonical leaf module, and ship a **deterministic 6-corpus audit CLI** (with dynamic combat-relevance derivation, `--cluster-unparsed`, Rule-of-Two warnings, and Stage `5b` missing-mechanic inventory) — with **zero** real-corpus lowering yet.

### Acceptance Criteria

1. `normalizeTagString` lives in `src/core_mechanics/tag_utils.ts` (zero imports); all 5 combat callers import it directly; ESLint locks `src/compiler/**/*.ts` pure (also blocking `fs`, `path`, `typescript`, `process`, and `JSON.stringify`).
2. `src/core_mechanics/effect_ids.ts` partitions all `49` IDs cleanly (`28` engine, `18` pending, `3` excluded) with verified test parity against `BASE_APPLIED_EFFECTS` (`41`) and `combat_types.ts` `EffectId` (`27`).
3. `src/compiler/` forms a strict acyclic DAG (`13` pure non-test `.ts` files, every file `<= ~450L`, zero mutable module globals) covering `lib/*.tex`-seeded normalizer (keeping `.` as tokens — no eager sentence splitting), total offset-preserving lexer (normalized-text `SourceSpan`), `TokenCursor` combinators with furthest-`pos` `Set<string>` `ParseErr`, scoped slot-pattern DSL (exact duplicates + literal-prefix/finite-enum collision checks + negative/reject tests; open `rest` tails kept outside shadowing checks), closed AST + single `never`-exhaustive `map`/`walk`/`fold` visitor across all 4 AST unions, fail-closed lowerer gate, explicit-input `unitKey`-keyed shadow-compiled escape-hatch registry, whitespace-tolerant `constants.ts` matcher, strict `resolveFunctionsLike(index, ...)` (disambiguating `'rain of arrows'`/`'static shock'`, universal map strictly `{ trip, grapple }`), and thin corpus front-ends.
4. `Flamboyant Parry`, `Redirecting Parry`, and `Reflective Parry` omit `abilityType: 'ability'` and resolve as maneuvers (generated LaTeX updated via `bin/rtgen.ps1`).
5. `npm.cmd run audit:rules` (via `src/scripts/audit_rules.ts` + `audit_rules_corpus.ts`, outside pure `src/compiler/`) deterministically audits all 6 corpora without checking in an auto-generated manifest (only hand-maintained `combat_relevance_overrides.ts`), reports every unmapped `\macro` token across all 6 corpora, supports `--cluster-unparsed --min-count <n>`, warns `[RULE OF TWO CANDIDATE]`, and produces Stage `5b`'s exact missing-mechanic shortlist.
6. `corpus.test.ts` locks monotonic ratchet scaffolding (`compiled >= 0`, `escapeHatch <= 0`, zero duplicate `unitKey`s, zero unexpected `graduationReady`, zero unclassified units); `skill_map.test.ts` asserts 1:1 parity between `.agent/skills/rules-compiler/SKILL.md` and the `13` non-test `.ts` files under `src/compiler/`.

### Non-Goals

- Real-corpus lowering / compiled ability execution (starts in `5c`; **accepted trade-off:** `5a` uses synthetic fixtures only for speed, so `ast.ts`/`pattern_dsl.ts` stay intentionally minimal until `5c` stress-tests real Rise clauses).
- Wiring `effect_ids.ts` into `combat_types.ts` or `spell_profile.ts` (belongs to `5b.1`).
- Building `materials.generated.ts` lockfile extraction (belongs to `5d`; `5a`'s audit reads `Equipment.tex` and `Feats.tex:670` read-only).
- Modifying `parse_attack_effect.ts`, `parse_archetype_active_ability.ts`, or `*Modifiers()` (retained as parity oracle until `5h`).
- Splitting `src/compiler/` into `parser/` and `lower/` subdirectories yet (reserved for `5c`+ when file count grows past `5a`'s `13` pure modules; also split tests per domain to stay well under ~500–600L).

---

## §2 Concrete Contracts

### §2.1 Leaf Modules (`src/core_mechanics/`)

- **`tag_utils.ts`** (zero imports): exports `normalizeTagString(raw: string): string` moved verbatim from `ability_adapter.ts:54-66`.
- **`effect_ids.ts`** (zero imports):
  - `ENGINE_EFFECT_IDS` (`28`): `'braced' | 'shielded' | 'fortified' | 'empowered' | 'focused' | 'honed' | 'maximized' | 'primed' | 'steeled' | 'bleed' | 'burn' | 'corrode' | 'confused' | 'dazed' | 'dazzled' | 'distracted' | 'exposed' | 'frightened' | 'goaded' | 'grappled' | 'panicked' | 'prone' | 'sickened' | 'slowed' | 'unaware' | 'unconscious' | 'unsteady' | 'enraged'`
  - `PENDING_COMBAT_EFFECTS` (`18`): `'blinded' | 'cannot act' | 'charmed' | 'deafened' | 'difficult terrain' | 'dread' | 'failure chance' | 'fling' | 'frozen' | 'immobilized' | 'invisible' | 'poisoned' | 'push' | 'resistant' | 'shaken' | 'stasis' | 'vulnerable' | 'weakened'`
  - `EXCLUDED_NON_COMBAT_EFFECTS` (`3`): `Record<'liquify' | 'teleport' | 'unable to breathe', string>` (explicit reason per excluded effect).
  - Exports `EngineEffectId`, `PendingCombatEffectId`, `ExcludedNonCombatEffectId`, `CanonicalEffectId`, `classifyEffectId(raw: string)`.
  - Invariant: pairwise disjoint (`28 + 18 + 3 = 49`); covers `41/41` `BASE_APPLIED_EFFECTS` (`20 + 18 + 3`) and `27/27` `combat_types.ts` `EffectId` (`+ 'enraged'`).

### §2.2 Core Compiler Types, Fail-Closed Runtime & DAG (`src/compiler/`)

```ts
export type CorpusKind =
  | 'archetype' | 'augment' | 'feat_feature'
  | 'maneuver' | 'spell' | 'cantrip' | 'ritual' | 'material';

export type CompileStatus =
  | 'complete' | 'partial' | 'unsupported'
  | 'unsupported_engine_gap' | 'excluded_non_combat';

export type CompileReasonCode =
  | 'MISSING_BASE_ABILITY' | 'MISSING_HOOK_DELAYED_DMG'
  | 'MISSING_HOOK_RETALIATION' | 'MISSING_HOOK_HEAL_WOUND'
  | 'MISSING_HOOK_EXTRA_ACTION' | 'MISSING_HOOK_ZONE_BARRIER'
  | 'UNPARSED_CLAUSE' | 'NON_COMBAT_CLAUSE' | 'BESPOKE_ESCAPE_HATCH';

export interface SourceSpan { readonly start: number; readonly end: number; }
export interface CompileDiagnostic {
  readonly corpus: CorpusKind;
  readonly unitKey: string;       // Canonical templates below
  readonly status: CompileStatus;
  readonly clauseText?: string;   // Required when status is partial | unsupported*
  readonly reasonCode: CompileReasonCode;
  readonly escapeHatch?: boolean;
  readonly graduationReady?: boolean;
}
```

- **Canonical `unitKey` templates (guaranteed unique across all corpora):**
  - `maneuver:${name.toLowerCase()}` | `spell:${name.toLowerCase()}` | `cantrip:${name.toLowerCase()}` | `ritual:${name.toLowerCase()}`
  - `feat_feature:${featName}:${level ?? 'none'}:${occurrenceIndex}`
  - `archetype:${archetypeId}:${rank}:${name}:${occurrenceIndex}` (disambiguates repeating `Augmented Maneuvers+` at ranks 4 & 6)
  - `augment:${archetypeId}:${title}` (disambiguates `Mighty Maneuver` across archetypes)
  - `material:${name.toLowerCase()}`
- **Acyclic DAG (leaf → higher; `13` pure `.ts` files inside `src/compiler/`):**
  - Layer 0 (leaves): `types.ts`, `normalize.ts`, `escape_hatches.ts` (`types.ts`), `data/combat_relevance_overrides.ts` (`import type` from `types.ts`).
  - Layer 1: `lexer.ts` (`types.ts`, `normalize.ts`), `ast.ts` (`types.ts`, `core_mechanics/effect_ids`, `core_mechanics/attributes`, `core_mechanics/dice_pool`), `constants_match.ts` (`types.ts`, `abilities/constants`), `resolve_functions_like.ts` (`types.ts`, `abilities/*`).
  - Layer 2: `combinators.ts` (`lexer.ts`, `normalize.ts`), `visitor.ts` (`ast.ts`).
  - Layer 3: `pattern_dsl.ts` (`lexer.ts`, `combinators.ts`), `lower.ts` (`types.ts`, `ast.ts`, `visitor.ts`), `frontends.ts` (`types.ts`, `normalize.ts`, `constants_match.ts`, `resolve_functions_like.ts`, `generated/feats.generated`).
  - **Outside pure `src/compiler/` (`src/scripts/`):** `audit_rules.ts` (`compiler/types`, `compiler/normalize`, `compiler/frontends`, `compiler/escape_hatches`, `compiler/data/combat_relevance_overrides`, `abilities/combat_styles`, `abilities/mystic_spheres`, `generated/feats.generated`, `typescript` compiler API, `fs`, `path`) and thin CLI entrypoint `audit_rules_corpus.ts`.
- **Why `audit_rules.ts` lives in `src/scripts/` & uses `ts.createSourceFile`:** Keeps `src/compiler/` 100% pure with zero per-file ESLint exemptions (`fs`/`path`/`typescript`/`process` blocked across all of `src/compiler/**/*.ts`), and avoids importing `builds/archetype_registry.ts` at runtime (which pulls in `Creature`).
- **Directory growth convention:** Keep `5a` flat (`13` files); introduce `src/compiler/parser/` and `src/compiler/lower/` subdirectories in Stage `5c`+ when domain modules multiply (mirroring `boardgame`'s split without premature churn). Keep test files modular per domain (`<= ~500–600L`).

### §2.3 Normalizer, Lexer, Combinators & Slot-Pattern DSL

- **`normalize.ts`:** Pure `stripLatexComments(text)` (preserving escaped `\%` and `\\%` line breaks), single shared `canonicalizeWord(raw)` helper (apostrophe `’` → `'` + `.toLowerCase()` — **never** duplicated in `lexer.ts`/`combinators.ts`), formatting-macro/brace stripping (`\glossterm`, `\abilitytag`, `\weapontag`, `\nonsectionlabel{...}`, `\sparkle`, `\rankline`, `\advancement`, `\pcref`, `\tref`), LaTeX quote normalization (`` ``...'' `` → `"..."`), and a **semantic macro map seeded from `lib/*.tex`** (`lib/damage.tex` `\damagerank*`/`\hprank*` incl. `*low`, `lib/buffs_and_debuffs.tex` `\braced`/`\shielded`/`\blinded`/`\enraged`/`\dominated`/`\helpless`/`\partiallyunaware`/`\squeezing`/etc., `lib/commands.tex` `\shortrange`/`\medrange`/`\plus`/`\minus`/`\briefly`, `lib/tags.tex`, `lib/active_abilities.tex` `\at*`, `\debuff{...}`). Unrecognized `\foo` macros pass through as `macro` tokens (reported by `audit:rules`). **Do not eagerly split on `. `** — keep sentence punctuation intact for single-stream multi-sentence parsing (preventing `boardgame`'s `continuations.ts` hack). Protects capitalized proper-noun spans from number-word rewriting; zero `\u0000` sentinels, zero fragile verb uninflection. Single shared module consumed by `frontends.ts` and `audit_rules.ts` (`--cluster-unparsed`).
- **`lexer.ts`:** Total single-pass scanner over **normalized** text preserving exact `SourceSpan` offsets **into that normalized string** (never slice raw LaTeX with normalized spans — diagnostics carry `clauseText` sliced from the normalized string alongside raw unit text when needed). Never throws; emits `unknown` tokens for unrecognized chars. Explicit token kinds: `word`, `int` (unsigned only — no greedy `SIGNED_NUM_RE`), `plus`, `minus`, `dice` (e.g. `2d6`), `range` (e.g. `3-5`), `ordinal` (e.g. `1st`), `percent`, `punct` (including `.` as a sentence boundary token), `macro`, `eof`, `unknown`.
- **`combinators.ts`:** Immutable `TokenCursor` (`index`, `tokens`, `source`) parsing **multi-sentence constructs directly over the single block/unit token stream** (sentence `.` is a normal token). Every parser returns `ParseOk<T> | ParseErr` where `ParseErr` carries `{ pos, expected: Set<string>, label? }`. **Furthest-`pos` merging rule:** `alt` unions `expected` sets **only** when `a.pos === b.pos` (keeping the strictly further error otherwise); `opt`/`many`/`seq` always propagate furthest `ParseErr`. **Compositional combinators over flat phrase tables** (avoiding `boardgame` `2f0f8cb`'s 8× duplicate target strings). Zero `sliceRaw()` string re-tokenization inside sub-parsers, zero magic token-count offset slicing.
- **`pattern_dsl.ts`:** Typed slot-pattern registry (`literal`, `int`, `dice`, `effect`, `defense`, `keyword`) validated at load/construction time. **Scoped deterministic validation:** rejects (throws on construction) exact duplicate templates, literal-prefix collisions, and overlapping finite-enum slots (`defense`/`effect`/`keyword` where declared finite), unless explicitly placed in documented `priority` groups. **Open-ended `rest` tails stay outside shadowing validation** (handled by explicit combinators). Forbid optional groups that silently change emitted AST semantics without capturing a flag; every rule with optional clauses requires **negative/reject tests**.

### §2.4 AST, Visitor, Parse-Only Gate & Escape Hatches

- **`ast.ts`:** Closed discriminated unions (`ClauseAst`, `TargetAst`, `DurationAst`, `ActionAst`) with typed handles (`EffectHandle`, `DefenseHandle`). No 1-of-1 bespoke concepts (Rule-of-Two gate); keep minimal in `5a`.
- **`visitor.ts`:** Single recursive `never`-exhaustive `mapAst`, `walkAst`, and short-circuiting `foldAst` (or predicate query) covering **all 4 AST unions** (`ClauseAst`, `TargetAst`, `DurationAst`, `ActionAst`). Every wrapper/container node must be traversed; no hand-copied recursive switches downstream.
- **`lower.ts`:** Separates `parseOnly(unit)` from `lowerAst(ast, unit)`. Fail-closed runtime helper `assertStrictCompileResult(result)` throws on `partial`, `unsupported`, or `unsupported_engine_gap` (allowing `partial` only when `mode: 'audit'`). No silent no-op lowerer branches; no synthetic runtime entities; no `JSON.stringify` lookahead (also banned by ESLint in `src/compiler/`).
- **`escape_hatches.ts`:** Closed `EscapeHatchCategory` union (initialized empty `{}` in `5a` since no real corpus units are compiled yet). Keys are **full namespaced `unitKey`** (never bare name). **Zero mutable module globals:** `evaluateEscapeHatches(entries, shadowParseFn)` and `findRuleOfTwoCandidates(entries)` take `entries` explicitly (and expose a `finally`-safe scoped override helper if tests register temporary overrides — avoiding `boardgame` `b7d2fa8` cross-suite leaks).

### §2.5 `resolveFunctionsLike()`, Constants & Front-Ends

- **`constants_match.ts`:** Whitespace-collapsed match lookup against all 12 boilerplate constants exported by `abilities/constants.ts` (`MULTIHIT_CRIT`, `POISON_CRIT`, `DELAYED_HALF`, `BURNING_HALF`, `BLEEDING_HALF`, `MINOR_STAMINA`, `EXCEPT_NOT_DEEP`, `BARRIER_COOLDOWN`, `BRIEF_COOLDOWN` — note contraction `can't`, `INJURY_CRIT`, `CRIT_BECOMES_CONDITION`, `BRIEF_PRONE`), supporting **both** whole-field matches and standalone sentence matches inside multi-sentence `effect`/`crit`/`exceptThat` before general parsing.
- **`resolve_functions_like.ts`:** Resolves `functionsLike` across **non-ritual** abilities (`spell | cantrip | maneuver | ability`); **rituals bypass `resolveFunctionsLike()`** (e.g., `Sculpt Appearance` at `rituals.ts:2781-2786` references `abilityType: 'ability', name: 'change appearance'`). **Zero hidden mutable cache:** exposes `buildAbilityIndex(sources)` returning an immutable case-insensitive `AbilityIndex` passed explicitly into `resolveFunctionsLike(index, caller, ...)` (fixing `get_maneuver_by_name.ts:12`'s case-sensitive lookup without global state). Rules:
  1. Disambiguate by `abilityType ?? callerKind` (fixes `'rain of arrows'` / `'static shock'` collision).
  2. Never mutate source objects; return `{ base: Readonly<ActiveAbility>, exceptThatChain: readonly string[], ... }` rather than `structuredClone`.
  3. Universal-ability map contains **strictly** `{ trip, grapple }` sourced verbatim from `comprehensive_codex/Combat.tex:785,711`.
  4. Preserve **chained** `exceptThat` clauses in base-to-leaf order (`exceptThatChain: string[]`), plus `mass` / `oneYear` modifiers.
  5. Cycle detection via `visited` set keyed on `${kind}:${name.toLowerCase()}`.
  6. Missing base returns loud diagnostic `{ ok: false, reasonCode: 'MISSING_BASE_ABILITY', ... }` (never silently swallowed).
- **`frontends.ts`:** Thin typed extractors producing `IntermediateUnit[]`:
  - Maneuvers / spells / cantrips (`attack` + `resolveFunctionsLike` + `effect` + `cost` + `type`).
  - Feats (`FEATS_DATA` → keyed `feat_feature:${featName}:${level ?? 'none'}:${occurrenceIndex}`, separating `descriptionRaw`, `embeddedAbilities[]`, and same-feat `\plus` delta links matching `baseName` → `baseName\plus`).
  - Archetypes / augments (`\rank{N}` slicer yielding per-rank clauses + `\parhead{Title}` splitter distinguishing maneuver/spell augments from non-augment headers).
  - Materials stub (accepts parsed `Equipment.tex` + `Dragon Types` row objects).

### §2.6 Dynamic Combat-Relevance Overrides & Audit CLI

- **`data/combat_relevance_overrides.ts`:** Small hand-maintained map keyed on namespaced `unitKey`:
  ```ts
  export type RelevanceOwner = '5c' | '5d' | '5e' | '5f' | '5g' | 'excluded_non_combat';
  export interface RelevanceOverride {
    readonly owner: RelevanceOwner;
    readonly reason: string;
  }
  export const COMBAT_RELEVANCE_OVERRIDES: Readonly<Record<string, RelevanceOverride>> = { ... };
  ```
  Automatic rules in `src/scripts/audit_rules.ts` handle the bulk (`rituals` → `excluded_non_combat`; spells/cantrips with `roles` solely in `['narrative', 'mobility']` → `excluded_non_combat`; maneuvers → `5e`; other spells/cantrips → `5f`; materials → `5d`; feat features with `Combat`/`Casting` tags → `5g`; augment `\parhead` headers whose stripped title ends with `Maneuver` or `Spell` → `5d`, stripping trailing `\sparkle` and `\nonsectionlabel{...}` first; `Rituals` `\parhead` → `excluded_non_combat`). Hand-maintained overrides cover only judgment calls (`Skill`/`General`/`Ancestry` combat features, non-combat archetype rank abilities, non-augment `* Spell` entries like `Soulwoven Spell` at `wizard.ts:232`, and combat-relevant non-augment `\parhead` headers like `Arcane Tattoo`, `Sphere Specialization`, `Covenant of ...` → `5g`).
- **`src/scripts/audit_rules.ts` / `src/scripts/audit_rules_corpus.ts`:** Scans all 6 corpora live (`459` archetype rank abilities, `70` `\\parhead{` headers — strict regex so the `8` `\\subparhead{` headers in `paladin.ts:45-48,105-109` stay folded into their parent `RankAbility` — `428` feat features + `32` embedded, `302` maneuvers, `21` cantrips + `957` spells, `169` rituals, `15` materials + `12` `Dragon Types` rows from `Equipment.tex:718-815` & `Feats.tex:670`). When reading `builds/archetype_registry.ts` and `classes/archetypes/*.ts` via `ts.createSourceFile`, handle both direct `return [...]` and `const abilities: RankAbility[] = [...]; return abilities;` (`9` functions), reading cooked `.text` (not `.getText()`) on `ts.NoSubstitutionTemplateLiteral`. Prints per-corpus `combatRelevant %`, `totalCorpus %`, owner counts, **all unmapped `\macro` tokens** across the 6 corpora (checking against `normalize.ts`'s `lib/*.tex`-seeded map), missing-mechanic `5b` shortlist, `--cluster-unparsed --min-count <n>` clusters (reusing `normalize.ts`), and `[RULE OF TWO CANDIDATE]` warnings. Exits non-zero if any duplicate `unitKey`, missing non-ritual `functionsLike` base, or unclassified unit exists.

---

## §3 Ordered Steps

### Step 1 — Extract pure leaf modules & lock ESLint purity boundary
- **Contracts:** `§2.1`
- **Files:** `typescript/src/core_mechanics/tag_utils.ts`, `tag_utils.test.ts`, `effect_ids.ts`, `effect_ids.test.ts`, `typescript/src/combat/ability_adapter.ts`, `action_ai.ts`, `combat_context.ts`, `combat_turn.ts`, `ability_adapter.test.ts`, `typescript/eslint.config.mjs`
- **Worker Gate:** `npx.cmd vitest run src/core_mechanics/tag_utils.test.ts src/core_mechanics/effect_ids.test.ts src/combat/ability_adapter.test.ts` + `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint` + negative `rg`
- **Wave / Final Gate:** None (`inline`)
- **Model:** `inherit`
- [x] Create `tag_utils.ts` (zero imports) with `normalizeTagString` moved verbatim from `ability_adapter.ts:54-66`; update `ability_adapter.ts`, `action_ai.ts`, `combat_context.ts`, `combat_turn.ts`, and `ability_adapter.test.ts` to import from `@src/core_mechanics/tag_utils` (no re-export shim).
- [x] Create `effect_ids.ts` (zero imports) implementing the exact `28 / 18 / 3` partition and `classifyEffectId`.
- [x] Add `tag_utils.test.ts` and `effect_ids.test.ts` (asserting pairwise disjointness, `41/41` coverage of `BASE_APPLIED_EFFECTS`, and `27/27` `combat_types.ts` `EffectId` subset + `'enraged'` delta — reading `combat_types.ts` union or maintaining an explicit tested mirror).
- [x] Update `eslint.config.mjs` with a `src/compiler/**/*.ts` rule (ignoring `*.test.ts`) blocking `CURRENT_SHEET_RELATIVE_IMPORT_PATTERN`, `creature`, `weapons`, `damage_calculation`, `sheet_worker`, `extract_feats`, `builds/`, `classes/archetypes`, `stock_characters/`, `combat/`, Node/compiler APIs (`fs`, `node:fs`, `path`, `node:path`, `process`, `typescript`), `JSON.stringify` AST lookahead (`no-restricted-syntax`), `Math.random()`, and `setCurrentCharacterSheet`. (Allow only pure leaves plus `abilities/`, `generated/`, and `core_mechanics/{effect_ids,attributes,dice_pool,tag_utils}`.)
- [x] Negative gate: `rg -n "from '@src/combat/ability_adapter'" typescript/src/combat/action_ai.ts typescript/src/combat/combat_context.ts typescript/src/combat/combat_turn.ts` returns `0` matches.

### Step 2 — Build compiler core: types, normalizer, lexer, combinators & slot-pattern DSL
- **Contracts:** `§2.2, §2.3`
- **Files:** `typescript/src/compiler/types.ts`, `normalize.ts`, `lexer.ts`, `combinators.ts`, `pattern_dsl.ts`, `normalize.test.ts`, `lexer.test.ts`, `pattern_dsl.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/normalize.test.ts src/compiler/lexer.test.ts src/compiler/pattern_dsl.test.ts` + `npx.cmd prettier --write` on touched files
- **Wave / Final Gate:** `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint,prettier-check`
- **Model:** `inherit`
- [x] Create `types.ts` with closed `CorpusKind`, `CompileStatus`, `CompileReasonCode`, `SourceSpan`, `CompileDiagnostic`, `IntermediateUnit`, and `CompileResult` contracts.
- [x] Create `normalize.ts` (comment-safe `stripLatexComments`, single shared `canonicalizeWord`, `lib/*.tex`-seeded semantic macro map covering `damage.tex`/`buffs_and_debuffs.tex`/`commands.tex`/`tags.tex`/`active_abilities.tex`, **no eager `. ` sentence splitting**, proper-name protection against number-word rewriting, zero `\u0000` sentinels).
- [x] Create `lexer.ts` (total single-pass lexer over normalized text; normalized-string `SourceSpan`, unsigned `int` + separate `plus`/`minus`, explicit `dice` `2d6`, `range` `3-5`, `ordinal` `1st`, `.` as `punct`, `unknown` fallback; reuses `canonicalizeWord`; never throws).
- [x] Create `combinators.ts` (`TokenCursor` parsing multi-sentence streams directly; furthest-`pos` `ParseErr` merging with `expected: Set<string>` unioned only on equal `pos`; zero `sliceRaw()` re-tokenization; no magic token-count offset slicing; compositional combinator helpers).
- [x] Create `pattern_dsl.ts` with scoped load-time validation rejecting exact duplicate templates, literal-prefix collisions, and finite-enum slot overlaps (open `rest` tails excluded from shadowing checks; optional clauses cannot silently alter semantics without capturing a flag).
- [x] Write unit tests covering `\%` / `\\%` comment edge cases, `lib/*.tex` macro normalization (`\damageranktwo`, `\hprankthreelow`, `\braced`, `\medrange`), proper-name preservation, `2d6` / `3-5` / `1st` / `1+2` / `.` / invalid-char lexing, furthest-`pos` `Set<string>` error merging, multi-sentence cursor parsing, and pattern duplicate/prefix/finite-enum rejection **plus negative/reject tests for optional clauses**.

### Step 3 — Build AST, `never`-exhaustive visitor, fail-closed lowerer gate & escape hatches
- **Contracts:** `§2.2, §2.4`
- **Files:** `typescript/src/compiler/ast.ts`, `visitor.ts`, `lower.ts`, `escape_hatches.ts`, `visitor.test.ts`, `escape_hatches.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/visitor.test.ts src/compiler/escape_hatches.test.ts` + `npx.cmd prettier --write` on touched files
- **Wave / Final Gate:** Coordinated after Wave 3 (shared with Step 4)
- **Model:** `inherit`
- [x] Create `ast.ts` with minimal closed discriminated unions (`ClauseAst`, `TargetAst`, `DurationAst`, `ActionAst`) and typed handles (`EngineEffectId`, `RiseDefense`, `DicePool`).
- [x] Create `visitor.ts` with single `never`-exhaustive `mapAst`, `walkAst`, and short-circuiting `foldAst` covering all 4 AST unions.
- [x] Create `lower.ts` separating `parseOnly` from lowering and exporting fail-closed `assertStrictCompileResult` (throws on `partial` / `unsupported` / `unsupported_engine_gap` unless `mode: 'audit'`).
- [x] Create `escape_hatches.ts` with closed `EscapeHatchCategory`, `unitKey`-keyed registry (empty `{}` in `5a`), explicit-input `evaluateEscapeHatches(entries, shadowParseFn)` (`graduationReady`) and `findRuleOfTwoCandidates(entries)`, plus `finally`-safe scoped override helper for tests (zero mutable module globals).
- [x] Write `visitor.test.ts` (asserts every AST wrapper/container variant across all 4 unions is traversed by `map`/`walk`/`fold` + reusable parameter-invariance test helper) and `escape_hatches.test.ts` (full `unitKey` scoping, `graduationReady` flagging, Rule-of-Two `>= 2` detection, scoped override cleanup, fail-closed `partial` rejection).

### Step 4 — Build corpus front-ends, constants short-circuit, `resolveFunctionsLike()` & fix `* Parry`
- **Contracts:** `§2.5`
- **Files:** `typescript/src/abilities/combat_styles/unbreakable_defense.ts`, `typescript/src/compiler/constants_match.ts`, `resolve_functions_like.ts`, `frontends.ts`, `resolve_functions_like.test.ts`, `frontends.test.ts`
- **Worker Gate:** `npx.cmd vitest run src/compiler/resolve_functions_like.test.ts src/compiler/frontends.test.ts` + `npx.cmd prettier --write` on touched files + `Parry` negative `rg`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint,prettier-check` + `rg -n "abilityType: 'ability'" typescript/src/abilities/combat_styles/unbreakable_defense.ts` (`0` matches)
- **Model:** `inherit`
- [x] Remove `abilityType: 'ability'` from `Flamboyant Parry`, `Redirecting Parry`, and `Reflective Parry` in `unbreakable_defense.ts:24,39,55`.
- [x] Create `constants_match.ts` matching all 12 boilerplate constants from `abilities/constants.ts` (whitespace-collapsed, whole-field and standalone-sentence matches incl. `BRIEF_COOLDOWN`'s `can't`).
- [x] Create `resolve_functions_like.ts` exporting `buildAbilityIndex(sources)` (immutable case-insensitive index, zero mutable global state) and `resolveFunctionsLike(index, caller, ...)` with corpus/`abilityType` disambiguation, universal-ability map strictly `{ trip, grapple }` (`Combat.tex:785,711`), chained `exceptThatChain`, `mass`/`oneYear`, cycle guard, non-mutating return (no `structuredClone`), and loud `MISSING_BASE_ABILITY` diagnostic.
- [x] Create `frontends.ts` with thin adapters for maneuvers, spells/cantrips, feats (`FEATS_DATA` keyed `feat_feature:...` + embedded + `\plus` delta pairing), archetype `\rank{N}` slicer + `\parhead` splitter, and materials stub.
- [x] Write `resolve_functions_like.test.ts` (covers `trip`/`grapple`, `'rain of arrows'`/`'static shock'` disambiguation, `Flamboyant Parry` resolving to maneuver `Parry`, case-insensitive maneuver lookup, chained `exceptThat`, missing base, cycle guard) and `frontends.test.ts` (`12/12` `constants.ts` whole-field & multi-sentence matches, `\rank{N}` slicing, `\parhead` splitting, `Steady Bolts` → `Steady Bolts\plus` pairing).

### Step 5 — Build dynamic combat-relevance overrides, 6-corpus audit CLI & `corpus.test.ts`
- **Contracts:** `§2.6`
- **Files:** `typescript/src/compiler/data/combat_relevance_overrides.ts`, `typescript/src/scripts/audit_rules.ts`, `typescript/src/scripts/audit_rules_corpus.ts`, `typescript/src/scripts/audit_rules.test.ts`, `typescript/src/compiler/corpus.test.ts`, `typescript/package.json`
- **Worker Gate:** `npx.cmd vitest run src/scripts/audit_rules.test.ts src/compiler/corpus.test.ts` + `npm.cmd run audit:rules -- --cluster-unparsed --min-count 3`
- **Wave / Final Gate:** `npm.cmd run verify -- --gates eol,feats-lock,typecheck,lint,prettier-check`
- **Model:** `inherit`
- [x] Create `data/combat_relevance_overrides.ts` documenting manual classifications (non-combat archetype rank abilities, combat-relevant `Skill`/`General`/`Ancestry` feat features, `Soulwoven Spell` at `wizard.ts:232` as `5g` non-augment, and combat-relevant non-augment `\parhead` headers like `Arcane Tattoo`, `Sphere Specialization`, `Covenant of ...` → `5g`).
- [x] Create `src/scripts/audit_rules.ts` (outside pure `src/compiler/`) reading `builds/archetype_registry.ts` and `classes/archetypes/*.ts` via `ts.createSourceFile` (handling `const abilities: RankAbility[] = [...]` and cooked `.text`; strict `\\parhead\{` matching for `70` headers; zero `Creature` runtime import), live `allCombatStyles`/`allMysticSpheres`/`rituals`/`FEATS_DATA`, and read-only `Equipment.tex:718-815` + `Feats.tex:670` (`Dragon Types`). Implement dynamic classification (stripping `\sparkle` and `\nonsectionlabel{...}` before matching), **unmapped `\macro` reporting across all 6 corpora**, `--cluster-unparsed --min-count <n>` reusing `normalize.ts`, Rule-of-Two `[RULE OF TWO CANDIDATE]` warning, and Stage `5b` missing-mechanic shortlist.
- [x] Create `src/scripts/audit_rules_corpus.ts` and add `"audit:rules"` script to `typescript/package.json`.
- [x] Write `src/scripts/audit_rules.test.ts` (asserts exact corpus counts incl. `70` `\parhead` not `78`, `15` materials + `12` `Dragon Types`, `'rain of arrows'`/`'static shock'` distinct `unitKey`s, `Spellfused Maneuver\sparkle` & `Soulwoven Spell` classification, unmapped-macro reporting, clustering determinism, Rule-of-Two warning, and `0` missing non-ritual `functionsLike` bases).
- [x] Write `src/compiler/corpus.test.ts` monotonic ratchet (`compiled >= 0`, `escapeHatch <= 0`, `0` duplicate `unitKey`s, `0` unexpected `graduationReady`, `0` unclassified live units).

### Step 6 — Author `rules-compiler` skill, `skill_map.test.ts`, regenerate LaTeX & exit gate
- **Contracts:** `§1, §2.2`
- **Files:** `.agent/skills/rules-compiler/SKILL.md`, `typescript/src/compiler/skill_map.test.ts`, `.agent/planning/rules_compiler_plan.md` (status + `5b` shortlist), generated `.tex` outputs from `bin/rtgen.ps1` (only if `unbreakable_defense` prose changes)
- **Worker Gate:** `npx.cmd vitest run src/compiler/skill_map.test.ts`
- **Wave / Final Gate:** Full `npm.cmd run verify`
- **Model:** `inherit`
- [x] Create `.agent/skills/rules-compiler/SKILL.md` listing every non-test `.ts` file under `typescript/src/compiler/` by relative path (`13` pure files, including `data/combat_relevance_overrides.ts`), documenting `src/scripts/audit_rules.ts` and `src/scripts/audit_rules_corpus.ts` separately as outside `src/compiler/`, plus the 4-file vertical slice rule, Rule-of-Two gate, reserved `5c`+ `parser/`/`lower/` layout, dynamic overrides workflow, and `npm.cmd run audit:rules` commands.
- [x] Create `skill_map.test.ts` recursively checking 1:1 parity of relative paths between non-test `.ts` files in `typescript/src/compiler/` and `SKILL.md` entries.
- [x] Run `bin/rtgen.ps1` (from repo root) and verify `git diff` updates the 3 `* Parry` maneuver descriptions (`\ability{parry} ability` → `\maneuver{parry} maneuver`) plus the pre-existing `Flamboyant Parry` drift (`\dazzled` → `\distracted` at `combat_style_descriptions.tex:2945`); stop and flag if unexpected unrelated files change.
- [x] Run full `npm.cmd run verify` (and `npm.cmd run lint:latex` on any changed `.tex` files).
- [x] Update `rules_compiler_plan.md` §0 Stage Tracker (`5a` → `Done`, `5b` → `Next`), record verified audit counts + unmapped macro summary + Stage `5b` missing-mechanic shortlist, and sync `5a`'s scope refinements (dynamic derivation + `combat_relevance_overrides.ts` instead of a checked-in auto-generated manifest; `audit_rules.ts` under `src/scripts/`; pure-infra `5a` deferring real-corpus lowering, rules-text hash locks, and corpus invariance tests to `5c`).

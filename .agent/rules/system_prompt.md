---
trigger: always_on
---

# Rise System Prompt

Concise workspace map, canonical commands, and domain-rule pointers. Mechanical invariants (Unix-utility guards, generated-file edit blocks, bounded reads on monoliths/logs, ESLint rules, test isolation, and LaTeX syntax checks) are enforced by hooks and scripts rather than repeated here.

## Canonical Commands (`typescript/` unless noted)

- **Verify changes (batched gate):** `npm.cmd run verify` (default gates: `eol,feats-lock,typecheck,lint,prettier-check,test,validate:stamina,validate:monsters,lint:latex`; opt-in: `--negative-grep <path>=<regex>`; also supports `--changed`, `--test-path <path>`, `--show-warnings`, `--max-errors <n>`, `--json`)
- **Typecheck (both configs):** `npm.cmd run typecheck` (runs `tsc --noEmit` on `tsconfig.json` and `tsconfig.test.json`)
- **Build & run compiled JS:** `npm.cmd run build` (stamp-cached `tsc --incremental --noEmitOnError` + `tsc-alias` into `dist/`); `npm.cmd run run:compiled -- <script> [args...]` (CPU-heavy/repeated `package.json` scripts already use this launcher)
- **Run full tests:** `npm.cmd run test` (runs `vitest run --reporter=minimal` directly against `src/**/*.test.ts`)
- **Run single test:** `npx.cmd vitest run src/<path>.test.ts`
- **Validate domain rules:** `npm.cmd run validate_stamina`, `npm.cmd run validate_monsters`, `npm.cmd run validate_spells -- --all`
- **Audit rules compiler:** `npm.cmd run audit:rules -- --corpus <kind> --unparsed [--terms a,b,c] [--cluster] [--out <path>]` (pass `--silent` when piping `--json`; run scratch `.ts` scripts importing `@src/*` from `typescript/` via `npx.cmd tsx --tsconfig tsconfig.json <path>`)
- **LaTeX lint & log triage:** `npm.cmd run lint:latex -- [paths...]`, `npm.cmd run parse_latex_log -- [log-file...]`
- **Generate TypeScript → LaTeX:** `bin/rtgen.ps1` (Windows) / `bin/rtgen` (Unix) from repo root
- **Generate art & assets:** `bin/rgen` from repo root
- **Generate Rust → LaTeX:** run `cargo` / `./rust/src/bin/generate_rust_files.fish` from repo root (ignore `rust/target/` in searches)
- **Plan checkbox helper:** `npm.cmd run plan:check -- [--uncheck] [--all | --section <heading>] <plan-file> [match-substring...]` (`--all` and `--section` are mutually exclusive)

## Conditional Domain Rules (read when relevant)

- **Characters & progression:** `characters.md`, `classes.md`, `class_archetype_design.md`, `creatures.md`, `feats.md`
- **Combat & math:** `combat.md`, `combat-math.md`
- **Abilities & gear:** `spells.md`, `maneuvers.md`, `equipment.md`, `spell-editing-workflow.md`
- **Character sheet & UI:** `character_sheet.md`, `monster_ui_development.md`, `ui_comboboxes.md`
- **Code & LaTeX:** `typescript.md`, `latex.md`, `debug_latex.md`, `writing-style.md`

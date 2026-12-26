---
trigger: model_decision
description: Applied when editing LaTeX (.tex) files to ensure adherence to Rise project coding and formatting standards.
---

# Rise LaTeX Standards

Run `npm.cmd run lint:latex -- <path>` (from `typescript/`) to check mechanical rules (`\%`, unescaped `&`, raw `+N`/`-N`, `\glossterm` buff misuse, duplicate wraps).

- **Line Breaks**: Put each new sentence on its own line.
- **First-Instance Wrapping**: Wrap only the **first instance** of a game term in each paragraph or ability block; subsequent mentions stay plaintext.
- **Terminology Macros**:
  - `\ability{...}` (lowercase) for specific named abilities (never `\textit{...}`).
  - `\glossterm{...}` for terms in `core_book/Glossary.tex`.
  - Buff/debuff macros from `lib/buffs_and_debuffs.tex` (e.g., `\blinded`, `\prone`, `\empowered`).
  - `\plusX` / `\minusX` for numeric modifiers.
  - `\sphere{...}`, `\combatstyle{...}`, `\weapontag{...}`, `\abilitytag{...}`, `\trait{...}`.
  - `\pcref{Label}` for page refs, `\tref{Label}` / `\trefnp{Label}` for table refs.
- **Ability Environments**: `\begin{activeability}{Name}[Tags]`, `\begin{magicalactiveability}{Name}{Tags}`, `\begin{sustainability}{Name}{Tags}`, and `\begin{attuneability}{Name}{Tags}`.

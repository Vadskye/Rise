import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { extractMacroDefinitions, lintTexFile, loadDefinedMacros } from './lint_latex';

const tempDirs: string[] = [];

function makeTempTex(content: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lint-latex-test-'));
  tempDirs.push(dir);
  const filePath = path.join(dir, 'sample.tex');
  fs.writeFileSync(filePath, content, 'utf8');
  return filePath;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('lintTexFile', () => {
  it('resets duplicate tracking on structural headings, list items, entry macros, and block envs', () => {
    const content = [
      '\\glossterm{power} and \\ability{shove}.',
      '\\parhead{Next} \\glossterm{power} and \\ability{shove}.',
      '\\par \\glossterm{power} and \\ability{shove}.',
      '\\item \\glossterm{power} and \\ability{shove}.',
      '\\itemhead{Item} \\glossterm{power} and \\ability{shove}.',
      '\\magicalitemhead{Magic} \\glossterm{power} and \\ability{shove}.',
      '\\subcf{Sub} \\glossterm{power} and \\ability{shove}.',
      '\\subparhead{SubPar} \\glossterm{power} and \\ability{shove}.',
      '\\chapter{Ch} \\glossterm{power} and \\ability{shove}.',
      '\\section*{Sec} \\glossterm{power} and \\ability{shove}.',
      '\\ff{Feat} \\glossterm{power} and \\ability{shove}.',
      '\\magicalcf{MCF} \\glossterm{power} and \\ability{shove}.',
      '\\buffdef{Buff} \\glossterm{power} and \\ability{shove}.',
      '\\weapontagdef{Tag} \\glossterm{power} and \\ability{shove}.',
      '\\abilitytagdef{ATag} \\glossterm{power} and \\ability{shove}.',
      '\\begin{activeability}',
      '\\glossterm{power} and \\ability{shove}.',
      '\\end{activeability}',
      '\\glossterm{power} and \\ability{shove}.',
      '\\glossterm{speed} \\parhead{Mid} \\glossterm{speed}.',
    ].join('\n');

    const issues = lintTexFile(makeTempTex(content), new Set());
    expect(issues).toEqual([]);
  });

  it('still flags duplicate glossterm and ability within the same block or line', () => {
    const content = [
      '\\parhead{Block}',
      'First \\glossterm{speed} and \\ability{grapple}.',
      'Second \\glossterm{speed} and \\ability{grapple}.',
      'Same line \\glossterm{reach} and \\glossterm{reach}.',
    ].join('\n');

    const issues = lintTexFile(makeTempTex(content), new Set());
    expect(issues.map((i) => ({ line: i.line, rule: i.rule }))).toEqual([
      { line: 3, rule: 'duplicate-glossterm' },
      { line: 3, rule: 'duplicate-ability' },
      { line: 4, rule: 'duplicate-glossterm' },
    ]);
  });

  it('does not reset duplicate tracking on comment-only lines, but resets on blank lines', () => {
    const content = [
      'First \\glossterm{maximum stamina}.',
      '% TODO revisit wording',
      'Second \\glossterm{maximum stamina}.',
      '',
      'Third \\glossterm{maximum stamina}.',
    ].join('\n');

    const issues = lintTexFile(makeTempTex(content), new Set());
    expect(issues.map((i) => ({ line: i.line, rule: i.rule }))).toEqual([
      { line: 3, rule: 'duplicate-glossterm' },
    ]);
  });

  it('resets duplicate tracking at table row endings inside dtabularx without hiding same-row duplicates', () => {
    const content = [
      '\\begin{dtabularx}{XX}',
      '\\glossterm{power} & \\glossterm{power} \\\\ \\tableheaderrule',
      '\\glossterm{power} & text \\\\',
      '\\glossterm{power} & more \\\\[2pt]',
      '\\glossterm{power} & end \\\\',
      '\\end{dtabularx}',
    ].join('\n');

    const issues = lintTexFile(makeTempTex(content), new Set());
    expect(issues.map((i) => ({ line: i.line, rule: i.rule }))).toEqual([
      { line: 2, rule: 'duplicate-glossterm' },
    ]);
  });

  it('flags bare unescaped percent in prose but ignores inline comments', () => {
    const content = ['Deals 50% damage.', 'Deals 50\\% damage. % roughly 50% of max'].join('\n');

    const issues = lintTexFile(makeTempTex(content), new Set());
    expect(issues.map((i) => ({ line: i.line, rule: i.rule }))).toEqual([
      { line: 1, rule: 'unescaped-percent' },
    ]);
  });

  it('emits every raw-modifier-sign occurrence on a line', () => {
    const content = 'You take a -2 penalty to hit and gain a +2 bonus to damage.';

    const issues = lintTexFile(makeTempTex(content), new Set());
    expect(issues.map((i) => ({ rule: i.rule, message: i.message }))).toEqual([
      { rule: 'raw-modifier-sign', message: 'Use \\minus2 instead of "-2"' },
      { rule: 'raw-modifier-sign', message: 'Use \\plus2 instead of "+2"' },
    ]);
  });

  it('flags buff-as-glossterm with the dedicated macro suggestion', () => {
    const content = 'The creature is \\glossterm{resistant} to fire.';

    const issues = lintTexFile(makeTempTex(content), new Set(['resistant']));
    expect(issues.map((i) => ({ rule: i.rule, message: i.message }))).toEqual([
      { rule: 'buff-as-glossterm', message: 'Use \\resistant instead of \\glossterm{resistant}' },
    ]);
  });

  it('extracts custom macros from newcommand, DeclareDocumentCommand, and def', () => {
    const libDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lint-latex-lib-'));
    tempDirs.push(libDir);
    fs.writeFileSync(
      path.join(libDir, 'macros.tex'),
      [
        '\\newcommand{\\featlevel}[1]{\\textbf{Level #1}}',
        '\\DeclareDocumentCommand{\\risebadge}{m}{[#1]}',
        '\\def\\quicktag{TAG}',
        '% \\newcommand{\\commentedout}{NOPE}',
      ].join('\n'),
      'utf8',
    );

    const defined = loadDefinedMacros(libDir);
    expect(defined.has('featlevel')).toBe(true);
    expect(defined.has('risebadge')).toBe(true);
    expect(defined.has('quicktag')).toBe(true);
    expect(defined.has('commentedout')).toBe(false);

    expect(extractMacroDefinitions('\\renewcommand{\\customcmd}{x}').has('customcmd')).toBe(true);
  });

  it('flags \\level{9} as undefined when \\featlevel is defined and skips comments and allowlisted macros', () => {
    const content = [
      '\\textbf{Header}',
      'Prerequisite: \\level{9} and \\featlevel{3}.',
      '% \\notarealmacro{1}',
      '\\newcommand{\\localhelper}{ok}',
    ].join('\n');

    const issues = lintTexFile(makeTempTex(content), new Set(), new Set(['featlevel']));
    expect(issues.map((i) => ({ line: i.line, rule: i.rule, message: i.message }))).toEqual([
      {
        line: 2,
        rule: 'undefined-macro',
        message: 'Undefined macro "\\level" (not defined in lib/*.tex or standard allowlist)',
      },
    ]);
  });
});

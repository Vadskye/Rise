import { describe, expect, it } from 'vitest';
import {
  KNOWN_LATEX_MACROS,
  NOOP_LIST_ENVIRONMENTS,
  canonicalizeWord,
  normalizeForClustering,
  normalizeUnitText,
  stripLatexComments,
} from '@src/compiler/normalize';

describe('stripLatexComments', () => {
  it('strips plain comments while preserving newlines', () => {
    const input = 'Deal 2d6 % inline comment\ndamage';
    expect(stripLatexComments(input)).toBe('Deal 2d6 \ndamage');
  });

  it('preserves escaped percent signs', () => {
    const input = '50\\% miss chance % real comment';
    expect(stripLatexComments(input)).toBe('50\\% miss chance ');
  });

  it('strips comments immediately after a line break double backslash', () => {
    const input = 'Line 1 \\\\% trailing comment\nLine 2';
    expect(stripLatexComments(input)).toBe('Line 1 \\\\\nLine 2');
  });

  it('preserves escaped percent following a line break', () => {
    const input = 'Line 1 \\\\\\%% comment';
    expect(stripLatexComments(input)).toBe('Line 1 \\\\\\%');
  });
});

describe('canonicalizeWord', () => {
  it('lowercases and normalizes curly apostrophes', () => {
    expect(canonicalizeWord('Target\u2019s')).toBe("target's");
    expect(canonicalizeWord('CAN\u2019T')).toBe("can't");
  });
});

describe('normalizeUnitText', () => {
  it('expands lib/damage.tex macros without prefix collision', () => {
    expect(normalizeUnitText('Deal \\damageranktwo.')).toBe('Deal 1d10 damage + half power.');
    expect(normalizeUnitText('Heal \\hprankthreelow.')).toBe('Heal 3d8 hit points.');
    expect(normalizeUnitText('Deal \\damagerankonelow.')).toBe('Deal 1d10 damage.');
  });

  it('expands lib/buffs_and_debuffs.tex and lib/commands.tex macros', () => {
    expect(normalizeUnitText('Gain \\braced at \\medrange.')).toBe('Gain braced at Medium range.');
    expect(normalizeUnitText('Target is \\partiallyunaware \\briefly.')).toBe(
      'Target is partially unaware briefly.',
    );
    expect(normalizeUnitText('Gain \\plus2 or \\minus2.')).toBe('Gain +2 or -2.');
  });

  it('expands lib/tags.tex and unwraps formatting macros', () => {
    expect(
      normalizeUnitText(
        '\\atFire \\glossterm[opt]{hit} with \\abilitytag{Impact} and \\debuff{prone}\\sparkle.',
      ),
    ).toBe('Fire hit with Impact and prone.');
    expect(
      normalizeUnitText(
        '\\nonsectionlabel{foo}See \\pcref{Weapon Tags} and \\tref{Armor}. \\advancement Extra.',
      ),
    ).toBe('See Weapon Tags and Armor. Advancement: Extra.');
  });

  it('expands nested formatting macros and normalizes LaTeX quotes', () => {
    const input = "\\textbf{Gain \\damagerankzero} ``Strike'' \\rankline Next.";
    expect(normalizeUnitText(input)).toBe('Gain 1d4 damage + half power "Strike" Next.');
  });

  it('passes unrecognized macros through untouched', () => {
    const normalized = normalizeUnitText('Invoke \\mysteryMacro on target.');
    expect(normalized).toBe('Invoke \\mysteryMacro on target.');
    expect(KNOWN_LATEX_MACROS.has('mysteryMacro')).toBe(false);
    expect(KNOWN_LATEX_MACROS.has('damageranktwo')).toBe(true);
    expect(KNOWN_LATEX_MACROS.has('braced')).toBe(true);
  });

  it('preserves sentence periods in a single stream without sentinel chars', () => {
    const normalized = normalizeUnitText('First sentence. Second sentence.');
    expect(normalized).toBe('First sentence. Second sentence.');
    expect(normalized.includes('\u0000')).toBe(false);
  });

  it('rewrites lowercase and sentence-initial number words', () => {
    expect(normalizeUnitText('Two creatures take three damage.')).toBe(
      '2 creatures take 3 damage.',
    );
  });

  it('protects capitalized proper-noun spans and pronoun one from rewriting', () => {
    expect(normalizeUnitText('Travel to Two Rivers for Order of Seven.')).toBe(
      'Travel to Two Rivers for Order of Seven.',
    );
    expect(normalizeUnitText('No one can move.')).toBe('No one can move.');
  });

  it('strips \\longreminder{...} completely and registers it in KNOWN_LATEX_MACROS', () => {
    expect(
      normalizeUnitText(
        "Gain a \\plus10 foot bonus to speed. \\longreminder{This doesn't increase your \\glossterm{available movement} this turn.}",
      ),
    ).toBe('Gain a +10 foot bonus to speed.');
    expect(KNOWN_LATEX_MACROS.has('longreminder')).toBe(true);
  });

  it('replaces literal $name with creature after macro expansion', () => {
    expect(normalizeUnitText('At the end of its turn, the $name rolls 1d10.')).toBe(
      'At the end of its turn, the creature rolls 1d10.',
    );
  });

  it('strips columntable and dtabularx blocks and handles trefnp/columncaption/textwidth/columnwidth/lcol', () => {
    const draconicBloodline = `
      Choose a type of dragon from among the dragons on \\trefnp{Draconic Bloodline Types}.
      You have the blood of that type of dragon in your veins.
      \\begin{columntable}
        % comment
        \\columncaption{Draconic Bloodline Types}
        \\begin{dtabularx}{\\columnwidth}{l >{\\lcol}X >{\\lcol}X}
          \\tb{Dragon} & \\tb{Tag} & \\tb{Mystic Sphere} \\tableheaderrule
          Black & \\atAcid & \\sphere{toxicology} \\\\
        \\end{dtabularx}
      \\end{columntable}
    `;
    const normalizedBloodline = normalizeUnitText(draconicBloodline);
    expect(normalizedBloodline).not.toContain('\\begin');
    expect(normalizedBloodline).not.toContain('&');
    expect(normalizedBloodline).toContain('Draconic Bloodline Types');

    const wildspell = `
      When you do, roll 1d10 and apply the corresponding wild magic effect from the table below.
      \\begin{columntable}
        \\begin{dtabularx}{\\textwidth}{l X}
          \\tb{Roll} & \\tb{Effect} \\tableheaderrule
          1 & The spell repeats \\\\
        \\end{dtabularx}
      \\end{columntable}
      Some wild magic effects cannot be meaningfully applied to all spells.
    `;
    const normalizedWildspell = normalizeUnitText(wildspell);
    expect(normalizedWildspell).not.toContain('\\begin');
    expect(normalizedWildspell).not.toContain('&');
    expect(normalizedWildspell).toContain('Some wild magic effects cannot be meaningfully applied');

    const standaloneTable = `
      Intro \\columncaption{Sample Caption}
      \\begin{dtabularx}{\\textwidth}{l >{\\lcol}X}
        A & B \\\\
      \\end{dtabularx}
      Outro \\columnwidth \\textwidth \\lcol
    `;
    const normalizedStandalone = normalizeUnitText(standaloneTable);
    expect(normalizedStandalone).not.toContain('\\begin');
    expect(normalizedStandalone).not.toContain('&');
    expect(normalizedStandalone).toBe('Intro Sample Caption Outro');

    expect(KNOWN_LATEX_MACROS.has('trefnp')).toBe(true);
    expect(KNOWN_LATEX_MACROS.has('columncaption')).toBe(true);
    expect(KNOWN_LATEX_MACROS.has('textwidth')).toBe(true);
    expect(KNOWN_LATEX_MACROS.has('columnwidth')).toBe(true);
    expect(KNOWN_LATEX_MACROS.has('lcol')).toBe(true);
  });

  it('strips NOOP_LIST_ENVIRONMENTS tags while keeping inner content and optional args', () => {
    expect(NOOP_LIST_ENVIRONMENTS.has('itemize')).toBe(true);
    expect(NOOP_LIST_ENVIRONMENTS.has('mdframeditemize')).toBe(true);
    expect(NOOP_LIST_ENVIRONMENTS.has('mdframedraggeditemize')).toBe(true);
    expect(NOOP_LIST_ENVIRONMENTS.has('raggeditemize')).toBe(false);

    expect(
      normalizeUnitText('\\begin{itemize}[leftmargin=*]\\item First \\item Second\\end{itemize}'),
    ).toBe('First Second');
    expect(
      normalizeUnitText(
        '\\begin\n{mdframeditemize}[noitemsep]\\item Alpha \\end\n{mdframeditemize}',
      ),
    ).toBe('Alpha');
    expect(
      normalizeUnitText('\\begin{mdframedraggeditemize}\\item Beta\\end{mdframedraggeditemize}'),
    ).toBe('Beta');

    const ragged = normalizeUnitText('\\begin{raggeditemize}\\item Choice\\end{raggeditemize}');
    expect(ragged).toContain('\\beginraggeditemize');
    expect(ragged).toContain('\\endraggeditemize');

    const unknown = normalizeUnitText('\\begin{foo}Body\\end{foo}');
    expect(unknown).toContain('\\beginfoo');
    expect(unknown).toContain('\\endfoo');
  });
});

describe('normalizeForClustering', () => {
  it('canonicalizes dice, ordinals, and integers into cluster placeholders', () => {
    expect(normalizeForClustering('Deal \\damageranktwo on your 1st turn for 3 rounds.')).toBe(
      'deal <dice> damage + half power on your <ord> turn for <n> rounds.',
    );
  });
});

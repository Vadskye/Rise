import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_PATHS,
  EXTRACTOR_VERSION,
  checkFeatsLock,
  computeNormalizedSha256,
  countEmbeddedAbilities,
  extractFeatsFromContent,
  parseFeatsTex,
  readFeatsSource,
  stripLatexComments,
  writeExtractedFeats,
  type ExtractPaths,
  type FeatRecord,
} from './extract_feats';

describe('stripLatexComments', () => {
  it('strips full-line comments without introducing blank lines', () => {
    const input = 'line one\n% comment line\nline two';
    expect(stripLatexComments(input)).toBe('line one\nline two');
  });

  it('strips inline comments and trims trailing spaces before comment', () => {
    const input = 'attack roll   % balance note';
    expect(stripLatexComments(input)).toBe('attack roll');
  });

  it('preserves escaped percent signs', () => {
    const input = 'There is a 50\\% miss chance. % real comment';
    expect(stripLatexComments(input)).toBe('There is a 50\\% miss chance.');
  });

  it('treats even backslash runs before percent as line break plus comment', () => {
    const input = 'row end\\\\% trailing comment';
    expect(stripLatexComments(input)).toBe('row end\\\\');
  });
});

describe('computeNormalizedSha256', () => {
  it('produces identical hashes for CRLF and LF inputs', () => {
    const lf = 'alpha\nbeta\ngamma\n';
    const crlf = 'alpha\r\nbeta\r\ngamma\r\n';
    expect(computeNormalizedSha256(crlf)).toBe(computeNormalizedSha256(lf));
  });

  it('changes hash when non-newline content changes', () => {
    expect(computeNormalizedSha256('alpha\nbeta')).not.toBe(
      computeNormalizedSha256('alpha\ngamma'),
    );
  });
});

describe('parseFeatsTex synthetic fixtures', () => {
  it('skips leading longtable index and commented-out feat blocks', () => {
    const fixture = `
\\begin{longcolumn}
  \\begin{longtable}{l l}
    \\featref{Indexed Only} & \\tdash \\\\
  \\end{longtable}
\\end{longcolumn}

% \\begin{feat}{Ghost Feat}{General}
%   \\featpre None.
%   \\ff[1]{Hidden} Should never appear.
% \\end{feat}

\\begin{feat}{Real Feat}{Combat}
  \\featpre Strength 2.
  \\ff[1]{Strike} Deal \\plus2 damage.
\\end{feat}
`;
    const feats = parseFeatsTex(fixture);
    expect(feats).toHaveLength(1);
    expect(feats[0].name).toBe('Real Feat');
    expect(feats[0].isMagical).toBe(false);
    expect(feats[0].tag).toBe('Combat');
  });

  it('parses magical feats, featpres variant, and special block', () => {
    const fixture = `
\\begin{magicalfeat}{Starborn}{Ancestry, Magical}
  \\featpres Perception 2.
  \\parhead{Special} You can only have one Ancestry feat.
  \\magicalff[1]{Starlight} Glow brightly.
\\end{magicalfeat}
`;
    const feats = parseFeatsTex(fixture);
    expect(feats).toHaveLength(1);
    expect(feats[0].isMagical).toBe(true);
    expect(feats[0].prerequisitesRaw).toBe('Perception 2.');
    expect(feats[0].specialRaw).toBe('You can only have one Ancestry feat.');
    expect(feats[0].features[0].isMagical).toBe(true);
  });

  it('handles optional level argument and nested braces in feature names', () => {
    const fixture = `
\\begin{feat}{Brace Test}{General}
  \\ff{Unleveled \\textit{Grace}} No level bracket.
  \\ff[6]{Bonus \\plus} Has macro in name.
\\end{feat}
`;
    const feats = parseFeatsTex(fixture);
    expect(feats[0].features).toHaveLength(2);
    expect(feats[0].features[0].level).toBeNull();
    expect(feats[0].features[0].name).toBe('Unleveled \\textit{Grace}');
    expect(feats[0].features[1].level).toBe(6);
    expect(feats[0].features[1].name).toBe('Bonus \\plus');
  });

  it('assigns distinct occurrenceIndex to duplicate feature names across and within levels', () => {
    const fixture = `
\\begin{feat}{Ascetic}{General}
  \\magicalff[12]{Sanctified Garb\\plus} The Armor defense bonus increases to \\plus3.
  \\ff[18]{Sanctified Garb\\plus} The durability bonus increases to 3.
  \\ff[18]{Sanctified Garb\\plus} Second duplicate at same level.
\\end{feat}
`;
    const features = parseFeatsTex(fixture)[0].features;
    expect(features.map((f) => [f.name, f.level, f.occurrenceIndex])).toEqual([
      ['Sanctified Garb\\plus', 12, 0],
      ['Sanctified Garb\\plus', 18, 0],
      ['Sanctified Garb\\plus', 18, 1],
    ]);
  });

  it('preserves exact feature order and relative delta wording with escaped percent', () => {
    const fixture = `
\\begin{feat}{Delta Test}{Combat}
  \\ff[1]{Edge} You gain a \\plus2 bonus and a 50\\% chance. % ignore me
  \\ff[6]{Edge\\plus} The bonus increases to \\plus4.
  \\ff[12]{Edge\\plus} The bonus increases to \\plus6.
\\end{feat}
`;
    const features = parseFeatsTex(fixture)[0].features;
    expect(features.map((f) => f.level)).toEqual([1, 6, 12]);
    expect(features[0].descriptionRaw).toBe('You gain a \\plus2 bonus and a 50\\% chance.');
    expect(features[1].descriptionRaw).toBe('The bonus increases to \\plus4.');
    expect(features[2].descriptionRaw).toBe('The bonus increases to \\plus6.');
  });

  it('extracts nested activeability with raggeditemize inside', () => {
    const fixture = `
\\begin{feat}{Nested Test}{Combat}
  \\ff[1]{Shred}
  \\begin{activeability}{Shred Magic}{Standard action}
    \\rankline
    Choose one:
    \\begin{raggeditemize}
      \\item Option A.
      \\item Option B.
    \\end{raggeditemize}
  \\end{activeability}
\\end{feat}
`;
    const feature = parseFeatsTex(fixture)[0].features[0];
    expect(feature.embeddedAbilities).toHaveLength(1);
    expect(feature.embeddedAbilities[0].env).toBe('activeability');
    expect(feature.embeddedAbilities[0].name).toBe('Shred Magic');
    expect(feature.embeddedAbilities[0].rawText).toContain('\\begin{raggeditemize}');
    expect(feature.embeddedAbilities[0].rawText).toContain('\\end{raggeditemize}');
  });

  it('extracts sustainability with nested braces in action type', () => {
    const fixture = `
\\begin{feat}{Sustain Test}{Skill}
  \\ff[1]{Silver Tongue}
  \\begin{sustainability}{Forked Tongue}{\\glossterm{Minor action}}
    \\rankline
    Speak convincingly.
  \\end{sustainability}
\\end{feat}
`;
    const embedded = parseFeatsTex(fixture)[0].features[0].embeddedAbilities[0];
    expect(embedded.env).toBe('sustainability');
    expect(embedded.name).toBe('Forked Tongue');
    expect(embedded.actionTypeRaw).toBe('\\glossterm{Minor action}');
  });

  it('extracts triggeredability, magicaltriggeredability, and magicalattuneability blocks', () => {
    const fixture = `
\\begin{magicalfeat}{Multi Env}{Magical}
  \\ff[1]{Alpha}
  \\begin{triggeredability}{Drop}{Triggered}
    \\rankline
    Fall swiftly.
  \\end{triggeredability}
  \\magicalff[6]{Beta}
  \\begin{magicaltriggeredability}{Share}{Triggered}
    \\rankline
    Share a boon.
  \\end{magicaltriggeredability}
  \\magicalff[12]{Gamma}
  \\begin{magicalattuneability}{Pocket}{Standard action}
    \\rankline
    Store an item.
  \\end{magicalattuneability}
\\end{magicalfeat}
`;
    const features = parseFeatsTex(fixture)[0].features;
    expect(features[0].embeddedAbilities[0].env).toBe('triggeredability');
    expect(features[1].embeddedAbilities[0].env).toBe('magicaltriggeredability');
    expect(features[2].embeddedAbilities[0].env).toBe('magicalattuneability');
  });

  it('throws on mismatched nested environment tags', () => {
    const broken = `
\\begin{feat}{Broken}{General}
  \\ff[1]{Oops}
  \\begin{activeability}{Bad}{Standard action}
  \\end{sustainability}
\\end{feat}
`;
    expect(() => parseFeatsTex(broken)).toThrow(/Mismatched environment/);
  });

  it('produces byte-identical output on repeated extraction', () => {
    const fixture = `
\\begin{feat}{Repeat}{General}
  \\featpre None.
  \\ff[1]{Feature} It's deterministic with "quotes" and \\plus1.
\\end{feat}
`;
    const first = extractFeatsFromContent(fixture);
    const second = extractFeatsFromContent(fixture.replace(/\n/g, '\r\n'));
    expect(second.generatedTs).toBe(first.generatedTs);
    expect(second.lockJson).toBe(first.lockJson);
    expect(second.lock.sha256).toBe(first.lock.sha256);
    expect(second.lock.extractorVersion).toBe(EXTRACTOR_VERSION);
  });
});

describe('checkFeatsLock', () => {
  let tempDir: string;
  let paths: ExtractPaths;
  const sampleTex = `
\\begin{feat}{Sample}{General}
  \\featpre None.
  \\ff[1]{Perk} Grants \\plus1.
\\end{feat}
`;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rise-extract-feats-'));
    paths = {
      featsTexPaths: [path.join(tempDir, 'Feats.tex')],
      generatedTsPath: path.join(tempDir, 'feats.generated.ts'),
      lockJsonPath: path.join(tempDir, 'feats.lock.json'),
    };
    fs.writeFileSync(paths.featsTexPaths[0], sampleTex, 'utf8');
    writeExtractedFeats(paths);
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('passes when lockfile and generated output match source', () => {
    const result = checkFeatsLock(paths);
    expect(result.ok).toBe(true);
    expect(result.lock?.featCount).toBe(1);
    expect(result.lock?.featureCount).toBe(1);
  });

  it('fails with actionable command when Feats.tex changes', () => {
    fs.writeFileSync(paths.featsTexPaths[0], `${sampleTex}\n% changed\n`, 'utf8');
    const result = checkFeatsLock(paths);
    expect(result.ok).toBe(false);
    expect(result.message).toContain('checksum mismatch');
    expect(result.message).toContain('npm.cmd run extract:feats');
  });

  it('fails when lockfile is missing', () => {
    fs.rmSync(paths.lockJsonPath);
    const result = checkFeatsLock(paths);
    expect(result.ok).toBe(false);
    expect(result.message).toContain('Missing lock file');
  });

  it('fails when generated output is tampered with directly', () => {
    const original = fs.readFileSync(paths.generatedTsPath, 'utf8');
    fs.writeFileSync(paths.generatedTsPath, `${original}// hand edit\n`, 'utf8');
    const result = checkFeatsLock(paths);
    expect(result.ok).toBe(false);
    expect(result.message).toContain('out of sync');
  });
});

describe('comprehensive_codex/Feats.tex corpus gate', () => {
  let feats: FeatRecord[];

  beforeEach(() => {
    const raw = readFeatsSource(DEFAULT_PATHS);
    feats = parseFeatsTex(raw);
  });

  it('matches committed lockfile and generated module', () => {
    const result = checkFeatsLock(DEFAULT_PATHS);
    expect(result.ok).toBe(true);
    expect(result.lock?.featCount).toBe(89);
    expect(result.lock?.featureCount).toBe(428);
    expect(result.embeddedAbilityCount).toBe(32);
  });

  it('assigns unique (featName, level, occurrenceIndex) keys to every feature', () => {
    const keys = new Set<string>();
    let total = 0;
    for (const feat of feats) {
      for (const feature of feat.features) {
        total++;
        keys.add(`${feat.name}\0${feature.level ?? 'none'}\0${feature.occurrenceIndex}`);
      }
    }
    expect(keys.size).toBe(total);
    expect(countEmbeddedAbilities(feats)).toBe(32);
  });

  it('excludes commented-out feats from extraction', () => {
    const names = feats.map((feat) => feat.name);
    expect(names).not.toContain('Herbalist');
    expect(names).not.toContain('Fatesealed');
  });
});

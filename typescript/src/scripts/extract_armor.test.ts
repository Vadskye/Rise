import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { ARMOR_DATA } from '@src/generated/armor.generated';
import {
  checkArmorLock,
  DEFAULT_ARMOR_PATHS,
  parseArmorTex,
  writeExtractedArmor,
} from './extract_armor';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rise-armor-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('extract_armor', () => {
  it('extracts all 13 rows (9 body armor, 3 shields, 1 extra)', () => {
    expect(ARMOR_DATA).toHaveLength(13);
    expect(ARMOR_DATA.filter((r) => r.category === 'body_armor')).toHaveLength(9);
    expect(ARMOR_DATA.filter((r) => r.category === 'shield')).toHaveLength(3);
    expect(ARMOR_DATA.filter((r) => r.category === 'extra')).toHaveLength(1);
  });

  it('extracts expected stats and ids for representative rows', () => {
    const byId = new Map(ARMOR_DATA.map((r) => [r.id, r]));

    expect(byId.get('breastplate')).toMatchObject({
      id: 'breastplate',
      name: 'Breastplate',
      kind: 'Breastplate',
      category: 'body_armor',
      usageClass: 'heavy',
      defense: 4,
      durability: 4,
      vitalRolls: 2,
      speedModifier: -10,
      dexMultiplier: 0.5,
      dexSkillModifier: -3,
      material: 'Metal',
      itemRank: 1,
      costGp: 4,
    });

    expect(byId.get('tower shield')).toMatchObject({
      id: 'tower shield',
      name: 'Tower shield',
      kind: 'TowerShield',
      category: 'shield',
      usageClass: 'heavy',
      defense: 2,
      durability: 0,
      vitalRolls: 0,
      speedModifier: 0,
      dexMultiplier: 0.5,
      dexSkillModifier: -1,
      material: 'Metal or wood',
      itemRank: 1,
      costGp: 4,
    });

    expect(byId.get('brigandine')).toMatchObject({
      id: 'brigandine',
      name: 'Brigandine',
      kind: 'Brigandine',
      category: 'body_armor',
      usageClass: 'medium',
      itemRank: 2,
      costGp: 20,
    });

    expect(byId.get('mail shirt')).toMatchObject({
      id: 'mail shirt',
      name: 'Mail shirt',
      kind: 'MailShirt',
      category: 'body_armor',
      usageClass: 'light',
      defense: 1,
      durability: 1,
      material: 'Metal',
      itemRank: 2,
      costGp: 20,
    });

    expect(byId.get('shield spikes')).toMatchObject({
      id: 'shield spikes',
      name: 'Shield spikes',
      category: 'extra',
      dexSkillModifier: -1,
      material: 'Metal',
      itemRank: 1,
      costGp: 4,
    });
    expect(byId.get('shield spikes')?.kind).toBeUndefined();
    expect(byId.get('shield spikes')?.usageClass).toBeUndefined();
  });

  it('throws on unknown armor rows or materials', () => {
    const unknownMaterial = `
      \\lcaption{Armor}
      \\begin{dtabularx}{\\textwidth}{l c c c c c c >{\\lcol}X c}
        \\tb{Armor} & \\tb{Armor} & \\tb{Durability} & \\tb{Vital Rolls} & \\tb{Speed} & \\tb{Dex Bonus} & \\tb{Dex Skills} & \\tb{Material} & \\tb{Item Rank (Cost)} \\tableheaderrule
        Light armor & & & & & & & & \\\\
        \\tind Buff leather & \\plus1 & \\tdash & \\tdash & \\tdash & \\tdash & \\tdash & Cloth & 1 (4 gp) \\\\
      \\end{dtabularx}
    `;
    expect(() => parseArmorTex(unknownMaterial)).toThrow(/Unknown material/);

    const unknownRow = `
      \\lcaption{Armor}
      \\begin{dtabularx}{\\textwidth}{l c c c c c c >{\\lcol}X c}
        \\tb{Armor} & \\tb{Armor} & \\tb{Durability} & \\tb{Vital Rolls} & \\tb{Speed} & \\tb{Dex Bonus} & \\tb{Dex Skills} & \\tb{Material} & \\tb{Item Rank (Cost)} \\tableheaderrule
        Light armor & & & & & & & & \\\\
        \\tind Unknown armor & \\plus1 & \\tdash & \\tdash & \\tdash & \\tdash & \\tdash & Leather & 1 (4 gp) \\\\
      \\end{dtabularx}
    `;
    expect(() => parseArmorTex(unknownRow)).toThrow(/Unknown armor row/);
  });

  it('passes lock verification against current generated files', () => {
    const result = checkArmorLock(DEFAULT_ARMOR_PATHS);
    expect(result.ok).toBe(true);
    expect(result.message).toContain('armor-lock OK');
    expect(result.message).toContain('9 body armor');
    expect(result.message).toContain('3 shields');
    expect(result.message).toContain('1 extra');
  });

  it('fails lock verification cleanly on checksum mismatch and missing files', () => {
    const tempDir = createTempDir();
    const paths = {
      armorTexPath: path.join(tempDir, 'armor.tex'),
      generatedTsPath: path.join(tempDir, 'armor.generated.ts'),
      lockJsonPath: path.join(tempDir, 'armor.lock.json'),
    };

    expect(checkArmorLock(paths).ok).toBe(false);
    expect(checkArmorLock(paths).message).toContain('Source file missing');

    fs.copyFileSync(DEFAULT_ARMOR_PATHS.armorTexPath, paths.armorTexPath);
    expect(checkArmorLock(paths).ok).toBe(false);
    expect(checkArmorLock(paths).message).toContain('Missing lock file');

    writeExtractedArmor(paths);
    expect(checkArmorLock(paths).ok).toBe(true);

    // Mutate source armor.tex to trigger checksum mismatch.
    fs.appendFileSync(paths.armorTexPath, '\n% modified comment\n', 'utf8');
    const mismatch = checkArmorLock(paths);
    expect(mismatch.ok).toBe(false);
    expect(mismatch.message).toContain('checksum mismatch');

    // Restore source and remove generated TS file.
    fs.copyFileSync(DEFAULT_ARMOR_PATHS.armorTexPath, paths.armorTexPath);
    fs.unlinkSync(paths.generatedTsPath);
    const missingGen = checkArmorLock(paths);
    expect(missingGen.ok).toBe(false);
    expect(missingGen.message).toContain('Missing generated armor file');
  });
});

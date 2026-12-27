import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { DRAGON_TYPES_DATA, MATERIALS_DATA } from '@src/generated/materials.generated';
import {
  checkMaterialsLock,
  DEFAULT_MATERIALS_PATHS,
  normalizeMaterialTitle,
  writeExtractedMaterials,
} from './extract_materials';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rise-materials-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('extract_materials', () => {
  it('normalizes comma-inverted material titles', () => {
    expect(normalizeMaterialTitle('Diamondsteel, Pure')).toBe('Pure Diamondsteel');
    expect(normalizeMaterialTitle('Adamantine, pure')).toBe('Pure Adamantine');
    expect(normalizeMaterialTitle('Dragonfang, Ancient')).toBe('Ancient Dragonfang');
    expect(normalizeMaterialTitle('Cold Iron')).toBe('Cold Iron');
  });

  it('extracts all 15 weapon special materials with exact metadata', () => {
    expect(MATERIALS_DATA).toHaveLength(15);

    const byId = new Map(MATERIALS_DATA.map((m) => [m.id, m]));
    expect(byId.get('adamantine')).toMatchObject({
      name: 'Adamantine',
      rawTitle: 'Adamantine',
      itemRank: 5,
      costGp: 2500,
      extraDamage: { kind: 'flat', value: 2 },
      weightClass: 'not_lightweight',
      minStrHeavy: 2,
      doubleObjectDamage: true,
    });
    expect(byId.get('adamantine')?.tableProseMismatchNote).toContain('not lightweight');

    expect(byId.get('pure adamantine')).toMatchObject({
      name: 'Pure Adamantine',
      rawTitle: 'Adamantine, Pure',
      itemRank: 8,
      costGp: 312500,
      extraDamage: { kind: 'dice', pool: '1d8' },
      doubleObjectDamage: true,
    });

    expect(byId.get('diamondsteel')?.critAccuracyBonus).toBe(1);
    expect(byId.get('pure diamondsteel')?.critAccuracyBonus).toBe(2);
    expect(byId.get('cold iron')?.vulnerabilityMaterial).toBe('cold iron');
    expect(byId.get('silver')?.vulnerabilityMaterial).toBe('silver');
    expect(byId.get('starmetal')).toMatchObject({
      extraDamage: { kind: 'flat', value: 2 },
      accuracyBonus: -1,
      weightClass: 'not_lightweight',
      minStrHeavy: 2,
    });
    expect(byId.get('pure starmetal')).toMatchObject({
      extraDamage: { kind: 'dice', pool: '1d6' },
      accuracyBonus: -1,
      weightClass: 'not_lightweight',
      minStrHeavy: 2,
    });

    // Voidstone's -1 accuracy penalty is conditional on Heavy/Projectile weapons, not blanket.
    expect(byId.get('voidstone')?.accuracyBonus).toBeUndefined();
    expect(byId.get('voidstone')).toMatchObject({
      extraDamage: { kind: 'dice', pool: '1d4' },
      addElementTag: 'Earth',
      weightClass: 'heavyweight',
      minStrNormal: 2,
      minStrHeavy: 5,
    });
    expect(byId.get('pure voidstone')?.descriptionRaw).not.toContain('\\newpage');
  });

  it('resolves inheritance for Pure Voidstone, Sanctified Silver, and Pure Mithral', () => {
    const byId = new Map(MATERIALS_DATA.map((m) => [m.id, m]));

    expect(byId.get('pure voidstone')).toMatchObject({
      inheritsFrom: 'voidstone',
      weightClass: 'heavyweight',
      minStrNormal: 2,
      minStrHeavy: 5,
      addElementTag: 'Earth',
      extraDamage: { kind: 'dice', pool: '1d10' },
    });

    expect(byId.get('sanctified silver')).toMatchObject({
      inheritsFrom: 'silver',
      vulnerabilityMaterial: 'silver',
      extraDamage: { kind: 'flat', value: 2 },
    });

    expect(byId.get('pure mithral')).toMatchObject({
      inheritsFrom: 'mithral',
      accuracyBonus: 1,
    });
  });

  it('extracts Dragonfang Breath verbatim and requires dragon type on Dragonfang materials', () => {
    const byId = new Map(MATERIALS_DATA.map((m) => [m.id, m]));

    const dragonfang = byId.get('dragonfang');
    expect(dragonfang?.requiresDragonType).toBe(true);
    expect(dragonfang?.embeddedBreathRaw).toBeUndefined();

    const ancient = byId.get('ancient dragonfang');
    expect(ancient?.requiresDragonType).toBe(true);
    expect(ancient?.extraDamage).toEqual({ kind: 'flat', value: 2 });
    expect(ancient?.embeddedBreathRaw).toContain(
      '\\begin{activeability}{Dragonfang Breath}{Standard action}',
    );
    expect(ancient?.embeddedBreathRaw).toContain('\\end{activeability}');
    expect(ancient?.embeddedBreathRaw).toContain('cannot be a \\glossterm{dual strike}');
    expect(ancient?.embeddedBreathRaw).toContain('\\miss Half damage.');
  });

  it('extracts all 12 Dragon Types rows', () => {
    expect(DRAGON_TYPES_DATA).toHaveLength(12);

    const byDragon = new Map(DRAGON_TYPES_DATA.map((d) => [d.dragon, d]));
    expect(byDragon.get('Red')).toEqual({
      dragon: 'Red',
      tag: 'Fire',
      source: 'Mundane',
      breathShape: 'cone',
      breathAreaSize: 'small',
      defense: 'Armor',
    });
    expect(byDragon.get('Gold')).toEqual({
      dragon: 'Gold',
      tag: 'Fire',
      source: 'Magical',
      breathShape: 'line',
      breathAreaSize: 'med',
      breathLineWidthFt: 5,
      defense: 'Armor',
    });
    expect(byDragon.get('Blue')).toEqual({
      dragon: 'Blue',
      tag: 'Electricity',
      source: 'Mundane',
      breathShape: 'line',
      breathAreaSize: 'med',
      breathLineWidthFt: 5,
      defense: 'Fortitude',
    });
  });

  it('passes lock verification against current generated files', () => {
    const result = checkMaterialsLock(DEFAULT_MATERIALS_PATHS);
    expect(result.ok).toBe(true);
    expect(result.message).toContain('materials-lock OK');
    expect(result.message).toContain('15 materials');
    expect(result.message).toContain('12 dragon types');
  });

  it('fails lock verification cleanly on checksum mismatch', () => {
    const tempDir = createTempDir();
    const paths = {
      equipmentTexPath: path.join(tempDir, 'Equipment.tex'),
      featsTexPath: path.join(tempDir, 'Feats.tex'),
      generatedTsPath: path.join(tempDir, 'materials.generated.ts'),
      lockJsonPath: path.join(tempDir, 'materials.lock.json'),
    };

    fs.copyFileSync(DEFAULT_MATERIALS_PATHS.equipmentTexPath, paths.equipmentTexPath);
    fs.copyFileSync(DEFAULT_MATERIALS_PATHS.featsTexPath, paths.featsTexPath);
    writeExtractedMaterials(paths);
    expect(checkMaterialsLock(paths).ok).toBe(true);

    // Mutate source Equipment.tex to trigger checksum mismatch.
    fs.appendFileSync(paths.equipmentTexPath, '\n% modified comment\n', 'utf8');
    const mismatch = checkMaterialsLock(paths);
    expect(mismatch.ok).toBe(false);
    expect(mismatch.message).toContain('checksum mismatch');
  });
});

import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { WEAPONS_DATA } from '@src/generated/weapons.generated';
import {
  checkWeaponsLock,
  DEFAULT_WEAPONS_PATHS,
  mergeWeaponRecord,
  writeExtractedWeapons,
  type GeneratedWeaponRecord,
} from './extract_weapons';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rise-weapons-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('extract_weapons', () => {
  it('extracts expected weapon counts (113 total, 10 natural, 45 exotic)', () => {
    expect(WEAPONS_DATA).toHaveLength(113);
    expect(WEAPONS_DATA.filter((w) => w.isNatural)).toHaveLength(10);
    expect(WEAPONS_DATA.filter((w) => w.isExotic)).toHaveLength(45);
  });

  it('merges duplicate group rows cleanly across Weapons and Exotic Weapons', () => {
    const byId = new Map(WEAPONS_DATA.map((w) => [w.id, w]));

    expect(byId.get('dagger')?.groups).toEqual(['Blades', 'Simple weapons']);
    expect(byId.get('club')?.groups).toEqual(['Club-like weapons', 'Simple weapons']);
    expect(byId.get('longhammer')?.groups).toEqual(['Headed weapons', 'Polearms']);
    expect(byId.get('three-section staff')?.groups).toEqual(['Flexible weapons', 'Monk weapons']);
  });

  it('handles special edge cases accurately', () => {
    const byId = new Map(WEAPONS_DATA.map((w) => [w.id, w]));

    expect(byId.get('lance')?.accuracy).toBe(0);

    expect(byId.get('torch')).toMatchObject({
      elementTags: ['Fire'],
      damageDice: { count: 1, size: 4 },
      hasSpecialRules: true,
    });

    expect(byId.get('punch/kick')).toMatchObject({
      name: 'Punch/kick',
      enumKey: 'PunchKick',
      isNatural: true,
      hasSpecialRules: true,
      damageDice: { count: 1, size: 3 },
      tags: ['Subdual'],
    });
    expect(byId.get('punch/kick')?.name).not.toContain('\\fn');

    expect(byId.get("shepherd's axe")?.enumKey).toBe('ShepherdsAxe');
    expect(byId.get('two-section staff')?.enumKey).toBe('TwoSectionStaff');

    expect(byId.get('takedown bow')).toMatchObject({
      isExotic: true,
      damageDice: { count: 1, size: 6 },
      altDamageDice: { count: 1, size: 4 },
      tags: ['Bow', { kind: 'Projectile', close: 90, long: 270 }],
      altProjectileRange: { close: 60, long: 180 },
      hasSpecialRules: true,
    });

    expect(byId.get('arrows')).toMatchObject({
      bundleQuantity: 20,
      damageDice: null,
      itemRank: null,
      costGp: null,
    });
  });

  it('throws on conflicting duplicate weapon rows', () => {
    const base: GeneratedWeaponRecord = {
      id: 'test blade',
      name: 'Test blade',
      enumKey: 'TestBlade',
      isExotic: false,
      isNatural: false,
      groups: ['Blades'],
      accuracy: 0,
      damageDice: { count: 1, size: 6 },
      itemRank: 0,
      costGp: 1,
      tags: ['Keen'],
    };

    const mismatch: GeneratedWeaponRecord = {
      ...base,
      groups: ['Simple weapons'],
      accuracy: 1,
      tags: ['Light'],
    };

    expect(() => mergeWeaponRecord(base, mismatch)).toThrow(/Conflicting duplicate weapon rows/);
    expect(() => mergeWeaponRecord(base, mismatch)).toThrow(/accuracy: 0 vs 1/);
  });

  it('passes lock verification against current generated files', () => {
    const result = checkWeaponsLock(DEFAULT_WEAPONS_PATHS);
    expect(result.ok).toBe(true);
    expect(result.message).toContain('weapons-lock OK');
    expect(result.message).toContain('113 weapons');
    expect(result.message).toContain('10 natural');
    expect(result.message).toContain('45 exotic');
  });

  it('fails lock verification cleanly on checksum mismatch in temp dir', () => {
    const tempDir = createTempDir();
    const paths = {
      weaponsTexPath: path.join(tempDir, 'weapons.tex'),
      generatedTsPath: path.join(tempDir, 'weapons.generated.ts'),
      lockJsonPath: path.join(tempDir, 'weapons.lock.json'),
    };

    fs.copyFileSync(DEFAULT_WEAPONS_PATHS.weaponsTexPath, paths.weaponsTexPath);
    writeExtractedWeapons(paths);
    expect(checkWeaponsLock(paths).ok).toBe(true);

    fs.appendFileSync(paths.weaponsTexPath, '\n% modified comment\n', 'utf8');
    const mismatch = checkWeaponsLock(paths);
    expect(mismatch.ok).toBe(false);
    expect(mismatch.message).toContain('checksum mismatch');
  });
});

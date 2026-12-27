import { describe, expect, it } from 'vitest';
import {
  characterSheetExists,
  clearAllCharacterSheets,
} from '@src/character_sheet/current_character_sheet';
import { loadBuildSpec } from './build_loader';
import type { CharacterBuildSpec } from './build_spec_types';

function makeBaseFighterSpec(overrides: Partial<CharacterBuildSpec> = {}): CharacterBuildSpec {
  return {
    schemaVersion: 1,
    name: 'Test Fighter',
    source: 'authored',
    identity: {
      baseClass: 'fighter',
      level: 10,
      size: 'medium',
      alignment: 'neutral',
      origin: 'natural',
      creatureTypes: ['humanoid'],
      elite: false,
    },
    baseAttributes: {
      strength: 4,
      dexterity: 2,
      constitution: 3,
      intelligence: 0,
      perception: 2,
      willpower: 1,
    },
    attributeScaling: {
      strength: 2,
      perception: 2,
    },
    archetypes: [{ archetype: 'MartialMastery', rank: 4 }],
    feats: [],
    equipment: {
      bodyArmor: 'mail shirt',
      weapons: ['greatsword'],
      weaponMults: [],
    },
    abilities: {
      maneuvers: ['Steady Slam'],
      spells: [],
    },
    ...overrides,
  };
}

describe('loadBuildSpec', () => {
  it('ignores sheetSnapshot.modifiers and only flags PARITY_MISMATCH on derivedStats', () => {
    clearAllCharacterSheets();

    const base = loadBuildSpec(makeBaseFighterSpec(), { teamName: 'Alpha' });
    const withFakeModifiers = loadBuildSpec(
      makeBaseFighterSpec({
        sheetSnapshot: {
          derivedStats: {
            accuracy: base.snapshot.baseAccuracy - 3,
            mundane_power: base.snapshot.mundanePower,
          },
          modifiers: [
            {
              section: 'permanent',
              rowId: 'fake-1',
              isActive: true,
              name: 'Fake Accuracy Buff',
              stats: [{ statistic: 'accuracy', value: 50 }],
            },
            {
              section: 'attuned',
              rowId: 'fake-2',
              isActive: true,
              name: 'Fake Power Buff',
              stats: [{ statistic: 'mundane_power', value: 20 }],
            },
          ],
        },
      }),
      { teamName: 'Alpha' },
    );

    expect(withFakeModifiers.snapshot.baseAccuracy).toBe(base.snapshot.baseAccuracy);
    expect(withFakeModifiers.snapshot.mundanePower).toBe(base.snapshot.mundanePower);
    expect(withFakeModifiers.snapshot.maxHp).toBe(base.snapshot.maxHp);
    expect(withFakeModifiers.snapshot.defenses).toEqual(base.snapshot.defenses);

    expect(withFakeModifiers.parityDiffs).toEqual([
      {
        stat: 'accuracy',
        compiled: base.snapshot.baseAccuracy,
        snapshot: base.snapshot.baseAccuracy - 3,
        delta: 3,
      },
    ]);
    expect(
      withFakeModifiers.diagnostics.some(
        (d) =>
          d.code === 'PARITY_MISMATCH' &&
          d.severity === 'warning' &&
          d.path === 'sheetSnapshot.derivedStats.accuracy',
      ),
    ).toBe(true);
  });

  it('prevents sample-ability pollution while preserving archetype and explicit abilities', () => {
    clearAllCharacterSheets();

    const loaded = loadBuildSpec(makeBaseFighterSpec());
    const actionNames = loaded.snapshot.actions.map((a) => a.name);

    expect(actionNames).toContain('Steady Slam');
    expect(actionNames).not.toContain('Heartpiercer');
    expect(actionNames).not.toContain('Pure Precision');
    expect(actionNames).not.toContain('Heartpiercer+');
    expect(actionNames).not.toContain('Pure Precision+');
  });

  it('throws ATTUNEMENT_OVERFLOW when active attunements exceed attunement points', () => {
    clearAllCharacterSheets();

    const overflowSpec = makeBaseFighterSpec({
      equipment: {
        bodyArmor: 'mail shirt',
        weapons: ['greatsword'],
        attunements: [
          { name: 'Item A', deep: true, active: true },
          { name: 'Item B', deep: true, active: true },
          { name: 'Item C', deep: false, active: true },
        ],
      },
    });

    expect(() => loadBuildSpec(overflowSpec)).toThrow(/ATTUNEMENT_OVERFLOW/);

    const nonThrowing = loadBuildSpec(overflowSpec, { throwOnError: false });
    expect(nonThrowing.snapshot.maxAttunementPoints).toBe(4);
    expect(
      nonThrowing.diagnostics.some(
        (d) => d.code === 'ATTUNEMENT_OVERFLOW' && d.severity === 'error',
      ),
    ).toBe(true);
  });

  it('propagates simHints to the compiled CombatantSnapshot', () => {
    clearAllCharacterSheets();

    const loaded = loadBuildSpec(
      makeBaseFighterSpec({
        simHints: {
          staminaPolicy: 'reserve',
          staminaReserve: 2,
          preferDualStrike: true,
        },
      }),
      { teamName: 'Vanguard' },
    );

    expect(loaded.snapshot.teamName).toBe('Vanguard');
    expect(loaded.snapshot.simHints).toEqual({
      staminaPolicy: 'reserve',
      staminaReserve: 2,
      preferDualStrike: true,
    });
  });

  it('keeps weaponMult weapons visible when equipment.weapons is non-empty', () => {
    clearAllCharacterSheets();

    const loaded = loadBuildSpec(
      makeBaseFighterSpec({
        equipment: {
          bodyArmor: 'mail shirt',
          weapons: ['greatsword'],
          weaponMults: ['fists'],
        },
      }),
    );

    const weaponNames = loaded.snapshot.weapons.map((w) => w.name.toLowerCase());
    expect(weaponNames).toContain('greatsword');
    expect(weaponNames).toContain('fist');
  });

  it('rejects invalid builds without leaking a staging character sheet', () => {
    clearAllCharacterSheets();

    const invalidSpec = makeBaseFighterSpec({
      identity: {
        baseClass: 'not_a_class' as CharacterBuildSpec['identity']['baseClass'],
        level: 10,
        size: 'medium',
      },
    });

    expect(() => loadBuildSpec(invalidSpec)).toThrow(/UNKNOWN_CLASS/);
    expect(characterSheetExists('__build_loader_1')).toBe(false);
    expect(characterSheetExists('__build_loader_2')).toBe(false);
  });
});

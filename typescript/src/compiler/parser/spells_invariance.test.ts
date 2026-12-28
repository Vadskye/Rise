import { describe, expect, it } from 'vitest';
import { BARRIER_COOLDOWN } from '@src/abilities/constants';
import { matchWholeConstant } from '@src/compiler/constants_match';
import { lowerActiveAbility } from '@src/compiler/lower/action_lower';
import { resolveDurationType } from '@src/compiler/lower/action_support_lower';
import { normalizeUnitText } from '@src/compiler/normalize';
import { parseActiveAbility } from '@src/compiler/parser/ability_parser';

describe('Stage 5f spell compiler invariance checks', () => {
  it('preserves halfOnMiss across area attack spells', () => {
    const parsed = parseActiveAbility(
      normalizeUnitText(
        'Make an attack vs. Reflex against everything in a Medium burst within Long range. Hit: 3d6 damage + power. Miss: Half damage.',
      ),
      'spell:invariance_area_half',
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }
    const lowered = lowerActiveAbility(parsed.ability, {
      corpus: 'spell',
      unitKey: 'spell:invariance_area_half',
      name: 'Invariance Area Half',
      rank: 3,
      usageTime: 'standard',
    });
    expect(lowered.status).toBe('complete');
    if (lowered.output?.kind === 'attack') {
      expect(lowered.output.options.halfOnMiss).toBe(true);
      expect(lowered.output.areaShape).toBe('burst');
      expect(lowered.output.areaSize).toBe('med');
    }
  });

  it('recognizes BARRIER_COOLDOWN boilerplate and Attune (deep) / Sustain (attunable, minor) durations', () => {
    expect(matchWholeConstant(BARRIER_COOLDOWN)).toBe('BARRIER_COOLDOWN');

    expect(resolveDurationType({ kind: 'attune', deep: true })).toEqual({
      ok: true,
      durationType: 'attune_deep',
    });
    expect(
      resolveDurationType({
        kind: 'sustain',
        action: 'minor',
        attunable: true,
      }),
    ).toEqual({
      ok: true,
      durationType: 'sustain_attunable_minor',
    });
  });

  it('preserves composite dice additivity during lowering', () => {
    const parsed = parseActiveAbility(
      normalizeUnitText(
        'Make an attack vs. Armor against a creature within Short range. Hit: 2d6+1d8 damage.',
      ),
      'spell:invariance_composite_dice',
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }
    const lowered = lowerActiveAbility(parsed.ability, {
      corpus: 'spell',
      unitKey: 'spell:invariance_composite_dice',
      name: 'Invariance Composite Dice',
      rank: 2,
      usageTime: 'standard',
    });
    expect(lowered.status).toBe('complete');
    if (lowered.output?.kind === 'attack') {
      expect(lowered.output.damageDice?.toString()).toBe('2d6+1d8');
    }
  });
});

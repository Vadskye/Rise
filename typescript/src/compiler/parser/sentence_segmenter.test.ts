import { describe, expect, it } from 'vitest';

import { resolveDurationType } from '@src/compiler/lower/action_support_lower';
import { stripHeaderMetadata } from '@src/compiler/parser/sentence_segmenter';

describe('stripHeaderMetadata: abilityType variants', () => {
  it.each([
    ['Type: Attune Body.', { kind: 'attune' }, 'attune'],
    ['Type: Attune (deep) Body.', { kind: 'attune', deep: true }, 'attune_deep'],
    ['Type: Attune (target) Body.', { kind: 'attune', target: true }, 'attune_target'],
    [
      'Type: Attune (deep, target) Body.',
      { kind: 'attune', deep: true, target: true },
      'attune_deep_target',
    ],
    ['Type: Sustain (minor) Body.', { kind: 'sustain', action: 'minor' }, 'sustain_minor'],
    ['Type: Sustain (standard) Body.', { kind: 'sustain', action: 'standard' }, 'sustain_standard'],
    [
      'Type: Sustain (attunable, minor) Body.',
      { kind: 'sustain', action: 'minor', attunable: true },
      'sustain_attunable_minor',
    ],
    [
      'Type: Sustain (attunable, standard) Body.',
      { kind: 'sustain', action: 'standard', attunable: true },
      'sustain_attunable_standard',
    ],
  ] as const)('parses and lowers %s', (input, expectedType, expectedDuration) => {
    const parsed = stripHeaderMetadata(input);
    expect(parsed.abilityType).toEqual(expectedType);
    expect(parsed.text).toBe('Body.');
    expect(resolveDurationType(parsed.abilityType)).toEqual({
      ok: true,
      durationType: expectedDuration,
    });
  });
});

describe('stripHeaderMetadata: spell cost variants', () => {
  it.each([
    [
      'Cost: You briefly cannot use this ability or any other Barrier ability. Make an attack.',
      { kind: 'barrier_cooldown' },
    ],
    ["Cost: You briefly can't use this ability again. Make an attack.", { kind: 'brief_cooldown' }],
    [
      "Cost: You are briefly dazed and can't use this ability again. Make an attack.",
      { kind: 'brief_cooldown', dazed: true },
    ],
    [
      'Cost: 1 stamina, and you are dazed as a condition. You also cannot cast this spell again until you finish a short rest. Make an attack.',
      { kind: 'stamina_dazed_short_rest_cooldown', amount: 1 },
    ],
    [
      'Cost: 1 stamina from the target. Make an attack.',
      { kind: 'stamina', amount: 1, fromTarget: true },
    ],
    [
      'Cost: 1 stamina from each target. Make an attack.',
      { kind: 'stamina', amount: 1, fromTarget: true, perTarget: true },
    ],
    [
      'Cost: 1 stamina from the target if it is a creature. Make an attack.',
      { kind: 'stamina', amount: 1, fromTarget: true, onlyIfCreature: true },
    ],
    ['Cost: 1 ice crystal. Make an attack.', { kind: 'ice_crystal', amount: 1 }],
    [
      'Cost: 1 optional ice crystal. Make an attack.',
      { kind: 'ice_crystal', amount: 1, optional: true },
    ],
    [
      'Cost: 1 optional ice crystal.. In addition, you briefly cannot use this ability or any other Barrier ability. Make an attack.',
      { kind: 'ice_crystal', amount: 1, optional: true, alsoBarrierCooldown: true },
    ],
    [
      'Cost: You can spend 1 stamina to use this ability as a minor action. Make an attack.',
      { kind: 'optional_stamina_for_minor' },
    ],
    [
      'Cost: You gain a vital wound that has no vital wound effect. Make an attack.',
      { kind: 'vital_wound_no_effect' },
    ],
  ])('parses %s', (input, expectedCost) => {
    const parsed = stripHeaderMetadata(input);
    expect(parsed.cost).toEqual(expectedCost);
    expect(parsed.text).toBe('Make an attack.');
  });
});

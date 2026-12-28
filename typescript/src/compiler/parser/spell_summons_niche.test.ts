import { describe, expect, it } from 'vitest';
import { lowerActiveAbility } from '@src/compiler/lower/action_lower';
import { normalizeUnitText } from '@src/compiler/normalize';
import { parseActiveAbility } from '@src/compiler/parser/ability_parser';

function parseAndLower(raw: string, key: string) {
  const parsed = parseActiveAbility(normalizeUnitText(raw), key);
  if (!parsed.ok) {
    return { parsed, lowered: undefined };
  }
  const lowered = lowerActiveAbility(parsed.ability, {
    corpus: 'spell',
    unitKey: key,
    name: key,
    rank: 1,
    usageTime: 'standard',
  });
  return { parsed, lowered };
}

describe('spell_summons_niche patterns and domain gap routing', () => {
  it('routes movement_mode to MISSING_HOOK_MOVEMENT_MODE', () => {
    const { parsed, lowered } = parseAndLower(
      'You gain a slow fly speed with a maximum height of 15 feet.',
      'spell:flight',
    );
    expect(parsed.ok).toBe(true);
    expect(lowered?.status).toBe('unsupported_engine_gap');
    expect(lowered?.diagnostics[0]?.reasonCode).toBe('MISSING_HOOK_MOVEMENT_MODE');
  });

  it('routes natural_weapon_form to MISSING_HOOK_POLYMORPH', () => {
    const { parsed, lowered } = parseAndLower(
      'You gain either 1 bite natural weapon or 2 claws. For details, see Natural Weapons.',
      'cantrip:natural weapon',
    );
    expect(parsed.ok).toBe(true);
    expect(lowered?.status).toBe('unsupported_engine_gap');
    expect(lowered?.diagnostics[0]?.reasonCode).toBe('MISSING_HOOK_POLYMORPH');
  });

  it('routes summon_companion to MISSING_HOOK_SUMMON', () => {
    const { parsed, lowered } = parseAndLower(
      'You create a potion in an empty vial or similar container within Medium range.',
      'spell:brew potion',
    );
    expect(parsed.ok).toBe(true);
    expect(lowered?.status).toBe('unsupported_engine_gap');
    expect(lowered?.diagnostics[0]?.reasonCode).toBe('MISSING_HOOK_SUMMON');
  });

  it('routes illusion_or_social to MISSING_HOOK_ILLUSION_SOCIAL', () => {
    const { parsed, lowered } = parseAndLower('The target is charmed by you.', 'spell:charm');
    expect(parsed.ok).toBe(true);
    expect(lowered?.status).toBe('unsupported_engine_gap');
    expect(lowered?.diagnostics[0]?.reasonCode).toBe('MISSING_HOOK_ILLUSION_SOCIAL');
  });

  it('routes non_combat_utility to NON_COMBAT_CLAUSE', () => {
    const { parsed, lowered } = parseAndLower(
      'If you have Medicine as a trained skill, you gain a +3 enhancement bonus to it. Otherwise, you are treated as being trained in that skill.',
      'spell:vital intuition',
    );
    expect(parsed.ok).toBe(true);
    expect(lowered?.status).toBe('unsupported_engine_gap');
    expect(lowered?.diagnostics[0]?.reasonCode).toBe('NON_COMBAT_CLAUSE');
  });

  it('parses potion drink free hand rider as spatial rider', () => {
    const { parsed } = parseAndLower(
      'You create a potion in an empty vial or similar container within Medium range. A creature can drink the potion as a standard action using a free hand.',
      'spell:healing potion',
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.ability.spatialRiders).toContainEqual({ kind: 'drink_potion_free_hand' });
    }
  });

  it('rejects unknown niche text fail-closed', () => {
    const { parsed } = parseAndLower('You summon a gelatinous pancake of doom.', 'spell:bad_niche');
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.reasonCode).toBe('UNPARSED_CLAUSE');
    }
  });
});

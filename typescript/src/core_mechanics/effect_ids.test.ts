import { describe, expect, it } from 'vitest';
import { BASE_APPLIED_EFFECTS } from '@src/abilities/spell_profile';
import type { EffectId } from '@src/combat/combat_types';
import {
  classifyEffectId,
  ENGINE_EFFECT_IDS,
  EXCLUDED_NON_COMBAT_EFFECTS,
  PENDING_COMBAT_EFFECTS,
  type EngineEffectId,
} from '@src/core_mechanics/effect_ids';

const COMBAT_EFFECT_IDS: readonly EffectId[] = [
  'braced',
  'shielded',
  'fortified',
  'empowered',
  'focused',
  'honed',
  'maximized',
  'primed',
  'steeled',
  'bleed',
  'burn',
  'corrode',
  'confused',
  'dazed',
  'dazzled',
  'distracted',
  'exposed',
  'frightened',
  'goaded',
  'grappled',
  'panicked',
  'prone',
  'sickened',
  'slowed',
  'unaware',
  'unconscious',
  'unsteady',
];

// Compile-time check: every combat_types.ts EffectId is assignable to EngineEffectId
type AssertEffectIdSubset = EffectId extends EngineEffectId ? true : never;
const _assertSubset: AssertEffectIdSubset = true;

describe('effect_ids partition', () => {
  it('maintains the 28 / 18 / 3 pairwise-disjoint partition totaling 49 IDs', () => {
    const excludedIds = Object.keys(EXCLUDED_NON_COMBAT_EFFECTS);
    expect(ENGINE_EFFECT_IDS).toHaveLength(28);
    expect(PENDING_COMBAT_EFFECTS).toHaveLength(18);
    expect(excludedIds).toHaveLength(3);

    const engineSet = new Set<string>(ENGINE_EFFECT_IDS);
    const pendingSet = new Set<string>(PENDING_COMBAT_EFFECTS);
    const excludedSet = new Set<string>(excludedIds);

    expect(engineSet.size).toBe(28);
    expect(pendingSet.size).toBe(18);
    expect(excludedSet.size).toBe(3);

    for (const id of engineSet) {
      expect(pendingSet.has(id)).toBe(false);
      expect(excludedSet.has(id)).toBe(false);
    }
    for (const id of pendingSet) {
      expect(excludedSet.has(id)).toBe(false);
    }

    expect(engineSet.size + pendingSet.size + excludedSet.size).toBe(49);
  });

  it('covers all 41 BASE_APPLIED_EFFECTS across 20 engine + 18 pending + 3 excluded', () => {
    expect(BASE_APPLIED_EFFECTS).toHaveLength(41);
    const counts = { engine: 0, pending: 0, excluded: 0, unknown: 0 };
    for (const id of BASE_APPLIED_EFFECTS) {
      counts[classifyEffectId(id).bucket] += 1;
    }
    expect(counts).toEqual({ engine: 20, pending: 18, excluded: 3, unknown: 0 });
  });

  it('covers all 27 combat_types.ts EffectId entries plus enraged', () => {
    expect(_assertSubset).toBe(true);
    expect(COMBAT_EFFECT_IDS).toHaveLength(27);
    const combatSet = new Set<string>(COMBAT_EFFECT_IDS);
    for (const id of COMBAT_EFFECT_IDS) {
      expect(classifyEffectId(id)).toEqual({ bucket: 'engine', id });
    }
    const delta = ENGINE_EFFECT_IDS.filter((id) => !combatSet.has(id));
    expect(delta).toEqual(['enraged']);
  });

  it('classifies trimmed case-insensitive IDs, excluded reasons, and unknown inputs', () => {
    expect(classifyEffectId('  Braced ')).toEqual({ bucket: 'engine', id: 'braced' });
    expect(classifyEffectId('POISONED')).toEqual({ bucket: 'pending', id: 'poisoned' });
    const teleport = classifyEffectId('teleport');
    expect(teleport.bucket).toBe('excluded');
    if (teleport.bucket === 'excluded') {
      expect(teleport.id).toBe('teleport');
      expect(teleport.reason.length).toBeGreaterThan(0);
    }
    expect(classifyEffectId('not_a_real_effect')).toEqual({
      bucket: 'unknown',
      raw: 'not_a_real_effect',
    });
  });
});

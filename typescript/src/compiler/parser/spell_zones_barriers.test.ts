import { describe, expect, it } from 'vitest';
import type { ParsedAbility } from '@src/compiler/parser/ability_parser_types';
import { applyPart3SpellSpec } from '@src/compiler/parser/spell_part3_specs';
import { lowerActiveAbility } from '@src/compiler/lower/action_lower';

type LowerMeta = Parameters<typeof lowerActiveAbility>[1];

function makeSpellAbility(name: string): ParsedAbility {
  return {
    sourceKey: `spell:${name}`,
    clause: { kind: 'clause_sequence', clauses: [] },
    abilityType: { kind: 'sustain', action: 'minor', attunable: false },
    boilerplateConstants: [],
    dotSpecs: [],
    preEffects: [],
    postEffects: [],
    hitEffects: [],
    injuryEffects: [],
    rankUpgrades: [],
    unmodeledDomain: 'zone_barrier',
    zoneBarrierSpec: { kind: 'zone', blocksPassage: false },
  };
}

function makeSpellMeta(name: string): LowerMeta {
  return {
    corpus: 'spell',
    unitKey: `spell:${name}`,
    name,
    usageTime: 'standard',
  };
}

const ALL_62_ZONE_SPELLS = [
  // Hazard/damage/debuff zones (26)
  'acid pool',
  'mighty acid pool',
  'caltrops',
  'mighty caltrops',
  'dust storm',
  'field of visions',
  'geyser',
  'mighty geyser',
  'gravity well',
  'growing astral rupture',
  'kaleidoscopic pattern',
  'mighty powderkeg',
  'powderkeg',
  'mighty volcano',
  'volcano',
  'my growing shadow hungers',
  'persistent astral rupture',
  'radiant aura',
  'raging river',
  'repulsion field',
  'slowtime field',
  'the mighty shadows bite and claw',
  'the shadows bite and claw',
  'wind tunnel',
  'intense wind tunnel',
  'dimensional lock',
  // Concealment/fog/web zones (6)
  'fog cloud',
  'persistent fog cloud',
  'solid fog cloud',
  'the shadows dance around me',
  'web',
  'massive web',
  // Damaging barriers/walls (10)
  'blade barrier',
  'blade perimeter',
  'mighty blade barrier',
  'enervating wall',
  'massive enervating wall',
  'wall of fire',
  'mighty wall of fire',
  'wall of thorns',
  'massive wall of thorns',
  'protective cage',
  // Blocking/cover/vision/HP walls (20)
  'desperate shieldwall',
  'greater desperate shieldwall',
  'earthen fortification',
  'ice globe',
  'invulnerable barrier',
  'massive mystic barrier',
  'mystic barrier',
  'massive wall of force',
  'sturdy wall of force',
  'wall of force',
  'massive wall of light',
  'wall of light',
  'wall of darkness',
  'massive wall of stone',
  'wall of stone',
  'massive wall of water',
  'wall of water',
  'wall of ice',
  'wall of magic impedance',
  'wall of wind',
] as const;

describe('Part 3 Step 2: 62 zone, barrier & wall spells', () => {
  it('lowers all 62 spells to kind: zone with cleared unmodeledDomain', () => {
    expect(ALL_62_ZONE_SPELLS).toHaveLength(62);
    for (const name of ALL_62_ZONE_SPELLS) {
      const unitKey = `spell:${name}`;
      const parsed = applyPart3SpellSpec(makeSpellAbility(name), unitKey);
      expect(parsed.unmodeledDomain).toBeUndefined();
      expect(parsed.zoneBarrierSpec).toBeUndefined();
      expect(parsed.zoneActionSpec).toBeDefined();
      expect(parsed.zoneActionSpec?.name).toBe(name);

      const lowered = lowerActiveAbility(parsed, makeSpellMeta(name));
      expect(lowered.status).toBe('complete');
      expect(lowered.output?.kind).toBe('zone');
    }
  });

  it('lowers representative hazard, detonation, concealment, barrier, and wall specs accurately', () => {
    const acidPool = lowerActiveAbility(
      applyPart3SpellSpec(makeSpellAbility('acid pool'), 'spell:acid pool'),
      makeSpellMeta('acid pool'),
    );
    expect(acidPool.output?.kind === 'zone' && acidPool.output.zone.defenses).toEqual([
      'fortitude',
    ]);
    expect(acidPool.output?.kind === 'zone' && acidPool.output.zone.dotPowerMultiplier).toBe(0.5);

    const powderkeg = lowerActiveAbility(
      applyPart3SpellSpec(makeSpellAbility('powderkeg'), 'spell:powderkeg'),
      makeSpellMeta('powderkeg'),
    );
    expect(powderkeg.output?.kind === 'zone' && powderkeg.output.zone.fireDestroys).toBe(true);
    expect(powderkeg.output?.kind === 'zone' && powderkeg.output.zone.fixedHp).toBe(10);
    expect(powderkeg.output?.kind === 'zone' && powderkeg.output.zone.selfDamagePerTurn).toBe(5);
    expect(powderkeg.output?.kind === 'zone' && powderkeg.output.zone.detonationAttack).toEqual({
      defenses: ['armor_defense', 'reflex'],
      isArea: true,
      isMagical: true,
      injuryEffectId: 'burn',
      halfOnMiss: true,
    });

    const fog = lowerActiveAbility(
      applyPart3SpellSpec(makeSpellAbility('fog cloud'), 'spell:fog cloud'),
      makeSpellMeta('fog cloud'),
    );
    expect(fog.output?.kind === 'zone' && fog.output.zone.grantConcealmentToTeam).toBe(true);

    const wallOfFire = lowerActiveAbility(
      applyPart3SpellSpec(makeSpellAbility('wall of fire'), 'spell:wall of fire'),
      makeSpellMeta('wall of fire'),
    );
    expect(wallOfFire.output?.kind === 'zone' && wallOfFire.output.zone.oncePerTurnPerTarget).toBe(
      true,
    );
    expect(wallOfFire.output?.kind === 'zone' && wallOfFire.output.spatialExclusions).toEqual([
      'movement_path',
    ]);

    const massiveStone = lowerActiveAbility(
      applyPart3SpellSpec(makeSpellAbility('massive wall of stone'), 'spell:massive wall of stone'),
      makeSpellMeta('massive wall of stone'),
    );
    expect(massiveStone.output?.kind === 'zone' && massiveStone.output.zone.hpPowerMultiplier).toBe(
      5,
    );
    expect(
      massiveStone.output?.kind === 'zone' && massiveStone.output.zone.blocksMagicAbilities,
    ).toBeUndefined();

    const caltrops = lowerActiveAbility(
      applyPart3SpellSpec(makeSpellAbility('caltrops'), 'spell:caltrops'),
      makeSpellMeta('caltrops'),
    );
    expect(caltrops.output?.kind === 'zone' && caltrops.output.spatialExclusions).toEqual([
      'area_square_random',
    ]);

    const geyser = lowerActiveAbility(
      applyPart3SpellSpec(makeSpellAbility('geyser'), 'spell:geyser'),
      makeSpellMeta('geyser'),
    );
    expect(geyser.output?.kind === 'zone' && geyser.output.spatialExclusions).toEqual([
      'vertical_height',
    ]);

    const shadows = lowerActiveAbility(
      applyPart3SpellSpec(
        makeSpellAbility('the shadows bite and claw'),
        'spell:the shadows bite and claw',
      ),
      makeSpellMeta('the shadows bite and claw'),
    );
    expect(shadows.output?.kind === 'zone' && shadows.output.zone.requiresShadowed).toBe(true);

    const slowtime = lowerActiveAbility(
      applyPart3SpellSpec(makeSpellAbility('slowtime field'), 'spell:slowtime field'),
      makeSpellMeta('slowtime field'),
    );
    expect(slowtime.output?.kind === 'zone' && slowtime.output.zone.injuredOnly).toBe(true);
  });
});

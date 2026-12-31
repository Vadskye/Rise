import { describe, expect, it } from 'vitest';
import { createCursor } from '@src/compiler/combinators';
import { normalizeUnitText } from '@src/compiler/normalize';
import { parseActiveAbility } from '@src/compiler/parser/ability_parser';
import { activeAbilityRegistry } from '@src/compiler/parser/clause_patterns';

function matchClause(text: string) {
  return activeAbilityRegistry.parse(createCursor(normalizeUnitText(text)));
}

describe('spell_chronomancy_resources patterns', () => {
  it('matches chronomancy time lock, time stop, and instant reversal clauses', () => {
    expect(matchClause("You create a time lock for the target's current conditions")).toMatchObject(
      { ok: true, value: { kind: 'unmodeled_domain', domain: 'resource_economy' } },
    );
    expect(matchClause("You create a time lock for the target's current hit points")).toMatchObject(
      { ok: true, value: { kind: 'unmodeled_domain', domain: 'resource_economy' } },
    );
    expect(matchClause('When the time lock is unsealed, this effect ends')).toMatchObject({
      ok: true,
      value: { kind: 'sustain_trigger_spec', phase: 'on_sustain', dismissOnUse: true },
    });
    expect(matchClause('You can take 2 turns of actions immediately')).toMatchObject({
      ok: true,
      value: { kind: 'unmodeled_domain', domain: 'modifier_rule' },
    });
    expect(
      matchClause(
        'You can use an different ability on your new action, or simply make a new attack roll with the same ability and hope it succeeds this time',
      ),
    ).toMatchObject({
      ok: true,
      value: { kind: 'unmodeled_domain', domain: 'modifier_rule' },
    });
  });

  it('matches stasis, pour time sideways, haste, and accelerated defense clauses', () => {
    expect(matchClause('At the end of your turn, the target is briefly locked in stasis')).toEqual(
      expect.objectContaining({
        ok: true,
        value: { kind: 'sustain_trigger_spec', phase: 'end_of_turn' },
      }),
    );
    expect(
      matchClause('If the target is injured, it becomes briefly frozen in time'),
    ).toMatchObject({ ok: true, value: { kind: 'unmodeled_domain', domain: 'modifier_rule' } });
    expect(
      matchClause('In addition, you add half your speed to your available movement'),
    ).toMatchObject({
      ok: true,
      value: { kind: 'unmodeled_domain', domain: 'movement_mode' },
    });
    expect(
      matchClause(
        'You take no damage when an area ability attacks and misses your Armor or Reflex defense',
      ),
    ).toMatchObject({
      ok: true,
      value: { kind: 'damage_reduction_spec', evasionNoMissDamage: 'armor_or_reflex' },
    });
    expect(matchClause('You draw 1 or 2 weapons into your free hands')).toMatchObject({
      ok: true,
      value: { kind: 'unmodeled_domain', domain: 'resource_economy' },
    });
  });

  it('matches ice crystal gain, spend, typo variant, and cryomancy attack clauses', () => {
    expect(
      matchClause(
        'If any Medium or larger creatures are slowed by this spell, you gain a ice crystal',
      ),
    ).toMatchObject({
      ok: true,
      value: { kind: 'sustain_trigger_spec', phase: 'on_cast_or_sustain', iceCrystalDelta: 1 },
    });
    expect(
      matchClause(
        'Make an attack vs. Fortitude against all enemies in a Medium, 10 ft. wide line from you',
      ),
    ).toMatchObject({
      ok: true,
      value: {
        kind: 'attack_area',
        defenses: ['fortitude'],
        shape: 'line',
        size: 'med',
        widthFt: 10,
        selector: 'enemies',
        from: 'you',
      },
    });
    expect(
      matchClause(
        'Whenever you cast a non-attunable spell, you can spend an ice crystal to activate this effect as a minor action',
      ),
    ).toMatchObject({
      ok: true,
      value: { kind: 'sustain_trigger_spec', phase: 'on_sustain', iceCrystalDelta: -1 },
    });
    expect(
      matchClause(
        'If you do, the spell gains a +2 accuracy bonus and deals 1d6 extra damage this turn',
      ),
    ).toMatchObject({
      ok: true,
      value: { kind: 'clause_annotation', tag: 'conditional_accuracy_bonus', accuracyModifier: 2 },
    });
  });

  it('parses full multi-sentence target spells cleanly', () => {
    const result = parseActiveAbility(
      'Make an attack vs. Fortitude against all enemies in a Large, 15 ft. wide line from you. If any Medium or larger creatures are slowed by this spell, you gain a ice crystal.',
      'spell:massive freezing wind',
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ability.defenses).toEqual(['fortitude']);
      expect(result.ability.areaSpec?.shape).toBe('line');
      expect(result.ability.areaSpec?.size).toBe('large');
    }

    const delayed = parseActiveAbility(
      'You gain an ice crystal, and the target feels a growing chill. At the end of its next turn, it takes 3d6 damage plus 1d6 per 2 power, and any extra damage is doubled.',
      'spell:mighty frostbite',
    );
    expect(delayed.ok).toBe(true);
  });
});

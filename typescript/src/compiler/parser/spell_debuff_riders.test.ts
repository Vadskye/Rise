import { describe, expect, it } from 'vitest';
import { createCursor } from '@src/compiler/combinators';
import { activeAbilityRegistry } from '@src/compiler/parser/clause_patterns';

function matchClause(raw: string) {
  const res = activeAbilityRegistry.parse(createCursor(raw));
  return res.ok ? res.value : undefined;
}

describe('spell_debuff_riders patterns', () => {
  describe('tiered sustain escalation lists', () => {
    it('matches ambient cast/sustain sound header', () => {
      expect(
        matchClause('When you cast or sustain this spell, air loudly rushes around you'),
      ).toMatchObject({
        kind: 'sustain_trigger_spec',
        phase: 'on_cast_or_sustain',
      });
    });

    it('matches Never/Once single and paired effect tiers', () => {
      expect(matchClause('Never: You are briefly shielded')).toMatchObject({
        kind: 'self_effect',
        effect: 'shielded',
        duration: 'brief',
      });
      expect(matchClause('Once: You are honed this turn and briefly shielded')).toMatchObject({
        kind: 'self_effect_pair',
        effects: ['honed', 'shielded'],
        duration: 'brief',
      });
    });

    it('matches 2 or more times tiers including three-effect and chain variants', () => {
      expect(matchClause('2 or more times: You are briefly honed and shielded')).toMatchObject({
        kind: 'self_effect_pair',
        effects: ['honed', 'shielded'],
        duration: 'brief',
      });
      expect(
        matchClause('2 or more times: You are primed and honed this turn, and briefly shielded'),
      ).toMatchObject({
        kind: 'self_effect_pair',
        effects: ['primed', 'shielded'],
        duration: 'brief',
      });
      expect(
        matchClause(
          'Once: This turn, you are empowered and your abilities that chain can chain an additional time',
        ),
      ).toMatchObject({
        kind: 'self_effect',
        effect: 'empowered',
        duration: 'brief',
      });
      expect(
        matchClause(
          '2 or more times: This turn, you are maximized and all of your targeted abilities can chain an additional time',
        ),
      ).toMatchObject({
        kind: 'self_effect',
        effect: 'maximized',
        duration: 'brief',
      });
    });
  });

  describe('"This has the following effects:" bullet headers', () => {
    it('matches skill bonus, resist/vuln, and no-legs prone openers', () => {
      expect(
        matchClause(
          'This has the following effects: You gain a +8 enhancement bonus to the Flexibility skill',
        ),
      ).toMatchObject({
        kind: 'unmodeled_domain',
        domain: 'non_combat_utility',
      });
      expect(
        matchClause(
          'This has the following effects: You are resistant to Fire attacks, but vulnerable to Cold and Electricity attacks',
        ),
      ).toMatchObject({
        kind: 'unmodeled_domain',
        domain: 'damage_reduction',
      });
      expect(
        matchClause(
          'This has the following effects: It has no functioning legs, causing it to be permanently prone',
        ),
      ).toMatchObject({
        kind: 'target_effect',
        effect: 'prone',
        duration: 'condition',
      });
    });
  });

  describe('burn DoT variants', () => {
    it('matches per-power and manufactured-weapon burn clauses', () => {
      expect(
        matchClause('The target also briefly burns for 1d6 damage plus 1d6 per 2 power'),
      ).toMatchObject({
        kind: 'burn_for_damage',
        formula: { powerPerDie: { powerPer: 2 } },
      });
      expect(
        matchClause(
          'Whenever a target hits a creature with a strike using a manufactured weapon, the struck creature briefly burns for 1d4 damage',
        ),
      ).toMatchObject({
        kind: 'burn_for_damage',
      });
    });
  });

  describe('double / triple damage riders', () => {
    it('matches multiplier + effect, invisible, stasis, and random effects', () => {
      expect(matchClause('Double damage, and the target is also briefly blinded')).toMatchObject({
        kind: 'damage_and_effect',
        globalMultiplier: 2,
        effect: 'blinded',
        duration: 'brief',
      });
      expect(matchClause('Triple damage, and the target is dazed as a condition')).toMatchObject({
        kind: 'damage_and_effect',
        globalMultiplier: 3,
        effect: 'dazed',
        duration: 'condition',
      });
      expect(
        matchClause('Double damage, and the target also briefly treats you as invisible'),
      ).toMatchObject({
        kind: 'damage_and_effect',
        globalMultiplier: 2,
        effect: 'invisible',
      });
      expect(
        matchClause(
          'Double damage, and at the end of your turn, the target is briefly locked in stasis',
        ),
      ).toMatchObject({
        kind: 'damage_and_effect',
        globalMultiplier: 2,
        effect: 'stasis',
      });
      expect(
        matchClause('Double damage, and the target suffers 2 random effects instead of 1'),
      ).toMatchObject({
        kind: 'strike_multiplier',
        globalMultiplier: 2,
      });
    });
  });

  describe('recurring condition-rider sentences', () => {
    it('matches target, self, and ally condition riders', () => {
      expect(matchClause('In addition, the target is dazed as a condition')).toMatchObject({
        kind: 'target_effect',
        effect: 'dazed',
        duration: 'condition',
      });
      expect(matchClause('In addition, the target is briefly frightened of you')).toMatchObject({
        kind: 'target_effect',
        effect: 'frightened',
        duration: 'brief',
      });
      expect(
        matchClause('In addition, the target briefly is deafened and bleeds for 1d8+1d6 damage'),
      ).toMatchObject({
        kind: 'damage_and_effect',
        effect: 'deafened',
        duration: 'brief',
      });
      expect(
        matchClause('The target is slowed as a condition, and you gain an additional ice crystal'),
      ).toMatchObject({
        kind: 'target_effect',
        effect: 'slowed',
        duration: 'condition',
      });
      expect(matchClause('The target is dazzled and deafened as a single condition')).toMatchObject(
        {
          kind: 'target_effect_pair',
          effects: ['dazzled', 'deafened'],
          duration: 'condition',
        },
      );
      expect(matchClause('The target is also panicked by you until your next turn')).toMatchObject({
        kind: 'target_effect',
        effect: 'panicked',
        duration: 'brief',
      });
      expect(matchClause('The target falls prone and is briefly dazed')).toMatchObject({
        kind: 'target_effect_pair',
        effects: ['prone', 'dazed'],
        duration: 'brief',
      });
      expect(matchClause('2d6 damage + power, and the target is briefly slowed')).toMatchObject({
        kind: 'damage_and_effect',
        effect: 'slowed',
        duration: 'brief',
      });
      expect(matchClause('Each target is focused until your next turn')).toMatchObject({
        kind: 'target_effect',
        effect: 'focused',
        duration: 'brief',
      });
      expect(matchClause('Each target is briefly either fortified or shielded')).toMatchObject({
        kind: 'target_effect_pair',
        effects: ['fortified', 'shielded'],
        duration: 'brief',
      });
      expect(
        matchClause(
          'You and all allies within a Large radius from you are shielded until your next turn',
        ),
      ).toMatchObject({
        kind: 'ally_boon_target',
        targetScope: 'self_and_allies',
        effects: ['shielded'],
      });
      expect(matchClause('This makes you braced')).toMatchObject({
        kind: 'self_effect',
        effect: 'braced',
        duration: 'brief',
      });
      expect(
        matchClause(
          'Whenever you cast or sustain this spell, you briefly are steeled and take half damage from all sources',
        ),
      ).toMatchObject({
        kind: 'sustain_self_effect',
        effects: ['steeled'],
        halfDamageAllSources: true,
      });
    });
  });

  describe('negative / reject checks', () => {
    it('does not match unrelated narrative or unsupported multiplier words', () => {
      expect(matchClause('You embody the soul of the undying phoenix')).toBeUndefined();
      expect(matchClause('Quadruple damage, and the target is also briefly dazed')).toBeUndefined();
      expect(matchClause('Never: You gain 10 gold pieces')).toBeUndefined();
      expect(
        matchClause('This has the following effects: You sprout majestic wings'),
      ).toBeUndefined();
    });
  });
});

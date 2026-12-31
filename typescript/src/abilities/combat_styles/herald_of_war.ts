import { CombatStyle } from '.';
import { CRIT_BECOMES_CONDITION, INJURY_CRIT } from '../constants';

// Naming conventions:
// "Shout" is directed, so single-target or cone
// "Roar" is omnidirectional, so radius
export const heraldOfWar: CombatStyle = {
  name: 'Herald of War',
  shortDescription:
    'Demoralize foes and inspire allies with battlecries and a commanding presence.',

  maneuvers: [
    {
      name: 'Cry of Rage',

      effect: `
        Whenever you use or sustain this maneuver, you are \\briefly \\primed and \\enraged.
      `,
      rank: 1,
      roles: ['focus'],
      tags: ['Auditory'],
      type: 'Sustain (standard)',
    },

    {
      name: 'Cry of Rage+',

      // Primed + empowered is 1 EA. Drop a rank for enrage, which is a little silly but
      // whatever.
      effect: `
        Whenever you use or sustain this maneuver, you are \\briefly \\primed, \\empowered, and \\enraged.
      `,
      rank: 3,
      roles: ['focus'],
      tags: ['Auditory'],
      type: 'Sustain (standard)',
    },

    {
      name: 'Dazing Shout',

      attack: {
        crit: CRIT_BECOMES_CONDITION,
        hit: `The target is \\briefly \\dazed.`,
        targeting: `
          Make an attack vs. Mental against everything in a \\medarea cone from you.
        `,
      },
      rank: 1,
      roles: ['flash'],
      tags: ['Auditory', 'Compulsion'],
    },

    {
      name: 'Dazing Shout+',

      // Brief + HP daze is worth 2 EA, so rank 4. That gives +1r for area rank, for a
      // total of ar6. But we only use ar5 here...
      attack: {
        crit: INJURY_CRIT,
        hit: `
          The target is \\briefly \\dazed.
          If it is \\glossterm{injured}, it is dazed as a \\glossterm{condition} instead.
        `,
        targeting: `
          Make an attack vs. Mental against all \\glossterm{enemies} in a \\largearea cone from you.
        `,
      },
      rank: 5,
      roles: ['flash'],
      tags: ['Auditory', 'Compulsion'],
    },

    {
      name: 'Faltering Roar',

      attack: {
        crit: CRIT_BECOMES_CONDITION,
        hit: `The target is \\briefly \\slowed.`,
        targeting: `
          Make an attack vs. Fortitude against all \\glossterm{enemies} in a \\largearea radius from you.
        `,
      },
      rank: 5,
      roles: ['flash'],
      tags: ['Auditory'],
    },

    {
      name: 'Goading Shout',

      // Brief + HP goad is 1.6 EA, or r3.
      attack: {
        crit: INJURY_CRIT,
        hit: `
          The target is \\briefly \\goaded by you.
          If it is \\glossterm{injured}, it is also goaded by you as a \\glossterm{condition}.
        `,
        targeting: `
          Make an attack vs. Mental against all \\glossterm{enemies} in a \\medarea cone from you.
        `,
      },
      tags: ['Auditory', 'Emotion'],
      roles: ['flash'],
      rank: 3,
    },

    {
      name: 'Goading Shout+',

      // Condition goad is 3 EA, or r9. If we drop to limited scope and then cheat for no
      // reason, we can get in at r7.
      attack: {
        crit: 'The target also \\briefly takes a \\minus4 accuracy penalty against creatures other than you.',
        hit: `The target is \\goaded by you as a \\glossterm{condition}.`,
        targeting: `
          Make an attack vs. Mental against all \\glossterm{enemies} in a \\largearea cone from you.
        `,
      },
      tags: ['Auditory', 'Emotion'],
      roles: ['flash'],
      rank: 7,
    },

    {
      name: 'Fearsome Roar',

      // Brief + HP frighten is 1.2 EA, so we can spend one EA on area for ar3.
      attack: {
        crit: INJURY_CRIT,
        hit: `
          The target is \\briefly \\frightened by you.
          If the target is \\glossterm{injured}, it also becomes frightened of you as a \\glossterm{condition}.
        `,
        targeting: `
          Make an attack vs. Mental against all \\glossterm{enemies} in a \\medarea radius from you.
        `,
      },
      rank: 1,
      roles: ['flash'],
      tags: ['Auditory', 'Emotion'],
    },

    {
      name: 'Fearsome Roar+',

      // Frightened as a condition is r5.
      attack: {
        crit: 'The target is also \\briefly \\panicked by you.',
        hit: `The target is \\frightened by you as a \\glossterm{condition}.`,
        targeting: `
          Make an attack vs. Mental against all \\glossterm{enemies} in a \\largearea radius from you.
        `,
      },
      rank: 5,
      roles: ['flash'],
      tags: ['Auditory', 'Emotion'],
    },

    {
      name: 'Thunderous Shout',

      attack: {
        hit: `\\damagerankone.`,
        halfOnMiss: true,
        targeting: `
          Make an attack vs. Fortitude against all creatures in a \\medarea cone from you.
        `,
      },
      rank: 1,
      roles: ['clear'],
      tags: ['Auditory', 'Physical'],
    },

    {
      name: 'Thunderous Shout+',

      attack: {
        hit: `\\damagerankfive.`,
        halfOnMiss: true,
        targeting: `
          Make an attack vs. Fortitude against all creatures in a \\medarea cone from you.
        `,
      },
      rank: 5,
      roles: ['clear'],
      tags: ['Auditory', 'Physical'],
    },

    {
      name: 'Deafening Shout',

      attack: {
        crit: 'Double damage, and the brief effect becomes a \\glossterm{condition}.',
        hit: `
          \\damagerankone, and the target is \\briefly \\deafened.
        `,
        targeting: `
          Make an attack vs. Fortitude against a creature within \\shortrange.
        `,
      },
      rank: 1,
      roles: ['softener'],
      tags: ['Auditory', 'Physical'],
    },

    {
      name: 'Deafening Shout+',

      attack: {
        crit: 'Double damage, and the target is \\briefly \\dazed.',
        hit: `
          \\damagerankfive.
          \\hit The target becomes \\deafened as a \\glossterm{condition}.
        `,
        targeting: `
          Make an attack vs. Fortitude against a creature within \\shortrange.
        `,
      },
      rank: 5,
      roles: ['softener'],
      tags: ['Auditory', 'Physical'],
    },

    {
      name: 'Rally the Troops',

      // TODO: EA calc
      effect: `
        You and your \\glossterm{allies} within a \\largearea radius from you can each \\briefly ignore any effects from all \\glossterm{conditions} each target is already affected by.
      `,
      rank: 1,
      roles: ['cleanse'],
      tags: ['Auditory'],
    },

    {
      name: 'Empowering Roar',

      effect: `
        Up to two \\glossterm{allies} within a \\smallarea radius from you are \\empowered until your next turn.
      `,
      rank: 3,
      roles: ['boon'],
      tags: ['Auditory'],
    },

    {
      name: 'Empowering Roar+',

      effect: `
        Your \\glossterm{allies} within a \\medarea radius from you are \\empowered until your next turn.
      `,
      rank: 7,
      roles: ['boon'],
      tags: ['Auditory'],
    },

    {
      name: 'Watch Out',

      effect: `
        Up to two \\glossterm{allies} within \\medrange are \\briefly \\shielded.
      `,
      rank: 1,
      roles: ['boon'],
      tags: ['Auditory'],
    },

    {
      name: 'Watch Out+',

      effect: `
        Your \\glossterm{allies} within a \\largearea radius from you are \\briefly \\shielded.
      `,
      rank: 5,
      roles: ['boon'],
      tags: ['Auditory'],
    },

    {
      name: 'Stand Firm',

      effect: `
        Up to two \\glossterm{allies} within \\medrange are \\briefly \\fortified.
      `,
      rank: 1,
      roles: ['boon'],
      tags: ['Auditory'],
    },

    {
      name: 'Stand Firm+',

      effect: `
        You and all \\glossterm{allies} within a \\largearea radius are \\briefly \\fortified.
      `,
      rank: 5,
      roles: ['boon'],
      tags: ['Auditory'],
    },

    {
      name: 'Brace Yourself',

      // 0.8 EA
      effect: `
        One \\glossterm{ally} within \\medrange is \\briefly \\braced.
      `,
      rank: 1,
      roles: ['boon'],
      tags: ['Auditory'],
    },

    {
      name: 'Brace Yourselves',

      // 1.2 EA
      effect: `
        Up to two \\glossterm{allies} within \\medrange are \\briefly \\braced.
      `,
      rank: 7,
      roles: ['boon'],
      tags: ['Auditory'],
    },

    {
      name: 'Directing Shout',

      effect: `
        Up to two \\glossterm{allies} within \\distrange are \\focused until your next turn.
      `,
      rank: 5,
      roles: ['boon'],
      tags: ['Auditory'],
    },

    // Shielded is 0.4 EA and brief goad is 1.0 EA, so we need 1 / 0.7 = 1.4 EA of base
    // debuff, which is a standard r1 debuff.
    {
      name: 'Challenge',

      attack: {
        crit: CRIT_BECOMES_CONDITION,
        hit: `The target is \\briefly \\goaded by you.`,
        targeting: `
          Make an attack vs. Mental against up to two creatures in \\shortrange.
          Then, you are \\briefly \\shielded.
        `,
      },
      rank: 1,
      roles: ['generator', 'softener'],
      tags: ['Emotion'],
    },

    // Braced is 0.5 EA and brief goad + hp goad is 1.6 EA, so we need 1.6 / 0.5 = 3.2 EA
    // of base debuff, which is too high. Limited scope lets us sort of cheat that in.
    {
      name: 'Challenge+',

      attack: {
        crit: INJURY_CRIT,
        hit: `
          The target is \\briefly \\goaded by you.
          If the target is \\glossterm{injured}, it is also goaded as a \\glossterm{condition}.
        `,
        targeting: `
          Make an attack vs. Mental against up to four creatures in \\shortrange.
          Then, you are \\briefly \\braced.
        `,
      },
      rank: 7,
      roles: ['generator', 'softener'],
      tags: ['Emotion'],
    },

    {
      name: 'Fearsome Blow',

      // Brief frighten is 0.8 EA
      effect: `
        Make a \\glossterm{strike}.
        \\hit If your attack result also hits the target's Mental defense, it becomes \\briefly \\frightened by you.
      `,
      rank: 3,
      roles: ['softener'],
      tags: ['Emotion'],
    },

    {
      name: 'Fearsome Blow+',

      // Condition frighten is 1.7 EA
      effect: `
        Make a melee \\glossterm{strike} that deals triple damage.
        \\hit If your attack result also hits the target's Mental defense, it becomes \\frightened by you as a \\glossterm{condition}.
      `,
      rank: 7,
      roles: ['softener'],
      tags: ['Emotion'],
    },

    // The rank here is pretty ambiguous. Brief frighten is normally 0.8 EA, so we have
    // two ranks to spend on area. Making it conditional on a strike is maybe fine? This
    // can't frighten and deal damage to the same target, so it's pretty situational.
    {
      name: 'Inspire Awe',

      effect: `
        Make a strike that deals double damage.
        \\hit Compare your attack result to the Mental defense of each \\glossterm{enemy} other than the target of that strike within a \\smallarea radius from the target.
        On a hit, each secondary target is \\briefly \\frightened by you.
      `,
      rank: 5,
      roles: ['flash'],
      tags: ['Emotion'],
    },

    {
      name: 'Encouraging Battlecry',

      // We have to use a power scaling here because maneuvers don't have rank scaling, so
      // this would fall behind quickly otherwise
      // TODO: update maneuvers so fixed damage maneuvers are allowed to have scaling
      cost: 'One \\glossterm{stamina}.',
      effect: `
        You and each \\glossterm{ally} in a \\medarea radius from you each regain \\glossterm{hit points} equal to 1d6 \\add your \\glossterm{power}.
      `,
      rank: 3,
      roles: ['healing'],
      tags: ['Auditory', 'Emotion'],
    },

    {
      name: 'Encouraging Battlecry+',

      cost: 'One \\glossterm{stamina}.',
      effect: `
        You and each \\glossterm{ally} in a \\medarea radius from you each regain \\glossterm{hit points} equal to 1d8 per 2 power.
      `,
      rank: 7,
      roles: ['healing'],
      tags: ['Auditory', 'Emotion'],
    },

    {
      name: 'Mighty Roar',

      // Empowered + fortified is 0.5 EA, so we get 1.4 / 2 = 0.7 EA of debuff.
      // Brief deafened is 0.3 EA, so we get two ranks of +area, which gets us to area
      // rank 3.
      attack: {
        crit: CRIT_BECOMES_CONDITION,
        hit: `The target is \\briefly \\deafened.`,
        targeting: `
          Make an attack vs. Fortitude against all \\glossterm{enemies} in a \\medarea radius from you.
          Then, you are \\briefly \\fortified and \\empowered.
        `,
      },
      rank: 1,
      roles: ['generator', 'flash'],
      tags: ['Auditory'],
    },

    {
      name: 'Mighty Roar+',

      // To get deafened as a condition, we need 2.4 EA, which is r6.
      // Limited scope allows r5, though we cheat to keep r3 area.
      attack: {
        crit: 'The target is also \\briefly \\dazed.',
        hit: `The target is \\deafened as a \\glossterm{condition}.`,
        targeting: `
          Make an attack vs. Fortitude against all \\glossterm{enemies} in a \\medarea radius from you.
          Then, you are \\briefly \\fortified and \\empowered.
        `,
      },
      rank: 5,
      roles: ['generator', 'flash'],
      tags: ['Auditory'],
    },

    {
      name: 'Earsplitting Bonedrum',

      effect: `
        Make a melee \\glossterm{strike}.
        \\hit You and the target are \\briefly \\deafened.
      `,
      rank: 1,
      roles: ['softener'],
      tags: ['Auditory'],
    },

    {
      name: 'Erupting Bonedrum',

      effect: `
        Make a melee \\glossterm{strike}.
        \\hit Compare your attack result to the Fortitude defense of all other \\glossterm{enemies} within a \\medarea radius of the target of your strike.
        This is an \\atAuditory effect.
        On a hit against a secondary target, you deal damage equal to the damage you dealt with the strike, ignoring any damage increase from \\glossterm{critical hits} with the strike.
      `,
      rank: 3,
      roles: ['clear'],
      tags: [],
    },
  ],
};

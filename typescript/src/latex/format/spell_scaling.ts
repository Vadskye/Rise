import { ActiveAbility } from '@src/abilities';
import { getSpellByName } from '@src/abilities/mystic_spheres';
import { parseDamageRank } from '@src/core_mechanics/damage_calculation';
import { DamageScaling } from '@src/core_mechanics/damage_scaling';

const damageRankPattern = /damagerank(\w+)\b/;
const damageRankLowPattern = /damagerank(\w+)low\b/;
const healingRankPattern = /hprank(\w+)\b/;
const healingRankLowPattern = /hprank(\w+)low\b/;
const strikePattern = /\b[mM]ake.*\bstrike/;

export function spellScaling(
  spell: Pick<ActiveAbility, 'attack' | 'effect' | 'functionsLike' | 'name' | 'scaling' | 'rank'>,
): string | null {
  // Cantrips have no rank listed. They start their scaling from rank 1.
  const rank = spell.rank || 1;

  if (rank >= 7) {
    return null;
  }

  if (!spell.scaling) {
    if (containsDamageValue(spell)) {
      console.warn(`Spell ${spell.name} deals damage, but is missing scaling.`);
    }
    return null;
  }

  const makesAttack = spell.attack || (spell.effect && strikePattern.test(spell.effect));

  if (spell.scaling === 'accuracy') {
    if (containsDamageValue(spell)) {
      console.warn(
        `Spell ${spell.name} has accuracy scaling, but should probably have damage scaling`,
      );
    }
    // We currently can't easily check whether a functionsLike spell also makes an attack.
    if (!(makesAttack || spell.functionsLike)) {
      console.warn(`Spell ${spell.name} has accuracy scaling, but does not make an attack.`);
    }
    return `The attack's \\glossterm{accuracy} increases by +1 for each rank beyond ${rank}.`;
  } else if (spell.scaling === 'double_accuracy') {
    if (containsDamageValue(spell)) {
      console.warn(
        `Spell ${spell.name} has double accuracy scaling, but should probably have damage scaling`,
      );
    }
    if (!(makesAttack || spell.functionsLike)) {
      console.warn(`Spell ${spell.name} has double accuracy scaling, but does not make an attack.`);
    }
    return `The attack's \\glossterm{accuracy} increases by +2 for each rank beyond ${rank}.`;
  } else if (spell.scaling === 'damage' || spell.scaling === 'damage_minus_one') {
    let effectText = spell.effect || spell.functionsLike?.exceptThat || '';
    if (spell.functionsLike && !/\bstrikes?\b/i.test(effectText)) {
      const base = getSpellByName(spell.functionsLike.name);
      if (base?.effect) {
        effectText = effectText + ' ' + base.effect;
      }
    }
    if (/\bmake[^.]+strikes\b/i.test(effectText) || /\btwo [^.]*strikes\b/i.test(effectText)) {
      return `Each strike deals 2 \\glossterm{extra damage} for each rank beyond ${rank}.`;
    } else if (/\bstrikes?\b/i.test(effectText)) {
      return `The strike deals 2 \\glossterm{extra damage} for each rank beyond ${rank}.`;
    }
    const scaling = calculateDieScaling(
      spell.attack?.hit || spell.functionsLike?.exceptThat || spell.effect,
      spell.scaling,
    );
    if (!scaling) {
      console.warn(`Unable to calculate damage scaling for ${spell.name}`);
    }
    return `The damage increases by ${scaling} for each rank beyond ${rank}.`;
  } else if (spell.scaling === 'healing') {
    const scaling = calculateDieScaling(spell.effect || spell.functionsLike?.exceptThat, 'healing');
    if (!scaling) {
      console.warn(`Unable to calculate healing scaling for ${spell.name}`);
    }
    return `The healing increases by ${scaling} for each rank beyond ${rank}.`;
  } else if (spell.scaling.special) {
    return spell.scaling.special;
  } else if (spell.scaling && typeof spell.scaling === 'object') {
    const scaling: Record<string, string> = spell.scaling;
    const ranks = Object.keys(scaling).sort((a, b) => Number(a) - Number(b));
    return ranks.map((rank) => `\\rank{${rank}} ${scaling?.[rank]}`).join('\n');
  } else {
    throw new Error(`Spell ${spell.name} has unrecognized scaling: '${spell.scaling}'`);
  }
}

function containsDamageValue(
  spell: Pick<ActiveAbility, 'attack' | 'effect' | 'functionsLike'>,
): boolean {
  return (
    damageRankPattern.test(spell.effect || '') ||
    damageRankPattern.test(spell.attack?.hit || '') ||
    damageRankPattern.test(spell.functionsLike?.exceptThat || '')
  );
}

function getExcessRankScalingString(scaling: DamageScaling): string | undefined {
  const excess = scaling.excessRankScaling;
  if (!excess) {
    return undefined;
  }
  if (excess.dicePerRank) {
    return excess.dicePerRank.toString();
  }
  if (excess.flatDamagePerRank !== undefined) {
    return excess.flatDamagePerRank.toString();
  }
  return undefined;
}

function calculateDieScaling(
  effect: string | undefined,
  scaling: 'damage' | 'damage_minus_one' | 'healing',
): string | undefined {
  const rankModifier = scaling === 'damage_minus_one' ? -1 : 0;
  const lowPattern = scaling.includes('damage') ? damageRankLowPattern : healingRankLowPattern;
  // First, check for damageranklow, which uses different scaling.
  const drLowMatches = effect?.match(lowPattern);
  if (drLowMatches && drLowMatches[1]) {
    try {
      const rank = parseDamageRank(drLowMatches[1]) + rankModifier;
      const scaling = DamageScaling.drl(rank);
      return getExcessRankScalingString(scaling);
    } catch {
      return undefined;
    }
  }

  const normalPattern = scaling.includes('damage') ? damageRankPattern : healingRankPattern;
  const drMatches = effect?.match(normalPattern);
  if (drMatches && drMatches[1]) {
    try {
      const rank = parseDamageRank(drMatches[1]) + rankModifier;
      const scaling = DamageScaling.dr(rank);
      return getExcessRankScalingString(scaling);
    } catch {
      return undefined;
    }
  }
}

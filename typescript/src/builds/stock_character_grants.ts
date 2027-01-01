import type { ActiveAbility, ActiveAbilityRank } from '@src/abilities/active_abilities';
import type { Creature } from '@src/character_sheet/creature';
import type { MonsterAttackUsageTime } from '@src/character_sheet/sheet_worker';
import type { ClassArchetype, RankAbility } from '@src/classes/types';
import { compileBuildUnits } from '@src/compiler/compile_build';
import { normalizeUnitText } from '@src/compiler/normalize';
import { extractEmbeddedAbilities } from '@src/compiler/parser/passive_embedded';
import type { BodyArmor, Shield } from '@src/equipment/armor';
import { ARCHETYPE_REGISTRY } from './archetype_registry';
import type {
  BuildArchetypeChoice,
  BuildAugmentEntry,
  CharacterBuildSpec,
} from './build_spec_types';
import {
  collectPostRecalcCompiledPassives,
  collectPreRecalcCompiledPassives,
  extractActiveArchetypeUnits,
} from './passive_mod_translator';
import { applyStaticPassivesToCreature } from './static_passives';

export interface StockAbilityGrants {
  readonly maneuvers?: readonly string[];
  readonly spells?: readonly string[];
  readonly augments?: readonly BuildAugmentEntry[];
}

function buildEquipmentSpecStub(creature: Creature): CharacterBuildSpec {
  const weapons: string[] = [];
  const sheet = creature.getSheetForTesting();
  for (let i = 0; i <= 3; i++) {
    const name = sheet.getPropertyValue(`weapon_${i}_name`);
    if (typeof name === 'string' && name.trim().length > 0) {
      weapons.push(name);
    }
  }

  return {
    schemaVersion: 1,
    name: creature.name,
    identity: {
      baseClass: creature.base_class as CharacterBuildSpec['identity']['baseClass'],
      level: creature.level,
      size: creature.size,
      species: 'human',
    },
    archetypes: [...creature.getArchetypes()],
    baseAttributes: {
      strength: 0,
      dexterity: 0,
      constitution: 0,
      intelligence: 0,
      perception: 0,
      willpower: 0,
    },
    attributeScaling: {},
    feats: [],
    equipment: {
      bodyArmor: (creature.body_armor_name || undefined) as BodyArmor | undefined,
      shield: (creature.shield_name || undefined) as Shield | undefined,
      weapons,
    },
    abilities: {
      maneuvers: [],
      spells: [],
    },
  };
}

function buildCompiledActiveAbility(ability: RankAbility): ActiveAbility | null {
  const { embeddedAbilities } = extractEmbeddedAbilities(
    normalizeUnitText(ability.description),
    ability.name,
  );
  const block = embeddedAbilities.find(
    (entry) => entry.macro === 'activeability' || entry.macro === 'magicalactiveability',
  );
  if (!block) {
    return null;
  }

  const lowerBody = block.rawBody.toLowerCase();
  let usageTime: MonsterAttackUsageTime = 'standard';
  if (lowerBody.includes('minor action')) {
    usageTime = 'minor';
  } else if (lowerBody.includes('free action') || lowerBody.includes('reaction')) {
    usageTime = 'triggered';
  }

  const isMagical = ability.isMagical || block.macro === 'magicalactiveability';
  return {
    name: block.name,
    usageTime,
    kind: isMagical ? 'spell' : 'maneuver',
    isMagical,
    rank: ability.rank as ActiveAbilityRank,
    effect: block.rawBody,
    roles: [],
  };
}

/**
 * Applies compiled archetype static passives, compiler-extracted active abilities,
 * and explicit maneuver/spell grants to a stock `Creature`.
 */
export function applyCompiledArchetypeToCreature(
  creature: Creature,
  archetypes: readonly BuildArchetypeChoice[],
  grants?: StockAbilityGrants,
): void {
  creature.setArchetypes(archetypes);
  const activeArchetypes = archetypes.filter(
    (choice): choice is { archetype: Exclude<ClassArchetype, 'Blank'>; rank: number } =>
      choice.archetype !== 'Blank' && choice.rank >= 1,
  );
  if (activeArchetypes.length > 0) {
    const archetypeUnits = extractActiveArchetypeUnits(activeArchetypes);

    const compiled = compileBuildUnits({
      archetypeUnits,
      featUnits: [],
      actionUnits: [],
    });
    if (compiled.actions.length > 0) {
      creature.compiledArchetypeActions = compiled.actions;
    }

    const specStub = buildEquipmentSpecStub(creature);
    const preMods = collectPreRecalcCompiledPassives(specStub, compiled);
    if (preMods.length > 0) {
      applyStaticPassivesToCreature(creature, preMods);
    }

    for (const choice of activeArchetypes) {
      const abilities = ARCHETYPE_REGISTRY[choice.archetype].getRankAbilities();
      for (const ability of abilities) {
        if (ability.rank <= choice.rank) {
          const parsed = buildCompiledActiveAbility(ability);
          if (parsed) {
            creature.addActiveAbility(parsed);
          }
        }
      }
    }

    const sheet = creature.getSheetForTesting();
    sheet.triggerRecalculation();

    const postMods = collectPostRecalcCompiledPassives(specStub, undefined, creature, compiled);
    if (postMods.length > 0) {
      applyStaticPassivesToCreature(creature, postMods);
    }
  }

  for (const maneuver of grants?.maneuvers ?? []) {
    creature.addManeuver(maneuver, { defaultScaling: false });
  }
  for (const spell of grants?.spells ?? []) {
    creature.addSpell(spell);
  }
  if (grants?.augments && grants.augments.length > 0) {
    creature.setAugments(grants.augments);
  }
}

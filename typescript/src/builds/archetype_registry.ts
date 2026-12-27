import type { Creature } from '@src/character_sheet/creature';
import type { RiseBaseClass } from '@src/character_sheet/rise_data';
import { getArchetypeName } from '@src/classes/archetypes';
import * as automaton from '@src/classes/archetypes/automaton';
import * as barbarian from '@src/classes/archetypes/barbarian';
import * as cleric from '@src/classes/archetypes/cleric';
import * as dragon from '@src/classes/archetypes/dragon';
import * as druid from '@src/classes/archetypes/druid';
import * as dryad from '@src/classes/archetypes/dryad';
import * as fighter from '@src/classes/archetypes/fighter';
import * as harpy from '@src/classes/archetypes/harpy';
import * as incarnation from '@src/classes/archetypes/incarnation';
import * as monk from '@src/classes/archetypes/monk';
import * as naiad from '@src/classes/archetypes/naiad';
import * as oozeborn from '@src/classes/archetypes/oozeborn';
import * as paladin from '@src/classes/archetypes/paladin';
import * as ranger from '@src/classes/archetypes/ranger';
import * as rogue from '@src/classes/archetypes/rogue';
import * as sorcerer from '@src/classes/archetypes/sorcerer';
import * as treant from '@src/classes/archetypes/treant';
import * as troll from '@src/classes/archetypes/troll';
import * as vampire from '@src/classes/archetypes/vampire';
import * as votive from '@src/classes/archetypes/votive';
import * as wizard from '@src/classes/archetypes/wizard';
import type { ClassArchetype, RankAbility } from '@src/classes/types';

export interface ArchetypeRegistryEntry {
  applyModifiers: (creature: Creature, rank: number) => void;
  getRankAbilities: () => RankAbility[];
}

export const ARCHETYPE_REGISTRY: Record<
  Exclude<ClassArchetype, 'Blank'>,
  ArchetypeRegistryEntry
> = {
  // Barbarian
  BattleforgedResilience: {
    applyModifiers: barbarian.battleforgedResilienceModifiers,
    getRankAbilities: barbarian.battleforgedResilience,
  },
  Battlerager: {
    applyModifiers: barbarian.battleragerModifiers,
    getRankAbilities: barbarian.battlerager,
  },
  OutlandSavage: {
    applyModifiers: barbarian.outlandSavageModifiers,
    getRankAbilities: barbarian.outlandSavage,
  },
  PrimalWarrior: {
    applyModifiers: barbarian.primalWarriorModifiers,
    getRankAbilities: barbarian.primalWarrior,
  },
  Totemist: {
    applyModifiers: barbarian.totemistModifiers,
    getRankAbilities: barbarian.totemist,
  },

  // Cleric
  ClericDivineMagic: {
    applyModifiers: cleric.divineMagicModifiers,
    getRankAbilities: cleric.divineMagic,
  },
  DivineSpellMastery: {
    applyModifiers: cleric.divineSpellMasteryModifiers,
    getRankAbilities: cleric.divineSpellMastery,
  },
  DomainInfluence: {
    applyModifiers: cleric.domainInfluenceModifiers,
    getRankAbilities: cleric.domainInfluence,
  },
  Healer: {
    applyModifiers: cleric.healerModifiers,
    getRankAbilities: cleric.healer,
  },
  Preacher: {
    applyModifiers: cleric.preacherModifiers,
    getRankAbilities: cleric.preacher,
  },

  // Druid
  Elementalist: {
    applyModifiers: druid.elementalistModifiers,
    getRankAbilities: druid.elementalist,
  },
  NatureMagic: {
    applyModifiers: druid.natureMagicModifiers,
    getRankAbilities: druid.natureMagic,
  },
  NatureSpellMastery: {
    applyModifiers: druid.natureSpellMasteryModifiers,
    getRankAbilities: druid.natureSpellMastery,
  },
  Oakheart: {
    applyModifiers: druid.oakheartModifiers,
    getRankAbilities: druid.oakheart,
  },
  Shifter: {
    applyModifiers: druid.shifterModifiers,
    getRankAbilities: druid.shifter,
  },

  // Fighter
  CombatDiscipline: {
    applyModifiers: fighter.combatDisciplineModifiers,
    getRankAbilities: fighter.combatDiscipline,
  },
  EquipmentTraining: {
    applyModifiers: fighter.equipmentTrainingModifiers,
    getRankAbilities: fighter.equipmentTraining,
  },
  MartialMastery: {
    applyModifiers: fighter.martialMasteryModifiers,
    getRankAbilities: fighter.martialMastery,
  },
  Sentinel: {
    applyModifiers: fighter.sentinelModifiers,
    getRankAbilities: fighter.sentinel,
  },
  Tactician: {
    applyModifiers: fighter.tacticianModifiers,
    getRankAbilities: fighter.tactician,
  },

  // Monk
  Airdancer: {
    applyModifiers: monk.airdancerModifiers,
    getRankAbilities: monk.airdancer,
  },
  EsotericWarrior: {
    applyModifiers: monk.esotericWarriorModifiers,
    getRankAbilities: monk.esotericWarrior,
  },
  Ki: {
    applyModifiers: monk.kiModifiers,
    getRankAbilities: monk.ki,
  },
  PerfectedForm: {
    applyModifiers: monk.perfectedFormModifiers,
    getRankAbilities: monk.perfectedForm,
  },
  TranscendentSage: {
    applyModifiers: monk.transcendentSageModifiers,
    getRankAbilities: monk.transcendentSage,
  },

  // Paladin
  DevotedParagon: {
    applyModifiers: paladin.devotedParagonModifiers,
    getRankAbilities: paladin.devotedParagon,
  },
  PaladinDivineMagic: {
    applyModifiers: paladin.divineMagicModifiers,
    getRankAbilities: paladin.divineMagic,
  },
  DivineSpellExpertise: {
    applyModifiers: paladin.divineSpellExpertiseModifiers,
    getRankAbilities: paladin.divineSpellExpertise,
  },
  StalwartGuardian: {
    applyModifiers: paladin.stalwartGuardianModifiers,
    getRankAbilities: paladin.stalwartGuardian,
  },
  ZealousWarrior: {
    applyModifiers: paladin.zealousWarriorModifiers,
    getRankAbilities: paladin.zealousWarrior,
  },

  // Ranger
  Beastmaster: {
    applyModifiers: ranger.beastmasterModifiers,
    getRankAbilities: ranger.beastmaster,
  },
  BoundaryWarden: {
    applyModifiers: ranger.boundaryWardenModifiers,
    getRankAbilities: ranger.boundaryWarden,
  },
  Huntmaster: {
    applyModifiers: ranger.huntmasterModifiers,
    getRankAbilities: ranger.huntmaster,
  },
  Scout: {
    applyModifiers: ranger.scoutModifiers,
    getRankAbilities: ranger.scout,
  },
  WildernessWarrior: {
    applyModifiers: ranger.wildernessWarriorModifiers,
    getRankAbilities: ranger.wildernessWarrior,
  },

  // Rogue
  Assassin: {
    applyModifiers: rogue.assassinModifiers,
    getRankAbilities: rogue.assassin,
  },
  Bard: {
    applyModifiers: rogue.bardModifiers,
    getRankAbilities: rogue.bard,
  },
  CombatTrickster: {
    applyModifiers: rogue.combatTricksterModifiers,
    getRankAbilities: rogue.combatTrickster,
  },
  JackOfAllTrades: {
    applyModifiers: rogue.jackOfAllTradesModifiers,
    getRankAbilities: rogue.jackOfAllTrades,
  },
  SuaveScoundrel: {
    applyModifiers: rogue.suaveScoundrelModifiers,
    getRankAbilities: rogue.suaveScoundrel,
  },

  // Sorcerer
  SorcererArcaneMagic: {
    applyModifiers: sorcerer.arcaneMagicModifiers,
    getRankAbilities: sorcerer.arcaneMagic,
  },
  ArcaneSpellIntuition: {
    applyModifiers: sorcerer.arcaneSpellIntuitionModifiers,
    getRankAbilities: sorcerer.arcaneSpellIntuition,
  },
  DraconicMagic: {
    applyModifiers: sorcerer.draconicMagicModifiers,
    getRankAbilities: sorcerer.draconicMagic,
  },
  InnateArcanist: {
    applyModifiers: sorcerer.innateArcanistModifiers,
    getRankAbilities: sorcerer.innateArcanist,
  },
  WildMagic: {
    applyModifiers: sorcerer.wildMagicModifiers,
    getRankAbilities: sorcerer.wildMagic,
  },

  // Votive
  CovenantKeeper: {
    applyModifiers: votive.covenantKeeperModifiers,
    getRankAbilities: votive.covenantKeeper,
  },
  PactMagic: {
    applyModifiers: votive.pactMagicModifiers,
    getRankAbilities: votive.pactMagic,
  },
  PactSpellMastery: {
    applyModifiers: votive.pactSpellMasteryModifiers,
    getRankAbilities: votive.pactSpellMastery,
  },
  PactboundWarrior: {
    applyModifiers: votive.pactboundWarriorModifiers,
    getRankAbilities: votive.pactboundWarrior,
  },
  Soulforged: {
    applyModifiers: votive.soulforgedModifiers,
    getRankAbilities: votive.soulforged,
  },

  // Wizard
  Alchemist: {
    applyModifiers: wizard.alchemistModifiers,
    getRankAbilities: wizard.alchemist,
  },
  WizardArcaneMagic: {
    applyModifiers: wizard.arcaneMagicModifiers,
    getRankAbilities: wizard.arcaneMagic,
  },
  ArcaneSpellMastery: {
    applyModifiers: wizard.arcaneSpellMasteryModifiers,
    getRankAbilities: wizard.arcaneSpellMastery,
  },
  ArcaneScholar: {
    applyModifiers: wizard.arcaneScholarModifiers,
    getRankAbilities: wizard.arcaneScholar,
  },
  SchoolSpecialist: {
    applyModifiers: wizard.schoolSpecialistModifiers,
    getRankAbilities: wizard.schoolSpecialist,
  },

  // Uncommon species
  Automaton: {
    applyModifiers: automaton.automatonModifiers,
    getRankAbilities: automaton.automaton,
  },
  Dragon: {
    applyModifiers: dragon.dragonModifiers,
    getRankAbilities: dragon.dragon,
  },
  Dryad: {
    applyModifiers: dryad.dryadModifiers,
    getRankAbilities: dryad.dryad,
  },
  Harpy: {
    applyModifiers: harpy.harpyModifiers,
    getRankAbilities: harpy.harpy,
  },
  Incarnation: {
    applyModifiers: incarnation.incarnationModifiers,
    getRankAbilities: incarnation.incarnation,
  },
  Naiad: {
    applyModifiers: naiad.naiadModifiers,
    getRankAbilities: naiad.naiad,
  },
  Oozeborn: {
    applyModifiers: oozeborn.oozebornModifiers,
    getRankAbilities: oozeborn.oozeborn,
  },
  Treant: {
    applyModifiers: treant.treantModifiers,
    getRankAbilities: treant.treant,
  },
  Troll: {
    applyModifiers: troll.trollModifiers,
    getRankAbilities: troll.troll,
  },
  Vampire: {
    applyModifiers: vampire.vampireModifiers,
    getRankAbilities: vampire.vampire,
  },
};

function collapseKey(value: string): string {
  return value.toLowerCase().replace(/[\s_-]+/g, '');
}

let keyByLower: Map<string, ClassArchetype> | null = null;
let keyByDisplayName: Map<string, ClassArchetype> | null = null;

function ensureArchetypeLookupMaps(): void {
  if (keyByLower && keyByDisplayName) {
    return;
  }

  keyByLower = new Map();
  keyByDisplayName = new Map();

  for (const key of Object.keys(ARCHETYPE_REGISTRY) as Array<Exclude<ClassArchetype, 'Blank'>>) {
    keyByLower.set(key.toLowerCase(), key);
    const displayCollapsed = collapseKey(getArchetypeName(key));
    if (displayCollapsed !== 'divinemagic' && displayCollapsed !== 'arcanemagic') {
      keyByDisplayName.set(displayCollapsed, key);
    }
  }
}

export function resolveArchetypeKey(raw: string, baseClass?: RiseBaseClass): ClassArchetype | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  const lower = trimmed.toLowerCase();
  if (lower === 'blank') {
    return 'Blank';
  }

  const collapsed = collapseKey(trimmed);
  if (collapsed === 'divinemagic') {
    if (baseClass === 'cleric') {
      return 'ClericDivineMagic';
    }
    if (baseClass === 'paladin') {
      return 'PaladinDivineMagic';
    }
    return null;
  }
  if (collapsed === 'arcanemagic') {
    if (baseClass === 'sorcerer') {
      return 'SorcererArcaneMagic';
    }
    if (baseClass === 'wizard') {
      return 'WizardArcaneMagic';
    }
    return null;
  }

  ensureArchetypeLookupMaps();
  return keyByLower!.get(lower) ?? keyByDisplayName!.get(collapsed) ?? null;
}

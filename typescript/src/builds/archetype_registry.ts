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
  getRankAbilities: () => RankAbility[];
}

export const ARCHETYPE_REGISTRY: Record<
  Exclude<ClassArchetype, 'Blank'>,
  ArchetypeRegistryEntry
> = {
  // Barbarian
  BattleforgedResilience: {
    getRankAbilities: barbarian.battleforgedResilience,
  },
  Battlerager: {
    getRankAbilities: barbarian.battlerager,
  },
  OutlandSavage: {
    getRankAbilities: barbarian.outlandSavage,
  },
  PrimalWarrior: {
    getRankAbilities: barbarian.primalWarrior,
  },
  Totemist: {
    getRankAbilities: barbarian.totemist,
  },

  // Cleric
  ClericDivineMagic: {
    getRankAbilities: cleric.divineMagic,
  },
  DivineSpellMastery: {
    getRankAbilities: cleric.divineSpellMastery,
  },
  DomainInfluence: {
    getRankAbilities: cleric.domainInfluence,
  },
  Healer: {
    getRankAbilities: cleric.healer,
  },
  Preacher: {
    getRankAbilities: cleric.preacher,
  },

  // Druid
  Elementalist: {
    getRankAbilities: druid.elementalist,
  },
  NatureMagic: {
    getRankAbilities: druid.natureMagic,
  },
  NatureSpellMastery: {
    getRankAbilities: druid.natureSpellMastery,
  },
  Oakheart: {
    getRankAbilities: druid.oakheart,
  },
  Shifter: {
    getRankAbilities: druid.shifter,
  },

  // Fighter
  CombatDiscipline: {
    getRankAbilities: fighter.combatDiscipline,
  },
  EquipmentTraining: {
    getRankAbilities: fighter.equipmentTraining,
  },
  MartialMastery: {
    getRankAbilities: fighter.martialMastery,
  },
  Sentinel: {
    getRankAbilities: fighter.sentinel,
  },
  Tactician: {
    getRankAbilities: fighter.tactician,
  },

  // Monk
  Airdancer: {
    getRankAbilities: monk.airdancer,
  },
  EsotericWarrior: {
    getRankAbilities: monk.esotericWarrior,
  },
  Ki: {
    getRankAbilities: monk.ki,
  },
  PerfectedForm: {
    getRankAbilities: monk.perfectedForm,
  },
  TranscendentSage: {
    getRankAbilities: monk.transcendentSage,
  },

  // Paladin
  DevotedParagon: {
    getRankAbilities: paladin.devotedParagon,
  },
  PaladinDivineMagic: {
    getRankAbilities: paladin.divineMagic,
  },
  DivineSpellExpertise: {
    getRankAbilities: paladin.divineSpellExpertise,
  },
  StalwartGuardian: {
    getRankAbilities: paladin.stalwartGuardian,
  },
  ZealousWarrior: {
    getRankAbilities: paladin.zealousWarrior,
  },

  // Ranger
  Beastmaster: {
    getRankAbilities: ranger.beastmaster,
  },
  BoundaryWarden: {
    getRankAbilities: ranger.boundaryWarden,
  },
  Huntmaster: {
    getRankAbilities: ranger.huntmaster,
  },
  Scout: {
    getRankAbilities: ranger.scout,
  },
  WildernessWarrior: {
    getRankAbilities: ranger.wildernessWarrior,
  },

  // Rogue
  Assassin: {
    getRankAbilities: rogue.assassin,
  },
  Bard: {
    getRankAbilities: rogue.bard,
  },
  CombatTrickster: {
    getRankAbilities: rogue.combatTrickster,
  },
  JackOfAllTrades: {
    getRankAbilities: rogue.jackOfAllTrades,
  },
  SuaveScoundrel: {
    getRankAbilities: rogue.suaveScoundrel,
  },

  // Sorcerer
  SorcererArcaneMagic: {
    getRankAbilities: sorcerer.arcaneMagic,
  },
  ArcaneSpellIntuition: {
    getRankAbilities: sorcerer.arcaneSpellIntuition,
  },
  DraconicMagic: {
    getRankAbilities: sorcerer.draconicMagic,
  },
  InnateArcanist: {
    getRankAbilities: sorcerer.innateArcanist,
  },
  WildMagic: {
    getRankAbilities: sorcerer.wildMagic,
  },

  // Votive
  CovenantKeeper: {
    getRankAbilities: votive.covenantKeeper,
  },
  PactMagic: {
    getRankAbilities: votive.pactMagic,
  },
  PactSpellMastery: {
    getRankAbilities: votive.pactSpellMastery,
  },
  PactboundWarrior: {
    getRankAbilities: votive.pactboundWarrior,
  },
  Soulforged: {
    getRankAbilities: votive.soulforged,
  },

  // Wizard
  Alchemist: {
    getRankAbilities: wizard.alchemist,
  },
  WizardArcaneMagic: {
    getRankAbilities: wizard.arcaneMagic,
  },
  ArcaneSpellMastery: {
    getRankAbilities: wizard.arcaneSpellMastery,
  },
  ArcaneScholar: {
    getRankAbilities: wizard.arcaneScholar,
  },
  SchoolSpecialist: {
    getRankAbilities: wizard.schoolSpecialist,
  },

  // Uncommon species
  Automaton: {
    getRankAbilities: automaton.automaton,
  },
  Dragon: {
    getRankAbilities: dragon.dragon,
  },
  Dryad: {
    getRankAbilities: dryad.dryad,
  },
  Harpy: {
    getRankAbilities: harpy.harpy,
  },
  Incarnation: {
    getRankAbilities: incarnation.incarnation,
  },
  Naiad: {
    getRankAbilities: naiad.naiad,
  },
  Oozeborn: {
    getRankAbilities: oozeborn.oozeborn,
  },
  Treant: {
    getRankAbilities: treant.treant,
  },
  Troll: {
    getRankAbilities: troll.troll,
  },
  Vampire: {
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

import { allCombatStyles } from '@src/abilities/combat_styles';
import { allMysticSpheres } from '@src/abilities/mystic_spheres';

export interface AbilityIndexEntry {
  readonly name: string;
  readonly rank: number; // 0 for cantrips
  readonly sourceName?: string; // Combat style or mystic sphere name
}

let maneuverIndex: Map<string, AbilityIndexEntry> | null = null;
let spellIndex: Map<string, AbilityIndexEntry> | null = null;

function ensureManeuverIndex(): Map<string, AbilityIndexEntry> {
  if (!maneuverIndex) {
    maneuverIndex = new Map();
    for (const combatStyle of allCombatStyles) {
      for (const maneuver of combatStyle.maneuvers) {
        const key = maneuver.name.trim().toLowerCase();
        if (!maneuverIndex.has(key)) {
          maneuverIndex.set(key, {
            name: maneuver.name,
            rank: maneuver.rank,
            sourceName: combatStyle.name,
          });
        }
      }
    }
  }
  return maneuverIndex;
}

function ensureSpellIndex(): Map<string, AbilityIndexEntry> {
  if (!spellIndex) {
    spellIndex = new Map();
    for (const mysticSphere of allMysticSpheres) {
      for (const spell of mysticSphere.spells) {
        const key = spell.name.trim().toLowerCase();
        if (!spellIndex.has(key)) {
          spellIndex.set(key, {
            name: spell.name,
            rank: spell.rank,
            sourceName: mysticSphere.name,
          });
        }
      }
      if (mysticSphere.cantrips) {
        for (const cantrip of mysticSphere.cantrips) {
          const key = cantrip.name.trim().toLowerCase();
          if (!spellIndex.has(key)) {
            spellIndex.set(key, {
              name: cantrip.name,
              rank: 0,
              sourceName: mysticSphere.name,
            });
          }
        }
      }
    }
  }
  return spellIndex;
}

export function lookupManeuver(name: string): AbilityIndexEntry | null {
  return ensureManeuverIndex().get(name.trim().toLowerCase()) ?? null;
}

export function lookupSpell(name: string): AbilityIndexEntry | null {
  return ensureSpellIndex().get(name.trim().toLowerCase()) ?? null;
}

export function lookupManeuverCanonicalName(name: string): string | null {
  return lookupManeuver(name)?.name ?? null;
}

export function lookupSpellCanonicalName(name: string): string | null {
  return lookupSpell(name)?.name ?? null;
}

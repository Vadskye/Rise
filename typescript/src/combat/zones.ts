import type { ActiveZone, CombatantSnapshot, FightState } from '@src/combat/combat_types';

export type ZoneSpec = Omit<ActiveZone, 'zoneId' | 'sourceId' | 'teamName'>;

export interface BarrierAbsorptionResult {
  remainingDamage: number;
  absorbedTotal: number;
  destroyedZoneIds: string[];
}

export interface ZoneTickResult {
  activeZones: ActiveZone[];
  expiredZones: ActiveZone[];
}

/**
 * Spawns a new active zone owned by `source`, assigning a unique `zoneId` from
 * `state.nextZoneId++`, appending it to `state.zones`, and returning it.
 */
export function spawnZone(
  state: FightState,
  source: CombatantSnapshot,
  spec: ZoneSpec,
): ActiveZone {
  const zone: ActiveZone = {
    ...spec,
    zoneId: `zone_${state.nextZoneId++}`,
    sourceId: source.id,
    teamName: source.teamName,
  };
  state.zones.push(zone);
  return zone;
}

/**
 * Resolves living combatant IDs currently targeted by `zone` based on its `targetScope`.
 * Always skips defeated combatants.
 */
export function resolveZoneTargets(state: FightState, zone: ActiveZone): string[] {
  const targets: string[] = [];
  const sourceRuntime = state.combatants[zone.sourceId];

  for (const [id, snapshot] of Object.entries(state.snapshots)) {
    const runtime = state.combatants[id];
    if (!runtime || runtime.defeated) {
      continue;
    }

    switch (zone.targetScope) {
      case 'all_enemies':
        if (snapshot.teamName !== zone.teamName) {
          targets.push(id);
        }
        break;
      case 'all_allies':
        if (snapshot.teamName === zone.teamName) {
          targets.push(id);
        }
        break;
      case 'engaged_enemies':
        if (
          snapshot.teamName !== zone.teamName &&
          (sourceRuntime?.engagedWithIds.includes(id) ||
            runtime.engagedWithIds.includes(zone.sourceId))
        ) {
          targets.push(id);
        }
        break;
      case 'range_band': {
        if (zone.rangeBand === undefined || runtime.rangeBand !== zone.rangeBand) {
          break;
        }
        const teamMatches =
          zone.kind === 'hazard'
            ? snapshot.teamName !== zone.teamName
            : snapshot.teamName === zone.teamName;
        if (teamMatches) {
          targets.push(id);
        }
        break;
      }
      default:
        break;
    }
  }

  return targets;
}

/**
 * Absorbs incoming attack damage against `defenderTeamName` using any active `'barrier'`
 * zones belonging to that team with `hp > 0`. Barriers that drop to `0` HP are removed
 * and excess damage overflows to the next barrier or the target.
 */
export function absorbDamageWithBarriers(
  state: FightState,
  defenderTeamName: string,
  damage: number,
): BarrierAbsorptionResult {
  if (damage <= 0) {
    return {
      remainingDamage: Math.max(0, damage),
      absorbedTotal: 0,
      destroyedZoneIds: [],
    };
  }

  let remainingDamage = damage;
  let absorbedTotal = 0;
  const destroyedZoneIds: string[] = [];
  const destroyedSet = new Set<string>();

  for (const zone of state.zones) {
    if (remainingDamage <= 0) {
      break;
    }
    if (
      zone.kind !== 'barrier' ||
      zone.teamName !== defenderTeamName ||
      zone.hp === undefined ||
      zone.hp <= 0
    ) {
      continue;
    }

    const absorbed = Math.min(zone.hp, remainingDamage);
    zone.hp -= absorbed;
    remainingDamage -= absorbed;
    absorbedTotal += absorbed;

    if (zone.hp <= 0) {
      destroyedZoneIds.push(zone.zoneId);
      destroyedSet.add(zone.zoneId);
    }
  }

  if (destroyedSet.size > 0) {
    state.zones = state.zones.filter((zone) => !destroyedSet.has(zone.zoneId));
  }

  return {
    remainingDamage,
    absorbedTotal,
    destroyedZoneIds,
  };
}

/**
 * Decrements `durationRemaining` (when defined) for zones owned by `activeCombatantId`,
 * removes expired zones (`durationRemaining <= 0`), and returns both remaining active
 * zones and expired zones owned by that combatant.
 */
export function tickZones(state: FightState, activeCombatantId: string): ZoneTickResult {
  const activeZones: ActiveZone[] = [];
  const expiredZones: ActiveZone[] = [];
  const survivingZones: ActiveZone[] = [];

  for (const zone of state.zones) {
    if (zone.sourceId !== activeCombatantId) {
      survivingZones.push(zone);
      continue;
    }

    if (zone.durationRemaining !== undefined) {
      zone.durationRemaining -= 1;
      if (zone.durationRemaining <= 0) {
        expiredZones.push(zone);
        continue;
      }
    }

    activeZones.push(zone);
    survivingZones.push(zone);
  }

  state.zones = survivingZones;
  return { activeZones, expiredZones };
}

/**
 * Removes only sustained or attuned zones owned by `sourceId`.
 * Fixed-duration/independent zones persist after the source is defeated.
 */
export function clearSourceZones(state: FightState, sourceId: string): ActiveZone[] {
  const removed: ActiveZone[] = [];
  const surviving: ActiveZone[] = [];

  for (const zone of state.zones) {
    if (zone.sourceId === sourceId && zone.sustainedOrAttuned === true) {
      removed.push(zone);
    } else {
      surviving.push(zone);
    }
  }

  state.zones = surviving;
  return removed;
}

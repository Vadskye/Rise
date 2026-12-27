import type { Creature } from '@src/character_sheet/creature';
import type { BuildDiagnostic, ParityDiffEntry, SheetSnapshot } from './build_spec_types';

type DerivedStatKey = keyof SheetSnapshot['derivedStats'];

const DERIVED_STAT_READERS: Record<DerivedStatKey, (creature: Creature) => number> = {
  hit_points_max: (c) => c.hit_points,
  injury_point: (c) => c.injury_point,
  maximum_stamina: (c) => c.maximum_stamina,
  attunement_points: (c) => c.attunement_points,
  armor_defense: (c) => c.armor_defense,
  brawn: (c) => c.brawn,
  fortitude: (c) => c.fortitude,
  reflex: (c) => c.reflex,
  mental: (c) => c.mental,
  accuracy: (c) => c.accuracy,
  brawling_accuracy: (c) => c.brawling_accuracy,
  accuracy_with_strikes: (c) => c.accuracy_with_strikes,
  mundane_power: (c) => c.mundane_power,
  magical_power: (c) => c.magical_power,
  speed: (c) => c.speed,
  vital_rolls: (c) => c.vital_rolls,
  weapon_dice_increment: (c) => c.weapon_dice_increment,
  durability: (c) => c.durability,
};

/**
 * Compares a compiled Creature's derived stats against an optional Roll20 SheetSnapshot.
 * Strictly ignores `sheetSnapshot.modifiers` — never reads or sums raw modifier rows.
 */
export function diffSheetSnapshot(
  creature: Creature,
  sheetSnapshot?: SheetSnapshot,
): { parityDiffs: ParityDiffEntry[]; diagnostics: BuildDiagnostic[] } {
  const parityDiffs: ParityDiffEntry[] = [];
  const diagnostics: BuildDiagnostic[] = [];

  if (!sheetSnapshot?.derivedStats) {
    return { parityDiffs, diagnostics };
  }

  for (const key of Object.keys(DERIVED_STAT_READERS) as DerivedStatKey[]) {
    const snapshotValue = sheetSnapshot.derivedStats[key];
    if (snapshotValue === undefined) {
      continue;
    }

    const compiledValue = DERIVED_STAT_READERS[key](creature);
    const delta = compiledValue - snapshotValue;

    if (delta !== 0) {
      parityDiffs.push({
        stat: key,
        compiled: compiledValue,
        snapshot: snapshotValue,
        delta,
      });
      diagnostics.push({
        severity: 'warning',
        code: 'PARITY_MISMATCH',
        path: `sheetSnapshot.derivedStats.${key}`,
        message: `Parity mismatch for ${key}: compiled=${compiledValue}, snapshot=${snapshotValue} (delta=${delta > 0 ? `+${delta}` : delta}).`,
      });
    }
  }

  return { parityDiffs, diagnostics };
}

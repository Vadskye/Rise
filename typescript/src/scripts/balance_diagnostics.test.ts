import { describe, expect, it } from 'vitest';
import { emptyDprAttribution, CombatScenario } from '@src/combat/combat_scenario';
import type { CombatantSnapshot, DprAttribution } from '@src/combat/combat_types';
import {
  BalanceCellResult,
  buildMarkdownSummary,
  classifyOutliers,
  loadOutlierBuildFiles,
  runBalanceMatrix,
  withUniqueMemberIds,
} from './balance_diagnostics';

function makeCell(overrides: Partial<BalanceCellResult>): BalanceCellResult {
  return {
    buildId: 'test_build',
    buildName: 'Test Build',
    kind: 'stock_solo',
    baseClass: 'fighter',
    level: 11,
    encounter: 'solo_elite',
    enemyLabel: '1x Test Elite',
    iterations: 10,
    seed: 1,
    winRate: 50,
    drawRate: 0,
    avgHpPercentRemaining: 25,
    avgVitalWounds: 0,
    turns: {
      average: 10,
      min: 8,
      median: 10,
      p90: 12,
      max: 14,
    },
    dpr: {
      ...emptyDprAttribution(),
      baseDamage: 10,
      totalDamage: 10,
    },
    topAbilities: [],
    flags: [],
    ...overrides,
  };
}

function makeSnapshotStub(id: string, teamName: string): CombatantSnapshot {
  return {
    id,
    name: id,
    teamName,
    isMonster: false,
    elite: false,
    level: 11,
    rank: 4,
    size: 'medium',
    dexterity: 2,
    hasShield: false,
    maxHp: 50,
    injuryPoint: 25,
    maxStamina: 6,
    maxAttunementPoints: 2,
    baseAccuracy: 5,
    brawlingAccuracy: 5,
    strikeAccuracyBonus: 0,
    mundanePower: 2,
    magicalPower: 2,
    defenses: { armor_defense: 15, brawn: 15, fortitude: 15, reflex: 15, mental: 15 },
    weaponDiceIncrement: 0,
    vitalRollsBonus: 0,
    speed: 30,
    tagDefenses: {
      immune: new Set(),
      resistant: new Set(),
      vulnerable: new Set(),
    },
    weapons: [],
    actions: [],
    hooks: [],
    targetPreference: 'Random',
    simHints: {},
  };
}

function sumAdditiveDpr(dpr: DprAttribution): number {
  return (
    dpr.baseDamage +
    dpr.power +
    dpr.extraDice +
    dpr.extraFlat +
    dpr.damagePenalties +
    dpr.critBonus +
    dpr.featBonus +
    dpr.archetypeBonus +
    dpr.materialBonus +
    dpr.augmentBonus +
    dpr.buffDebuffDelta +
    dpr.halfOnMiss +
    dpr.dotDamage +
    dpr.zoneDamage +
    dpr.delayedDamage
  );
}

describe('classifyOutliers', () => {
  it('applies exact DPR ratio boundaries (1.49 none, 1.50 high_dpr, 2.00 severe_dpr only)', () => {
    const baseline = makeCell({
      buildId: 'stock_fighter_11',
      buildName: 'Fighter 11',
      kind: 'stock_solo',
      baseClass: 'fighter',
      dpr: { ...emptyDprAttribution(), baseDamage: 100, totalDamage: 100 },
      turns: { average: 10, min: 10, median: 10, p90: 10, max: 10 },
    });

    const cells: BalanceCellResult[] = [
      baseline,
      makeCell({
        buildId: 'ratio_149',
        kind: 'outlier_solo',
        dpr: { ...emptyDprAttribution(), baseDamage: 149, totalDamage: 149 },
      }),
      makeCell({
        buildId: 'ratio_150',
        kind: 'outlier_solo',
        dpr: { ...emptyDprAttribution(), baseDamage: 150, totalDamage: 150 },
      }),
      makeCell({
        buildId: 'ratio_200',
        kind: 'outlier_solo',
        dpr: { ...emptyDprAttribution(), baseDamage: 200, totalDamage: 200 },
      }),
    ];

    const classified = classifyOutliers(cells);
    const byId = new Map(classified.map((c) => [c.buildId, c]));

    expect(byId.get('ratio_149')?.dprRatioVsBaseline).toBeCloseTo(1.49, 6);
    expect(byId.get('ratio_149')?.flags).toEqual([]);

    expect(byId.get('ratio_150')?.dprRatioVsBaseline).toBeCloseTo(1.5, 6);
    expect(byId.get('ratio_150')?.flags.map((f) => f.kind)).toEqual(['high_dpr']);

    expect(byId.get('ratio_200')?.dprRatioVsBaseline).toBeCloseTo(2.0, 6);
    expect(byId.get('ratio_200')?.flags.map((f) => f.kind)).toEqual(['severe_dpr']);
  });

  it('applies exact TTK ratio boundaries (0.67 fast_kill, 0.68 none)', () => {
    const baseline = makeCell({
      buildId: 'stock_rogue_11',
      buildName: 'Rogue 11',
      kind: 'stock_solo',
      baseClass: 'rogue',
      dpr: { ...emptyDprAttribution(), baseDamage: 10, totalDamage: 10 },
      turns: { average: 100, min: 100, median: 100, p90: 100, max: 100 },
    });

    const cells: BalanceCellResult[] = [
      baseline,
      makeCell({
        buildId: 'ttk_067',
        kind: 'outlier_solo',
        baseClass: 'rogue',
        turns: { average: 67, min: 67, median: 67, p90: 67, max: 67 },
      }),
      makeCell({
        buildId: 'ttk_068',
        kind: 'outlier_solo',
        baseClass: 'rogue',
        turns: { average: 68, min: 68, median: 68, p90: 68, max: 68 },
      }),
    ];

    const classified = classifyOutliers(cells);
    const byId = new Map(classified.map((c) => [c.buildId, c]));

    expect(byId.get('ttk_067')?.ttkRatioVsBaseline).toBeCloseTo(0.67, 6);
    expect(byId.get('ttk_067')?.flags.map((f) => f.kind)).toEqual(['fast_kill']);

    expect(byId.get('ttk_068')?.ttkRatioVsBaseline).toBeCloseTo(0.68, 6);
    expect(byId.get('ttk_068')?.flags).toEqual([]);
  });

  it('skips ratio flags cleanly when baseline DPR or turns are zero', () => {
    const zeroBaseline = makeCell({
      buildId: 'stock_cleric_11',
      kind: 'stock_solo',
      baseClass: 'cleric',
      dpr: emptyDprAttribution(),
      turns: { average: 0, min: 0, median: 0, p90: 0, max: 0 },
    });

    const outlier = makeCell({
      buildId: 'outlier_cleric',
      kind: 'outlier_solo',
      baseClass: 'cleric',
      dpr: { ...emptyDprAttribution(), baseDamage: 50, totalDamage: 50 },
      turns: { average: 3, min: 3, median: 3, p90: 3, max: 3 },
    });

    const [, classifiedOutlier] = classifyOutliers([zeroBaseline, outlier]);
    expect(classifiedOutlier.dprRatioVsBaseline).toBeUndefined();
    expect(classifiedOutlier.ttkRatioVsBaseline).toBeUndefined();
    expect(classifiedOutlier.flags).toEqual([]);
  });
});

describe('withUniqueMemberIds', () => {
  it('rewrites evil_twins IDs without collisions', () => {
    const party = [makeSnapshotStub('cleric_11', 'Party'), makeSnapshotStub('fighter_11', 'Party')];
    const twins = withUniqueMemberIds(party, '_twin', 'Enemies');

    expect(twins.map((s) => s.id)).toEqual(['cleric_11_twin', 'fighter_11_twin']);
    expect(twins.every((s) => s.teamName === 'Enemies')).toBe(true);

    const scenario = CombatScenario.fromSnapshots([
      { name: 'Party', members: party },
      { name: 'Enemies', members: twins },
    ]);
    expect(scenario).toBeDefined();
  });

  it('rewrites 4x non_elite_swarm IDs as _0.._3 without collisions', () => {
    const base = makeSnapshotStub('goblin', 'Enemies');
    const swarm = withUniqueMemberIds([base, base, base, base], '_', 'Enemies');

    expect(swarm.map((s) => s.id)).toEqual(['goblin_0', 'goblin_1', 'goblin_2', 'goblin_3']);
    expect(new Set(swarm.map((s) => s.id)).size).toBe(4);
  });
});

describe('loadOutlierBuildFiles', () => {
  it('loads all 7 level-11 outlier builds (4 top-level + 3 nested)', () => {
    const files = loadOutlierBuildFiles();
    expect(files).toHaveLength(7);
    expect(files.every((f) => f.spec.identity.level === 11)).toBe(true);
  });
});

describe('runBalanceMatrix', () => {
  it('rejects non-positive iterations', () => {
    expect(() => runBalanceMatrix({ seed: 1, iterations: 0, levels: [11] })).toThrow(
      /iterations/i,
    );
  });

  it('is deterministically repeatable and preserves additive DprAttribution invariant', () => {
    const first = runBalanceMatrix({ seed: 42, iterations: 2, levels: [11] });
    const second = runBalanceMatrix({ seed: 42, iterations: 2, levels: [11] });

    // At minimum, evil_twins always runs for 1 stock_party + 5 stock_solo + 7 outlier_solo = 13 cells
    // (monster cells may be skipped with warnings when Grimoire lacks a monster at level 11).
    expect(first.cells.length).toBeGreaterThanOrEqual(13);
    expect(second.cells.length).toBe(first.cells.length);
    const evilTwinCells = first.cells.filter((c) => c.encounter === 'evil_twins');
    expect(evilTwinCells).toHaveLength(13);

    for (let i = 0; i < first.cells.length; i++) {
      const a = first.cells[i];
      const b = second.cells[i];
      expect(a.buildId).toBe(b.buildId);
      expect(a.encounter).toBe(b.encounter);
      expect(a.winRate).toBe(b.winRate);
      expect(a.turns.average).toBe(b.turns.average);
      expect(a.dpr.totalDamage).toBe(b.dpr.totalDamage);
      expect(a.dpr.totalDamage).toBeCloseTo(sumAdditiveDpr(a.dpr), 6);
    }

    const md = buildMarkdownSummary(first);
    expect(md).toContain('# Balance Diagnostics Matrix');
    expect(md).toContain('Standard Party 11');
  }, 15_000);
});

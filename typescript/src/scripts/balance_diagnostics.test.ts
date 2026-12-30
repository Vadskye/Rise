import { describe, expect, it } from 'vitest';
import { emptyDprAttribution, CombatScenario } from '@src/combat/combat_scenario';
import type { CombatantSnapshot, DprAttribution } from '@src/combat/combat_types';
import {
  BalanceCellResult,
  buildMarkdownSummary,
  classifyOutliers,
  parseMonsterRoles,
  runBalanceMatrix,
  withUniqueMemberIds,
} from './balance_diagnostics';

function makeCell(overrides: Partial<BalanceCellResult>): BalanceCellResult {
  return {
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
      buildName: 'Fighter 11',
      kind: 'stock_solo',
      baseClass: 'fighter',
      dpr: { ...emptyDprAttribution(), baseDamage: 100, totalDamage: 100 },
      turns: { average: 10, min: 10, median: 10, p90: 10, max: 10 },
    });

    const cells: BalanceCellResult[] = [
      baseline,
      makeCell({
        buildName: 'ratio_149',
        kind: 'outlier_solo',
        dpr: { ...emptyDprAttribution(), baseDamage: 149, totalDamage: 149 },
      }),
      makeCell({
        buildName: 'ratio_150',
        kind: 'outlier_solo',
        dpr: { ...emptyDprAttribution(), baseDamage: 150, totalDamage: 150 },
      }),
      makeCell({
        buildName: 'ratio_200',
        kind: 'outlier_solo',
        dpr: { ...emptyDprAttribution(), baseDamage: 200, totalDamage: 200 },
      }),
    ];

    const classified = classifyOutliers(cells);
    const byName = new Map(classified.map((c) => [c.buildName, c]));

    expect(byName.get('ratio_149')?.dprRatioVsBaseline).toBeCloseTo(1.49, 6);
    expect(byName.get('ratio_149')?.flags).toEqual([]);

    expect(byName.get('ratio_150')?.dprRatioVsBaseline).toBeCloseTo(1.5, 6);
    expect(byName.get('ratio_150')?.flags.map((f) => f.kind)).toEqual(['high_dpr']);

    expect(byName.get('ratio_200')?.dprRatioVsBaseline).toBeCloseTo(2.0, 6);
    expect(byName.get('ratio_200')?.flags.map((f) => f.kind)).toEqual(['severe_dpr']);
  });

  it('applies exact TTK ratio boundaries (0.67 fast_kill, 0.68 none)', () => {
    const baseline = makeCell({
      buildName: 'Rogue 11',
      kind: 'stock_solo',
      baseClass: 'rogue',
      dpr: { ...emptyDprAttribution(), baseDamage: 10, totalDamage: 10 },
      turns: { average: 100, min: 100, median: 100, p90: 100, max: 100 },
    });

    const cells: BalanceCellResult[] = [
      baseline,
      makeCell({
        buildName: 'ttk_067',
        kind: 'outlier_solo',
        baseClass: 'rogue',
        turns: { average: 67, min: 67, median: 67, p90: 67, max: 67 },
      }),
      makeCell({
        buildName: 'ttk_068',
        kind: 'outlier_solo',
        baseClass: 'rogue',
        turns: { average: 68, min: 68, median: 68, p90: 68, max: 68 },
      }),
    ];

    const classified = classifyOutliers(cells);
    const byName = new Map(classified.map((c) => [c.buildName, c]));

    expect(byName.get('ttk_067')?.ttkRatioVsBaseline).toBeCloseTo(0.67, 6);
    expect(byName.get('ttk_067')?.flags.map((f) => f.kind)).toEqual(['fast_kill']);

    expect(byName.get('ttk_068')?.ttkRatioVsBaseline).toBeCloseTo(0.68, 6);
    expect(byName.get('ttk_068')?.flags).toEqual([]);
  });

  it('skips ratio flags cleanly when baseline DPR or turns are zero', () => {
    const zeroBaseline = makeCell({
      kind: 'stock_solo',
      baseClass: 'cleric',
      dpr: emptyDprAttribution(),
      turns: { average: 0, min: 0, median: 0, p90: 0, max: 0 },
    });

    const outlier = makeCell({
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

  it('keeps monsterRole baselines isolated for the same baseClass, level, and encounter', () => {
    const bruteBaseline = makeCell({
      buildName: 'Fighter 11',
      kind: 'stock_solo',
      baseClass: 'fighter',
      monsterRole: 'brute',
      dpr: { ...emptyDprAttribution(), baseDamage: 100, totalDamage: 100 },
      turns: { average: 10, min: 10, median: 10, p90: 10, max: 10 },
    });
    const warriorBaseline = makeCell({
      buildName: 'Fighter 11',
      kind: 'stock_solo',
      baseClass: 'fighter',
      monsterRole: 'warrior',
      dpr: { ...emptyDprAttribution(), baseDamage: 50, totalDamage: 50 },
      turns: { average: 20, min: 20, median: 20, p90: 20, max: 20 },
    });
    const bruteOutlier = makeCell({
      buildName: 'Outlier Brute',
      kind: 'outlier_solo',
      baseClass: 'fighter',
      monsterRole: 'brute',
      dpr: { ...emptyDprAttribution(), baseDamage: 150, totalDamage: 150 },
      turns: { average: 10, min: 10, median: 10, p90: 10, max: 10 },
    });
    const warriorOutlier = makeCell({
      buildName: 'Outlier Warrior',
      kind: 'outlier_solo',
      baseClass: 'fighter',
      monsterRole: 'warrior',
      dpr: { ...emptyDprAttribution(), baseDamage: 100, totalDamage: 100 },
      turns: { average: 20, min: 20, median: 20, p90: 20, max: 20 },
    });

    const classified = classifyOutliers([
      bruteBaseline,
      warriorBaseline,
      bruteOutlier,
      warriorOutlier,
    ]);
    const byName = new Map(classified.map((c) => [c.buildName, c]));

    expect(byName.get('Outlier Brute')?.dprRatioVsBaseline).toBeCloseTo(1.5, 6);
    expect(byName.get('Outlier Brute')?.flags.map((f) => f.kind)).toEqual(['high_dpr']);
    expect(byName.get('Outlier Warrior')?.dprRatioVsBaseline).toBeCloseTo(2.0, 6);
    expect(byName.get('Outlier Warrior')?.flags.map((f) => f.kind)).toEqual(['severe_dpr']);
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

describe('parseMonsterRoles', () => {
  it('accepts all and valid single roles case-insensitively, rejecting invalid names', () => {
    expect(parseMonsterRoles('all')).toEqual([
      'brute',
      'leader',
      'skirmisher',
      'sniper',
      'warrior',
    ]);
    expect(parseMonsterRoles('  Brute ')).toEqual(['brute']);
    expect(() => parseMonsterRoles('boss')).toThrow(
      /all, brute, leader, skirmisher, sniper, warrior/i,
    );
  });
});

describe('runBalanceMatrix', () => {
  it('rejects non-positive iterations', () => {
    expect(() => runBalanceMatrix({ seed: 1, iterations: 0, levels: [11] })).toThrow(/iterations/i);
  });

  it('defaults monsterRoles to all 5 roles with zero warnings', () => {
    const report = runBalanceMatrix({
      seed: 7,
      iterations: 1,
      levels: [11],
    });
    expect(report.warnings).toEqual([]);
    expect(report.monsterRoles).toEqual(['brute', 'leader', 'skirmisher', 'sniper', 'warrior']);
    expect(report.cells.filter((c) => c.kind === 'stock_party')).toHaveLength(11);
  });

  it('is deterministically repeatable and preserves additive DprAttribution invariant', () => {
    const first = runBalanceMatrix({
      seed: 42,
      iterations: 2,
      levels: [11],
      buildGroups: ['stock', 'outliers'],
      monsterRoles: ['brute'],
    });
    const second = runBalanceMatrix({
      seed: 42,
      iterations: 2,
      levels: [11],
      buildGroups: ['stock', 'outliers'],
      monsterRoles: ['brute'],
    });

    // At minimum, evil_twins always runs for 1 stock_party + 5 stock_solo + 7 outlier_solo = 13 cells;
    // with monsterRoles: ['brute'], StockMonsters supplies both normal and elite level 11 monsters.
    expect(first.cells.length).toBeGreaterThanOrEqual(13);
    expect(second.cells.length).toBe(first.cells.length);
    const evilTwinCells = first.cells.filter((c) => c.encounter === 'evil_twins');
    expect(evilTwinCells).toHaveLength(13);

    for (let i = 0; i < first.cells.length; i++) {
      const a = first.cells[i];
      const b = second.cells[i];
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

describe('buildMarkdownSummary', () => {
  it('aligns table columns and pipe delimiters visually', () => {
    const md = buildMarkdownSummary({
      seed: 1,
      iterations: 200,
      useCompiler: true,
      thresholds: { highDprRatio: 1.5, severeDprRatio: 2.0, fastTtkRatio: 0.5 },
      durationMs: 1230,
      warnings: [],
      outliers: [],
      cells: [
        makeCell({
          buildName: 'Loonette',
          level: 10,
          encounter: 'evil_twins',
          enemyLabel: '1x Loonette',
          winRate: 46,
          turns: { average: 2.92, min: 1, median: 3, p90: 4, max: 5 },
          dpr: { ...emptyDprAttribution(), baseDamage: 20.95, totalDamage: 20.95 },
        }),
        makeCell({
          buildName: 'Stanky',
          level: 10,
          encounter: 'evil_twins',
          enemyLabel: '1x Stanky',
          winRate: 44.5,
          turns: { average: 57.16, min: 1, median: 50, p90: 70, max: 90 },
          dpr: { ...emptyDprAttribution(), baseDamage: 1.7, totalDamage: 1.7 },
        }),
      ],
    });

    const tableLines = md.split('\n').filter((line) => line.startsWith('|'));
    expect(tableLines).toHaveLength(4);
    const pipePositions = (line: string) =>
      [...line].flatMap((ch, idx) => (ch === '|' ? [idx] : []));
    const expectedPipes = pipePositions(tableLines[0]);
    for (const line of tableLines) {
      expect(pipePositions(line)).toEqual(expectedPipes);
    }
    expect(tableLines[0]).toBe(
      '| Build    | Kind       | Lvl | Encounter  | Enemy       |  Win% | Avg Turns |   DPR | DPR Ratio | TTK Ratio | Flags |',
    );
    expect(tableLines[1]).toBe(
      '| :------- | :--------- | --: | :--------- | :---------- | ----: | --------: | ----: | --------: | --------: | :---- |',
    );
    expect(tableLines[2]).toBe(
      '| Loonette | stock_solo |  10 | evil_twins | 1x Loonette | 46.0% |      2.92 | 20.95 |         - |         - | -     |',
    );
    expect(tableLines[3]).toBe(
      '| Stanky   | stock_solo |  10 | evil_twins | 1x Stanky   | 44.5% |     57.16 |  1.70 |         - |         - | -     |',
    );
  });
});

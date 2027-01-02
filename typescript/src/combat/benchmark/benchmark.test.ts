import { describe, expect, it } from 'vitest';
import { loadRawBuild } from '@src/builds/build_loader';
import { expandComponentCombinations } from '@src/builds/components/combinations';
import { generateStockBuildSpecs } from '@src/builds/creature_to_build_spec';
import { clearAllCharacterSheets } from '@src/character_sheet/current_character_sheet';
import { CombatScenario, emptyDprAttribution } from '@src/combat/combat_scenario';
import { createSeededRng } from '@src/combat/dice';
import type { CombatantSnapshot, DprAttribution } from '@src/combat/combat_types';
import { classifyOutliers, sortBenchmarkCells } from './analysis';
import { collectBenchmarkCellJobs, withUniqueMemberIds } from './encounters';
import { buildMarkdownSummary, formatBuildName } from './report';
import { runBenchmark } from './runner';
import { SQUAD_SIZE, type BenchmarkCellResult } from './types';

function makeCell(overrides: Partial<BenchmarkCellResult>): BenchmarkCellResult {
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

describe('formatBuildName', () => {
  it('uses weaponGroup with non-pipe separator when present', () => {
    expect(
      formatBuildName({
        baseClass: 'fighter',
        level: 5,
        weapons: ['handaxe', 'handaxe', 'greataxe'],
        weaponGroup: 'Axes',
      }),
    ).toBe('Fighter · wpn:Axes');
  });

  it('falls back to joined weapons when weaponGroup is omitted', () => {
    expect(
      formatBuildName({
        baseClass: 'fighter',
        level: 5,
        weapons: ['handaxe', 'greataxe'],
      }),
    ).toBe('Fighter · wpn:handaxe+greataxe');
  });

  it('renders wpn:none for an empty weapons array', () => {
    expect(
      formatBuildName({
        baseClass: 'fighter',
        level: 5,
        weapons: [],
      }),
    ).toBe('Fighter · wpn:none');
  });

  it('omits wpn: when weapons is undefined', () => {
    expect(
      formatBuildName({
        baseClass: 'fighter',
        level: 5,
      }),
    ).toBe('Fighter');
  });

  it('formats all component parts with middle-dot separator', () => {
    expect(
      formatBuildName({
        baseClass: 'druid',
        level: 11,
        focusAttributes: ['intelligence', 'willpower'],
        archetypes: ['Elementalist', 'Shifter'],
        bodyArmor: 'light',
        shield: 'none',
        weapons: ['quarterstaff'],
        abilities: 'Pyromancy',
      }),
    ).toBe(
      'Druid · Int/Wil · Elementalist+Shifter · armor:light · shield:none · wpn:quarterstaff · ab:Pyromancy',
    );
  });

  it('renders feat:none for an empty feats array', () => {
    expect(
      formatBuildName({
        baseClass: 'fighter',
        level: 5,
        feats: [],
      }),
    ).toBe('Fighter · feat:none');
  });

  it('renders feat sub-choice when present', () => {
    expect(
      formatBuildName({
        baseClass: 'fighter',
        level: 5,
        feats: [{ name: 'Weapon Focus', subChoice: 'greataxe' }],
      }),
    ).toBe('Fighter · feat:Weapon Focus(greataxe)');
  });

  it('prefixes archetype token with iso: when isolateArchetypes is true', () => {
    expect(
      formatBuildName({
        baseClass: 'fighter',
        level: 5,
        archetypes: ['BattleforgedResilience'],
        isolateArchetypes: true,
      }),
    ).toBe('Fighter · iso:BattleforgedResilience');
  });
});

describe('classifyOutliers', () => {
  it('applies exact DPR ratio boundaries (1.49 none, 1.50 high_dpr, 2.00 severe_dpr only)', () => {
    const baseline = makeCell({
      buildName: 'Fighter 11',
      kind: 'stock_solo',
      baseClass: 'fighter',
      dpr: { ...emptyDprAttribution(), baseDamage: 100, totalDamage: 100 },
      turns: { average: 10, min: 10, median: 10, p90: 10, max: 10 },
    });

    const cells: BenchmarkCellResult[] = [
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

    const cells: BenchmarkCellResult[] = [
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
  it('rewrites average_stock IDs without collisions', () => {
    const party = [makeSnapshotStub('cleric_11', 'Party'), makeSnapshotStub('fighter_11', 'Party')];
    const opponents = withUniqueMemberIds(party, '_avg_', 'Enemies');

    expect(opponents.map((s) => s.id)).toEqual(['cleric_11_avg_0', 'fighter_11_avg_1']);
    expect(opponents.every((s) => s.teamName === 'Enemies')).toBe(true);

    const scenario = CombatScenario.fromSnapshots([
      { name: 'Party', members: party },
      { name: 'Enemies', members: opponents },
    ]);
    expect(scenario).toBeDefined();
  });

  it('rewrites 4x non_elite_squad IDs as _0.._3 without collisions', () => {
    const base = makeSnapshotStub('goblin', 'Enemies');
    const squad = withUniqueMemberIds([base, base, base, base], '_', 'Enemies');

    expect(squad.map((s) => s.id)).toEqual(['goblin_0', 'goblin_1', 'goblin_2', 'goblin_3']);
    expect(new Set(squad.map((s) => s.id)).size).toBe(4);
  });
});

describe('randomizeTeamSizes', () => {
  it('validates min/max bounds and deterministically varies team sizes across fights', () => {
    const party = [0, 1, 2, 3].map((i) => makeSnapshotStub(`p_${i}`, 'Party'));
    const enemies = [0, 1, 2, 3].map((i) => makeSnapshotStub(`e_${i}`, 'Enemies'));
    const scenario = CombatScenario.fromSnapshots([
      { name: 'Party', members: party },
      { name: 'Enemies', members: enemies },
    ]);

    expect(() => scenario.simulate(1, { seed: 1, randomizeTeamSizes: { min: 0, max: 4 } })).toThrow(
      /Invalid randomizeTeamSizes range/,
    );
    expect(() => scenario.simulate(1, { seed: 1, randomizeTeamSizes: { min: 3, max: 2 } })).toThrow(
      /Invalid randomizeTeamSizes range/,
    );

    const fixed = scenario.simulate(20, { seed: 123, randomizeTeamSizes: { min: 4, max: 4 } });
    const baseline = scenario.simulate(20, { seed: 123 });
    expect(fixed.averageTurns).toBe(baseline.averageTurns);

    const variedA = scenario.simulate(20, { seed: 123, randomizeTeamSizes: { min: 1, max: 4 } });
    const variedB = scenario.simulate(20, { seed: 123, randomizeTeamSizes: { min: 1, max: 4 } });
    expect(variedA.winRates).toEqual(variedB.winRates);
    expect(variedA.averageDprByTeam).toEqual(variedB.averageDprByTeam);
    expect(variedA.averageHpPercentRemaining.Party).toBeGreaterThanOrEqual(0);
    expect(variedA.averageHpPercentRemaining.Enemies).toBeGreaterThanOrEqual(0);
  });
});

describe('runBenchmark', () => {
  it('rejects non-positive iterations', () => {
    expect(() => runBenchmark({ seed: 1, iterations: 0, levels: [11] })).toThrow(/iterations/i);
  });

  it('defaults to average_stock, std_monsters, and single elite leader with zero warnings', () => {
    const report = runBenchmark({
      seed: 7,
      iterations: 1,
      levels: [11],
    });
    expect(report.warnings).toEqual([]);
    expect(report.monsterRoles).toBeUndefined();
    const partyCells = report.cells.filter((c) => c.kind === 'stock_party');
    expect(partyCells).toHaveLength(3);
    expect(partyCells.map((c) => c.encounter)).toEqual([
      'average_stock',
      'std_monsters',
      'solo_elite',
    ]);
    expect(partyCells[0].enemyLabel).toMatch(/^Average Stock \(L11\): /);
    expect(partyCells[1].enemyLabel).toBe('Monster Party (L11)');
    expect(partyCells[2].monsterRole).toBe('leader');
    expect(partyCells[2].enemyLabel).toBe('1x Stock Elite Leader 11');

    const md = buildMarkdownSummary(report);
    expect(md).toContain('standard party (brute, leader, warrior, sniper) + elite leader');
  });

  it('runs all 5 roles individually (11 cells per level) when monsterRoles is all', () => {
    const report = runBenchmark({
      seed: 7,
      iterations: 1,
      levels: [11],
      monsterRoles: ['brute', 'leader', 'skirmisher', 'sniper', 'warrior'],
    });
    expect(report.warnings).toEqual([]);
    expect(report.monsterRoles).toEqual(['brute', 'leader', 'skirmisher', 'sniper', 'warrior']);
    const partyCells = report.cells.filter((c) => c.kind === 'stock_party');
    expect(partyCells).toHaveLength(11);
    expect(partyCells.filter((c) => c.encounter === 'average_stock')).toHaveLength(1);
    expect(partyCells.filter((c) => c.encounter === 'non_elite_squad')).toHaveLength(5);
    expect(partyCells.filter((c) => c.encounter === 'solo_elite')).toHaveLength(5);
  });

  it('filters to solo_elite when encounter is set to solo_elite', () => {
    const report = runBenchmark({
      seed: 7,
      iterations: 1,
      levels: [11],
      encounter: 'solo_elite',
    });
    expect(report.warnings).toEqual([]);
    expect(report.encounter).toBe('solo_elite');
    expect(report.cells).toHaveLength(1);
    expect(report.cells[0].encounter).toBe('solo_elite');
    expect(report.cells[0].monsterRole).toBe('leader');

    const md = buildMarkdownSummary(report);
    expect(md).toContain('- Encounter: `solo_elite`');
  });

  it('filters to solo_elite across requested monsterRoles', () => {
    const report = runBenchmark({
      seed: 7,
      iterations: 1,
      levels: [11],
      encounter: 'solo_elite',
      monsterRoles: ['brute', 'sniper'],
    });
    expect(report.warnings).toEqual([]);
    expect(report.cells).toHaveLength(2);
    expect(report.cells.every((c) => c.encounter === 'solo_elite')).toBe(true);
    expect(report.cells.map((c) => c.monsterRole)).toEqual(['brute', 'sniper']);
  });

  it('warns when requested encounter is incompatible with monsterRoles setting', () => {
    const missingRoleReport = runBenchmark({
      seed: 7,
      iterations: 1,
      levels: [11],
      encounter: 'non_elite_squad',
    });
    expect(missingRoleReport.cells).toHaveLength(0);
    expect(missingRoleReport.warnings).toEqual([
      expect.stringContaining('Encounter "non_elite_squad" requires --monster-role'),
    ]);

    const withRoleReport = runBenchmark({
      seed: 7,
      iterations: 1,
      levels: [11],
      encounter: 'std_monsters',
      monsterRoles: ['brute'],
    });
    expect(withRoleReport.cells).toHaveLength(0);
    expect(withRoleReport.warnings).toEqual([
      expect.stringContaining('Encounter "std_monsters" is not used with --monster-role'),
    ]);
  });

  it('duplicates build-group PCs 4x, reports per-character DPR, and stays deterministic', () => {
    const first = runBenchmark({
      seed: 42,
      iterations: 2,
      levels: [11],
      buildGroups: ['stock', 'outliers'],
      monsterRoles: ['brute'],
    });
    const second = runBenchmark({
      seed: 42,
      iterations: 2,
      levels: [11],
      buildGroups: ['stock', 'outliers'],
      monsterRoles: ['brute'],
    });

    // At minimum, average_stock always runs for 1 stock_party + 11 stock_solo + 7 outlier_solo = 19 cells;
    // with monsterRoles: ['brute'], StockMonsters supplies both normal and elite level 11 monsters.
    expect(first.cells.length).toBeGreaterThanOrEqual(19);
    expect(second.cells.length).toBe(first.cells.length);
    const averageStockCells = first.cells.filter((c) => c.encounter === 'average_stock');
    expect(averageStockCells).toHaveLength(19);

    const squadCells = first.cells.filter((c) => c.encounter === 'non_elite_squad');
    expect(squadCells).toHaveLength(19);
    expect(squadCells.every((c) => c.enemyLabel.startsWith('4x Stock Brute '))).toBe(true);

    const buildAvgCells = averageStockCells.filter((c) => c.kind !== 'stock_party');
    expect(buildAvgCells.every((c) => c.enemyLabel.startsWith('Average Stock (L11): '))).toBe(true);
    expect(new Set(buildAvgCells.map((c) => c.enemyLabel)).size).toBe(1);

    // Verify per-character DPR scaling (team total / 4) for duplicated player builds
    clearAllCharacterSheets();
    const stockSpecs = generateStockBuildSpecs({ level: 11 });
    const firstStockSpec = stockSpecs[0];
    const loadedFirstStock = loadRawBuild(firstStockSpec, {
      teamName: 'Party',
      combatState: 'in_combat',
    });
    const squadMembers = withUniqueMemberIds(
      Array.from({ length: SQUAD_SIZE }, () => loadedFirstStock.snapshot),
      '_',
      'Party',
    );
    const rng = createSeededRng(42 ^ Math.imul(11, 0x9e3779b1));
    const pool = [...stockSpecs];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng.next() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const avgEnemySnapshots = withUniqueMemberIds(
      pool.slice(0, SQUAD_SIZE).map(
        (spec) =>
          loadRawBuild(spec, {
            teamName: 'Enemies',
            combatState: 'in_combat',
          }).snapshot,
      ),
      '_avg_',
      'Enemies',
    );
    const directResult = CombatScenario.fromSnapshots([
      { name: 'Party', members: squadMembers },
      { name: 'Enemies', members: avgEnemySnapshots },
    ]).simulate(2, { seed: 42, randomizeTeamSizes: { min: 1, max: SQUAD_SIZE } });
    const cellForFirstStock = first.cells.find(
      (c) => c.buildName === loadedFirstStock.spec.name && c.encounter === 'average_stock',
    )!;
    const expectedTeamDpr = directResult.averageDprByTeam!.Party.totalDamage;
    expect(cellForFirstStock.dpr.totalDamage).toBeCloseTo(expectedTeamDpr / SQUAD_SIZE, 6);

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
    expect(md).toContain('# Combat Benchmark');
    expect(md).toContain('## Benchmark Results');
    expect(md).toContain('Standard Party 11');
  }, 60_000);
});

describe('buildMarkdownSummary', () => {
  it('aligns table columns and pipe delimiters visually', () => {
    const md = buildMarkdownSummary({
      seed: 1,
      iterations: 200,
      thresholds: { highDprRatio: 1.5, severeDprRatio: 2.0, fastTtkRatio: 0.5 },
      durationMs: 1230,
      warnings: [],
      outliers: [],
      cells: [
        makeCell({
          buildName: 'Loonette',
          level: 10,
          encounter: 'average_stock',
          enemyLabel: '1x Loonette',
          winRate: 46,
          turns: { average: 2.92, min: 1, median: 3, p90: 4, max: 5 },
          dpr: { ...emptyDprAttribution(), baseDamage: 20.95, totalDamage: 20.95 },
          damageVariance: { turns: 584, mean: 20.95, stdDev: 12.57, cvPct: 60 },
          standardActionHitRate: 62.5,
          standardActions: [
            { ability: 'Aggravated Violence', count: 400, usagePct: 80 },
            { ability: 'Banestrike', count: 100, usagePct: 20 },
          ],
        }),
        makeCell({
          buildName: 'Stanky',
          level: 10,
          encounter: 'average_stock',
          enemyLabel: '1x Stanky',
          winRate: 44.5,
          turns: { average: 57.16, min: 1, median: 50, p90: 70, max: 90 },
          dpr: { ...emptyDprAttribution(), baseDamage: 1.7, totalDamage: 1.7 },
          damageVariance: { turns: 1000, mean: 1.7, stdDev: 2.55, cvPct: 150 },
          standardActions: [
            { ability: 'Strike', count: 997, usagePct: 98.7 },
            { ability: 'Rare Buff', count: 3, usagePct: 1.3 },
          ],
        }),
      ],
    });

    expect(md).toContain('# Combat Benchmark');
    expect(md).toContain('## Benchmark Results');

    const tableLines = md.split('\n').filter((line) => line.startsWith('|'));
    expect(tableLines).toHaveLength(4);
    const pipePositions = (line: string) =>
      [...line].flatMap((ch, idx) => (ch === '|' ? [idx] : []));
    const expectedPipes = pipePositions(tableLines[0]);
    for (const line of tableLines) {
      expect(pipePositions(line)).toEqual(expectedPipes);
    }
    expect(tableLines[0]).toBe(
      '| Build    | Lvl | Encounter     |  Win% | Turns |   DPR |  CV% |  Acc% | Abilities                                   |',
    );
    expect(tableLines[1]).toBe(
      '| :------- | --: | :------------ | ----: | ----: | ----: | ---: | ----: | :------------------------------------------ |',
    );
    expect(tableLines[2]).toBe(
      '| Loonette |  10 | average_stock | 46.0% |  2.92 | 20.95 |  60% | 62.5% | Aggravated Violence (80%), Banestrike (20%) |',
    );
    expect(tableLines[3]).toBe(
      '| Stanky   |  10 | average_stock | 44.5% | 57.16 |  1.70 | 150% |     - | Strike (99%), Rare Buff (1%)                |',
    );
  });

  it('uses damageVariance.mean (damage per acting turn) in the DPR column when available', () => {
    const md = buildMarkdownSummary({
      seed: 1,
      iterations: 10,
      thresholds: { highDprRatio: 1.5, severeDprRatio: 2, fastTtkRatio: 0.67 },
      durationMs: 100,
      warnings: [],
      outliers: [],
      cells: [
        makeCell({
          buildName: 'Rogue 11',
          level: 11,
          encounter: 'solo_elite',
          dpr: { ...emptyDprAttribution(), baseDamage: 12.26, totalDamage: 12.26 },
          damageVariance: { turns: 150, mean: 19.2, stdDev: 5.5, cvPct: 28.6 },
        }),
        makeCell({
          buildName: 'Fallback',
          level: 11,
          encounter: 'solo_elite',
          dpr: { ...emptyDprAttribution(), baseDamage: 8.5, totalDamage: 8.5 },
          damageVariance: undefined,
        }),
      ],
    });
    expect(md).toContain('- DPR: damage per acting combatant turn');
    expect(md).toContain('19.20');
    expect(md).not.toContain('12.26');
    expect(md).toContain('8.50');
  });

  it('generates stock_solo cells for each requested level when buildGroups includes stock', () => {
    const report = runBenchmark({
      seed: 42,
      iterations: 1,
      levels: [5, 11],
      buildGroups: ['stock'],
      monsterRoles: ['brute'],
    });

    const stockSoloLevels = new Set(
      report.cells.filter((c) => c.kind === 'stock_solo').map((c) => c.level),
    );
    expect([...stockSoloLevels].sort((a, b) => a - b)).toEqual([5, 11]);
    expect(
      report.cells.filter((c) => c.kind === 'stock_solo' && c.encounter === 'average_stock'),
    ).toHaveLength(22);
  });
});

describe('sortBenchmarkCells', () => {
  const sampleCells = [
    makeCell({
      buildName: 'Beta',
      level: 5,
      encounter: 'std_monsters',
      winRate: 70,
      dpr: { ...emptyDprAttribution(), baseDamage: 10, totalDamage: 10 },
      damageVariance: { turns: 10, mean: 12, stdDev: 6, cvPct: 50 },
      standardActionHitRate: 60,
    }),
    makeCell({
      buildName: 'Alpha',
      level: 10,
      encounter: 'std_monsters',
      winRate: 40,
      dpr: { ...emptyDprAttribution(), baseDamage: 8, totalDamage: 8 },
      damageVariance: undefined,
      standardActionHitRate: undefined,
    }),
    makeCell({
      buildName: 'Alpha',
      level: 5,
      encounter: 'solo_elite',
      winRate: 90,
      dpr: { ...emptyDprAttribution(), baseDamage: 15, totalDamage: 15 },
      damageVariance: { turns: 10, mean: 20, stdDev: 16, cvPct: 80 },
      standardActionHitRate: 75,
    }),
    makeCell({
      buildName: 'Alpha',
      level: 5,
      encounter: 'std_monsters',
      winRate: 50,
      dpr: { ...emptyDprAttribution(), baseDamage: 6, totalDamage: 6 },
      damageVariance: undefined,
      standardActionHitRate: 55,
    }),
    makeCell({
      buildName: 'Beta',
      level: 5,
      encounter: 'solo_elite',
      winRate: 70,
      dpr: { ...emptyDprAttribution(), baseDamage: 18, totalDamage: 18 },
      damageVariance: { turns: 10, mean: 18, stdDev: 7.2, cvPct: 40 },
      standardActionHitRate: 80,
    }),
  ];

  const keyOf = (cells: BenchmarkCellResult[]) =>
    cells.map((c) => `${c.buildName}:${c.level}:${c.encounter}`);

  it('sorts by build, then level, then encounter alphabetically (solo_elite before std_monsters)', () => {
    expect(keyOf(sortBenchmarkCells(sampleCells, 'build'))).toEqual([
      'Alpha:5:solo_elite',
      'Alpha:5:std_monsters',
      'Alpha:10:std_monsters',
      'Beta:5:solo_elite',
      'Beta:5:std_monsters',
    ]);
  });

  it('treats sortByBuild as a no-op when sortKey is build', () => {
    expect(keyOf(sortBenchmarkCells(sampleCells, 'build', true))).toEqual(
      keyOf(sortBenchmarkCells(sampleCells, 'build', false)),
    );
  });

  it('sorts descending by dpr using damageVariance.mean when available', () => {
    expect(keyOf(sortBenchmarkCells(sampleCells, 'dpr'))).toEqual([
      'Alpha:5:solo_elite',
      'Beta:5:solo_elite',
      'Beta:5:std_monsters',
      'Alpha:10:std_monsters',
      'Alpha:5:std_monsters',
    ]);
  });

  it('sorts descending by winrate with build/level/encounter tie-breaking', () => {
    expect(keyOf(sortBenchmarkCells(sampleCells, 'winrate'))).toEqual([
      'Alpha:5:solo_elite',
      'Beta:5:solo_elite',
      'Beta:5:std_monsters',
      'Alpha:5:std_monsters',
      'Alpha:10:std_monsters',
    ]);
  });

  it('sorts descending by accuracy and places undefined last', () => {
    expect(keyOf(sortBenchmarkCells(sampleCells, 'accuracy'))).toEqual([
      'Beta:5:solo_elite',
      'Alpha:5:solo_elite',
      'Beta:5:std_monsters',
      'Alpha:5:std_monsters',
      'Alpha:10:std_monsters',
    ]);
  });

  it('sorts descending by cv and places undefined last with alphabetical tie-breaking', () => {
    expect(keyOf(sortBenchmarkCells(sampleCells, 'cv'))).toEqual([
      'Alpha:5:solo_elite',
      'Beta:5:std_monsters',
      'Beta:5:solo_elite',
      'Alpha:5:std_monsters',
      'Alpha:10:std_monsters',
    ]);
  });

  it('groups by (buildName, level) and averages defined metrics when sortByBuild is true', () => {
    expect(keyOf(sortBenchmarkCells(sampleCells, 'dpr', true))).toEqual([
      'Beta:5:solo_elite',
      'Beta:5:std_monsters',
      'Alpha:5:solo_elite',
      'Alpha:5:std_monsters',
      'Alpha:10:std_monsters',
    ]);

    expect(keyOf(sortBenchmarkCells(sampleCells, 'cv', true))).toEqual([
      'Alpha:5:solo_elite',
      'Alpha:5:std_monsters',
      'Beta:5:solo_elite',
      'Beta:5:std_monsters',
      'Alpha:10:std_monsters',
    ]);

    expect(keyOf(sortBenchmarkCells(sampleCells, 'accuracy', true))).toEqual([
      'Beta:5:solo_elite',
      'Beta:5:std_monsters',
      'Alpha:5:solo_elite',
      'Alpha:5:std_monsters',
      'Alpha:10:std_monsters',
    ]);
  });

  it('does not mutate the input array', () => {
    const original = [...sampleCells];
    sortBenchmarkCells(sampleCells, 'dpr', true);
    expect(keyOf(sampleCells)).toEqual(keyOf(original));
  });
});

describe('collectBenchmarkCellJobs for component_solo', () => {
  it('duplicates component builds to SQUAD_SIZE with unique IDs and dprDivisor', () => {
    clearAllCharacterSheets();
    const entries = expandComponentCombinations({
      classes: ['cleric'],
      levels: [11],
      focusAttributes: [['perception', 'willpower']],
    });
    const jobs = collectBenchmarkCellJobs({
      componentSelections: entries,
      iterations: 1,
      seed: 42,
      verbose: false,
      warnings: [],
    });

    expect(jobs).toHaveLength(3);
    for (const job of jobs) {
      expect(job.kind).toBe('component_solo');
      expect(job.partyMembers).toHaveLength(SQUAD_SIZE);
      expect(job.dprDivisor).toBe(SQUAD_SIZE);
      expect(new Set(job.partyMembers.map((m) => m.id)).size).toBe(SQUAD_SIZE);
      expect(job.partyMembers.every((m) => m.teamName === job.partyTeamName)).toBe(true);
    }
  });
});

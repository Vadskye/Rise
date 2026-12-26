import { expect, it } from 'vitest';
import { TableRow, fromItem, standardSort, rowToLatex, longtable } from './latex_table';
import { StandardItem } from '../types';

const mockItem: StandardItem = {
  name: 'Test Item',
  rank: 1,
  rarity: 'Common',
  magical: false,
  short_description: 'A test item.',
  description: 'This is a test item.',
  upgrades: [
    { rank: 3, short_description: 'Improved test item.', description: 'Now it is better.' },
  ],
  tags: [],
  attunement: 'Unrestricted',
};

it('fromItem', () => {
  const rows = fromItem(mockItem, false, 'Category');
  expect(rows.length).toBe(2);
  expect(rows[0].name).toBe('Test Item');
  expect(rows[0].rank).toBe(1);
  expect(rows[0].category).toBe('Category');
  expect(rows[1].name).toBe('Test Item+');
  expect(rows[1].rank).toBe(3);
});

it('standardSort', () => {
  const rows: TableRow[] = [
    {
      name: 'B',
      rank: 2,
      consumable: false,
      magical: false,
      rarity: 'Common',
      short_description: '',
      attunement: 'Unrestricted',
    },
    {
      name: 'A',
      rank: 2,
      consumable: false,
      magical: false,
      rarity: 'Common',
      short_description: '',
      attunement: 'Unrestricted',
    },
    {
      name: 'C',
      rank: 1,
      consumable: false,
      magical: false,
      rarity: 'Common',
      short_description: '',
      attunement: 'Unrestricted',
    },
    {
      name: 'D',
      rank: 1,
      consumable: true,
      magical: false,
      rarity: 'Common',
      short_description: '',
      attunement: 'Unrestricted',
    },
  ];

  standardSort(rows);

  expect(rows[0].name, 'Consumables come first at same rank').toBe('D');
  expect(rows[1].name, 'Permanent items come second at same rank').toBe('C');
  expect(rows[2].name, 'Lower rank comes first, then alphabet').toBe('A');
  expect(rows[3].name).toBe('B');
});

it('rowToLatex', () => {
  const row: TableRow = {
    name: 'Magic Shield',
    rank: 2,
    consumable: false,
    magical: true,
    rarity: 'Common',
    short_description: 'Grants +2 defense.',
    category: 'Shield',
    tags: ['Attune'],
    attunement: 'Attune',
  };

  const latexNormal = rowToLatex(row);
  expect(latexNormal).toMatch(/\\itemref{Magic Shield}\\sparkle & Shield/);
  expect(latexNormal).not.toMatch(/Regular/);

  const latexAttuned = rowToLatex(row, undefined, true);
  expect(latexAttuned).toMatch(/\\itemref{Magic Shield}\\sparkle\s*&\s*Shield/);
  expect(latexAttuned).toMatch(/&\s*Yes/);
  expect(latexAttuned).toMatch(/& Grants \+2 defense\./);
  expect(latexAttuned).toMatch(/& 2 \(20 gp\)/);
  expect(latexAttuned).toMatch(/& \\itempref{Magic Shield}/);

  const deepRow = { ...row, attunement: 'Attune (deep)' as const };
  expect(rowToLatex(deepRow, undefined, true)).toMatch(/&\s*Deep/);

  const noneRow = { ...row, attunement: 'Unrestricted' as const };
  expect(rowToLatex(noneRow, undefined, true)).toMatch(/&\s*\\tdash/);
});

it('longtable', () => {
  const rows: TableRow[] = [
    {
      name: 'Item 1',
      rank: 1,
      consumable: false,
      magical: false,
      rarity: 'Common',
      short_description: 'Desc 1',
      tags: ['Attune'],
      attunement: 'Attune',
    },
  ];

  const latexNoAttune = longtable({
    caption: 'Test Caption',
    rows,
    withCategory: false,
  });
  expect(latexNoAttune).toMatch(/\\begin{longtablewrapper}/);
  expect(latexNoAttune).toMatch(/\\lcaption{Test Caption}/);
  expect(latexNoAttune).toMatch(
    /\\tb{Name}\s*&\s*\\tb{Description}\s*&\s*\\tb{Rank \(Cost\)}\s*&\s*\\tb{Page}/,
  );
  expect(latexNoAttune).toMatch(/\\itemref{Item 1}/);
  expect(latexNoAttune).not.toMatch(/\\tb{Attune}/);

  const latexWithAttune = longtable({
    caption: 'Test Caption',
    rows,
    withCategory: false,
    withAttunement: true,
  });
  expect(latexWithAttune).toMatch(
    /\\tb{Name}\s*&\s*\\tb{Description}\s*&\s*\\tb{Attune}\s*&\s*\\tb{Rank \(Cost\)}\s*&\s*\\tb{Page}/,
  );
  expect(latexWithAttune).toMatch(/\\itemref{Item 1}/);
  expect(latexWithAttune).toMatch(/&\s*Yes/);
  expect(latexWithAttune).toMatch(/&\s*Desc 1/);
});

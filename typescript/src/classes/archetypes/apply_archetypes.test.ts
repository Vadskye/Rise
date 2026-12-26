import { expect, it } from 'vitest';
import { getArchetypeRanks } from './apply_archetypes';

it('getArchetypeRanks', () => {
  expect(
    getArchetypeRanks(1).map((n) => n + 0),
    'Level 1',
  ).toEqual([1, 0, 0]);
  expect(getArchetypeRanks(2), 'Level 2').toEqual([1, 1, 0]);
  expect(getArchetypeRanks(3), 'Level 3').toEqual([1, 1, 1]);
  expect(getArchetypeRanks(4), 'Level 4').toEqual([2, 1, 1]);
  expect(getArchetypeRanks(5), 'Level 5').toEqual([2, 2, 1]);
  expect(getArchetypeRanks(6), 'Level 6').toEqual([2, 2, 2]);
  expect(getArchetypeRanks(7), 'Level 7').toEqual([3, 2, 2]);
  expect(getArchetypeRanks(21), 'Level 21').toEqual([7, 7, 7]);
});

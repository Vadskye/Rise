import { describe, expect, it } from 'vitest';
import { parseArea } from './spell_profile';

describe('parseArea', () => {
  it('line', () => {
    expect(
      parseArea(
        'Make an attack vs. Brawn and Reflex against everything in a \\largearealong, 5 ft.\\ wide line from you.',
      ),
    ).toBe('line');
  });
});

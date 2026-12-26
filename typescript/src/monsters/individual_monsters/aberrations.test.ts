import { describe, expect, it } from 'vitest';
import { Grimoire } from '@src/monsters/grimoire';

describe('aboleth', () => {
  const grimoire = new Grimoire();
  grimoire.addAllMonsters();
  const aboleth = grimoire.getMonster('Aboleth')!;

  it('has basic combat values', () => {
    const vals = aboleth.getPropertyValues([
      'awareness',
      'hit_points',
      'level',
      'name',
      'perception',
      'size',
      'speed',
    ]);
    expect(vals).toMatchObject({
      awareness: 13,
      hit_points: 246,
      level: 12,
      name: 'Aboleth',
      perception: 4,
      size: 'huge',
      speed: 50,
    });
  });

  it('has movement speeds', () => {
    expect(aboleth.getCustomMovementSpeeds()).toMatchObject(['Swim (average)', 'Land (slow)']);
  });
});

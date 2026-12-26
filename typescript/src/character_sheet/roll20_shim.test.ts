import { expect, it, vi } from 'vitest';
import { on, getAttrs, setAttrs } from './roll20_shim';

it('can get and set properties', () => {
  const expected = {
    level: 3,
    name: 'Warrior',
    dazed: true,
  };

  setAttrs(expected);
  getAttrs(['level', 'name', 'dazed'], (attrs) => {
    expect(attrs).toEqual(expected);
  });
});

it('can create listeners', () => {
  const listener = vi.fn();
  on('change:level', listener);
  setAttrs({ level: 5 });
  expect(listener).toHaveBeenCalled();
});

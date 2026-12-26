import { describe, expect, it } from 'vitest';
import { feet } from './feet';

describe('feet', () => {
  it('should format simple integers', () => {
    expect(feet(0)).toBe('0 ft.');
    expect(feet(10)).toBe('10 ft.');
    expect(feet(1)).toBe('1 ft.');
  });

  it('should show half feet', () => {
    expect(feet(0.5)).toBe('0-1/2 ft.');
    expect(feet(10.5)).toBe('10-1/2 ft.');
    expect(feet(1.5)).toBe('1-1/2 ft.');
  });

  it('should error for invalid values', () => {
    expect(() => feet(1.25), '1.25 feet').toThrow();
  });
});

import { describe, expect, it } from 'vitest';
import { modifier } from './modifier';

describe('modifier', () => {
  it('should return "N/A" for null input', () => {
    expect(modifier(null)).toBe('N/A');
  });

  it('should return \\plus for positive numbers', () => {
    expect(modifier(0)).toBe('\\plus0');
    expect(modifier(5)).toBe('\\plus5');
  });

  it('should return \\minus for negative numbers', () => {
    expect(modifier(-1)).toBe('\\minus1');
    expect(modifier(-5)).toBe('\\minus5');
  });
});
